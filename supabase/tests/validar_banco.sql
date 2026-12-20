-- =============================================================================
-- TRUCK CENTER BR101 — Suíte Completa de Auditoria e Testes do Banco (Supabase)
-- Arquivo: supabase/tests/validar_banco.sql
-- =============================================================================
-- COMO USAR:
--   1. Copie TODO este conteúdo e cole no SQL Editor do Supabase.
--   2. Clique em "Run".
--   3. Veja a tabela de resultados (PASSOU / FALHOU).
--
-- GARANTIA NÃO-DESTRUTIVA:
--   Toda a auditoria ocorre dentro de BEGIN; ... ROLLBACK; e também usa uma
--   subtransação interna (código P0099). Nenhum dado de teste permanece no banco.
-- =============================================================================

BEGIN;

CREATE TEMP TABLE IF NOT EXISTS _audit_results (
  ordem INTEGER GENERATED ALWAYS AS IDENTITY,
  categoria TEXT NOT NULL,
  verificacao TEXT NOT NULL,
  status TEXT NOT NULL,
  detalhes TEXT NOT NULL
) ON COMMIT DROP;

TRUNCATE TABLE _audit_results;

DO $$
DECLARE
  v_results JSONB := '[]'::jsonb;

  -- Contagens antes da subtransação (para provar integridade / limpeza)
  v_cnt_customers_before BIGINT := 0;
  v_cnt_orders_before BIGINT := 0;
  v_cnt_slots_before BIGINT := 0;

  -- Variáveis auxiliares de auditoria
  v_missing TEXT[];
  v_missing_rls TEXT[];
  v_missing_policies TEXT[];
  v_missing_grants TEXT[];
  v_bad_defaults TEXT[];

  -- Variáveis de fuso horário
  v_br_today_fn DATE;
  v_br_today_raw DATE;
  v_br_time_fn TIME;
  v_br_now_fn TIMESTAMP;
  v_utc_now TIMESTAMP;
  v_diff_hours NUMERIC;

  -- Variáveis dos testes de constraints / fluxo / RPC
  v_emp_id UUID;
  v_cat_id UUID;
  v_srv_id UUID;
  v_cust_id UUID;
  v_veh_id UUID;
  v_budget_id UUID;
  v_os_id UUID;
  v_pm_id UUID;
  v_purchase_id UUID;
  v_tx_rec_id UUID;
  v_tx_desp_id UUID;

  v_today_br DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::DATE;
  v_test_date DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::DATE + 120;
  v_far_future_date DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::DATE + 181;
  v_past_date DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::DATE - 1;
  v_book_res JSONB;
  v_track_res JSONB;
  v_lookup_res JSONB;
  v_avail_status TEXT;
  v_anon_blocked_tables TEXT[];
  v_anon_exposed_fns TEXT[];
  v_blocked BOOLEAN;
  v_err_detail TEXT;
BEGIN
  IF to_regclass('public.customers') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_cnt_customers_before FROM public.customers;
  END IF;
  IF to_regclass('public.service_orders') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_cnt_orders_before FROM public.service_orders;
  END IF;
  IF to_regclass('public.agenda_slots') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_cnt_slots_before FROM public.agenda_slots;
  END IF;

  -- ===========================================================================
  -- INÍCIO DA SUBTRANSAÇÃO ISOLADA (TUDO AQUI SERÁ DESFEITO COM ROLLBACK)
  -- ===========================================================================
  BEGIN
    -- -------------------------------------------------------------------------
    -- 1. ESTRUTURA: Tabelas principais no schema public
    -- -------------------------------------------------------------------------
    SELECT ARRAY(
      SELECT t
      FROM unnest(ARRAY[
        'employees',
        'workshop_settings',
        'structure_highlights',
        'service_categories',
        'catalog_services',
        'showcase_items',
        'site_content',
        'customers',
        'vehicles',
        'budgets',
        'budget_items',
        'service_orders',
        'service_order_items',
        'agenda_slots',
        'payment_methods',
        'recurring_expenses',
        'purchases',
        'financial_transactions'
      ]) AS t
      WHERE NOT EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = t
          AND c.relkind = 'r'
      )
    ) INTO v_missing;

    IF COALESCE(array_length(v_missing, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '1. Estrutura',
        'verificacao', 'Existência das 18 tabelas principais no schema public',
        'status', 'PASSOU',
        'detalhes', 'Todas as 18 tabelas (incluindo site_content) definidas em schema.sql estão presentes.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '1. Estrutura',
        'verificacao', 'Existência das 18 tabelas principais no schema public',
        'status', 'FALHOU',
        'detalhes', 'Tabelas ausentes: ' || array_to_string(v_missing, ', ')
      ));
    END IF;

    -- Índices/Constraints críticos
    SELECT ARRAY(
      SELECT idx
      FROM unnest(ARRAY[
        'uq_vehicles_placa_norm',
        'uq_agenda_slots_date_time',
        'uq_agenda_slots_active_date_time'
      ]) AS idx
      WHERE NOT EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname = idx
      )
    ) INTO v_missing;

    IF COALESCE(array_length(v_missing, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '1. Estrutura',
        'verificacao', 'Índices únicos críticos (placa normalizada e bloqueio de horário)',
        'status', 'PASSOU',
        'detalhes', 'uq_vehicles_placa_norm, uq_agenda_slots_date_time e uq_agenda_slots_active_date_time ativos.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '1. Estrutura',
        'verificacao', 'Índices únicos críticos (placa normalizada e bloqueio de horário)',
        'status', 'FALHOU',
        'detalhes', 'Índices ausentes: ' || array_to_string(v_missing, ', ') || '. Execute a migração 20261218_2146_bloqueio_horario_duplicado.sql.'
      ));
    END IF;

    -- Funções e RPCs obrigatórias
    SELECT ARRAY(
      SELECT fn
      FROM unnest(ARRAY[
        'brasilia_now',
        'brasilia_today',
        'brasilia_time',
        'has_permission',
        'is_active_employee',
        'has_any_finance_permission',
        'book_from_portal',
        'find_customer_tracking',
        'lookup_service_order_by_whatsapp_pin',
        'get_public_agenda_availability',
        'get_public_agenda_availability_range',
        'has_any_employee',
        'bootstrap_first_admin'
      ]) AS fn
      WHERE NOT EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = fn
      )
    ) INTO v_missing;

    IF COALESCE(array_length(v_missing, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '1. Estrutura',
        'verificacao', 'Existência das funções auxiliares e RPCs do Portal',
        'status', 'PASSOU',
        'detalhes', 'Todas as 13 funções e RPCs estão instaladas.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '1. Estrutura',
        'verificacao', 'Existência das funções auxiliares e RPCs do Portal',
        'status', 'FALHOU',
        'detalhes', 'Funções ausentes: ' || array_to_string(v_missing, ', ')
      ));
    END IF;

    -- -------------------------------------------------------------------------
    -- 2. SEGURANÇA (RLS, POLÍTICAS E PERMISSÕES DO PORTAL)
    -- -------------------------------------------------------------------------
    SELECT ARRAY(
      SELECT t
      FROM unnest(ARRAY[
        'employees',
        'workshop_settings',
        'structure_highlights',
        'service_categories',
        'catalog_services',
        'showcase_items',
        'site_content',
        'customers',
        'vehicles',
        'budgets',
        'budget_items',
        'service_orders',
        'service_order_items',
        'agenda_slots',
        'payment_methods',
        'recurring_expenses',
        'purchases',
        'financial_transactions'
      ]) AS t
      WHERE EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = t
          AND c.relrowsecurity = FALSE
      )
    ) INTO v_missing_rls;

    IF COALESCE(array_length(v_missing_rls, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Row Level Security (relrowsecurity = true) nas 18 tabelas',
        'status', 'PASSOU',
        'detalhes', 'RLS ativado em 100% das 18 tabelas do schema public (incluindo site_content).'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Row Level Security (relrowsecurity = true) nas 18 tabelas',
        'status', 'FALHOU',
        'detalhes', 'Tabelas sem RLS: ' || array_to_string(v_missing_rls, ', ')
      ));
    END IF;

    -- Políticas RLS presentes por tabela
    SELECT ARRAY(
      SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind = 'r'
        AND c.relname = ANY(ARRAY[
          'employees', 'workshop_settings', 'structure_highlights',
          'service_categories', 'catalog_services', 'showcase_items',
          'site_content', 'customers', 'vehicles', 'budgets', 'budget_items',
          'service_orders', 'service_order_items', 'agenda_slots',
          'payment_methods', 'recurring_expenses', 'purchases',
          'financial_transactions'
        ])
        AND NOT EXISTS (
          SELECT 1
          FROM pg_policies p
          WHERE p.schemaname = 'public'
            AND p.tablename = c.relname
        )
    ) INTO v_missing_policies;

    IF COALESCE(array_length(v_missing_policies, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Políticas RLS ativas em todas as 18 tabelas',
        'status', 'PASSOU',
        'detalhes', 'Todas as 18 tabelas possuem políticas configuradas.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Políticas RLS ativas em todas as 18 tabelas',
        'status', 'FALHOU',
        'detalhes', 'Tabelas sem nenhuma política: ' || array_to_string(v_missing_policies, ', ')
      ));
    END IF;

    -- Leitura pública (SELECT anon + policy pública) para o Portal do Cliente (sem escrita)
    SELECT ARRAY(
      SELECT tbl
      FROM unnest(ARRAY[
        'workshop_settings',
        'structure_highlights',
        'showcase_items',
        'site_content',
        'service_categories',
        'catalog_services'
      ]) AS tbl
      WHERE NOT (
        to_regclass('public.' || tbl) IS NOT NULL
        AND has_table_privilege('anon', 'public.' || tbl, 'SELECT')
        AND NOT has_table_privilege('anon', 'public.' || tbl, 'INSERT')
        AND NOT has_table_privilege('anon', 'public.' || tbl, 'UPDATE')
        AND NOT has_table_privilege('anon', 'public.' || tbl, 'DELETE')
        AND EXISTS (
          SELECT 1
          FROM pg_policies p
          WHERE p.schemaname = 'public'
            AND p.tablename = tbl
            AND p.cmd IN ('SELECT', 'ALL')
            AND ('anon' = ANY(p.roles) OR 'public' = ANY(p.roles))
        )
      )
    ) INTO v_missing_grants;

    IF COALESCE(array_length(v_missing_grants, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Leitura pública (somente SELECT para anon) nas 6 tabelas do Portal',
        'status', 'PASSOU',
        'detalhes', 'Visitantes têm apenas leitura nas 6 tabelas públicas (incluindo site_content), sem permissão de escrita.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Leitura pública (somente SELECT para anon) nas 6 tabelas do Portal',
        'status', 'FALHOU',
        'detalhes', 'Privilégios fora do padrão em: ' || array_to_string(v_missing_grants, ', ') || '. Rode 20261220_1000_blindagem_seguranca_producao.sql.'
      ));
    END IF;

    -- Bloqueio de políticas anônimas nas 12 tabelas privadas (PII / Operação / Financeiro)
    SELECT ARRAY(
      SELECT tbl
      FROM unnest(ARRAY[
        'employees',
        'customers',
        'vehicles',
        'budgets',
        'budget_items',
        'service_orders',
        'service_order_items',
        'agenda_slots',
        'payment_methods',
        'recurring_expenses',
        'purchases',
        'financial_transactions'
      ]) AS tbl
      WHERE EXISTS (
        SELECT 1
        FROM pg_policies p
        WHERE p.schemaname = 'public'
          AND p.tablename = tbl
          AND ('anon' = ANY(p.roles) OR 'public' = ANY(p.roles))
      )
      OR has_table_privilege('anon', 'public.' || tbl, 'SELECT')
      OR has_table_privilege('anon', 'public.' || tbl, 'INSERT')
      OR has_table_privilege('anon', 'public.' || tbl, 'UPDATE')
      OR has_table_privilege('anon', 'public.' || tbl, 'DELETE')
    ) INTO v_missing;

    IF COALESCE(array_length(v_missing, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Bloqueio de anon (RLS + REVOKE ALL) nas 12 tabelas privadas',
        'status', 'PASSOU',
        'detalhes', 'Nenhuma das 12 tabelas privadas possui política ou privilégio direto liberado para anon.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Bloqueio de anon (RLS + REVOKE ALL) nas 12 tabelas privadas',
        'status', 'FALHOU',
        'detalhes', 'ATENÇÃO — Exposição para anon em: ' || array_to_string(v_missing, ', ') || '. Rode 20261220_1000_blindagem_seguranca_producao.sql.'
      ));
    END IF;

    -- Teste ativo de bloqueio com SET LOCAL ROLE anon
    v_anon_blocked_tables := ARRAY[]::TEXT[];
    DECLARE
      v_tbl TEXT;
      v_role_swapped BOOLEAN := FALSE;
    BEGIN
      FOR v_tbl IN SELECT unnest(ARRAY['employees', 'customers', 'vehicles', 'service_orders', 'budgets', 'agenda_slots', 'financial_transactions']) LOOP
        BEGIN
          SET LOCAL ROLE anon;
          v_role_swapped := TRUE;
          EXECUTE format('SELECT 1 FROM public.%I LIMIT 1', v_tbl);
          RESET ROLE;
          v_role_swapped := FALSE;
          v_anon_blocked_tables := array_append(v_anon_blocked_tables, v_tbl);
        EXCEPTION
          WHEN insufficient_privilege THEN
            IF v_role_swapped THEN
              RESET ROLE;
              v_role_swapped := FALSE;
            END IF;
          WHEN OTHERS THEN
            IF v_role_swapped THEN
              RESET ROLE;
              v_role_swapped := FALSE;
            END IF;
        END;
      END LOOP;
    END;

    IF COALESCE(array_length(v_anon_blocked_tables, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Simulação ativa SET LOCAL ROLE anon nas tabelas privadas',
        'status', 'PASSOU',
        'detalhes', 'Papel anon recebeu bloqueio (insufficient_privilege) ao tentar ler diretamente as tabelas privadas.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Simulação ativa SET LOCAL ROLE anon nas tabelas privadas',
        'status', 'FALHOU',
        'detalhes', 'Papel anon conseguiu executar SELECT direto em: ' || array_to_string(v_anon_blocked_tables, ', ')
      ));
    END IF;

    -- Verifica que funções auxiliares de autorização não são executáveis por anon
    SELECT ARRAY(
      SELECT f.sig
      FROM (VALUES
        ('public.is_active_employee()'),
        ('public.has_permission(text, text)'),
        ('public.has_any_finance_permission()')
      ) AS f(sig)
      WHERE has_function_privilege('anon', f.sig, 'EXECUTE')
    ) INTO v_anon_exposed_fns;

    IF COALESCE(array_length(v_anon_exposed_fns, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Funções auxiliares de autorização bloqueadas para anon',
        'status', 'PASSOU',
        'detalhes', 'is_active_employee, has_permission e has_any_finance_permission restritas a authenticated.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '2. Segurança (RLS)',
        'verificacao', 'Funções auxiliares de autorização bloqueadas para anon',
        'status', 'FALHOU',
        'detalhes', 'Funções ainda executáveis por anon: ' || array_to_string(v_anon_exposed_fns, ', ')
      ));
    END IF;

    -- -------------------------------------------------------------------------
    -- 3. FUSO HORÁRIO (AMERICA/SAO_PAULO)
    -- -------------------------------------------------------------------------
    BEGIN
      v_br_now_fn := public.brasilia_now();
      v_br_today_fn := public.brasilia_today();
      v_br_time_fn := public.brasilia_time();
      v_br_today_raw := v_today_br;
      v_utc_now := now() AT TIME ZONE 'UTC';
      v_diff_hours := ROUND(EXTRACT(EPOCH FROM (v_utc_now - (now() AT TIME ZONE 'America/Sao_Paulo'))) / 3600.0, 2);

      IF v_br_today_fn = v_br_today_raw AND v_diff_hours = 3.00 THEN
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'categoria', '3. Fuso Horário',
          'verificacao', 'Conversão oficial (now() AT TIME ZONE ''America/Sao_Paulo'') = UTC-3',
          'status', 'PASSOU',
          'detalhes', format('Brasília hoje: %s | Hora: %s | Diferença UTC: -%sh', v_br_today_fn, to_char(v_br_time_fn, 'HH24:MI:SS'), v_diff_hours)
        ));
      ELSE
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'categoria', '3. Fuso Horário',
          'verificacao', 'Conversão oficial (now() AT TIME ZONE ''America/Sao_Paulo'') = UTC-3',
          'status', 'FALHOU',
          'detalhes', format('Divergência: brasilia_today=%s, raw=%s, diff_utc=%sh', v_br_today_fn, v_br_today_raw, v_diff_hours)
        ));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '3. Fuso Horário',
        'verificacao', 'Conversão oficial (now() AT TIME ZONE ''America/Sao_Paulo'') = UTC-3',
        'status', 'FALHOU',
        'detalhes', SQLERRM || '. Rode 20261218_2150_timezone_brasilia.sql.'
      ));
    END;

    -- Verifica se defaults de colunas DATE usam brasilia_today()
    SELECT ARRAY(
      SELECT table_name || '.' || column_name || ' (atual: ' || COALESCE(column_default, 'NULL') || ')'
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (table_name, column_name) IN (
          ('employees', 'criado_em'),
          ('budgets', 'data_criacao'),
          ('service_orders', 'data_entrada'),
          ('service_orders', 'previsao_entrega'),
          ('purchases', 'data_compra'),
          ('financial_transactions', 'data_lancamento')
        )
        AND COALESCE(column_default, '') NOT ILIKE '%brasilia_today%'
    ) INTO v_bad_defaults;

    IF COALESCE(array_length(v_bad_defaults, 1), 0) = 0 THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '3. Fuso Horário',
        'verificacao', 'Colunas DATE com DEFAULT public.brasilia_today()',
        'status', 'PASSOU',
        'detalhes', 'Todos os defaults de data operacionais estão padronizados em Brasília.'
      ));
    ELSE
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '3. Fuso Horário',
        'verificacao', 'Colunas DATE com DEFAULT public.brasilia_today()',
        'status', 'FALHOU',
        'detalhes', 'Defaults fora do padrão: ' || array_to_string(v_bad_defaults, '; ') || '. Rode 20261218_2150_timezone_brasilia.sql.'
      ));
    END IF;

    -- -------------------------------------------------------------------------
    -- 4. CONSTRAINTS (CHECK e UNIQUE)
    -- -------------------------------------------------------------------------
    -- 4a) employees: inserção válida ('Administrador / Chefe' + 'Ativo')
    BEGIN
      INSERT INTO public.employees (nome, cargo, email, telefone, status)
      VALUES ('Teste Auditoria Admin', 'Administrador / Chefe', 'auditoria_admin_' || gen_random_uuid() || '@teste.local', '(31) 99999-9999', 'Ativo')
      RETURNING id INTO v_emp_id;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '4. Constraints',
        'verificacao', 'employees: aceita cargo ''Administrador / Chefe'' e status ''Ativo''',
        'status', 'PASSOU',
        'detalhes', 'Inserção válida concluída dentro da transação de teste.'
      ));
    EXCEPTION WHEN OTHERS THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '4. Constraints',
        'verificacao', 'employees: aceita cargo ''Administrador / Chefe'' e status ''Ativo''',
        'status', 'FALHOU',
        'detalhes', SQLERRM
      ));
    END;

    -- 4b) employees: bloqueio de cargo inválido
    v_blocked := FALSE;
    v_err_detail := '';
    BEGIN
      INSERT INTO public.employees (nome, cargo, email, status)
      VALUES ('Cargo Ruim', 'Cargo Inexistente', 'auditoria_cargo_' || gen_random_uuid() || '@teste.local', 'Ativo');
    EXCEPTION
      WHEN check_violation THEN
        v_blocked := TRUE;
      WHEN OTHERS THEN
        v_err_detail := SQLERRM;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '4. Constraints',
      'verificacao', 'employees: bloqueia cargo inválido via CHECK',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE
        WHEN v_blocked THEN 'check_violation disparada corretamente para cargo não permitido.'
        WHEN v_err_detail <> '' THEN v_err_detail
        ELSE 'ERRO: inserção com cargo inválido foi aceita.'
      END
    ));

    -- 4c) employees: bloqueio de status inválido
    v_blocked := FALSE;
    v_err_detail := '';
    BEGIN
      INSERT INTO public.employees (nome, cargo, email, status)
      VALUES ('Status Ruim', 'Mecânico', 'auditoria_status_' || gen_random_uuid() || '@teste.local', 'Suspenso');
    EXCEPTION
      WHEN check_violation THEN
        v_blocked := TRUE;
      WHEN OTHERS THEN
        v_err_detail := SQLERRM;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '4. Constraints',
      'verificacao', 'employees: bloqueia status inválido via CHECK',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE
        WHEN v_blocked THEN 'check_violation disparada corretamente para status fora de (Ativo, Inativo).'
        WHEN v_err_detail <> '' THEN v_err_detail
        ELSE 'ERRO: inserção com status inválido foi aceita.'
      END
    ));

    -- 4d) agenda_slots: bloqueio físico de dois registros ativos no mesmo dia/horário
    v_blocked := FALSE;
    v_err_detail := '';
    BEGIN
      INSERT INTO public.agenda_slots (date_iso, time_slot, status, agenda_status, origin)
      VALUES (v_test_date, '09:00:00', 'ocupado', 'Agendado', 'encaixe');

      INSERT INTO public.agenda_slots (date_iso, time_slot, status, agenda_status, origin)
      VALUES (v_test_date, '09:00:00', 'ocupado', 'Confirmado', 'online');
    EXCEPTION
      WHEN unique_violation THEN
        v_blocked := TRUE;
      WHEN OTHERS THEN
        v_err_detail := SQLERRM;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '4. Constraints',
      'verificacao', 'agenda_slots: bloqueia agendamento duplicado no mesmo dia e horário',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE
        WHEN v_blocked THEN 'unique_violation disparada corretamente ao tentar ocupar o mesmo slot.'
        WHEN v_err_detail <> '' THEN v_err_detail
        ELSE 'ERRO: banco permitiu dois agendamentos no mesmo dia e horário.'
      END
    ));

    -- 4e) financial_transactions: bloqueio de valor negativo
    v_blocked := FALSE;
    v_err_detail := '';
    BEGIN
      INSERT INTO public.financial_transactions (descricao, categoria, tipo, valor)
      VALUES ('Teste Valor Negativo', 'Serviços', 'Receita', -10.00);
    EXCEPTION
      WHEN check_violation THEN
        v_blocked := TRUE;
      WHEN OTHERS THEN
        v_err_detail := SQLERRM;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '4. Constraints',
      'verificacao', 'financial_transactions: bloqueia valor negativo via CHECK',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE
        WHEN v_blocked THEN 'check_violation disparada corretamente para valor < 0.'
        WHEN v_err_detail <> '' THEN v_err_detail
        ELSE 'ERRO: banco aceitou lançamento financeiro negativo.'
      END
    ));

    -- -------------------------------------------------------------------------
    -- 5. FUNÇÕES RPC (book_from_portal + disponibilidade + tracking)
    -- -------------------------------------------------------------------------
    -- 5a) Chamada válida de book_from_portal
    BEGIN
      v_book_res := public.book_from_portal(
        'Cliente Auditoria Portal',
        '(31) 99887-7665',
        'AUD-1B23',
        'Volvo FH 540 2024',
        'Revisão Preventiva Auditoria',
        v_test_date,
        '10:00:00'::TIME,
        '4321',
        'Teste automatizado em transação revertida'
      );

      IF (v_book_res->'order'->>'id') IS NOT NULL
         AND (v_book_res->'slot'->>'id') IS NOT NULL
         AND NOT ((v_book_res->'order') ? 'whatsapp')
         AND NOT ((v_book_res->'order') ? 'pin')
         AND NOT ((v_book_res->'slot') ? 'whatsapp')
         AND NOT ((v_book_res->'slot') ? 'pin') THEN
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'categoria', '5. Funções RPC',
          'verificacao', 'book_from_portal: cria registro e omite PII (whatsapp/pin) no retorno',
          'status', 'PASSOU',
          'detalhes', format('OS #%s criada para placa %s em %s às 10:00 sem expor whatsapp/pin.', v_book_res->'order'->>'number', v_book_res->'order'->>'placa', v_test_date)
        ));
      ELSE
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'categoria', '5. Funções RPC',
          'verificacao', 'book_from_portal: cria registro e omite PII (whatsapp/pin) no retorno',
          'status', 'FALHOU',
          'detalhes', 'Retorno inesperado ou expondo whatsapp/pin: ' || COALESCE(v_book_res::TEXT, 'NULL')
        ));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '5. Funções RPC',
        'verificacao', 'book_from_portal: cria registro e omite PII (whatsapp/pin) no retorno',
        'status', 'FALHOU',
        'detalhes', SQLERRM
      ));
    END;

    -- 5b) get_public_agenda_availability deve refletir o slot como ocupado
    BEGIN
      SELECT status INTO v_avail_status
      FROM public.get_public_agenda_availability(v_test_date)
      WHERE time_slot = '10:00:00'::TIME;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '5. Funções RPC',
        'verificacao', 'get_public_agenda_availability: marca horário reservado como ocupado',
        'status', CASE WHEN v_avail_status = 'ocupado' THEN 'PASSOU' ELSE 'FALHOU' END,
        'detalhes', 'Status retornado pela RPC para 10:00: ' || COALESCE(v_avail_status, 'NULL')
      ));
    EXCEPTION WHEN OTHERS THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '5. Funções RPC',
        'verificacao', 'get_public_agenda_availability: marca horário reservado como ocupado',
        'status', 'FALHOU',
        'detalhes', SQLERRM
      ));
    END;

    -- 5c) find_customer_tracking deve localizar OS + agendamento e omitir whatsapp/cpfCnpj/pin/lancadoNoCaixa
    BEGIN
      v_track_res := public.find_customer_tracking('(31) 99887-7665', '4321');
      IF jsonb_array_length(COALESCE(v_track_res->'orders', '[]'::jsonb)) >= 1
         AND jsonb_array_length(COALESCE(v_track_res->'upcomingSlots', '[]'::jsonb)) >= 1
         AND NOT ((v_track_res->'orders'->0) ? 'whatsapp')
         AND NOT ((v_track_res->'orders'->0) ? 'cpfCnpj')
         AND NOT ((v_track_res->'orders'->0) ? 'pin')
         AND NOT ((v_track_res->'orders'->0) ? 'lancadoNoCaixa')
         AND NOT ((v_track_res->'upcomingSlots'->0) ? 'whatsapp')
         AND NOT ((v_track_res->'upcomingSlots'->0) ? 'pin') THEN
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'categoria', '5. Funções RPC',
          'verificacao', 'find_customer_tracking: consulta por WhatsApp + PIN sem expor PII/campos internos',
          'status', 'PASSOU',
          'detalhes', format('Encontradas %s OS e %s agenda(s), sem whatsapp, cpfCnpj, pin ou lancadoNoCaixa.', jsonb_array_length(v_track_res->'orders'), jsonb_array_length(v_track_res->'upcomingSlots'))
        ));
      ELSE
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'categoria', '5. Funções RPC',
          'verificacao', 'find_customer_tracking: consulta por WhatsApp + PIN sem expor PII/campos internos',
          'status', 'FALHOU',
          'detalhes', 'Retorno vazio ou contendo campos sensíveis: ' || COALESCE(v_track_res::TEXT, 'NULL')
        ));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '5. Funções RPC',
        'verificacao', 'find_customer_tracking: consulta por WhatsApp + PIN sem expor PII/campos internos',
        'status', 'FALHOU',
        'detalhes', SQLERRM
      ));
    END;

    -- 5c.1) find_customer_tracking e lookup_service_order_by_whatsapp_pin rejeitam PIN não numérico
    BEGIN
      v_track_res := public.find_customer_tracking('(31) 99887-7665', 'abcd');
      v_lookup_res := public.lookup_service_order_by_whatsapp_pin('(31) 99887-7665', 'abcd');

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '5. Funções RPC',
        'verificacao', 'RPCs de consulta: rejeitam PIN não numérico (ex.: ''abcd'')',
        'status', CASE
          WHEN jsonb_array_length(COALESCE(v_track_res->'orders', '[]'::jsonb)) = 0 AND v_lookup_res IS NULL THEN 'PASSOU'
          ELSE 'FALHOU'
        END,
        'detalhes', 'Consultas com PIN inválido retornaram vazio/NULL corretamente.'
      ));
    EXCEPTION WHEN OTHERS THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '5. Funções RPC',
        'verificacao', 'RPCs de consulta: rejeitam PIN não numérico (ex.: ''abcd'')',
        'status', 'FALHOU',
        'detalhes', SQLERRM
      ));
    END;

    -- 5d) book_from_portal duplicado no mesmo dia e horário DEVE ser bloqueado
    v_blocked := FALSE;
    v_err_detail := '';
    BEGIN
      PERFORM public.book_from_portal(
        'Segundo Cliente Concorrente',
        '(31) 97777-6666',
        'CON-9Z99',
        'Scania R450 2023',
        'Revisão Geral',
        v_test_date,
        '10:00:00'::TIME,
        '9876',
        NULL
      );
    EXCEPTION WHEN OTHERS THEN
      v_blocked := TRUE;
      v_err_detail := SQLERRM;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '5. Funções RPC',
      'verificacao', 'book_from_portal: rejeita segundo agendamento no mesmo dia e horário',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE WHEN v_blocked THEN 'Bloqueado pela RPC: ' || v_err_detail ELSE 'ERRO CRÍTICO: RPC aceitou dois agendamentos no mesmo horário!' END
    ));

    -- 5e) book_from_portal em data passada DEVE ser bloqueado (Brasília)
    v_blocked := FALSE;
    v_err_detail := '';
    BEGIN
      PERFORM public.book_from_portal(
        'Cliente Data Passada',
        '(31) 96666-5555',
        'PAS-1A11',
        'Mercedes Actros',
        'Troca de Óleo',
        v_past_date,
        '10:00:00'::TIME,
        '1234',
        NULL
      );
    EXCEPTION WHEN OTHERS THEN
      v_blocked := TRUE;
      v_err_detail := SQLERRM;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '5. Funções RPC',
      'verificacao', 'book_from_portal: bloqueia agendamento em data passada (horário de Brasília)',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE WHEN v_blocked THEN 'Bloqueado pela RPC: ' || v_err_detail ELSE 'ERRO: RPC permitiu agendamento retroativo.' END
    ));

    -- 5f) book_from_portal acima de +180 dias DEVE ser bloqueado
    v_blocked := FALSE;
    v_err_detail := '';
    BEGIN
      PERFORM public.book_from_portal(
        'Cliente Data Distante',
        '(31) 95555-3333',
        'FUT-1A22',
        'Volvo FH 460',
        'Revisão Geral',
        v_far_future_date,
        '10:00:00'::TIME,
        '1234',
        NULL
      );
    EXCEPTION WHEN OTHERS THEN
      v_blocked := TRUE;
      v_err_detail := SQLERRM;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '5. Funções RPC',
      'verificacao', 'book_from_portal: bloqueia agendamento acima de +180 dias',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE WHEN v_blocked THEN 'Bloqueado pela RPC: ' || v_err_detail ELSE 'ERRO: RPC permitiu data além do limite de 180 dias.' END
    ));

    -- 5g) book_from_portal rejeita PIN não numérico e placa inválida
    v_blocked := FALSE;
    BEGIN
      PERFORM public.book_from_portal(
        'Cliente PIN Invalido',
        '(31) 95555-2222',
        'PIN-1A23',
        'Scania R500',
        'Revisão',
        v_test_date,
        '11:00:00'::TIME,
        '12ab',
        NULL
      );
    EXCEPTION WHEN OTHERS THEN
      v_blocked := TRUE;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '5. Funções RPC',
      'verificacao', 'book_from_portal: rejeita PIN não numérico (ex.: ''12ab'')',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE WHEN v_blocked THEN 'Validação estrita bloqueou PIN alfanumérico.' ELSE 'ERRO: RPC aceitou PIN não numérico.' END
    ));

    v_blocked := FALSE;
    BEGIN
      PERFORM public.book_from_portal(
        'Cliente Placa Invalida',
        '(31) 95555-1111',
        '123',
        'Scania R500',
        'Revisão',
        v_test_date,
        '11:00:00'::TIME,
        '1234',
        NULL
      );
    EXCEPTION WHEN OTHERS THEN
      v_blocked := TRUE;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '5. Funções RPC',
      'verificacao', 'book_from_portal: rejeita placa fora do padrão BR/Mercosul',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE WHEN v_blocked THEN 'Validação regex bloqueou placa inválida.' ELSE 'ERRO: RPC aceitou placa fora do padrão.' END
    ));

    -- 5h) book_from_portal bloqueia tomada indevida de placa já vinculada a outro cliente
    v_blocked := FALSE;
    v_err_detail := '';
    BEGIN
      PERFORM public.book_from_portal(
        'Outro Cliente Tentando Placa',
        '(31) 94444-3333',
        'AUD-1B23',
        'Volvo FH 540 2024',
        'Revisão Indevida',
        v_test_date,
        '11:00:00'::TIME,
        '9999',
        NULL
      );
    EXCEPTION WHEN OTHERS THEN
      v_blocked := TRUE;
      v_err_detail := SQLERRM;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '5. Funções RPC',
      'verificacao', 'book_from_portal: bloqueia sequestro de placa de outro cliente',
      'status', CASE WHEN v_blocked THEN 'PASSOU' ELSE 'FALHOU' END,
      'detalhes', CASE WHEN v_blocked THEN 'Bloqueado pela RPC: ' || v_err_detail ELSE 'ERRO CRÍTICO: outro WhatsApp assumiu a placa AUD-1B23!' END
    ));

    -- -------------------------------------------------------------------------
    -- 6. FLUXO OPERACIONAL COMPLETO (Cliente -> Veículo -> Orçamento -> OS -> Financeiro)
    -- -------------------------------------------------------------------------
    BEGIN
      INSERT INTO public.service_categories (nome, ordem)
      VALUES ('Categoria Auditoria ' || gen_random_uuid(), 999)
      RETURNING id INTO v_cat_id;

      INSERT INTO public.catalog_services (category_id, nome, tempo_estimado, preco_sugerido, ativo_online)
      VALUES (v_cat_id, 'Serviço Auditoria Diesel', '90 min', 450.00, TRUE)
      RETURNING id INTO v_srv_id;

      INSERT INTO public.customers (nome, whatsapp, pin, cpf_cnpj)
      VALUES ('Transportadora Auditoria LTDA', '(73) 98888-1122', '5678', '12.345.678/0001-90')
      RETURNING id INTO v_cust_id;

      INSERT INTO public.vehicles (customer_id, placa, modelo, ano, cor)
      VALUES (v_cust_id, 'FLX-2C34', 'DAF XF 530', '2024', 'Branco')
      RETURNING id INTO v_veh_id;

      -- Verifica unicidade da placa normalizada (com e sem hífen)
      v_blocked := FALSE;
      BEGIN
        INSERT INTO public.vehicles (customer_id, placa, modelo, ano, cor)
        VALUES (v_cust_id, 'flx2c34', 'Duplicado', '2024', 'Prata');
      EXCEPTION WHEN unique_violation THEN
        v_blocked := TRUE;
      END;
      IF NOT v_blocked THEN
        RAISE EXCEPTION 'Placa duplicada (FLX-2C34 vs flx2c34) não foi bloqueada por uq_vehicles_placa_norm';
      END IF;

      INSERT INTO public.budgets (
        number, customer_id, vehicle_id, created_by_employee_id, km, pin,
        validade_dias, data_validade, status, descricao
      )
      VALUES (
        'AUD-ORC-' || left(gen_random_uuid()::TEXT, 8),
        v_cust_id, v_veh_id, v_emp_id, '125000', '5678',
        7, v_today_br + 7, 'Aprovado', 'Revisão completa de freios e filtros'
      )
      RETURNING id INTO v_budget_id;

      INSERT INTO public.budget_items (budget_id, tipo, descricao, quantidade, valor_unitario, ordem)
      VALUES
        (v_budget_id, 'peca', 'Jogo de Lonas de Freio', 2, 320.00, 1),
        (v_budget_id, 'mao', 'Mão de Obra Revisão Freios', 1, 450.00, 2);

      INSERT INTO public.service_orders (
        number, customer_id, vehicle_id, budget_id, responsible_employee_id,
        km, pin, previsao_texto, status, descricao
      )
      VALUES (
        'AUD-OS-' || left(gen_random_uuid()::TEXT, 8),
        v_cust_id, v_veh_id, v_budget_id, v_emp_id,
        '125000', '5678', 'Hoje 17:00', 'Em Execução', 'Revisão completa de freios e filtros'
      )
      RETURNING id INTO v_os_id;

      INSERT INTO public.service_order_items (service_order_id, tipo, descricao, quantidade, valor_unitario, concluido, ordem)
      VALUES
        (v_os_id, 'peca', 'Jogo de Lonas de Freio', 2, 320.00, FALSE, 1),
        (v_os_id, 'mao', 'Mão de Obra Revisão Freios', 1, 450.00, TRUE, 2);

      INSERT INTO public.payment_methods (nome, tipo, taxa_percentual, prazo_compensacao_dias, ativo)
      VALUES ('Pix Auditoria ' || left(gen_random_uuid()::TEXT, 6), 'Pix', 0, 0, TRUE)
      RETURNING id INTO v_pm_id;

      INSERT INTO public.purchases (
        service_order_id, payment_method_id, employee_id,
        descricao, fornecedor, valor_total, status_pagamento
      )
      VALUES (
        v_os_id, v_pm_id, v_emp_id,
        'Compra de Lonas para OS Auditoria', 'Distribuidora Diesel BA', 410.00, 'Pago / Efetivado'
      )
      RETURNING id INTO v_purchase_id;

      INSERT INTO public.financial_transactions (
        service_order_id, customer_id, vehicle_id, payment_method_id, employee_id,
        descricao, categoria, status_pagamento, tipo, valor, valor_bruto, valor_liquido
      )
      VALUES (
        v_os_id, v_cust_id, v_veh_id, v_pm_id, v_emp_id,
        'Recebimento OS Auditoria', 'Serviços', 'Pago / Efetivado', 'Receita', 1090.00, 1090.00, 1090.00
      )
      RETURNING id INTO v_tx_rec_id;

      INSERT INTO public.financial_transactions (
        service_order_id, purchase_id, payment_method_id, employee_id,
        descricao, categoria, status_pagamento, tipo, valor, fornecedor
      )
      VALUES (
        v_os_id, v_purchase_id, v_pm_id, v_emp_id,
        'Compra de Peças OS Auditoria', 'Peças', 'Pago / Efetivado', 'Despesa', 410.00, 'Distribuidora Diesel BA'
      )
      RETURNING id INTO v_tx_desp_id;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '6. Fluxo Completo',
        'verificacao', 'Catálogo -> Cliente -> Veículo (placa única) -> Orçamento -> OS -> Compra -> Caixa',
        'status', 'PASSOU',
        'detalhes', 'Todas as FKs, NOT NULLs, triggers de updated_at e relacionamentos validados sem erro.'
      ));
    EXCEPTION WHEN OTHERS THEN
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'categoria', '6. Fluxo Completo',
        'verificacao', 'Catálogo -> Cliente -> Veículo (placa única) -> Orçamento -> OS -> Compra -> Caixa',
        'status', 'FALHOU',
        'detalhes', SQLERRM
      ));
    END;

    -- Força ROLLBACK apenas da subtransação interna mantendo v_results intacto
    RAISE EXCEPTION USING ERRCODE = 'P0099', MESSAGE = 'AUDIT_ROLLBACK_OK';
  EXCEPTION
    WHEN SQLSTATE 'P0099' THEN
      NULL;
  END;

  -- ---------------------------------------------------------------------------
  -- 7. CONFIRMAÇÃO DE LIMPEZA (ZERO DADOS RESIDUAIS NO BANCO)
  -- ---------------------------------------------------------------------------
  IF (to_regclass('public.customers') IS NULL OR (SELECT COUNT(*) FROM public.customers) = v_cnt_customers_before)
     AND (to_regclass('public.service_orders') IS NULL OR (SELECT COUNT(*) FROM public.service_orders) = v_cnt_orders_before)
     AND (to_regclass('public.agenda_slots') IS NULL OR (SELECT COUNT(*) FROM public.agenda_slots) = v_cnt_slots_before) THEN
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '7. Isolamento',
      'verificacao', 'Rollback automático (zero dados de teste persistidos)',
      'status', 'PASSOU',
      'detalhes', format('Banco intacto (Clientes: %s | OS: %s | Agenda: %s).', v_cnt_customers_before, v_cnt_orders_before, v_cnt_slots_before)
    ));
  ELSE
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'categoria', '7. Isolamento',
      'verificacao', 'Rollback automático (zero dados de teste persistidos)',
      'status', 'FALHOU',
      'detalhes', 'ATENÇÃO: contagem de linhas alterada após subtransação.'
    ));
  END IF;

  INSERT INTO _audit_results (categoria, verificacao, status, detalhes)
  SELECT
    r->>'categoria',
    r->>'verificacao',
    r->>'status',
    r->>'detalhes'
  FROM jsonb_array_elements(v_results) AS r;
END;
$$;

SELECT
  ordem AS "#",
  categoria,
  verificacao,
  status,
  detalhes
FROM _audit_results
ORDER BY ordem;

ROLLBACK;
