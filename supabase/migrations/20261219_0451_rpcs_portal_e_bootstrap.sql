-- =============================================================================
-- TRUCK CENTER BR101 — Migração Incremental: RPCs de Rastreamento e Bootstrap
-- Arquivo: supabase/migrations/20261219_0451_rpcs_portal_e_bootstrap.sql
--
-- Objetivo (100% idempotente):
--   Criar/atualizar no Supabase as 3 funções RPC essenciais que estavam ausentes
--   no banco real:
--     1. public.find_customer_tracking(p_whatsapp TEXT, p_pin TEXT)
--     2. public.has_any_employee()
--     3. public.bootstrap_first_admin(p_nome TEXT, p_email TEXT, p_telefone TEXT)
-- =============================================================================

-- 1. Rastreamento completo do cliente via WhatsApp + PIN (OS + Agendamentos futuros)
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
  IF length(v_digits) < 8 OR length(v_pin) <> 4 THEN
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
      'whatsapp', c.whatsapp,
      'cpfCnpj', c.cpf_cnpj,
      'pin', so.pin,
      'dataEntrada', so.data_entrada,
      'previsaoEntrega', so.previsao_entrega,
      'dataEntrega', so.data_entrega,
      'previsaoTexto', so.previsao_texto,
      'status', so.status,
      'descricao', so.descricao,
      'notaProgresso', so.nota_progresso,
      'informacoesVeiculo', so.informacoes_veiculo,
      'lancadoNoCaixa', so.lancado_no_caixa,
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
      'whatsapp', c.whatsapp,
      'servico', a.servico_nome,
      'informacoesVeiculo', a.informacoes_veiculo,
      'pin', a.pin,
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

-- 2. Verificação inicial se já existe pelo menos um funcionário cadastrado
CREATE OR REPLACE FUNCTION public.has_any_employee()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.employees);
$$;

REVOKE ALL ON FUNCTION public.has_any_employee() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_any_employee() TO anon, authenticated;

-- 3. Cadastro do primeiro Administrador Master quando a tabela employees ainda está vazia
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
  v_emp_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado no Supabase Auth.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.employees) THEN
    RAISE EXCEPTION 'Já existe pelo menos um funcionário cadastrado. Solicite ao Administrador.';
  END IF;

  INSERT INTO public.employees (
    auth_user_id, nome, cargo, email, telefone, status, permissoes
  )
  VALUES (
    v_uid,
    COALESCE(NULLIF(trim(p_nome), ''), 'Administrador Master'),
    'Administrador / Chefe',
    LOWER(trim(p_email)),
    COALESCE(trim(p_telefone), ''),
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

  RETURN jsonb_build_object('id', v_emp_id, 'auth_user_id', v_uid, 'email', LOWER(trim(p_email)));
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_first_admin(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bootstrap_first_admin(TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
