import {
  AdminSection,
  AgendaAppointmentStatus,
  AgendaSlot,
  BudgetStatus,
  CashierSettlementOptions,
  CatalogService,
  Customer,
  Employee,
  EmployeeRole,
  FinanceSubTab,
  FinancialTransaction,
  Orcamento,
  OsStage,
  PaymentMethod,
  PurchaseRecord,
  RecurrenceFrequency,
  RecurringExpenseRule,
  ServiceOrder,
  ShowcaseServiceItem,
  StructureHighlight,
  UserPermissions,
  WorkshopSettings,
  WorkshopState,
} from '../types';
import {
  addDaysISO,
  APP_MAX_OPERATING_TIME,
  APP_MIN_OPERATING_TIME,
  downloadCSV,
  formatDateBR,
  getMonthStartSP,
  getNowTimeSP,
  getOffsetDateSP,
  getOsTotals,
  getTodaySP,
  isTimeWithinOperatingHours,
  normalizeDigits,
  normalizeOperatingHours,
  normalizePlate,
  slugifyFilename,
} from '../utils/format';

const STORAGE_KEY = 'truck_center_br101_state_v2';
const AUTH_STORAGE_KEY = 'truck_center_br101_admin_auth';
const AUTH_USER_STORAGE_KEY = 'truck_center_br101_auth_user_id';

export const DEMO_ADMIN_CREDENTIALS = {
  email: 'admin@truckcenterbr101.com.br',
  password: 'br101truck2026',
};

export const EMPLOYEE_ROLES: EmployeeRole[] = [
  'Administrador / Chefe',
  'Gerente',
  'Atendente / Recepção',
  'Mecânico',
  'Auxiliar',
];

export const FULL_ADMIN_PERMISSIONS: UserPermissions = {
  painel: { visualizar: true },
  patio: {
    visualizar: true,
    abrirOs: true,
    editarOs: true,
    excluirOs: true,
  },
  orcamentos: {
    visualizar: true,
    criarEditar: true,
    aprovarConverter: true,
    excluir: true,
  },
  agenda: {
    visualizar: true,
    criarEditar: true,
    bloquearHorarios: true,
    cancelar: true,
  },
  clientes: {
    visualizar: true,
    cadastrarEditar: true,
    excluir: true,
  },
  servicos: {
    visualizar: true,
    gerenciar: true,
  },
  financeiro: {
    contasReceber: true,
    contasPagar: true,
    compras: true,
    relatorios: true,
    lucro: true,
    formasPagamento: true,
    recorrencia: true,
  },
  configuracoes: {
    editarOficina: true,
    editarVitrine: true,
    exportarBackup: true,
    gerenciarFuncionarios: true,
  },
};

export interface PermissionTopicDescriptor {
  sectionKey: keyof UserPermissions;
  title: string;
  icon: string;
  items: { key: string; label: string }[];
}

export const PERMISSION_TOPICS: PermissionTopicDescriptor[] = [
  {
    sectionKey: 'painel',
    title: 'Painel',
    icon: 'dashboard',
    items: [{ key: 'visualizar', label: 'Visualizar indicadores do Painel' }],
  },
  {
    sectionKey: 'patio',
    title: 'Pátio (OS)',
    icon: 'garage',
    items: [
      { key: 'visualizar', label: 'Visualizar OS' },
      { key: 'abrirOs', label: 'Abrir nova OS' },
      { key: 'editarOs', label: 'Editar OS e alterar status/checklist' },
      { key: 'excluirOs', label: 'Excluir OS' },
    ],
  },
  {
    sectionKey: 'orcamentos',
    title: 'Orçamentos',
    icon: 'request_quote',
    items: [
      { key: 'visualizar', label: 'Visualizar orçamentos' },
      { key: 'criarEditar', label: 'Criar e editar orçamentos' },
      { key: 'aprovarConverter', label: 'Aprovar e converter em OS' },
      { key: 'excluir', label: 'Excluir orçamentos' },
    ],
  },
  {
    sectionKey: 'agenda',
    title: 'Agenda',
    icon: 'calendar_month',
    items: [
      { key: 'visualizar', label: 'Visualizar agenda' },
      { key: 'criarEditar', label: 'Criar e editar agendamentos' },
      { key: 'bloquearHorarios', label: 'Bloquear horários / dias' },
      { key: 'cancelar', label: 'Cancelar agendamentos' },
    ],
  },
  {
    sectionKey: 'clientes',
    title: 'Clientes e Veículos',
    icon: 'directions_car',
    items: [
      { key: 'visualizar', label: 'Visualizar clientes' },
      { key: 'cadastrarEditar', label: 'Cadastrar e editar clientes (inclui o botão +)' },
      { key: 'excluir', label: 'Excluir clientes' },
    ],
  },
  {
    sectionKey: 'servicos',
    title: 'Catálogo de Serviços',
    icon: 'home_repair_service',
    items: [
      { key: 'visualizar', label: 'Visualizar serviços' },
      { key: 'gerenciar', label: 'Cadastrar, editar e excluir serviços' },
    ],
  },
  {
    sectionKey: 'financeiro',
    title: 'Financeiro',
    icon: 'payments',
    items: [
      { key: 'contasReceber', label: 'Contas a receber' },
      { key: 'contasPagar', label: 'Contas a pagar' },
      { key: 'compras', label: 'Compras' },
      { key: 'relatorios', label: 'Relatórios' },
      { key: 'lucro', label: 'Detalhamento de lucro' },
      { key: 'formasPagamento', label: 'Formas de pagamento' },
      { key: 'recorrencia', label: 'Frequência / recorrência' },
    ],
  },
  {
    sectionKey: 'configuracoes',
    title: 'Configurações e Vitrine',
    icon: 'settings',
    items: [
      { key: 'editarOficina', label: 'Editar dados da oficina' },
      { key: 'editarVitrine', label: 'Editar vitrine do portal' },
      { key: 'exportarBackup', label: 'Exportar backup CSV' },
      { key: 'gerenciarFuncionarios', label: 'Gerenciar funcionários e permissões' },
    ],
  },
];

function cloneFullAdminPermissions(): UserPermissions {
  return {
    painel: { ...FULL_ADMIN_PERMISSIONS.painel },
    patio: { ...FULL_ADMIN_PERMISSIONS.patio },
    orcamentos: { ...FULL_ADMIN_PERMISSIONS.orcamentos },
    agenda: { ...FULL_ADMIN_PERMISSIONS.agenda },
    clientes: { ...FULL_ADMIN_PERMISSIONS.clientes },
    servicos: { ...FULL_ADMIN_PERMISSIONS.servicos },
    financeiro: { ...FULL_ADMIN_PERMISSIONS.financeiro },
    configuracoes: { ...FULL_ADMIN_PERMISSIONS.configuracoes },
  };
}

export function getDefaultPermissionsForRole(role: EmployeeRole): UserPermissions {
  if (role === 'Administrador / Chefe') {
    return cloneFullAdminPermissions();
  }
  if (role === 'Gerente') {
    return {
      painel: { visualizar: true },
      patio: { visualizar: true, abrirOs: true, editarOs: true, excluirOs: true },
      orcamentos: { visualizar: true, criarEditar: true, aprovarConverter: true, excluir: true },
      agenda: { visualizar: true, criarEditar: true, bloquearHorarios: true, cancelar: true },
      clientes: { visualizar: true, cadastrarEditar: true, excluir: false },
      servicos: { visualizar: true, gerenciar: true },
      financeiro: {
        contasReceber: true,
        contasPagar: true,
        compras: true,
        relatorios: true,
        lucro: true,
        formasPagamento: true,
        recorrencia: true,
      },
      configuracoes: {
        editarOficina: true,
        editarVitrine: true,
        exportarBackup: true,
        gerenciarFuncionarios: false,
      },
    };
  }
  if (role === 'Atendente / Recepção') {
    return {
      painel: { visualizar: true },
      patio: { visualizar: true, abrirOs: true, editarOs: true, excluirOs: false },
      orcamentos: { visualizar: true, criarEditar: true, aprovarConverter: true, excluir: false },
      agenda: { visualizar: true, criarEditar: true, bloquearHorarios: false, cancelar: true },
      clientes: { visualizar: true, cadastrarEditar: true, excluir: false },
      servicos: { visualizar: true, gerenciar: false },
      financeiro: {
        contasReceber: true,
        contasPagar: false,
        compras: false,
        relatorios: false,
        lucro: false,
        formasPagamento: false,
        recorrencia: false,
      },
      configuracoes: {
        editarOficina: false,
        editarVitrine: false,
        exportarBackup: false,
        gerenciarFuncionarios: false,
      },
    };
  }
  if (role === 'Mecânico') {
    return {
      painel: { visualizar: true },
      patio: { visualizar: true, abrirOs: false, editarOs: true, excluirOs: false },
      orcamentos: { visualizar: true, criarEditar: false, aprovarConverter: false, excluir: false },
      agenda: { visualizar: true, criarEditar: false, bloquearHorarios: false, cancelar: false },
      clientes: { visualizar: true, cadastrarEditar: false, excluir: false },
      servicos: { visualizar: true, gerenciar: false },
      financeiro: {
        contasReceber: false,
        contasPagar: false,
        compras: false,
        relatorios: false,
        lucro: false,
        formasPagamento: false,
        recorrencia: false,
      },
      configuracoes: {
        editarOficina: false,
        editarVitrine: false,
        exportarBackup: false,
        gerenciarFuncionarios: false,
      },
    };
  }
  return {
    painel: { visualizar: false },
    patio: { visualizar: true, abrirOs: false, editarOs: false, excluirOs: false },
    orcamentos: { visualizar: false, criarEditar: false, aprovarConverter: false, excluir: false },
    agenda: { visualizar: true, criarEditar: false, bloquearHorarios: false, cancelar: false },
    clientes: { visualizar: false, cadastrarEditar: false, excluir: false },
    servicos: { visualizar: true, gerenciar: false },
    financeiro: {
      contasReceber: false,
      contasPagar: false,
      compras: false,
      relatorios: false,
      lucro: false,
      formasPagamento: false,
      recorrencia: false,
    },
    configuracoes: {
      editarOficina: false,
      editarVitrine: false,
      exportarBackup: false,
      gerenciarFuncionarios: false,
    },
  };
}

export function normalizePermissions(
  perms?: Partial<UserPermissions>,
  role?: EmployeeRole
): UserPermissions {
  if (role === 'Administrador / Chefe') {
    return cloneFullAdminPermissions();
  }
  const base = getDefaultPermissionsForRole(role || 'Auxiliar');
  if (!perms) return base;
  return {
    painel: { ...base.painel, ...(perms.painel || {}) },
    patio: { ...base.patio, ...(perms.patio || {}) },
    orcamentos: { ...base.orcamentos, ...(perms.orcamentos || {}) },
    agenda: { ...base.agenda, ...(perms.agenda || {}) },
    clientes: { ...base.clientes, ...(perms.clientes || {}) },
    servicos: { ...base.servicos, ...(perms.servicos || {}) },
    financeiro: { ...base.financeiro, ...(perms.financeiro || {}) },
    configuracoes: { ...base.configuracoes, ...(perms.configuracoes || {}) },
  };
}

export function getAllowedFinanceSubTabs(perms: UserPermissions): FinanceSubTab[] {
  const list: FinanceSubTab[] = [];
  if (perms.financeiro.contasReceber) list.push('visao-geral');
  if (perms.financeiro.contasPagar) list.push('contas-pagar');
  if (perms.financeiro.compras) list.push('compras');
  if (perms.financeiro.relatorios) list.push('relatorios');
  if (perms.financeiro.lucro) list.push('lucro');
  if (perms.financeiro.formasPagamento) list.push('formas-pagamento');
  if (perms.financeiro.recorrencia) list.push('recorrencia');
  return list;
}

export function hasSectionAccess(
  perms: UserPermissions,
  section: Exclude<AdminSection, 'editar-os'>
): boolean {
  switch (section) {
    case 'painel':
      return perms.painel.visualizar;
    case 'patio':
      return perms.patio.visualizar;
    case 'orcamentos':
      return perms.orcamentos.visualizar;
    case 'agenda':
      return perms.agenda.visualizar;
    case 'clientes':
      return perms.clientes.visualizar;
    case 'servicos':
      return perms.servicos.visualizar;
    case 'vitrine':
      return perms.configuracoes.editarVitrine;
    case 'financeiro':
      return getAllowedFinanceSubTabs(perms).length > 0;
    case 'configuracoes':
      return perms.configuracoes.editarOficina;
    case 'funcionarios':
      return perms.configuracoes.gerenciarFuncionarios;
  }
}

export function getFirstAllowedSection(perms: UserPermissions): Exclude<AdminSection, 'editar-os'> {
  const order: Exclude<AdminSection, 'editar-os'>[] = [
    'painel',
    'patio',
    'orcamentos',
    'agenda',
    'clientes',
    'servicos',
    'financeiro',
    'vitrine',
    'configuracoes',
    'funcionarios',
  ];
  return order.find((sec) => hasSectionAccess(perms, sec)) || 'patio';
}

export function countEnabledPermissions(perms: UserPermissions): {
  enabled: number;
  total: number;
} {
  let enabled = 0;
  let total = 0;
  PERMISSION_TOPICS.forEach((topic) => {
    const group = perms[topic.sectionKey] as Record<string, boolean>;
    topic.items.forEach((item) => {
      total += 1;
      if (group[item.key]) enabled += 1;
    });
  });
  return { enabled, total };
}

function createDefaultEmployees(): Employee[] {
  const today = getTodaySP();
  return [
    {
      id: 'emp-admin-1',
      nome: 'Administrador BR101',
      cargo: 'Administrador / Chefe',
      email: DEMO_ADMIN_CREDENTIALS.email,
      telefone: '(73) 98132-5402',
      senhaProvisoria: DEMO_ADMIN_CREDENTIALS.password,
      status: 'Ativo',
      permissoes: cloneFullAdminPermissions(),
      criadoEm: today,
    },
    {
      id: 'emp-atendente-1',
      nome: 'Juliana Ribeiro',
      cargo: 'Atendente / Recepção',
      email: 'recepcao@truckcenterbr101.com.br',
      telefone: '(73) 99941-2200',
      senhaProvisoria: 'br101recepcao',
      status: 'Ativo',
      permissoes: getDefaultPermissionsForRole('Atendente / Recepção'),
      criadoEm: today,
    },
    {
      id: 'emp-mecanico-1',
      nome: 'Carlos Eduardo',
      cargo: 'Mecânico',
      email: 'carlos.mecanico@truckcenterbr101.com.br',
      telefone: '(73) 98812-3344',
      senhaProvisoria: 'br101mecanico',
      status: 'Ativo',
      permissoes: getDefaultPermissionsForRole('Mecânico'),
      criadoEm: today,
    },
  ];
}

export const DEFAULT_SERVICE_CATEGORIES = [
  'Revisão',
  'Motor',
  'Suspensão',
  'Freios',
  'Elétrica',
];

export const DEFAULT_PAYMENT_METHODS: PaymentMethod[] = [
  {
    id: 'pm-pix',
    nome: 'Pix',
    tipo: 'Pix',
    taxaPercentual: 0,
    prazoCompensacaoDias: 0,
    ativo: true,
  },
  {
    id: 'pm-dinheiro',
    nome: 'Dinheiro',
    tipo: 'Dinheiro',
    taxaPercentual: 0,
    prazoCompensacaoDias: 0,
    ativo: true,
  },
  {
    id: 'pm-debito',
    nome: 'Cartão Débito',
    tipo: 'Cartão de Débito',
    taxaPercentual: 1.99,
    prazoCompensacaoDias: 1,
    ativo: true,
  },
  {
    id: 'pm-credito',
    nome: 'Cartão Crédito',
    tipo: 'Cartão de Crédito',
    taxaPercentual: 3.49,
    prazoCompensacaoDias: 30,
    ativo: true,
  },
  {
    id: 'pm-boleto',
    nome: 'Boleto',
    tipo: 'Boleto',
    taxaPercentual: 0,
    prazoCompensacaoDias: 2,
    ativo: true,
  },
  {
    id: 'pm-transferencia',
    nome: 'Transferência',
    tipo: 'Transferência',
    taxaPercentual: 0,
    prazoCompensacaoDias: 0,
    ativo: true,
  },
];

export const DEFAULT_RECURRING_EXPENSES: RecurringExpenseRule[] = [
  {
    id: 'rec-aluguel',
    descricao: 'Aluguel do Galpão / Pátio',
    categoria: 'Despesa Fixa - Luz/Água/Aluguel',
    valorPadrao: 3200,
    frequencia: 'Mensal',
    diaVencimento: 10,
    formaPagamento: 'Boleto',
    status: 'Ativa',
  },
  {
    id: 'rec-energia',
    descricao: 'Energia Elétrica e Compressor',
    categoria: 'Despesa Fixa - Luz/Água/Aluguel',
    valorPadrao: 920,
    frequencia: 'Mensal',
    diaVencimento: 15,
    formaPagamento: 'Pix',
    status: 'Ativa',
  },
  {
    id: 'rec-internet',
    descricao: 'Internet Fibra & Software de Gestão',
    categoria: 'Despesa Fixa - Luz/Água/Aluguel',
    valorPadrao: 280,
    frequencia: 'Mensal',
    diaVencimento: 5,
    formaPagamento: 'Pix',
    status: 'Ativa',
  },
];

export function resolveAgendaStatus(slot: AgendaSlot): AgendaAppointmentStatus {
  if (slot.agendaStatus) return slot.agendaStatus;
  if (slot.osId) return 'Convertido em OS';
  return 'Agendado';
}

export function resolveBudgetStatus(
  budget: Pick<Orcamento, 'status' | 'dataValidade'>,
  refDateISO = getTodaySP()
): BudgetStatus {
  if (budget.status === 'Aberto / Enviado' && budget.dataValidade && budget.dataValidade < refDateISO) {
    return 'Expirado';
  }
  return budget.status;
}

export const OS_WORKFLOW_STEPS: ReadonlyArray<{
  key: OsStage;
  label: string;
  shortLabel: string;
  icon: string;
}> = [
  {
    key: 'Aguardando Avaliação',
    label: 'Avaliação / Orçamento',
    shortLabel: 'Avaliação',
    icon: 'search',
  },
  {
    key: 'Orçamento Pendente',
    label: 'Aguardando Aprovação',
    shortLabel: 'Aprovação',
    icon: 'receipt_long',
  },
  {
    key: 'Aguardando Peça',
    label: 'Aguardando Peça',
    shortLabel: 'Aguard. Peça',
    icon: 'inventory_2',
  },
  {
    key: 'Em Execução',
    label: 'Em Execução',
    shortLabel: 'Em Execução',
    icon: 'build',
  },
  {
    key: 'Pronto',
    label: 'Pronto',
    shortLabel: 'Pronto',
    icon: 'check_circle',
  },
  {
    key: 'Entregue',
    label: 'Entregue',
    shortLabel: 'Entregue',
    icon: 'flag',
  },
];

export function getOsWorkflowStepIndex(status: OsStage): number {
  switch (status) {
    case 'Aguardando Avaliação':
      return 0;
    case 'Orçamento Pendente':
    case 'Aprovado':
      return 1;
    case 'Aguardando Peça':
      return 2;
    case 'Em Execução':
      return 3;
    case 'Pronto':
      return 4;
    case 'Entregue':
      return 5;
  }
}

export function getNextOsWorkflowStage(status: OsStage): OsStage | null {
  switch (status) {
    case 'Aguardando Avaliação':
      return 'Orçamento Pendente';
    case 'Orçamento Pendente':
      return 'Aguardando Peça';
    case 'Aprovado':
      return 'Em Execução';
    case 'Aguardando Peça':
      return 'Em Execução';
    case 'Em Execução':
      return 'Pronto';
    case 'Pronto':
      return 'Entregue';
    case 'Entregue':
      return null;
  }
}

export function getOsChecklistProgress(order: Pick<ServiceOrder, 'mao'>): {
  total: number;
  completed: number;
  percent: number;
} {
  const items = order.mao || [];
  const total = items.length;
  const completed = items.filter((item) => Boolean(item.concluido)).length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, percent };
}

const roundCurrency = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function getPaymentMethodFeePercent(
  paymentMethods: PaymentMethod[],
  methodName: string
): number {
  const target = methodName.trim().toLowerCase();
  const found = paymentMethods.find((pm) => pm.nome.trim().toLowerCase() === target);
  return found ? Math.max(0, Number(found.taxaPercentual) || 0) : 0;
}

export interface SettlementCalculationInput {
  valorBruto: number;
  descontoTipo?: 'percentual' | 'valor';
  descontoValor?: number;
  taxaPercentual?: number;
}

export interface SettlementCalculationResult {
  valorBruto: number;
  descontoTipo: 'percentual' | 'valor';
  descontoValor: number;
  valorDesconto: number;
  subtotalPosDesconto: number;
  taxaPercentual: number;
  valorTaxa: number;
  valorLiquido: number;
}

export function calculateSettlementAmounts(
  input: SettlementCalculationInput
): SettlementCalculationResult {
  const valorBruto = Math.max(0, roundCurrency(Number(input.valorBruto) || 0));
  const descontoTipo: 'percentual' | 'valor' =
    input.descontoTipo === 'percentual' ? 'percentual' : 'valor';
  const rawDesconto = Math.max(0, Number(input.descontoValor) || 0);
  const descontoValor =
    descontoTipo === 'percentual' ? Math.min(100, rawDesconto) : roundCurrency(rawDesconto);
  const valorDesconto =
    descontoTipo === 'percentual'
      ? Math.min(valorBruto, roundCurrency((valorBruto * descontoValor) / 100))
      : Math.min(valorBruto, descontoValor);
  const subtotalPosDesconto = Math.max(0, roundCurrency(valorBruto - valorDesconto));
  const taxaPercentual = Math.max(0, Math.min(100, Number(input.taxaPercentual) || 0));
  const valorTaxa = roundCurrency((subtotalPosDesconto * taxaPercentual) / 100);
  const valorLiquido = Math.max(0, roundCurrency(valorBruto - valorDesconto - valorTaxa));

  return {
    valorBruto,
    descontoTipo,
    descontoValor,
    valorDesconto,
    subtotalPosDesconto,
    taxaPercentual,
    valorTaxa,
    valorLiquido,
  };
}

export function computePeriodCashTotals(
  transactions: FinancialTransaction[],
  isDateInPeriod: (isoDate: string) => boolean
) {
  const activeTxPeriodo = transactions.filter(
    (t) => !t.estornado && isDateInPeriod(t.data)
  );
  const settledTx = activeTxPeriodo.filter(
    (t) => t.statusPagamento === 'Pago / Efetivado'
  );
  const entradas = settledTx
    .filter((t) => t.tipo === 'Receita')
    .reduce((acc, t) => acc + (t.valorLiquido ?? t.valor), 0);
  const saidas = settledTx
    .filter((t) => t.tipo === 'Despesa')
    .reduce((acc, t) => acc + t.valor, 0);
  const pendencias = activeTxPeriodo
    .filter((t) => t.statusPagamento === 'Pendente / A Pagar')
    .reduce((acc, t) => acc + (t.valorLiquido ?? t.valor), 0);
  const taxasCartao = settledTx
    .filter((t) => t.tipo === 'Receita')
    .reduce((acc, t) => acc + (t.valorTaxa || 0), 0);

  return {
    activeTxPeriodo,
    settledTx,
    entradas,
    saidas,
    saldo: entradas - saidas,
    pendencias,
    taxasCartao,
  };
}

function createInitialState(): WorkshopState {
  const today = getTodaySP();
  const yesterday = getOffsetDateSP(-1);
  const twoDaysAgo = getOffsetDateSP(-2);
  const tomorrow = getOffsetDateSP(1);
  const monthStart = getMonthStartSP();
  const weekSampleDate = addDaysISO(today, -5) >= monthStart ? addDaysISO(today, -5) : monthStart;
  const earlyMonthDate = addDaysISO(today, -8) >= monthStart ? addDaysISO(today, -8) : monthStart;

  const settings: WorkshopSettings = {
    nome: 'TRUCK CENTER BR101',
    subtitulo: 'Mecânica Diesel, Utilitários & Diagnóstico',
    cnpj: '27.310.862/0001-77',
    telefone: '(73) 98132-5402',
    email: 'contato@truckcenterbr101.com.br',
    cep: '45820-000',
    endereco: 'Rua do Contorno, Nova Eunápolis, Eunápolis',
    numero: '180',
    uf: 'BA',
    instagram: '@truckcenterbr101',
    validadeOrcamentoDias: 7,
    horarioAbertura: APP_MIN_OPERATING_TIME,
    horarioFechamento: APP_MAX_OPERATING_TIME,
    marcaDaguaAtiva: true,
    marcaDaguaTexto: 'TRUCK CENTER BR101',
    marcaDaguaImagemUrl: '',
    garantiaTexto:
      'As peças substituídas e os serviços executados nesta Ordem de Serviço possuem garantia legal de 90 (noventa) dias a partir da data de entrega do veículo, cobrindo defeitos de fabricação ou execução técnica.',
    logoUrl: '/logo-truck-center.jpeg',
  };

  const orders: ServiceOrder[] = [
    {
      id: 'os-0142',
      number: '0142',
      placa: 'BRA-2E19',
      modelo: 'Toyota Corolla XEi',
      ano: '2022',
      cor: 'Prata',
      km: '42.850',
      cliente: 'Rafael Mendes',
      whatsapp: '(73) 98132-5402',
      cpfCnpj: '321.456.789-00',
      pin: '4829',
      dataEntrada: today,
      previsaoEntrega: tomorrow,
      previsaoTexto: 'hoje às 17:00',
      status: 'Em Execução',
      descricao: 'Troca de pastilhas e fluido de freio',
      notaProgresso: 'Troca de pastilhas de freio e fluido em andamento. Previsão: hoje às 17:00.',
      pecas: [
        { id: 'p-1', desc: 'Jogo de Pastilhas de Freio Dianteiras', qtd: 1, unit: 480 },
        { id: 'p-2', desc: 'Fluido de Freio DOT 4 (500ml)', qtd: 2, unit: 95 },
        { id: 'p-3', desc: 'Sensor de Desgaste OEM', qtd: 1, unit: 160 },
      ],
      mao: [
        { id: 'm-1', desc: 'Substituição de pastilhas e sangria do sistema', qtd: 1, unit: 320 },
        { id: 'm-2', desc: 'Limpeza de pinças e calibração de freio', qtd: 1, unit: 130 },
      ],
      lancadoNoCaixa: true,
    },
    {
      id: 'os-0143',
      number: '0143',
      placa: 'FGH-7J89',
      modelo: 'Hyundai HB20S',
      ano: '2021',
      km: '58.400',
      cliente: 'Mariana Costa',
      whatsapp: '(11) 99123-4567',
      pin: '1234',
      dataEntrada: today,
      previsaoEntrega: tomorrow,
      previsaoTexto: 'amanhã às 11:00',
      status: 'Orçamento Pendente',
      descricao: "Troca de correia dentada e bomba d'água",
      notaProgresso: 'Orçamento enviado para aprovação via WhatsApp.',
      pecas: [
        { id: 'p-4', desc: 'Kit Correia Dentada + Tensor Original', qtd: 1, unit: 420 },
        { id: 'p-5', desc: "Bomba d'água + Aditivo Radiador", qtd: 1, unit: 210 },
      ],
      mao: [
        { id: 'm-3', desc: "Substituição de correia dentada e bomba d'água", qtd: 1, unit: 260 },
      ],
      lancadoNoCaixa: false,
    },
    {
      id: 'os-0144',
      number: '0144',
      placa: 'KLM-3N12',
      modelo: 'Jeep Compass',
      ano: '2020',
      km: '60.120',
      cliente: 'Roberto Alves',
      whatsapp: '(11) 97744-1122',
      pin: '3344',
      dataEntrada: today,
      previsaoEntrega: addDaysISO(today, 2),
      previsaoTexto: `${formatDateBR(addDaysISO(today, 2))} às 16:00`,
      status: 'Orçamento Pendente',
      descricao: 'Revisão 60.000 km + troca de fluido câmbio',
      notaProgresso: 'Aguardando confirmação do orçamento de revisão completa.',
      pecas: [
        { id: 'p-6', desc: 'Fluido Câmbio Automático ATF (6L)', qtd: 1, unit: 890 },
        { id: 'p-7', desc: 'Kit Filtros (Óleo, Ar, Combustível, Cabine)', qtd: 1, unit: 460 },
      ],
      mao: [
        { id: 'm-4', desc: 'Revisão programada 60.000 km + diálise câmbio', qtd: 1, unit: 800 },
      ],
      lancadoNoCaixa: false,
    },
    {
      id: 'os-0145',
      number: '0145',
      placa: 'QWE-4R56',
      modelo: 'Chevrolet Onix Turbo',
      ano: '2023',
      km: '21.300',
      cliente: 'Lucas Ferreira',
      whatsapp: '(11) 98410-9988',
      pin: '5566',
      dataEntrada: today,
      previsaoEntrega: today,
      previsaoTexto: 'hoje às 18:00',
      status: 'Aguardando Avaliação',
      descricao: 'Diagnóstico de ruído na suspensão dianteira',
      notaProgresso: 'Veículo na fila de elevador para inspeção de suspensão.',
      pecas: [],
      mao: [{ id: 'm-5', desc: 'Diagnóstico técnico de suspensão e rodagem', qtd: 1, unit: 180 }],
      lancadoNoCaixa: false,
    },
    {
      id: 'os-0147',
      number: '0147',
      placa: 'DEF-8G41',
      modelo: 'Honda HR-V Touring',
      ano: '2020',
      cor: 'Branco',
      km: '39.400',
      cliente: 'Rafael Mendes',
      whatsapp: '(73) 98132-5402',
      cpfCnpj: '321.456.789-00',
      pin: '4829',
      dataEntrada: today,
      previsaoEntrega: tomorrow,
      previsaoTexto: 'amanhã às 15:00',
      status: 'Aprovado',
      descricao: 'Revisão 40.000 km + higienização A/C',
      notaProgresso: 'Orçamento aprovado pelo cliente; entrando no box técnico.',
      pecas: [
        { id: 'p-13', desc: 'Óleo 0W20 + Filtros Honda', qtd: 1, unit: 390 },
      ],
      mao: [{ id: 'm-10', desc: 'Revisão 40.000 km + aplicação ozônio', qtd: 1, unit: 290 }],
      lancadoNoCaixa: false,
    },
    {
      id: 'os-0146',
      number: '0146',
      placa: 'PQR-9S45',
      modelo: 'Honda Civic EXL',
      ano: '2019',
      km: '74.500',
      cliente: 'Carla Nunes',
      whatsapp: '(11) 96554-3321',
      pin: '7788',
      dataEntrada: yesterday,
      previsaoEntrega: tomorrow,
      previsaoTexto: 'amanhã às 14:00',
      status: 'Aguardando Peça',
      descricao: 'Substituição de amortecedores dianteiros',
      notaProgresso: 'Par de amortecedores dianteiros em trânsito pelo distribuidor.',
      pecas: [
        { id: 'p-8', desc: 'Par Amortecedores Dianteiros Cofap + Coxins', qtd: 1, unit: 1220 },
      ],
      mao: [{ id: 'm-6', desc: 'Troca de amortecedores e alinhamento', qtd: 1, unit: 420 }],
      lancadoNoCaixa: false,
    },
    {
      id: 'os-0141',
      number: '0141',
      placa: 'TUV-6W78',
      modelo: 'VW T-Cross Highline',
      ano: '2022',
      km: '34.100',
      cliente: 'Eduardo Lima',
      whatsapp: '(11) 98112-4455',
      pin: '9012',
      dataEntrada: today,
      previsaoEntrega: today,
      previsaoTexto: 'Pronto para retirada',
      status: 'Pronto',
      descricao: 'Troca de óleo sintético 5W30 e filtros',
      notaProgresso: 'Serviço finalizado e veículo lavado. Pronto para retirada.',
      pecas: [
        { id: 'p-9', desc: 'Óleo Sintético 5W30 Norma VW 508 (5L)', qtd: 1, unit: 320 },
        { id: 'p-10', desc: 'Filtro de Óleo e Filtro de Ar', qtd: 1, unit: 100 },
      ],
      mao: [{ id: 'm-7', desc: 'Troca de óleo e inspeção de 20 itens', qtd: 1, unit: 120 }],
      lancadoNoCaixa: true,
    },
    {
      id: 'os-0139',
      number: '0139',
      placa: 'XYZ-1A23',
      modelo: 'Chevrolet Tracker',
      ano: '2021',
      km: '48.900',
      cliente: 'Patrícia Souza',
      whatsapp: '(11) 97223-8899',
      pin: '3456',
      dataEntrada: yesterday,
      previsaoEntrega: today,
      previsaoTexto: 'Pronto para retirada',
      status: 'Pronto',
      descricao: 'Alinhamento 3D e balanceamento',
      notaProgresso: 'Geometria 3D calibrada e balanceamento nas 4 rodas concluído.',
      pecas: [{ id: 'p-11', desc: 'Contrapesos e válvulas', qtd: 1, unit: 70 }],
      mao: [{ id: 'm-8', desc: 'Alinhamento 3D + Balanceamento 4 rodas', qtd: 1, unit: 420 }],
      lancadoNoCaixa: true,
    },
    {
      id: 'os-0138',
      number: '0138',
      placa: 'CDE-5B67',
      modelo: 'Fiat Argo Drive',
      ano: '2020',
      km: '51.200',
      cliente: 'Bruno Rocha',
      whatsapp: '(11) 96334-1212',
      pin: '6789',
      dataEntrada: twoDaysAgo,
      previsaoEntrega: yesterday,
      dataEntrega: yesterday,
      previsaoTexto: 'Entregue ao cliente',
      status: 'Entregue',
      descricao: 'Higienização de ar-condicionado e filtro',
      notaProgresso: 'Veículo entregue ao proprietário com garantia de 90 dias.',
      pecas: [
        { id: 'p-12', desc: 'Filtro de Cabine Carvão Ativado + Higienizador', qtd: 1, unit: 160 },
      ],
      mao: [{ id: 'm-9', desc: 'Higienização completa do sistema A/C', qtd: 1, unit: 260 }],
      lancadoNoCaixa: true,
    },
  ];

  const slots: AgendaSlot[] = [
    {
      id: `slot-${today}-0800`,
      dayKey: 'hoje',
      dateISO: today,
      time: '08:00',
      status: 'ocupado',
      agendaStatus: 'Convertido em OS',
      origin: 'online',
      placa: 'BRA-2E19',
      modelo: 'Toyota Corolla XEi 2022',
      cliente: 'Rafael Mendes',
      whatsapp: '(73) 98132-5402',
      servico: 'Revisão Geral (50.000 km)',
      pin: '4829',
      osId: 'os-0142',
    },
    {
      id: `slot-${today}-0900`,
      dayKey: 'hoje',
      dateISO: today,
      time: '09:00',
      status: 'ocupado',
      agendaStatus: 'Confirmado',
      origin: 'encaixe',
      placa: 'FGH-7J89',
      modelo: 'Hyundai HB20S 2021',
      cliente: 'Mariana Costa',
      whatsapp: '(11) 99123-4567',
      servico: 'Troca de Óleo e Filtros',
      pin: '1234',
    },
    { id: `slot-${today}-1000`, dayKey: 'hoje', dateISO: today, time: '10:00', status: 'livre' },
    {
      id: `slot-${today}-1100`,
      dayKey: 'hoje',
      dateISO: today,
      time: '11:00',
      status: 'ocupado',
      agendaStatus: 'Agendado',
      origin: 'online',
      placa: 'KLM-3N12',
      modelo: 'Jeep Compass 2020',
      cliente: 'Roberto Alves',
      whatsapp: '(11) 97744-1122',
      servico: 'Freios — revisão e ruído ao frear',
      pin: '3344',
    },
    { id: `slot-${today}-1400`, dayKey: 'hoje', dateISO: today, time: '14:00', status: 'livre' },
    {
      id: `slot-${today}-1500`,
      dayKey: 'hoje',
      dateISO: today,
      time: '15:00',
      status: 'ocupado',
      agendaStatus: 'Chegou',
      origin: 'online',
      placa: 'QWE-4R56',
      modelo: 'Chevrolet Onix Turbo 2023',
      cliente: 'Lucas Ferreira',
      whatsapp: '(11) 98410-9988',
      servico: 'Diagnóstico / Barulho na suspensão dianteira',
      pin: '5566',
    },
    {
      id: `slot-${today}-1600`,
      dayKey: 'hoje',
      dateISO: today,
      time: '16:00',
      status: 'ocupado',
      agendaStatus: 'Agendado',
      origin: 'encaixe',
      placa: 'PQR-9S45',
      modelo: 'Honda Civic EXL 2019',
      cliente: 'Carla Nunes',
      whatsapp: '(11) 96554-3321',
      servico: 'Alinhamento 3D e Balanceamento',
      pin: '7788',
    },
    { id: `slot-${today}-1700`, dayKey: 'hoje', dateISO: today, time: '17:00', status: 'livre' },

    // Ontem
    {
      id: `slot-${yesterday}-0800`,
      dayKey: 'ontem',
      dateISO: yesterday,
      time: '08:00',
      status: 'ocupado',
      agendaStatus: 'Convertido em OS',
      origin: 'online',
      placa: 'XYZ-1A23',
      modelo: 'Chevrolet Tracker 2021',
      cliente: 'Patrícia Souza',
      whatsapp: '(11) 97223-8899',
      servico: 'Alinhamento 3D e balanceamento',
      pin: '3456',
      osId: 'os-0139',
    },
    {
      id: `slot-${yesterday}-0900`,
      dayKey: 'ontem',
      dateISO: yesterday,
      time: '09:00',
      status: 'ocupado',
      agendaStatus: 'Convertido em OS',
      origin: 'encaixe',
      placa: 'PQR-9S45',
      modelo: 'Honda Civic EXL 2019',
      cliente: 'Carla Nunes',
      whatsapp: '(11) 96554-3321',
      servico: 'Avaliação de suspensão dianteira',
      pin: '7788',
      osId: 'os-0146',
    },

    // Amanhã
    {
      id: `slot-${tomorrow}-0900`,
      dayKey: 'amanha',
      dateISO: tomorrow,
      time: '09:00',
      status: 'ocupado',
      agendaStatus: 'Confirmado',
      origin: 'online',
      placa: 'DEF-8G41',
      modelo: 'Honda HR-V Touring 2020',
      cliente: 'Rafael Mendes',
      whatsapp: '(73) 98132-5402',
      servico: 'Revisão Geral',
      pin: '4829',
    },
  ];

  const customers: Customer[] = [
    {
      id: 'cli-1',
      nome: 'Rafael Mendes',
      whatsapp: '(73) 98132-5402',
      pin: '4829',
      cpfCnpj: '321.456.789-00',
      ultimaVisita: formatDateBR(today),
      veiculos: [
        { id: 'v-1', placa: 'BRA-2E19', modelo: 'Toyota Corolla XEi', ano: '2022', cor: 'Prata' },
        { id: 'v-2', placa: 'DEF-8G41', modelo: 'Honda HR-V Touring', ano: '2020', cor: 'Branco' },
      ],
    },
    {
      id: 'cli-2',
      nome: 'Mariana Costa',
      whatsapp: '(11) 99123-4567',
      pin: '1234',
      ultimaVisita: formatDateBR(yesterday),
      veiculos: [
        { id: 'v-3', placa: 'FGH-7J89', modelo: 'Hyundai HB20S', ano: '2021', cor: 'Cinza' },
      ],
    },
    {
      id: 'cli-3',
      nome: 'Roberto Alves',
      whatsapp: '(11) 97744-1122',
      pin: '3344',
      ultimaVisita: formatDateBR(twoDaysAgo),
      veiculos: [
        { id: 'v-4', placa: 'KLM-3N12', modelo: 'Jeep Compass', ano: '2020', cor: 'Preto' },
      ],
    },
    {
      id: 'cli-4',
      nome: 'Carla Nunes',
      whatsapp: '(11) 96554-3321',
      pin: '7788',
      ultimaVisita: formatDateBR(yesterday),
      veiculos: [
        { id: 'v-5', placa: 'PQR-9S45', modelo: 'Honda Civic EXL', ano: '2019', cor: 'Azul' },
      ],
    },
    {
      id: 'cli-5',
      nome: 'Lucas Ferreira',
      whatsapp: '(11) 98410-9988',
      pin: '5566',
      ultimaVisita: formatDateBR(today),
      veiculos: [
        { id: 'v-6', placa: 'QWE-4R56', modelo: 'Chevrolet Onix Turbo', ano: '2023', cor: 'Branco' },
      ],
    },
    {
      id: 'cli-6',
      nome: 'Eduardo Lima',
      whatsapp: '(11) 98112-4455',
      pin: '9012',
      ultimaVisita: formatDateBR(today),
      veiculos: [
        { id: 'v-7', placa: 'TUV-6W78', modelo: 'VW T-Cross Highline', ano: '2022', cor: 'Cinza' },
      ],
    },
    {
      id: 'cli-7',
      nome: 'Patrícia Souza',
      whatsapp: '(11) 97223-8899',
      pin: '3456',
      ultimaVisita: formatDateBR(yesterday),
      veiculos: [
        { id: 'v-8', placa: 'XYZ-1A23', modelo: 'Chevrolet Tracker', ano: '2021', cor: 'Prata' },
      ],
    },
    {
      id: 'cli-8',
      nome: 'Bruno Rocha',
      whatsapp: '(11) 96334-1212',
      pin: '6789',
      ultimaVisita: formatDateBR(twoDaysAgo),
      veiculos: [
        { id: 'v-9', placa: 'CDE-5B67', modelo: 'Fiat Argo Drive', ano: '2020', cor: 'Vermelho' },
      ],
    },
  ];

  const services: CatalogService[] = [
    {
      id: 'srv-1',
      nome: 'Troca de Óleo e Filtro',
      categoria: 'Revisão',
      tempoEstimado: '45 min',
      precoSugerido: 320,
      ativoOnline: true,
    },
    {
      id: 'srv-2',
      nome: 'Alinhamento e Balanceamento',
      categoria: 'Suspensão',
      tempoEstimado: '60 min',
      precoSugerido: 240,
      ativoOnline: true,
    },
    {
      id: 'srv-3',
      nome: 'Revisão de Freios',
      categoria: 'Freios',
      tempoEstimado: '90 min',
      precoSugerido: 480,
      ativoOnline: true,
    },
    {
      id: 'srv-4',
      nome: 'Diagnóstico Scanner',
      categoria: 'Elétrica',
      tempoEstimado: '40 min',
      precoSugerido: 180,
      ativoOnline: true,
    },
  ];

  const transactions: FinancialTransaction[] = [
    {
      id: 'tx-1',
      data: today,
      dataVencimento: today,
      descricao: 'OS #0142 — Toyota Corolla XEi (Freios)',
      categoria: 'Serviço & Peças',
      formaPagamento: 'Pix',
      statusPagamento: 'Pago / Efetivado',
      valor: 1280,
      tipo: 'Receita',
      osNumero: '0142',
      clienteNome: 'Rafael Mendes',
      placa: 'BRA-2E19',
    },
    {
      id: 'tx-2',
      data: today,
      dataVencimento: today,
      descricao: 'OS #0141 — VW T-Cross (Troca de Óleo)',
      categoria: 'Manutenção',
      formaPagamento: 'Cartão Crédito',
      statusPagamento: 'Pago / Efetivado',
      valor: 540,
      tipo: 'Receita',
      osNumero: '0141',
      clienteNome: 'Eduardo Lima',
      placa: 'TUV-6W78',
    },
    {
      id: 'tx-3',
      data: yesterday,
      dataVencimento: yesterday,
      descricao: 'Lote Pastilhas de Freio Linha Leve/Utilitários',
      categoria: 'Compra de Peças / Fornecedor',
      formaPagamento: 'Boleto',
      statusPagamento: 'Pago / Efetivado',
      valor: 1850,
      tipo: 'Despesa',
      fornecedor: 'Distribuidora AutoPeças Paulista',
      notaRecibo: 'NF-004821',
      compraId: 'comp-1',
      observacoes: 'Fornecedor: Distribuidora AutoPeças Paulista • NF: NF-004821',
    },
    {
      id: 'tx-4',
      data: yesterday,
      dataVencimento: yesterday,
      descricao: 'OS #0139 — Chevrolet Tracker (Alinhamento 3D)',
      categoria: 'Serviço & Peças',
      formaPagamento: 'Cartão Débito',
      statusPagamento: 'Pago / Efetivado',
      valor: 490,
      tipo: 'Receita',
      osNumero: '0139',
      clienteNome: 'Patrícia Souza',
      placa: 'XYZ-1A23',
    },
    {
      id: 'tx-5',
      data: twoDaysAgo,
      dataVencimento: twoDaysAgo,
      descricao: 'Energia Elétrica e Compressor — Dezembro',
      categoria: 'Despesa Fixa - Luz/Água/Aluguel',
      formaPagamento: 'Boleto',
      statusPagamento: 'Pago / Efetivado',
      valor: 920,
      tipo: 'Despesa',
      recorrenciaId: 'rec-energia',
      competenciaMes: today.slice(0, 7),
    },
    {
      id: 'tx-6',
      data: twoDaysAgo,
      dataVencimento: twoDaysAgo,
      descricao: 'OS #0138 — Fiat Argo Drive (Ar-Condicionado)',
      categoria: 'Serviço & Peças',
      formaPagamento: 'Dinheiro',
      statusPagamento: 'Pago / Efetivado',
      valor: 420,
      tipo: 'Receita',
      osNumero: '0138',
      clienteNome: 'Bruno Rocha',
      placa: 'CDE-5B67',
    },
    {
      id: 'tx-7',
      data: weekSampleDate,
      dataVencimento: weekSampleDate,
      descricao: 'Faturamento Semana Anterior — Serviços Diversos',
      categoria: 'Serviço & Peças',
      formaPagamento: 'Pix',
      statusPagamento: 'Pago / Efetivado',
      valor: 12090,
      tipo: 'Receita',
    },
    {
      id: 'tx-8',
      data: earlyMonthDate,
      dataVencimento: earlyMonthDate,
      descricao: 'Aluguel Galpão & Estoque Mensal de Óleos',
      categoria: 'Despesa Fixa - Luz/Água/Aluguel',
      formaPagamento: 'Boleto',
      statusPagamento: 'Pago / Efetivado',
      valor: 2570,
      tipo: 'Despesa',
      recorrenciaId: 'rec-aluguel',
      competenciaMes: today.slice(0, 7),
    },
    {
      id: 'tx-9',
      data: today,
      dataVencimento: today,
      descricao: 'OS #0144 — Jeep Compass (Previsão Aprovação)',
      categoria: 'Serviço & Peças',
      formaPagamento: 'Pix',
      statusPagamento: 'Pendente / A Pagar',
      valor: 2150,
      tipo: 'Receita',
      osNumero: '0144',
      clienteNome: 'Roberto Alves',
      placa: 'KLM-3N12',
    },
  ];

  const purchases: PurchaseRecord[] = [
    {
      id: 'comp-1',
      descricao: 'Lote Pastilhas de Freio Linha Leve/Utilitários',
      fornecedor: 'Distribuidora AutoPeças Paulista',
      notaRecibo: 'NF-004821',
      data: yesterday,
      valorTotal: 1850,
      formaPagamento: 'Boleto',
      statusPagamento: 'Pago / Efetivado',
      transactionId: 'tx-3',
    },
  ];

  const highlights: StructureHighlight[] = [
    {
      id: 'hl-1',
      titulo: 'Maquinário Moderno',
      descricao: 'Equipamentos de alta precisão para diagnóstico e manutenção pesada.',
      icone: 'precision_manufacturing',
    },
    {
      id: 'hl-2',
      titulo: 'Qualidade Garantida',
      descricao: 'Peças de procedência e execução técnica seguindo padrões de fábrica.',
      icone: 'verified',
    },
    {
      id: 'hl-3',
      titulo: 'Especialistas em Linha Pesada',
      descricao: 'Experiência dedicada a caminhões, carretas e frotas.',
      icone: 'local_shipping',
    },
    {
      id: 'hl-4',
      titulo: 'Agilidade e Transparência',
      descricao: 'Acompanhamento claro do serviço direto pelo celular.',
      icone: 'smartphone',
    },
  ];

  const showcaseItems: ShowcaseServiceItem[] = [
    {
      id: 'sc-1',
      titulo: 'Diagnóstico Eletrônico Avançado',
      descricao:
        'Scanners multimarcas de última geração para leitura precisa de módulos diesel, injeção eletrônica e sistemas de freio ABS/EBS.',
      imagemUrl: '/logo-truck-center.jpeg',
      badge: 'Scanner Diesel',
      servicoRelacionado: 'Diagnóstico Scanner',
      destaqueAcao: 'blue',
    },
    {
      id: 'sc-2',
      titulo: 'Manutenção Mecânica e Suspensão',
      descricao:
        'Torquímetros calibrados, prensas hidráulicas e ferramental pesado para freios, suspensão, transmissão e diferencial com rigor técnico.',
      imagemUrl: '/logo-truck-center.jpeg',
      badge: 'Linha Pesada',
      servicoRelacionado: 'Revisão de Freios',
      destaqueAcao: 'green',
    },
    {
      id: 'sc-3',
      titulo: 'Revisão Completa de Frotas',
      descricao:
        'Checklist preventivo estruturado para caminhões, utilitários e carretas, com controle de troca de óleos, filtros e alinhamento para evitar paradas na rodovia.',
      imagemUrl: '/logo-truck-center.jpeg',
      badge: 'Frotas & Rodovia',
      servicoRelacionado: 'Troca de Óleo e Filtro',
      destaqueAcao: 'blue',
    },
  ];

  const budgets: Orcamento[] = [
    {
      id: 'orc-0001',
      number: '0001',
      cliente: 'Transportadora Litoral Sul',
      whatsapp: '(73) 99988-2211',
      cpfCnpj: undefined,
      pin: '4422',
      placa: 'BRA-2E19',
      modelo: 'Volvo FH 540',
      ano: '2023',
      cor: 'Branco',
      km: '142.000',
      dataCriacao: today,
      validadeDias: settings.validadeOrcamentoDias,
      dataValidade: addDaysISO(today, settings.validadeOrcamentoDias),
      status: 'Aberto / Enviado',
      descricao: 'Revisão Preventiva de Freios e Troca de Óleo do Diferencial',
      observacoes: 'Proposta enviada ao gestor de frota para aprovação.',
      pecas: [
        { id: 'op-1', desc: 'Jogo de Lonas de Freio Traseiro Pesado', qtd: 2, unit: 680 },
        { id: 'op-2', desc: 'Óleo Diferencial 85W140 (Balde 20L)', qtd: 1, unit: 590 },
      ],
      mao: [
        { id: 'om-1', desc: 'Revisão de Freios', qtd: 1, unit: 580 },
        { id: 'om-2', desc: 'Troca de Óleo e Filtro', qtd: 1, unit: 420 },
      ],
    },
  ];

  return {
    workshopOpen: true,
    settings,
    orders,
    budgets,
    slots,
    customers,
    services,
    serviceCategories: [...DEFAULT_SERVICE_CATEGORIES],
    transactions,
    purchases,
    paymentMethods: DEFAULT_PAYMENT_METHODS.map((pm) => ({ ...pm })),
    recurringExpenses: DEFAULT_RECURRING_EXPENSES.map((r) => ({ ...r })),
    employees: createDefaultEmployees(),
    showcaseTitle: 'Nossa Estrutura, Máquinas e Qualidade',
    showcaseSubtitle:
      'Tecnologia de diagnóstico, ferramental pesado e padrão técnico para manter seu veículo e sua frota rodando com segurança.',
    highlights,
    showcaseItems,
  };
}

function readStateSync(): WorkshopState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkshopState>;
      const fallback = createInitialState();
      if (parsed && Array.isArray(parsed.orders) && Array.isArray(parsed.slots)) {
        let mergedSettings: WorkshopSettings = parsed.settings
          ? { ...fallback.settings, ...parsed.settings }
          : fallback.settings;
        if (mergedSettings.endereco.includes('São José') || mergedSettings.endereco.includes('Rod. BR-101')) {
          mergedSettings = {
            ...mergedSettings,
            endereco: fallback.settings.endereco,
            numero: fallback.settings.numero,
            uf: fallback.settings.uf,
            cep: fallback.settings.cep,
            telefone: fallback.settings.telefone,
            cnpj: fallback.settings.cnpj,
            nome: fallback.settings.nome,
          };
        }
        if (
          mergedSettings.endereco === 'Rua do Contorno, nº 180, Nova Eunápolis, Eunápolis - BA' &&
          !parsed.settings?.numero
        ) {
          mergedSettings = {
            ...mergedSettings,
            endereco: fallback.settings.endereco,
            numero: fallback.settings.numero,
            uf: fallback.settings.uf,
          };
        }
        const normHours = normalizeOperatingHours(
          mergedSettings.horarioAbertura,
          mergedSettings.horarioFechamento
        );
        mergedSettings = {
          ...mergedSettings,
          validadeOrcamentoDias:
            Number(mergedSettings.validadeOrcamentoDias) > 0
              ? Number(mergedSettings.validadeOrcamentoDias)
              : fallback.settings.validadeOrcamentoDias,
          horarioAbertura: normHours.abertura,
          horarioFechamento: normHours.fechamento,
          marcaDaguaAtiva:
            typeof mergedSettings.marcaDaguaAtiva === 'boolean'
              ? mergedSettings.marcaDaguaAtiva
              : fallback.settings.marcaDaguaAtiva,
        };
        return {
          workshopOpen: typeof parsed.workshopOpen === 'boolean' ? parsed.workshopOpen : true,
          settings: mergedSettings,
          orders: parsed.orders.map((o) =>
            o.status === 'Entregue' && !o.dataEntrega
              ? { ...o, dataEntrega: o.previsaoEntrega || o.dataEntrada }
              : o
          ),
          budgets: Array.isArray(parsed.budgets) ? parsed.budgets : fallback.budgets,
          slots: parsed.slots.map((s) =>
            s.status === 'ocupado'
              ? { ...s, agendaStatus: resolveAgendaStatus(s) }
              : s
          ),
          customers: (parsed.customers || fallback.customers).map((c) => ({
            ...c,
            pin: c.pin || '1234',
          })),
          services: parsed.services || fallback.services,
          serviceCategories: Array.from(
            new Set([
              ...(Array.isArray(parsed.serviceCategories) && parsed.serviceCategories.length > 0
                ? parsed.serviceCategories
                : DEFAULT_SERVICE_CATEGORIES),
              ...(parsed.services || fallback.services).map((s) => s.categoria).filter(Boolean),
            ])
          ),
          transactions: parsed.transactions || fallback.transactions,
          purchases: Array.isArray(parsed.purchases)
            ? parsed.purchases
            : fallback.purchases,
          paymentMethods:
            Array.isArray(parsed.paymentMethods) && parsed.paymentMethods.length > 0
              ? parsed.paymentMethods.map((pm) => ({
                  ...pm,
                  taxaPercentual: Number(pm.taxaPercentual) || 0,
                  prazoCompensacaoDias: Math.max(0, Math.round(Number(pm.prazoCompensacaoDias) || 0)),
                  ativo: typeof pm.ativo === 'boolean' ? pm.ativo : true,
                }))
              : DEFAULT_PAYMENT_METHODS.map((pm) => ({ ...pm })),
          recurringExpenses: Array.isArray(parsed.recurringExpenses)
            ? parsed.recurringExpenses.map((r) => ({
                ...r,
                valorPadrao: Number(r.valorPadrao) || 0,
                diaVencimento: Math.min(31, Math.max(1, Math.round(Number(r.diaVencimento) || 1))),
                status: r.status === 'Pausada' ? 'Pausada' : 'Ativa',
              }))
            : DEFAULT_RECURRING_EXPENSES.map((r) => ({ ...r })),
          employees:
            Array.isArray(parsed.employees) && parsed.employees.length > 0
              ? parsed.employees.map((emp) => {
                  const role: EmployeeRole = EMPLOYEE_ROLES.includes(emp.cargo)
                    ? emp.cargo
                    : 'Auxiliar';
                  return {
                    ...emp,
                    cargo: role,
                    status: emp.status === 'Inativo' ? 'Inativo' : 'Ativo',
                    permissoes: normalizePermissions(emp.permissoes, role),
                  };
                })
              : createDefaultEmployees(),
          showcaseTitle:
            typeof parsed.showcaseTitle === 'string'
              ? parsed.showcaseTitle
              : fallback.showcaseTitle,
          showcaseSubtitle:
            typeof parsed.showcaseSubtitle === 'string'
              ? parsed.showcaseSubtitle
              : fallback.showcaseSubtitle,
          highlights:
            Array.isArray(parsed.highlights) && parsed.highlights.length > 0
              ? parsed.highlights
              : fallback.highlights,
          showcaseItems: Array.isArray(parsed.showcaseItems)
            ? parsed.showcaseItems
            : fallback.showcaseItems,
        };
      }
    }
  } catch {
    // ignore corrupted storage
  }
  const seeded = createInitialState();
  writeStateSync(seeded);
  return seeded;
}

function writeStateSync(state: WorkshopState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function computeNextOsNumber(orders: ServiceOrder[]): string {
  const maxNum = orders.reduce((max, o) => {
    const n = parseInt(o.number, 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 146);
  return String(maxNum + 1).padStart(4, '0');
}

function computeNextBudgetNumber(budgets: Orcamento[]): string {
  const maxNum = budgets.reduce((max, b) => {
    const n = parseInt(b.number, 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return String(maxNum + 1).padStart(4, '0');
}

function upsertCustomerVehicle(
  customers: Customer[],
  payload: {
    nome: string;
    whatsapp: string;
    cpfCnpj?: string;
    pin: string;
    placa: string;
    modelo: string;
    ano?: string;
    cor?: string;
  },
  dateISO: string,
  now: number
): Customer[] {
  const digits = normalizeDigits(payload.whatsapp);
  const normPlate = normalizePlate(payload.placa);
  const placaUpper = payload.placa.trim().toUpperCase();
  const cleanNome = payload.nome.trim();
  const cleanCpfCnpj = payload.cpfCnpj?.trim() || undefined;
  const cleanModelo = payload.modelo.trim();
  const cleanAno = payload.ano?.trim();
  const cleanCor = payload.cor?.trim();

  const idx = customers.findIndex((c) =>
    digits
      ? normalizeDigits(c.whatsapp) === digits
      : c.veiculos.some((v) => normalizePlate(v.placa) === normPlate)
  );
  const next = [...customers];

  if (idx >= 0) {
    const cust = next[idx];
    const vehicleIdx = cust.veiculos.findIndex((v) => normalizePlate(v.placa) === normPlate);
    const updatedVehicles =
      vehicleIdx >= 0
        ? cust.veiculos.map((v, vI) =>
            vI === vehicleIdx
              ? {
                  ...v,
                  modelo: (!v.modelo || v.modelo === 'Veículo') && cleanModelo ? cleanModelo : v.modelo,
                  ano: (!v.ano || v.ano === '-') && cleanAno && cleanAno !== '-' ? cleanAno : v.ano,
                  cor: (!v.cor || v.cor === '-') && cleanCor && cleanCor !== '-' ? cleanCor : v.cor,
                }
              : v
          )
        : [
            ...cust.veiculos,
            {
              id: `v-${now}`,
              placa: placaUpper,
              modelo: cleanModelo,
              ano: cleanAno || '-',
              cor: cleanCor || '-',
            },
          ];

    next[idx] = {
      ...cust,
      nome: cleanNome || cust.nome,
      whatsapp: payload.whatsapp.trim() || cust.whatsapp,
      cpfCnpj: cleanCpfCnpj || cust.cpfCnpj,
      pin: cust.pin || payload.pin,
      ultimaVisita: formatDateBR(dateISO),
      veiculos: updatedVehicles,
    };
  } else {
    next.unshift({
      id: `cli-${now}`,
      nome: cleanNome,
      whatsapp: payload.whatsapp.trim(),
      cpfCnpj: cleanCpfCnpj,
      pin: payload.pin,
      ultimaVisita: formatDateBR(dateISO),
      veiculos: [
        {
          id: `v-${now}`,
          placa: placaUpper,
          modelo: cleanModelo,
          ano: cleanAno || '-',
          cor: cleanCor || '-',
        },
      ],
    });
  }
  return next;
}

export const oficinaService = {
  async loadState(): Promise<WorkshopState> {
    return readStateSync();
  },

  async isAuthenticated(): Promise<boolean> {
    try {
      if (localStorage.getItem(AUTH_STORAGE_KEY) !== '1') return false;
      const emp = await this.getCurrentSessionEmployee();
      return Boolean(emp && emp.status === 'Ativo');
    } catch {
      return false;
    }
  },

  async getCurrentSessionEmployee(): Promise<Employee | null> {
    try {
      if (localStorage.getItem(AUTH_STORAGE_KEY) !== '1') return null;
      const state = readStateSync();
      const employees = state.employees || createDefaultEmployees();
      const storedId = localStorage.getItem(AUTH_USER_STORAGE_KEY);
      if (storedId) {
        const found = employees.find((e) => e.id === storedId);
        if (!found || found.status !== 'Ativo') {
          localStorage.removeItem(AUTH_STORAGE_KEY);
          localStorage.removeItem(AUTH_USER_STORAGE_KEY);
          return null;
        }
        return {
          ...found,
          permissoes: normalizePermissions(found.permissoes, found.cargo),
        };
      }
      const fallbackAdmin =
        employees.find((e) => e.status === 'Ativo' && e.cargo === 'Administrador / Chefe') ||
        employees.find((e) => e.status === 'Ativo') ||
        null;
      if (fallbackAdmin) {
        localStorage.setItem(AUTH_USER_STORAGE_KEY, fallbackAdmin.id);
        return {
          ...fallbackAdmin,
          permissoes: normalizePermissions(fallbackAdmin.permissoes, fallbackAdmin.cargo),
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  async authenticateAdmin(
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; employee?: Employee }> {
    const e = email.trim().toLowerCase();
    const p = password.trim();
    if (!e || !p) {
      return { ok: false, error: 'Informe seu e-mail/login e senha de acesso.' };
    }
    const state = readStateSync();
    const employees = state.employees || createDefaultEmployees();
    const matched = employees.find((emp) => emp.email.trim().toLowerCase() === e);

    if (matched) {
      if (matched.status !== 'Ativo') {
        return {
          ok: false,
          error: 'Este colaborador está Inativo no momento. Procure o Administrador.',
        };
      }
      if ((matched.senhaProvisoria || '').trim() !== p) {
        return {
          ok: false,
          error: 'Senha incorreta. Verifique os dados informados.',
        };
      }
      try {
        localStorage.setItem(AUTH_STORAGE_KEY, '1');
        localStorage.setItem(AUTH_USER_STORAGE_KEY, matched.id);
      } catch {
        // ignore
      }
      return {
        ok: true,
        employee: {
          ...matched,
          permissoes: normalizePermissions(matched.permissoes, matched.cargo),
        },
      };
    }

    return {
      ok: false,
      error: 'E-mail/login ou senha inválidos.',
    };
  },

  async logoutAdmin(): Promise<void> {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem(AUTH_USER_STORAGE_KEY);
    } catch {
      // ignore
    }
  },

  async upsertEmployee(
    payload: Omit<Employee, 'id' | 'permissoes' | 'criadoEm'> & {
      id?: string;
      permissoes?: UserPermissions;
      criadoEm?: string;
    }
  ): Promise<{ state: WorkshopState; saved: Employee }> {
    const prev = readStateSync();
    const list = prev.employees || createDefaultEmployees();
    const existing = payload.id ? list.find((item) => item.id === payload.id) : undefined;
    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanNome = payload.nome.trim();
    if (!cleanNome || !cleanEmail) {
      throw new Error('Informe o nome completo e o e-mail / login do funcionário.');
    }

    const emailConflict = list.find(
      (item) => item.id !== existing?.id && item.email.trim().toLowerCase() === cleanEmail
    );
    if (emailConflict) {
      throw new Error(`Já existe um funcionário cadastrado com o e-mail "${cleanEmail}".`);
    }

    if (
      existing &&
      existing.cargo === 'Administrador / Chefe' &&
      (payload.cargo !== 'Administrador / Chefe' || payload.status === 'Inativo')
    ) {
      const otherActiveAdmins = list.filter(
        (item) =>
          item.id !== existing.id &&
          item.cargo === 'Administrador / Chefe' &&
          item.status === 'Ativo'
      );
      if (otherActiveAdmins.length === 0) {
        throw new Error(
          'Mantenha pelo menos um Administrador / Chefe ativo para não perder o acesso administrativo.'
        );
      }
    }

    const resolvedRole: EmployeeRole = EMPLOYEE_ROLES.includes(payload.cargo)
      ? payload.cargo
      : 'Auxiliar';

    const resolvedPassword =
      payload.senhaProvisoria && payload.senhaProvisoria.trim()
        ? payload.senhaProvisoria.trim()
        : existing?.senhaProvisoria || '';

    if (!resolvedPassword) {
      throw new Error('Informe uma senha provisória para o novo funcionário.');
    }

    const resolvedPerms =
      resolvedRole === 'Administrador / Chefe'
        ? cloneFullAdminPermissions()
        : normalizePermissions(
            payload.permissoes ?? existing?.permissoes ?? getDefaultPermissionsForRole(resolvedRole),
            resolvedRole
          );

    const saved: Employee = {
      id: existing?.id || `emp-${Date.now()}`,
      nome: cleanNome,
      cargo: resolvedRole,
      email: cleanEmail,
      telefone: payload.telefone.trim(),
      senhaProvisoria: resolvedPassword,
      status: payload.status === 'Inativo' ? 'Inativo' : 'Ativo',
      permissoes: resolvedPerms,
      criadoEm: existing?.criadoEm || payload.criadoEm || getTodaySP(),
    };

    const nextEmployees = existing
      ? list.map((item) => (item.id === saved.id ? saved : item))
      : [saved, ...list];

    const next: WorkshopState = { ...prev, employees: nextEmployees };
    writeStateSync(next);
    return { state: next, saved };
  },

  async updateEmployeePermissions(
    employeeId: string,
    permissoes: UserPermissions
  ): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.employees || createDefaultEmployees();
    const nextEmployees = list.map((emp) => {
      if (emp.id !== employeeId) return emp;
      return {
        ...emp,
        permissoes:
          emp.cargo === 'Administrador / Chefe'
            ? cloneFullAdminPermissions()
            : normalizePermissions(permissoes, emp.cargo),
      };
    });
    const next: WorkshopState = { ...prev, employees: nextEmployees };
    writeStateSync(next);
    return next;
  },

  async deleteEmployee(employeeId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.employees || createDefaultEmployees();
    const target = list.find((emp) => emp.id === employeeId);
    if (!target) return prev;

    let currentSessionId: string | null = null;
    try {
      currentSessionId = localStorage.getItem(AUTH_USER_STORAGE_KEY);
    } catch {
      currentSessionId = null;
    }

    if (currentSessionId && target.id === currentSessionId) {
      throw new Error('Você não pode excluir o usuário que está conectado nesta sessão.');
    }

    if (target.cargo === 'Administrador / Chefe' && target.status === 'Ativo') {
      const otherActiveAdmins = list.filter(
        (emp) =>
          emp.id !== target.id &&
          emp.cargo === 'Administrador / Chefe' &&
          emp.status === 'Ativo'
      );
      if (otherActiveAdmins.length === 0) {
        throw new Error('Não é possível excluir o único Administrador / Chefe ativo.');
      }
    }

    const next: WorkshopState = {
      ...prev,
      employees: list.filter((emp) => emp.id !== employeeId),
    };
    writeStateSync(next);
    return next;
  },

  async toggleWorkshopOpen(): Promise<WorkshopState> {
    const prev = readStateSync();
    const next: WorkshopState = { ...prev, workshopOpen: !prev.workshopOpen };
    writeStateSync(next);
    return next;
  },

  async updateSettings(settings: WorkshopSettings): Promise<WorkshopState> {
    const prev = readStateSync();
    const normHours = normalizeOperatingHours(
      settings.horarioAbertura,
      settings.horarioFechamento
    );
    const next: WorkshopState = {
      ...prev,
      settings: {
        ...settings,
        horarioAbertura: normHours.abertura,
        horarioFechamento: normHours.fechamento,
      },
    };
    writeStateSync(next);
    return next;
  },

  async updateHighlights(highlights: StructureHighlight[]): Promise<WorkshopState> {
    const prev = readStateSync();
    const next: WorkshopState = { ...prev, highlights };
    writeStateSync(next);
    return next;
  },

  async updateShowcaseItems(showcaseItems: ShowcaseServiceItem[]): Promise<WorkshopState> {
    const prev = readStateSync();
    const next: WorkshopState = { ...prev, showcaseItems };
    writeStateSync(next);
    return next;
  },

  async updateShowcaseConfig(payload: {
    showcaseTitle: string;
    showcaseSubtitle: string;
    highlights: StructureHighlight[];
    showcaseItems: ShowcaseServiceItem[];
  }): Promise<WorkshopState> {
    const prev = readStateSync();
    const next: WorkshopState = {
      ...prev,
      showcaseTitle: payload.showcaseTitle,
      showcaseSubtitle: payload.showcaseSubtitle,
      highlights: payload.highlights,
      showcaseItems: payload.showcaseItems,
    };
    writeStateSync(next);
    return next;
  },

  async createServiceOrder(payload: {
    placa: string;
    modelo: string;
    ano: string;
    cor?: string;
    km: string;
    cliente: string;
    whatsapp: string;
    cpfCnpj?: string;
    pin?: string;
    descricao: string;
    informacoesVeiculo?: string;
    status?: OsStage;
    valorInicial?: number;
  }): Promise<{ state: WorkshopState; created: ServiceOrder }> {
    const prev = readStateSync();
    const now = Date.now();
    const today = getTodaySP();
    const tomorrow = getOffsetDateSP(1);
    const num = computeNextOsNumber(prev.orders);
    const placaUpper = payload.placa.toUpperCase();
    const pinCode = (payload.pin || String(Math.floor(1000 + Math.random() * 9000))).slice(0, 4);
    const resolvedStatus: OsStage = payload.status || 'Aguardando Avaliação';

    const catalogMatch = prev.services.find(
      (s) => s.nome.trim().toLowerCase() === payload.descricao.trim().toLowerCase()
    );
    const resolvedInitialValue =
      payload.valorInicial !== undefined
        ? payload.valorInicial
        : catalogMatch
          ? catalogMatch.precoSugerido
          : 0;

    const created: ServiceOrder = {
      id: `os-${num}-${now}`,
      number: num,
      placa: placaUpper,
      modelo: payload.modelo,
      ano: payload.ano || '2022',
      cor: payload.cor?.trim() || undefined,
      km: payload.km || 'A conferir',
      cliente: payload.cliente,
      whatsapp: payload.whatsapp.trim(),
      cpfCnpj: payload.cpfCnpj?.trim() || undefined,
      pin: pinCode,
      dataEntrada: today,
      previsaoEntrega: tomorrow,
      dataEntrega: resolvedStatus === 'Entregue' ? today : undefined,
      previsaoTexto: 'Previsão a confirmar',
      status: resolvedStatus,
      descricao: payload.descricao,
      notaProgresso: `${payload.descricao}. Aguardando inspeção técnica.`,
      informacoesVeiculo: payload.informacoesVeiculo?.trim() || undefined,
      pecas: [],
      mao:
        resolvedInitialValue > 0
          ? [{ id: `m-${now}`, desc: payload.descricao, qtd: 1, unit: resolvedInitialValue }]
          : [],
      lancadoNoCaixa: false,
    };

    const nextCustomers = upsertCustomerVehicle(
      prev.customers,
      {
        nome: payload.cliente,
        whatsapp: payload.whatsapp.trim(),
        cpfCnpj: payload.cpfCnpj?.trim() || undefined,
        pin: pinCode,
        placa: placaUpper,
        modelo: payload.modelo,
        ano: payload.ano || '2022',
        cor: payload.cor?.trim() || undefined,
      },
      today,
      now
    );

    const next: WorkshopState = {
      ...prev,
      orders: [created, ...prev.orders],
      customers: nextCustomers,
    };
    writeStateSync(next);
    return { state: next, created };
  },

  async updateServiceOrder(updated: ServiceOrder): Promise<WorkshopState> {
    const prev = readStateSync();
    const now = Date.now();
    const today = getTodaySP();
    const prevOrder = prev.orders.find((o) => o.id === updated.id);
    const placaUpper = updated.placa.trim().toUpperCase();
    const normalizedUpdated: ServiceOrder = {
      ...updated,
      placa: placaUpper,
      cor: updated.cor?.trim() || undefined,
      cpfCnpj: updated.cpfCnpj?.trim() || undefined,
      dataEntrega:
        updated.status === 'Entregue'
          ? updated.dataEntrega || prevOrder?.dataEntrega || today
          : undefined,
    };

    const nextOrders = prev.orders.map((o) =>
      o.id === normalizedUpdated.id ? normalizedUpdated : o
    );

    // Propagar alterações de cliente e veículo da OS -> Clientes
    const prevDigits = normalizeDigits(prevOrder?.whatsapp || '');
    const newDigits = normalizeDigits(normalizedUpdated.whatsapp);
    const prevPlate = normalizePlate(prevOrder?.placa || normalizedUpdated.placa);
    const newPlate = normalizePlate(normalizedUpdated.placa);

    let nextCustomers = [...prev.customers];
    const custIdx = nextCustomers.findIndex(
      (c) =>
        (prevDigits && normalizeDigits(c.whatsapp) === prevDigits) ||
        (newDigits && normalizeDigits(c.whatsapp) === newDigits) ||
        c.veiculos.some((v) => {
          const vp = normalizePlate(v.placa);
          return vp === prevPlate || vp === newPlate;
        })
    );

    if (custIdx >= 0) {
      const cust = nextCustomers[custIdx];
      const vehIdx = cust.veiculos.findIndex((v) => {
        const vp = normalizePlate(v.placa);
        return vp === prevPlate || vp === newPlate;
      });
      const nextVehicles =
        vehIdx >= 0
          ? cust.veiculos.map((v, idx) =>
              idx === vehIdx
                ? {
                    ...v,
                    placa: placaUpper,
                    modelo: normalizedUpdated.modelo.trim() || v.modelo,
                    ano: normalizedUpdated.ano.trim() || v.ano,
                    cor: normalizedUpdated.cor || v.cor,
                  }
                : v
            )
          : [
              ...cust.veiculos,
              {
                id: `v-${now}`,
                placa: placaUpper,
                modelo: normalizedUpdated.modelo.trim(),
                ano: normalizedUpdated.ano.trim() || '-',
                cor: normalizedUpdated.cor || '-',
              },
            ];

      nextCustomers[custIdx] = {
        ...cust,
        nome: normalizedUpdated.cliente.trim() || cust.nome,
        whatsapp: normalizedUpdated.whatsapp.trim() || cust.whatsapp,
        cpfCnpj: normalizedUpdated.cpfCnpj || (prevOrder?.cpfCnpj ? undefined : cust.cpfCnpj),
        pin: normalizedUpdated.pin || cust.pin,
        veiculos: nextVehicles,
      };
    } else if (normalizedUpdated.cliente.trim()) {
      nextCustomers = upsertCustomerVehicle(
        nextCustomers,
        {
          nome: normalizedUpdated.cliente.trim(),
          whatsapp: normalizedUpdated.whatsapp.trim(),
          cpfCnpj: normalizedUpdated.cpfCnpj,
          pin: normalizedUpdated.pin || '1234',
          placa: placaUpper,
          modelo: normalizedUpdated.modelo.trim(),
          ano: normalizedUpdated.ano.trim(),
          cor: normalizedUpdated.cor,
        },
        normalizedUpdated.dataEntrada || today,
        now
      );
    }

    // Propagar alterações de cliente e veículo da OS -> Agendamento vinculado na Agenda
    const formattedSlotModelo = normalizedUpdated.ano
      ? `${normalizedUpdated.modelo.trim()} ${normalizedUpdated.ano.trim()}`
      : normalizedUpdated.modelo.trim();
    const nextSlots = prev.slots.map((s) =>
      s.osId === normalizedUpdated.id
        ? {
            ...s,
            cliente: normalizedUpdated.cliente,
            whatsapp: normalizedUpdated.whatsapp,
            pin: normalizedUpdated.pin,
            placa: placaUpper,
            modelo: formattedSlotModelo,
            informacoesVeiculo: normalizedUpdated.informacoesVeiculo,
          }
        : s
    );

    const next: WorkshopState = {
      ...prev,
      orders: nextOrders,
      customers: nextCustomers,
      slots: nextSlots,
    };
    writeStateSync(next);
    return next;
  },

  async updateOsStage(osId: string, nextStatus: OsStage): Promise<WorkshopState> {
    const prev = readStateSync();
    const today = getTodaySP();
    const nextOrders = prev.orders.map((o) => {
      if (o.id !== osId) return o;
      return {
        ...o,
        status: nextStatus,
        dataEntrega:
          nextStatus === 'Entregue' ? o.dataEntrega || today : undefined,
      };
    });
    const next: WorkshopState = { ...prev, orders: nextOrders };
    writeStateSync(next);
    return next;
  },

  async toggleOsChecklistItem(
    osId: string,
    itemId: string,
    concluido?: boolean
  ): Promise<WorkshopState> {
    const prev = readStateSync();
    const nextOrders = prev.orders.map((o) => {
      if (o.id !== osId) return o;
      return {
        ...o,
        mao: o.mao.map((item) =>
          item.id === itemId
            ? {
                ...item,
                concluido:
                  typeof concluido === 'boolean' ? concluido : !item.concluido,
              }
            : item
        ),
      };
    });
    const next: WorkshopState = { ...prev, orders: nextOrders };
    writeStateSync(next);
    return next;
  },

  async deleteServiceOrder(osId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const next: WorkshopState = {
      ...prev,
      orders: prev.orders.filter((o) => o.id !== osId),
      slots: prev.slots.map((s) => (s.osId === osId ? { ...s, osId: undefined } : s)),
    };
    writeStateSync(next);
    return next;
  },

  async upsertBudget(
    payload: Omit<Orcamento, 'id' | 'number'> & { id?: string; number?: string }
  ): Promise<{ state: WorkshopState; saved: Orcamento }> {
    const prev = readStateSync();
    const now = Date.now();
    const today = getTodaySP();
    const list = prev.budgets || [];
    const existing = payload.id ? list.find((b) => b.id === payload.id) : undefined;
    const nextNumber = payload.number || existing?.number || computeNextBudgetNumber(list);
    const dataCriacao = payload.dataCriacao || existing?.dataCriacao || today;
    const validadeDias = Math.max(
      1,
      Math.round(Number(payload.validadeDias) || prev.settings.validadeOrcamentoDias || 7)
    );
    const dataValidade = payload.dataValidade || addDaysISO(dataCriacao, validadeDias);
    const placaUpper = payload.placa.trim().toUpperCase();
    const pinCode = (payload.pin || existing?.pin || '1234').replace(/\D/g, '').slice(0, 4) || '1234';

    const saved: Orcamento = {
      id: existing?.id || payload.id || `orc-${nextNumber}-${now}`,
      number: nextNumber,
      cliente: payload.cliente.trim(),
      whatsapp: payload.whatsapp.trim(),
      cpfCnpj: payload.cpfCnpj?.trim() || undefined,
      pin: pinCode,
      placa: placaUpper,
      modelo: payload.modelo.trim(),
      ano: payload.ano.trim() || '2022',
      cor: payload.cor?.trim() || undefined,
      km: payload.km?.trim() || undefined,
      dataCriacao,
      validadeDias,
      dataValidade,
      status: payload.status || existing?.status || 'Aberto / Enviado',
      descricao: payload.descricao.trim(),
      observacoes: payload.observacoes?.trim() || undefined,
      informacoesVeiculo: payload.informacoesVeiculo?.trim() || undefined,
      pecas: (payload.pecas || []).map((item) => ({
        ...item,
        qtd: Math.max(1, Number(item.qtd) || 1),
        unit: Math.max(0, Number(item.unit) || 0),
      })),
      mao: (payload.mao || []).map((item) => ({
        ...item,
        qtd: Math.max(1, Number(item.qtd) || 1),
        unit: Math.max(0, Number(item.unit) || 0),
      })),
      osId: payload.osId ?? existing?.osId,
      osNumero: payload.osNumero ?? existing?.osNumero,
    };

    const nextBudgets = existing
      ? list.map((b) => (b.id === saved.id ? saved : b))
      : [saved, ...list];

    const nextCustomers =
      saved.cliente && saved.placa
        ? upsertCustomerVehicle(
            prev.customers,
            {
              nome: saved.cliente,
              whatsapp: saved.whatsapp,
              cpfCnpj: saved.cpfCnpj,
              pin: pinCode,
              placa: placaUpper,
              modelo: saved.modelo,
              ano: saved.ano,
              cor: saved.cor,
            },
            dataCriacao,
            now
          )
        : prev.customers;

    const next: WorkshopState = {
      ...prev,
      budgets: nextBudgets,
      customers: nextCustomers,
    };
    writeStateSync(next);
    return { state: next, saved };
  },

  async updateBudgetStatus(budgetId: string, status: BudgetStatus): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.budgets || [];
    const next: WorkshopState = {
      ...prev,
      budgets: list.map((b) => (b.id === budgetId ? { ...b, status } : b)),
    };
    writeStateSync(next);
    return next;
  },

  async deleteBudget(budgetId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.budgets || [];
    const next: WorkshopState = {
      ...prev,
      budgets: list.filter((b) => b.id !== budgetId),
    };
    writeStateSync(next);
    return next;
  },

  async convertBudgetToOs(budgetId: string): Promise<{
    state: WorkshopState;
    order: ServiceOrder | null;
    alreadyConverted?: boolean;
  }> {
    const prev = readStateSync();
    const list = prev.budgets || [];
    const budget = list.find((b) => b.id === budgetId);
    if (!budget) return { state: prev, order: null };

    if (budget.osId) {
      const existingOrder = prev.orders.find((o) => o.id === budget.osId);
      if (existingOrder) {
        return { state: prev, order: existingOrder, alreadyConverted: true };
      }
    }

    const now = Date.now();
    const today = getTodaySP();
    const tomorrow = getOffsetDateSP(1);
    const num = computeNextOsNumber(prev.orders);
    const placaUpper = budget.placa.trim().toUpperCase();
    const pinCode =
      (budget.pin || '').replace(/\D/g, '').slice(0, 4) ||
      prev.customers.find((c) => normalizeDigits(c.whatsapp) === normalizeDigits(budget.whatsapp))?.pin ||
      '1234';

    const created: ServiceOrder = {
      id: `os-${num}-${now}`,
      number: num,
      placa: placaUpper,
      modelo: budget.modelo,
      ano: budget.ano || '2022',
      cor: budget.cor,
      km: budget.km || 'A conferir',
      cliente: budget.cliente,
      whatsapp: budget.whatsapp,
      cpfCnpj: budget.cpfCnpj,
      pin: pinCode,
      dataEntrada: today,
      previsaoEntrega: tomorrow,
      previsaoTexto: 'Previsão a confirmar',
      status: 'Aprovado',
      descricao: budget.descricao || budget.mao[0]?.desc || budget.pecas[0]?.desc || 'Serviço aprovado',
      notaProgresso: budget.observacoes
        ? `${budget.observacoes} (Convertido do Orçamento #${budget.number})`
        : `Orçamento #${budget.number} aprovado pelo cliente.`,
      informacoesVeiculo: budget.informacoesVeiculo,
      pecas: budget.pecas.map((p, idx) => ({
        ...p,
        id: `op-${now}-${idx}`,
      })),
      mao: budget.mao.map((m, idx) => ({
        ...m,
        id: `om-${now}-${idx}`,
        concluido: false,
      })),
      lancadoNoCaixa: false,
    };

    const nextBudgets = list.map((b) =>
      b.id === budget.id
        ? {
            ...b,
            status: 'Convertido em OS' as const,
            osId: created.id,
            osNumero: created.number,
          }
        : b
    );

    const nextCustomers = upsertCustomerVehicle(
      prev.customers,
      {
        nome: budget.cliente,
        whatsapp: budget.whatsapp,
        cpfCnpj: budget.cpfCnpj,
        pin: pinCode,
        placa: placaUpper,
        modelo: budget.modelo,
        ano: budget.ano || '2022',
        cor: budget.cor,
      },
      today,
      now
    );

    const next: WorkshopState = {
      ...prev,
      orders: [created, ...prev.orders],
      budgets: nextBudgets,
      customers: nextCustomers,
    };
    writeStateSync(next);
    return { state: next, order: created };
  },

  async launchOrderToCashier(
    os: ServiceOrder,
    formaPagamento = 'Pix',
    statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar' = 'Pago / Efetivado',
    options?: Omit<CashierSettlementOptions, 'formaPagamento' | 'statusPagamento'>
  ): Promise<{ state: WorkshopState; action: 'created' | 'updated' }> {
    const prev = readStateSync();
    const today = getTodaySP();
    const { totalGeral } = getOsTotals(os.pecas, os.mao);
    const paymentMethods = prev.paymentMethods || DEFAULT_PAYMENT_METHODS;
    const resolvedTaxa =
      typeof options?.taxaPercentual === 'number'
        ? options.taxaPercentual
        : getPaymentMethodFeePercent(paymentMethods, formaPagamento);
    const calc = calculateSettlementAmounts({
      valorBruto: totalGeral,
      descontoTipo: options?.descontoTipo,
      descontoValor: options?.descontoValor,
      taxaPercentual: resolvedTaxa,
    });

    const existingIdx = prev.transactions.findIndex(
      (t) => !t.estornado && t.osNumero === os.number && t.tipo === 'Receita'
    );

    const nextOrders = prev.orders.map((o) =>
      o.id === os.id ? { ...o, lancadoNoCaixa: true } : o
    );

    if (existingIdx >= 0) {
      const nextTransactions = prev.transactions.map((t, idx) =>
        idx === existingIdx
          ? {
              ...t,
              descricao: `OS #${os.number} — ${os.modelo} (${os.descricao})`,
              formaPagamento,
              statusPagamento,
              valor: calc.valorLiquido,
              valorBruto: calc.valorBruto,
              descontoTipo: calc.valorDesconto > 0 ? calc.descontoTipo : undefined,
              descontoValor: calc.valorDesconto > 0 ? calc.descontoValor : undefined,
              valorDesconto: calc.valorDesconto,
              taxaPercentual: calc.taxaPercentual,
              valorTaxa: calc.valorTaxa,
              valorLiquido: calc.valorLiquido,
              clienteNome: os.cliente,
              placa: os.placa,
              dataVencimento: t.dataVencimento || t.data,
            }
          : t
      );
      const next: WorkshopState = {
        ...prev,
        orders: nextOrders,
        transactions: nextTransactions,
      };
      writeStateSync(next);
      return { state: next, action: 'updated' };
    }

    const newTx: FinancialTransaction = {
      id: `tx-os-${os.number}-${Date.now()}`,
      data: today,
      dataVencimento: today,
      descricao: `OS #${os.number} — ${os.modelo} (${os.descricao})`,
      categoria: 'Serviço & Peças',
      formaPagamento,
      statusPagamento,
      valor: calc.valorLiquido,
      valorBruto: calc.valorBruto,
      descontoTipo: calc.valorDesconto > 0 ? calc.descontoTipo : undefined,
      descontoValor: calc.valorDesconto > 0 ? calc.descontoValor : undefined,
      valorDesconto: calc.valorDesconto,
      taxaPercentual: calc.taxaPercentual,
      valorTaxa: calc.valorTaxa,
      valorLiquido: calc.valorLiquido,
      tipo: 'Receita',
      osNumero: os.number,
      clienteNome: os.cliente,
      placa: os.placa,
    };

    const next: WorkshopState = {
      ...prev,
      orders: nextOrders,
      transactions: [newTx, ...prev.transactions],
    };
    writeStateSync(next);
    return { state: next, action: 'created' };
  },

  async bookFromPortal(payload: {
    nome: string;
    whatsapp: string;
    placa: string;
    modelo: string;
    servico: string;
    dataISO: string;
    horario: string;
    pin: string;
    informacoesVeiculo?: string;
  }): Promise<{ state: WorkshopState; order: ServiceOrder; slot: AgendaSlot }> {
    const prev = readStateSync();
    const hours = normalizeOperatingHours(
      prev.settings.horarioAbertura,
      prev.settings.horarioFechamento
    );
    if (!isTimeWithinOperatingHours(payload.horario, hours.abertura, hours.fechamento)) {
      throw new Error(
        `Horário indisponível. Os atendimentos funcionam exclusivamente das ${hours.abertura} às ${hours.fechamento}.`
      );
    }
    const now = Date.now();
    const today = getTodaySP();
    const yesterday = getOffsetDateSP(-1);
    const tomorrow = getOffsetDateSP(1);
    const dayKey =
      payload.dataISO === yesterday
        ? 'ontem'
        : payload.dataISO === today
          ? 'hoje'
          : payload.dataISO === tomorrow
            ? 'amanha'
            : undefined;

    const num = computeNextOsNumber(prev.orders);
    const placaUpper = payload.placa.toUpperCase();
    const bookDigits = normalizeDigits(payload.whatsapp);
    const bookNormPlate = normalizePlate(placaUpper);
    const matchedCustomer = prev.customers.find(
      (c) =>
        (bookDigits && normalizeDigits(c.whatsapp) === bookDigits) ||
        c.veiculos.some((v) => normalizePlate(v.placa) === bookNormPlate)
    );
    const matchedVehicle = matchedCustomer?.veiculos.find(
      (v) => normalizePlate(v.placa) === bookNormPlate
    );

    const catalogMatch = prev.services.find((s) => s.nome === payload.servico);
    const initialPrice = catalogMatch ? catalogMatch.precoSugerido : 180;
    const cleanInfo = payload.informacoesVeiculo?.trim() || undefined;

    const newOrder: ServiceOrder = {
      id: `os-${num}-${now}`,
      number: num,
      placa: placaUpper,
      modelo: payload.modelo,
      ano: matchedVehicle?.ano && matchedVehicle.ano !== '-' ? matchedVehicle.ano : '',
      cor: matchedVehicle?.cor && matchedVehicle.cor !== '-' ? matchedVehicle.cor : undefined,
      km: 'A conferir',
      cliente: payload.nome,
      whatsapp: payload.whatsapp,
      cpfCnpj: matchedCustomer?.cpfCnpj,
      pin: payload.pin,
      dataEntrada: payload.dataISO,
      previsaoEntrega: payload.dataISO,
      previsaoTexto: `${formatDateBR(payload.dataISO)} às ${payload.horario}`,
      status: 'Aguardando Avaliação',
      descricao: payload.servico,
      notaProgresso: `Agendamento online confirmado para ${formatDateBR(payload.dataISO)} às ${payload.horario}.`,
      informacoesVeiculo: cleanInfo,
      pecas: [],
      mao: [{ id: `m-${now}`, desc: payload.servico, qtd: 1, unit: initialPrice }],
      lancadoNoCaixa: false,
    };

    const existingSlotIdx = prev.slots.findIndex(
      (s) =>
        s.dateISO === payload.dataISO &&
        s.time === payload.horario &&
        s.agendaStatus !== 'Cancelado'
    );
    const nextSlots = [...prev.slots];
    const newSlotData: AgendaSlot = {
      id:
        existingSlotIdx >= 0
          ? nextSlots[existingSlotIdx].id
          : `slot-${payload.dataISO}-${payload.horario.replace(':', '')}-${now}`,
      dayKey,
      dateISO: payload.dataISO,
      time: payload.horario,
      status: 'ocupado',
      agendaStatus: 'Convertido em OS',
      origin: 'online',
      placa: placaUpper,
      modelo: payload.modelo,
      cliente: payload.nome,
      whatsapp: payload.whatsapp,
      servico: payload.servico,
      informacoesVeiculo: cleanInfo,
      pin: payload.pin,
      osId: newOrder.id,
    };

    if (existingSlotIdx >= 0) {
      nextSlots[existingSlotIdx] = newSlotData;
    } else {
      nextSlots.push(newSlotData);
    }

    const nextCustomers = upsertCustomerVehicle(
      prev.customers,
      {
        nome: payload.nome,
        whatsapp: payload.whatsapp,
        cpfCnpj: matchedCustomer?.cpfCnpj,
        pin: payload.pin,
        placa: placaUpper,
        modelo: payload.modelo,
      },
      payload.dataISO,
      now
    );

    const next: WorkshopState = {
      ...prev,
      orders: [newOrder, ...prev.orders],
      slots: nextSlots,
      customers: nextCustomers,
    };
    writeStateSync(next);
    return { state: next, order: newOrder, slot: newSlotData };
  },

  async findCustomerTracking(
    whatsapp: string,
    pin: string
  ): Promise<{
    valid: boolean;
    customerName?: string;
    orders: ServiceOrder[];
    upcomingSlots: AgendaSlot[];
  }> {
    const current = readStateSync();
    const digits = normalizeDigits(whatsapp);
    const cleanPin = pin.replace(/\D/g, '');
    if (!digits || cleanPin.length !== 4) {
      return { valid: false, orders: [], upcomingSlots: [] };
    }

    const matchedCustomer = current.customers.find(
      (c) => normalizeDigits(c.whatsapp) === digits && c.pin === cleanPin
    );

    const matchedOrders = current.orders.filter(
      (o) =>
        normalizeDigits(o.whatsapp) === digits &&
        (o.pin === cleanPin || (matchedCustomer && matchedCustomer.pin === cleanPin))
    );

    const orderIds = new Set(matchedOrders.map((o) => o.id));
    const upcomingSlots = current.slots.filter(
      (s) =>
        s.status === 'ocupado' &&
        s.agendaStatus !== 'Cancelado' &&
        s.agendaStatus !== 'Falta' &&
        normalizeDigits(s.whatsapp || '') === digits &&
        (!s.osId || !orderIds.has(s.osId)) &&
        (s.pin === cleanPin || (matchedCustomer && matchedCustomer.pin === cleanPin))
    );

    if (!matchedCustomer && matchedOrders.length === 0 && upcomingSlots.length === 0) {
      return { valid: false, orders: [], upcomingSlots: [] };
    }

    return {
      valid: true,
      customerName: matchedCustomer?.nome || matchedOrders[0]?.cliente || upcomingSlots[0]?.cliente,
      orders: matchedOrders,
      upcomingSlots,
    };
  },

  async upsertAgendaSlot(slot: AgendaSlot): Promise<WorkshopState> {
    const prev = readStateSync();
    const hours = normalizeOperatingHours(
      prev.settings.horarioAbertura,
      prev.settings.horarioFechamento
    );
    if (
      slot.status !== 'livre' &&
      !isTimeWithinOperatingHours(slot.time, hours.abertura, hours.fechamento)
    ) {
      throw new Error(
        `Horário inválido (${slot.time}). O expediente é restrito das ${hours.abertura} às ${hours.fechamento}.`
      );
    }
    const now = Date.now();
    const digits = normalizeDigits(slot.whatsapp || '');
    const normPlate = normalizePlate(slot.placa || '');

    let resolvedSlot: AgendaSlot =
      slot.status === 'ocupado'
        ? {
            ...slot,
            agendaStatus: resolveAgendaStatus(slot),
          }
        : slot;
    let nextCustomers = prev.customers;
    let nextOrders = prev.orders;

    if (resolvedSlot.status === 'ocupado' && resolvedSlot.cliente && resolvedSlot.placa) {
      const slotCliente = resolvedSlot.cliente;
      const slotPlaca = resolvedSlot.placa;
      const existingCustomer = prev.customers.find((c) =>
        digits
          ? normalizeDigits(c.whatsapp) === digits
          : c.veiculos.some((v) => normalizePlate(v.placa) === normPlate)
      );
      const resolvedPin =
        resolvedSlot.pin ||
        existingCustomer?.pin ||
        String(Math.floor(1000 + Math.random() * 9000));
      resolvedSlot = { ...resolvedSlot, pin: resolvedPin };
      nextCustomers = upsertCustomerVehicle(
        prev.customers,
        {
          nome: slotCliente,
          whatsapp: resolvedSlot.whatsapp || '',
          pin: resolvedPin,
          placa: slotPlaca,
          modelo: resolvedSlot.modelo || 'Veículo',
        },
        resolvedSlot.dateISO || getTodaySP(),
        now
      );

      if (resolvedSlot.osId) {
        nextOrders = prev.orders.map((o) =>
          o.id === resolvedSlot.osId
            ? {
                ...o,
                cliente: slotCliente || o.cliente,
                whatsapp: resolvedSlot.whatsapp ?? o.whatsapp,
                placa: slotPlaca.toUpperCase(),
                informacoesVeiculo: resolvedSlot.informacoesVeiculo ?? o.informacoesVeiculo,
              }
            : o
        );
      }
    }

    let idx = prev.slots.findIndex((s) => s.id === resolvedSlot.id);
    if (idx < 0) {
      idx = prev.slots.findIndex(
        (s) =>
          s.dateISO === resolvedSlot.dateISO &&
          s.time === resolvedSlot.time &&
          s.agendaStatus !== 'Cancelado'
      );
    }

    let nextSlots = [...prev.slots];
    if (idx >= 0) {
      nextSlots[idx] = resolvedSlot;
    } else {
      nextSlots.push(resolvedSlot);
    }

    if (resolvedSlot.status !== 'livre') {
      nextSlots = nextSlots.filter(
        (s) =>
          s.id === resolvedSlot.id ||
          !(
            s.dateISO === resolvedSlot.dateISO &&
            s.time === resolvedSlot.time &&
            s.status === 'livre' &&
            s.agendaStatus !== 'Cancelado'
          )
      );
    }

    const next: WorkshopState = {
      ...prev,
      slots: nextSlots,
      customers: nextCustomers,
      orders: nextOrders,
    };
    writeStateSync(next);
    return next;
  },

  async cancelAgendaSlot(slotId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const target = prev.slots.find((s) => s.id === slotId);
    if (!target) return prev;

    const now = Date.now();
    const archivedSlot: AgendaSlot = {
      ...target,
      id: target.id.startsWith('slot-cancel-')
        ? target.id
        : `slot-cancel-${target.dateISO}-${target.time.replace(':', '')}-${now}`,
      status: 'livre',
      agendaStatus: 'Cancelado',
    };

    const nextSlots = prev.slots.map((s) => (s.id === slotId ? archivedSlot : s));
    const next: WorkshopState = { ...prev, slots: nextSlots };
    writeStateSync(next);
    return next;
  },

  async upsertAgendaSlotsBatch(slotsToUpsert: AgendaSlot[]): Promise<WorkshopState> {
    const prev = readStateSync();
    const hours = normalizeOperatingHours(
      prev.settings.horarioAbertura,
      prev.settings.horarioFechamento
    );
    const nextSlots = [...prev.slots];
    for (const slot of slotsToUpsert) {
      if (
        slot.status !== 'livre' &&
        !isTimeWithinOperatingHours(slot.time, hours.abertura, hours.fechamento)
      ) {
        continue;
      }
      const idx = nextSlots.findIndex(
        (s) =>
          s.id === slot.id ||
          (s.dateISO === slot.dateISO &&
            s.time === slot.time &&
            s.agendaStatus !== 'Cancelado')
      );
      if (idx >= 0) {
        nextSlots[idx] = slot;
      } else {
        nextSlots.push(slot);
      }
    }
    const next: WorkshopState = { ...prev, slots: nextSlots };
    writeStateSync(next);
    return next;
  },

  async confirmSlotToOs(slotId: string): Promise<{ state: WorkshopState; order: ServiceOrder | null }> {
    const prev = readStateSync();
    const slot = prev.slots.find((s) => s.id === slotId);
    if (!slot) return { state: prev, order: null };
    if (slot.osId) {
      const existing = prev.orders.find((o) => o.id === slot.osId) || null;
      if (slot.agendaStatus !== 'Convertido em OS') {
        const syncedState: WorkshopState = {
          ...prev,
          slots: prev.slots.map((s) =>
            s.id === slotId ? { ...s, agendaStatus: 'Convertido em OS' } : s
          ),
        };
        writeStateSync(syncedState);
        return { state: syncedState, order: existing };
      }
      return { state: prev, order: existing };
    }

    const now = Date.now();
    const num = computeNextOsNumber(prev.orders);
    const placaUpper = (slot.placa || 'SEM-PLACA').toUpperCase();
    const slotDigits = normalizeDigits(slot.whatsapp || '');
    const slotNormPlate = normalizePlate(placaUpper);

    const matchedCustomer = prev.customers.find(
      (c) =>
        (slotDigits && normalizeDigits(c.whatsapp) === slotDigits) ||
        c.veiculos.some((v) => normalizePlate(v.placa) === slotNormPlate)
    );
    const matchedVehicle = matchedCustomer?.veiculos.find(
      (v) => normalizePlate(v.placa) === slotNormPlate
    );

    const pinCode = slot.pin || matchedCustomer?.pin || '1234';

    const catalogMatch = prev.services.find(
      (s) => s.nome.trim().toLowerCase() === (slot.servico || '').trim().toLowerCase()
    );
    const catalogPrice = catalogMatch ? catalogMatch.precoSugerido : 0;

    const newOrder: ServiceOrder = {
      id: `os-${num}-${now}`,
      number: num,
      placa: placaUpper,
      modelo: matchedVehicle?.modelo || slot.modelo || 'Veículo',
      ano: matchedVehicle?.ano && matchedVehicle.ano !== '-' ? matchedVehicle.ano : '',
      cor: matchedVehicle?.cor && matchedVehicle.cor !== '-' ? matchedVehicle.cor : undefined,
      km: 'A conferir',
      cliente: slot.cliente || matchedCustomer?.nome || 'Cliente Balcão',
      whatsapp: slot.whatsapp || matchedCustomer?.whatsapp || '',
      cpfCnpj: matchedCustomer?.cpfCnpj,
      pin: pinCode,
      dataEntrada: slot.dateISO,
      previsaoEntrega: slot.dateISO,
      previsaoTexto: `${formatDateBR(slot.dateISO)} às ${slot.time}`,
      status: 'Aguardando Avaliação',
      descricao: slot.servico || 'Avaliação técnica',
      notaProgresso: `Check-in realizado na recepção às ${slot.time}.`,
      informacoesVeiculo: slot.informacoesVeiculo?.trim() || undefined,
      pecas: [],
      mao: [{ id: `m-${now}`, desc: slot.servico || 'Avaliação técnica', qtd: 1, unit: catalogPrice }],
      lancadoNoCaixa: false,
    };

    const nextCustomers =
      newOrder.whatsapp || newOrder.cliente
        ? upsertCustomerVehicle(
            prev.customers,
            {
              nome: newOrder.cliente,
              whatsapp: newOrder.whatsapp,
              cpfCnpj: newOrder.cpfCnpj,
              pin: pinCode,
              placa: placaUpper,
              modelo: newOrder.modelo,
              ano: newOrder.ano,
              cor: newOrder.cor,
            },
            slot.dateISO,
            now
          )
        : prev.customers;

    const next: WorkshopState = {
      ...prev,
      orders: [newOrder, ...prev.orders],
      customers: nextCustomers,
      slots: prev.slots.map((s) =>
        s.id === slotId
          ? { ...s, osId: newOrder.id, pin: pinCode, agendaStatus: 'Convertido em OS' }
          : s
      ),
    };
    writeStateSync(next);
    return { state: next, order: newOrder };
  },

  async quickCreateCustomer(payload: {
    nome: string;
    whatsapp: string;
    cpfCnpj?: string;
    pin: string;
    placa: string;
    modelo: string;
    ano?: string;
    cor?: string;
  }): Promise<{ state: WorkshopState; customer: Customer }> {
    const prev = readStateSync();
    const now = Date.now();
    const today = getTodaySP();
    const cleanPin = payload.pin.replace(/\D/g, '').slice(0, 4).padEnd(4, '0');

    const nextCustomers = upsertCustomerVehicle(
      prev.customers,
      {
        nome: payload.nome,
        whatsapp: payload.whatsapp,
        cpfCnpj: payload.cpfCnpj,
        pin: cleanPin,
        placa: payload.placa,
        modelo: payload.modelo,
        ano: payload.ano,
        cor: payload.cor,
      },
      today,
      now
    );

    const digits = normalizeDigits(payload.whatsapp);
    const normPlate = normalizePlate(payload.placa);
    const savedCustomer =
      nextCustomers.find((c) =>
        digits
          ? normalizeDigits(c.whatsapp) === digits
          : c.veiculos.some((v) => normalizePlate(v.placa) === normPlate)
      ) || nextCustomers[0];

    const next: WorkshopState = {
      ...prev,
      customers: nextCustomers,
    };
    writeStateSync(next);
    return { state: next, customer: savedCustomer };
  },

  async upsertCustomer(customer: Customer): Promise<WorkshopState> {
    const prev = readStateSync();
    const idx = prev.customers.findIndex((c) => c.id === customer.id);
    const prevCustomer = idx >= 0 ? prev.customers[idx] : null;
    const normalizedCustomer: Customer = {
      ...customer,
      cpfCnpj: customer.cpfCnpj?.trim() || undefined,
    };
    const nextCustomers = [...prev.customers];
    if (idx >= 0) {
      nextCustomers[idx] = normalizedCustomer;
    } else {
      nextCustomers.unshift(normalizedCustomer);
    }

    let nextOrders = prev.orders;
    let nextSlots = prev.slots;

    if (prevCustomer) {
      const prevDigits = normalizeDigits(prevCustomer.whatsapp);
      const prevNameLower = prevCustomer.nome.trim().toLowerCase();
      const prevVehiclePlates = new Set(
        prevCustomer.veiculos.map((v) => normalizePlate(v.placa)).filter(Boolean)
      );

      const resolveUpdatedVehicle = (plateStr: string) => {
        const normP = normalizePlate(plateStr);
        const byNew = normalizedCustomer.veiculos.find((v) => normalizePlate(v.placa) === normP);
        if (byNew) return byNew;
        const oldVehicle = prevCustomer.veiculos.find((v) => normalizePlate(v.placa) === normP);
        if (oldVehicle) {
          return normalizedCustomer.veiculos.find((v) => v.id === oldVehicle.id) || null;
        }
        return null;
      };

      const updatedOrderIds = new Set<string>();

      nextOrders = prev.orders.map((o) => {
        const orderDigits = normalizeDigits(o.whatsapp);
        const orderPlate = normalizePlate(o.placa);
        const matchesCustomer =
          (prevDigits && orderDigits === prevDigits) ||
          (prevVehiclePlates.has(orderPlate) &&
            o.cliente.trim().toLowerCase() === prevNameLower);

        if (!matchesCustomer) return o;
        updatedOrderIds.add(o.id);

        const matchedVehicle = resolveUpdatedVehicle(o.placa);
        if (!matchedVehicle) {
          return {
            ...o,
            cliente: normalizedCustomer.nome,
            whatsapp: normalizedCustomer.whatsapp,
            cpfCnpj: normalizedCustomer.cpfCnpj,
            pin: normalizedCustomer.pin,
          };
        }

        return {
          ...o,
          cliente: normalizedCustomer.nome,
          whatsapp: normalizedCustomer.whatsapp,
          cpfCnpj: normalizedCustomer.cpfCnpj,
          pin: normalizedCustomer.pin,
          placa: matchedVehicle.placa.toUpperCase(),
          modelo: matchedVehicle.modelo || o.modelo,
          ano: matchedVehicle.ano && matchedVehicle.ano !== '-' ? matchedVehicle.ano : o.ano,
          cor: matchedVehicle.cor && matchedVehicle.cor !== '-' ? matchedVehicle.cor : o.cor,
        };
      });

      nextSlots = prev.slots.map((s) => {
        if (s.status !== 'ocupado') return s;
        const slotDigits = normalizeDigits(s.whatsapp || '');
        const slotPlate = normalizePlate(s.placa || '');
        const matchesSlot =
          (s.osId && updatedOrderIds.has(s.osId)) ||
          (prevDigits && slotDigits === prevDigits) ||
          (prevVehiclePlates.has(slotPlate) &&
            (s.cliente || '').trim().toLowerCase() === prevNameLower);

        if (!matchesSlot) return s;

        const matchedVehicle = resolveUpdatedVehicle(s.placa || '');
        if (!matchedVehicle) {
          return {
            ...s,
            cliente: normalizedCustomer.nome,
            whatsapp: normalizedCustomer.whatsapp,
            pin: normalizedCustomer.pin,
          };
        }

        const formattedModelo =
          matchedVehicle.ano && matchedVehicle.ano !== '-'
            ? `${matchedVehicle.modelo} ${matchedVehicle.ano}`
            : matchedVehicle.modelo;

        return {
          ...s,
          cliente: normalizedCustomer.nome,
          whatsapp: normalizedCustomer.whatsapp,
          pin: normalizedCustomer.pin,
          placa: matchedVehicle.placa.toUpperCase(),
          modelo: formattedModelo || s.modelo,
        };
      });
    }

    const next: WorkshopState = {
      ...prev,
      customers: nextCustomers,
      orders: nextOrders,
      slots: nextSlots,
    };
    writeStateSync(next);
    return next;
  },

  async deleteCustomer(customerId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const next: WorkshopState = {
      ...prev,
      customers: prev.customers.filter((c) => c.id !== customerId),
    };
    writeStateSync(next);
    return next;
  },

  async upsertService(service: CatalogService): Promise<WorkshopState> {
    const prev = readStateSync();
    const idx = prev.services.findIndex((s) => s.id === service.id);
    const nextServices = [...prev.services];
    if (idx >= 0) {
      nextServices[idx] = service;
    } else {
      nextServices.push(service);
    }
    const existingCats = prev.serviceCategories || DEFAULT_SERVICE_CATEGORIES;
    const nextCategories =
      service.categoria && !existingCats.includes(service.categoria)
        ? [...existingCats, service.categoria]
        : existingCats;
    const next: WorkshopState = {
      ...prev,
      services: nextServices,
      serviceCategories: nextCategories,
    };
    writeStateSync(next);
    return next;
  },

  async deleteService(serviceId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const next: WorkshopState = {
      ...prev,
      services: prev.services.filter((s) => s.id !== serviceId),
    };
    writeStateSync(next);
    return next;
  },

  async addServiceCategory(category: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const trimmed = category.trim();
    const current = prev.serviceCategories || [...DEFAULT_SERVICE_CATEGORIES];
    if (!trimmed) return prev;
    const alreadyExists = current.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    const nextCategories = alreadyExists ? current : [...current, trimmed];
    const next: WorkshopState = { ...prev, serviceCategories: nextCategories };
    writeStateSync(next);
    return next;
  },

  async toggleServiceOnline(serviceId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const next: WorkshopState = {
      ...prev,
      services: prev.services.map((s) =>
        s.id === serviceId ? { ...s, ativoOnline: !s.ativoOnline } : s
      ),
    };
    writeStateSync(next);
    return next;
  },

  async addTransaction(
    tx: Omit<FinancialTransaction, 'id'>,
    recurrence?: { frequencia: RecurrenceFrequency; diaVencimento: number }
  ): Promise<WorkshopState> {
    const prev = readStateSync();
    const now = Date.now();
    const linkedOrder = tx.osNumero
      ? prev.orders.find((o) => o.number === tx.osNumero)
      : undefined;

    let nextRecurring = prev.recurringExpenses || [];
    let recorrenciaId = tx.recorrenciaId;
    let competenciaMes = tx.competenciaMes;

    if (recurrence && tx.tipo === 'Despesa') {
      const ym = (tx.dataVencimento || tx.data).slice(0, 7);
      const newRule: RecurringExpenseRule = {
        id: `rec-${now}`,
        descricao: tx.descricao,
        categoria: tx.categoria,
        valorPadrao: tx.valor,
        frequencia: recurrence.frequencia,
        diaVencimento: Math.min(31, Math.max(1, Math.round(recurrence.diaVencimento || 1))),
        formaPagamento: tx.formaPagamento,
        status: 'Ativa',
        ultimoMesGerado: ym,
      };
      nextRecurring = [newRule, ...nextRecurring];
      recorrenciaId = newRule.id;
      competenciaMes = ym;
    }

    const newTx: FinancialTransaction = {
      ...tx,
      id: `tx-${now}`,
      dataVencimento: tx.dataVencimento || tx.data,
      clienteNome: tx.clienteNome || linkedOrder?.cliente,
      placa: tx.placa || linkedOrder?.placa,
      recorrenciaId,
      competenciaMes,
    };

    const next: WorkshopState = {
      ...prev,
      transactions: [newTx, ...prev.transactions],
      recurringExpenses: nextRecurring,
    };
    writeStateSync(next);
    return next;
  },

  async updateTransaction(tx: FinancialTransaction): Promise<WorkshopState> {
    const prev = readStateSync();
    const linkedOrder = tx.osNumero
      ? prev.orders.find((o) => o.number === tx.osNumero)
      : undefined;
    const normalizedTx: FinancialTransaction = {
      ...tx,
      dataVencimento: tx.dataVencimento || tx.data,
      clienteNome: tx.clienteNome ?? linkedOrder?.cliente,
      placa: tx.placa ?? linkedOrder?.placa,
    };
    const nextTransactions = prev.transactions.map((t) =>
      t.id === normalizedTx.id ? normalizedTx : t
    );

    const nextPurchases = (prev.purchases || []).map((p) => {
      if (normalizedTx.compraId && p.id === normalizedTx.compraId) {
        return {
          ...p,
          descricao: normalizedTx.descricao,
          fornecedor: normalizedTx.fornecedor || p.fornecedor,
          notaRecibo: normalizedTx.notaRecibo ?? p.notaRecibo,
          data: normalizedTx.data,
          valorTotal: normalizedTx.valor,
          osNumero: normalizedTx.osNumero,
          formaPagamento: normalizedTx.formaPagamento,
          statusPagamento: normalizedTx.statusPagamento,
        };
      }
      return p;
    });

    const next: WorkshopState = {
      ...prev,
      transactions: nextTransactions,
      purchases: nextPurchases,
    };
    writeStateSync(next);
    return next;
  },

  async settleTransaction(
    txId: string,
    options?: CashierSettlementOptions
  ): Promise<WorkshopState> {
    const prev = readStateSync();
    const targetTx = prev.transactions.find((t) => t.id === txId);
    const paymentMethods = prev.paymentMethods || DEFAULT_PAYMENT_METHODS;

    const nextTransactions = prev.transactions.map((t) => {
      if (t.id !== txId) return t;
      const formaPagamento = options?.formaPagamento || t.formaPagamento;
      const baseBruto = t.valorBruto ?? t.valor;
      const resolvedTaxa =
        typeof options?.taxaPercentual === 'number'
          ? options.taxaPercentual
          : t.tipo === 'Receita'
            ? typeof t.taxaPercentual === 'number' && !options?.formaPagamento
              ? t.taxaPercentual
              : getPaymentMethodFeePercent(paymentMethods, formaPagamento)
            : 0;
      const calc = calculateSettlementAmounts({
        valorBruto: baseBruto,
        descontoTipo: options?.descontoTipo ?? t.descontoTipo,
        descontoValor: options?.descontoValor ?? t.descontoValor,
        taxaPercentual: resolvedTaxa,
      });

      return {
        ...t,
        formaPagamento,
        statusPagamento: 'Pago / Efetivado' as const,
        valor: calc.valorLiquido,
        valorBruto: calc.valorBruto,
        descontoTipo: calc.valorDesconto > 0 ? calc.descontoTipo : undefined,
        descontoValor: calc.valorDesconto > 0 ? calc.descontoValor : undefined,
        valorDesconto: calc.valorDesconto,
        taxaPercentual: calc.taxaPercentual,
        valorTaxa: calc.valorTaxa,
        valorLiquido: calc.valorLiquido,
      };
    });

    const settledTx = nextTransactions.find((t) => t.id === txId);
    const nextPurchases = targetTx?.compraId
      ? (prev.purchases || []).map((p) =>
          p.id === targetTx.compraId
            ? {
                ...p,
                formaPagamento: settledTx?.formaPagamento || p.formaPagamento,
                statusPagamento: 'Pago / Efetivado' as const,
              }
            : p
        )
      : prev.purchases;

    const next: WorkshopState = {
      ...prev,
      transactions: nextTransactions,
      purchases: nextPurchases,
    };
    writeStateSync(next);
    return next;
  },

  async reverseTransaction(txId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const stamp = `${formatDateBR(getTodaySP())} ${getNowTimeSP()}`;
    const targetTx = prev.transactions.find((t) => t.id === txId);
    const nextTransactions = prev.transactions.map((t) =>
      t.id === txId ? { ...t, estornado: true, estornadoEm: stamp } : t
    );

    let nextOrders = prev.orders;
    if (targetTx?.osNumero && targetTx.tipo === 'Receita') {
      const stillHasActiveTx = nextTransactions.some(
        (t) => !t.estornado && t.osNumero === targetTx.osNumero && t.tipo === 'Receita'
      );
      if (!stillHasActiveTx) {
        nextOrders = prev.orders.map((o) =>
          o.number === targetTx.osNumero ? { ...o, lancadoNoCaixa: false } : o
        );
      }
    }

    const nextPurchases = targetTx?.compraId
      ? (prev.purchases || []).map((p) =>
          p.id === targetTx.compraId ? { ...p, estornado: true } : p
        )
      : prev.purchases;

    const next: WorkshopState = {
      ...prev,
      orders: nextOrders,
      transactions: nextTransactions,
      purchases: nextPurchases,
    };
    writeStateSync(next);
    return next;
  },

  async deleteTransaction(txId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const targetTx = prev.transactions.find((t) => t.id === txId);
    const nextTransactions = prev.transactions.filter((t) => t.id !== txId);

    let nextOrders = prev.orders;
    if (targetTx?.osNumero && targetTx.tipo === 'Receita') {
      const stillHasActiveTx = nextTransactions.some(
        (t) => !t.estornado && t.osNumero === targetTx.osNumero && t.tipo === 'Receita'
      );
      if (!stillHasActiveTx) {
        nextOrders = prev.orders.map((o) =>
          o.number === targetTx.osNumero ? { ...o, lancadoNoCaixa: false } : o
        );
      }
    }

    const nextPurchases = targetTx?.compraId
      ? (prev.purchases || []).filter((p) => p.id !== targetTx.compraId)
      : prev.purchases;

    const next: WorkshopState = {
      ...prev,
      orders: nextOrders,
      transactions: nextTransactions,
      purchases: nextPurchases,
    };
    writeStateSync(next);
    return next;
  },

  async upsertPurchase(
    payload: Omit<PurchaseRecord, 'id' | 'transactionId'> & { id?: string }
  ): Promise<WorkshopState> {
    const prev = readStateSync();
    const now = Date.now();
    const existingList = prev.purchases || [];
    const existingPurchase = payload.id
      ? existingList.find((p) => p.id === payload.id)
      : undefined;

    const purchaseId = existingPurchase?.id || `comp-${now}`;
    const existingTx = existingPurchase
      ? prev.transactions.find(
          (t) => t.id === existingPurchase.transactionId || t.compraId === purchaseId
        )
      : undefined;
    const txId = existingTx?.id || `tx-comp-${now}`;

    const cleanOs = payload.osNumero?.replace(/\D/g, '').trim() || undefined;
    const linkedOrder = cleanOs
      ? prev.orders.find((o) => o.number === cleanOs)
      : undefined;

    const cleanFornecedor = payload.fornecedor.trim();
    const cleanNf = payload.notaRecibo?.trim() || undefined;
    const cleanObs = payload.observacoes?.trim() || undefined;
    const obsParts = [
      cleanFornecedor ? `Fornecedor: ${cleanFornecedor}` : '',
      cleanNf ? `NF/Recibo: ${cleanNf}` : '',
      cleanObs || '',
    ].filter(Boolean);

    const syncedPurchase: PurchaseRecord = {
      id: purchaseId,
      descricao: payload.descricao.trim(),
      fornecedor: cleanFornecedor,
      notaRecibo: cleanNf,
      data: payload.data,
      valorTotal: Math.max(0, Number(payload.valorTotal) || 0),
      osNumero: cleanOs,
      formaPagamento: payload.formaPagamento,
      statusPagamento: payload.statusPagamento,
      observacoes: cleanObs,
      transactionId: txId,
      estornado: existingPurchase?.estornado,
    };

    const syncedTx: FinancialTransaction = {
      id: txId,
      data: syncedPurchase.data,
      dataVencimento: syncedPurchase.data,
      descricao: cleanOs
        ? `${syncedPurchase.descricao} (OS #${cleanOs})`
        : syncedPurchase.descricao,
      categoria: 'Compra de Peças / Fornecedor',
      formaPagamento: syncedPurchase.formaPagamento,
      statusPagamento: syncedPurchase.statusPagamento,
      valor: syncedPurchase.valorTotal,
      tipo: 'Despesa',
      osNumero: cleanOs,
      clienteNome: linkedOrder?.cliente,
      placa: linkedOrder?.placa,
      fornecedor: cleanFornecedor,
      notaRecibo: cleanNf,
      compraId: purchaseId,
      observacoes: obsParts.join(' • ') || undefined,
      estornado: existingTx?.estornado,
      estornadoEm: existingTx?.estornadoEm,
    };

    const nextPurchases = existingPurchase
      ? existingList.map((p) => (p.id === purchaseId ? syncedPurchase : p))
      : [syncedPurchase, ...existingList];

    const nextTransactions = existingTx
      ? prev.transactions.map((t) => (t.id === txId ? syncedTx : t))
      : [syncedTx, ...prev.transactions];

    const next: WorkshopState = {
      ...prev,
      purchases: nextPurchases,
      transactions: nextTransactions,
    };
    writeStateSync(next);
    return next;
  },

  async deletePurchase(purchaseId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const existingList = prev.purchases || [];
    const target = existingList.find((p) => p.id === purchaseId);
    const nextPurchases = existingList.filter((p) => p.id !== purchaseId);
    const nextTransactions = prev.transactions.filter(
      (t) => t.id !== target?.transactionId && t.compraId !== purchaseId
    );
    const next: WorkshopState = {
      ...prev,
      purchases: nextPurchases,
      transactions: nextTransactions,
    };
    writeStateSync(next);
    return next;
  },

  async upsertPaymentMethod(
    pm: Omit<PaymentMethod, 'id'> & { id?: string }
  ): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.paymentMethods || DEFAULT_PAYMENT_METHODS.map((item) => ({ ...item }));
    const cleanNome = pm.nome.trim();
    if (!cleanNome) return prev;
    const normalized: PaymentMethod = {
      id: pm.id || `pm-${Date.now()}`,
      nome: cleanNome,
      tipo: pm.tipo,
      taxaPercentual: Math.max(0, Number(pm.taxaPercentual) || 0),
      prazoCompensacaoDias: Math.max(0, Math.round(Number(pm.prazoCompensacaoDias) || 0)),
      ativo: pm.ativo,
    };
    const idx = list.findIndex((item) => item.id === normalized.id);
    const nextList =
      idx >= 0 ? list.map((item) => (item.id === normalized.id ? normalized : item)) : [...list, normalized];
    const next: WorkshopState = { ...prev, paymentMethods: nextList };
    writeStateSync(next);
    return next;
  },

  async togglePaymentMethodActive(pmId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.paymentMethods || DEFAULT_PAYMENT_METHODS.map((item) => ({ ...item }));
    const nextList = list.map((item) =>
      item.id === pmId ? { ...item, ativo: !item.ativo } : item
    );
    const next: WorkshopState = { ...prev, paymentMethods: nextList };
    writeStateSync(next);
    return next;
  },

  async deletePaymentMethod(pmId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.paymentMethods || DEFAULT_PAYMENT_METHODS.map((item) => ({ ...item }));
    const nextList = list.filter((item) => item.id !== pmId);
    const next: WorkshopState = { ...prev, paymentMethods: nextList };
    writeStateSync(next);
    return next;
  },

  async upsertRecurringExpense(
    rule: Omit<RecurringExpenseRule, 'id'> & { id?: string }
  ): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.recurringExpenses || [];
    const cleanDesc = rule.descricao.trim();
    if (!cleanDesc) return prev;
    const existing = rule.id ? list.find((r) => r.id === rule.id) : undefined;
    const normalized: RecurringExpenseRule = {
      id: rule.id || `rec-${Date.now()}`,
      descricao: cleanDesc,
      categoria: rule.categoria.trim() || 'Despesa Fixa - Luz/Água/Aluguel',
      valorPadrao: Math.max(0, Number(rule.valorPadrao) || 0),
      frequencia: rule.frequencia,
      diaVencimento: Math.min(31, Math.max(1, Math.round(Number(rule.diaVencimento) || 1))),
      formaPagamento: rule.formaPagamento || 'Pix',
      status: rule.status === 'Pausada' ? 'Pausada' : 'Ativa',
      ultimoMesGerado: rule.ultimoMesGerado ?? existing?.ultimoMesGerado,
    };
    const idx = list.findIndex((r) => r.id === normalized.id);
    const nextList =
      idx >= 0 ? list.map((r) => (r.id === normalized.id ? normalized : r)) : [normalized, ...list];
    const next: WorkshopState = { ...prev, recurringExpenses: nextList };
    writeStateSync(next);
    return next;
  },

  async toggleRecurringExpenseStatus(ruleId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.recurringExpenses || [];
    const nextList = list.map((r) =>
      r.id === ruleId
        ? { ...r, status: r.status === 'Ativa' ? ('Pausada' as const) : ('Ativa' as const) }
        : r
    );
    const next: WorkshopState = { ...prev, recurringExpenses: nextList };
    writeStateSync(next);
    return next;
  },

  async deleteRecurringExpense(ruleId: string): Promise<WorkshopState> {
    const prev = readStateSync();
    const list = prev.recurringExpenses || [];
    const next: WorkshopState = {
      ...prev,
      recurringExpenses: list.filter((r) => r.id !== ruleId),
    };
    writeStateSync(next);
    return next;
  },

  async generateMonthlyRecurringTransactions(targetMonthYM?: string): Promise<{
    state: WorkshopState;
    createdCount: number;
    skippedCount: number;
    monthLabel: string;
  }> {
    const prev = readStateSync();
    const ym = targetMonthYM || getTodaySP().slice(0, 7); // YYYY-MM
    const [yearStr, monthStr] = ym.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthLabel = `${monthStr}/${yearStr}`;

    const rules = prev.recurringExpenses || [];
    const activeRules = rules.filter((r) => r.status === 'Ativa');
    const createdTransactions: FinancialTransaction[] = [];
    let skippedCount = 0;
    const now = Date.now();
    const updatedRuleIds = new Set<string>();

    const buildDateForDay = (dayNumber: number) => {
      const clampedDay = Math.min(daysInMonth, Math.max(1, dayNumber));
      return `${yearStr}-${monthStr}-${String(clampedDay).padStart(2, '0')}`;
    };

    const hasExistingInstallment = (ruleId: string, competenciaKey: string, legacyMonthKey?: string) =>
      prev.transactions.some(
        (t) =>
          !t.estornado &&
          t.recorrenciaId === ruleId &&
          (t.competenciaMes === competenciaKey ||
            (legacyMonthKey ? t.competenciaMes === legacyMonthKey : false))
      );

    activeRules.forEach((rule, ruleIndex) => {
      const occurrences: { key: string; day: number; suffix: string }[] =
        rule.frequencia === 'Quinzenal'
          ? [
              {
                key: `${ym}#1`,
                day: Math.min(15, rule.diaVencimento),
                suffix: ' (1ª quinzena)',
              },
              {
                key: `${ym}#2`,
                day: Math.min(daysInMonth, Math.min(15, rule.diaVencimento) + 15),
                suffix: ' (2ª quinzena)',
              },
            ]
          : rule.frequencia === 'Semanal'
            ? [0, 7, 14, 21].map((offset, idx) => ({
                key: `${ym}#S${idx + 1}`,
                day: Math.min(daysInMonth, ((rule.diaVencimento - 1 + offset) % daysInMonth) + 1),
                suffix: ` (Semana ${idx + 1})`,
              }))
            : [
                {
                  key: rule.frequencia === 'Anual' ? yearStr : ym,
                  day: rule.diaVencimento,
                  suffix: '',
                },
              ];

      occurrences.forEach((occ, occIdx) => {
        const legacyCheck = occurrences.length === 1 ? ym : undefined;
        if (hasExistingInstallment(rule.id, occ.key, legacyCheck)) {
          skippedCount += 1;
          return;
        }
        updatedRuleIds.add(rule.id);
        const txDate = buildDateForDay(occ.day);
        createdTransactions.push({
          id: `tx-rec-${rule.id}-${now}-${ruleIndex}-${occIdx}`,
          data: txDate,
          dataVencimento: txDate,
          descricao: `${rule.descricao}${occ.suffix}`,
          categoria: rule.categoria,
          formaPagamento: rule.formaPagamento,
          statusPagamento: 'Pendente / A Pagar',
          valor: rule.valorPadrao,
          tipo: 'Despesa',
          observacoes: `Gerado pela recorrência (${rule.frequencia} · Ref. ${monthLabel})`,
          recorrenciaId: rule.id,
          competenciaMes: occ.key,
        });
      });
    });

    const nextRules = rules.map((r) =>
      updatedRuleIds.has(r.id) ? { ...r, ultimoMesGerado: ym } : r
    );

    const next: WorkshopState = {
      ...prev,
      transactions: [...createdTransactions, ...prev.transactions],
      recurringExpenses: nextRules,
    };
    writeStateSync(next);
    return {
      state: next,
      createdCount: createdTransactions.length,
      skippedCount,
      monthLabel,
    };
  },

  async exportFullBackupCsv(): Promise<{ filename: string; osCount: number; txCount: number }> {
    const state = readStateSync();
    const slug = slugifyFilename(state.settings.nome);
    const rows: string[][] = [
      [
        'Tipo Registro',
        'Identificador',
        'Data / Horário',
        'Cliente / Nome / Descrição',
        'Veículo / Categoria / Detalhes',
        'Status / Contato',
        'Valor (R$)',
        'Valor Bruto',
        'Desconto',
        'Taxa (%)',
        'Valor Taxa',
        'Valor Líquido',
        'Avarias / Observações',
      ],
      ...state.orders.map((o) => {
        const { totalGeral } = getOsTotals(o.pecas, o.mao);
        return [
          'OS',
          `#${o.number}`,
          formatDateBR(o.dataEntrada),
          `${o.cliente}${o.cpfCnpj ? ` (${o.cpfCnpj})` : ''} — ${o.descricao}`,
          `${o.placa} (${o.modelo}${o.ano ? ` ${o.ano}` : ''}${o.cor ? ` • ${o.cor}` : ''})`,
          o.status === 'Entregue' && o.dataEntrega
            ? `Entregue (${formatDateBR(o.dataEntrega)})`
            : `${o.status} • Prev: ${o.previsaoTexto || formatDateBR(o.previsaoEntrega)}`,
          totalGeral.toFixed(2).replace('.', ','),
          '',
          '',
          '',
          '',
          '',
          o.informacoesVeiculo || '',
        ];
      }),
      ...(state.budgets || []).map((b) => {
        const { totalGeral } = getOsTotals(b.pecas, b.mao);
        const resolved = resolveBudgetStatus(b);
        return [
          'Orçamento',
          `ORC #${b.number}`,
          `${formatDateBR(b.dataCriacao)} (Val: ${formatDateBR(b.dataValidade)})`,
          `${b.cliente}${b.cpfCnpj ? ` (${b.cpfCnpj})` : ''} — ${b.descricao}`,
          `${b.placa} (${b.modelo}${b.ano ? ` ${b.ano}` : ''}${b.cor ? ` • ${b.cor}` : ''})`,
          `${resolved}${b.osNumero ? ` • OS #${b.osNumero}` : ''}`,
          totalGeral.toFixed(2).replace('.', ','),
          '',
          '',
          '',
          '',
          '',
          [b.observacoes, b.informacoesVeiculo].filter(Boolean).join(' | '),
        ];
      }),
      ...state.transactions.map((t) => {
        const sign = t.tipo === 'Despesa' ? -1 : 1;
        const bruto = t.valorBruto ?? t.valor;
        const desconto = t.valorDesconto ?? 0;
        const taxaPct = t.taxaPercentual ?? 0;
        const taxaVal = t.valorTaxa ?? 0;
        const liquido = t.valorLiquido ?? t.valor;
        return [
          t.estornado ? `${t.tipo} (ESTORNADO)` : t.tipo,
          t.osNumero ? `OS #${t.osNumero}` : t.formaPagamento,
          formatDateBR(t.data),
          t.descricao,
          `${t.categoria} (${t.formaPagamento})`,
          t.estornado ? `Estornado em ${t.estornadoEm || ''}` : t.statusPagamento,
          (sign * liquido).toFixed(2).replace('.', ','),
          (sign * bruto).toFixed(2).replace('.', ','),
          desconto.toFixed(2).replace('.', ','),
          taxaPct.toFixed(2).replace('.', ','),
          taxaVal.toFixed(2).replace('.', ','),
          (sign * liquido).toFixed(2).replace('.', ','),
          t.observacoes || '',
        ];
      }),
      ...state.customers.map((c) => [
        'Cliente',
        `PIN ${c.pin}`,
        `Última visita: ${c.ultimaVisita}`,
        `${c.nome}${c.cpfCnpj ? ` — CPF/CNPJ: ${c.cpfCnpj}` : ''}`,
        c.veiculos
          .map(
            (v) =>
              `${v.placa} (${v.modelo}${v.ano && v.ano !== '-' ? ` ${v.ano}` : ''}${
                v.cor && v.cor !== '-' ? ` • ${v.cor}` : ''
              })`
          )
          .join(' | '),
        c.whatsapp,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
      ]),
      ...state.services.map((s) => [
        'Serviço',
        s.id,
        s.tempoEstimado,
        s.nome,
        s.categoria,
        s.ativoOnline ? 'Agendamento Online: Ativo' : 'Agendamento Online: Inativo',
        s.precoSugerido.toFixed(2).replace('.', ','),
        '',
        '',
        '',
        '',
        '',
        '',
      ]),
      ...state.slots.map((s) => {
        const statusDisplay =
          s.status === 'bloqueado'
            ? 'bloqueado'
            : s.status === 'ocupado' || s.agendaStatus === 'Cancelado'
              ? resolveAgendaStatus(s)
              : s.status;
        return [
          'Agenda',
          s.origin === 'online' ? 'Online' : s.origin === 'encaixe' ? 'Encaixe' : 'Horário',
          `${formatDateBR(s.dateISO)} ${s.time}`,
          s.cliente ? `${s.cliente} — ${s.servico || ''}` : 'Horário livre/bloqueado',
          s.placa ? `${s.placa}${s.modelo ? ` (${s.modelo})` : ''}` : '',
          `${statusDisplay}${s.whatsapp ? ` • ${s.whatsapp}` : ''}`,
          '',
          '',
          '',
          '',
          '',
          '',
          s.informacoesVeiculo || '',
        ];
      }),
      ...(state.paymentMethods || []).map((pm) => [
        'Forma de Pagamento',
        pm.tipo,
        `Compensação: ${pm.prazoCompensacaoDias}d`,
        pm.nome,
        `Taxa: ${pm.taxaPercentual.toFixed(2).replace('.', ',')}%`,
        pm.ativo ? 'Ativa' : 'Inativa',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
      ]),
      ...(state.recurringExpenses || []).map((r) => [
        'Conta Fixa / Recorrência',
        r.frequencia,
        `Dia ${r.diaVencimento}`,
        r.descricao,
        `${r.categoria} (${r.formaPagamento})`,
        r.status,
        (-r.valorPadrao).toFixed(2).replace('.', ','),
        '',
        '',
        '',
        '',
        '',
        r.ultimoMesGerado ? `Último mês gerado: ${r.ultimoMesGerado}` : '',
      ]),
      ...(state.purchases || []).map((p) => [
        'Compra',
        p.notaRecibo || p.id,
        formatDateBR(p.data),
        `${p.descricao} — ${p.fornecedor}`,
        `${p.osNumero ? `OS #${p.osNumero} • ` : ''}${p.formaPagamento}`,
        p.estornado ? 'Estornado' : p.statusPagamento,
        (-p.valorTotal).toFixed(2).replace('.', ','),
        '',
        '',
        '',
        '',
        '',
        p.observacoes || '',
      ]),
      ...(state.employees || []).map((emp) => {
        const permSummary = countEnabledPermissions(
          normalizePermissions(emp.permissoes, emp.cargo)
        );
        return [
          'Funcionário',
          emp.cargo,
          emp.criadoEm ? formatDateBR(emp.criadoEm) : '',
          emp.nome,
          emp.email,
          `${emp.status}${emp.telefone ? ` • ${emp.telefone}` : ''}`,
          '',
          '',
          '',
          '',
          '',
          '',
          `Permissões: ${permSummary.enabled}/${permSummary.total}`,
        ];
      }),
    ];
    const filename = `${slug}-backup-${getTodaySP()}.csv`;
    downloadCSV(filename, rows);
    return {
      filename,
      osCount: state.orders.length,
      txCount: state.transactions.length,
    };
  },

  async exportFinanceCsv(periodLabel: string, list: FinancialTransaction[]): Promise<void> {
    const state = readStateSync();
    const slug = slugifyFilename(state.settings.nome);
    const rows: string[][] = [
      [
        'Data',
        'Vencimento',
        'Descrição',
        'Categoria',
        'Tipo',
        'OS',
        'Fornecedor / Cliente',
        'NF / Recibo',
        'Forma de Pagamento',
        'Status',
        'Estornado',
        'Valor Bruto',
        'Desconto',
        'Taxa (%)',
        'Valor Taxa',
        'Valor Líquido',
        'Observações',
      ],
      ...list.map((t) => {
        const sign = t.tipo === 'Despesa' ? -1 : 1;
        const bruto = t.valorBruto ?? t.valor;
        const desconto = t.valorDesconto ?? 0;
        const taxaPct = t.taxaPercentual ?? 0;
        const taxaVal = t.valorTaxa ?? 0;
        const liquido = t.valorLiquido ?? t.valor;
        return [
          formatDateBR(t.data),
          formatDateBR(t.dataVencimento || t.data),
          t.descricao,
          t.categoria,
          t.tipo,
          t.osNumero ? `OS #${t.osNumero}` : '',
          t.fornecedor || t.clienteNome || '',
          t.notaRecibo || '',
          t.formaPagamento,
          t.statusPagamento,
          t.estornado ? `Sim (${t.estornadoEm || ''})` : 'Não',
          (sign * bruto).toFixed(2).replace('.', ','),
          desconto.toFixed(2).replace('.', ','),
          taxaPct.toFixed(2).replace('.', ','),
          taxaVal.toFixed(2).replace('.', ','),
          (sign * liquido).toFixed(2).replace('.', ','),
          t.observacoes || '',
        ];
      }),
    ];
    downloadCSV(`${slug}-financeiro-${periodLabel}-${getTodaySP()}.csv`, rows);
  },
};
