# INSTRUÇÕES OBRIGATÓRIAS DE BANCO DE DADOS (SUPABASE / POSTGRESQL)

> **REGRA OBRIGATÓRIA E INVIOLÁVEL** para qualquer agente de IA (Google AI Studio, Antigravity, Cursor, Copilot ou outros) e para desenvolvedores humanos que modifiquem o banco de dados do projeto **TRUCK CENTER BR101**.

---

## 1. Proibição Absoluta

**É ESTRITAMENTE PROIBIDO** alterar apenas o arquivo `supabase/schema.sql` de forma silenciosa ou criar/modificar estruturas no banco sem fornecer o script incremental pronto para execução no Supabase.

O arquivo `supabase/schema.sql` é apenas o **espelho mestre** do banco para novas instalações — ele **não** é executado automaticamente quando o projeto já está em produção no Supabase.

---

## 2. Protocolo Obrigatório em 3 Passos

Sempre que **qualquer tarefa** criar, alterar ou remover:
- Tabela (`CREATE TABLE` / `ALTER TABLE` / `DROP TABLE`)
- Coluna (`ADD COLUMN` / `ALTER COLUMN` / `DROP COLUMN`)
- Índice ou Constraint (`UNIQUE`, `CHECK`, `FOREIGN KEY`, índice parcial)
- Política RLS (`CREATE POLICY` / `DROP POLICY` / `ENABLE ROW LEVEL SECURITY`)
- Permissão (`GRANT` / `REVOKE`)
- Trigger (`CREATE TRIGGER` / `DROP TRIGGER`)
- Função RPC (`CREATE OR REPLACE FUNCTION`)

O agente de IA é **OBRIGADO** a cumprir os **3 passos abaixo na mesma entrega**:

### Passo 1 — Atualizar o arquivo mestre
Atualize `supabase/schema.sql` para que ele continue sendo o espelho completo e fiel do banco de dados inteiro.

### Passo 2 — Criar uma migração incremental idempotente
Crie um arquivo numerado em `supabase/migrations/` seguindo o padrão:

```text
supabase/migrations/YYYYMMDD_HHMM_descricao_curta.sql
```

Regras obrigatórias do script em `supabase/migrations/`:
1. Conter **apenas a mudança incremental** daquela tarefa (não despejar o `schema.sql` inteiro).
2. Ser **100% idempotente** (pode ser rodado mais de uma vez sem erro):
   - Use `CREATE TABLE IF NOT EXISTS`
   - Use `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`
   - Use `CREATE INDEX IF NOT EXISTS` / `CREATE UNIQUE INDEX IF NOT EXISTS`
   - Use `DROP POLICY IF EXISTS` antes de `CREATE POLICY`
   - Use `DROP TRIGGER IF EXISTS` antes de `CREATE TRIGGER`
   - Use `CREATE OR REPLACE FUNCTION` para funções/RPCs
3. Terminar **obrigatoriamente** com:
   ```sql
   NOTIFY pgrst, 'reload schema';
   ```
   para recarregar imediatamente o cache de schema do PostgREST / Supabase API.
4. Registrar a nova migração no histórico do arquivo `supabase/migrations/README.md`.

### Passo 3 — Entregar o SQL e a explicação diretamente no chat
Na resposta final ao usuário, o agente **DEVE** incluir:
1. O **bloco SQL completo** pronto para copiar e colar no **SQL Editor do Supabase**.
2. Uma **explicação clara em português** detalhando:
   - **(a) O que foi criado ou alterado** (nomes exatos das tabelas, colunas, índices, constraints, políticas ou RPCs).
   - **(b) Por que essa mudança é necessária** (bug corrigido, regra de negócio ou requisito atendido).
   - **(c) Qual tabela/regra ela protege** (impacto prático na segurança, concorrência ou integridade dos dados).

---

## 3. Segurança e Boas Práticas no Supabase

- Nunca insira dados fictícios/mockados em migrações de estrutura (tabelas devem iniciar zeradas quando representarem cadastros da oficina).
- Toda tabela nova deve ter `ENABLE ROW LEVEL SECURITY` e políticas explícitas por papel (`anon` / `authenticated`).
- Toda função `SECURITY DEFINER` deve declarar `SET search_path = public` e usar `REVOKE ALL ... FROM PUBLIC;` seguido de `GRANT EXECUTE` apenas aos papéis necessários.
- Nunca exponha chaves privadas (`service_role`) no código frontend.
- Nunca assuma que o script SQL foi executado automaticamente no Supabase remoto: avise sempre o usuário para colar e rodar no SQL Editor.

---

## 4. Checklist Rápido Antes de Finalizar a Resposta

- [ ] `supabase/schema.sql` foi atualizado?
- [ ] `supabase/migrations/YYYYMMDD_HHMM_descricao_curta.sql` foi criado e é idempotente?
- [ ] O script termina com `NOTIFY pgrst, 'reload schema';`?
- [ ] `supabase/migrations/README.md` foi atualizado com a nova migração?
- [ ] O SQL completo foi colado na resposta do chat com explicação **(a)**, **(b)** e **(c)** em português?

---

## 5. Automação Supabase Auth → Equipe (`on_auth_user_created_employee`)

O banco possui automação direta entre `auth.users` e `public.employees` para evitar cadastros desconexos ou erros de chave estrangeira (`employees_auth_user_id_fkey`):

- **Trigger:** `on_auth_user_created_employee` em `auth.users` (`AFTER INSERT ON auth.users FOR EACH ROW`).
- **Função:** `public.handle_new_auth_user_employee()` (`SECURITY DEFINER`, `SET search_path = public`).
- **Comportamento:**
  1. Sempre que um usuário é criado pelo painel do Supabase (**Authentication → Users**) ou via `supabase.auth.signUp(...)`, o trigger dispara automaticamente.
  2. A função procura um registro correspondente em `public.employees` pelo `email` normalizado (`LOWER(TRIM(NEW.email))`) ou por `auth_user_id = NEW.id`.
  3. **Se já existir um pré-cadastro na tabela `public.employees`** (criado antes pela tela de **Equipe** com `auth_user_id IS NULL`), a função vincula automaticamente `auth_user_id = NEW.id` sem duplicar o colaborador.
  4. **Se ainda não existir registro em `public.employees`**, a função cria automaticamente o colaborador já vinculado via `auth_user_id = NEW.id`, pronto para ter cargo, telefone, status e permissões ajustados na tela de **Equipe**.

### Regras Obrigatórias para Código e Manutenção da Tela de Equipe

1. **Edição de funcionário existente:** NUNCA alterar, limpar ou sobrescrever `auth_user_id` ao atualizar nome, e-mail, telefone, cargo, status (`Ativo` / `Inativo`) ou `permissoes`.
2. **Pré-cadastro na tela de Equipe (sem senha provisória):** Inserir em `public.employees` com `auth_user_id = NULL` (permitido pela FK `employees_auth_user_id_fkey`). Ao criar posteriormente o usuário no painel do Supabase Auth com o mesmo e-mail, o trigger faz o vínculo automático.
3. **Cadastro via `signUp` (com senha provisória):**
   - Validar se `user.identities` não está vazio antes de usar `user.id` (quando o e-mail já existe no Auth com confirmação habilitada, o GoTrue retorna um ID ofuscado inexistente em `auth.users`, o que violaria `employees_auth_user_id_fkey`).
   - Logo após `signUp`, reconsultar `public.employees` por `auth_user_id` / `email`: como `on_auth_user_created_employee` já cria a linha durante o `signUp`, o frontend deve executar `UPDATE` nessa linha em vez de tentar um segundo `INSERT`.

---

## 6. Blindagem de Segurança de Produção (`20261220_1000_blindagem_seguranca_producao.sql`)

Regras obrigatórias aplicadas às operações públicas e privilégios do banco (migração idempotente em `supabase/migrations/20261220_1000_blindagem_seguranca_producao.sql`):

1. **Bloqueio de acesso direto de `anon` e limpeza de privilégios `PUBLIC`:** `REVOKE ALL` de `anon` nas 12 tabelas privadas (`employees`, `customers`, `vehicles`, `budgets`, `budget_items`, `service_orders`, `service_order_items`, `agenda_slots`, `payment_methods`, `recurring_expenses`, `purchases`, `financial_transactions`); nas 6 tabelas públicas do Portal (`workshop_settings`, `structure_highlights`, `showcase_items`, `site_content`, `service_categories`, `catalog_services`), `REVOKE ALL` de `PUBLIC, anon`, `GRANT SELECT` exclusivamente para `anon` e `GRANT ALL` para `authenticated, service_role`, com políticas idempotentes `FOR SELECT TO anon, authenticated USING (TRUE)` (`catalog_services_public_select`, `service_categories_public_select`, `structure_highlights_public_select`, `workshop_settings_public_select`).
2. **Funções auxiliares de autorização:** `is_active_employee()`, `has_permission(TEXT, TEXT)` e `has_any_finance_permission()` restringidas com `REVOKE ALL ... FROM PUBLIC` e `GRANT EXECUTE ... TO authenticated`.
3. **Agendamento público (`public.book_from_portal`):** `SECURITY DEFINER`, `SET search_path = public`, validação estrita de nome, telefone (10–13 dígitos), placa BR/Mercosul, PIN numérico de 4 dígitos, limite de +180 dias, sanitização de caracteres de controle/tags `< >`, bloqueio de transferência indevida de placa para outro `customer_id` e retorno mínimo sem `whatsapp`/`pin`.
4. **Consulta de OS / Agendamento (`public.find_customer_tracking` e `public.lookup_service_order_by_whatsapp_pin`):** exigem telefone válido (10–13 dígitos) + PIN numérico de 4 dígitos e não retornam `whatsapp`, `cpfCnpj`, `pin` ou `lancadoNoCaixa`.
5. **Bootstrap do primeiro Admin (`public.bootstrap_first_admin`):** prioriza o e-mail validado do JWT autenticado (`auth.jwt() ->> 'email'`) e limita o tamanho dos campos.
6. **Auditoria não-destrutiva:** execute `supabase/tests/validar_banco.sql` no SQL Editor do Supabase (todo o script roda em `BEGIN; ... ROLLBACK;` sem persistir dados de teste).
