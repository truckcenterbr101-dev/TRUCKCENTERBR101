-- =============================================================================
-- MIGRAÇÃO: 20261220_1000_blindagem_seguranca_producao.sql
-- OBJETIVO: Blindagem completa de segurança de produção no Supabase/PostgreSQL:
--   1. Revogar privilégios diretos de `anon` nas tabelas privadas e restringir
--      execução das funções auxiliares de autorização.
--   2. Endurecer `public.book_from_portal`: validação estrita (PIN 4 dígitos,
--      telefone 10-13 dígitos, placa BR/Mercosul, limite de tamanho, data máx.
--      +180 dias, sanitização básica contra tags HTML), proteção contra tomada
--      indevida de placa vinculada a outro cliente e retorno mínimo sem PII.
--   3. Endurecer `public.find_customer_tracking` e
--      `public.lookup_service_order_by_whatsapp_pin`: validação estrita de PIN
--      e remoção de `whatsapp`, `cpfCnpj`, `pin` e `lancadoNoCaixa` do retorno.
--   4. Validar e-mail autenticado em `public.bootstrap_first_admin`.
-- IDEMPOTENTE: Pode ser executada mais de uma vez com segurança.
-- =============================================================================

-- 1. Defesa em profundidade: revoga privilégios diretos do papel anon nas tabelas privadas
REVOKE ALL ON TABLE
  public.employees,
  public.customers,
  public.vehicles,
  public.budgets,
  public.budget_items,
  public.service_orders,
  public.service_order_items,
  public.agenda_slots,
  public.payment_methods,
  public.recurring_expenses,
  public.purchases,
  public.financial_transactions
FROM anon;

-- Garante que anon/PUBLIC não tenham privilégios residuais nas 6 tabelas públicas do Portal
REVOKE ALL ON TABLE
  public.workshop_settings,
  public.structure_highlights,
  public.showcase_items,
  public.site_content,
  public.service_categories,
  public.catalog_services
FROM PUBLIC, anon;

GRANT SELECT ON TABLE
  public.workshop_settings,
  public.structure_highlights,
  public.showcase_items,
  public.site_content,
  public.service_categories,
  public.catalog_services
TO anon;

GRANT ALL ON TABLE
  public.workshop_settings,
  public.structure_highlights,
  public.showcase_items,
  public.site_content,
  public.service_categories,
  public.catalog_services
TO authenticated, service_role;

-- Garante as 4 políticas idempotentes de leitura pública (Portal do Cliente)
DROP POLICY IF EXISTS "catalog_services_anon_select" ON public.catalog_services;
DROP POLICY IF EXISTS "catalog_services_authenticated_select" ON public.catalog_services;
DROP POLICY IF EXISTS "catalog_services_public_select" ON public.catalog_services;
CREATE POLICY "catalog_services_public_select"
  ON public.catalog_services FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "service_categories_public_select" ON public.service_categories;
CREATE POLICY "service_categories_public_select"
  ON public.service_categories FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "structure_highlights_public_select" ON public.structure_highlights;
CREATE POLICY "structure_highlights_public_select"
  ON public.structure_highlights FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "workshop_settings_public_select" ON public.workshop_settings;
CREATE POLICY "workshop_settings_public_select"
  ON public.workshop_settings FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- Restringe execução das funções auxiliares de autorização apenas para authenticated
REVOKE ALL ON FUNCTION public.is_active_employee() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_employee() TO authenticated;

REVOKE ALL ON FUNCTION public.has_permission(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.has_any_finance_permission() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_any_finance_permission() TO authenticated;

-- 2. Endurece public.book_from_portal (SECURITY DEFINER + validação estrita + anti-hijack de placa)
CREATE OR REPLACE FUNCTION public.book_from_portal(
  p_nome TEXT,
  p_whatsapp TEXT,
  p_placa TEXT,
  p_modelo TEXT,
  p_servico TEXT,
  p_data_iso DATE,
  p_horario TIME,
  p_pin TEXT,
  p_informacoes_veiculo TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today_br DATE := public.brasilia_today();
  v_now_time_br TIME := public.brasilia_time();
  v_nome TEXT := left(trim(regexp_replace(COALESCE(p_nome, ''), '[<>\x00-\x1F\x7F]', '', 'g')), 100);
  v_whatsapp TEXT := left(trim(regexp_replace(COALESCE(p_whatsapp, ''), '[<>\x00-\x1F\x7F]', '', 'g')), 20);
  v_digits TEXT := regexp_replace(COALESCE(p_whatsapp, ''), '\D', '', 'g');
  v_placa_norm TEXT := UPPER(regexp_replace(COALESCE(p_placa, ''), '[^A-Za-z0-9]', '', 'g'));
  v_modelo TEXT := left(trim(regexp_replace(COALESCE(p_modelo, ''), '[<>\x00-\x1F\x7F]', '', 'g')), 80);
  v_servico TEXT := left(trim(regexp_replace(COALESCE(p_servico, ''), '[<>\x00-\x1F\x7F]', '', 'g')), 120);
  v_info TEXT := NULLIF(left(trim(regexp_replace(COALESCE(p_informacoes_veiculo, ''), '[<>\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g')), 400), '');
  v_pin TEXT := trim(COALESCE(p_pin, ''));
  v_customer_id UUID;
  v_vehicle_id UUID;
  v_vehicle_owner_id UUID;
  v_service_id UUID;
  v_os_id UUID;
  v_os_number TEXT;
  v_next_num INTEGER;
  v_slot_id UUID;
  v_existing_slot_status TEXT;
  v_existing_agenda_status TEXT;
BEGIN
  IF length(v_nome) < 3
     OR length(v_digits) < 10 OR length(v_digits) > 13
     OR v_placa_norm !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'
     OR length(v_modelo) < 2
     OR length(v_servico) < 2
     OR v_pin !~ '^[0-9]{4}$'
     OR p_data_iso IS NULL
     OR p_horario IS NULL THEN
    RAISE EXCEPTION 'Dados inválidos para agendamento. Verifique nome, WhatsApp, placa e PIN de 4 dígitos.';
  END IF;

  IF p_data_iso < v_today_br OR (p_data_iso = v_today_br AND p_horario <= v_now_time_br) THEN
    RAISE EXCEPTION 'Não é possível agendar em data ou horário já encerrado (horário de Brasília). Escolha outro horário disponível.';
  END IF;

  IF p_data_iso > (v_today_br + 180) THEN
    RAISE EXCEPTION 'Data muito distante para agendamento online. Escolha uma data nos próximos 180 dias.';
  END IF;

  -- Serializa requisições simultâneas para exatamente a mesma data e horário
  PERFORM pg_advisory_xact_lock(
    hashtext(p_data_iso::TEXT || '|' || to_char(p_horario, 'HH24:MI'))
  );

  -- Verifica explicitamente se já existe bloqueio ou agendamento ativo
  SELECT s.status, s.agenda_status
    INTO v_existing_slot_status, v_existing_agenda_status
  FROM public.agenda_slots s
  WHERE s.date_iso = p_data_iso
    AND s.time_slot = p_horario
  FOR UPDATE;

  IF v_existing_slot_status = 'bloqueado' THEN
    RAISE EXCEPTION 'Este horário está bloqueado pela oficina. Por favor, escolha outro horário disponível.';
  END IF;

  IF v_existing_slot_status = 'ocupado'
     AND COALESCE(v_existing_agenda_status, 'Agendado') NOT IN ('Cancelado', 'Falta') THEN
    RAISE EXCEPTION 'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.';
  END IF;

  -- 1. Upsert Cliente (preserva PIN existente do cliente para não invalidar consultas antigas)
  SELECT id INTO v_customer_id
  FROM public.customers
  WHERE whatsapp_digits = v_digits
  LIMIT 1;

  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers (nome, whatsapp, pin, ultima_visita)
    VALUES (v_nome, v_whatsapp, v_pin, p_data_iso)
    RETURNING id INTO v_customer_id;
  ELSE
    UPDATE public.customers
    SET nome = COALESCE(NULLIF(v_nome, ''), nome),
        whatsapp = COALESCE(NULLIF(v_whatsapp, ''), whatsapp),
        ultima_visita = p_data_iso
    WHERE id = v_customer_id;
  END IF;

  -- 2. Upsert Veículo com proteção contra transferência indevida de placa entre clientes
  SELECT id, customer_id
    INTO v_vehicle_id, v_vehicle_owner_id
  FROM public.vehicles
  WHERE placa_norm = v_placa_norm
  LIMIT 1;

  IF v_vehicle_id IS NULL THEN
    INSERT INTO public.vehicles (customer_id, placa, modelo, ano, cor)
    VALUES (v_customer_id, v_placa_norm, v_modelo, '-', '-')
    RETURNING id INTO v_vehicle_id;
  ELSIF v_vehicle_owner_id <> v_customer_id THEN
    RAISE EXCEPTION 'Esta placa já está vinculada a outro cadastro. Confirme o WhatsApp cadastrado ou fale com a recepção.';
  ELSE
    UPDATE public.vehicles
    SET modelo = COALESCE(NULLIF(v_modelo, ''), modelo)
    WHERE id = v_vehicle_id;
  END IF;

  -- 3. Serviço relacionado (se existir no catálogo online)
  SELECT id INTO v_service_id
  FROM public.catalog_services
  WHERE LOWER(nome) = LOWER(v_servico)
    AND ativo_online = TRUE
  LIMIT 1;

  -- 4. Próximo número de OS
  SELECT COALESCE(MAX(NULLIF(regexp_replace(number, '\D', '', 'g'), '')::INTEGER), 0) + 1
  INTO v_next_num
  FROM public.service_orders;
  v_os_number := lpad(v_next_num::TEXT, 4, '0');

  -- 5. Criar OS
  INSERT INTO public.service_orders (
    number, customer_id, vehicle_id, km, pin, data_entrada, previsao_entrega,
    previsao_texto, status, descricao, nota_progresso, informacoes_veiculo
  )
  VALUES (
    v_os_number, v_customer_id, v_vehicle_id, '-', v_pin, p_data_iso, p_data_iso,
    to_char(p_data_iso, 'DD/MM/YYYY') || ' às ' || to_char(p_horario, 'HH24:MI'),
    'Aguardando Avaliação',
    v_servico,
    'Agendamento realizado online pelo Portal do Cliente.',
    v_info
  )
  RETURNING id INTO v_os_id;

  -- 6. Inserir ou reutilizar slot livre/cancelado/falta (nunca sobrescreve reserva ativa)
  INSERT INTO public.agenda_slots (
    date_iso, time_slot, status, agenda_status, origin,
    customer_id, vehicle_id, service_id, service_order_id,
    servico_nome, informacoes_veiculo, pin
  )
  VALUES (
    p_data_iso, p_horario, 'ocupado', 'Agendado', 'online',
    v_customer_id, v_vehicle_id, v_service_id, v_os_id,
    v_servico, v_info, v_pin
  )
  ON CONFLICT (date_iso, time_slot) DO UPDATE SET
    status = 'ocupado',
    agenda_status = 'Agendado',
    origin = 'online',
    customer_id = EXCLUDED.customer_id,
    vehicle_id = EXCLUDED.vehicle_id,
    service_id = EXCLUDED.service_id,
    service_order_id = EXCLUDED.service_order_id,
    servico_nome = EXCLUDED.servico_nome,
    informacoes_veiculo = EXCLUDED.informacoes_veiculo,
    pin = EXCLUDED.pin
  WHERE public.agenda_slots.status = 'livre'
     OR (
       public.agenda_slots.status = 'ocupado'
       AND COALESCE(public.agenda_slots.agenda_status, 'Agendado') IN ('Cancelado', 'Falta')
     )
  RETURNING id INTO v_slot_id;

  IF v_slot_id IS NULL THEN
    RAISE EXCEPTION 'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.';
  END IF;

  -- Retorno mínimo necessário para confirmação (sem expor whatsapp/cpf/pin no payload)
  RETURN jsonb_build_object(
    'order', jsonb_build_object(
      'id', v_os_id,
      'number', v_os_number,
      'placa', v_placa_norm,
      'modelo', v_modelo,
      'ano', '-',
      'cor', '-',
      'km', '-',
      'cliente', v_nome,
      'dataEntrada', p_data_iso,
      'previsaoEntrega', p_data_iso,
      'previsaoTexto', to_char(p_data_iso, 'DD/MM/YYYY') || ' às ' || to_char(p_horario, 'HH24:MI'),
      'status', 'Aguardando Avaliação',
      'descricao', v_servico,
      'notaProgresso', 'Agendamento realizado online pelo Portal do Cliente.',
      'informacoesVeiculo', v_info,
      'pecas', '[]'::jsonb,
      'mao', '[]'::jsonb
    ),
    'slot', jsonb_build_object(
      'id', v_slot_id,
      'dateISO', p_data_iso,
      'time', to_char(p_horario, 'HH24:MI'),
      'status', 'ocupado',
      'agendaStatus', 'Agendado',
      'origin', 'online',
      'placa', v_placa_norm,
      'modelo', v_modelo,
      'servico', v_servico,
      'osId', v_os_id
    )
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.';
END;
$$;

REVOKE ALL ON FUNCTION public.book_from_portal(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TIME, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_from_portal(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TIME, TEXT, TEXT) TO anon, authenticated;

-- 3. Endurece public.find_customer_tracking (minimiza PII: sem whatsapp, cpfCnpj, pin ou lancadoNoCaixa)
CREATE OR REPLACE FUNCTION public.find_customer_tracking(
  p_whatsapp TEXT,
  p_pin TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_digits TEXT := regexp_replace(COALESCE(p_whatsapp, ''), '\D', '', 'g');
  v_pin TEXT := trim(COALESCE(p_pin, ''));
  v_orders JSONB;
  v_slots JSONB;
BEGIN
  IF length(v_digits) < 10 OR length(v_digits) > 13 OR v_pin !~ '^[0-9]{4}$' THEN
    RETURN jsonb_build_object('orders', '[]'::jsonb, 'upcomingSlots', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', so.id,
      'number', so.number,
      'placa', v.placa,
      'modelo', v.modelo,
      'ano', v.ano,
      'cor', v.cor,
      'km', so.km,
      'cliente', c.nome,
      'dataEntrada', so.data_entrada,
      'previsaoEntrega', so.previsao_entrega,
      'dataEntrega', so.data_entrega,
      'previsaoTexto', so.previsao_texto,
      'status', so.status,
      'descricao', so.descricao,
      'notaProgresso', so.nota_progresso,
      'informacoesVeiculo', so.informacoes_veiculo,
      'pecas', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('id', i.id, 'desc', i.descricao, 'qtd', i.quantidade, 'unit', i.valor_unitario)
          ORDER BY i.ordem, i.created_at
        )
        FROM public.service_order_items i
        WHERE i.service_order_id = so.id AND i.tipo = 'peca'
      ), '[]'::jsonb),
      'mao', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('id', i.id, 'desc', i.descricao, 'qtd', i.quantidade, 'unit', i.valor_unitario, 'concluido', i.concluido)
          ORDER BY i.ordem, i.created_at
        )
        FROM public.service_order_items i
        WHERE i.service_order_id = so.id AND i.tipo = 'mao'
      ), '[]'::jsonb)
    )
    ORDER BY so.data_entrada DESC, so.created_at DESC
  ), '[]'::jsonb)
  INTO v_orders
  FROM public.service_orders so
  JOIN public.customers c ON c.id = so.customer_id
  JOIN public.vehicles v ON v.id = so.vehicle_id
  WHERE c.whatsapp_digits = v_digits
    AND (so.pin = v_pin OR c.pin = v_pin);

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'dateISO', a.date_iso,
      'time', to_char(a.time_slot, 'HH24:MI'),
      'status', a.status,
      'agendaStatus', a.agenda_status,
      'origin', a.origin,
      'placa', v.placa,
      'modelo', v.modelo,
      'cliente', c.nome,
      'servico', a.servico_nome,
      'informacoesVeiculo', a.informacoes_veiculo,
      'osId', a.service_order_id
    )
    ORDER BY a.date_iso ASC, a.time_slot ASC
  ), '[]'::jsonb)
  INTO v_slots
  FROM public.agenda_slots a
  JOIN public.customers c ON c.id = a.customer_id
  LEFT JOIN public.vehicles v ON v.id = a.vehicle_id
  WHERE a.status = 'ocupado'
    AND c.whatsapp_digits = v_digits
    AND (a.pin = v_pin OR c.pin = v_pin)
    AND COALESCE(a.agenda_status, 'Agendado') NOT IN ('Cancelado', 'Falta', 'Convertido em OS');

  RETURN jsonb_build_object('orders', v_orders, 'upcomingSlots', v_slots);
END;
$$;

REVOKE ALL ON FUNCTION public.find_customer_tracking(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.find_customer_tracking(TEXT, TEXT) TO anon, authenticated;

-- 4. Endurece public.lookup_service_order_by_whatsapp_pin (validação estrita de telefone e PIN)
CREATE OR REPLACE FUNCTION public.lookup_service_order_by_whatsapp_pin(
  p_whatsapp TEXT,
  p_pin TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_digits TEXT := regexp_replace(COALESCE(p_whatsapp, ''), '\D', '', 'g');
  v_pin TEXT := trim(COALESCE(p_pin, ''));
  v_result JSONB;
BEGIN
  IF length(v_digits) < 10 OR length(v_digits) > 13 OR v_pin !~ '^[0-9]{4}$' THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'id', so.id,
    'number', so.number,
    'status', so.status,
    'dataEntrada', so.data_entrada,
    'previsaoEntrega', so.previsao_entrega,
    'dataEntrega', so.data_entrega,
    'previsaoTexto', so.previsao_texto,
    'descricao', so.descricao,
    'notaProgresso', so.nota_progresso,
    'informacoesVeiculo', so.informacoes_veiculo,
    'km', so.km,
    'cliente', c.nome,
    'placa', v.placa,
    'modelo', v.modelo,
    'ano', v.ano,
    'cor', v.cor,
    'pecas', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('id', i.id, 'desc', i.descricao, 'qtd', i.quantidade, 'unit', i.valor_unitario)
        ORDER BY i.ordem, i.created_at
      )
      FROM public.service_order_items i
      WHERE i.service_order_id = so.id AND i.tipo = 'peca'
    ), '[]'::jsonb),
    'mao', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('id', i.id, 'desc', i.descricao, 'qtd', i.quantidade, 'unit', i.valor_unitario, 'concluido', i.concluido)
        ORDER BY i.ordem, i.created_at
      )
      FROM public.service_order_items i
      WHERE i.service_order_id = so.id AND i.tipo = 'mao'
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM public.service_orders so
  JOIN public.customers c ON c.id = so.customer_id
  JOIN public.vehicles v ON v.id = so.vehicle_id
  WHERE c.whatsapp_digits = v_digits
    AND (so.pin = v_pin OR c.pin = v_pin)
  ORDER BY so.data_entrada DESC, so.created_at DESC
  LIMIT 1;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_service_order_by_whatsapp_pin(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_service_order_by_whatsapp_pin(TEXT, TEXT) TO anon, authenticated;

-- 5. Endurece public.bootstrap_first_admin (usa e-mail do token JWT autenticado)
CREATE OR REPLACE FUNCTION public.bootstrap_first_admin(
  p_nome TEXT,
  p_email TEXT,
  p_telefone TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_jwt_email TEXT := LOWER(trim(COALESCE(auth.jwt() ->> 'email', '')));
  v_resolved_email TEXT := COALESCE(NULLIF(v_jwt_email, ''), LOWER(trim(COALESCE(p_email, ''))));
  v_emp_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado no Supabase Auth.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.employees) THEN
    RAISE EXCEPTION 'Já existe pelo menos um funcionário cadastrado. Solicite ao Administrador.';
  END IF;

  IF v_resolved_email = '' THEN
    RAISE EXCEPTION 'E-mail autenticado inválido para criar o Administrador Master.';
  END IF;

  INSERT INTO public.employees (
    auth_user_id, nome, cargo, email, telefone, status, permissoes
  )
  VALUES (
    v_uid,
    COALESCE(NULLIF(left(trim(p_nome), 100), ''), 'Administrador Master'),
    'Administrador / Chefe',
    v_resolved_email,
    COALESCE(left(trim(p_telefone), 25), ''),
    'Ativo',
    '{
      "painel": {"visualizar": true},
      "patio": {"visualizar": true, "abrirOs": true, "editarOs": true, "excluirOs": true},
      "orcamentos": {"visualizar": true, "criarEditar": true, "aprovarConverter": true, "excluir": true},
      "agenda": {"visualizar": true, "criarEditar": true, "bloquearHorarios": true, "cancelar": true},
      "clientes": {"visualizar": true, "cadastrarEditar": true, "excluir": true},
      "servicos": {"visualizar": true, "gerenciar": true},
      "financeiro": {"contasReceber": true, "contasPagar": true, "compras": true, "relatorios": true, "lucro": true, "formasPagamento": true, "recorrencia": true},
      "configuracoes": {"editarOficina": true, "editarVitrine": true, "exportarBackup": true, "gerenciarFuncionarios": true}
    }'::jsonb
  )
  RETURNING id INTO v_emp_id;

  RETURN jsonb_build_object('id', v_emp_id, 'auth_user_id', v_uid, 'email', v_resolved_email);
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_first_admin(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bootstrap_first_admin(TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
