# Migrações Incrementais — Supabase (`supabase/migrations/`)

Esta pasta armazena todos os scripts SQL **incrementais e idempotentes** aplicados ao banco de dados do **TRUCK CENTER BR101**.

Antes de criar qualquer nova migração, leia obrigatoriamente **`INSTRUCOES_BANCO_DE_DADOS.md`** na raiz do projeto.

---

## Como Executar uma Migração no Supabase

1. Abra o painel do seu projeto no **Supabase**.
2. Acesse **SQL Editor** → **New query**.
3. Copie e cole o conteúdo do arquivo `.sql` correspondente em ordem cronológica.
4. Clique em **Run**.
5. Confirme que não houve erros. Todos os scripts terminam com `NOTIFY pgrst, 'reload schema';` para atualizar imediatamente o cache da API.

---

## Convenção de Nomes

```text
YYYYMMDD_HHMM_descricao_curta.sql
```

- Sempre incremental (apenas a alteração da tarefa).
- Sempre idempotente (`IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP POLICY IF EXISTS`, `DROP TRIGGER IF EXISTS`).
- Sempre sincronizado com o espelho mestre `supabase/schema.sql`.

---

## Histórico de Migrações

| Arquivo / Script | Data | Descrição | Status de Execução |
| :--- | :--- | :--- | :--- |
| `../fix_rpc_portal.sql` *(legado)* | 2026-12 | Recria RPCs públicas do portal (`book_from_portal`, `find_customer_tracking`, `lookup_service_order_by_whatsapp_pin`, `get_public_agenda_availability`, `get_public_agenda_availability_range`) + reload de schema | Executar se ainda não aplicado |
| `../fix_services_catalog.sql` *(legado)* | 2026-12 | Garante tabelas `service_categories` e `catalog_services`, grants públicos de `SELECT` e políticas RLS separadas para `anon`/`authenticated` + reload de schema | Executar se ainda não aplicado |
| `20261218_2146_bloqueio_horario_duplicado.sql` | 2026-12-18 21:46 | Índice único parcial em `agenda_slots` para horários ativos, blindagem contra concorrência na RPC `book_from_portal` (`pg_advisory_xact_lock`, `FOR UPDATE`, `ON CONFLICT` condicional e tratamento de `unique_violation`) e consistência nas RPCs de disponibilidade + reload de schema | **Pendente — executar no SQL Editor** |
| `20261218_2150_timezone_brasilia.sql` | 2026-12-18 21:50 | Padronização do fuso oficial de Brasília (`America/Sao_Paulo` / UTC-3): funções `brasilia_now()`, `brasilia_today()` e `brasilia_time()`, troca de todos os `DEFAULT CURRENT_DATE` por `public.brasilia_today()` e validação de data/hora passada na `book_from_portal` + reload de schema | **Pendente — executar no SQL Editor** |
| `20261219_0441_portal_settings_public_read.sql` | 2026-12-19 04:41 | Garante `GRANT SELECT` e políticas RLS públicas (`anon` e `authenticated`) para `workshop_settings`, `structure_highlights` e `showcase_items` no Portal do Cliente + reload de schema | **Pendente — executar no SQL Editor** |
| `20261219_0451_rpcs_portal_e_bootstrap.sql` | 2026-12-19 04:51 | Cria/atualiza as 3 RPCs `find_customer_tracking`, `has_any_employee` e `bootstrap_first_admin` com `REVOKE`/`GRANT EXECUTE` e reload de schema | **Pendente — executar no SQL Editor** |
| `20261219_0640_site_content_e_vitrine_ativa.sql` | 2026-12-19 06:40 | Adiciona colunas `ativo` e `preco` em `showcase_items`, cria tabela `public.site_content` (`id = 'main'`) com RLS pública de leitura, escrita ADM e publicação `supabase_realtime` | **Pendente — executar no SQL Editor** |
| `20261220_1000_blindagem_seguranca_producao.sql` | 2026-12-20 10:00 | Blindagem completa de produção: `REVOKE ALL` de `anon` nas 12 tabelas privadas, `REVOKE/GRANT` nas funções auxiliares de RLS, validação estrita + anti-sequestro de placa + retorno mínimo sem PII em `book_from_portal`, `find_customer_tracking` e `lookup_service_order_by_whatsapp_pin`, e validação de e-mail JWT em `bootstrap_first_admin` + reload de schema | **Pendente — executar no SQL Editor** |
