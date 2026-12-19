-- =============================================================================
-- MIGRAÇÃO: 20261218_2146_bloqueio_horario_duplicado.sql
-- OBJETIVO: Impedir fisicamente agendamentos duplicados no mesmo dia e horário
--           (inclusive sob cliques simultâneos/concorrência) e alinhar as RPCs
--           do Portal Público.
-- IDEMPOTENTE: Pode ser executada mais de uma vez com segurança.
-- =============================================================================

-- 1. Garante a unicidade física da grade (data + horário) e cria índice único
--    parcial específico para agendamentos ativos (não cancelados e não faltas).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_agenda_slots_date_time'
      AND conrelid = 'public.agenda_slots'::regclass
  ) THEN
    ALTER TABLE public.agenda_slots
      ADD CONSTRAINT uq_agenda_slots_date_time UNIQUE (date_iso, time_slot);
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_agenda_slots_active_date_time
  ON public.agenda_slots (date_iso, time_slot)
  WHERE status = 'ocupado'
    AND COALESCE(agenda_status, 'Agendado') NOT IN ('Cancelado', 'Falta');

-- 2. Atualiza as RPCs públicas de disponibilidade para considerar livres
--    apenas horários realmente sem reserva ativa ou bloqueio.
CREATE OR REPLACE FUNCTION public.get_public_agenda_availability(
  p_date DATE
)
RETURNS TABLE (
  date_iso DATE,
  time_slot TIME,
  status TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.date_iso,
    a.time_slot,
    CASE
      WHEN a.status = 'ocupado' AND COALESCE(a.agenda_status, 'Agendado') IN ('Cancelado', 'Falta') THEN 'livre'
      ELSE a.status
    END AS status
  FROM public.agenda_slots a
  WHERE a.date_iso = p_date
  ORDER BY a.time_slot;
$$;

REVOKE ALL ON FUNCTION public.get_public_agenda_availability(DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_agenda_availability(DATE) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_agenda_availability_range(
  p_start_date DATE,
  p_end_date DATE
)
RETURNS TABLE (
  id UUID,
  date_iso DATE,
  time_slot TIME,
  status TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id,
    a.date_iso,
    a.time_slot,
    CASE
      WHEN a.status = 'ocupado' AND COALESCE(a.agenda_status, 'Agendado') IN ('Cancelado', 'Falta') THEN 'livre'
      ELSE a.status
    END AS status
  FROM public.agenda_slots a
  WHERE a.date_iso BETWEEN p_start_date AND p_end_date
  ORDER BY a.date_iso, a.time_slot;
$$;

REVOKE ALL ON FUNCTION public.get_public_agenda_availability_range(DATE, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_agenda_availability_range(DATE, DATE) TO anon, authenticated;

-- 3. Blinda a RPC book_from_portal contra concorrência (condição de corrida):
--    - Lock transacional por (data + horário) via pg_advisory_xact_lock
--    - Verificação explícita com FOR UPDATE antes de criar cliente/veículo/OS
--    - ON CONFLICT condicional impedindo sobrescrever reserva ativa
--    - Tratamento amigável para unique_violation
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

  -- Serializa requisições simultâneas para exatamente a mesma data e horário
  -- (impede corrida mesmo quando ainda não existe registro em agenda_slots).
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
