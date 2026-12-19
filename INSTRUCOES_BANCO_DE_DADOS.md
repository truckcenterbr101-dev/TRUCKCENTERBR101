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
