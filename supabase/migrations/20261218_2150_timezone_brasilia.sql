-- =============================================================================
-- MIGRAÇÃO: 20261218_2150_timezone_brasilia.sql
-- OBJETIVO: Padronizar banco, defaults de colunas DATE e RPC book_from_portal
--           no fuso horário oficial de Brasília (America/Sao_Paulo / UTC-3),
--           eliminando desvios de data após as 21:00 (00:00 UTC).
-- IDEMPOTENTE: Pode ser executada mais de uma vez com segurança.
-- =============================================================================

-- 1. Configura o fuso horário padrão do banco (quando permitido) e da sessão atual
DO $$
BEGIN
  EXECUTE 'ALTER DATABASE ' || quote_ident(current_database()) || ' SET timezone TO ''America/Sao_Paulo''';
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Sem privilégio para ALTER DATABASE timezone; utilizando funções explícitas AT TIME ZONE ''America/Sao_Paulo''.';
END;
$$;

SET TIME ZONE 'America/Sao_Paulo';

-- 2. Funções auxiliares canônicas no horário oficial de Brasília (America/Sao_Paulo)
CREATE OR REPLACE FUNCTION public.brasilia_now()
RETURNS TIMESTAMP
LANGUAGE sql
STABLE
AS $$
  SELECT now() AT TIME ZONE 'America/Sao_Paulo';
$$;

CREATE OR REPLACE FUNCTION public.brasilia_today()
RETURNS DATE
LANGUAGE sql
STABLE
AS $$
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::DATE;
$$;

CREATE OR REPLACE FUNCTION public.brasilia_time()
RETURNS TIME
LANGUAGE sql
STABLE
AS $$
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::TIME;
$$;

GRANT EXECUTE ON FUNCTION public.brasilia_now() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brasilia_today() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brasilia_time() TO anon, authenticated;

-- 3. Substitui DEFAULT CURRENT_DATE (que pode estar em UTC) por public.brasilia_today()
ALTER TABLE public.employees
  ALTER COLUMN criado_em SET DEFAULT public.brasilia_today();

ALTER TABLE public.budgets
  ALTER COLUMN data_criacao SET DEFAULT public.brasilia_today();

ALTER TABLE public.service_orders
  ALTER COLUMN data_entrada SET DEFAULT public.brasilia_today();

ALTER TABLE public.service_orders
  ALTER COLUMN previsao_entrega SET DEFAULT public.brasilia_today();

ALTER TABLE public.purchases
  ALTER COLUMN data_compra SET DEFAULT public.brasilia_today();

ALTER TABLE public.financial_transactions
  ALTER COLUMN data_lancamento SET DEFAULT public.brasilia_today();

-- 4. Atualiza book_from_portal para validar data/hora no horário oficial de Brasília
--    (mantendo toda a blindagem contra concorrência da migração 20261218_2146).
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
  v_digits TEXT := regexp_replace(COALESCE(p_whatsapp, ''), '\D', '', 'g');
  v_placa_upper TEXT := UPPER(trim(COALESCE(p_placa, '')));
  v_placa_norm TEXT := UPPER(regexp_replace(COALESCE(p_placa, ''), '[^A-Za-z0-9]', '', 'g'));
  v_pin TEXT := trim(COALESCE(p_pin, ''));
  v_customer_id UUID;
  v_vehicle_id UUID;
  v_service_id UUID;
  v_os_id UUID;
  v_os_number TEXT;
  v_next_num INTEGER;
  v_slot_id UUID;
  v_existing_slot_status TEXT;
  v_existing_agenda_status TEXT;
BEGIN
  IF trim(COALESCE(p_nome, '')) = '' OR length(v_digits) < 8 OR length(v_placa_norm) < 5 OR length(v_pin) <> 4 THEN
    RAISE EXCEPTION 'Dados inválidos para agendamento. Verifique nome, WhatsApp, placa e PIN de 4 dígitos.';
  END IF;

  IF p_data_iso < v_today_br OR (p_data_iso = v_today_br AND p_horario <= v_now_time_br) THEN
    RAISE EXCEPTION 'Não é possível agendar em data ou horário já encerrado (horário de Brasília). Escolha outro horário disponível.';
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

  -- 1. Upsert Cliente
  SELECT id INTO v_customer_id FROM public.customers WHERE whatsapp_digits = v_digits LIMIT 1;
  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers (nome, whatsapp, pin, ultima_visita)
    VALUES (trim(p_nome), trim(p_whatsapp), v_pin, p_data_iso)
    RETURNING id INTO v_customer_id;
  ELSE
    UPDATE public.customers
    SET nome = COALESCE(NULLIF(trim(p_nome), ''), nome),
        whatsapp = COALESCE(NULLIF(trim(p_whatsapp), ''), whatsapp),
        ultima_visita = p_data_iso
    WHERE id = v_customer_id;
  END IF;

  -- 2. Upsert Veículo
  SELECT id INTO v_vehicle_id FROM public.vehicles WHERE placa_norm = v_placa_norm LIMIT 1;
  IF v_vehicle_id IS NULL THEN
    INSERT INTO public.vehicles (customer_id, placa, modelo, ano, cor)
    VALUES (v_customer_id, v_placa_upper, trim(p_modelo), '-', '-')
    RETURNING id INTO v_vehicle_id;
  ELSE
    UPDATE public.vehicles
    SET customer_id = v_customer_id,
        modelo = COALESCE(NULLIF(trim(p_modelo), ''), modelo)
    WHERE id = v_vehicle_id;
  END IF;

  -- 3. Serviço relacionado (se existir no catálogo)
  SELECT id INTO v_service_id FROM public.catalog_services WHERE LOWER(nome) = LOWER(trim(p_servico)) LIMIT 1;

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
    trim(p_servico),
    'Agendamento realizado online pelo Portal do Cliente.',
    NULLIF(trim(COALESCE(p_informacoes_veiculo, '')), '')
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
    trim(p_servico), NULLIF(trim(COALESCE(p_informacoes_veiculo, '')), ''), v_pin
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

  RETURN jsonb_build_object(
    'order', jsonb_build_object(
      'id', v_os_id,
      'number', v_os_number,
      'placa', v_placa_upper,
      'modelo', trim(p_modelo),
      'ano', '-',
      'cor', '-',
      'km', '-',
      'cliente', trim(p_nome),
      'whatsapp', trim(p_whatsapp),
      'pin', v_pin,
      'dataEntrada', p_data_iso,
      'previsaoEntrega', p_data_iso,
      'previsaoTexto', to_char(p_data_iso, 'DD/MM/YYYY') || ' às ' || to_char(p_horario, 'HH24:MI'),
      'status', 'Aguardando Avaliação',
      'descricao', trim(p_servico),
      'notaProgresso', 'Agendamento realizado online pelo Portal do Cliente.',
      'informacoesVeiculo', NULLIF(trim(COALESCE(p_informacoes_veiculo, '')), ''),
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
      'placa', v_placa_upper,
      'modelo', trim(p_modelo),
      'cliente', trim(p_nome),
      'whatsapp', trim(p_whatsapp),
      'servico', trim(p_servico),
      'informacoesVeiculo', NULLIF(trim(COALESCE(p_informacoes_veiculo, '')), ''),
      'pin', v_pin,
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

-- Recarrega imediatamente o cache de schema do PostgREST
NOTIFY pgrst, 'reload schema';
