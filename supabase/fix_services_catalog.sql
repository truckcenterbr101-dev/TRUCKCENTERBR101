-- =============================================================================
-- TRUCK CENTER BR101 — Fix Catálogo de Serviços + Permissões Públicas (Portal)
-- Cole e execute este script no SQL Editor do Supabase.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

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

DROP TRIGGER IF EXISTS trg_catalog_services_updated_at ON public.catalog_services;
CREATE TRIGGER trg_catalog_services_updated_at
  BEFORE UPDATE ON public.catalog_services
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_services ENABLE ROW LEVEL SECURITY;

-- Permissões de tabela (leitura pública para o Portal + escrita para staff autenticado)
GRANT SELECT ON public.service_categories, public.catalog_services TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.service_categories, public.catalog_services TO authenticated;

-- Políticas RLS idempotentes
DROP POLICY IF EXISTS "service_categories_public_select" ON public.service_categories;
CREATE POLICY "service_categories_public_select"
  ON public.service_categories FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "service_categories_admin_write" ON public.service_categories;
CREATE POLICY "service_categories_admin_write"
  ON public.service_categories FOR ALL
  TO authenticated
  USING (public.has_permission('servicos', 'gerenciar'))
  WITH CHECK (public.has_permission('servicos', 'gerenciar'));

DROP POLICY IF EXISTS "catalog_services_public_or_staff_select" ON public.catalog_services;
DROP POLICY IF EXISTS "catalog_services_anon_select" ON public.catalog_services;
DROP POLICY IF EXISTS "catalog_services_authenticated_select" ON public.catalog_services;

CREATE POLICY "catalog_services_anon_select"
  ON public.catalog_services FOR SELECT
  TO anon
  USING (ativo_online = TRUE);

CREATE POLICY "catalog_services_authenticated_select"
  ON public.catalog_services FOR SELECT
  TO authenticated
  USING (
    ativo_online = TRUE
    OR public.has_permission('servicos', 'visualizar')
  );

DROP POLICY IF EXISTS "catalog_services_admin_write" ON public.catalog_services;
CREATE POLICY "catalog_services_admin_write"
  ON public.catalog_services FOR ALL
  TO authenticated
  USING (public.has_permission('servicos', 'gerenciar'))
  WITH CHECK (public.has_permission('servicos', 'gerenciar'));

-- Recarrega imediatamente o cache de schema do PostgREST
NOTIFY pgrst, 'reload schema';
