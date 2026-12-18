-- =============================================================================
-- TRUCK CENTER BR101 — Script Opcional de Bootstrap do Primeiro Administrador
-- =============================================================================
-- Use este script caso prefira criar o usuário primeiro no painel
-- Authentication -> Users do Supabase e vinculá-lo manualmente à tabela
-- `public.employees` (sem armazenar senha em texto puro).
--
-- Passo 1: No Supabase Dashboard -> Authentication -> Users -> Add User
--          (crie o e-mail e a senha do Administrador Master).
-- Passo 2: Substitua o e-mail abaixo e execute no SQL Editor do Supabase.
-- =============================================================================

INSERT INTO public.employees (
  auth_user_id,
  nome,
  cargo,
  email,
  telefone,
  status,
  permissoes
)
SELECT
  u.id,
  'Administrador Master',
  'Administrador / Chefe',
  LOWER(u.email),
  '',
  'Ativo',
  '{
    "painel": {"visualizar": true},
    "patio": {"visualizar": true, "abrirOs": true, "editarOs": true, "excluirOs": true},
    "orcamentos": {"visualizar": true, "criarEditar": true, "aprovarConverter": true, "excluir": true},
    "agenda": {"visualizar": true, "criarEditar": true, "bloquearHorarios": true, "cancelar": true},
    "clientes": {"visualizar": true, "cadastrarEditar": true, "excluir": true},
    "servicos": {"visualizar": true, "gerenciar": true},
    "financeiro": {
      "contasReceber": true,
      "contasPagar": true,
      "compras": true,
      "relatorios": true,
      "lucro": true,
      "formasPagamento": true,
      "recorrencia": true
    },
    "configuracoes": {
      "editarOficina": true,
      "editarVitrine": true,
      "exportarBackup": true,
      "gerenciarFuncionarios": true
    }
  }'::jsonb
FROM auth.users u
WHERE LOWER(u.email) = LOWER('admin@truckcenterbr101.com.br')
ON CONFLICT (email) DO UPDATE SET
  auth_user_id = EXCLUDED.auth_user_id,
  cargo = 'Administrador / Chefe',
  status = 'Ativo',
  permissoes = EXCLUDED.permissoes;
