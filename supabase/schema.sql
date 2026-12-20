-- =============================================================================
-- TRUCK CENTER BR101 — Schema Relacional Completo para Supabase (PostgreSQL)
-- =============================================================================
--
-- VISÃO GERAL DA ARQUITETURA E COMUNICAÇÃO ENTRE TABELAS:
--
-- 1. Autenticação e Equipe:
--    - `employees` vincula-se 1:1 a `auth.users` (`auth_user_id`), sem armazenar
--      senhas em texto puro. Guarda cargo, status e permissões granulares (JSONB).
--
-- 2. Configurações e Portal Público:
--    - `workshop_settings` (singleton id=1) armazena dados da oficina, horários,
--      garantia, marca d'água, status aberto/fechado e cabeçalho da vitrine.
--    - `structure_highlights` e `showcase_items` alimentam a vitrine pública.
--    - `showcase_items.service_id` -> `catalog_services.id` (opcional).
--    - `catalog_services.category_id` -> `service_categories.id`.
--
-- 3. Fluxo Operacional (Cliente -> Veículo -> Orçamento -> OS -> Agenda):
--    - `customers` (1) ---> (N) `vehicles` (placa normalizada única).
--    - `budgets` referencia `customers`, `vehicles` e `employees` (criador),
--      e possui itens filhos em `budget_items` (peças e mão de obra).
--    - `service_orders` referencia `customers`, `vehicles`, `budgets` (quando
--      convertida de orçamento) e `employees` (responsável técnico), e possui
--      itens filhos em `service_order_items` (peças + checklist de mão de obra).
--    - `agenda_slots` referencia `customers`, `vehicles`, `catalog_services`,
--      `service_orders` (quando o agendamento vira OS) e `employees`.
--
-- 4. Fluxo Financeiro (Formas de Pagamento -> Recorrências -> Compras -> Caixa):
--    - `payment_methods` define taxas (%) e prazos de compensação.
--    - `recurring_expenses` referencia `payment_methods` para gerar despesas.
--    - `purchases` referencia `service_orders` (compra vinculada a OS),
--      `payment_methods` e `employees`.
--    - `financial_transactions` centraliza Receitas e Despesas (bruto, desconto,
--      taxa, líquido), referenciando `service_orders`, `customers`, `vehicles`,
--      `purchases`, `recurring_expenses`, `payment_methods` e `employees`.
--
-- 5. Segurança (RLS + RPC):
--    - Todas as tabelas possuem Row Level Security (RLS) ativado.
--    - Leitura pública liberada apenas para dados institucionais/vitrine.
--    - Consulta pública de OS pelo Portal do Cliente ocorre exclusivamente via
--      função RPC `lookup_service_order_by_whatsapp_pin(whatsapp, pin)`.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Utilitário de atualização automática de updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- Utilitários oficiais de fuso horário de Brasília (America/Sao_Paulo / UTC-3)
-- -----------------------------------------------------------------------------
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

-- =============================================================================
-- 1. FUNCIONÁRIOS & PERMISSÕES (vinculado ao Supabase Auth)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  nome TEXT NOT NULL,
  cargo TEXT NOT NULL CHECK (
    cargo IN (
      'Administrador / Chefe',
      'Gerente',
      'Atendente / Recepção',
      'Mecânico',
      'Auxiliar'
    )
  ),
  email TEXT NOT NULL UNIQUE,
  telefone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Ativo' CHECK (status IN ('Ativo', 'Inativo')),
  permissoes JSONB NOT NULL DEFAULT '{}'::jsonb,
  criado_em DATE NOT NULL DEFAULT public.brasilia_today(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employees_auth_user_id ON public.employees(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_employees_email ON public.employees(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_employees_status ON public.employees(status);

CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 2. CONFIGURAÇÕES DA OFICINA E VITRINE (Portal Público)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.workshop_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  workshop_open BOOLEAN NOT NULL DEFAULT TRUE,
  nome TEXT NOT NULL,
  subtitulo TEXT NOT NULL DEFAULT '',
  cnpj TEXT NOT NULL DEFAULT '',
  telefone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  cep TEXT NOT NULL DEFAULT '',
  endereco TEXT NOT NULL DEFAULT '',
  numero TEXT NOT NULL DEFAULT '',
  uf TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  validade_orcamento_dias INTEGER NOT NULL DEFAULT 7 CHECK (validade_orcamento_dias > 0),
  horario_abertura TIME NOT NULL DEFAULT '08:00',
  horario_fechamento TIME NOT NULL DEFAULT '18:00',
  marca_dagua_ativa BOOLEAN NOT NULL DEFAULT TRUE,
  marca_dagua_texto TEXT NOT NULL DEFAULT '',
  marca_dagua_imagem_url TEXT,
  garantia_texto TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  showcase_title TEXT NOT NULL DEFAULT '',
  showcase_subtitle TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_workshop_settings_updated_at
  BEFORE UPDATE ON public.workshop_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.structure_highlights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  icone TEXT NOT NULL DEFAULT 'verified',
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_structure_highlights_updated_at
  BEFORE UPDATE ON public.structure_highlights
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 3. CATÁLOGO DE SERVIÇOS E VITRINE
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.service_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL UNIQUE,
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.catalog_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES public.service_categories(id) ON DELETE SET NULL,
  nome TEXT NOT NULL,
  tempo_estimado TEXT NOT NULL DEFAULT '',
  preco_sugerido NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (preco_sugerido >= 0),
  ativo_online BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_services_category_id ON public.catalog_services(category_id);
CREATE INDEX IF NOT EXISTS idx_catalog_services_ativo_online ON public.catalog_services(ativo_online);

CREATE TRIGGER trg_catalog_services_updated_at
  BEFORE UPDATE ON public.catalog_services
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.showcase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID REFERENCES public.catalog_services(id) ON DELETE SET NULL,
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  imagem_url TEXT NOT NULL DEFAULT '',
  badge TEXT,
  servico_relacionado TEXT,
  destaque_acao TEXT CHECK (destaque_acao IN ('green', 'blue')),
  preco NUMERIC(12, 2) CHECK (preco IS NULL OR preco >= 0),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_showcase_items_service_id ON public.showcase_items(service_id);
CREATE INDEX IF NOT EXISTS idx_showcase_items_ativo ON public.showcase_items(ativo);

CREATE TRIGGER trg_showcase_items_updated_at
  BEFORE UPDATE ON public.showcase_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Conteúdo dinâmico do Portal do Cliente (Hero, Métricas, Cards de Serviços e Contato)
CREATE TABLE IF NOT EXISTS public.site_content (
  id TEXT PRIMARY KEY DEFAULT 'main',
  hero_kicker TEXT NOT NULL DEFAULT '',
  hero_title TEXT NOT NULL DEFAULT '',
  hero_subtitle TEXT NOT NULL DEFAULT '',
  hero_metrics JSONB NOT NULL DEFAULT '[]'::jsonb,
  service_cards JSONB NOT NULL DEFAULT '[]'::jsonb,
  whatsapp_oficial TEXT NOT NULL DEFAULT '',
  endereco_br101 TEXT NOT NULL DEFAULT '',
  horario_atendimento TEXT NOT NULL DEFAULT '',
  showcase_title TEXT NOT NULL DEFAULT '',
  showcase_subtitle TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_site_content_updated_at
  BEFORE UPDATE ON public.site_content
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 4. CLIENTES E VEÍCULOS
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  whatsapp_digits TEXT GENERATED ALWAYS AS (regexp_replace(whatsapp, '\D', '', 'g')) STORED,
  pin CHAR(4) NOT NULL,
  cpf_cnpj TEXT,
  ultima_visita DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_whatsapp_digits ON public.customers(whatsapp_digits);
CREATE INDEX IF NOT EXISTS idx_customers_cpf_cnpj ON public.customers(cpf_cnpj) WHERE cpf_cnpj IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_customers_nome ON public.customers(nome);

CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  placa TEXT NOT NULL,
  placa_norm TEXT GENERATED ALWAYS AS (UPPER(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g'))) STORED,
  modelo TEXT NOT NULL,
  ano TEXT NOT NULL DEFAULT '-',
  cor TEXT NOT NULL DEFAULT '-',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_vehicles_placa_norm UNIQUE (placa_norm)
);

CREATE INDEX IF NOT EXISTS idx_vehicles_customer_id ON public.vehicles(customer_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_placa_norm ON public.vehicles(placa_norm);

CREATE TRIGGER trg_vehicles_updated_at
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 5. ORÇAMENTOS E ITENS DO ORÇAMENTO
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  created_by_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  km TEXT DEFAULT '',
  pin CHAR(4),
  data_criacao DATE NOT NULL DEFAULT public.brasilia_today(),
  validade_dias INTEGER NOT NULL DEFAULT 7 CHECK (validade_dias > 0),
  data_validade DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Aberto / Enviado' CHECK (
    status IN (
      'Aberto / Enviado',
      'Aprovado',
      'Convertido em OS',
      'Recusado',
      'Expirado'
    )
  ),
  descricao TEXT NOT NULL DEFAULT '',
  observacoes TEXT,
  informacoes_veiculo TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_budgets_number ON public.budgets(number);
CREATE INDEX IF NOT EXISTS idx_budgets_status ON public.budgets(status);
CREATE INDEX IF NOT EXISTS idx_budgets_data_criacao ON public.budgets(data_criacao);
CREATE INDEX IF NOT EXISTS idx_budgets_data_validade ON public.budgets(data_validade);
CREATE INDEX IF NOT EXISTS idx_budgets_customer_id ON public.budgets(customer_id);
CREATE INDEX IF NOT EXISTS idx_budgets_vehicle_id ON public.budgets(vehicle_id);

CREATE TRIGGER trg_budgets_updated_at
  BEFORE UPDATE ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.budget_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_id UUID NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('peca', 'mao')),
  descricao TEXT NOT NULL,
  quantidade NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  valor_unitario NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (valor_unitario >= 0),
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_budget_items_budget_id ON public.budget_items(budget_id);

-- =============================================================================
-- 6. ORDENS DE SERVIÇO (OS), AVARIAS/CHECKLIST E ITENS
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.service_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  budget_id UUID REFERENCES public.budgets(id) ON DELETE SET NULL,
  responsible_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  km TEXT NOT NULL DEFAULT '',
  pin CHAR(4) NOT NULL,
  data_entrada DATE NOT NULL DEFAULT public.brasilia_today(),
  previsao_entrega DATE NOT NULL DEFAULT public.brasilia_today(),
  data_entrega DATE,
  previsao_texto TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Aguardando Avaliação' CHECK (
    status IN (
      'Aguardando Avaliação',
      'Orçamento Pendente',
      'Aprovado',
      'Em Execução',
      'Aguardando Peça',
      'Pronto',
      'Entregue'
    )
  ),
  descricao TEXT NOT NULL DEFAULT '',
  nota_progresso TEXT NOT NULL DEFAULT '',
  -- Registro de avarias de entrada, condições e observações do veículo
  informacoes_veiculo TEXT,
  lancado_no_caixa BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_orders_number ON public.service_orders(number);
CREATE INDEX IF NOT EXISTS idx_service_orders_status ON public.service_orders(status);
CREATE INDEX IF NOT EXISTS idx_service_orders_data_entrada ON public.service_orders(data_entrada);
CREATE INDEX IF NOT EXISTS idx_service_orders_previsao_entrega ON public.service_orders(previsao_entrega);
CREATE INDEX IF NOT EXISTS idx_service_orders_customer_id ON public.service_orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_service_orders_vehicle_id ON public.service_orders(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_service_orders_budget_id ON public.service_orders(budget_id);

CREATE TRIGGER trg_service_orders_updated_at
  BEFORE UPDATE ON public.service_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.service_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id UUID NOT NULL REFERENCES public.service_orders(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('peca', 'mao')),
  descricao TEXT NOT NULL,
  quantidade NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  valor_unitario NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (valor_unitario >= 0),
  -- Campo usado como checklist de conclusão para itens de mão de obra
  concluido BOOLEAN NOT NULL DEFAULT FALSE,
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_order_items_os_id ON public.service_order_items(service_order_id);

-- =============================================================================
-- 7. AGENDA E ENCAIXES
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agenda_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date_iso DATE NOT NULL,
  time_slot TIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'livre' CHECK (status IN ('ocupado', 'livre', 'bloqueado')),
  agenda_status TEXT CHECK (
    agenda_status IN (
      'Agendado',
      'Confirmado',
      'Chegou',
      'Convertido em OS',
      'Falta',
      'Cancelado'
    )
  ),
  origin TEXT CHECK (origin IN ('online', 'encaixe')),
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  service_id UUID REFERENCES public.catalog_services(id) ON DELETE SET NULL,
  service_order_id UUID REFERENCES public.service_orders(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  servico_nome TEXT,
  informacoes_veiculo TEXT,
  pin CHAR(4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_agenda_slots_date_time UNIQUE (date_iso, time_slot)
);

CREATE INDEX IF NOT EXISTS idx_agenda_slots_date_time ON public.agenda_slots(date_iso, time_slot);
CREATE UNIQUE INDEX IF NOT EXISTS uq_agenda_slots_active_date_time
  ON public.agenda_slots (date_iso, time_slot)
  WHERE status = 'ocupado'
    AND COALESCE(agenda_status, 'Agendado') NOT IN ('Cancelado', 'Falta');
CREATE INDEX IF NOT EXISTS idx_agenda_slots_status ON public.agenda_slots(status);
CREATE INDEX IF NOT EXISTS idx_agenda_slots_agenda_status ON public.agenda_slots(agenda_status);
CREATE INDEX IF NOT EXISTS idx_agenda_slots_customer_id ON public.agenda_slots(customer_id);
CREATE INDEX IF NOT EXISTS idx_agenda_slots_vehicle_id ON public.agenda_slots(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_agenda_slots_os_id ON public.agenda_slots(service_order_id);

CREATE TRIGGER trg_agenda_slots_updated_at
  BEFORE UPDATE ON public.agenda_slots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 8. FINANCEIRO: FORMAS DE PAGAMENTO, RECORRÊNCIAS, COMPRAS E TRANSAÇÕES
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL UNIQUE,
  tipo TEXT NOT NULL CHECK (
    tipo IN (
      'Pix',
      'Dinheiro',
      'Cartão de Débito',
      'Cartão de Crédito',
      'Boleto',
      'Transferência',
      'Outro'
    )
  ),
  taxa_percentual NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (taxa_percentual >= 0 AND taxa_percentual <= 100),
  prazo_compensacao_dias INTEGER NOT NULL DEFAULT 0 CHECK (prazo_compensacao_dias >= 0),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_ativo ON public.payment_methods(ativo);

CREATE TRIGGER trg_payment_methods_updated_at
  BEFORE UPDATE ON public.payment_methods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.recurring_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_method_id UUID REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL,
  valor_padrao NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (valor_padrao >= 0),
  frequencia TEXT NOT NULL CHECK (frequencia IN ('Mensal', 'Quinzenal', 'Semanal', 'Anual')),
  dia_vencimento SMALLINT NOT NULL CHECK (dia_vencimento BETWEEN 1 AND 31),
  status TEXT NOT NULL DEFAULT 'Ativa' CHECK (status IN ('Ativa', 'Pausada')),
  ultimo_mes_gerado TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recurring_expenses_status ON public.recurring_expenses(status);

CREATE TRIGGER trg_recurring_expenses_updated_at
  BEFORE UPDATE ON public.recurring_expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id UUID REFERENCES public.service_orders(id) ON DELETE SET NULL,
  payment_method_id UUID REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  descricao TEXT NOT NULL,
  fornecedor TEXT NOT NULL,
  nota_recibo TEXT,
  data_compra DATE NOT NULL DEFAULT public.brasilia_today(),
  valor_total NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  status_pagamento TEXT NOT NULL DEFAULT 'Pago / Efetivado' CHECK (
    status_pagamento IN ('Pago / Efetivado', 'Pendente / A Pagar')
  ),
  observacoes TEXT,
  estornado BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_purchases_data_compra ON public.purchases(data_compra);
CREATE INDEX IF NOT EXISTS idx_purchases_service_order_id ON public.purchases(service_order_id);
CREATE INDEX IF NOT EXISTS idx_purchases_status_pagamento ON public.purchases(status_pagamento);

CREATE TRIGGER trg_purchases_updated_at
  BEFORE UPDATE ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id UUID REFERENCES public.service_orders(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  purchase_id UUID REFERENCES public.purchases(id) ON DELETE SET NULL,
  recurring_expense_id UUID REFERENCES public.recurring_expenses(id) ON DELETE SET NULL,
  payment_method_id UUID REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  data_lancamento DATE NOT NULL DEFAULT public.brasilia_today(),
  data_vencimento DATE,
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL,
  status_pagamento TEXT NOT NULL DEFAULT 'Pago / Efetivado' CHECK (
    status_pagamento IN ('Pago / Efetivado', 'Pendente / A Pagar')
  ),
  tipo TEXT NOT NULL CHECK (tipo IN ('Receita', 'Despesa')),
  valor NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  valor_bruto NUMERIC(12, 2) CHECK (valor_bruto IS NULL OR valor_bruto >= 0),
  desconto_tipo TEXT CHECK (desconto_tipo IN ('percentual', 'valor')),
  desconto_valor NUMERIC(12, 2) DEFAULT 0 CHECK (desconto_valor IS NULL OR desconto_valor >= 0),
  valor_desconto NUMERIC(12, 2) DEFAULT 0 CHECK (valor_desconto IS NULL OR valor_desconto >= 0),
  taxa_percentual NUMERIC(6, 2) DEFAULT 0 CHECK (taxa_percentual IS NULL OR (taxa_percentual >= 0 AND taxa_percentual <= 100)),
  valor_taxa NUMERIC(12, 2) DEFAULT 0 CHECK (valor_taxa IS NULL OR valor_taxa >= 0),
  valor_liquido NUMERIC(12, 2) CHECK (valor_liquido IS NULL OR valor_liquido >= 0),
  fornecedor TEXT,
  nota_recibo TEXT,
  observacoes TEXT,
  competencia_mes TEXT,
  estornado BOOLEAN NOT NULL DEFAULT FALSE,
  estornado_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fin_tx_data_lancamento ON public.financial_transactions(data_lancamento);
CREATE INDEX IF NOT EXISTS idx_fin_tx_data_vencimento ON public.financial_transactions(data_vencimento);
CREATE INDEX IF NOT EXISTS idx_fin_tx_tipo_status ON public.financial_transactions(tipo, status_pagamento);
CREATE INDEX IF NOT EXISTS idx_fin_tx_service_order_id ON public.financial_transactions(service_order_id);
CREATE INDEX IF NOT EXISTS idx_fin_tx_purchase_id ON public.financial_transactions(purchase_id);
CREATE INDEX IF NOT EXISTS idx_fin_tx_recurring_id ON public.financial_transactions(recurring_expense_id);
CREATE INDEX IF NOT EXISTS idx_fin_tx_estornado ON public.financial_transactions(estornado);

CREATE TRIGGER trg_financial_transactions_updated_at
  BEFORE UPDATE ON public.financial_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 9. FUNÇÕES AUXILIARES DE AUTORIZAÇÃO (RLS)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.is_active_employee()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.auth_user_id = auth.uid()
      AND e.status = 'Ativo'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(section_key TEXT, perm_key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.auth_user_id = auth.uid()
      AND e.status = 'Ativo'
      AND (
        e.cargo = 'Administrador / Chefe'
        OR COALESCE((e.permissoes -> section_key ->> perm_key)::BOOLEAN, FALSE)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_any_finance_permission()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.auth_user_id = auth.uid()
      AND e.status = 'Ativo'
      AND (
        e.cargo = 'Administrador / Chefe'
        OR COALESCE((e.permissoes -> 'financeiro' ->> 'contasReceber')::BOOLEAN, FALSE)
        OR COALESCE((e.permissoes -> 'financeiro' ->> 'contasPagar')::BOOLEAN, FALSE)
        OR COALESCE((e.permissoes -> 'financeiro' ->> 'compras')::BOOLEAN, FALSE)
        OR COALESCE((e.permissoes -> 'financeiro' ->> 'relatorios')::BOOLEAN, FALSE)
        OR COALESCE((e.permissoes -> 'financeiro' ->> 'lucro')::BOOLEAN, FALSE)
        OR COALESCE((e.permissoes -> 'financeiro' ->> 'formasPagamento')::BOOLEAN, FALSE)
        OR COALESCE((e.permissoes -> 'financeiro' ->> 'recorrencia')::BOOLEAN, FALSE)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_employee() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_employee() TO authenticated;

REVOKE ALL ON FUNCTION public.has_permission(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.has_any_finance_permission() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_any_finance_permission() TO authenticated;

-- =============================================================================
-- 10. ATIVAÇÃO DE RLS E PRIVILÉGIOS EM TODAS AS TABELAS
-- =============================================================================
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workshop_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.structure_highlights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agenda_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;

-- Defesa em profundidade: revoga privilégios diretos do papel anon nas tabelas privadas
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

-- -----------------------------------------------------------------------------
-- Políticas: EMPLOYEES
-- -----------------------------------------------------------------------------
CREATE POLICY "employees_select_own_or_admin"
  ON public.employees FOR SELECT
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR public.has_permission('configuracoes', 'gerenciarFuncionarios')
  );

CREATE POLICY "employees_insert_admin"
  ON public.employees FOR INSERT
  TO authenticated
  WITH CHECK (public.has_permission('configuracoes', 'gerenciarFuncionarios'));

CREATE POLICY "employees_update_admin"
  ON public.employees FOR UPDATE
  TO authenticated
  USING (public.has_permission('configuracoes', 'gerenciarFuncionarios'))
  WITH CHECK (public.has_permission('configuracoes', 'gerenciarFuncionarios'));

CREATE POLICY "employees_delete_admin"
  ON public.employees FOR DELETE
  TO authenticated
  USING (public.has_permission('configuracoes', 'gerenciarFuncionarios'));

-- -----------------------------------------------------------------------------
-- Políticas: PORTAL PÚBLICO (Configurações, Diferenciais, Vitrine, Catálogo)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "workshop_settings_public_select" ON public.workshop_settings;
CREATE POLICY "workshop_settings_public_select"
  ON public.workshop_settings FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "workshop_settings_admin_write"
  ON public.workshop_settings FOR ALL
  TO authenticated
  USING (
    public.has_permission('configuracoes', 'editarOficina')
    OR public.has_permission('configuracoes', 'editarVitrine')
  )
  WITH CHECK (
    public.has_permission('configuracoes', 'editarOficina')
    OR public.has_permission('configuracoes', 'editarVitrine')
  );

DROP POLICY IF EXISTS "structure_highlights_public_select" ON public.structure_highlights;
CREATE POLICY "structure_highlights_public_select"
  ON public.structure_highlights FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "structure_highlights_admin_write"
  ON public.structure_highlights FOR ALL
  TO authenticated
  USING (public.has_permission('configuracoes', 'editarVitrine'))
  WITH CHECK (public.has_permission('configuracoes', 'editarVitrine'));

CREATE POLICY "showcase_items_public_select"
  ON public.showcase_items FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "showcase_items_admin_write"
  ON public.showcase_items FOR ALL
  TO authenticated
  USING (public.has_permission('configuracoes', 'editarVitrine'))
  WITH CHECK (public.has_permission('configuracoes', 'editarVitrine'));

CREATE POLICY "site_content_public_select"
  ON public.site_content FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "site_content_admin_write"
  ON public.site_content FOR ALL
  TO authenticated
  USING (
    public.has_permission('configuracoes', 'editarVitrine')
    OR public.has_permission('configuracoes', 'editarOficina')
  )
  WITH CHECK (
    public.has_permission('configuracoes', 'editarVitrine')
    OR public.has_permission('configuracoes', 'editarOficina')
  );

DROP POLICY IF EXISTS "service_categories_public_select" ON public.service_categories;
CREATE POLICY "service_categories_public_select"
  ON public.service_categories FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "service_categories_admin_write"
  ON public.service_categories FOR ALL
  TO authenticated
  USING (public.has_permission('servicos', 'gerenciar'))
  WITH CHECK (public.has_permission('servicos', 'gerenciar'));

DROP POLICY IF EXISTS "catalog_services_anon_select" ON public.catalog_services;
DROP POLICY IF EXISTS "catalog_services_authenticated_select" ON public.catalog_services;
DROP POLICY IF EXISTS "catalog_services_public_select" ON public.catalog_services;
CREATE POLICY "catalog_services_public_select"
  ON public.catalog_services FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "catalog_services_admin_write"
  ON public.catalog_services FOR ALL
  TO authenticated
  USING (public.has_permission('servicos', 'gerenciar'))
  WITH CHECK (public.has_permission('servicos', 'gerenciar'));

-- -----------------------------------------------------------------------------
-- Políticas: CLIENTES E VEÍCULOS
-- -----------------------------------------------------------------------------
CREATE POLICY "customers_staff_select"
  ON public.customers FOR SELECT
  TO authenticated
  USING (
    public.has_permission('clientes', 'visualizar')
    OR public.has_permission('patio', 'visualizar')
    OR public.has_permission('orcamentos', 'visualizar')
    OR public.has_permission('agenda', 'visualizar')
  );

CREATE POLICY "customers_staff_insert"
  ON public.customers FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_permission('clientes', 'cadastrarEditar')
    OR public.has_permission('patio', 'abrirOs')
    OR public.has_permission('orcamentos', 'criarEditar')
    OR public.has_permission('agenda', 'criarEditar')
  );

CREATE POLICY "customers_staff_update"
  ON public.customers FOR UPDATE
  TO authenticated
  USING (public.has_permission('clientes', 'cadastrarEditar'))
  WITH CHECK (public.has_permission('clientes', 'cadastrarEditar'));

CREATE POLICY "customers_staff_delete"
  ON public.customers FOR DELETE
  TO authenticated
  USING (public.has_permission('clientes', 'excluir'));

CREATE POLICY "vehicles_staff_select"
  ON public.vehicles FOR SELECT
  TO authenticated
  USING (
    public.has_permission('clientes', 'visualizar')
    OR public.has_permission('patio', 'visualizar')
    OR public.has_permission('orcamentos', 'visualizar')
    OR public.has_permission('agenda', 'visualizar')
  );

CREATE POLICY "vehicles_staff_insert"
  ON public.vehicles FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_permission('clientes', 'cadastrarEditar')
    OR public.has_permission('patio', 'abrirOs')
    OR public.has_permission('orcamentos', 'criarEditar')
    OR public.has_permission('agenda', 'criarEditar')
  );

CREATE POLICY "vehicles_staff_update"
  ON public.vehicles FOR UPDATE
  TO authenticated
  USING (public.has_permission('clientes', 'cadastrarEditar'))
  WITH CHECK (public.has_permission('clientes', 'cadastrarEditar'));

CREATE POLICY "vehicles_staff_delete"
  ON public.vehicles FOR DELETE
  TO authenticated
  USING (public.has_permission('clientes', 'excluir'));

-- -----------------------------------------------------------------------------
-- Políticas: ORÇAMENTOS E ITENS
-- -----------------------------------------------------------------------------
CREATE POLICY "budgets_staff_select"
  ON public.budgets FOR SELECT
  TO authenticated
  USING (public.has_permission('orcamentos', 'visualizar'));

CREATE POLICY "budgets_staff_insert"
  ON public.budgets FOR INSERT
  TO authenticated
  WITH CHECK (public.has_permission('orcamentos', 'criarEditar'));

CREATE POLICY "budgets_staff_update"
  ON public.budgets FOR UPDATE
  TO authenticated
  USING (
    public.has_permission('orcamentos', 'criarEditar')
    OR public.has_permission('orcamentos', 'aprovarConverter')
  )
  WITH CHECK (
    public.has_permission('orcamentos', 'criarEditar')
    OR public.has_permission('orcamentos', 'aprovarConverter')
  );

CREATE POLICY "budgets_staff_delete"
  ON public.budgets FOR DELETE
  TO authenticated
  USING (public.has_permission('orcamentos', 'excluir'));

CREATE POLICY "budget_items_staff_select"
  ON public.budget_items FOR SELECT
  TO authenticated
  USING (public.has_permission('orcamentos', 'visualizar'));

CREATE POLICY "budget_items_staff_write"
  ON public.budget_items FOR ALL
  TO authenticated
  USING (public.has_permission('orcamentos', 'criarEditar'))
  WITH CHECK (public.has_permission('orcamentos', 'criarEditar'));

-- -----------------------------------------------------------------------------
-- Políticas: ORDENS DE SERVIÇO E ITENS
-- -----------------------------------------------------------------------------
CREATE POLICY "service_orders_staff_select"
  ON public.service_orders FOR SELECT
  TO authenticated
  USING (public.has_permission('patio', 'visualizar'));

CREATE POLICY "service_orders_staff_insert"
  ON public.service_orders FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_permission('patio', 'abrirOs')
    OR public.has_permission('orcamentos', 'aprovarConverter')
  );

CREATE POLICY "service_orders_staff_update"
  ON public.service_orders FOR UPDATE
  TO authenticated
  USING (public.has_permission('patio', 'editarOs'))
  WITH CHECK (public.has_permission('patio', 'editarOs'));

CREATE POLICY "service_orders_staff_delete"
  ON public.service_orders FOR DELETE
  TO authenticated
  USING (public.has_permission('patio', 'excluirOs'));

CREATE POLICY "service_order_items_staff_select"
  ON public.service_order_items FOR SELECT
  TO authenticated
  USING (public.has_permission('patio', 'visualizar'));

CREATE POLICY "service_order_items_staff_write"
  ON public.service_order_items FOR ALL
  TO authenticated
  USING (
    public.has_permission('patio', 'abrirOs')
    OR public.has_permission('patio', 'editarOs')
  )
  WITH CHECK (
    public.has_permission('patio', 'abrirOs')
    OR public.has_permission('patio', 'editarOs')
  );

-- -----------------------------------------------------------------------------
-- Políticas: AGENDA
-- -----------------------------------------------------------------------------
CREATE POLICY "agenda_slots_staff_select"
  ON public.agenda_slots FOR SELECT
  TO authenticated
  USING (public.has_permission('agenda', 'visualizar'));

CREATE POLICY "agenda_slots_staff_insert"
  ON public.agenda_slots FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_permission('agenda', 'criarEditar')
    OR public.has_permission('agenda', 'bloquearHorarios')
  );

CREATE POLICY "agenda_slots_staff_update"
  ON public.agenda_slots FOR UPDATE
  TO authenticated
  USING (
    public.has_permission('agenda', 'criarEditar')
    OR public.has_permission('agenda', 'bloquearHorarios')
    OR public.has_permission('agenda', 'cancelar')
  )
  WITH CHECK (
    public.has_permission('agenda', 'criarEditar')
    OR public.has_permission('agenda', 'bloquearHorarios')
    OR public.has_permission('agenda', 'cancelar')
  );

CREATE POLICY "agenda_slots_staff_delete"
  ON public.agenda_slots FOR DELETE
  TO authenticated
  USING (public.has_permission('agenda', 'cancelar'));

-- -----------------------------------------------------------------------------
-- Políticas: FINANCEIRO
-- -----------------------------------------------------------------------------
CREATE POLICY "payment_methods_staff_select"
  ON public.payment_methods FOR SELECT
  TO authenticated
  USING (public.is_active_employee());

CREATE POLICY "payment_methods_admin_write"
  ON public.payment_methods FOR ALL
  TO authenticated
  USING (public.has_permission('financeiro', 'formasPagamento'))
  WITH CHECK (public.has_permission('financeiro', 'formasPagamento'));

CREATE POLICY "recurring_expenses_staff_all"
  ON public.recurring_expenses FOR ALL
  TO authenticated
  USING (public.has_permission('financeiro', 'recorrencia'))
  WITH CHECK (public.has_permission('financeiro', 'recorrencia'));

CREATE POLICY "purchases_staff_all"
  ON public.purchases FOR ALL
  TO authenticated
  USING (public.has_permission('financeiro', 'compras'))
  WITH CHECK (public.has_permission('financeiro', 'compras'));

CREATE POLICY "financial_transactions_staff_select"
  ON public.financial_transactions FOR SELECT
  TO authenticated
  USING (public.has_any_finance_permission());

CREATE POLICY "financial_transactions_staff_write"
  ON public.financial_transactions FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_permission('financeiro', 'contasReceber')
    OR public.has_permission('financeiro', 'contasPagar')
    OR public.has_permission('financeiro', 'compras')
    OR public.has_permission('financeiro', 'recorrencia')
  );

CREATE POLICY "financial_transactions_staff_update"
  ON public.financial_transactions FOR UPDATE
  TO authenticated
  USING (
    public.has_permission('financeiro', 'contasReceber')
    OR public.has_permission('financeiro', 'contasPagar')
    OR public.has_permission('financeiro', 'compras')
  )
  WITH CHECK (
    public.has_permission('financeiro', 'contasReceber')
    OR public.has_permission('financeiro', 'contasPagar')
    OR public.has_permission('financeiro', 'compras')
  );

CREATE POLICY "financial_transactions_staff_delete"
  ON public.financial_transactions FOR DELETE
  TO authenticated
  USING (
    public.has_permission('financeiro', 'contasPagar')
    OR public.has_permission('financeiro', 'contasReceber')
  );

-- =============================================================================
-- 11. RPCs SEGURAS PARA O PORTAL PÚBLICO DO CLIENTE
-- =============================================================================

-- Consulta pública de OS via WhatsApp + PIN (sem expor dados de outros clientes)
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
        jsonb_build_object(
          'id', i.id,
          'desc', i.descricao,
          'qtd', i.quantidade,
          'unit', i.valor_unitario
        )
        ORDER BY i.ordem, i.created_at
      )
      FROM public.service_order_items i
      WHERE i.service_order_id = so.id AND i.tipo = 'peca'
    ), '[]'::jsonb),
    'mao', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', i.id,
          'desc', i.descricao,
          'qtd', i.quantidade,
          'unit', i.valor_unitario,
          'concluido', i.concluido
        )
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

-- Consulta pública de disponibilidade de horários na Agenda (sem expor PII de clientes)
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


-- Disponibilidade pública de horários em um intervalo de datas (sem expor PII)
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

-- Agendamento público pelo Portal do Cliente (cria/atualiza Cliente, Veículo, OS e Agenda)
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

-- =============================================================================
-- 12. BOOTSTRAP DO PRIMEIRO ADMINISTRADOR MASTER
-- =============================================================================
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

-- Publicação Realtime para atualização imediata do Portal do Cliente
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'site_content'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.site_content;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'showcase_items'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.showcase_items;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'structure_highlights'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.structure_highlights;
    END IF;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
