import { SupabaseClient } from '@supabase/supabase-js';
import {
  createEphemeralSupabaseClient,
  getSupabaseClient,
  isSupabaseConfigured,
} from '../lib/supabase';
import {
  AdminSection,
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
  OsBudgetItem,
  OsStage,
  PaymentMethod,
  PurchaseRecord,
  RecurrenceFrequency,
  RecurringExpenseRule,
  ServiceOrder,
  ShowcaseServiceItem,
  SiteContentConfig,
  StructureHighlight,
  UserPermissions,
  Vehicle,
  WorkshopSettings,
  WorkshopState,
} from '../types';
import {
  addDaysISO,
  downloadCSV,
  getMonthStartSP,
  getNowBrasiliaTimestampISO,
  getTodaySP,
  normalizeDigits,
  normalizeOperatingHours,
  slugifyFilename,
} from '../utils/format';
import {
  formatarLoginCorporativo,
  HIDDEN_SUPPORT_EMAIL,
  isHiddenSupportAccount,
  normalizePlateForDB,
  normalizeVehicleModel,
} from '../utils/formatters';
import {
  sanitizePortalMultilineText,
  sanitizePortalText,
  sanitizePublicErrorMessage,
} from '../utils/security';
import {
  assertSupabaseOk,
  assertSupabaseSingle,
  EMPTY_WORKSHOP_SETTINGS,
  isUuid,
  mapAgendaSlotRow,
  mapBudgetItemRow,
  mapBudgetRow,
  mapCatalogServiceRow,
  mapCustomerRow,
  mapEmployeeRow,
  mapHighlightRow,
  mapPaymentMethodRow,
  mapPurchaseRow,
  mapRecurringExpenseRow,
  mapServiceOrderRow,
  mapSettingsRow,
  mapShowcaseItemRow,
  mapSiteContentRow,
  mapTransactionRow,
  mapVehicleRow,
} from './supabaseMappers';
import { createInMemoryOficinaService } from './inMemoryFallback';

export class AuthSignupDisabledError extends Error {
  readonly code = 'SIGNUP_DISABLED';
  constructor(
    message = 'O cadastro público está desativado no Supabase Auth (Allow new users to sign up).'
  ) {
    super(message);
    this.name = 'AuthSignupDisabledError';
  }
}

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

export const DEFAULT_SERVICE_CATEGORIES: string[] = [];
export const DEFAULT_PAYMENT_METHODS: PaymentMethod[] = [];

export function resolveAgendaStatus(slot: AgendaSlot) {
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
  { key: 'Aguardando Avaliação', label: 'Avaliação / Orçamento', shortLabel: 'Avaliação', icon: 'search' },
  { key: 'Orçamento Pendente', label: 'Aguardando Aprovação', shortLabel: 'Aprovação', icon: 'receipt_long' },
  { key: 'Aguardando Peça', label: 'Aguardando Peça', shortLabel: 'Aguard. Peça', icon: 'inventory_2' },
  { key: 'Em Execução', label: 'Em Execução', shortLabel: 'Em Execução', icon: 'build' },
  { key: 'Pronto', label: 'Pronto', shortLabel: 'Pronto', icon: 'check_circle' },
  { key: 'Entregue', label: 'Entregue', shortLabel: 'Entregue', icon: 'flag' },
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
  const activeTxPeriodo = transactions.filter((t) => !t.estornado && isDateInPeriod(t.data));
  const settledTx = activeTxPeriodo.filter((t) => t.statusPagamento === 'Pago / Efetivado');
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

  return { activeTxPeriodo, settledTx, entradas, saidas, saldo: entradas - saidas, pendencias, taxasCartao };
}

// =============================================================================
// Helpers de Persistência Relacional no Supabase
// =============================================================================

async function getCurrentEmployeeRow(sb: SupabaseClient): Promise<Record<string, unknown> | null> {
  const { data: sessionRes } = await sb.auth.getSession();
  const uid = sessionRes.session?.user?.id;
  if (!uid) return null;

  const res = await sb
    .from('employees')
    .select('*')
    .eq('auth_user_id', uid)
    .eq('status', 'Ativo')
    .maybeSingle();

  if (res.error) return null;
  return res.data as Record<string, unknown> | null;
}

async function ensureCustomerAndVehicle(
  sb: SupabaseClient,
  payload: {
    nome: string;
    whatsapp: string;
    cpfCnpj?: string;
    pin?: string;
    placa: string;
    modelo: string;
    ano?: string;
    cor?: string;
  },
  visitDateISO: string
): Promise<{ customerId: string; vehicleId: string; pin: string }> {
  const digits = normalizeDigits(payload.whatsapp);
  const normPlate = normalizePlateForDB(payload.placa);
  const placaUpper = normPlate;
  const cleanNome = payload.nome.trim() || 'Cliente';
  const cleanWhatsapp = payload.whatsapp.trim();
  const cleanCpfCnpj = payload.cpfCnpj?.trim() || null;
  const cleanModelo = payload.modelo.trim() || 'Veículo';
  const cleanAno = payload.ano?.trim() || '-';
  const cleanCor = payload.cor?.trim() || '-';
  const fallbackPin = (payload.pin || '').replace(/\D/g, '').slice(0, 4) || String(Math.floor(1000 + Math.random() * 9000));

  let customerRow: Record<string, unknown> | null = null;
  if (digits) {
    const custRes = await sb.from('customers').select('*').eq('whatsapp_digits', digits).limit(1).maybeSingle();
    customerRow = assertSupabaseOk(custRes, 'Erro ao consultar cliente');
  }
  if (!customerRow && normPlate) {
    const vehRes = await sb.from('vehicles').select('customer_id').eq('placa_norm', normPlate).limit(1).maybeSingle();
    const vehRow = assertSupabaseOk(vehRes, 'Erro ao consultar veículo por placa');
    if (vehRow?.customer_id) {
      const custRes = await sb.from('customers').select('*').eq('id', vehRow.customer_id).maybeSingle();
      customerRow = assertSupabaseOk(custRes, 'Erro ao carregar cliente do veículo');
    }
  }

  let customerId: string;
  let resolvedPin = fallbackPin;

  if (customerRow) {
    customerId = String(customerRow.id);
    resolvedPin = String(customerRow.pin || fallbackPin);
    const updateRes = await sb
      .from('customers')
      .update({
        nome: cleanNome || String(customerRow.nome),
        whatsapp: cleanWhatsapp || String(customerRow.whatsapp),
        cpf_cnpj: cleanCpfCnpj || (customerRow.cpf_cnpj as string | null),
        ultima_visita: visitDateISO,
      })
      .eq('id', customerId);
    assertSupabaseOk(updateRes, 'Erro ao atualizar cliente');
  } else {
    const insertRes = await sb
      .from('customers')
      .insert({
        nome: cleanNome,
        whatsapp: cleanWhatsapp,
        cpf_cnpj: cleanCpfCnpj,
        pin: fallbackPin,
        ultima_visita: visitDateISO,
      })
      .select('id, pin')
      .single();
    const created = assertSupabaseSingle(insertRes, 'Erro ao cadastrar cliente');
    customerId = String(created.id);
    resolvedPin = String(created.pin);
  }

  let vehicleId: string;
  const vehExistingRes = await sb.from('vehicles').select('*').eq('placa_norm', normPlate).limit(1).maybeSingle();
  const vehExisting = assertSupabaseOk(vehExistingRes, 'Erro ao verificar placa do veículo');

  if (vehExisting) {
    vehicleId = String(vehExisting.id);
    const updVeh = await sb
      .from('vehicles')
      .update({
        customer_id: customerId,
        modelo: cleanModelo !== 'Veículo' ? cleanModelo : String(vehExisting.modelo),
        ano: cleanAno !== '-' ? cleanAno : String(vehExisting.ano),
        cor: cleanCor !== '-' ? cleanCor : String(vehExisting.cor),
      })
      .eq('id', vehicleId);
    assertSupabaseOk(updVeh, 'Erro ao atualizar veículo');
  } else {
    const insVeh = await sb
      .from('vehicles')
      .insert({
        customer_id: customerId,
        placa: placaUpper,
        modelo: cleanModelo,
        ano: cleanAno,
        cor: cleanCor,
      })
      .select('id')
      .single();
    const createdVeh = assertSupabaseSingle(insVeh, 'Erro ao cadastrar veículo');
    vehicleId = String(createdVeh.id);
  }

  return { customerId, vehicleId, pin: resolvedPin };
}

async function computeNextNumber(sb: SupabaseClient, table: 'service_orders' | 'budgets'): Promise<string> {
  const res = await sb.from(table).select('number');
  const rows = assertSupabaseOk(res, `Erro ao calcular próximo número em ${table}`) || [];
  const maxNum = rows.reduce((max, r) => {
    const n = parseInt(String(r.number || ''), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return String(maxNum + 1).padStart(4, '0');
}

async function syncOrderItems(
  sb: SupabaseClient,
  serviceOrderId: string,
  pecas: OsBudgetItem[],
  mao: OsBudgetItem[]
): Promise<void> {
  const delRes = await sb.from('service_order_items').delete().eq('service_order_id', serviceOrderId);
  assertSupabaseOk(delRes, 'Erro ao limpar itens antigos da OS');

  const rows = [
    ...pecas.map((p, idx) => ({
      service_order_id: serviceOrderId,
      tipo: 'peca',
      descricao: p.desc,
      quantidade: Number(p.qtd) || 1,
      valor_unitario: Number(p.unit) || 0,
      concluido: false,
      ordem: idx,
    })),
    ...mao.map((m, idx) => ({
      service_order_id: serviceOrderId,
      tipo: 'mao',
      descricao: m.desc,
      quantidade: Number(m.qtd) || 1,
      valor_unitario: Number(m.unit) || 0,
      concluido: Boolean(m.concluido),
      ordem: idx,
    })),
  ];

  if (rows.length > 0) {
    const insRes = await sb.from('service_order_items').insert(rows);
    assertSupabaseOk(insRes, 'Erro ao salvar itens da OS');
  }
}

async function syncBudgetItems(
  sb: SupabaseClient,
  budgetId: string,
  pecas: OsBudgetItem[],
  mao: OsBudgetItem[]
): Promise<void> {
  const delRes = await sb.from('budget_items').delete().eq('budget_id', budgetId);
  assertSupabaseOk(delRes, 'Erro ao limpar itens antigos do orçamento');

  const rows = [
    ...pecas.map((p, idx) => ({
      budget_id: budgetId,
      tipo: 'peca',
      descricao: p.desc,
      quantidade: Number(p.qtd) || 1,
      valor_unitario: Number(p.unit) || 0,
      ordem: idx,
    })),
    ...mao.map((m, idx) => ({
      budget_id: budgetId,
      tipo: 'mao',
      descricao: m.desc,
      quantidade: Number(m.qtd) || 1,
      valor_unitario: Number(m.unit) || 0,
      ordem: idx,
    })),
  ];

  if (rows.length > 0) {
    const insRes = await sb.from('budget_items').insert(rows);
    assertSupabaseOk(insRes, 'Erro ao salvar itens do orçamento');
  }
}

async function resolvePaymentMethodId(sb: SupabaseClient, name?: string): Promise<string | null> {
  if (!name || !name.trim()) return null;
  const res = await sb.from('payment_methods').select('id, nome');
  const rows = assertSupabaseOk(res, 'Erro ao buscar formas de pagamento') || [];
  const target = name.trim().toLowerCase();
  const found = rows.find((r) => String(r.nome).trim().toLowerCase() === target);
  return found ? String(found.id) : null;
}

async function resolveOrderIdByNumber(sb: SupabaseClient, osNumero?: string): Promise<string | null> {
  const clean = (osNumero || '').replace('#', '').trim();
  if (!clean) return null;
  const res = await sb.from('service_orders').select('id').eq('number', clean).limit(1).maybeSingle();
  const row = assertSupabaseOk(res, 'Erro ao buscar OS pelo número');
  return row ? String(row.id) : null;
}

function getMonthRangeSP(targetMonthYM?: string): { ym: string; startISO: string; endISO: string; label: string } {
  const fallbackYM = getMonthStartSP().slice(0, 7);
  const ym = targetMonthYM && /^\d{4}-\d{2}$/.test(targetMonthYM) ? targetMonthYM : fallbackYM;
  const [yStr, mStr] = ym.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    ym,
    startISO: `${ym}-01`,
    endISO: `${ym}-${String(lastDay).padStart(2, '0')}`,
    label: `${mStr}/${yStr}`,
  };
}

function buildDueDateInMonth(ym: string, diaVencimento: number): string {
  const [yStr, mStr] = ym.split('-');
  const lastDay = new Date(Number(yStr), Number(mStr), 0).getDate();
  const clamped = Math.min(lastDay, Math.max(1, Math.round(diaVencimento)));
  return `${ym}-${String(clamped).padStart(2, '0')}`;
}

// =============================================================================
// Serviço Principal (100% Supabase)
// =============================================================================

const supabaseOficinaService = {
  isConfigured(): boolean {
    return isSupabaseConfigured;
  },

  async loadState(): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const today = getTodaySP();
    const futureLimit = addDaysISO(today, 30);

    const [
      settingsRes,
      highlightsRes,
      categoriesRes,
      servicesRes,
      showcaseRes,
      siteContentRes,
      empRow,
    ] = await Promise.all([
      sb.from('workshop_settings').select('*').eq('id', 1).maybeSingle(),
      sb.from('structure_highlights').select('*').order('ordem', { ascending: true }),
      sb.from('service_categories').select('*').order('ordem', { ascending: true }),
      sb.from('catalog_services').select('*').order('nome', { ascending: true }),
      sb.from('showcase_items').select('*').order('ordem', { ascending: true }),
      sb.from('site_content').select('*').eq('id', 'main').maybeSingle(),
      getCurrentEmployeeRow(sb),
    ]);

    const settingsRow = assertSupabaseOk(settingsRes, 'Erro ao carregar configurações da oficina');
    const highlightRows = assertSupabaseOk(highlightsRes, 'Erro ao carregar diferenciais') || [];
    const categoryRows = assertSupabaseOk(categoriesRes, 'Erro ao carregar categorias') || [];
    const serviceRows = assertSupabaseOk(servicesRes, 'Erro ao carregar catálogo de serviços') || [];
    const showcaseRows = assertSupabaseOk(showcaseRes, 'Erro ao carregar vitrine') || [];

    const siteContentRow =
      siteContentRes.error
        ? null
        : (siteContentRes.data as Record<string, unknown> | null);

    const categoryMap = new Map<string, string>();
    categoryRows.forEach((c) => categoryMap.set(String(c.id), String(c.nome)));

    const settings = mapSettingsRow(settingsRow as Record<string, unknown> | null);
    const workshopOpen = settingsRow ? Boolean(settingsRow.workshop_open) : true;
    const legacyShowcaseTitle = settingsRow ? String(settingsRow.showcase_title ?? '') : '';
    const legacyShowcaseSubtitle = settingsRow ? String(settingsRow.showcase_subtitle ?? '') : '';

    const siteContent = mapSiteContentRow(
      siteContentRow,
      settings,
      legacyShowcaseTitle,
      legacyShowcaseSubtitle
    );
    const showcaseTitle = siteContent.showcaseTitle;
    const showcaseSubtitle = siteContent.showcaseSubtitle;

    const highlights = highlightRows.map((r) => mapHighlightRow(r as Record<string, unknown>));
    const serviceCategories = categoryRows.map((r) => String(r.nome));
    const services = serviceRows.map((r) => mapCatalogServiceRow(r as Record<string, unknown>, categoryMap));
    const showcaseItems = showcaseRows.map((r) => mapShowcaseItemRow(r as Record<string, unknown>));

    if (!empRow) {
      // Modo Portal Público (sem sessão administrativa)
      const availRes = await sb.rpc('get_public_agenda_availability_range', {
        p_start_date: today,
        p_end_date: futureLimit,
      });
      const availRows = (availRes.data as Record<string, unknown>[] | null) || [];
      const slots: AgendaSlot[] = availRows.map((r) => ({
        id: String(r.id),
        dateISO: String(r.date_iso),
        time: String(r.time_slot).slice(0, 5),
        status: String(r.status) as AgendaSlot['status'],
      }));

      return {
        workshopOpen,
        settings,
        orders: [],
        budgets: [],
        slots,
        customers: [],
        services,
        serviceCategories,
        transactions: [],
        purchases: [],
        paymentMethods: [],
        recurringExpenses: [],
        employees: [],
        showcaseTitle,
        showcaseSubtitle,
        highlights,
        showcaseItems,
        siteContent,
      };
    }

    // Modo Administrativo autenticado: carrega todas as tabelas reais
    const [
      employeesRes,
      customersRes,
      vehiclesRes,
      budgetsRes,
      budgetItemsRes,
      ordersRes,
      orderItemsRes,
      slotsRes,
      pmRes,
      recRes,
      purchasesRes,
      txRes,
    ] = await Promise.all([
      sb.from('employees').select('*').order('created_at', { ascending: false }),
      sb.from('customers').select('*').order('created_at', { ascending: false }),
      sb.from('vehicles').select('*'),
      sb.from('budgets').select('*').order('data_criacao', { ascending: false }),
      sb.from('budget_items').select('*').order('ordem', { ascending: true }),
      sb.from('service_orders').select('*').order('data_entrada', { ascending: false }),
      sb.from('service_order_items').select('*').order('ordem', { ascending: true }),
      sb.from('agenda_slots').select('*').order('date_iso', { ascending: true }).order('time_slot', { ascending: true }),
      sb.from('payment_methods').select('*').order('nome', { ascending: true }),
      sb.from('recurring_expenses').select('*').order('dia_vencimento', { ascending: true }),
      sb.from('purchases').select('*').order('data_compra', { ascending: false }),
      sb.from('financial_transactions').select('*').order('data_lancamento', { ascending: false }),
    ]);

    const employeeRows = employeesRes.error ? [empRow] : (employeesRes.data || []);
    const customerRows = assertSupabaseOk(customersRes, 'Erro ao carregar clientes') || [];
    const vehicleRows = assertSupabaseOk(vehiclesRes, 'Erro ao carregar veículos') || [];
    const budgetRows = budgetsRes.error ? [] : (budgetsRes.data || []);
    const budgetItemRows = budgetItemsRes.error ? [] : (budgetItemsRes.data || []);
    const orderRows = ordersRes.error ? [] : (ordersRes.data || []);
    const orderItemRows = orderItemsRes.error ? [] : (orderItemsRes.data || []);
    const slotRows = slotsRes.error ? [] : (slotsRes.data || []);
    const pmRows = pmRes.error ? [] : (pmRes.data || []);
    const recRows = recRes.error ? [] : (recRes.data || []);
    const purchaseRows = purchasesRes.error ? [] : (purchasesRes.data || []);
    const txRows = txRes.error ? [] : (txRes.data || []);

    const vehiclesByCustomer = new Map<string, Vehicle[]>();
    const vehicleMap = new Map<string, Vehicle>();
    vehicleRows.forEach((vr) => {
      const mapped = mapVehicleRow(vr as Record<string, unknown>);
      vehicleMap.set(mapped.id, mapped);
      const list = vehiclesByCustomer.get(mapped.customer_id) || [];
      list.push({ id: mapped.id, placa: mapped.placa, modelo: mapped.modelo, ano: mapped.ano, cor: mapped.cor });
      vehiclesByCustomer.set(mapped.customer_id, list);
    });

    const customers: Customer[] = [];
    const customerMap = new Map<string, Customer>();
    customerRows.forEach((cr) => {
      const id = String(cr.id);
      const cust = mapCustomerRow(cr as Record<string, unknown>, vehiclesByCustomer.get(id) || []);
      customers.push(cust);
      customerMap.set(id, cust);
    });

    const itemsByOrder = new Map<string, (OsBudgetItem & { tipo: 'peca' | 'mao' })[]>();
    orderItemRows.forEach((ir) => {
      const osId = String(ir.service_order_id);
      const list = itemsByOrder.get(osId) || [];
      list.push(mapBudgetItemRow(ir as Record<string, unknown>));
      itemsByOrder.set(osId, list);
    });

    const orders: ServiceOrder[] = [];
    const orderMap = new Map<string, ServiceOrder>();
    const osByBudgetMap = new Map<string, { id: string; number: string }>();
    orderRows.forEach((orow) => {
      const os = mapServiceOrderRow(
        orow as Record<string, unknown>,
        customerMap,
        vehicleMap,
        itemsByOrder.get(String(orow.id)) || []
      );
      orders.push(os);
      orderMap.set(os.id, os);
      if (orow.budget_id) {
        osByBudgetMap.set(String(orow.budget_id), { id: os.id, number: os.number });
      }
    });

    const itemsByBudget = new Map<string, (OsBudgetItem & { tipo: 'peca' | 'mao' })[]>();
    budgetItemRows.forEach((ir) => {
      const bId = String(ir.budget_id);
      const list = itemsByBudget.get(bId) || [];
      list.push(mapBudgetItemRow(ir as Record<string, unknown>));
      itemsByBudget.set(bId, list);
    });

    const budgets: Orcamento[] = budgetRows.map((br) =>
      mapBudgetRow(
        br as Record<string, unknown>,
        customerMap,
        vehicleMap,
        itemsByBudget.get(String(br.id)) || [],
        osByBudgetMap
      )
    );

    const slots: AgendaSlot[] = slotRows.map((sr) =>
      mapAgendaSlotRow(sr as Record<string, unknown>, customerMap, vehicleMap)
    );

    const paymentMethods: PaymentMethod[] = [];
    const pmMap = new Map<string, PaymentMethod>();
    pmRows.forEach((pr) => {
      const pm = mapPaymentMethodRow(pr as Record<string, unknown>);
      paymentMethods.push(pm);
      pmMap.set(pm.id, pm);
    });

    const recurringExpenses: RecurringExpenseRule[] = recRows.map((rr) =>
      mapRecurringExpenseRow(rr as Record<string, unknown>, pmMap)
    );

    const txByPurchaseMap = new Map<string, string>();
    const transactions: FinancialTransaction[] = txRows.map((tr) => {
      if (tr.purchase_id && !tr.estornado) {
        txByPurchaseMap.set(String(tr.purchase_id), String(tr.id));
      }
      return mapTransactionRow(tr as Record<string, unknown>, orderMap, customerMap, vehicleMap, pmMap);
    });

    const purchases: PurchaseRecord[] = purchaseRows.map((pr) =>
      mapPurchaseRow(pr as Record<string, unknown>, orderMap, pmMap, txByPurchaseMap)
    );

    const employees: Employee[] = employeeRows.map((er) =>
      mapEmployeeRow(er as Record<string, unknown>, normalizePermissions)
    );

    return {
      workshopOpen,
      settings,
      orders,
      budgets,
      slots,
      customers,
      services,
      serviceCategories,
      transactions,
      purchases,
      paymentMethods,
      recurringExpenses,
      employees,
      showcaseTitle,
      showcaseSubtitle,
      highlights,
      showcaseItems,
      siteContent,
    };
  },

  async hasAnyEmployee(): Promise<boolean> {
    if (!isSupabaseConfigured) return true;
    const sb = getSupabaseClient();
    const res = await sb.rpc('has_any_employee');
    if (res.error) return true;
    return Boolean(res.data);
  },

  async bootstrapFirstAdmin(payload: {
    nome: string;
    email: string;
    telefone?: string;
    password: string;
  }): Promise<{ ok: boolean; error?: string; employee?: Employee }> {
    try {
      const sb = getSupabaseClient();
      const email = formatarLoginCorporativo(payload.email);
      const password = payload.password.trim();
      if (!payload.nome.trim() || !email || password.length < 6) {
        return {
          ok: false,
          error: 'Informe nome, usuário válido e senha com pelo menos 6 caracteres.',
        };
      }

      const signUpRes = await sb.auth.signUp({ email, password });
      if (signUpRes.error) {
        if (signUpRes.error.message.toLowerCase().includes('already registered')) {
          const signInRes = await sb.auth.signInWithPassword({ email, password });
          if (signInRes.error) {
            return { ok: false, error: signInRes.error.message };
          }
        } else {
          return { ok: false, error: signUpRes.error.message };
        }
      }

      if (!sb.auth.getSession || !(await sb.auth.getSession()).data.session) {
        const signInRes = await sb.auth.signInWithPassword({ email, password });
        if (signInRes.error) {
          return {
            ok: false,
            error:
              'Conta criada no Supabase Auth, mas requer confirmação de e-mail antes de concluir. Confirme o e-mail ou desative "Confirm email" no painel Auth do Supabase.',
          };
        }
      }

      const bootRes = await sb.rpc('bootstrap_first_admin', {
        p_nome: payload.nome.trim(),
        p_email: email,
        p_telefone: payload.telefone?.trim() || '',
      });
      if (bootRes.error) {
        return { ok: false, error: bootRes.error.message };
      }

      const emp = await this.getCurrentSessionEmployee();
      return { ok: true, employee: emp || undefined };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erro ao cadastrar Administrador Master.' };
    }
  },

  async isAuthenticated(): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    const emp = await this.getCurrentSessionEmployee();
    return Boolean(emp && emp.status === 'Ativo');
  },

  async getCurrentSessionEmployee(): Promise<Employee | null> {
    if (!isSupabaseConfigured) return null;
    const sb = getSupabaseClient();
    const row = await getCurrentEmployeeRow(sb);
    if (!row) return null;
    const emp = mapEmployeeRow(row, normalizePermissions);
    if (isHiddenSupportAccount(emp)) {
      return {
        ...emp,
        cargo: 'Administrador / Chefe',
        permissoes: cloneFullAdminPermissions(),
      };
    }
    return emp;
  },

  async authenticateAdmin(
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; employee?: Employee }> {
    const p = password.trim();
    if (!email.trim() || !p) {
      return { ok: false, error: 'Informe seu usuário e senha de acesso.' };
    }

    let e = '';
    try {
      e = formatarLoginCorporativo(email);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Usuário inválido.',
      };
    }

    try {
      const sb = getSupabaseClient();
      const { data, error } = await sb.auth.signInWithPassword({ email: e, password: p });
      if (error || !data.user) {
        return { ok: false, error: 'Usuário ou senha inválidos.' };
      }

      const empRes = await sb
        .from('employees')
        .select('*')
        .eq('auth_user_id', data.user.id)
        .maybeSingle();

      if (empRes.error || !empRes.data) {
        await sb.auth.signOut();
        return {
          ok: false,
          error: 'Usuário autenticado, mas sem cadastro ativo na tabela de funcionários.',
        };
      }

      const mapped = mapEmployeeRow(empRes.data as Record<string, unknown>, normalizePermissions);
      const emp: Employee = isHiddenSupportAccount(mapped)
        ? {
            ...mapped,
            cargo: 'Administrador / Chefe',
            permissoes: cloneFullAdminPermissions(),
          }
        : mapped;
      if (emp.status !== 'Ativo') {
        await sb.auth.signOut();
        return {
          ok: false,
          error: 'Este colaborador está Inativo no momento. Procure o Administrador.',
        };
      }

      return { ok: true, employee: emp };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao conectar com o Supabase.',
      };
    }
  },

  async logoutAdmin(): Promise<void> {
    if (!isSupabaseConfigured) return;
    const sb = getSupabaseClient();
    await sb.auth.signOut();
  },

  async upsertEmployee(
    payload: Omit<Employee, 'id' | 'permissoes' | 'criadoEm'> & {
      id?: string;
      permissoes?: UserPermissions;
      criadoEm?: string;
    }
  ): Promise<{ state: WorkshopState; saved: Employee }> {
    const sb = getSupabaseClient();
    const cleanNome = payload.nome.trim();
    if (!cleanNome || !payload.email.trim()) {
      throw new Error('Informe o nome completo e o usuário de acesso do funcionário.');
    }
    const cleanEmail = formatarLoginCorporativo(payload.email);

    const resolvedRole: EmployeeRole = EMPLOYEE_ROLES.includes(payload.cargo)
      ? payload.cargo
      : 'Auxiliar';

    const resolvedPerms =
      resolvedRole === 'Administrador / Chefe'
        ? cloneFullAdminPermissions()
        : normalizePermissions(
            payload.permissoes ?? getDefaultPermissionsForRole(resolvedRole),
            resolvedRole
          );

    const isEditing = Boolean(payload.id);
    const existingRes = payload.id
      ? await sb.from('employees').select('*').eq('id', payload.id).maybeSingle()
      : await sb.from('employees').select('*').ilike('email', cleanEmail).maybeSingle();
    const existing = assertSupabaseOk(existingRes, 'Erro ao verificar funcionário');

    if (isEditing && !existing) {
      throw new Error('Funcionário não encontrado para edição.');
    }

    if (
      (existing &&
        isHiddenSupportAccount({
          email: String(existing.email ?? ''),
          nome: String(existing.nome ?? ''),
        })) ||
      cleanEmail === HIDDEN_SUPPORT_EMAIL
    ) {
      throw new Error('Esta conta de suporte é protegida e não pode ser alterada pela interface.');
    }

    if (existing && cleanEmail !== String(existing.email || '').trim().toLowerCase()) {
      const dupEmailRes = await sb
        .from('employees')
        .select('id')
        .ilike('email', cleanEmail)
        .neq('id', existing.id)
        .maybeSingle();
      const dupEmail = assertSupabaseOk(dupEmailRes, 'Erro ao validar usuário do funcionário');
      if (dupEmail) {
        throw new Error('Já existe outro colaborador cadastrado com este usuário de acesso.');
      }
    }

    if (
      existing &&
      existing.cargo === 'Administrador / Chefe' &&
      (resolvedRole !== 'Administrador / Chefe' || payload.status === 'Inativo')
    ) {
      const adminsRes = await sb
        .from('employees')
        .select('id, email, nome')
        .eq('cargo', 'Administrador / Chefe')
        .eq('status', 'Ativo')
        .neq('id', existing.id);
      const otherAdmins = (
        assertSupabaseOk(adminsRes, 'Erro ao verificar administradores ativos') || []
      ).filter(
        (adm) =>
          !isHiddenSupportAccount({
            email: String(adm.email ?? ''),
            nome: String(adm.nome ?? ''),
          })
      );
      if (otherAdmins.length === 0) {
        throw new Error(
          'Mantenha pelo menos um Administrador / Chefe ativo para não perder o acesso administrativo.'
        );
      }
    }

    const baseEditableFields = {
      nome: cleanNome,
      cargo: resolvedRole,
      email: cleanEmail,
      telefone: payload.telefone.trim(),
      status: payload.status === 'Inativo' ? 'Inativo' : 'Ativo',
      permissoes: resolvedPerms,
    };

    let savedRow: Record<string, unknown>;

    if (isEditing && existing) {
      // Edição de funcionário existente: NUNCA altera ou sobrescreve auth_user_id.
      const updRes = await sb
        .from('employees')
        .update(baseEditableFields)
        .eq('id', existing.id)
        .select('*')
        .single();
      savedRow = assertSupabaseOk(updRes, 'Erro ao atualizar funcionário') as Record<string, unknown>;
    } else if (existing) {
      // Usuário já sincronizado (ex.: criado antes no Supabase Auth via on_auth_user_created_employee):
      // atualiza dados operacionais preservando o auth_user_id já vinculado.
      const updRes = await sb
        .from('employees')
        .update(baseEditableFields)
        .eq('id', existing.id)
        .select('*')
        .single();
      savedRow = assertSupabaseOk(updRes, 'Erro ao vincular dados do funcionário') as Record<string, unknown>;
    } else {
      const rawPassword = payload.senhaProvisoria?.trim();
      let confirmedAuthUserId: string | null = null;

      if (rawPassword) {
        if (rawPassword.length < 6) {
          throw new Error('A senha provisória deve ter pelo menos 6 caracteres.');
        }

        const ephemeral = createEphemeralSupabaseClient();
        if (!ephemeral) {
          throw new Error('Cliente de autenticação indisponível para criar acesso com senha.');
        }

        const signUpRes = await ephemeral.auth.signUp({
          email: cleanEmail,
          password: rawPassword,
          options: {
            data: {
              full_name: cleanNome,
              nome: cleanNome,
              cargo: resolvedRole,
            },
          },
        });

        const signUpErrCode =
          ((signUpRes.error as { code?: string } | null)?.code || '').toLowerCase();
        const signUpErrMsg = signUpRes.error?.message?.toLowerCase() || '';
        const isSignupDisabled =
          signUpErrCode === 'signup_disabled' ||
          signUpErrMsg.includes('signups not allowed') ||
          signUpErrMsg.includes('signup is disabled') ||
          signUpErrMsg.includes('user signups are disabled') ||
          signUpErrMsg.includes('email signups are disabled') ||
          signUpErrMsg.includes('cadastro desativado');

        if (isSignupDisabled) {
          throw new AuthSignupDisabledError();
        }

        const isAlreadyRegisteredErr =
          signUpErrMsg.includes('already registered') ||
          signUpErrMsg.includes('user_already_exists') ||
          signUpErrMsg.includes('already exists');
        const identities = signUpRes.data?.user?.identities;
        const isObfuscatedExistingUser = Array.isArray(identities) && identities.length === 0;

        if (isAlreadyRegisteredErr || isObfuscatedExistingUser) {
          // Reconsulta caso o trigger tenha sincronizado o registro no momento do Auth
          const retryByEmail = await sb
            .from('employees')
            .select('*')
            .ilike('email', cleanEmail)
            .maybeSingle();
          const syncedExisting = assertSupabaseOk(retryByEmail, 'Erro ao verificar vínculo por e-mail');

          if (syncedExisting) {
            const updSynced = await sb
              .from('employees')
              .update(baseEditableFields)
              .eq('id', syncedExisting.id)
              .select('*')
              .single();
            savedRow = assertSupabaseOk(
              updSynced,
              'Erro ao atualizar funcionário existente'
            ) as Record<string, unknown>;
            const state = await this.loadState();
            return { state, saved: mapEmployeeRow(savedRow, normalizePermissions) };
          }

          throw new Error(
            'Este e-mail já existe no Supabase Auth (Authentication → Users), mas ainda não está em Equipe. Crie ou confirme o usuário por lá para sincronizar automaticamente e edite as permissões aqui.'
          );
        }

        if (signUpRes.error) {
          if (
            signUpErrCode === 'email_address_invalid' ||
            signUpErrMsg.includes('is invalid')
          ) {
            throw new Error(
              'E-mail inválido ou bloqueado pelo servidor. Utilize um endereço de e-mail real e válido.'
            );
          }
          throw new Error(signUpRes.error.message || 'Erro ao criar login no Supabase Auth.');
        }

        if (signUpRes.data?.user?.id) {
          confirmedAuthUserId = signUpRes.data.user.id;
        }
      }

      // Se o trigger on_auth_user_created_employee já inseriu a linha durante o signUp,
      // localiza por auth_user_id ou email e atualiza com nome, telefone, cargo, status e permissões.
      let triggeredRow: Record<string, unknown> | null = null;
      if (confirmedAuthUserId) {
        const byAuthRes = await sb
          .from('employees')
          .select('*')
          .eq('auth_user_id', confirmedAuthUserId)
          .maybeSingle();
        triggeredRow = assertSupabaseOk(
          byAuthRes,
          'Erro ao verificar sincronização do Auth'
        ) as Record<string, unknown> | null;
      }
      if (!triggeredRow) {
        const byEmailRes = await sb
          .from('employees')
          .select('*')
          .ilike('email', cleanEmail)
          .maybeSingle();
        triggeredRow = assertSupabaseOk(
          byEmailRes,
          'Erro ao verificar registro do colaborador'
        ) as Record<string, unknown> | null;
      }

      if (triggeredRow) {
        const updTriggered = await sb
          .from('employees')
          .update(baseEditableFields)
          .eq('id', String(triggeredRow.id))
          .select('*')
          .single();
        savedRow = assertSupabaseOk(
          updTriggered,
          'Erro ao complementar dados do funcionário sincronizado'
        ) as Record<string, unknown>;
      } else if (confirmedAuthUserId) {
        // Upsert por auth_user_id garante atualização sem conflito caso o trigger finalize em paralelo;
        // nunca inclui senha na tabela public.employees.
        const upsertPayload = {
          auth_user_id: confirmedAuthUserId,
          ...baseEditableFields,
          criado_em: payload.criadoEm || getTodaySP(),
        };
        const upsRes = await sb
          .from('employees')
          .upsert(upsertPayload, { onConflict: 'auth_user_id' })
          .select('*')
          .single();

        if (upsRes.error) {
          if (upsRes.error.code === '23505') {
            const raceRes = await sb
              .from('employees')
              .select('*')
              .ilike('email', cleanEmail)
              .maybeSingle();
            const raceRow = assertSupabaseOk(raceRes, 'Erro ao localizar colaborador sincronizado');
            if (raceRow) {
              const updRace = await sb
                .from('employees')
                .update(baseEditableFields)
                .eq('id', raceRow.id)
                .select('*')
                .single();
              savedRow = assertSupabaseOk(
                updRace,
                'Erro ao atualizar colaborador sincronizado'
              ) as Record<string, unknown>;
            } else {
              throw new Error('Já existe um funcionário cadastrado com este e-mail.');
            }
          } else if (upsRes.error.code === '23503') {
            throw new Error(
              'Não foi possível vincular o usuário ao Supabase Auth (employees_auth_user_id_fkey). Verifique se o usuário existe em Authentication → Users.'
            );
          } else {
            throw new Error(`Erro ao cadastrar funcionário: ${upsRes.error.message}`);
          }
        } else {
          savedRow = upsRes.data as Record<string, unknown>;
        }
      } else {
        // Pré-cadastro sem senha (auth_user_id: null)
        const insertPayload = {
          auth_user_id: null,
          ...baseEditableFields,
          criado_em: payload.criadoEm || getTodaySP(),
        };
        const insRes = await sb.from('employees').insert(insertPayload).select('*').single();
        savedRow = assertSupabaseOk(insRes, 'Erro ao cadastrar funcionário') as Record<string, unknown>;
      }
    }

    const state = await this.loadState();
    return { state, saved: mapEmployeeRow(savedRow, normalizePermissions) };
  },

  async updateEmployeePermissions(employeeId: string, permissoes: UserPermissions): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const empRes = await sb.from('employees').select('cargo, email, nome').eq('id', employeeId).single();
    const empRow = assertSupabaseSingle(empRes, 'Erro ao localizar funcionário');
    if (
      isHiddenSupportAccount({
        email: String(empRow.email ?? ''),
        nome: String(empRow.nome ?? ''),
      })
    ) {
      throw new Error('Esta conta de suporte é protegida e suas permissões não podem ser alteradas pela interface.');
    }
    const role = String(empRow.cargo) as EmployeeRole;
    const normalized = role === 'Administrador / Chefe' ? cloneFullAdminPermissions() : normalizePermissions(permissoes, role);

    const updRes = await sb.from('employees').update({ permissoes: normalized }).eq('id', employeeId);
    assertSupabaseOk(updRes, 'Erro ao atualizar permissões');
    return this.loadState();
  },

  async deleteEmployee(employeeId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const empRes = await sb.from('employees').select('id, cargo, status, email, nome').eq('id', employeeId).maybeSingle();
    const target = assertSupabaseOk(empRes, 'Erro ao localizar funcionário');

    if (
      target &&
      isHiddenSupportAccount({
        email: String(target.email ?? ''),
        nome: String(target.nome ?? ''),
      })
    ) {
      throw new Error('Esta conta de suporte é protegida e não pode ser excluída pela interface.');
    }

    if (target && target.cargo === 'Administrador / Chefe' && target.status === 'Ativo') {
      const othersRes = await sb
        .from('employees')
        .select('id, email, nome')
        .eq('cargo', 'Administrador / Chefe')
        .eq('status', 'Ativo')
        .neq('id', employeeId);
      const others = (assertSupabaseOk(othersRes, 'Erro ao verificar administradores') || []).filter(
        (adm) =>
          !isHiddenSupportAccount({
            email: String(adm.email ?? ''),
            nome: String(adm.nome ?? ''),
          })
      );
      if (others.length === 0) {
        throw new Error('Não é possível excluir o único Administrador / Chefe ativo do sistema.');
      }
    }

    const delRes = await sb.from('employees').delete().eq('id', employeeId);
    assertSupabaseOk(delRes, 'Erro ao excluir funcionário');
    return this.loadState();
  },

  async toggleWorkshopOpen(): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const current = await sb.from('workshop_settings').select('id, workshop_open').eq('id', 1).maybeSingle();
    const row = assertSupabaseOk(current, 'Erro ao consultar status da oficina');
    if (row) {
      const upd = await sb.from('workshop_settings').update({ workshop_open: !row.workshop_open }).eq('id', 1);
      assertSupabaseOk(upd, 'Erro ao alternar status da oficina');
    } else {
      const ins = await sb.from('workshop_settings').insert({
        id: 1,
        workshop_open: false,
        nome: EMPTY_WORKSHOP_SETTINGS.nome,
      });
      assertSupabaseOk(ins, 'Erro ao inicializar configurações da oficina');
    }
    return this.loadState();
  },

  async updateSettings(settings: WorkshopSettings): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const normalizedHours = normalizeOperatingHours(settings.horarioAbertura, settings.horarioFechamento);
    const payload = {
      id: 1,
      nome: settings.nome.trim() || EMPTY_WORKSHOP_SETTINGS.nome,
      subtitulo: settings.subtitulo.trim(),
      cnpj: settings.cnpj.trim(),
      telefone: settings.telefone.trim(),
      email: settings.email.trim(),
      cep: settings.cep.trim(),
      endereco: settings.endereco.trim(),
      numero: settings.numero.trim(),
      uf: settings.uf.trim().toUpperCase().slice(0, 2),
      instagram: settings.instagram.trim(),
      validade_orcamento_dias: Math.max(1, Math.round(Number(settings.validadeOrcamentoDias) || 7)),
      horario_abertura: normalizedHours.abertura,
      horario_fechamento: normalizedHours.fechamento,
      marca_dagua_ativa: Boolean(settings.marcaDaguaAtiva),
      marca_dagua_texto: settings.marcaDaguaTexto.trim(),
      marca_dagua_imagem_url: settings.marcaDaguaImagemUrl || null,
      garantia_texto: settings.garantiaTexto.trim(),
      logo_url: settings.logoUrl || null,
    };
    const res = await sb.from('workshop_settings').upsert(payload, { onConflict: 'id' });
    assertSupabaseOk(res, 'Erro ao salvar configurações');
    return this.loadState();
  },

  async updateHighlights(highlights: StructureHighlight[]): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const del = await sb.from('structure_highlights').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    assertSupabaseOk(del, 'Erro ao atualizar diferenciais');
    if (highlights.length > 0) {
      const ins = await sb.from('structure_highlights').insert(
        highlights.map((h, idx) => ({
          ...(isUuid(h.id) ? { id: h.id } : {}),
          titulo: h.titulo,
          descricao: h.descricao,
          icone: h.icone,
          ordem: idx,
        }))
      );
      assertSupabaseOk(ins, 'Erro ao gravar diferenciais');
    }
    return this.loadState();
  },

  async updateShowcaseItems(showcaseItems: ShowcaseServiceItem[]): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const del = await sb.from('showcase_items').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    assertSupabaseOk(del, 'Erro ao atualizar itens da vitrine');
    if (showcaseItems.length > 0) {
      const rowsWithExtras = showcaseItems.map((item, idx) => ({
        ...(isUuid(item.id) ? { id: item.id } : {}),
        titulo: item.titulo,
        descricao: item.descricao,
        imagem_url: item.imagemUrl,
        badge: item.badge || null,
        servico_relacionado: item.servicoRelacionado || null,
        destaque_acao: item.destaqueAcao || null,
        preco:
          item.preco !== undefined && item.preco !== null && Number.isFinite(Number(item.preco)) && Number(item.preco) > 0
            ? Number(item.preco)
            : null,
        ativo: item.ativo === undefined ? true : Boolean(item.ativo),
        ordem: idx,
      }));
      const ins = await sb.from('showcase_items').insert(rowsWithExtras);
      if (ins.error) {
        const msg = ins.error.message.toLowerCase();
        if (msg.includes('ativo') || msg.includes('preco') || msg.includes('schema cache')) {
          throw new Error(
            'Execute a migração SQL mais recente (site_content e colunas ativo/preco da vitrine) no Supabase SQL Editor para salvar estes campos.'
          );
        }
        assertSupabaseOk(ins, 'Erro ao gravar itens da vitrine');
      }
    }
    return this.loadState();
  },

  async updateSiteContent(siteContent: SiteContentConfig): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const payload = {
      id: 'main',
      hero_kicker: siteContent.heroKicker.trim(),
      hero_title: siteContent.heroTitle.trim(),
      hero_subtitle: siteContent.heroSubtitle.trim(),
      hero_metrics: siteContent.heroMetrics.slice(0, 3).map((m) => ({
        label: m.label.trim(),
        value: m.value.trim(),
        sublabel: m.sublabel.trim(),
      })),
      service_cards: siteContent.serviceCards.map((c, idx) => ({
        id: c.id || `srv-card-${idx + 1}`,
        codigo: c.codigo.trim() || `${String(idx + 1).padStart(2, '0')}.`,
        titulo: c.titulo.trim(),
        specs: c.specs.trim(),
        descricao: c.descricao.trim(),
        icone: c.icone || 'wrench',
        ativo: Boolean(c.ativo),
        preSelecionarAgendamento: Boolean(c.preSelecionarAgendamento),
        servicoRelacionado: c.servicoRelacionado?.trim() || '',
        destaque: Boolean(c.destaque),
      })),
      whatsapp_oficial: siteContent.whatsappOficial.trim(),
      endereco_br101: siteContent.enderecoBr101.trim(),
      horario_atendimento: siteContent.horarioAtendimento.trim(),
      showcase_title: siteContent.showcaseTitle.trim(),
      showcase_subtitle: siteContent.showcaseSubtitle.trim(),
    };
    const res = await sb.from('site_content').upsert(payload, { onConflict: 'id' });
    if (res.error) {
      const msg = res.error.message.toLowerCase();
      if (msg.includes('site_content') || msg.includes('schema cache')) {
        throw new Error(
          'A tabela public.site_content ainda não foi criada no Supabase. Execute a migração SQL no SQL Editor do Supabase.'
        );
      }
      assertSupabaseOk(res, 'Erro ao salvar conteúdo dinâmico do portal');
    }
    return this.loadState();
  },

  async fetchPublicPortalContent(currentSettings?: WorkshopSettings): Promise<{
    siteContent: SiteContentConfig;
    showcaseItems: ShowcaseServiceItem[];
    highlights: StructureHighlight[];
    showcaseTitle: string;
    showcaseSubtitle: string;
  }> {
    const sb = getSupabaseClient();
    const [settingsRes, siteContentRes, showcaseRes, highlightsRes] = await Promise.all([
      currentSettings
        ? Promise.resolve({ data: null, error: null })
        : sb.from('workshop_settings').select('*').eq('id', 1).maybeSingle(),
      sb.from('site_content').select('*').eq('id', 'main').maybeSingle(),
      sb.from('showcase_items').select('*').order('ordem', { ascending: true }),
      sb.from('structure_highlights').select('*').order('ordem', { ascending: true }),
    ]);

    const rawSettingsRow = settingsRes.data as Record<string, unknown> | null;
    const resolvedSettings = currentSettings || mapSettingsRow(rawSettingsRow);
    const legacyTitle = rawSettingsRow ? String(rawSettingsRow.showcase_title ?? '') : '';
    const legacySubtitle = rawSettingsRow ? String(rawSettingsRow.showcase_subtitle ?? '') : '';

    const siteContentRow =
      siteContentRes.error
        ? null
        : (siteContentRes.data as Record<string, unknown> | null);

    const siteContent = mapSiteContentRow(
      siteContentRow,
      resolvedSettings,
      legacyTitle,
      legacySubtitle
    );
    const showcaseItems = (showcaseRes.data || []).map((r) =>
      mapShowcaseItemRow(r as Record<string, unknown>)
    );
    const highlights = (highlightsRes.data || []).map((r) =>
      mapHighlightRow(r as Record<string, unknown>)
    );

    return {
      siteContent,
      showcaseItems,
      highlights,
      showcaseTitle: siteContent.showcaseTitle,
      showcaseSubtitle: siteContent.showcaseSubtitle,
    };
  },

  async updateShowcaseConfig(payload: {
    showcaseTitle: string;
    showcaseSubtitle: string;
    highlights: StructureHighlight[];
    showcaseItems: ShowcaseServiceItem[];
    siteContent?: SiteContentConfig;
  }): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const existing = await sb.from('workshop_settings').select('id').eq('id', 1).maybeSingle();
    assertSupabaseOk(existing, 'Erro ao consultar configurações da vitrine');
    const titleToSave = payload.siteContent?.showcaseTitle ?? payload.showcaseTitle;
    const subtitleToSave = payload.siteContent?.showcaseSubtitle ?? payload.showcaseSubtitle;

    if (existing.data) {
      const upd = await sb
        .from('workshop_settings')
        .update({
          showcase_title: titleToSave,
          showcase_subtitle: subtitleToSave,
        })
        .eq('id', 1);
      assertSupabaseOk(upd, 'Erro ao atualizar cabeçalho da vitrine');
    } else {
      const ins = await sb.from('workshop_settings').insert({
        id: 1,
        nome: EMPTY_WORKSHOP_SETTINGS.nome,
        showcase_title: titleToSave,
        showcase_subtitle: subtitleToSave,
      });
      assertSupabaseOk(ins, 'Erro ao salvar cabeçalho da vitrine');
    }
    if (payload.siteContent) {
      await this.updateSiteContent(payload.siteContent);
    }
    await this.updateHighlights(payload.highlights);
    return this.updateShowcaseItems(payload.showcaseItems);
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
    const sb = getSupabaseClient();
    const today = getTodaySP();
    const { customerId, vehicleId, pin } = await ensureCustomerAndVehicle(
      sb,
      { ...payload, nome: payload.cliente },
      today
    );
    const nextNumber = await computeNextNumber(sb, 'service_orders');
    const empRow = await getCurrentEmployeeRow(sb);

    const insRes = await sb
      .from('service_orders')
      .insert({
        number: nextNumber,
        customer_id: customerId,
        vehicle_id: vehicleId,
        responsible_employee_id: empRow ? String(empRow.id) : null,
        km: payload.km.trim() || '-',
        pin,
        data_entrada: today,
        previsao_entrega: addDaysISO(today, 1),
        previsao_texto: 'a definir',
        status: payload.status || 'Aguardando Avaliação',
        descricao: payload.descricao.trim(),
        nota_progresso: 'Ordem de Serviço aberta pela equipe da oficina.',
        informacoes_veiculo: payload.informacoesVeiculo?.trim() || null,
      })
      .select('id')
      .single();

    const createdRow = assertSupabaseSingle(insRes, 'Erro ao criar Ordem de Serviço');
    const osId = String(createdRow.id);

    if (payload.valorInicial && payload.valorInicial > 0) {
      await syncOrderItems(sb, osId, [], [
        { id: '', desc: payload.descricao.trim(), qtd: 1, unit: payload.valorInicial, concluido: false },
      ]);
    }

    const state = await this.loadState();
    const created = state.orders.find((o) => o.id === osId)!;
    return { state, created };
  },

  async updateServiceOrder(updated: ServiceOrder): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const { customerId, vehicleId, pin } = await ensureCustomerAndVehicle(
      sb,
      {
        nome: updated.cliente,
        whatsapp: updated.whatsapp,
        cpfCnpj: updated.cpfCnpj,
        pin: updated.pin,
        placa: updated.placa,
        modelo: updated.modelo,
        ano: updated.ano,
        cor: updated.cor,
      },
      updated.dataEntrada || getTodaySP()
    );

    const resolvedDataEntrega =
      updated.status === 'Entregue' ? updated.dataEntrega || getTodaySP() : updated.dataEntrega || null;

    const updRes = await sb
      .from('service_orders')
      .update({
        customer_id: customerId,
        vehicle_id: vehicleId,
        km: updated.km,
        pin: updated.pin || pin,
        data_entrada: updated.dataEntrada,
        previsao_entrega: updated.previsaoEntrega,
        data_entrega: resolvedDataEntrega,
        previsao_texto: updated.previsaoTexto,
        status: updated.status,
        descricao: updated.descricao,
        nota_progresso: updated.notaProgresso,
        informacoes_veiculo: updated.informacoesVeiculo?.trim() || null,
        lancado_no_caixa: Boolean(updated.lancadoNoCaixa),
      })
      .eq('id', updated.id);
    assertSupabaseOk(updRes, 'Erro ao atualizar Ordem de Serviço');

    await syncOrderItems(sb, updated.id, updated.pecas || [], updated.mao || []);
    return this.loadState();
  },

  async updateOsStage(osId: string, nextStatus: OsStage): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const payload: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'Entregue') {
      payload.data_entrega = getTodaySP();
    }
    const updRes = await sb.from('service_orders').update(payload).eq('id', osId);
    assertSupabaseOk(updRes, 'Erro ao alterar etapa da OS');
    return this.loadState();
  },

  async toggleOsChecklistItem(osId: string, itemId: string, concluido?: boolean): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    let nextVal = concluido;
    if (nextVal === undefined) {
      const cur = await sb.from('service_order_items').select('concluido').eq('id', itemId).single();
      const row = assertSupabaseSingle(cur, 'Erro ao consultar item do checklist');
      nextVal = !Boolean(row.concluido);
    }
    const upd = await sb
      .from('service_order_items')
      .update({ concluido: nextVal })
      .eq('id', itemId)
      .eq('service_order_id', osId);
    assertSupabaseOk(upd, 'Erro ao atualizar checklist da OS');
    return this.loadState();
  },

  async deleteServiceOrder(osId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const delRes = await sb.from('service_orders').delete().eq('id', osId);
    assertSupabaseOk(delRes, 'Erro ao excluir Ordem de Serviço');
    return this.loadState();
  },

  async upsertBudget(
    payload: Omit<Orcamento, 'id' | 'number'> & { id?: string; number?: string }
  ): Promise<{ state: WorkshopState; saved: Orcamento }> {
    const sb = getSupabaseClient();
    const dataCriacao = payload.dataCriacao || getTodaySP();
    const { customerId, vehicleId, pin } = await ensureCustomerAndVehicle(
      sb,
      {
        nome: payload.cliente,
        whatsapp: payload.whatsapp,
        cpfCnpj: payload.cpfCnpj,
        pin: payload.pin,
        placa: payload.placa,
        modelo: payload.modelo,
        ano: payload.ano,
        cor: payload.cor,
      },
      dataCriacao
    );

    const validadeDias = Math.max(1, Math.round(Number(payload.validadeDias) || 7));
    const dataValidade = payload.dataValidade || addDaysISO(dataCriacao, validadeDias);
    const empRow = await getCurrentEmployeeRow(sb);

    const rowData = {
      customer_id: customerId,
      vehicle_id: vehicleId,
      created_by_employee_id: empRow ? String(empRow.id) : null,
      km: payload.km?.trim() || '',
      pin: payload.pin || pin,
      data_criacao: dataCriacao,
      validade_dias: validadeDias,
      data_validade: dataValidade,
      status: payload.status || 'Aberto / Enviado',
      descricao: payload.descricao.trim(),
      observacoes: payload.observacoes?.trim() || null,
      informacoes_veiculo: payload.informacoesVeiculo?.trim() || null,
    };

    let budgetId: string;
    if (payload.id && isUuid(payload.id)) {
      const updRes = await sb.from('budgets').update(rowData).eq('id', payload.id).select('id').single();
      const row = assertSupabaseSingle(updRes, 'Erro ao atualizar orçamento');
      budgetId = String(row.id);
    } else {
      const nextNum = payload.number || (await computeNextNumber(sb, 'budgets'));
      const insRes = await sb
        .from('budgets')
        .insert({ ...rowData, number: nextNum })
        .select('id')
        .single();
      const row = assertSupabaseSingle(insRes, 'Erro ao criar orçamento');
      budgetId = String(row.id);
    }

    await syncBudgetItems(sb, budgetId, payload.pecas || [], payload.mao || []);
    const state = await this.loadState();
    const saved = (state.budgets || []).find((b) => b.id === budgetId)!;
    return { state, saved };
  },

  async updateBudgetStatus(budgetId: string, status: BudgetStatus): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const upd = await sb.from('budgets').update({ status }).eq('id', budgetId);
    assertSupabaseOk(upd, 'Erro ao atualizar status do orçamento');
    return this.loadState();
  },

  async deleteBudget(budgetId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const del = await sb.from('budgets').delete().eq('id', budgetId);
    assertSupabaseOk(del, 'Erro ao excluir orçamento');
    return this.loadState();
  },

  async convertBudgetToOs(
    budgetId: string
  ): Promise<{ state: WorkshopState; order: ServiceOrder; alreadyConverted: boolean }> {
    const sb = getSupabaseClient();
    const existingOsRes = await sb
      .from('service_orders')
      .select('id')
      .eq('budget_id', budgetId)
      .limit(1)
      .maybeSingle();
    const existingOs = assertSupabaseOk(existingOsRes, 'Erro ao verificar conversão do orçamento');

    if (existingOs) {
      const state = await this.loadState();
      const order = state.orders.find((o) => o.id === String(existingOs.id))!;
      return { state, order, alreadyConverted: true };
    }

    const budgetRes = await sb.from('budgets').select('*').eq('id', budgetId).single();
    const budget = assertSupabaseSingle(budgetRes, 'Orçamento não encontrado');
    const itemsRes = await sb.from('budget_items').select('*').eq('budget_id', budgetId);
    const items = (assertSupabaseOk(itemsRes, 'Erro ao carregar itens do orçamento') || []).map((r) =>
      mapBudgetItemRow(r as Record<string, unknown>)
    );

    const nextNum = await computeNextNumber(sb, 'service_orders');
    const today = getTodaySP();
    const empRow = await getCurrentEmployeeRow(sb);

    const insOs = await sb
      .from('service_orders')
      .insert({
        number: nextNum,
        customer_id: budget.customer_id,
        vehicle_id: budget.vehicle_id,
        budget_id: budgetId,
        responsible_employee_id: empRow ? String(empRow.id) : null,
        km: budget.km || '-',
        pin: budget.pin || '0000',
        data_entrada: today,
        previsao_entrega: addDaysISO(today, 1),
        previsao_texto: 'a definir',
        status: 'Aprovado',
        descricao: budget.descricao,
        nota_progresso: `Convertido do Orçamento #${budget.number}.`,
        informacoes_veiculo: budget.informacoes_veiculo,
      })
      .select('id')
      .single();

    const createdOs = assertSupabaseSingle(insOs, 'Erro ao converter orçamento em OS');
    const osId = String(createdOs.id);

    await syncOrderItems(
      sb,
      osId,
      items.filter((i) => i.tipo === 'peca'),
      items.filter((i) => i.tipo === 'mao')
    );

    const updBudget = await sb.from('budgets').update({ status: 'Convertido em OS' }).eq('id', budgetId);
    assertSupabaseOk(updBudget, 'Erro ao marcar orçamento como convertido');

    const state = await this.loadState();
    const order = state.orders.find((o) => o.id === osId)!;
    return { state, order, alreadyConverted: false };
  },

  async launchOrderToCashier(
    os: ServiceOrder,
    formaPagamento = 'Pix',
    statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar' = 'Pago / Efetivado',
    options?: Omit<CashierSettlementOptions, 'formaPagamento' | 'statusPagamento'>
  ): Promise<{ state: WorkshopState; action: 'created' | 'updated' }> {
    const sb = getSupabaseClient();
    const grossTotal =
      os.pecas.reduce((s, p) => s + p.qtd * p.unit, 0) +
      os.mao.reduce((s, m) => s + m.qtd * m.unit, 0);

    const pmId = await resolvePaymentMethodId(sb, formaPagamento);
    let feePercent = options?.taxaPercentual;
    if (feePercent === undefined && pmId) {
      const pmRes = await sb.from('payment_methods').select('taxa_percentual').eq('id', pmId).single();
      feePercent = Number(pmRes.data?.taxa_percentual) || 0;
    }

    const calc = calculateSettlementAmounts({
      valorBruto: grossTotal,
      descontoTipo: options?.descontoTipo,
      descontoValor: options?.descontoValor,
      taxaPercentual: feePercent ?? 0,
    });

    const existingRes = await sb
      .from('financial_transactions')
      .select('id, status_pagamento')
      .eq('service_order_id', os.id)
      .eq('estornado', false)
      .eq('tipo', 'Receita')
      .limit(1)
      .maybeSingle();
    const existingTx = assertSupabaseOk(existingRes, 'Erro ao verificar lançamento no caixa');

    const empRow = await getCurrentEmployeeRow(sb);
    const osRowRes = await sb
      .from('service_orders')
      .select('customer_id, vehicle_id')
      .eq('id', os.id)
      .single();
    const osRow = assertSupabaseSingle(osRowRes, 'Erro ao consultar dados da OS');

    const txData = {
      service_order_id: os.id,
      customer_id: osRow.customer_id,
      vehicle_id: osRow.vehicle_id,
      payment_method_id: pmId,
      employee_id: empRow ? String(empRow.id) : null,
      data_lancamento: getTodaySP(),
      descricao: `OS #${os.number} — ${os.modelo} (${os.placa})`,
      categoria: 'Serviço / Ordem de Serviço',
      status_pagamento: statusPagamento,
      tipo: 'Receita' as const,
      valor: calc.subtotalPosDesconto,
      valor_bruto: calc.valorBruto,
      desconto_tipo: calc.descontoTipo,
      desconto_valor: calc.descontoValor,
      valor_desconto: calc.valorDesconto,
      taxa_percentual: calc.taxaPercentual,
      valor_taxa: calc.valorTaxa,
      valor_liquido: calc.valorLiquido,
    };

    let action: 'created' | 'updated' = 'created';
    if (existingTx) {
      action = 'updated';
      const upd = await sb.from('financial_transactions').update(txData).eq('id', existingTx.id);
      assertSupabaseOk(upd, 'Erro ao atualizar lançamento no caixa');
    } else {
      const ins = await sb.from('financial_transactions').insert(txData);
      assertSupabaseOk(ins, 'Erro ao lançar OS no caixa');
    }

    const updOs = await sb.from('service_orders').update({ lancado_no_caixa: true }).eq('id', os.id);
    assertSupabaseOk(updOs, 'Erro ao marcar OS como lançada no caixa');

    const state = await this.loadState();
    return { state, action };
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
    const sb = getSupabaseClient();
    const cleanNome = sanitizePortalText(payload.nome, 100);
    const cleanWhatsapp = sanitizePortalText(payload.whatsapp, 20);
    const cleanDigits = normalizeDigits(cleanWhatsapp);
    const cleanPlate = normalizePlateForDB(payload.placa);
    const cleanModelo = sanitizePortalText(normalizeVehicleModel(payload.modelo), 80);
    const cleanServico = sanitizePortalText(payload.servico, 120);
    const cleanPin = String(payload.pin || '').replace(/\D/g, '').slice(0, 4);
    const cleanInfo = payload.informacoesVeiculo
      ? sanitizePortalMultilineText(payload.informacoesVeiculo, 400)
      : '';

    if (
      cleanNome.length < 3 ||
      cleanDigits.length < 10 ||
      cleanDigits.length > 13 ||
      !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(cleanPlate) ||
      cleanModelo.length < 2 ||
      cleanServico.length < 2 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(payload.dataISO) ||
      !/^\d{2}:\d{2}$/.test(payload.horario) ||
      !/^\d{4}$/.test(cleanPin)
    ) {
      throw new Error(
        'Dados inválidos para agendamento. Verifique nome, WhatsApp, placa e PIN de 4 dígitos.'
      );
    }

    const res = await sb.rpc('book_from_portal', {
      p_nome: cleanNome,
      p_whatsapp: cleanWhatsapp,
      p_placa: cleanPlate,
      p_modelo: cleanModelo,
      p_servico: cleanServico,
      p_data_iso: payload.dataISO,
      p_horario: payload.horario,
      p_pin: cleanPin,
      p_informacoes_veiculo: cleanInfo || null,
    });
    if (res.error) {
      if (res.error.code === '23505') {
        throw new Error(
          'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.'
        );
      }
      throw new Error(
        sanitizePublicErrorMessage(
          res.error.message,
          'Não foi possível confirmar seu agendamento no momento. Verifique os dados ou tente novamente em instantes.'
        )
      );
    }
    const data = res.data as {
      order: ServiceOrder;
      slot: AgendaSlot;
    } | null;
    if (!data?.order || !data?.slot) {
      throw new Error('Não foi possível confirmar seu agendamento no momento. Tente novamente em instantes.');
    }
    const state = await this.loadState();
    return { state, order: data.order, slot: data.slot };
  },

  async getPublicAgendaAvailability(dateISO: string): Promise<AgendaSlot[]> {
    const sb = getSupabaseClient();
    const res = await sb.rpc('get_public_agenda_availability', { p_date: dateISO });
    if (!res.error) {
      const rows = (res.data as Record<string, unknown>[] | null) || [];
      return rows.map((r) => ({
        id: `avail-${String(r.date_iso)}-${String(r.time_slot).slice(0, 5)}`,
        dateISO: String(r.date_iso),
        time: String(r.time_slot).slice(0, 5),
        status: String(r.status) as AgendaSlot['status'],
      }));
    }

    const rangeRes = await sb.rpc('get_public_agenda_availability_range', {
      p_start_date: dateISO,
      p_end_date: dateISO,
    });
    if (!rangeRes.error) {
      const rows = (rangeRes.data as Record<string, unknown>[] | null) || [];
      return rows.map((r) => ({
        id: String(r.id),
        dateISO: String(r.date_iso),
        time: String(r.time_slot).slice(0, 5),
        status: String(r.status) as AgendaSlot['status'],
      }));
    }
    return [];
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
    const sb = getSupabaseClient();
    const cleanWhatsapp = sanitizePortalText(whatsapp, 20);
    const cleanDigits = normalizeDigits(cleanWhatsapp);
    const cleanPin = String(pin || '').replace(/\D/g, '').slice(0, 4);

    if (cleanDigits.length < 10 || cleanDigits.length > 13 || !/^\d{4}$/.test(cleanPin)) {
      return { valid: false, orders: [], upcomingSlots: [] };
    }

    const res = await sb.rpc('find_customer_tracking', {
      p_whatsapp: cleanWhatsapp,
      p_pin: cleanPin,
    });

    const isMissingRpc =
      res.error &&
      (res.error.code === 'PGRST202' ||
        /could not find the function/i.test(res.error.message || '') ||
        /schema cache/i.test(res.error.message || ''));

    if (isMissingRpc) {
      const legacyRes = await sb.rpc('lookup_service_order_by_whatsapp_pin', {
        p_whatsapp: cleanWhatsapp,
        p_pin: cleanPin,
      });

      if (!legacyRes.error) {
        const legacyOrder = legacyRes.data as ServiceOrder | null;
        const orders = legacyOrder ? [legacyOrder] : [];
        return {
          valid: orders.length > 0,
          customerName: orders[0]?.cliente,
          orders,
          upcomingSlots: [],
        };
      }

      throw new Error(
        sanitizePublicErrorMessage(
          legacyRes.error.message,
          'O serviço de consulta online está temporariamente indisponível. Tente novamente em instantes ou fale com a oficina.'
        )
      );
    }

    if (res.error) {
      throw new Error(
        sanitizePublicErrorMessage(
          res.error.message,
          'Não foi possível consultar seu veículo no momento. Tente novamente em instantes.'
        )
      );
    }

    const data = res.data as {
      orders: ServiceOrder[];
      upcomingSlots: AgendaSlot[];
    } | null;
    const orders = data?.orders || [];
    const upcomingSlots = data?.upcomingSlots || [];
    const valid = orders.length > 0 || upcomingSlots.length > 0;
    const customerName = orders[0]?.cliente || upcomingSlots[0]?.cliente;
    return { valid, customerName, orders, upcomingSlots };
  },

  async upsertAgendaSlot(slot: AgendaSlot): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    let customerId: string | null = null;
    let vehicleId: string | null = null;

    if (slot.status === 'ocupado' && (slot.cliente || slot.placa || slot.whatsapp)) {
      const linked = await ensureCustomerAndVehicle(
        sb,
        {
          nome: slot.cliente || 'Cliente',
          whatsapp: slot.whatsapp || '',
          pin: slot.pin,
          placa: slot.placa || 'SEM-PLACA',
          modelo: slot.modelo || 'Veículo',
        },
        slot.dateISO
      );
      customerId = linked.customerId;
      vehicleId = linked.vehicleId;
    }

    if (slot.status === 'ocupado') {
      const existingRes = await sb
        .from('agenda_slots')
        .select('id, status, agenda_status')
        .eq('date_iso', slot.dateISO)
        .eq('time_slot', slot.time)
        .maybeSingle();

      const existing = existingRes.data as
        | { id: string; status: string; agenda_status: string | null }
        | null;
      const isEditingSameRow = existing && isUuid(slot.id) && String(existing.id) === slot.id;
      const isActiveBooking =
        existing &&
        existing.status === 'ocupado' &&
        !['Cancelado', 'Falta'].includes(existing.agenda_status || 'Agendado');
      const isBlocked = existing && existing.status === 'bloqueado';

      if (existing && !isEditingSameRow && (isActiveBooking || isBlocked)) {
        throw new Error(
          isBlocked
            ? 'Este horário está bloqueado pela oficina. Por favor, escolha outro horário disponível.'
            : 'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.'
        );
      }
    }

    const rowData = {
      date_iso: slot.dateISO,
      time_slot: slot.time,
      status: slot.status,
      agenda_status: slot.agendaStatus || (slot.status === 'ocupado' ? 'Agendado' : null),
      origin: slot.origin || null,
      customer_id: customerId,
      vehicle_id: vehicleId,
      service_order_id: slot.osId && isUuid(slot.osId) ? slot.osId : null,
      servico_nome: slot.servico || null,
      informacoes_veiculo: slot.informacoesVeiculo || null,
      pin: slot.pin || null,
    };

    const res = await sb.from('agenda_slots').upsert(rowData, { onConflict: 'date_iso,time_slot' });
    if (res.error?.code === '23505') {
      throw new Error(
        'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.'
      );
    }
    assertSupabaseOk(res, 'Erro ao salvar horário na agenda');
    return this.loadState();
  },

  async upsertAgendaSlotsBatch(slots: AgendaSlot[]): Promise<WorkshopState> {
    for (const s of slots) {
      await this.upsertAgendaSlot(s);
    }
    return this.loadState();
  },

  async cancelAgendaSlot(slotId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const upd = await sb
      .from('agenda_slots')
      .update({
        status: 'livre',
        agenda_status: 'Cancelado',
        customer_id: null,
        vehicle_id: null,
        service_order_id: null,
        servico_nome: null,
        informacoes_veiculo: null,
        pin: null,
      })
      .eq('id', slotId);
    assertSupabaseOk(upd, 'Erro ao cancelar agendamento');
    return this.loadState();
  },

  async confirmSlotToOs(slotId: string): Promise<{ state: WorkshopState; order: ServiceOrder | null }> {
    const sb = getSupabaseClient();
    const slotRes = await sb.from('agenda_slots').select('*').eq('id', slotId).single();
    const slotRow = assertSupabaseSingle(slotRes, 'Agendamento não encontrado');

    if (slotRow.service_order_id) {
      await sb.from('agenda_slots').update({ agenda_status: 'Convertido em OS' }).eq('id', slotId);
      const state = await this.loadState();
      return { state, order: state.orders.find((o) => o.id === String(slotRow.service_order_id)) || null };
    }

    if (!slotRow.customer_id || !slotRow.vehicle_id) {
      return { state: await this.loadState(), order: null };
    }

    const nextNum = await computeNextNumber(sb, 'service_orders');
    const empRow = await getCurrentEmployeeRow(sb);
    const insOs = await sb
      .from('service_orders')
      .insert({
        number: nextNum,
        customer_id: slotRow.customer_id,
        vehicle_id: slotRow.vehicle_id,
        responsible_employee_id: empRow ? String(empRow.id) : null,
        km: '-',
        pin: slotRow.pin || '0000',
        data_entrada: slotRow.date_iso,
        previsao_entrega: slotRow.date_iso,
        previsao_texto: `${slotRow.date_iso} às ${String(slotRow.time_slot).slice(0, 5)}`,
        status: 'Aguardando Avaliação',
        descricao: slotRow.servico_nome || 'Atendimento agendado',
        nota_progresso: 'OS gerada a partir da Agenda.',
        informacoes_veiculo: slotRow.informacoes_veiculo,
      })
      .select('id')
      .single();

    const createdOs = assertSupabaseSingle(insOs, 'Erro ao converter agendamento em OS');
    const osId = String(createdOs.id);

    await sb
      .from('agenda_slots')
      .update({ service_order_id: osId, agenda_status: 'Convertido em OS' })
      .eq('id', slotId);

    const state = await this.loadState();
    return { state, order: state.orders.find((o) => o.id === osId) || null };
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
    const sb = getSupabaseClient();
    const { customerId } = await ensureCustomerAndVehicle(sb, payload, getTodaySP());
    const state = await this.loadState();
    const customer = state.customers.find((c) => c.id === customerId)!;
    return { state, customer };
  },

  async upsertCustomer(customer: Customer): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const customerPayload = {
      nome: customer.nome.trim(),
      whatsapp: customer.whatsapp.trim(),
      cpf_cnpj: customer.cpfCnpj?.trim() || null,
      pin: customer.pin,
      ultima_visita: getTodaySP(),
    };

    let customerId = customer.id;
    if (isUuid(customer.id)) {
      const upd = await sb.from('customers').update(customerPayload).eq('id', customer.id);
      assertSupabaseOk(upd, 'Erro ao atualizar cliente');
    } else {
      const ins = await sb.from('customers').insert(customerPayload).select('id').single();
      const created = assertSupabaseSingle(ins, 'Erro ao cadastrar cliente');
      customerId = String(created.id);
    }

    for (const v of customer.veiculos || []) {
      const vPayload = {
        customer_id: customerId,
        placa: normalizePlateForDB(v.placa),
        modelo: v.modelo.trim(),
        ano: v.ano.trim() || '-',
        cor: v.cor.trim() || '-',
      };
      if (isUuid(v.id)) {
        const updV = await sb.from('vehicles').update(vPayload).eq('id', v.id);
        assertSupabaseOk(updV, 'Erro ao atualizar veículo');
      } else {
        const insV = await sb.from('vehicles').insert(vPayload);
        assertSupabaseOk(insV, 'Erro ao cadastrar veículo');
      }
    }

    return this.loadState();
  },

  async deleteCustomer(customerId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const del = await sb.from('customers').delete().eq('id', customerId);
    assertSupabaseOk(del, 'Erro ao excluir cliente (verifique se possui OS ou Orçamentos vinculados)');
    return this.loadState();
  },

  async upsertService(service: CatalogService): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    let categoryId: string | null = null;
    if (service.categoria.trim()) {
      const catRes = await sb
        .from('service_categories')
        .upsert({ nome: service.categoria.trim() }, { onConflict: 'nome' })
        .select('id')
        .single();
      const cat = assertSupabaseSingle(catRes, 'Erro ao resolver categoria de serviço');
      categoryId = String(cat.id);
    }

    const rowData = {
      category_id: categoryId,
      nome: service.nome.trim(),
      tempo_estimado: service.tempoEstimado.trim(),
      preco_sugerido: Number(service.precoSugerido) || 0,
      ativo_online: Boolean(service.ativoOnline),
    };

    if (isUuid(service.id)) {
      const upd = await sb.from('catalog_services').update(rowData).eq('id', service.id);
      assertSupabaseOk(upd, 'Erro ao atualizar serviço');
    } else {
      const ins = await sb.from('catalog_services').insert(rowData);
      assertSupabaseOk(ins, 'Erro ao cadastrar serviço');
    }
    return this.loadState();
  },

  async deleteService(serviceId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const del = await sb.from('catalog_services').delete().eq('id', serviceId);
    assertSupabaseOk(del, 'Erro ao excluir serviço');
    return this.loadState();
  },

  async addServiceCategory(category: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const clean = category.trim();
    if (!clean) return this.loadState();
    const res = await sb.from('service_categories').upsert({ nome: clean }, { onConflict: 'nome' });
    assertSupabaseOk(res, 'Erro ao adicionar categoria');
    return this.loadState();
  },

  async toggleServiceOnline(serviceId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const cur = await sb.from('catalog_services').select('ativo_online').eq('id', serviceId).single();
    const row = assertSupabaseSingle(cur, 'Serviço não encontrado');
    const upd = await sb
      .from('catalog_services')
      .update({ ativo_online: !Boolean(row.ativo_online) })
      .eq('id', serviceId);
    assertSupabaseOk(upd, 'Erro ao alternar visibilidade online do serviço');
    return this.loadState();
  },

  async addTransaction(
    tx: Omit<FinancialTransaction, 'id'>,
    recurrence?: { frequencia: RecurrenceFrequency; diaVencimento: number }
  ): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const pmId = await resolvePaymentMethodId(sb, tx.formaPagamento);
    const osId = await resolveOrderIdByNumber(sb, tx.osNumero);
    const empRow = await getCurrentEmployeeRow(sb);

    let recurringId: string | null = null;
    if (recurrence) {
      const recRes = await sb
        .from('recurring_expenses')
        .insert({
          payment_method_id: pmId,
          descricao: tx.descricao,
          categoria: tx.categoria,
          valor_padrao: Number(tx.valor) || 0,
          frequencia: recurrence.frequencia,
          dia_vencimento: Math.min(31, Math.max(1, Math.round(recurrence.diaVencimento))),
          status: 'Ativa',
          ultimo_mes_gerado: tx.data.slice(0, 7),
        })
        .select('id')
        .single();
      const recRow = assertSupabaseSingle(recRes, 'Erro ao criar regra de recorrência');
      recurringId = String(recRow.id);
    }

    const ins = await sb.from('financial_transactions').insert({
      service_order_id: osId,
      payment_method_id: pmId,
      recurring_expense_id: recurringId,
      employee_id: empRow ? String(empRow.id) : null,
      data_lancamento: tx.data,
      data_vencimento: tx.dataVencimento || null,
      descricao: tx.descricao,
      categoria: tx.categoria,
      status_pagamento: tx.statusPagamento,
      tipo: tx.tipo,
      valor: Number(tx.valor) || 0,
      valor_bruto: tx.valorBruto ?? tx.valor,
      desconto_tipo: tx.descontoTipo || null,
      desconto_valor: tx.descontoValor ?? 0,
      valor_desconto: tx.valorDesconto ?? 0,
      taxa_percentual: tx.taxaPercentual ?? 0,
      valor_taxa: tx.valorTaxa ?? 0,
      valor_liquido: tx.valorLiquido ?? tx.valor,
      fornecedor: tx.fornecedor || null,
      nota_recibo: tx.notaRecibo || null,
      observacoes: tx.observacoes || null,
      competencia_mes: tx.competenciaMes || tx.data.slice(0, 7),
    });
    assertSupabaseOk(ins, 'Erro ao registrar transação financeira');
    return this.loadState();
  },

  async updateTransaction(tx: FinancialTransaction): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const pmId = await resolvePaymentMethodId(sb, tx.formaPagamento);
    const osId = await resolveOrderIdByNumber(sb, tx.osNumero);
    const upd = await sb
      .from('financial_transactions')
      .update({
        service_order_id: osId,
        payment_method_id: pmId,
        data_lancamento: tx.data,
        data_vencimento: tx.dataVencimento || null,
        descricao: tx.descricao,
        categoria: tx.categoria,
        status_pagamento: tx.statusPagamento,
        tipo: tx.tipo,
        valor: Number(tx.valor) || 0,
        valor_bruto: tx.valorBruto ?? tx.valor,
        desconto_tipo: tx.descontoTipo || null,
        desconto_valor: tx.descontoValor ?? 0,
        valor_desconto: tx.valorDesconto ?? 0,
        taxa_percentual: tx.taxaPercentual ?? 0,
        valor_taxa: tx.valorTaxa ?? 0,
        valor_liquido: tx.valorLiquido ?? tx.valor,
        fornecedor: tx.fornecedor || null,
        nota_recibo: tx.notaRecibo || null,
        observacoes: tx.observacoes || null,
      })
      .eq('id', tx.id);
    assertSupabaseOk(upd, 'Erro ao atualizar transação');
    return this.loadState();
  },

  async settleTransaction(txId: string, options?: CashierSettlementOptions): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const txRes = await sb.from('financial_transactions').select('*').eq('id', txId).single();
    const tx = assertSupabaseSingle(txRes, 'Transação não encontrada');
    const pmId = options?.formaPagamento
      ? await resolvePaymentMethodId(sb, options.formaPagamento)
      : (tx.payment_method_id as string | null);

    let feePercent = options?.taxaPercentual;
    if (feePercent === undefined && pmId) {
      const pmRes = await sb.from('payment_methods').select('taxa_percentual').eq('id', pmId).single();
      feePercent = Number(pmRes.data?.taxa_percentual) || 0;
    }

    const calc = calculateSettlementAmounts({
      valorBruto: Number(tx.valor_bruto ?? tx.valor) || 0,
      descontoTipo: options?.descontoTipo,
      descontoValor: options?.descontoValor,
      taxaPercentual: feePercent ?? 0,
    });

    const upd = await sb
      .from('financial_transactions')
      .update({
        payment_method_id: pmId,
        status_pagamento: options?.statusPagamento || 'Pago / Efetivado',
        valor: calc.subtotalPosDesconto,
        valor_bruto: calc.valorBruto,
        desconto_tipo: calc.descontoTipo,
        desconto_valor: calc.descontoValor,
        valor_desconto: calc.valorDesconto,
        taxa_percentual: calc.taxaPercentual,
        valor_taxa: calc.valorTaxa,
        valor_liquido: calc.valorLiquido,
      })
      .eq('id', txId);
    assertSupabaseOk(upd, 'Erro ao baixar transação');

    if (tx.purchase_id) {
      await sb
        .from('purchases')
        .update({ status_pagamento: options?.statusPagamento || 'Pago / Efetivado' })
        .eq('id', tx.purchase_id);
    }

    return this.loadState();
  },

  async reverseTransaction(txId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const txRes = await sb
      .from('financial_transactions')
      .select('service_order_id, purchase_id')
      .eq('id', txId)
      .single();
    const tx = assertSupabaseSingle(txRes, 'Transação não encontrada');

    const upd = await sb
      .from('financial_transactions')
      .update({ estornado: true, estornado_em: getNowBrasiliaTimestampISO() })
      .eq('id', txId);
    assertSupabaseOk(upd, 'Erro ao estornar transação');

    if (tx.service_order_id) {
      await sb.from('service_orders').update({ lancado_no_caixa: false }).eq('id', tx.service_order_id);
    }
    if (tx.purchase_id) {
      await sb.from('purchases').update({ estornado: true }).eq('id', tx.purchase_id);
    }
    return this.loadState();
  },

  async deleteTransaction(txId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const del = await sb.from('financial_transactions').delete().eq('id', txId);
    assertSupabaseOk(del, 'Erro ao excluir transação');
    return this.loadState();
  },

  async upsertPurchase(
    payload: Omit<PurchaseRecord, 'id' | 'transactionId'> & { id?: string }
  ): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const pmId = await resolvePaymentMethodId(sb, payload.formaPagamento);
    const osId = await resolveOrderIdByNumber(sb, payload.osNumero);
    const empRow = await getCurrentEmployeeRow(sb);

    const pData = {
      service_order_id: osId,
      payment_method_id: pmId,
      employee_id: empRow ? String(empRow.id) : null,
      descricao: payload.descricao.trim(),
      fornecedor: payload.fornecedor.trim(),
      nota_recibo: payload.notaRecibo?.trim() || null,
      data_compra: payload.data,
      valor_total: Number(payload.valorTotal) || 0,
      status_pagamento: payload.statusPagamento,
      observacoes: payload.observacoes?.trim() || null,
      estornado: Boolean(payload.estornado),
    };

    let purchaseId: string;
    if (payload.id && isUuid(payload.id)) {
      const upd = await sb.from('purchases').update(pData).eq('id', payload.id).select('id').single();
      const row = assertSupabaseSingle(upd, 'Erro ao atualizar compra');
      purchaseId = String(row.id);
    } else {
      const ins = await sb.from('purchases').insert(pData).select('id').single();
      const row = assertSupabaseSingle(ins, 'Erro ao registrar compra');
      purchaseId = String(row.id);
    }

    const existingTxRes = await sb
      .from('financial_transactions')
      .select('id')
      .eq('purchase_id', purchaseId)
      .eq('estornado', false)
      .limit(1)
      .maybeSingle();
    const existingTx = assertSupabaseOk(existingTxRes, 'Erro ao consultar transação da compra');

    const txPayload = {
      purchase_id: purchaseId,
      service_order_id: osId,
      payment_method_id: pmId,
      employee_id: empRow ? String(empRow.id) : null,
      data_lancamento: payload.data,
      descricao: `Compra: ${payload.descricao.trim()}`,
      categoria: 'Peças / Estoque / Compras',
      status_pagamento: payload.statusPagamento,
      tipo: 'Despesa' as const,
      valor: Number(payload.valorTotal) || 0,
      valor_bruto: Number(payload.valorTotal) || 0,
      valor_liquido: Number(payload.valorTotal) || 0,
      fornecedor: payload.fornecedor.trim(),
      nota_recibo: payload.notaRecibo?.trim() || null,
      observacoes: payload.observacoes?.trim() || null,
    };

    if (existingTx) {
      await sb.from('financial_transactions').update(txPayload).eq('id', existingTx.id);
    } else {
      await sb.from('financial_transactions').insert(txPayload);
    }

    return this.loadState();
  },

  async deletePurchase(purchaseId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    await sb.from('financial_transactions').delete().eq('purchase_id', purchaseId);
    const del = await sb.from('purchases').delete().eq('id', purchaseId);
    assertSupabaseOk(del, 'Erro ao excluir compra');
    return this.loadState();
  },

  async upsertPaymentMethod(pm: Omit<PaymentMethod, 'id'> & { id?: string }): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const rowData = {
      nome: pm.nome.trim(),
      tipo: pm.tipo,
      taxa_percentual: Math.max(0, Number(pm.taxaPercentual) || 0),
      prazo_compensacao_dias: Math.max(0, Math.round(Number(pm.prazoCompensacaoDias) || 0)),
      ativo: Boolean(pm.ativo),
    };
    if (pm.id && isUuid(pm.id)) {
      const upd = await sb.from('payment_methods').update(rowData).eq('id', pm.id);
      assertSupabaseOk(upd, 'Erro ao atualizar forma de pagamento');
    } else {
      const ins = await sb.from('payment_methods').insert(rowData);
      assertSupabaseOk(ins, 'Erro ao cadastrar forma de pagamento');
    }
    return this.loadState();
  },

  async togglePaymentMethodActive(pmId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const cur = await sb.from('payment_methods').select('ativo').eq('id', pmId).single();
    const row = assertSupabaseSingle(cur, 'Forma de pagamento não encontrada');
    const upd = await sb.from('payment_methods').update({ ativo: !Boolean(row.ativo) }).eq('id', pmId);
    assertSupabaseOk(upd, 'Erro ao alternar forma de pagamento');
    return this.loadState();
  },

  async deletePaymentMethod(pmId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const del = await sb.from('payment_methods').delete().eq('id', pmId);
    assertSupabaseOk(del, 'Erro ao excluir forma de pagamento');
    return this.loadState();
  },

  async upsertRecurringExpense(
    rule: Omit<RecurringExpenseRule, 'id'> & { id?: string }
  ): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const pmId = await resolvePaymentMethodId(sb, rule.formaPagamento);
    const rowData = {
      payment_method_id: pmId,
      descricao: rule.descricao.trim(),
      categoria: rule.categoria.trim(),
      valor_padrao: Math.max(0, Number(rule.valorPadrao) || 0),
      frequencia: rule.frequencia,
      dia_vencimento: Math.min(31, Math.max(1, Math.round(Number(rule.diaVencimento) || 1))),
      status: rule.status === 'Pausada' ? 'Pausada' : 'Ativa',
      ultimo_mes_gerado: rule.ultimoMesGerado || null,
    };
    if (rule.id && isUuid(rule.id)) {
      const upd = await sb.from('recurring_expenses').update(rowData).eq('id', rule.id);
      assertSupabaseOk(upd, 'Erro ao atualizar recorrência');
    } else {
      const ins = await sb.from('recurring_expenses').insert(rowData);
      assertSupabaseOk(ins, 'Erro ao cadastrar recorrência');
    }
    return this.loadState();
  },

  async toggleRecurringExpenseStatus(ruleId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const cur = await sb.from('recurring_expenses').select('status').eq('id', ruleId).single();
    const row = assertSupabaseSingle(cur, 'Recorrência não encontrada');
    const nextStatus = row.status === 'Ativa' ? 'Pausada' : 'Ativa';
    const upd = await sb.from('recurring_expenses').update({ status: nextStatus }).eq('id', ruleId);
    assertSupabaseOk(upd, 'Erro ao alternar recorrência');
    return this.loadState();
  },

  async deleteRecurringExpense(ruleId: string): Promise<WorkshopState> {
    const sb = getSupabaseClient();
    const del = await sb.from('recurring_expenses').delete().eq('id', ruleId);
    assertSupabaseOk(del, 'Erro ao excluir recorrência');
    return this.loadState();
  },

  async generateMonthlyRecurringTransactions(targetMonthYM?: string): Promise<{
    state: WorkshopState;
    createdCount: number;
    skippedCount: number;
    monthLabel: string;
  }> {
    const sb = getSupabaseClient();
    const { ym, label } = getMonthRangeSP(targetMonthYM);

    const rulesRes = await sb.from('recurring_expenses').select('*').eq('status', 'Ativa');
    const activeRules = assertSupabaseOk(rulesRes, 'Erro ao buscar recorrências ativas') || [];

    const existingRes = await sb
      .from('financial_transactions')
      .select('recurring_expense_id, competencia_mes')
      .not('recurring_expense_id', 'is', null)
      .eq('estornado', false)
      .like('competencia_mes', `${ym}%`);
    const existingRows = assertSupabaseOk(existingRes, 'Erro ao verificar lançamentos já gerados') || [];
    const existingSet = new Set(existingRows.map((r) => `${r.recurring_expense_id}::${r.competencia_mes}`));

    let createdCount = 0;
    let skippedCount = 0;

    for (const r of activeRules) {
      const key = `${r.id}::${ym}`;
      if (existingSet.has(key)) {
        skippedCount += 1;
        continue;
      }
      const dueDate = buildDueDateInMonth(ym, Number(r.dia_vencimento) || 1);
      const ins = await sb.from('financial_transactions').insert({
        recurring_expense_id: r.id,
        payment_method_id: r.payment_method_id,
        data_lancamento: dueDate,
        data_vencimento: dueDate,
        descricao: `${r.descricao} (${label})`,
        categoria: r.categoria,
        status_pagamento: 'Pendente / A Pagar',
        tipo: 'Despesa',
        valor: Number(r.valor_padrao) || 0,
        valor_bruto: Number(r.valor_padrao) || 0,
        valor_liquido: Number(r.valor_padrao) || 0,
        competencia_mes: ym,
      });
      assertSupabaseOk(ins, 'Erro ao gerar despesa recorrente');
      await sb.from('recurring_expenses').update({ ultimo_mes_gerado: ym }).eq('id', r.id);
      createdCount += 1;
    }

    const state = await this.loadState();
    return { state, createdCount, skippedCount, monthLabel: label };
  },

  async exportFinanceCsv(periodLabel: string, list: FinancialTransaction[]): Promise<string> {
    const state = await this.loadState();
    const rows: string[][] = [
      ['DATA', 'VENCIMENTO', 'TIPO', 'DESCRICAO', 'CATEGORIA', 'FORMA_PAGAMENTO', 'STATUS', 'VALOR_BRUTO', 'DESCONTO', 'TAXA', 'VALOR_LIQUIDO', 'OS'],
    ];
    list.forEach((t) => {
      rows.push([
        t.data,
        t.dataVencimento || '',
        t.tipo,
        t.descricao,
        t.categoria,
        t.formaPagamento,
        t.statusPagamento,
        (t.valorBruto ?? t.valor).toFixed(2),
        (t.valorDesconto ?? 0).toFixed(2),
        (t.valorTaxa ?? 0).toFixed(2),
        (t.valorLiquido ?? t.valor).toFixed(2),
        t.osNumero || '',
      ]);
    });
    const filename = `${slugifyFilename(state.settings.nome)}-financeiro-${slugifyFilename(periodLabel)}-${getTodaySP()}.csv`;
    downloadCSV(filename, rows);
    return filename;
  },

  async exportFullBackupCsv(): Promise<{ filename: string; osCount: number; txCount: number }> {
    const state = await this.loadState();
    const rows: string[][] = [
      ['TIPO', 'ID', 'NUMERO_DATA', 'TITULO_CLIENTE', 'PLACA_CATEGORIA', 'STATUS', 'VALOR_TOTAL'],
    ];

    state.orders.forEach((o) => {
      const total =
        o.pecas.reduce((s, p) => s + p.qtd * p.unit, 0) +
        o.mao.reduce((s, m) => s + m.qtd * m.unit, 0);
      rows.push(['OS', o.id, o.number, o.cliente, o.placa, o.status, total.toFixed(2)]);
    });

    state.transactions.forEach((t) => {
      rows.push([
        `FINANCEIRO_${t.tipo.toUpperCase()}`,
        t.id,
        t.data,
        t.descricao,
        t.categoria,
        t.statusPagamento,
        (t.valorLiquido ?? t.valor).toFixed(2),
      ]);
    });

    const filename = `${slugifyFilename(state.settings.nome)}-backup-${getTodaySP()}.csv`;
    downloadCSV(filename, rows);
    return { filename, osCount: state.orders.length, txCount: state.transactions.length };
  },
};

export const oficinaService = isSupabaseConfigured
  ? supabaseOficinaService
  : createInMemoryOficinaService(FULL_ADMIN_PERMISSIONS, normalizePermissions);
