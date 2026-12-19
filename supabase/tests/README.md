# Auditoria e Testes Automatizados do Banco de Dados (`supabase/tests/`)

Esta pasta contém o script de validação completa do banco de dados do **TRUCK CENTER BR101**.

---

## Como Executar no Supabase

1. Acesse o painel do seu projeto no **Supabase**.
2. No menu lateral, clique em **SQL Editor** → **New query**.
3. Copie **todo o conteúdo** de `supabase/tests/validar_banco.sql` e cole no editor.
4. Clique em **Run** (ou pressione `Ctrl + Enter` / `Cmd + Enter`).
5. Aguarde alguns segundos e confira a tabela retornada no painel de resultados.

---

## Como Interpretar o Resultado

Cada linha exibida no resultado traz:
- **`#`**: Ordem de execução da verificação.
- **`categoria`**: Grupo validado (`1. Estrutura`, `2. Segurança (RLS)`, `3. Fuso Horário`, `4. Constraints`, `5. Funções RPC`, `6. Fluxo Completo`, `7. Isolamento`).
- **`verificacao`**: Regra testada.
- **`status`**: **`PASSOU`** ou **`FALHOU`**.
- **`detalhes`**: Diagnóstico exato ou instrução de qual migração em `supabase/migrations/` aplicar caso alguma checagem dê `FALHOU`.

---

## Segurança e Limpeza Garantida

- **100% não-destrutivo:** Todo teste de escrita (`employees`, `customers`, `vehicles`, `budgets`, `service_orders`, `agenda_slots`, `financial_transactions` e chamadas reais à RPC `book_from_portal`) acontece dentro de uma subtransação isolada que sofre **rollback automático** ao final (`SQLSTATE 'P0099'`).
- A última checagem (`7. Isolamento`) comprova que a contagem de registros reais antes e depois da execução permanece idêntica.
- Os resultados ficam apenas em uma tabela temporária da sessão (`pg_temp._audit_results`) e não criam objetos permanentes no schema `public`.
