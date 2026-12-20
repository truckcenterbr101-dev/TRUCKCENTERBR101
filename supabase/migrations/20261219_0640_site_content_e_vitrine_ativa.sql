-- =============================================================================
-- MIGRAÇÃO: 20261219_0640_site_content_e_vitrine_ativa.sql
-- OBJETIVO:
--   1) Adicionar colunas `ativo` e `preco` em `public.showcase_items` para
--      unificar o catálogo de equipamentos/peças do ADM com o Portal Público.
--   2) Criar a tabela `public.site_content` (registro `id = 'main'`) para
--      gerenciar Hero Banner, métricas técnicas, cards de serviços e contato.
--   3) Configurar RLS de leitura pública (`anon` e `authenticated`), escrita
--      restrita ao ADM e habilitar Realtime (`postgres_changes`).
-- IDEMPOTENTE: Pode ser executada mais de uma vez com segurança.
-- =============================================================================

-- 1. Colunas adicionais em public.showcase_items
ALTER TABLE public.showcase_items
  ADD COLUMN IF NOT EXISTS preco NUMERIC(12, 2);

ALTER TABLE public.showcase_items
  ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_showcase_items_ativo
  ON public.showcase_items(ativo);

-- 2. Tabela public.site_content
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

DROP TRIGGER IF EXISTS trg_site_content_updated_at ON public.site_content;
CREATE TRIGGER trg_site_content_updated_at
  BEFORE UPDATE ON public.site_content
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. RLS e Permissões de public.site_content
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.site_content TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.site_content TO authenticated;

DROP POLICY IF EXISTS "site_content_public_select" ON public.site_content;
CREATE POLICY "site_content_public_select"
  ON public.site_content FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "site_content_admin_write" ON public.site_content;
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

-- 4. Habilitar Realtime (postgres_changes) para atualização imediata no Portal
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

-- Recarrega imediatamente o cache de schema do PostgREST
NOTIFY pgrst, 'reload schema';
