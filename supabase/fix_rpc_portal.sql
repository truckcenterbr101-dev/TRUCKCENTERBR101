-- =============================================================================
-- TRUCK CENTER BR101 — Fix RPCs do Portal Público + Reload Schema Cache
-- Cole e execute este script no SQL Editor do Supabase.
-- =============================================================================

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
BEGIN
  IF trim(COALESCE(p_nome, '')) = '' OR length(v_digits) < 8 OR length(v_placa_norm) < 5 OR length(v_pin) <> 4 THEN
    RAISE EXCEPTION 'Dados inválidos para agendamento. Verifique nome, WhatsApp, placa e PIN de 4 dígitos.';
  END IF;

  SELECT s.status INTO v_existing_slot_status
  FROM public.agenda_slots s
  WHERE s.date_iso = p_data_iso AND s.time_slot = p_horario;

  IF v_existing_slot_status IS NOT NULL AND v_existing_slot_status <> 'livre' THEN
    RAISE EXCEPTION 'Este horário não está mais disponível. Escolha outro horário.';
  END IF;

  -- 1. Criar ou reutilizar Cliente (por WhatsApp)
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

  -- 2. Criar ou atualizar Veículo (por placa normalizada)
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

  -- 5. Criar Ordem de Serviço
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

  -- 6. Registrar agendamento na Agenda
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
  RETURNING id INTO v_slot_id;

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
END;
$$;

REVOKE ALL ON FUNCTION public.book_from_portal(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TIME, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_from_portal(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TIME, TEXT, TEXT) TO anon, authenticated;

-- Disponibilidade pública de horários por data (sem expor PII)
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
  SELECT a.date_iso, a.time_slot, a.status
  FROM public.agenda_slots a
  WHERE a.date_iso = p_date
  ORDER BY a.time_slot;
$$;

REVOKE ALL ON FUNCTION public.get_public_agenda_availability(DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_agenda_availability(DATE) TO anon, authenticated;

-- Disponibilidade pública de horários em intervalo de datas (sem expor PII)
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
  SELECT a.id, a.date_iso, a.time_slot, a.status
  FROM public.agenda_slots a
  WHERE a.date_iso BETWEEN p_start_date AND p_end_date
  ORDER BY a.date_iso, a.time_slot;
$$;

REVOKE ALL ON FUNCTION public.get_public_agenda_availability_range(DATE, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_agenda_availability_range(DATE, DATE) TO anon, authenticated;

-- Rastreamento completo do cliente via WhatsApp + PIN (OS + Agendamentos futuros)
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

-- Consulta pública de OS única via WhatsApp + PIN (compatibilidade)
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
  IF length(v_digits) < 8 OR length(v_pin) <> 4 THEN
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

-- Recarrega imediatamente o cache de schema do PostgREST
NOTIFY pgrst, 'reload schema';
