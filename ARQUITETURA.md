# ARQUITETURA — TRUCK CENTER BR101

Este documento define as diretrizes arquiteturais obrigatórias para **todas** as alterações, correções e novas funcionalidades do sistema **TRUCK CENTER BR101**.

> **⚠️ REGRA OBRIGATÓRIA DE BANCO DE DADOS (SUPABASE):** Antes de criar ou alterar qualquer tabela, coluna, índice, constraint, política RLS, trigger ou função RPC, leia e siga rigorosamente **`INSTRUCOES_BANCO_DE_DADOS.md`**. É **proibido** editar apenas `supabase/schema.sql` silenciosamente: toda mudança deve atualizar `supabase/schema.sql`, gerar migração incremental idempotente em `supabase/migrations/YYYYMMDD_HHMM_descricao_curta.sql` (com `NOTIFY pgrst, 'reload schema';`) e exibir o SQL completo com explicação em português no chat.

---

## 1. Fonte Única da Verdade (Single Source of Truth)

- **Centralização de Dados:** Todos os dados globais da aplicação — Dados da Oficina, Logo, Marca d'água, Validade de Orçamento, Termo de Garantia, Clientes, Veículos, Catálogo de Serviços, Categorias, Vitrine, Agendamentos, Ordens de Serviço (OS) e Movimentações Financeiras — **DEVEM** passar centralizadamente por `src/services/oficinaService.ts` (e futuramente pela camada de integração com o Supabase).
- **Proibição de Dados Chumbados (Hardcoded):** Nenhum componente de interface, modal, portal ou comprovante pode conter textos, contatos, endereços, valores padrão ou listas fixas "chumbadas" no código quando existir campo ou cadastro configurável correspondente no `oficinaService.ts`.

---

## 2. Regra de Propagação (Check-list Obrigatório)

Antes de concluir **qualquer** edição ou criação de campo, cadastro ou funcionalidade, é obrigatório verificar e atualizar **TODOS** os pontos do sistema que conversam com essa informação:

- [ ] **a) Modelo / Interface TypeScript:** Tipagem completa e consistente em `src/types.ts` e nos contratos de `src/services/oficinaService.ts`.
- [ ] **b) Persistência:** Leitura, inicialização/fallback seguro e gravação no `localStorage` em `src/services/oficinaService.ts` (preparado para futura migration no Supabase) e exposição no hook `src/store/useWorkshopStore.ts`.
- [ ] **c) Formulários de Criação e Edição:** Atualização de todos os modais e telas de cadastro/edição aplicáveis, garantindo selects inteligentes e sincronização automática entre cadastros relacionados (ex.: Cliente ↔ Veículo ↔ Agenda ↔ OS).
- [ ] **d) Visualizações e Tabelas:** Reflexo imediato nos indicadores, filtros, buscas e listagens de **Painel**, **Pátio (OS)**, **Agenda**, **Clientes**, **Catálogo de Serviços**, **Vitrine**, **Financeiro** e **Configurações**.
- [ ] **e) Portal Público do Cliente:** Atualização automática de qualquer informação visível ou interativa ao cliente (cabeçalho, status de funcionamento, agendamento online, acompanhamento por WhatsApp/PIN, diferenciais e vitrine).
- [ ] **f) Comprovante / Impressão A4 (`@media print`):** Atualização do `ReceiptModal.tsx` e das regras de impressão A4 (`src/index.css`), mantendo folha limpa em fundo branco com texto preto para impressão.
- [ ] **g) Exportação de Backup / CSV:** Inclusão ou atualização nas rotinas de exportação CSV (`exportFullBackupCsv` e `exportFinanceCsv`) quando aplicável.

---

## 3. Conversão e Otimização de Imagens

- Qualquer novo upload de imagem no sistema (Logo, Marca d'água, Vitrine, anexos de OS ou futuros cadastros) **DEVE obrigatoriamente** passar pela função `convertImageToWebP` (em `src/utils/imageUtils.ts`), garantindo validação de formato, redimensionamento proporcional e compressão WebP antes da persistência.

---

## 4. Preservação de Design e Identidade Visual

- Manter rigorosamente a paleta oficial definida em `src/index.css`:
  - **Fundo Principal:** `#06111A` (`--bg-primary`)
  - **Superfícies / Cards:** `#0D1E2D` (`--bg-surface`)
  - **Destaque Primário / Ação Positiva:** `#18B818` (`--color-green`)
  - **Destaque Secundário / Navegação:** `#0052CC` (`--color-blue`)
  - **Texto Principal:** `#F4F7F9` (`--text-primary`)
- Manter contraste acessível, legibilidade em desktop e mobile, e impressão A4 em fundo branco (`#FFFFFF`) com texto preto (`#000000`).
