-- =============================================================================
-- MIGRAÇÃO: 20261219_0441_portal_settings_public_read.sql
-- OBJETIVO: Garantir leitura pública (SELECT para anon e authenticated) das
--           configurações institucionais da oficina (workshop_settings),
--           diferenciais (structure_highlights) e vitrine (showcase_items)
--           no Portal do Cliente sem exigir autenticação.
-- IDEMPOTENTE: Pode ser executada mais de uma vez com segurança.
-- =============================================================================

ALTER TABLE public.workshop_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.structure_highlights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_items ENABLE ROW LEVEL SECURITY;

-- Permissões explícitas de tabela para o Portal Público e painel autenticado
GRANT SELECT ON public.workshop_settings, public.structure_highlights, public.showcase_items TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.workshop_settings, public.structure_highlights, public.showcase_items TO authenticated;

-- Políticas RLS idempotentes de leitura pública para visitantes do Portal
DROP POLICY IF EXISTS "workshop_settings_public_select" ON public.workshop_settings;
CREATE POLICY "workshop_settings_public_select"
  ON public.workshop_settings FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "workshop_settings_admin_write" ON public.workshop_settings;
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

DROP POLICY IF EXISTS "showcase_items_public_select" ON public.showcase_items;
CREATE POLICY "showcase_items_public_select"
  ON public.showcase_items FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- Recarrega imediatamente o cache de schema do PostgREST
NOTIFY pgrst, 'reload schema';
