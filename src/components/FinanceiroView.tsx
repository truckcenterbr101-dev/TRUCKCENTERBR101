import React, { useEffect, useMemo, useState } from 'react';
import {
  computePeriodCashTotals,
  DEFAULT_PAYMENT_METHODS,
  FULL_ADMIN_PERMISSIONS,
  getAllowedFinanceSubTabs,
  oficinaService,
} from '../services/oficinaService';
import {
  CashierSettlementOptions,
  FinanceSubTab,
  FinancialTransaction,
  PaymentMethod,
  PaymentMethodType,
  PurchaseRecord,
  RecurrenceFrequency,
  RecurringExpenseRule,
  ServiceOrder,
  TransactionType,
  UserPermissions,
  WorkshopSettings,
  WorkshopState,
} from '../types';
import {
  formatBRL,
  formatDateBR,
  formatWorkshopFullAddress,
  getMonthStartSP,
  getOffsetDateSP,
  getOsTotals,
  getTodaySP,
} from '../utils/format';
import { FINANCE_SUB_ITEMS } from './AdminLayout';
import { CashierSettleModal } from './CashierSettleModal';
import { Icon } from './Icon';
import { TransactionModal } from './TransactionModal';

export type FinancePeriodFilter = 'hoje' | '7dias' | '30dias' | 'mes' | 'todos';
export type ReportPeriodFilter = 'hoje' | '7dias' | '30dias' | 'mes' | 'personalizado';
type LedgerStatusFilter = 'all' | 'pago' | 'pendente' | 'vencido' | 'estornado';

interface FinanceiroViewProps {
  workshopName: string;
  workshopSettings?: WorkshopSettings;
  activeSubTab: FinanceSubTab;
  onChangeSubTab: (subTab: FinanceSubTab) => void;
  orders: ServiceOrder[];
  transactions: FinancialTransaction[];
  purchases: PurchaseRecord[];
  paymentMethods: PaymentMethod[];
  recurringExpenses: RecurringExpenseRule[];
  permissions?: UserPermissions;
  initialFilter?: {
    period: FinancePeriodFilter;
    statusFilter: 'all' | 'pendencias';
    nonce: number;
  } | null;
  onAddTransaction: (
    tx: Omit<FinancialTransaction, 'id'>,
    recurrence?: { frequencia: RecurrenceFrequency; diaVencimento: number }
  ) => Promise<void>;
  onUpdateTransaction: (tx: FinancialTransaction) => Promise<void>;
  onSettleTransaction: (txId: string, options?: CashierSettlementOptions) => Promise<void>;
  onReverseTransaction: (txId: string) => Promise<void>;
  onDeleteTransaction: (txId: string) => Promise<void>;
  onUpsertPurchase: (
    payload: Omit<PurchaseRecord, 'id' | 'transactionId'> & { id?: string }
  ) => Promise<void>;
  onDeletePurchase: (purchaseId: string) => Promise<void>;
  onUpsertPaymentMethod: (pm: Omit<PaymentMethod, 'id'> & { id?: string }) => Promise<void>;
  onTogglePaymentMethodActive: (pmId: string) => Promise<void>;
  onDeletePaymentMethod: (pmId: string) => Promise<void>;
  onUpsertRecurringExpense: (
    rule: Omit<RecurringExpenseRule, 'id'> & { id?: string }
  ) => Promise<void>;
  onToggleRecurringExpenseStatus: (ruleId: string) => Promise<void>;
  onDeleteRecurringExpense: (ruleId: string) => Promise<void>;
  onGenerateMonthlyRecurring: (targetMonthYM?: string) => Promise<{
    state: WorkshopState;
    createdCount: number;
    skippedCount: number;
    monthLabel: string;
  }>;
  onEditOrder: (osId: string) => void;
  onPrintOrder: (order: ServiceOrder) => void;
}

const PAYMENT_METHOD_TYPES: PaymentMethodType[] = [
  'Pix',
  'Dinheiro',
  'Cartão de Débito',
  'Cartão de Crédito',
  'Boleto',
  'Transferência',
  'Outro',
];

const RECURRENCE_FREQUENCIES: RecurrenceFrequency[] = [
  'Mensal',
  'Quinzenal',
  'Semanal',
  'Anual',
];

const FIXED_EXPENSE_CATEGORIES = [
  'Despesa Fixa - Luz/Água/Aluguel',
  'Internet e Telefonia',
  'Software / Sistema',
  'Salários e Pró-labore',
  'Impostos e Contabilidade',
  'Compra de Peças / Fornecedor',
  'Outros',
];

const SUBTAB_META: Record<FinanceSubTab, { title: string; subtitle: string }> = {
  'visao-geral': {
    title: 'Contas a Receber',
    subtitle: 'Gerencie receitas vindas de OS lançadas no caixa e recebimentos avulsos.',
  },
  'contas-pagar': {
    title: 'Contas a Pagar',
    subtitle: 'Controle despesas avulsas, contas fixas recorrentes e compras lançadas.',
  },
  compras: {
    title: 'Compras',
    subtitle: 'Registre compras de peças, materiais e ferramentas com lançamento automático em Contas a Pagar.',
  },
  relatorios: {
    title: 'Relatórios Financeiros',
    subtitle: 'Analise receitas e despesas agrupadas por categoria e forma de pagamento.',
  },
  lucro: {
    title: 'Detalhamento de Lucro',
    subtitle: 'Visualize faturamento bruto, taxas estimadas de pagamento, custos e resultado líquido.',
  },
  'formas-pagamento': {
    title: 'Formas de Pagamento',
    subtitle: 'Gerencie meios de pagamento, taxas percentuais e prazos de compensação usados em todo o sistema.',
  },
  recorrencia: {
    title: 'Frequência / Recorrência',
    subtitle: 'Cadastre contas fixas e gere automaticamente os lançamentos pendentes em Contas a Pagar.',
  },
};

type EffectiveTxStatus = 'pago' | 'pendente' | 'vencido' | 'estornado';

function resolveTxStatus(
  tx: Pick<FinancialTransaction, 'estornado' | 'statusPagamento' | 'data' | 'dataVencimento'>,
  todaySP: string
): EffectiveTxStatus {
  if (tx.estornado) return 'estornado';
  if (tx.statusPagamento === 'Pago / Efetivado') return 'pago';
  const due = tx.dataVencimento || tx.data;
  if (due && due < todaySP) return 'vencido';
  return 'pendente';
}

function getSettlementBreakdownMeta(tx: FinancialTransaction): {
  summary: string | null;
  tooltip: string | undefined;
} {
  const desconto = tx.valorDesconto ?? 0;
  const taxa = tx.valorTaxa ?? 0;
  if (desconto <= 0 && taxa <= 0) {
    return { summary: null, tooltip: undefined };
  }
  const bruto = tx.valorBruto ?? tx.valor;
  const liquido = tx.valorLiquido ?? tx.valor;
  const parts: string[] = [`Bruto ${formatBRL(bruto)}`];
  const tipParts: string[] = [`Valor Original: ${formatBRL(bruto)}`];

  if (desconto > 0) {
    parts.push(`Desc. -${formatBRL(desconto)}`);
    tipParts.push(
      `Desconto${
        tx.descontoTipo === 'percentual' && typeof tx.descontoValor === 'number'
          ? ` (${tx.descontoValor.toFixed(2).replace('.', ',')}%)`
          : ''
      }: -${formatBRL(desconto)}`
    );
  }
  if (taxa > 0) {
    parts.push(`Taxa -${formatBRL(taxa)}`);
    tipParts.push(
      `Taxa${
        typeof tx.taxaPercentual === 'number' && tx.taxaPercentual > 0
          ? ` (${tx.taxaPercentual.toFixed(2).replace('.', ',')}%)`
          : ''
      }: -${formatBRL(taxa)}`
    );
  }
  tipParts.push(`Líquido: ${formatBRL(liquido)}`);

  return {
    summary: parts.join(' · '),
    tooltip: tipParts.join(' | '),
  };
}

export const FinanceiroView: React.FC<FinanceiroViewProps> = ({
  workshopName,
  workshopSettings,
  activeSubTab,
  onChangeSubTab,
  orders,
  transactions,
  purchases,
  paymentMethods,
  recurringExpenses,
  permissions = FULL_ADMIN_PERMISSIONS,
  initialFilter,
  onAddTransaction,
  onUpdateTransaction,
  onSettleTransaction,
  onReverseTransaction,
  onDeleteTransaction,
  onUpsertPurchase,
  onDeletePurchase,
  onUpsertPaymentMethod,
  onTogglePaymentMethodActive,
  onDeletePaymentMethod,
  onUpsertRecurringExpense,
  onToggleRecurringExpenseStatus,
  onDeleteRecurringExpense,
  onGenerateMonthlyRecurring,
  onEditOrder,
  onPrintOrder,
}) => {
  const allowedSubTabs = useMemo(
    () => getAllowedFinanceSubTabs(permissions),
    [permissions]
  );
  const canViewPatio = permissions.patio.visualizar;

  const [period, setPeriod] = useState<FinancePeriodFilter>(initialFilter?.period || '30dias');
  const [reportPeriod, setReportPeriod] = useState<ReportPeriodFilter>(
    initialFilter?.period && initialFilter.period !== 'todos' ? initialFilter.period : 'mes'
  );
  const [customStartDate, setCustomStartDate] = useState<string>(() => getMonthStartSP());
  const [customEndDate, setCustomEndDate] = useState<string>(() => getTodaySP());
  const [reportPrintOpen, setReportPrintOpen] = useState(false);

  // Contas a Receber filters
  const [recStatusFilter, setRecStatusFilter] = useState<LedgerStatusFilter>(
    initialFilter?.statusFilter === 'pendencias' ? 'pendente' : 'all'
  );
  const [recPaymentFilter, setRecPaymentFilter] = useState<string>('all');
  const [recSearch, setRecSearch] = useState('');

  // Contas a Pagar filters
  const [payablesPeriod, setPayablesPeriod] = useState<FinancePeriodFilter>('mes');
  const [payablesStatusFilter, setPayablesStatusFilter] = useState<LedgerStatusFilter>('all');
  const [payablesCategoryFilter, setPayablesCategoryFilter] = useState<string>('all');
  const [payablesPaymentFilter, setPayablesPaymentFilter] = useState<string>('all');
  const [payablesSearch, setPayablesSearch] = useState('');

  // Compras filters
  const [purchasesPeriod, setPurchasesPeriod] = useState<FinancePeriodFilter>('mes');
  const [purchasesStatusFilter, setPurchasesStatusFilter] = useState<LedgerStatusFilter>('all');
  const [purchasesPaymentFilter, setPurchasesPaymentFilter] = useState<string>('all');
  const [purchasesSearch, setPurchasesSearch] = useState('');

  // Shared Transaction Modal & Feedback
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialType, setModalInitialType] = useState<TransactionType>('Despesa');
  const [editingTx, setEditingTx] = useState<FinancialTransaction | null>(null);
  const [settleTargetTx, setSettleTargetTx] = useState<FinancialTransaction | null>(null);
  const [settlingSubmitting, setSettlingSubmitting] = useState(false);
  const [txDeleteTarget, setTxDeleteTarget] = useState<FinancialTransaction | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; actionSubTab?: FinanceSubTab } | null>(
    null
  );

  // Purchase CRUD Modal
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseRecord | null>(null);
  const [purDescricao, setPurDescricao] = useState('');
  const [purFornecedor, setPurFornecedor] = useState('');
  const [purNotaRecibo, setPurNotaRecibo] = useState('');
  const [purData, setPurData] = useState(getTodaySP);
  const [purValorStr, setPurValorStr] = useState('');
  const [purOsNumero, setPurOsNumero] = useState('');
  const [purFormaPagamento, setPurFormaPagamento] = useState('Pix');
  const [purStatusPagamento, setPurStatusPagamento] = useState<
    'Pago / Efetivado' | 'Pendente / A Pagar'
  >('Pago / Efetivado');
  const [purObservacoes, setPurObservacoes] = useState('');
  const [purchaseDeleteTarget, setPurchaseDeleteTarget] = useState<PurchaseRecord | null>(null);

  // Payment Method CRUD state
  const [pmModalOpen, setPmModalOpen] = useState(false);
  const [editingPm, setEditingPm] = useState<PaymentMethod | null>(null);
  const [pmNome, setPmNome] = useState('');
  const [pmTipo, setPmTipo] = useState<PaymentMethodType>('Pix');
  const [pmTaxaStr, setPmTaxaStr] = useState('0,00');
  const [pmPrazoStr, setPmPrazoStr] = useState('0');
  const [pmAtivo, setPmAtivo] = useState(true);
  const [pmDeleteTarget, setPmDeleteTarget] = useState<PaymentMethod | null>(null);

  // Recurring Expense CRUD state
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<RecurringExpenseRule | null>(null);
  const [recDescricao, setRecDescricao] = useState('');
  const [recCategoria, setRecCategoria] = useState(FIXED_EXPENSE_CATEGORIES[0]);
  const [recValorStr, setRecValorStr] = useState('0,00');
  const [recFrequencia, setRecFrequencia] = useState<RecurrenceFrequency>('Mensal');
  const [recDiaStr, setRecDiaStr] = useState('10');
  const [recFormaPagamento, setRecFormaPagamento] = useState('Pix');
  const [recStatus, setRecStatus] = useState<'Ativa' | 'Pausada'>('Ativa');
  const [recDeleteTarget, setRecDeleteTarget] = useState<RecurringExpenseRule | null>(null);
  const [targetMonthYM, setTargetMonthYM] = useState(() => getTodaySP().slice(0, 7));

  useEffect(() => {
    if (initialFilter) {
      setPeriod(initialFilter.period);
      setPayablesPeriod(initialFilter.period);
      if (initialFilter.period !== 'todos') {
        setReportPeriod(initialFilter.period);
      }
      setRecStatusFilter(initialFilter.statusFilter === 'pendencias' ? 'pendente' : 'all');
    }
  }, [initialFilter]);

  const effectivePaymentMethods =
    paymentMethods.length > 0 ? paymentMethods : DEFAULT_PAYMENT_METHODS;
  const activePaymentMethods = useMemo(() => {
    const list = effectivePaymentMethods.filter((pm) => pm.ativo);
    return list.length > 0 ? list : effectivePaymentMethods;
  }, [effectivePaymentMethods]);

  const todaySP = getTodaySP();
  const start7DaysSP = getOffsetDateSP(-6);
  const start30DaysSP = getOffsetDateSP(-29);
  const monthStartSP = getMonthStartSP();

  const matchesPeriod = (isoDate: string, filter: FinancePeriodFilter) => {
    if (filter === 'todos') return true;
    if (filter === 'hoje') return isoDate === todaySP;
    if (filter === '7dias') return isoDate >= start7DaysSP && isoDate <= todaySP;
    if (filter === '30dias') return isoDate >= start30DaysSP && isoDate <= todaySP;
    return isoDate >= monthStartSP;
  };

  const normalizedCustomStart =
    customStartDate <= customEndDate ? customStartDate : customEndDate;
  const normalizedCustomEnd =
    customStartDate <= customEndDate ? customEndDate : customStartDate;

  const isReportDateInPeriod = (isoDate: string) => {
    if (!isoDate) return false;
    if (reportPeriod === 'hoje') return isoDate === todaySP;
    if (reportPeriod === '7dias') return isoDate >= start7DaysSP && isoDate <= todaySP;
    if (reportPeriod === '30dias') return isoDate >= start30DaysSP && isoDate <= todaySP;
    if (reportPeriod === 'mes') return isoDate >= monthStartSP;
    return isoDate >= normalizedCustomStart && isoDate <= normalizedCustomEnd;
  };

  const reportPeriodLabel = useMemo(() => {
    if (reportPeriod === 'hoje') return `Hoje (${formatDateBR(todaySP)})`;
    if (reportPeriod === '7dias')
      return `Últimos 7 dias (${formatDateBR(start7DaysSP)} a ${formatDateBR(todaySP)})`;
    if (reportPeriod === '30dias')
      return `Últimos 30 dias (${formatDateBR(start30DaysSP)} a ${formatDateBR(todaySP)})`;
    if (reportPeriod === 'mes')
      return `Este Mês (a partir de ${formatDateBR(monthStartSP)})`;
    return `Personalizado (${formatDateBR(normalizedCustomStart)} a ${formatDateBR(normalizedCustomEnd)})`;
  }, [
    reportPeriod,
    todaySP,
    start7DaysSP,
    start30DaysSP,
    monthStartSP,
    normalizedCustomStart,
    normalizedCustomEnd,
  ]);

  const orderByNumber = useMemo(() => {
    const map = new Map<string, ServiceOrder>();
    orders.forEach((o) => map.set(o.number, o));
    return map;
  }, [orders]);

  const paymentOptionsForFilter = useMemo(() => {
    const names = new Set<string>(effectivePaymentMethods.map((pm) => pm.nome));
    transactions.forEach((t) => {
      if (t.formaPagamento) names.add(t.formaPagamento);
    });
    return Array.from(names);
  }, [effectivePaymentMethods, transactions]);

  // =========================================================================
  // 1. CONTAS A RECEBER (visao-geral)
  // =========================================================================
  const receivablesInPeriod = useMemo(
    () => transactions.filter((t) => t.tipo === 'Receita' && matchesPeriod(t.data, period)),
    [transactions, period, todaySP, start7DaysSP, start30DaysSP, monthStartSP]
  );

  const receivablesKpis = useMemo(() => {
    const active = receivablesInPeriod.filter((t) => !t.estornado);
    const recebido = active
      .filter((t) => t.statusPagamento === 'Pago / Efetivado')
      .reduce((acc, t) => acc + (t.valorLiquido ?? t.valor), 0);
    const openItems = active.filter((t) => t.statusPagamento === 'Pendente / A Pagar');
    const aReceber = openItems.reduce((acc, t) => acc + (t.valorLiquido ?? t.valor), 0);
    const vencidas = openItems
      .filter((t) => (t.dataVencimento || t.data) < todaySP)
      .reduce((acc, t) => acc + (t.valorLiquido ?? t.valor), 0);
    return { recebido, aReceber, vencidas };
  }, [receivablesInPeriod, todaySP]);

  const visibleReceivables = useMemo(() => {
    const q = recSearch.trim().toLowerCase();
    return receivablesInPeriod.filter((tx) => {
      const effectiveStatus = resolveTxStatus(tx, todaySP);
      if (recStatusFilter !== 'all' && effectiveStatus !== recStatusFilter) return false;
      if (recPaymentFilter !== 'all' && tx.formaPagamento !== recPaymentFilter) return false;
      if (q) {
        const linked = tx.osNumero ? orderByNumber.get(tx.osNumero) : undefined;
        const haystack = [
          tx.descricao,
          tx.categoria,
          tx.osNumero || '',
          tx.clienteNome || linked?.cliente || '',
          tx.placa || linked?.placa || '',
          linked?.modelo || '',
          tx.observacoes || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    receivablesInPeriod,
    recStatusFilter,
    recPaymentFilter,
    recSearch,
    orderByNumber,
    todaySP,
  ]);

  // =========================================================================
  // 2. CONTAS A PAGAR (contas-pagar)
  // =========================================================================
  const payablesInPeriod = useMemo(
    () =>
      transactions.filter(
        (t) => t.tipo === 'Despesa' && matchesPeriod(t.dataVencimento || t.data, payablesPeriod)
      ),
    [transactions, payablesPeriod, todaySP, start7DaysSP, start30DaysSP, monthStartSP]
  );

  const payablesCategories = useMemo(() => {
    const set = new Set<string>();
    transactions
      .filter((t) => t.tipo === 'Despesa')
      .forEach((t) => {
        if (t.categoria) set.add(t.categoria);
      });
    return Array.from(set);
  }, [transactions]);

  const payablesKpis = useMemo(() => {
    const active = payablesInPeriod.filter((t) => !t.estornado);
    const pago = active
      .filter((t) => t.statusPagamento === 'Pago / Efetivado')
      .reduce((acc, t) => acc + t.valor, 0);
    const openItems = active.filter((t) => t.statusPagamento === 'Pendente / A Pagar');
    const aPagar = openItems.reduce((acc, t) => acc + t.valor, 0);
    const vencidas = openItems
      .filter((t) => (t.dataVencimento || t.data) < todaySP)
      .reduce((acc, t) => acc + t.valor, 0);
    return { pago, aPagar, vencidas };
  }, [payablesInPeriod, todaySP]);

  const visiblePayables = useMemo(() => {
    const q = payablesSearch.trim().toLowerCase();
    return payablesInPeriod.filter((tx) => {
      const effectiveStatus = resolveTxStatus(tx, todaySP);
      if (payablesStatusFilter !== 'all' && effectiveStatus !== payablesStatusFilter) return false;
      if (payablesCategoryFilter !== 'all' && tx.categoria !== payablesCategoryFilter) return false;
      if (payablesPaymentFilter !== 'all' && tx.formaPagamento !== payablesPaymentFilter)
        return false;
      if (q) {
        const linked = tx.osNumero ? orderByNumber.get(tx.osNumero) : undefined;
        const haystack = [
          tx.descricao,
          tx.categoria,
          tx.fornecedor || '',
          tx.notaRecibo || '',
          tx.osNumero || '',
          linked?.placa || '',
          linked?.cliente || '',
          tx.observacoes || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    payablesInPeriod,
    payablesStatusFilter,
    payablesCategoryFilter,
    payablesPaymentFilter,
    payablesSearch,
    orderByNumber,
    todaySP,
  ]);

  // =========================================================================
  // 3. COMPRAS (compras)
  // =========================================================================
  const purchasesInPeriod = useMemo(
    () => purchases.filter((p) => matchesPeriod(p.data, purchasesPeriod)),
    [purchases, purchasesPeriod, todaySP, start7DaysSP, start30DaysSP, monthStartSP]
  );

  const purchasesKpis = useMemo(() => {
    const active = purchasesInPeriod.filter((p) => !p.estornado);
    const total = active.reduce((acc, p) => acc + p.valorTotal, 0);
    const pago = active
      .filter((p) => p.statusPagamento === 'Pago / Efetivado')
      .reduce((acc, p) => acc + p.valorTotal, 0);
    const pendente = active
      .filter((p) => p.statusPagamento === 'Pendente / A Pagar')
      .reduce((acc, p) => acc + p.valorTotal, 0);
    const vinculadasOs = active.filter((p) => Boolean(p.osNumero)).length;
    return { total, pago, pendente, vinculadasOs };
  }, [purchasesInPeriod]);

  const visiblePurchases = useMemo(() => {
    const q = purchasesSearch.trim().toLowerCase();
    return purchasesInPeriod.filter((p) => {
      const effectiveStatus = resolveTxStatus(
        {
          estornado: p.estornado,
          statusPagamento: p.statusPagamento,
          data: p.data,
        },
        todaySP
      );
      if (purchasesStatusFilter !== 'all' && effectiveStatus !== purchasesStatusFilter)
        return false;
      if (purchasesPaymentFilter !== 'all' && p.formaPagamento !== purchasesPaymentFilter)
        return false;
      if (q) {
        const linked = p.osNumero ? orderByNumber.get(p.osNumero) : undefined;
        const haystack = [
          p.descricao,
          p.fornecedor,
          p.notaRecibo || '',
          p.osNumero || '',
          linked?.placa || '',
          linked?.cliente || '',
          p.observacoes || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    purchasesInPeriod,
    purchasesStatusFilter,
    purchasesPaymentFilter,
    purchasesSearch,
    orderByNumber,
    todaySP,
  ]);

  // =========================================================================
  // 4. RELATÓRIOS & DETALHAMENTO DE LUCRO (cálculo compartilhado c/ Painel)
  // =========================================================================
  const reportTransactions = useMemo(() => {
    return transactions.filter((t) => isReportDateInPeriod(t.data));
  }, [
    transactions,
    reportPeriod,
    todaySP,
    start7DaysSP,
    start30DaysSP,
    monthStartSP,
    normalizedCustomStart,
    normalizedCustomEnd,
  ]);

  const reportCashTotals = useMemo(
    () => computePeriodCashTotals(transactions, isReportDateInPeriod),
    [
      transactions,
      reportPeriod,
      todaySP,
      start7DaysSP,
      start30DaysSP,
      monthStartSP,
      normalizedCustomStart,
      normalizedCustomEnd,
    ]
  );

  const reportData = useMemo(() => {
    const settled = reportCashTotals.settledTx;
    const expenseCatMap = new Map<
      string,
      { categoria: string; total: number; count: number }
    >();
    const methodMap = new Map<
      string,
      {
        formaPagamento: string;
        receitas: number;
        receitasBrutas: number;
        despesas: number;
        count: number;
        taxaPercentual: number;
        taxaEstimada: number;
        hasRecordedFee: boolean;
      }
    >();

    settled.forEach((tx) => {
      if (tx.tipo === 'Despesa') {
        const existingCat = expenseCatMap.get(tx.categoria) || {
          categoria: tx.categoria,
          total: 0,
          count: 0,
        };
        existingCat.total += tx.valor;
        existingCat.count += 1;
        expenseCatMap.set(tx.categoria, existingCat);
      }

      const matchedPm = effectivePaymentMethods.find(
        (pm) => pm.nome.toLowerCase() === tx.formaPagamento.toLowerCase()
      );
      const rate = matchedPm?.taxaPercentual ?? 0;
      const existingPm = methodMap.get(tx.formaPagamento) || {
        formaPagamento: tx.formaPagamento,
        receitas: 0,
        receitasBrutas: 0,
        despesas: 0,
        count: 0,
        taxaPercentual: rate,
        taxaEstimada: 0,
        hasRecordedFee: false,
      };
      if (tx.tipo === 'Receita') {
        const netValue = tx.valorLiquido ?? tx.valor;
        existingPm.receitas += netValue;
        if (typeof tx.valorTaxa === 'number') {
          existingPm.hasRecordedFee = true;
          existingPm.taxaEstimada += tx.valorTaxa;
          existingPm.receitasBrutas += netValue + tx.valorTaxa;
        } else {
          existingPm.receitasBrutas += netValue;
          existingPm.taxaEstimada += (netValue * rate) / 100;
        }
      } else {
        existingPm.despesas += tx.valor;
      }
      existingPm.count += 1;
      methodMap.set(tx.formaPagamento, existingPm);
    });

    const totalDespesas = reportCashTotals.saidas;
    const expenseCategories = Array.from(expenseCatMap.values())
      .map((item) => ({
        ...item,
        percentual: totalDespesas > 0 ? (item.total / totalDespesas) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const byMethod = Array.from(methodMap.values())
      .map((item) => {
        const effectiveRate =
          item.hasRecordedFee && item.receitasBrutas > 0
            ? (item.taxaEstimada / item.receitasBrutas) * 100
            : item.taxaPercentual;
        return {
          ...item,
          taxaPercentual: effectiveRate,
          liquidoAposTaxa: item.receitasBrutas - item.taxaEstimada,
          saldo: item.receitas - item.despesas,
          participacaoEntradasPct:
            reportCashTotals.entradas > 0
              ? (item.receitas / reportCashTotals.entradas) * 100
              : 0,
        };
      })
      .sort((a, b) => b.receitas + b.despesas - (a.receitas + a.despesas));

    return {
      expenseCategories,
      byMethod,
    };
  }, [reportCashTotals, effectivePaymentMethods]);

  const profitSummary = useMemo(() => {
    const settledReceitas = reportCashTotals.settledTx.filter((t) => t.tipo === 'Receita');
    let faturamentoAntesTaxas = 0;
    let taxasEstimadas = 0;
    let descontosConcedidos = 0;

    settledReceitas.forEach((t) => {
      descontosConcedidos += t.valorDesconto || 0;
      const net = t.valorLiquido ?? t.valor;
      if (typeof t.valorTaxa === 'number') {
        taxasEstimadas += t.valorTaxa;
        faturamentoAntesTaxas += net + t.valorTaxa;
      } else {
        const matchedPm = effectivePaymentMethods.find(
          (pm) => pm.nome.toLowerCase() === t.formaPagamento.toLowerCase()
        );
        const rate = matchedPm?.taxaPercentual ?? 0;
        taxasEstimadas += (net * rate) / 100;
        faturamentoAntesTaxas += net;
      }
    });

    const faturamentoBruto = faturamentoAntesTaxas;
    const faturamentoLiquidoCaixa = reportCashTotals.entradas;

    const comprasOsDiretas = purchases
      .filter((p) => !p.estornado && Boolean(p.osNumero) && isReportDateInPeriod(p.data))
      .reduce((acc, p) => acc + p.valorTotal, 0);

    const custosDiretos = comprasOsDiretas + taxasEstimadas;

    // Evita dupla contagem de compras já contabilizadas em custosDiretos
    const despesasOperacionais = reportCashTotals.settledTx
      .filter(
        (t) =>
          t.tipo === 'Despesa' && !(Boolean(t.compraId) && Boolean(t.osNumero))
      )
      .reduce((acc, t) => acc + t.valor, 0);

    const lucroLiquido = faturamentoBruto - custosDiretos - despesasOperacionais;
    const margem = faturamentoBruto > 0 ? (lucroLiquido / faturamentoBruto) * 100 : 0;

    return {
      faturamentoBruto,
      faturamentoLiquidoCaixa,
      descontosConcedidos,
      comprasOsDiretas,
      taxasEstimadas,
      custosDiretos,
      despesasOperacionais,
      lucroLiquido,
      margem,
    };
  }, [
    reportCashTotals,
    purchases,
    effectivePaymentMethods,
    reportPeriod,
    todaySP,
    start7DaysSP,
    start30DaysSP,
    monthStartSP,
    normalizedCustomStart,
    normalizedCustomEnd,
  ]);

  const profitByOs = useMemo(() => {
    const periodOsNumbersWithRevenue = new Set<string>(
      reportCashTotals.activeTxPeriodo
        .filter((t) => t.tipo === 'Receita' && Boolean(t.osNumero))
        .map((t) => t.osNumero!)
    );

    const relevantOrders = orders.filter((o) => {
      if (periodOsNumbersWithRevenue.has(o.number)) return true;
      const isCompleted =
        o.lancadoNoCaixa || o.status === 'Pronto' || o.status === 'Entregue';
      if (!isCompleted) return false;
      return isReportDateInPeriod(o.dataEntrega || o.dataEntrada);
    });

    const rows = relevantOrders
      .map((order) => {
        const osRevenues = transactions.filter(
          (t) => !t.estornado && t.tipo === 'Receita' && t.osNumero === order.number
        );
        const valorCobrado =
          osRevenues.length > 0
            ? osRevenues.reduce((acc, t) => acc + (t.valorLiquido ?? t.valor), 0)
            : getOsTotals(order.pecas, order.mao).totalGeral;
        const totalBruto =
          osRevenues.length > 0
            ? osRevenues.reduce((acc, t) => acc + (t.valorBruto ?? t.valor), 0)
            : valorCobrado;
        const totalDesconto = osRevenues.reduce((acc, t) => acc + (t.valorDesconto || 0), 0);
        const totalTaxa = osRevenues.reduce((acc, t) => acc + (t.valorTaxa || 0), 0);

        const linkedPurchases = purchases.filter(
          (p) => !p.estornado && p.osNumero === order.number
        );
        const directOsExpenses = transactions.filter(
          (t) =>
            !t.estornado &&
            t.tipo === 'Despesa' &&
            t.osNumero === order.number &&
            !t.compraId
        );
        const custoCompras =
          linkedPurchases.reduce((acc, p) => acc + p.valorTotal, 0) +
          directOsExpenses.reduce((acc, t) => acc + t.valor, 0);

        const lucroOs = valorCobrado - custoCompras;
        const margemPct = valorCobrado > 0 ? (lucroOs / valorCobrado) * 100 : 0;

        return {
          order,
          valorCobrado,
          totalBruto,
          totalDesconto,
          totalTaxa,
          custoCompras,
          linkedPurchaseCount: linkedPurchases.length + directOsExpenses.length,
          lucroOs,
          margemPct,
          launchedInCashier: order.lancadoNoCaixa || osRevenues.length > 0,
        };
      })
      .sort((a, b) => Number(b.order.number) - Number(a.order.number));

    const totalCobrado = rows.reduce((acc, r) => acc + r.valorCobrado, 0);
    const totalCustos = rows.reduce((acc, r) => acc + r.custoCompras, 0);
    const totalLucro = totalCobrado - totalCustos;
    const margemMedia = totalCobrado > 0 ? (totalLucro / totalCobrado) * 100 : 0;

    return {
      rows,
      totalCobrado,
      totalCustos,
      totalLucro,
      margemMedia,
    };
  }, [
    orders,
    transactions,
    purchases,
    reportCashTotals.activeTxPeriodo,
    reportPeriod,
    todaySP,
    start7DaysSP,
    start30DaysSP,
    monthStartSP,
    normalizedCustomStart,
    normalizedCustomEnd,
  ]);

  const recurrenceSummary = useMemo(() => {
    const active = recurringExpenses.filter((r) => r.status === 'Ativa');
    const mensalEstimado = active.reduce((acc, r) => {
      if (r.frequencia === 'Quinzenal') return acc + r.valorPadrao * 2;
      if (r.frequencia === 'Semanal') return acc + r.valorPadrao * 4;
      if (r.frequencia === 'Anual') return acc + r.valorPadrao / 12;
      return acc + r.valorPadrao;
    }, 0);
    const generatedThisMonth = transactions.filter(
      (t) =>
        !t.estornado &&
        Boolean(t.recorrenciaId) &&
        Boolean(t.competenciaMes?.startsWith(targetMonthYM))
    ).length;

    return {
      activeCount: active.length,
      mensalEstimado,
      generatedThisMonth,
    };
  }, [recurringExpenses, transactions, targetMonthYM]);

  // =========================================================================
  // HANDLERS
  // =========================================================================
  const handleOpenModal = (type: TransactionType) => {
    setEditingTx(null);
    setModalInitialType(type);
    setModalOpen(true);
  };

  const handleOpenEditModal = (tx: FinancialTransaction) => {
    setEditingTx(tx);
    setModalInitialType(tx.tipo);
    setModalOpen(true);
  };

  const handleExportCSV = async (listToExport?: FinancialTransaction[], label?: string) => {
    const targetList = listToExport || reportTransactions;
    const targetLabel = label || reportPeriod;
    await oficinaService.exportFinanceCsv(targetLabel, targetList);
    setFeedback({
      text: `Backup CSV financeiro (${targetList.length} lançamentos) exportado com sucesso.`,
    });
  };

  const handleSettle = (tx: FinancialTransaction) => {
    setSettleTargetTx(tx);
  };

  const handleReverse = async (tx: FinancialTransaction) => {
    await onReverseTransaction(tx.id);
    setFeedback({
      text:
        tx.tipo === 'Receita' && tx.osNumero
          ? `Lançamento "${tx.descricao}" estornado e OS #${tx.osNumero} liberada para novo lançamento no caixa.`
          : `Lançamento "${tx.descricao}" marcado como Estornado e removido dos totais.`,
    });
  };

  // Purchase Handlers
  const openNewPurchaseModal = () => {
    setEditingPurchase(null);
    setPurDescricao('');
    setPurFornecedor('');
    setPurNotaRecibo('');
    setPurData(getTodaySP());
    setPurValorStr('');
    setPurOsNumero('');
    setPurFormaPagamento(activePaymentMethods[0]?.nome || 'Pix');
    setPurStatusPagamento('Pago / Efetivado');
    setPurObservacoes('');
    setPurchaseModalOpen(true);
  };

  const openEditPurchaseModal = (purchase: PurchaseRecord) => {
    setEditingPurchase(purchase);
    setPurDescricao(purchase.descricao);
    setPurFornecedor(purchase.fornecedor);
    setPurNotaRecibo(purchase.notaRecibo || '');
    setPurData(purchase.data);
    setPurValorStr(purchase.valorTotal.toFixed(2).replace('.', ','));
    setPurOsNumero(purchase.osNumero || '');
    setPurFormaPagamento(purchase.formaPagamento);
    setPurStatusPagamento(purchase.statusPagamento);
    setPurObservacoes(purchase.observacoes || '');
    setPurchaseModalOpen(true);
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purDescricao.trim() || !purFornecedor.trim()) return;
    const normalizedVal = Number(
      purValorStr.replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '')
    );
    if (!Number.isFinite(normalizedVal) || normalizedVal <= 0) return;

    await onUpsertPurchase({
      id: editingPurchase?.id,
      descricao: purDescricao.trim(),
      fornecedor: purFornecedor.trim(),
      notaRecibo: purNotaRecibo.trim() || undefined,
      data: purData,
      valorTotal: normalizedVal,
      osNumero: purOsNumero.trim() || undefined,
      formaPagamento: purFormaPagamento,
      statusPagamento: purStatusPagamento,
      observacoes: purObservacoes.trim() || undefined,
    });

    setPurchaseModalOpen(false);
    setFeedback({
      text: editingPurchase
        ? `Compra "${purDescricao.trim()}" atualizada e sincronizada em Contas a Pagar.`
        : `Compra "${purDescricao.trim()}" salva e lançada automaticamente em Contas a Pagar.`,
      actionSubTab: 'contas-pagar',
    });
  };

  // Payment Method Handlers
  const openNewPmModal = () => {
    setEditingPm(null);
    setPmNome('');
    setPmTipo('Pix');
    setPmTaxaStr('0,00');
    setPmPrazoStr('0');
    setPmAtivo(true);
    setPmModalOpen(true);
  };

  const openEditPmModal = (pm: PaymentMethod) => {
    setEditingPm(pm);
    setPmNome(pm.nome);
    setPmTipo(pm.tipo);
    setPmTaxaStr(pm.taxaPercentual.toFixed(2).replace('.', ','));
    setPmPrazoStr(String(pm.prazoCompensacaoDias));
    setPmAtivo(pm.ativo);
    setPmModalOpen(true);
  };

  const handleSavePaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pmNome.trim()) return;
    const parsedTaxa = Number(pmTaxaStr.replace(',', '.').replace(/[^0-9.]/g, ''));
    const parsedPrazo = Number(pmPrazoStr.replace(/\D/g, ''));
    await onUpsertPaymentMethod({
      id: editingPm?.id,
      nome: pmNome.trim(),
      tipo: pmTipo,
      taxaPercentual: Number.isFinite(parsedTaxa) ? Math.max(0, parsedTaxa) : 0,
      prazoCompensacaoDias: Number.isFinite(parsedPrazo) ? Math.max(0, parsedPrazo) : 0,
      ativo: pmAtivo,
    });
    setPmModalOpen(false);
    setFeedback({
      text: editingPm
        ? `Forma de pagamento "${pmNome.trim()}" atualizada.`
        : `Forma de pagamento "${pmNome.trim()}" cadastrada.`,
    });
  };

  // Recurring Expense Handlers
  const openNewRecModal = () => {
    setEditingRec(null);
    setRecDescricao('');
    setRecCategoria(FIXED_EXPENSE_CATEGORIES[0]);
    setRecValorStr('0,00');
    setRecFrequencia('Mensal');
    setRecDiaStr('10');
    setRecFormaPagamento(activePaymentMethods[0]?.nome || 'Pix');
    setRecStatus('Ativa');
    setRecModalOpen(true);
  };

  const openEditRecModal = (rule: RecurringExpenseRule) => {
    setEditingRec(rule);
    setRecDescricao(rule.descricao);
    setRecCategoria(rule.categoria);
    setRecValorStr(rule.valorPadrao.toFixed(2).replace('.', ','));
    setRecFrequencia(rule.frequencia);
    setRecDiaStr(String(rule.diaVencimento));
    setRecFormaPagamento(rule.formaPagamento);
    setRecStatus(rule.status);
    setRecModalOpen(true);
  };

  const handleSaveRecurringRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recDescricao.trim()) return;
    const parsedValor = Number(
      recValorStr.replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '')
    );
    const parsedDia = Math.min(31, Math.max(1, Number(recDiaStr.replace(/\D/g, '')) || 1));
    await onUpsertRecurringExpense({
      id: editingRec?.id,
      descricao: recDescricao.trim(),
      categoria: recCategoria,
      valorPadrao: Number.isFinite(parsedValor) ? Math.max(0, parsedValor) : 0,
      frequencia: recFrequencia,
      diaVencimento: parsedDia,
      formaPagamento: recFormaPagamento,
      status: recStatus,
      ultimoMesGerado: editingRec?.ultimoMesGerado,
    });
    setRecModalOpen(false);
    setFeedback({
      text: editingRec
        ? `Conta fixa "${recDescricao.trim()}" atualizada.`
        : `Conta fixa "${recDescricao.trim()}" adicionada às recorrências.`,
    });
  };

  const handleGenerateMonthly = async () => {
    const res = await onGenerateMonthlyRecurring(targetMonthYM);
    if (res.createdCount === 0 && res.skippedCount === 0) {
      setFeedback({
        text: `Nenhuma regra ativa cadastrada para gerar lançamentos em ${res.monthLabel}.`,
      });
      return;
    }
    if (res.createdCount === 0) {
      setFeedback({
        text: `Todas as ${res.skippedCount} parcelas de ${res.monthLabel} já haviam sido geradas em Contas a Pagar (sem duplicidade).`,
        actionSubTab: 'contas-pagar',
      });
      return;
    }
    setFeedback({
      text: `${res.createdCount} lançamento(s) pendente(s) gerado(s) para ${res.monthLabel} em Contas a Pagar${
        res.skippedCount > 0 ? ` (${res.skippedCount} já existente(s) ignorado(s))` : ''
      }.`,
      actionSubTab: 'contas-pagar',
    });
  };

  const renderPeriodFilter = (
    value: FinancePeriodFilter,
    onChange: (next: FinancePeriodFilter) => void
  ) => (
    <div
      role="group"
      aria-label="Filtro de período"
      className="grid grid-cols-3 sm:grid-cols-5 gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] w-full lg:w-auto"
    >
      {[
        { key: 'hoje' as FinancePeriodFilter, label: 'Hoje' },
        { key: '7dias' as FinancePeriodFilter, label: '7 dias' },
        { key: '30dias' as FinancePeriodFilter, label: '30 dias' },
        { key: 'mes' as FinancePeriodFilter, label: 'Este Mês' },
        { key: 'todos' as FinancePeriodFilter, label: 'Todos' },
      ].map((item) => {
        const active = value === item.key;
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.key)}
            className={`min-h-[40px] px-3 py-1.5 rounded-md font-label text-label-sm transition-colors whitespace-nowrap ${
              active
                ? 'bg-[#0052CC] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );

  const renderReportPeriodFilter = () => (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
      <div
        role="group"
        aria-label="Filtro de período dos relatórios"
        className="grid grid-cols-3 sm:grid-cols-5 gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] w-full lg:w-auto"
      >
        {[
          { key: 'hoje' as ReportPeriodFilter, label: 'Hoje' },
          { key: '7dias' as ReportPeriodFilter, label: 'Últ. 7 dias' },
          { key: '30dias' as ReportPeriodFilter, label: 'Últ. 30 dias' },
          { key: 'mes' as ReportPeriodFilter, label: 'Este Mês' },
          { key: 'personalizado' as ReportPeriodFilter, label: 'Personalizado' },
        ].map((item) => {
          const active = reportPeriod === item.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => setReportPeriod(item.key)}
              className={`min-h-[40px] px-3 py-1.5 rounded-md font-label text-label-sm transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0052CC] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {reportPeriod === 'personalizado' && (
        <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
          <label className="flex items-center gap-1.5 px-2">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">De</span>
            <input
              type="date"
              aria-label="Data inicial do relatório"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value || monthStartSP)}
              className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded px-2 py-1 text-[var(--text-primary)] font-mono text-label-md focus:border-[#0052CC] focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-1.5 px-2">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">Até</span>
            <input
              type="date"
              aria-label="Data final do relatório"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value || todaySP)}
              className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded px-2 py-1 text-[var(--text-primary)] font-mono text-label-md focus:border-[#0052CC] focus:outline-none"
            />
          </label>
        </div>
      )}
    </div>
  );

  const renderStatusPill = (status: EffectiveTxStatus) => {
    if (status === 'estornado') {
      return (
        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/30 font-label text-label-sm">
          Estornado
        </span>
      );
    }
    if (status === 'vencido') {
      return (
        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/45 font-label text-label-sm">
          Vencido
        </span>
      );
    }
    if (status === 'pendente') {
      return (
        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#3A280A] text-[#FBBF24] border border-[#F59E0B]/40 font-label text-label-sm">
          Pendente
        </span>
      );
    }
    return (
      <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40 font-label text-label-sm">
        Pago
      </span>
    );
  };

  const meta = SUBTAB_META[activeSubTab];
  const resolvedWorkshopName = workshopSettings?.nome || workshopName;
  const resolvedAddress = workshopSettings ? formatWorkshopFullAddress(workshopSettings) : '';

  return (
    <>
      <div
        className={
          reportPrintOpen
            ? 'no-print flex flex-col gap-gutter-xl'
            : 'flex flex-col gap-gutter-xl'
        }
      >
      {/* Navegação rápida das sub-abas do Financeiro no Mobile / Tablet */}
      <nav
        aria-label="Sub-abas do Financeiro"
        className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
      >
        {FINANCE_SUB_ITEMS.filter((sub) => allowedSubTabs.includes(sub.key)).map((sub) => {
          const active = activeSubTab === sub.key;
          return (
            <button
              key={sub.key}
              type="button"
              onClick={() => onChangeSubTab(sub.key)}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-md font-label text-label-sm whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? 'bg-[#0052CC] text-white border-[#1A73E8]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon name={sub.icon} className="text-[16px]" />
              <span>{sub.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Cabeçalho contextual da sub-aba ativa */}
      <section aria-label="Cabeçalho do Financeiro" className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-2 text-[#1A73E8] font-label text-label-md">
              <span>Financeiro</span>
              <Icon name="chevron_right" className="text-[16px]" />
              <span className="text-[var(--text-primary)]">{meta.title}</span>
            </div>
            <h1 className="font-headline text-headline-lg text-[var(--text-primary)]">
              {meta.title}
            </h1>
            <p className="font-body text-body-md text-[var(--text-secondary)]">{meta.subtitle}</p>
          </div>

          {activeSubTab === 'visao-geral' && (
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => handleExportCSV(visibleReceivables, 'contas-a-receber')}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                <Icon name="download" className="text-[18px]" />
                <span>Exportar CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenModal('Receita')}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#18B818] text-[#041508] font-medium font-label text-label-md hover:bg-[#1FD01F] transition-colors"
              >
                <Icon name="add" className="text-[20px]" />
                <span>+ Nova Receita</span>
              </button>
            </div>
          )}

          {activeSubTab === 'contas-pagar' && (
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => handleExportCSV(visiblePayables, 'contas-a-pagar')}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                <Icon name="download" className="text-[18px]" />
                <span>Exportar CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenModal('Despesa')}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#0052CC] text-white font-medium font-label text-label-md hover:bg-[#1A73E8] transition-colors"
              >
                <Icon name="add" className="text-[20px]" />
                <span>+ Nova Despesa</span>
              </button>
            </div>
          )}

          {activeSubTab === 'compras' && (
            <button
              type="button"
              onClick={openNewPurchaseModal}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#0052CC] text-white font-medium font-label text-label-lg hover:bg-[#1A73E8] transition-colors shrink-0"
            >
              <Icon name="add_shopping_cart" className="text-[20px]" />
              <span>+ Nova Compra</span>
            </button>
          )}

          {(activeSubTab === 'relatorios' || activeSubTab === 'lucro') &&
            renderReportPeriodFilter()}

          {activeSubTab === 'formas-pagamento' && (
            <button
              type="button"
              onClick={openNewPmModal}
              className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-5 py-2 rounded-lg bg-[#0052CC] text-white font-medium font-label text-label-lg hover:bg-[#1A73E8] transition-colors shrink-0"
            >
              <Icon name="add" className="text-[20px]" />
              <span>+ Nova Forma de Pagamento</span>
            </button>
          )}

          {activeSubTab === 'recorrencia' && (
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <label className="flex items-center gap-2 px-3 min-h-[44px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <span className="font-label text-label-sm text-[var(--text-secondary)] whitespace-nowrap">
                  Mês ref.:
                </span>
                <input
                  type="month"
                  value={targetMonthYM}
                  onChange={(e) => setTargetMonthYM(e.target.value || getTodaySP().slice(0, 7))}
                  className="bg-transparent text-[var(--text-primary)] font-mono text-mono-md focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={handleGenerateMonthly}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-4 py-2 rounded-lg bg-[#18B818] text-[#041508] font-medium font-label text-label-md hover:bg-[#1FD01F] transition-colors"
              >
                <Icon name="bolt" className="text-[20px]" />
                <span>Gerar Lançamentos do Mês</span>
              </button>
              <button
                type="button"
                onClick={openNewRecModal}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                <Icon name="add" className="text-[20px]" />
                <span>+ Nova Conta Fixa</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-[#0E2B52] text-[#93C5FD] p-gutter-md border border-[var(--color-blue-bright)]/40 flex flex-wrap items-center justify-between gap-gutter-sm"
        >
          <div className="flex items-center gap-gutter-sm">
            <Icon name="info" className="text-[20px] shrink-0" />
            <p className="font-body text-body-md">{feedback.text}</p>
          </div>
          <div className="flex items-center gap-3 ml-auto">
            {feedback.actionSubTab && allowedSubTabs.includes(feedback.actionSubTab) && (
              <button
                type="button"
                onClick={() => {
                  const target = feedback.actionSubTab!;
                  setFeedback(null);
                  onChangeSubTab(target);
                }}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-[#0052CC] text-white font-medium font-label text-label-sm hover:bg-[#1A73E8] transition-colors"
              >
                Ver em Contas a Pagar
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="bg-transparent border-0 px-2 py-1 rounded-md font-label text-label-md hover:bg-white/10 transition-colors"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-ABA 1: CONTAS A RECEBER (visao-geral)                           */}
      {/* =================================================================== */}
      {activeSubTab === 'visao-geral' && (
        <div className="flex flex-col gap-gutter-lg">
          {/* 3 Cards Rápidos no Topo */}
          <section
            aria-label="Indicadores de contas a receber"
            className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md lg:gap-gutter-lg"
          >
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-[var(--text-secondary)]">
                  Recebido no Período
                </span>
                <Icon name="arrow_upward" className="text-[20px] text-[var(--color-green-bright)]" />
              </div>
              <span className="font-headline text-headline-md text-[var(--color-green-bright)] tabular-nums">
                {formatBRL(receivablesKpis.recebido)}
              </span>
            </article>

            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-[var(--text-secondary)]">
                  A Receber (Em aberto)
                </span>
                <Icon name="schedule" className="text-[20px] text-[#FBBF24]" />
              </div>
              <span className="font-headline text-headline-md text-[#FBBF24] tabular-nums">
                {formatBRL(receivablesKpis.aReceber)}
              </span>
            </article>

            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-[var(--text-secondary)]">
                  Vencidas
                </span>
                <Icon name="warning" className="text-[20px] text-[#FCA5A5]" />
              </div>
              <span className="font-headline text-headline-md text-[#FCA5A5] tabular-nums">
                {formatBRL(receivablesKpis.vencidas)}
              </span>
            </article>
          </section>

          {/* Barra de Filtros */}
          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-gutter-md">
              {renderPeriodFilter(period, setPeriod)}

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'all', label: 'Todos' },
                    { key: 'pago', label: 'Pago' },
                    { key: 'pendente', label: 'Pendente' },
                    { key: 'vencido', label: 'Vencido' },
                    { key: 'estornado', label: 'Estornado' },
                  ] as { key: LedgerStatusFilter; label: string }[]
                ).map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setRecStatusFilter(st.key)}
                    className={`min-h-[38px] px-3 py-1 rounded-md font-label text-label-sm border transition-colors ${
                      recStatusFilter === st.key
                        ? 'bg-[#0052CC] text-white border-[#1A73E8]'
                        : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              <div className="md:col-span-2 relative">
                <Icon
                  name="search"
                  className="text-[18px] text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2"
                />
                <input
                  type="text"
                  value={recSearch}
                  onChange={(e) => setRecSearch(e.target.value)}
                  placeholder="Buscar por Cliente, Placa, Nº OS ou descrição..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filtrar por forma de pagamento"
                value={recPaymentFilter}
                onChange={(e) => setRecPaymentFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
              >
                <option value="all">Todas as formas de pagamento</option>
                {paymentOptionsForFilter.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Listagem Contas a Receber */}
          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex items-center justify-between pb-gutter-md border-b border-[var(--border-color)]">
              <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                Receitas & Lançamentos de OS
              </h2>
              <span className="font-label text-label-md text-[var(--text-secondary)] tabular-nums">
                {visibleReceivables.length} registro(s)
              </span>
            </header>

            {visibleReceivables.length === 0 ? (
              <div className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-xl text-center">
                <p className="font-body text-body-md text-[var(--text-secondary)]">
                  Nenhuma receita encontrada para os filtros selecionados.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-gutter-sm pr-gutter-md font-label text-label-md">
                          Data / Venc.
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Descrição / Cliente / OS
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Pagamento
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">Status</th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md text-right">
                          Valor
                        </th>
                        <th className="py-gutter-sm pl-gutter-md font-label text-label-md text-right">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {visibleReceivables.map((tx) => {
                        const effectiveStatus = resolveTxStatus(tx, todaySP);
                        const isReversed = effectiveStatus === 'estornado';
                        const isOpen =
                          effectiveStatus === 'pendente' || effectiveStatus === 'vencido';
                        const linkedOrder = tx.osNumero
                          ? orderByNumber.get(tx.osNumero)
                          : undefined;
                        const clientLabel = tx.clienteNome || linkedOrder?.cliente;
                        const plateLabel = tx.placa || linkedOrder?.placa;
                        return (
                          <tr
                            key={tx.id}
                            className={
                              isReversed
                                ? 'bg-[var(--bg-primary)]/60 opacity-65'
                                : 'hover:bg-[var(--bg-elevated)]/60 transition-colors'
                            }
                          >
                            <td className="py-gutter-md pr-gutter-md font-mono text-mono-md text-[var(--text-secondary)] tabular-nums">
                              <div className="flex flex-col">
                                <span>{formatDateBR(tx.data)}</span>
                                {tx.dataVencimento && tx.dataVencimento !== tx.data && (
                                  <span className="text-[11px] text-[#FBBF24]">
                                    Venc.: {formatDateBR(tx.dataVencimento)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <div className="flex flex-col gap-0.5">
                                <div className="flex items-center flex-wrap gap-2">
                                  <span
                                    className={`font-body text-body-md text-[var(--text-primary)] ${
                                      isReversed ? 'line-through' : ''
                                    }`}
                                  >
                                    {tx.descricao}
                                  </span>
                                  {tx.osNumero && (
                                    <span className="inline-flex px-2 py-0.5 rounded bg-[#0E2B52] text-[#93C5FD] border border-[#1A73E8]/40 font-mono text-[11px]">
                                      OS #{tx.osNumero}
                                    </span>
                                  )}
                                </div>
                                {(clientLabel || plateLabel) && (
                                  <span className="font-label text-label-sm text-[var(--text-secondary)]">
                                    {[clientLabel, plateLabel].filter(Boolean).join(' • ')}
                                  </span>
                                )}
                                {tx.observacoes && tx.observacoes.trim() && (
                                  <span className="font-body text-label-sm text-[var(--text-secondary)]">
                                    Obs.: {tx.observacoes.trim()}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <span className="inline-flex px-2.5 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-label text-label-sm">
                                {tx.formaPagamento}
                              </span>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              {renderStatusPill(effectiveStatus)}
                            </td>
                            <td
                              title={getSettlementBreakdownMeta(tx).tooltip}
                              className={`py-gutter-md px-gutter-md text-right font-mono text-mono-md tabular-nums ${
                                isReversed
                                  ? 'text-[var(--text-secondary)] line-through'
                                  : 'text-[var(--color-green-bright)]'
                              }`}
                            >
                              <span>+ {formatBRL(tx.valor)}</span>
                              {getSettlementBreakdownMeta(tx).summary && (
                                <span className="block font-label text-[11px] font-normal text-[var(--text-secondary)] mt-0.5">
                                  {getSettlementBreakdownMeta(tx).summary}
                                </span>
                              )}
                            </td>
                            <td className="py-gutter-md pl-gutter-md text-right">
                              <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                                {linkedOrder && (
                                  <>
                                    {canViewPatio && (
                                      <button
                                        type="button"
                                        onClick={() => onEditOrder(linkedOrder.id)}
                                        title="Abrir Ordem de Serviço"
                                        className="bg-transparent border-0 px-2 py-1 rounded-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 font-label text-label-sm transition-colors"
                                      >
                                        Ver OS
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onPrintOrder(linkedOrder)}
                                      title="Imprimir Comprovante A4 da OS"
                                      className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 font-label text-label-sm inline-flex items-center gap-1 transition-colors"
                                    >
                                      <Icon name="print" className="text-[15px]" />
                                      <span>Imprimir</span>
                                    </button>
                                  </>
                                )}
                                {!isReversed && isOpen && (
                                  <button
                                    type="button"
                                    onClick={() => handleSettle(tx)}
                                    className="bg-transparent border-0 px-2 py-1 rounded-md text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10 font-label text-label-sm transition-colors whitespace-nowrap"
                                  >
                                    Dar Baixa
                                  </button>
                                )}
                                {!isReversed && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditModal(tx)}
                                      className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleReverse(tx)}
                                      className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                                    >
                                      Estornar
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="lg:hidden flex flex-col gap-gutter-md">
                  {visibleReceivables.map((tx) => {
                    const effectiveStatus = resolveTxStatus(tx, todaySP);
                    const isReversed = effectiveStatus === 'estornado';
                    const isOpen =
                      effectiveStatus === 'pendente' || effectiveStatus === 'vencido';
                    const linkedOrder = tx.osNumero
                      ? orderByNumber.get(tx.osNumero)
                      : undefined;
                    const clientLabel = tx.clienteNome || linkedOrder?.cliente;
                    const plateLabel = tx.placa || linkedOrder?.placa;
                    return (
                      <article
                        key={tx.id}
                        className={`rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-3 ${
                          isReversed ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-col gap-1">
                            <span
                              className={`font-title text-title-md text-[var(--text-primary)] ${
                                isReversed ? 'line-through' : ''
                              }`}
                            >
                              {tx.descricao}
                            </span>
                            <span className="font-body text-label-md text-[var(--text-secondary)]">
                              {formatDateBR(tx.data)}
                              {tx.dataVencimento && tx.dataVencimento !== tx.data
                                ? ` • Venc.: ${formatDateBR(tx.dataVencimento)}`
                                : ''}
                            </span>
                            {(clientLabel || plateLabel || tx.osNumero) && (
                              <span className="font-label text-label-sm text-[#93C5FD]">
                                {[
                                  tx.osNumero ? `OS #${tx.osNumero}` : '',
                                  clientLabel,
                                  plateLabel,
                                ]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </span>
                            )}
                          </div>
                          <div
                            title={getSettlementBreakdownMeta(tx).tooltip}
                            className="text-right shrink-0"
                          >
                            <span
                              className={`font-mono text-mono-md tabular-nums ${
                                isReversed
                                  ? 'text-[var(--text-secondary)] line-through'
                                  : 'text-[var(--color-green-bright)]'
                              }`}
                            >
                              + {formatBRL(tx.valor)}
                            </span>
                            {getSettlementBreakdownMeta(tx).summary && (
                              <span className="block font-label text-[10px] text-[var(--text-secondary)] mt-0.5">
                                {getSettlementBreakdownMeta(tx).summary}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-label text-label-sm">
                              {tx.formaPagamento}
                            </span>
                            {renderStatusPill(effectiveStatus)}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 ml-auto">
                            {linkedOrder && (
                              <>
                                {canViewPatio && (
                                  <button
                                    type="button"
                                    onClick={() => onEditOrder(linkedOrder.id)}
                                    className="bg-transparent border-0 px-2 py-1 rounded-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 font-label text-label-sm transition-colors"
                                  >
                                    Ver OS
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onPrintOrder(linkedOrder)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                                >
                                  Imprimir
                                </button>
                              </>
                            )}
                            {!isReversed && isOpen && (
                              <button
                                type="button"
                                onClick={() => handleSettle(tx)}
                                className="bg-transparent border-0 px-2 py-1 rounded-md text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10 font-label text-label-sm transition-colors"
                              >
                                Dar Baixa
                              </button>
                            )}
                            {!isReversed && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(tx)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReverse(tx)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                                >
                                  Estornar
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-ABA 2: CONTAS A PAGAR (contas-pagar)                            */}
      {/* =================================================================== */}
      {activeSubTab === 'contas-pagar' && (
        <div className="flex flex-col gap-gutter-lg">
          {/* 3 Cards Rápidos no Topo */}
          <section
            aria-label="Indicadores de contas a pagar"
            className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md lg:gap-gutter-lg"
          >
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-[var(--text-secondary)]">
                  Pago no Período
                </span>
                <Icon
                  name="check_circle"
                  className="text-[20px] text-[var(--color-green-bright)]"
                />
              </div>
              <span className="font-headline text-headline-md text-[#FCA5A5] tabular-nums">
                {formatBRL(payablesKpis.pago)}
              </span>
            </article>

            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-[var(--text-secondary)]">
                  A Pagar (Em aberto)
                </span>
                <Icon name="schedule" className="text-[20px] text-[#FBBF24]" />
              </div>
              <span className="font-headline text-headline-md text-[#FBBF24] tabular-nums">
                {formatBRL(payablesKpis.aPagar)}
              </span>
            </article>

            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-[var(--text-secondary)]">
                  Vencidas
                </span>
                <Icon name="warning" className="text-[20px] text-[#FCA5A5]" />
              </div>
              <span className="font-headline text-headline-md text-[#FCA5A5] tabular-nums">
                {formatBRL(payablesKpis.vencidas)}
              </span>
            </article>
          </section>

          {/* Barra de Filtros */}
          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-gutter-md">
              {renderPeriodFilter(payablesPeriod, setPayablesPeriod)}

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'all', label: 'Todos' },
                    { key: 'pago', label: 'Pago' },
                    { key: 'pendente', label: 'Pendente' },
                    { key: 'vencido', label: 'Vencido' },
                    { key: 'estornado', label: 'Estornado' },
                  ] as { key: LedgerStatusFilter; label: string }[]
                ).map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setPayablesStatusFilter(st.key)}
                    className={`min-h-[38px] px-3 py-1 rounded-md font-label text-label-sm border transition-colors ${
                      payablesStatusFilter === st.key
                        ? 'bg-[#0052CC] text-white border-[#1A73E8]'
                        : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md">
              <div className="md:col-span-2 relative">
                <Icon
                  name="search"
                  className="text-[18px] text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2"
                />
                <input
                  type="text"
                  value={payablesSearch}
                  onChange={(e) => setPayablesSearch(e.target.value)}
                  placeholder="Buscar descrição, fornecedor, NF ou OS..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filtrar por categoria"
                value={payablesCategoryFilter}
                onChange={(e) => setPayablesCategoryFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
              >
                <option value="all">Todas as categorias</option>
                {payablesCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por forma de pagamento"
                value={payablesPaymentFilter}
                onChange={(e) => setPayablesPaymentFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
              >
                <option value="all">Todas as formas de pagamento</option>
                {paymentOptionsForFilter.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Listagem Contas a Pagar */}
          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex flex-wrap items-center justify-between gap-2 pb-gutter-md border-b border-[var(--border-color)]">
              <div className="flex items-center gap-3">
                <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                  Despesas, Contas Fixas e Compras
                </h2>
                <span className="font-label text-label-md text-[var(--text-secondary)] tabular-nums">
                  {visiblePayables.length} registro(s)
                </span>
              </div>
              <div className="flex items-center gap-3">
                {allowedSubTabs.includes('recorrencia') && (
                  <button
                    type="button"
                    onClick={() => onChangeSubTab('recorrencia')}
                    className="font-label text-label-sm text-[#60A5FA] hover:underline"
                  >
                    Frequência / Recorrência →
                  </button>
                )}
                {allowedSubTabs.includes('compras') && (
                  <button
                    type="button"
                    onClick={() => onChangeSubTab('compras')}
                    className="font-label text-label-sm text-[#60A5FA] hover:underline"
                  >
                    Ir para Compras →
                  </button>
                )}
              </div>
            </header>

            {visiblePayables.length === 0 ? (
              <div className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-xl text-center">
                <p className="font-body text-body-md text-[var(--text-secondary)]">
                  Nenhuma despesa encontrada para os filtros selecionados.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-gutter-sm pr-gutter-md font-label text-label-md">
                          Data / Venc.
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Descrição / Origem
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Categoria
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Pagamento
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">Status</th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md text-right">
                          Valor
                        </th>
                        <th className="py-gutter-sm pl-gutter-md font-label text-label-md text-right">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {visiblePayables.map((tx) => {
                        const effectiveStatus = resolveTxStatus(tx, todaySP);
                        const isReversed = effectiveStatus === 'estornado';
                        const isOpen =
                          effectiveStatus === 'pendente' || effectiveStatus === 'vencido';
                        const isRecurring = Boolean(tx.recorrenciaId);
                        const isPurchase =
                          Boolean(tx.compraId) ||
                          tx.categoria === 'Compra de Peças / Fornecedor';
                        return (
                          <tr
                            key={tx.id}
                            className={
                              isReversed
                                ? 'bg-[var(--bg-primary)]/60 opacity-65'
                                : 'hover:bg-[var(--bg-elevated)]/60 transition-colors'
                            }
                          >
                            <td className="py-gutter-md pr-gutter-md font-mono text-mono-md text-[var(--text-secondary)] tabular-nums">
                              <div className="flex flex-col">
                                <span>{formatDateBR(tx.dataVencimento || tx.data)}</span>
                                {tx.dataVencimento && tx.dataVencimento !== tx.data && (
                                  <span className="text-[11px] opacity-75">
                                    Lanç.: {formatDateBR(tx.data)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <div className="flex flex-col gap-0.5">
                                <div className="flex items-center flex-wrap gap-2">
                                  <span
                                    className={`font-body text-body-md text-[var(--text-primary)] ${
                                      isReversed ? 'line-through' : ''
                                    }`}
                                  >
                                    {tx.descricao}
                                  </span>
                                  {isRecurring && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0E2B52] text-[#93C5FD] border border-[#0052CC]/50 font-label text-[11px]">
                                      <Icon name="autorenew" className="text-[12px]" />
                                      Fixa / Recorrente
                                    </span>
                                  )}
                                  {isPurchase && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#142C22] text-[#6EE7B7] border border-[#18B818]/40 font-label text-[11px]">
                                      <Icon name="shopping_cart" className="text-[12px]" />
                                      Compra
                                    </span>
                                  )}
                                  {tx.osNumero && (
                                    <span className="inline-flex px-2 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[#93C5FD] font-mono text-[11px]">
                                      OS #{tx.osNumero}
                                    </span>
                                  )}
                                </div>
                                {tx.observacoes && tx.observacoes.trim() && (
                                  <span className="font-body text-label-sm text-[var(--text-secondary)]">
                                    {tx.observacoes.trim()}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-gutter-md px-gutter-md font-body text-body-md text-[var(--text-secondary)]">
                              {tx.categoria}
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <span className="inline-flex px-2.5 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-label text-label-sm">
                                {tx.formaPagamento}
                              </span>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              {renderStatusPill(effectiveStatus)}
                            </td>
                            <td
                              title={getSettlementBreakdownMeta(tx).tooltip}
                              className={`py-gutter-md px-gutter-md text-right font-mono text-mono-md tabular-nums ${
                                isReversed
                                  ? 'text-[var(--text-secondary)] line-through'
                                  : 'text-[#FCA5A5]'
                              }`}
                            >
                              <span>- {formatBRL(tx.valor)}</span>
                              {getSettlementBreakdownMeta(tx).summary && (
                                <span className="block font-label text-[11px] font-normal text-[var(--text-secondary)] mt-0.5">
                                  {getSettlementBreakdownMeta(tx).summary}
                                </span>
                              )}
                            </td>
                            <td className="py-gutter-md pl-gutter-md text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                {!isReversed && isOpen && (
                                  <button
                                    type="button"
                                    onClick={() => handleSettle(tx)}
                                    className="bg-transparent border-0 px-2 py-1 rounded-md text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10 font-label text-label-sm transition-colors whitespace-nowrap"
                                  >
                                    Dar Baixa
                                  </button>
                                )}
                                {!isReversed && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditModal(tx)}
                                      className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleReverse(tx)}
                                      className="bg-transparent border-0 px-2 py-1 rounded-md text-amber-400/85 hover:text-amber-300 hover:bg-amber-400/10 font-label text-label-sm transition-colors"
                                    >
                                      Estornar
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setTxDeleteTarget(tx)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                                >
                                  Excluir
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="lg:hidden flex flex-col gap-gutter-md">
                  {visiblePayables.map((tx) => {
                    const effectiveStatus = resolveTxStatus(tx, todaySP);
                    const isReversed = effectiveStatus === 'estornado';
                    const isOpen =
                      effectiveStatus === 'pendente' || effectiveStatus === 'vencido';
                    const isRecurring = Boolean(tx.recorrenciaId);
                    const isPurchase =
                      Boolean(tx.compraId) ||
                      tx.categoria === 'Compra de Peças / Fornecedor';
                    return (
                      <article
                        key={tx.id}
                        className={`rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-3 ${
                          isReversed ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span
                                className={`font-title text-title-md text-[var(--text-primary)] ${
                                  isReversed ? 'line-through' : ''
                                }`}
                              >
                                {tx.descricao}
                              </span>
                              {isRecurring && (
                                <span className="inline-flex px-2 py-0.5 rounded bg-[#0E2B52] text-[#93C5FD] font-label text-[11px]">
                                  Fixa / Recorrente
                                </span>
                              )}
                              {isPurchase && (
                                <span className="inline-flex px-2 py-0.5 rounded bg-[#142C22] text-[#6EE7B7] font-label text-[11px]">
                                  Compra
                                </span>
                              )}
                            </div>
                            <span className="font-body text-label-md text-[var(--text-secondary)]">
                              Venc.: {formatDateBR(tx.dataVencimento || tx.data)} • {tx.categoria}
                            </span>
                            {tx.observacoes && tx.observacoes.trim() && (
                              <span className="font-body text-label-sm text-[var(--text-secondary)]">
                                {tx.observacoes.trim()}
                              </span>
                            )}
                          </div>
                          <div
                            title={getSettlementBreakdownMeta(tx).tooltip}
                            className="text-right shrink-0"
                          >
                            <span
                              className={`font-mono text-mono-md tabular-nums ${
                                isReversed
                                  ? 'text-[var(--text-secondary)] line-through'
                                  : 'text-[#FCA5A5]'
                              }`}
                            >
                              - {formatBRL(tx.valor)}
                            </span>
                            {getSettlementBreakdownMeta(tx).summary && (
                              <span className="block font-label text-[10px] text-[var(--text-secondary)] mt-0.5">
                                {getSettlementBreakdownMeta(tx).summary}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-label text-label-sm">
                              {tx.formaPagamento}
                            </span>
                            {renderStatusPill(effectiveStatus)}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 ml-auto">
                            {!isReversed && isOpen && (
                              <button
                                type="button"
                                onClick={() => handleSettle(tx)}
                                className="bg-transparent border-0 px-2 py-1 rounded-md text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10 font-label text-label-sm transition-colors"
                              >
                                Dar Baixa
                              </button>
                            )}
                            {!isReversed && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(tx)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReverse(tx)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-amber-400/85 hover:text-amber-300 hover:bg-amber-400/10 font-label text-label-sm transition-colors"
                                >
                                  Estornar
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setTxDeleteTarget(tx)}
                              className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-ABA 3: COMPRAS                                                  */}
      {/* =================================================================== */}
      {activeSubTab === 'compras' && (
        <div className="flex flex-col gap-gutter-lg">
          <div className="rounded-lg bg-[#0E2B52]/70 border border-[#1A73E8]/40 px-gutter-lg py-gutter-md flex items-center gap-3 text-[#93C5FD]">
            <Icon name="sync" className="text-[20px] shrink-0" />
            <p className="font-body text-body-md">
              Toda compra salva aqui lança e sincroniza automaticamente uma despesa em{' '}
              <strong className="text-white">Contas a Pagar</strong>. Vincule uma OS quando a peça
              for comprada para um veículo específico do pátio.
            </p>
          </div>

          <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Total em Compras
              </span>
              <span className="font-headline text-headline-md text-[#FCA5A5] tabular-nums">
                {formatBRL(purchasesKpis.total)}
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Compras Pagas
              </span>
              <span className="font-headline text-headline-md text-[var(--color-green-bright)] tabular-nums">
                {formatBRL(purchasesKpis.pago)}
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Compras Pendentes
              </span>
              <span className="font-headline text-headline-md text-[#FBBF24] tabular-nums">
                {formatBRL(purchasesKpis.pendente)}
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Vinculadas a OS
              </span>
              <span className="font-headline text-headline-md text-[var(--color-blue-bright)] tabular-nums">
                {purchasesKpis.vinculadasOs}
              </span>
            </article>
          </section>

          {/* Filtros de Compras */}
          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-gutter-md">
              {renderPeriodFilter(purchasesPeriod, setPurchasesPeriod)}

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'all', label: 'Todos' },
                    { key: 'pago', label: 'Pago' },
                    { key: 'pendente', label: 'Pendente' },
                    { key: 'vencido', label: 'Vencido' },
                  ] as { key: LedgerStatusFilter; label: string }[]
                ).map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setPurchasesStatusFilter(st.key)}
                    className={`min-h-[38px] px-3 py-1 rounded-md font-label text-label-sm border transition-colors ${
                      purchasesStatusFilter === st.key
                        ? 'bg-[#0052CC] text-white border-[#1A73E8]'
                        : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              <div className="md:col-span-2 relative">
                <Icon
                  name="search"
                  className="text-[18px] text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2"
                />
                <input
                  type="text"
                  value={purchasesSearch}
                  onChange={(e) => setPurchasesSearch(e.target.value)}
                  placeholder="Buscar peça, fornecedor, NF/Recibo ou Nº OS..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filtrar compras por forma de pagamento"
                value={purchasesPaymentFilter}
                onChange={(e) => setPurchasesPaymentFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
              >
                <option value="all">Todas as formas de pagamento</option>
                {paymentOptionsForFilter.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Tabela / Cards de Compras */}
          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex items-center justify-between pb-gutter-md border-b border-[var(--border-color)]">
              <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                Histórico de Compras da Oficina
              </h2>
              <span className="font-label text-label-md text-[var(--text-secondary)] tabular-nums">
                {visiblePurchases.length} compra(s)
              </span>
            </header>

            {visiblePurchases.length === 0 ? (
              <div className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-xl text-center">
                <p className="font-body text-body-md text-[var(--text-secondary)]">
                  Nenhuma compra registrada neste filtro. Clique em &quot;+ Nova Compra&quot; para lançar.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-gutter-sm pr-gutter-md font-label text-label-md">Data</th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Item / Lote & Fornecedor
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          NF / Vínculo OS
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Pagamento
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">Status</th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md text-right">
                          Valor Total
                        </th>
                        <th className="py-gutter-sm pl-gutter-md font-label text-label-md text-right">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {visiblePurchases.map((pur) => {
                        const effectiveStatus = resolveTxStatus(
                          {
                            estornado: pur.estornado,
                            statusPagamento: pur.statusPagamento,
                            data: pur.data,
                          },
                          todaySP
                        );
                        const isReversed = effectiveStatus === 'estornado';
                        const isOpen =
                          effectiveStatus === 'pendente' || effectiveStatus === 'vencido';
                        const linkedOrder = pur.osNumero
                          ? orderByNumber.get(pur.osNumero)
                          : undefined;
                        return (
                          <tr
                            key={pur.id}
                            className={
                              isReversed
                                ? 'bg-[var(--bg-primary)]/60 opacity-65'
                                : 'hover:bg-[var(--bg-elevated)]/60 transition-colors'
                            }
                          >
                            <td className="py-gutter-md pr-gutter-md font-mono text-mono-md text-[var(--text-secondary)] tabular-nums">
                              {formatDateBR(pur.data)}
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <div className="flex flex-col gap-0.5">
                                <span
                                  className={`font-title text-title-md text-[var(--text-primary)] ${
                                    isReversed ? 'line-through' : ''
                                  }`}
                                >
                                  {pur.descricao}
                                </span>
                                <span className="font-body text-label-md text-[var(--text-secondary)]">
                                  Fornecedor: {pur.fornecedor}
                                </span>
                                {pur.observacoes && (
                                  <span className="font-body text-label-sm text-[var(--text-secondary)]">
                                    Obs.: {pur.observacoes}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <div className="flex flex-col gap-1 items-start">
                                {pur.notaRecibo && (
                                  <span className="font-mono text-label-sm text-[var(--text-secondary)]">
                                    NF: {pur.notaRecibo}
                                  </span>
                                )}
                                {pur.osNumero ? (
                                  linkedOrder && canViewPatio ? (
                                    <button
                                      type="button"
                                      onClick={() => onEditOrder(linkedOrder.id)}
                                      className="bg-transparent border-0 px-2 py-0.5 rounded-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 font-mono text-[11px] transition-colors inline-flex items-center gap-1"
                                    >
                                      <span>
                                        OS #{pur.osNumero} • {linkedOrder.placa}
                                      </span>
                                    </button>
                                  ) : (
                                    <span className="inline-flex px-2 py-0.5 rounded bg-[#0E2B52] text-[#93C5FD] font-mono text-[11px]">
                                      OS #{pur.osNumero}
                                      {linkedOrder ? ` • ${linkedOrder.placa}` : ''}
                                    </span>
                                  )
                                ) : (
                                  <span className="font-label text-label-sm text-[var(--text-secondary)]">
                                    Estoque / Oficina
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <span className="inline-flex px-2.5 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-label text-label-sm">
                                {pur.formaPagamento}
                              </span>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              {renderStatusPill(effectiveStatus)}
                            </td>
                            <td className="py-gutter-md px-gutter-md text-right font-mono text-mono-md text-[#FCA5A5] tabular-nums">
                              {formatBRL(pur.valorTotal)}
                            </td>
                            <td className="py-gutter-md pl-gutter-md text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                {!isReversed && isOpen && pur.transactionId && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const linkedTx = transactions.find(
                                        (t) => t.id === pur.transactionId
                                      );
                                      if (linkedTx) {
                                        handleSettle(linkedTx);
                                      } else {
                                        await onSettleTransaction(pur.transactionId!);
                                        setFeedback({
                                          text: `Compra "${pur.descricao}" marcada como paga em Compras e Contas a Pagar.`,
                                        });
                                      }
                                    }}
                                    className="bg-transparent border-0 px-2 py-1 rounded-md text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10 font-label text-label-sm transition-colors whitespace-nowrap"
                                  >
                                    Dar Baixa
                                  </button>
                                )}
                                {!isReversed && (
                                  <button
                                    type="button"
                                    onClick={() => openEditPurchaseModal(pur)}
                                    className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                                  >
                                    Editar
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setPurchaseDeleteTarget(pur)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                                >
                                  Excluir
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards Compras */}
                <div className="lg:hidden flex flex-col gap-gutter-md">
                  {visiblePurchases.map((pur) => {
                    const effectiveStatus = resolveTxStatus(
                      {
                        estornado: pur.estornado,
                        statusPagamento: pur.statusPagamento,
                        data: pur.data,
                      },
                      todaySP
                    );
                    const isReversed = effectiveStatus === 'estornado';
                    const isOpen =
                      effectiveStatus === 'pendente' || effectiveStatus === 'vencido';
                    return (
                      <article
                        key={pur.id}
                        className={`rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-3 ${
                          isReversed ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-col gap-1">
                            <span className="font-title text-title-md text-[var(--text-primary)]">
                              {pur.descricao}
                            </span>
                            <span className="font-body text-label-md text-[var(--text-secondary)]">
                              {formatDateBR(pur.data)} • {pur.fornecedor}
                              {pur.notaRecibo ? ` • NF ${pur.notaRecibo}` : ''}
                            </span>
                            {pur.osNumero && (
                              <span className="font-mono text-label-sm text-[#93C5FD]">
                                Vinculada à OS #{pur.osNumero}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-mono-md text-[#FCA5A5] tabular-nums shrink-0">
                            {formatBRL(pur.valorTotal)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-label text-label-sm">
                              {pur.formaPagamento}
                            </span>
                            {renderStatusPill(effectiveStatus)}
                          </div>
                          <div className="flex items-center gap-1 ml-auto">
                            {!isReversed && isOpen && pur.transactionId && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const linkedTx = transactions.find(
                                    (t) => t.id === pur.transactionId
                                  );
                                  if (linkedTx) {
                                    handleSettle(linkedTx);
                                  } else {
                                    await onSettleTransaction(pur.transactionId!);
                                  }
                                }}
                                className="bg-transparent border-0 px-2 py-1 rounded-md text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10 font-label text-label-sm transition-colors"
                              >
                                Dar Baixa
                              </button>
                            )}
                            {!isReversed && (
                              <button
                                type="button"
                                onClick={() => openEditPurchaseModal(pur)}
                                className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                              >
                                Editar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPurchaseDeleteTarget(pur)}
                              className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-ABA 4: RELATÓRIOS                                               */}
      {/* =================================================================== */}
      {activeSubTab === 'relatorios' && (
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-2 text-[var(--text-secondary)] font-body text-body-md">
              <Icon name="date_range" className="text-[18px] text-[var(--color-blue-bright)]" />
              <span>
                Período analisado:{' '}
                <strong className="text-[var(--text-primary)]">{reportPeriodLabel}</strong>
                {' • '}
                {reportCashTotals.settledTx.length} lançamento(s) efetivado(s)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() =>
                  handleExportCSV(
                    reportTransactions,
                    reportPeriod === 'personalizado'
                      ? `relatorio-${normalizedCustomStart}-a-${normalizedCustomEnd}`
                      : `relatorio-${reportPeriod}`
                  )
                }
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                <Icon name="download" className="text-[18px]" />
                <span>Exportar CSV do Período</span>
              </button>
              <button
                type="button"
                onClick={() => setReportPrintOpen(true)}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#0052CC] text-white font-medium font-label text-label-md hover:bg-[#1A73E8] transition-colors"
              >
                <Icon name="print" className="text-[18px]" />
                <span>Imprimir Relatório Limpo</span>
              </button>
            </div>
          </div>

          {/* Resumo Consolidado (mesmo cálculo do PainelView) */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Total de Entradas
              </span>
              <span className="font-headline text-headline-md text-[var(--color-green-bright)] tabular-nums">
                {formatBRL(reportCashTotals.entradas)}
              </span>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                {reportCashTotals.taxasCartao > 0
                  ? `Líquido em caixa (taxas: -${formatBRL(reportCashTotals.taxasCartao)})`
                  : 'Receitas efetivadas no período'}
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Total de Saídas
              </span>
              <span className="font-headline text-headline-md text-[#FCA5A5] tabular-nums">
                {formatBRL(reportCashTotals.saidas)}
              </span>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                Despesas e compras pagas
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[#1A73E8]/40 p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Saldo do Período
              </span>
              <span
                className={`font-headline text-headline-md tabular-nums ${
                  reportCashTotals.saldo >= 0
                    ? 'text-[var(--color-blue-bright)]'
                    : 'text-[#FCA5A5]'
                }`}
              >
                {formatBRL(reportCashTotals.saldo)}
              </span>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                Entradas menos saídas
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Pendências em Aberto
              </span>
              <span className="font-headline text-headline-md text-[#FBBF24] tabular-nums">
                {formatBRL(reportCashTotals.pendencias)}
              </span>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                Lançamentos pendentes do período
              </span>
            </article>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
            {/* Total por Forma de Pagamento */}
            <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between pb-gutter-sm border-b border-[var(--border-color)]">
                <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                  Total por Forma de Pagamento
                </h2>
                <span className="font-label text-label-sm text-[var(--text-secondary)]">
                  {reportData.byMethod.length} meio(s)
                </span>
              </header>
              {reportData.byMethod.length === 0 ? (
                <p className="font-body text-body-md text-[var(--text-secondary)] py-4">
                  Sem movimentações efetivadas no período selecionado.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-2 pr-3 font-label text-label-sm">Forma</th>
                        <th className="py-2 px-3 font-label text-label-sm text-right">Entradas</th>
                        <th className="py-2 px-3 font-label text-label-sm text-right">Saídas</th>
                        <th className="py-2 pl-3 font-label text-label-sm text-right">Saldo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {reportData.byMethod.map((item) => (
                        <tr key={item.formaPagamento}>
                          <td className="py-3 pr-3">
                            <div className="flex flex-col">
                              <span className="font-body text-body-md text-[var(--text-primary)]">
                                {item.formaPagamento}
                              </span>
                              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                                {item.count} lanç. •{' '}
                                {item.participacaoEntradasPct.toFixed(1).replace('.', ',')}% das entradas
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-mono-sm text-[var(--color-green-bright)] tabular-nums">
                            + {formatBRL(item.receitas)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-mono-sm text-[#FCA5A5] tabular-nums">
                            - {formatBRL(item.despesas)}
                          </td>
                          <td
                            className={`py-3 pl-3 text-right font-mono text-mono-sm tabular-nums ${
                              item.saldo >= 0
                                ? 'text-[var(--text-primary)]'
                                : 'text-[#FCA5A5]'
                            }`}
                          >
                            {formatBRL(item.saldo)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Despesas por Categoria */}
            <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between pb-gutter-sm border-b border-[var(--border-color)]">
                <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                  Despesas por Categoria
                </h2>
                <span className="font-label text-label-sm text-[var(--text-secondary)]">
                  {reportData.expenseCategories.length} categoria(s)
                </span>
              </header>
              {reportData.expenseCategories.length === 0 ? (
                <p className="font-body text-body-md text-[var(--text-secondary)] py-4">
                  Nenhuma despesa efetivada no período selecionado.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-color)]">
                  {reportData.expenseCategories.map((item) => (
                    <div key={item.categoria} className="py-3 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex flex-col min-w-0">
                          <span className="font-body text-body-md text-[var(--text-primary)] truncate">
                            {item.categoria}
                          </span>
                          <span className="font-label text-label-sm text-[var(--text-secondary)]">
                            {item.count} lançamento(s) •{' '}
                            {item.percentual.toFixed(1).replace('.', ',')}% das saídas
                          </span>
                        </div>
                        <span className="font-mono text-mono-md text-[#FCA5A5] tabular-nums shrink-0">
                          - {formatBRL(item.total)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                        <div
                          className="h-full bg-[#FCA5A5]/70 rounded-full"
                          style={{ width: `${Math.min(100, Math.max(4, item.percentual))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-ABA 5: DETALHAMENTO DE LUCRO                                    */}
      {/* =================================================================== */}
      {activeSubTab === 'lucro' && (
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex items-center gap-2 text-[var(--text-secondary)] font-body text-body-md">
            <Icon name="monitoring" className="text-[18px] text-[var(--color-green-bright)]" />
            <span>
              Análise de rentabilidade real em{' '}
              <strong className="text-[var(--text-primary)]">{reportPeriodLabel}</strong>
            </span>
          </div>

          {/* 4 Cards Principais: Faturamento, Custos Diretos, Despesas Operacionais, Lucro Líquido Real */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Faturamento Bruto
              </span>
              <span className="font-headline text-headline-md text-[var(--color-green-bright)] tabular-nums">
                {formatBRL(profitSummary.faturamentoBruto)}
              </span>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                {profitSummary.taxasEstimadas > 0 || profitSummary.descontosConcedidos > 0
                  ? `Líquido em caixa: ${formatBRL(profitSummary.faturamentoLiquidoCaixa)}${
                      profitSummary.descontosConcedidos > 0
                        ? ` • Desc.: -${formatBRL(profitSummary.descontosConcedidos)}`
                        : ''
                    }`
                  : 'Total recebido no período'}
              </span>
            </article>

            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Custos Diretos
              </span>
              <span className="font-headline text-headline-md text-[#FBBF24] tabular-nums">
                - {formatBRL(profitSummary.custosDiretos)}
              </span>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                Compras OS ({formatBRL(profitSummary.comprasOsDiretas)}) + Taxas ({formatBRL(profitSummary.taxasEstimadas)})
              </span>
            </article>

            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Despesas Operacionais / Fixas
              </span>
              <span className="font-headline text-headline-md text-[#FCA5A5] tabular-nums">
                - {formatBRL(profitSummary.despesasOperacionais)}
              </span>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                Contas a pagar e compras de estoque pagas
              </span>
            </article>

            <article className="rounded-lg bg-[var(--bg-surface)] border border-[#1A73E8]/50 p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Lucro Líquido Real
              </span>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span
                  className={`font-headline text-headline-md tabular-nums ${
                    profitSummary.lucroLiquido >= 0
                      ? 'text-[var(--color-blue-bright)]'
                      : 'text-[#FCA5A5]'
                  }`}
                >
                  {formatBRL(profitSummary.lucroLiquido)}
                </span>
                <span
                  className={`inline-flex px-2 py-0.5 rounded font-mono text-label-sm ${
                    profitSummary.margem >= 0
                      ? 'bg-[#0E2B52] text-[#93C5FD]'
                      : 'bg-[#3D1216] text-[#FCA5A5]'
                  }`}
                >
                  Margem {profitSummary.margem.toFixed(1).replace('.', ',')}%
                </span>
              </div>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                Faturamento menos custos e despesas
              </span>
            </article>
          </section>

          {/* Tabela de Lucro por OS */}
          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-gutter-sm border-b border-[var(--border-color)]">
              <div>
                <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                  Lucro por Ordem de Serviço (OS)
                </h2>
                <p className="font-label text-label-sm text-[var(--text-secondary)]">
                  OS concluídas ou lançadas no caixa no período com abatimento de compras vinculadas.
                </p>
              </div>
              <span className="font-label text-label-md text-[var(--text-secondary)] tabular-nums">
                {profitByOs.rows.length} OS(s)
              </span>
            </header>

            {profitByOs.rows.length === 0 ? (
              <div className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-lg text-center">
                <p className="font-body text-body-md text-[var(--text-secondary)]">
                  Nenhuma OS concluída ou lançada no período selecionado.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-2 pr-4 font-label text-label-md">Nº OS</th>
                        <th className="py-2 px-4 font-label text-label-md">Cliente / Placa</th>
                        <th className="py-2 px-4 font-label text-label-md text-right">
                          Valor Cobrado
                        </th>
                        <th className="py-2 px-4 font-label text-label-md text-right">
                          Custo de Compras Vinculadas
                        </th>
                        <th className="py-2 px-4 font-label text-label-md text-right">
                          Lucro da OS
                        </th>
                        <th className="py-2 pl-4 font-label text-label-md text-right">Margem %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {profitByOs.rows.map((row) => (
                        <tr
                          key={row.order.id}
                          className="hover:bg-[var(--bg-elevated)]/60 transition-colors"
                        >
                          <td className="py-3 pr-4">
                            {canViewPatio ? (
                              <button
                                type="button"
                                onClick={() => onEditOrder(row.order.id)}
                                className="bg-transparent border-0 px-2 py-0.5 rounded-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 inline-flex items-center gap-1.5 font-mono text-label-md transition-colors"
                              >
                                <span>OS #{row.order.number}</span>
                                <Icon name="open_in_new" className="text-[14px]" />
                              </button>
                            ) : (
                              <span className="font-mono text-label-md text-[var(--color-blue-bright)]">
                                OS #{row.order.number}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-col">
                              <span className="font-title text-title-md text-[var(--text-primary)]">
                                {row.order.cliente}
                              </span>
                              <span className="font-mono text-label-sm text-[var(--text-secondary)]">
                                {row.order.placa} • {row.order.modelo} •{' '}
                                {row.launchedInCashier ? 'Lançada no Caixa' : row.order.status}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
                            <span>{formatBRL(row.valorCobrado)}</span>
                            {(row.totalDesconto > 0 || row.totalTaxa > 0) && (
                              <span className="block font-label text-[11px] font-normal text-[var(--text-secondary)]">
                                Bruto {formatBRL(row.totalBruto)}
                                {row.totalDesconto > 0 ? ` · Desc. -${formatBRL(row.totalDesconto)}` : ''}
                                {row.totalTaxa > 0 ? ` · Taxa -${formatBRL(row.totalTaxa)}` : ''}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-mono-md text-[#FBBF24] tabular-nums">
                            {row.custoCompras > 0 ? `- ${formatBRL(row.custoCompras)}` : formatBRL(0)}
                            {row.linkedPurchaseCount > 0 && (
                              <span className="block font-label text-label-sm text-[var(--text-secondary)]">
                                {row.linkedPurchaseCount} compra(s)
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono text-mono-md tabular-nums ${
                              row.lucroOs >= 0
                                ? 'text-[var(--color-green-bright)]'
                                : 'text-[#FCA5A5]'
                            }`}
                          >
                            {formatBRL(row.lucroOs)}
                          </td>
                          <td className="py-3 pl-4 text-right font-mono text-mono-md tabular-nums">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full font-mono text-label-sm ${
                                row.margemPct >= 30
                                  ? 'bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40'
                                  : row.margemPct >= 0
                                    ? 'bg-[#0E2B52] text-[#93C5FD] border border-[#1A73E8]/40'
                                    : 'bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/40'
                              }`}
                            >
                              {row.margemPct.toFixed(1).replace('.', ',')}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-[var(--border-color)] bg-[var(--bg-primary)]/70">
                        <td
                          colSpan={2}
                          className="py-3 pr-4 font-title text-title-md text-[var(--text-primary)]"
                        >
                          Total Consolidado das OS ({profitByOs.rows.length})
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
                          {formatBRL(profitByOs.totalCobrado)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-mono-md text-[#FBBF24] tabular-nums">
                          - {formatBRL(profitByOs.totalCustos)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono text-mono-md tabular-nums ${
                            profitByOs.totalLucro >= 0
                              ? 'text-[var(--color-green-bright)]'
                              : 'text-[#FCA5A5]'
                          }`}
                        >
                          {formatBRL(profitByOs.totalLucro)}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono text-mono-md text-[#93C5FD] tabular-nums">
                          {profitByOs.margemMedia.toFixed(1).replace('.', ',')}%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Mobile Cards Lucro por OS */}
                <div className="lg:hidden flex flex-col gap-gutter-md">
                  {profitByOs.rows.map((row) => (
                    <article
                      key={row.order.id}
                      className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          {canViewPatio ? (
                            <button
                              type="button"
                              onClick={() => onEditOrder(row.order.id)}
                              className="bg-transparent border-0 px-2 py-0.5 -ml-2 rounded-md font-mono text-label-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 transition-colors"
                            >
                              OS #{row.order.number}
                            </button>
                          ) : (
                            <span className="font-mono text-label-md text-[var(--color-blue-bright)]">
                              OS #{row.order.number}
                            </span>
                          )}
                          <p className="font-title text-title-md text-[var(--text-primary)]">
                            {row.order.cliente}
                          </p>
                          <p className="font-mono text-label-sm text-[var(--text-secondary)]">
                            {row.order.placa} • {row.order.modelo}
                          </p>
                        </div>
                        <span
                          className={`font-mono text-mono-md tabular-nums ${
                            row.lucroOs >= 0
                              ? 'text-[var(--color-green-bright)]'
                              : 'text-[#FCA5A5]'
                          }`}
                        >
                          {formatBRL(row.lucroOs)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)] text-label-sm">
                        <span className="text-[var(--text-secondary)]">
                          Cobrado: <strong className="text-[var(--text-primary)]">{formatBRL(row.valorCobrado)}</strong>
                          {(row.totalDesconto > 0 || row.totalTaxa > 0) && (
                            <span className="block text-[10px]">
                              Bruto {formatBRL(row.totalBruto)}
                              {row.totalDesconto > 0 ? ` · Desc. -${formatBRL(row.totalDesconto)}` : ''}
                              {row.totalTaxa > 0 ? ` · Taxa -${formatBRL(row.totalTaxa)}` : ''}
                            </span>
                          )}
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          Compras OS: <strong className="text-[#FBBF24]">{formatBRL(row.custoCompras)}</strong>
                        </span>
                        <span className="font-mono text-[#93C5FD]">
                          Margem {row.margemPct.toFixed(1).replace('.', ',')}%
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
              Impacto de Taxas por Forma de Pagamento (Receitas)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                    <th className="py-2 pr-4 font-label text-label-md">Forma de Pagamento</th>
                    <th className="py-2 px-4 font-label text-label-md text-right">Bruto</th>
                    <th className="py-2 px-4 font-label text-label-md text-right">Taxa (%)</th>
                    <th className="py-2 px-4 font-label text-label-md text-right">Taxa (Real / Est.)</th>
                    <th className="py-2 pl-4 font-label text-label-md text-right">Líquido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {reportData.byMethod
                    .filter((m) => m.receitas > 0 || m.receitasBrutas > 0)
                    .map((m) => (
                      <tr key={m.formaPagamento}>
                        <td className="py-3 pr-4 font-body text-body-md text-[var(--text-primary)]">
                          {m.formaPagamento}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
                          {formatBRL(m.receitasBrutas)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-mono-md text-[var(--text-secondary)] tabular-nums">
                          {m.taxaPercentual.toFixed(2).replace('.', ',')}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-mono-md text-[#FBBF24] tabular-nums">
                          - {formatBRL(m.taxaEstimada)}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono text-mono-md text-[var(--color-green-bright)] tabular-nums">
                          {formatBRL(m.liquidoAposTaxa)}
                        </td>
                      </tr>
                    ))}
                  {reportData.byMethod.filter((m) => m.receitas > 0 || m.receitasBrutas > 0).length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center font-body text-body-md text-[var(--text-secondary)]"
                      >
                        Nenhuma receita efetivada no período para calcular taxas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-ABA 6: FORMAS DE PAGAMENTO (CRUD GLOBAL)                        */}
      {/* =================================================================== */}
      {activeSubTab === 'formas-pagamento' && (
        <div className="flex flex-col gap-gutter-lg">
          <div className="rounded-lg bg-[#0E2B52]/70 border border-[#1A73E8]/40 px-gutter-lg py-gutter-md flex items-center gap-3 text-[#93C5FD]">
            <Icon name="sync" className="text-[20px] shrink-0" />
            <p className="font-body text-body-md">
              As formas de pagamento ativas aqui alimentam automaticamente os seletores de{' '}
              <strong className="text-white">Lançar no Caixa</strong> (Pátio e Editar OS),{' '}
              <strong className="text-white">Contas a Receber / Pagar</strong>,{' '}
              <strong className="text-white">Compras</strong> e{' '}
              <strong className="text-white">Frequência / Recorrência</strong>.
            </p>
          </div>

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Formas Ativas
              </span>
              <span className="font-headline text-headline-md text-[var(--color-green-bright)] tabular-nums">
                {effectivePaymentMethods.filter((pm) => pm.ativo).length} /{' '}
                {effectivePaymentMethods.length}
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Recebimento Imediato (0 dias)
              </span>
              <span className="font-headline text-headline-md text-[var(--color-blue-bright)] tabular-nums">
                {
                  effectivePaymentMethods.filter(
                    (pm) => pm.ativo && pm.prazoCompensacaoDias === 0
                  ).length
                }
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Com Taxa Configurada
              </span>
              <span className="font-headline text-headline-md text-[var(--text-primary)] tabular-nums">
                {effectivePaymentMethods.filter((pm) => pm.taxaPercentual > 0).length}
              </span>
            </article>
          </section>

          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex items-center justify-between pb-gutter-md border-b border-[var(--border-color)]">
              <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                Cadastro Global de Formas de Pagamento
              </h2>
              <span className="font-label text-label-md text-[var(--text-secondary)] tabular-nums">
                {effectivePaymentMethods.length} cadastrada(s)
              </span>
            </header>

            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                    <th className="py-gutter-sm pr-gutter-md font-label text-label-md">Nome</th>
                    <th className="py-gutter-sm px-gutter-md font-label text-label-md">Tipo</th>
                    <th className="py-gutter-sm px-gutter-md font-label text-label-md text-right">
                      Taxa (%)
                    </th>
                    <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                      Prazo de Compensação
                    </th>
                    <th className="py-gutter-sm px-gutter-md font-label text-label-md">Status</th>
                    <th className="py-gutter-sm pl-gutter-md font-label text-label-md text-right">
                      Ações
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {effectivePaymentMethods.map((pm) => (
                    <tr
                      key={pm.id}
                      className={`hover:bg-[var(--bg-elevated)]/60 transition-colors ${
                        !pm.ativo ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="py-gutter-md pr-gutter-md font-title text-title-md text-[var(--text-primary)]">
                        {pm.nome}
                      </td>
                      <td className="py-gutter-md px-gutter-md">
                        <span className="inline-flex px-2.5 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] font-label text-label-sm text-[var(--text-secondary)]">
                          {pm.tipo}
                        </span>
                      </td>
                      <td className="py-gutter-md px-gutter-md text-right font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
                        {pm.taxaPercentual.toFixed(2).replace('.', ',')}%
                      </td>
                      <td className="py-gutter-md px-gutter-md font-body text-body-md text-[var(--text-secondary)]">
                        {pm.prazoCompensacaoDias === 0
                          ? 'Imediato (0 dias)'
                          : `${pm.prazoCompensacaoDias} dia(s)`}
                      </td>
                      <td className="py-gutter-md px-gutter-md">
                        {pm.ativo ? (
                          <span className="inline-flex px-3 py-1 rounded-full bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40 font-label text-label-sm">
                            Ativa
                          </span>
                        ) : (
                          <span className="inline-flex px-3 py-1 rounded-full bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/30 font-label text-label-sm">
                            Inativa
                          </span>
                        )}
                      </td>
                      <td className="py-gutter-md pl-gutter-md text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditPmModal(pm)}
                            className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onTogglePaymentMethodActive(pm.id)}
                            className={`bg-transparent border-0 px-2 py-1 rounded-md font-label text-label-sm transition-colors ${
                              pm.ativo
                                ? 'text-amber-400/85 hover:text-amber-300 hover:bg-amber-400/10'
                                : 'text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10'
                            }`}
                          >
                            {pm.ativo ? 'Desativar' : 'Ativar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPmDeleteTarget(pm)}
                            className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                          >
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lg:hidden flex flex-col gap-gutter-md">
              {effectivePaymentMethods.map((pm) => (
                <article
                  key={pm.id}
                  className={`rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-3 ${
                    !pm.ativo ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-title text-title-md text-[var(--text-primary)]">
                        {pm.nome}
                      </h3>
                      <p className="font-body text-body-md text-[var(--text-secondary)]">
                        {pm.tipo} • Taxa {pm.taxaPercentual.toFixed(2).replace('.', ',')}% •{' '}
                        {pm.prazoCompensacaoDias === 0
                          ? 'Imediato'
                          : `${pm.prazoCompensacaoDias} dia(s)`}
                      </p>
                    </div>
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                        pm.ativo
                          ? 'bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40'
                          : 'bg-[#3D1216] text-[#FCA5A5]'
                      }`}
                    >
                      {pm.ativo ? 'Ativa' : 'Inativa'}
                    </span>
                  </div>
                  <div className="flex items-center justify-end gap-1 pt-2 border-t border-[var(--border-color)]">
                    <button
                      type="button"
                      onClick={() => openEditPmModal(pm)}
                      className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePaymentMethodActive(pm.id)}
                      className={`bg-transparent border-0 px-2 py-1 rounded-md font-label text-label-sm transition-colors ${
                        pm.ativo
                          ? 'text-amber-400/85 hover:text-amber-300 hover:bg-amber-400/10'
                          : 'text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10'
                      }`}
                    >
                      {pm.ativo ? 'Desativar' : 'Ativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPmDeleteTarget(pm)}
                      className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                    >
                      Excluir
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-ABA 7: FREQUÊNCIA / RECORRÊNCIA (CONTAS FIXAS)                  */}
      {/* =================================================================== */}
      {activeSubTab === 'recorrencia' && (
        <div className="flex flex-col gap-gutter-lg">
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Regras Ativas
              </span>
              <span className="font-headline text-headline-md text-[var(--color-green-bright)] tabular-nums">
                {recurrenceSummary.activeCount} / {recurringExpenses.length}
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Previsão Mensal Estimada
              </span>
              <span className="font-headline text-headline-md text-[#FCA5A5] tabular-nums">
                {formatBRL(recurrenceSummary.mensalEstimado)}
              </span>
            </article>
            <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Lançamentos em {targetMonthYM.split('-').reverse().join('/')}
              </span>
              <div className="flex items-center justify-between gap-2">
                <span className="font-headline text-headline-md text-[var(--color-blue-bright)] tabular-nums">
                  {recurrenceSummary.generatedThisMonth}
                </span>
                {allowedSubTabs.includes('contas-pagar') && (
                  <button
                    type="button"
                    onClick={() => onChangeSubTab('contas-pagar')}
                    className="font-label text-label-sm text-[#60A5FA] hover:underline"
                  >
                    Ir para Contas a Pagar →
                  </button>
                )}
              </div>
            </article>
          </section>

          <section className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-[var(--border-color)]">
              <div>
                <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                  Contas Fixas & Despesas Recorrentes
                </h2>
                <p className="font-body text-body-md text-[var(--text-secondary)]">
                  Ao clicar em &quot;Gerar Lançamentos do Mês&quot;, cada regra ativa cria despesas pendentes sem duplicar parcelas já geradas.
                </p>
              </div>
              <span className="font-label text-label-md text-[var(--text-secondary)] tabular-nums">
                {recurringExpenses.length} regra(s)
              </span>
            </header>

            {recurringExpenses.length === 0 ? (
              <div className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-xl text-center">
                <p className="font-body text-body-md text-[var(--text-secondary)]">
                  Nenhuma conta fixa cadastrada. Clique em &quot;+ Nova Conta Fixa&quot; para iniciar.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-gutter-sm pr-gutter-md font-label text-label-md">
                          Descrição
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Categoria
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Frequência / Dia
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Pagamento Padrão
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">Status</th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md text-right">
                          Valor Padrão
                        </th>
                        <th className="py-gutter-sm pl-gutter-md font-label text-label-md text-right">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {recurringExpenses.map((rule) => {
                        const isPaused = rule.status === 'Pausada';
                        return (
                          <tr
                            key={rule.id}
                            className={`hover:bg-[var(--bg-elevated)]/60 transition-colors ${
                              isPaused ? 'opacity-65' : ''
                            }`}
                          >
                            <td className="py-gutter-md pr-gutter-md">
                              <div className="flex flex-col">
                                <span className="font-title text-title-md text-[var(--text-primary)]">
                                  {rule.descricao}
                                </span>
                                {rule.ultimoMesGerado && (
                                  <span className="font-label text-label-sm text-[var(--text-secondary)]">
                                    Última geração:{' '}
                                    {rule.ultimoMesGerado.split('-').reverse().join('/')}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-gutter-md px-gutter-md font-body text-body-md text-[var(--text-secondary)]">
                              {rule.categoria}
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] font-label text-label-sm text-[var(--text-primary)]">
                                {rule.frequencia} • Dia {rule.diaVencimento}
                              </span>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              <span className="inline-flex px-2.5 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] font-label text-label-sm text-[var(--text-secondary)]">
                                {rule.formaPagamento}
                              </span>
                            </td>
                            <td className="py-gutter-md px-gutter-md">
                              {isPaused ? (
                                <span className="inline-flex px-3 py-1 rounded-full bg-[#3A280A] text-[#FBBF24] border border-[#F59E0B]/40 font-label text-label-sm">
                                  Pausada
                                </span>
                              ) : (
                                <span className="inline-flex px-3 py-1 rounded-full bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40 font-label text-label-sm">
                                  Ativa
                                </span>
                              )}
                            </td>
                            <td className="py-gutter-md px-gutter-md text-right font-mono text-mono-md text-[#FCA5A5] tabular-nums">
                              {formatBRL(rule.valorPadrao)}
                            </td>
                            <td className="py-gutter-md pl-gutter-md text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditRecModal(rule)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleRecurringExpenseStatus(rule.id)}
                                  className={`bg-transparent border-0 px-2 py-1 rounded-md font-label text-label-sm transition-colors ${
                                    isPaused
                                      ? 'text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10'
                                      : 'text-amber-400/85 hover:text-amber-300 hover:bg-amber-400/10'
                                  }`}
                                >
                                  {isPaused ? 'Ativar' : 'Pausar'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRecDeleteTarget(rule)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                                >
                                  Excluir
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="lg:hidden flex flex-col gap-gutter-md">
                  {recurringExpenses.map((rule) => {
                    const isPaused = rule.status === 'Pausada';
                    return (
                      <article
                        key={rule.id}
                        className={`rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-3 ${
                          isPaused ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-title text-title-md text-[var(--text-primary)]">
                              {rule.descricao}
                            </h3>
                            <p className="font-body text-body-md text-[var(--text-secondary)]">
                              {rule.categoria} • {rule.frequencia} (Dia {rule.diaVencimento})
                            </p>
                            <p className="font-label text-label-sm text-[var(--text-secondary)]">
                              Pagamento: {rule.formaPagamento}
                            </p>
                          </div>
                          <span className="font-mono text-mono-md text-[#FCA5A5] tabular-nums shrink-0">
                            {formatBRL(rule.valorPadrao)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-[var(--border-color)] gap-2">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                              isPaused
                                ? 'bg-[#3A280A] text-[#FBBF24] border border-[#F59E0B]/40'
                                : 'bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40'
                            }`}
                          >
                            {rule.status}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditRecModal(rule)}
                              className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-sm transition-colors"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleRecurringExpenseStatus(rule.id)}
                              className={`bg-transparent border-0 px-2 py-1 rounded-md font-label text-label-sm transition-colors ${
                                isPaused
                                  ? 'text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10'
                                  : 'text-amber-400/85 hover:text-amber-300 hover:bg-amber-400/10'
                              }`}
                            >
                              {isPaused ? 'Ativar' : 'Pausar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setRecDeleteTarget(rule)}
                              className="bg-transparent border-0 px-2 py-1 rounded-md text-red-400/85 hover:text-red-300 hover:bg-red-500/10 font-label text-label-sm transition-colors"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      )}
      </div>

      {/* =================================================================== */}
      {/* MODAL DE IMPRESSÃO LIMPA DO RELATÓRIO (A4 BRANCO/PRETO)             */}
      {/* =================================================================== */}
      {reportPrintOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-print-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-gutter-md md:p-gutter-xl overflow-y-auto flex items-start justify-center print:static print:bg-white print:p-0 print:block print:overflow-visible"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReportPrintOpen(false);
          }}
        >
          <div className="w-full max-w-3xl rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] shadow-xl p-gutter-xl flex flex-col gap-gutter-lg my-auto print:max-w-none print:bg-white print:text-black print:border-none print:shadow-none print:p-0 print:m-0">
            <div className="no-print flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-[var(--border-color)]">
              <h2
                id="report-print-modal-title"
                className="font-title text-title-md text-[var(--text-primary)]"
              >
                Pré-visualização do Relatório Financeiro (A4)
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg bg-[#0052CC] text-white font-medium font-label text-label-md hover:bg-[#1A73E8] transition-colors"
                >
                  <Icon name="print" className="text-[18px]" />
                  <span>Imprimir A4</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportPrintOpen(false)}
                  aria-label="Fechar pré-visualização do relatório"
                  className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
                >
                  <Icon name="close" className="text-[20px]" />
                </button>
              </div>
            </div>

            {/* Folha A4 Limpa — estritamente fundo branco e texto preto */}
            <div className="print-sheet relative overflow-hidden rounded-md border border-[#D1D5DB] p-gutter-xl bg-[#FFFFFF] text-[#000000] flex flex-col gap-gutter-lg print:border-none print:p-gutter-md">
              <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#D1D5DB]">
                <div className="flex items-start gap-3">
                  {workshopSettings?.logoUrl && (
                    <img
                      src={workshopSettings.logoUrl}
                      alt={resolvedWorkshopName}
                      className="h-12 w-auto max-w-[140px] object-contain"
                    />
                  )}
                  <div className="flex flex-col gap-0.5">
                    <h3 className="font-headline text-lg font-extrabold text-[#000000]">
                      {resolvedWorkshopName}
                    </h3>
                    {workshopSettings?.subtitulo && (
                      <p className="text-xs text-[#374151]">{workshopSettings.subtitulo}</p>
                    )}
                    {(workshopSettings?.cnpj || workshopSettings?.telefone) && (
                      <p className="text-xs text-[#374151]">
                        {workshopSettings?.cnpj ? `CNPJ: ${workshopSettings.cnpj}` : ''}
                        {workshopSettings?.cnpj && workshopSettings?.telefone ? ' • ' : ''}
                        {workshopSettings?.telefone ? `Tel: ${workshopSettings.telefone}` : ''}
                      </p>
                    )}
                    {resolvedAddress && (
                      <p className="text-xs text-[#374151]">{resolvedAddress}</p>
                    )}
                  </div>
                </div>

                <div className="text-left sm:text-right flex flex-col gap-0.5">
                  <span className="font-headline text-sm font-bold uppercase tracking-wide text-[#000000]">
                    Relatório Financeiro Consolidado
                  </span>
                  <span className="text-xs text-[#374151]">{reportPeriodLabel}</span>
                  <span className="text-xs text-[#374151]">
                    Emitido em {formatDateBR(todaySP)}
                  </span>
                </div>
              </header>

              {/* Resumo Geral */}
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded border border-[#D1D5DB] p-3">
                  <span className="block text-[11px] font-semibold uppercase text-[#4B5563]">
                    Total de Entradas
                  </span>
                  <span className="font-mono text-base font-bold text-[#000000] tabular-nums">
                    {formatBRL(reportCashTotals.entradas)}
                  </span>
                </div>
                <div className="rounded border border-[#D1D5DB] p-3">
                  <span className="block text-[11px] font-semibold uppercase text-[#4B5563]">
                    Total de Saídas
                  </span>
                  <span className="font-mono text-base font-bold text-[#000000] tabular-nums">
                    {formatBRL(reportCashTotals.saidas)}
                  </span>
                </div>
                <div className="rounded border border-[#000000] p-3 print-border-dark">
                  <span className="block text-[11px] font-semibold uppercase text-[#4B5563]">
                    Saldo do Período
                  </span>
                  <span className="font-mono text-base font-bold text-[#000000] tabular-nums">
                    {formatBRL(reportCashTotals.saldo)}
                  </span>
                </div>
                <div className="rounded border border-[#D1D5DB] p-3">
                  <span className="block text-[11px] font-semibold uppercase text-[#4B5563]">
                    Pendências em Aberto
                  </span>
                  <span className="font-mono text-base font-bold text-[#000000] tabular-nums">
                    {formatBRL(reportCashTotals.pendencias)}
                  </span>
                </div>
              </section>

              {/* Tabela: Total por Forma de Pagamento */}
              <section className="flex flex-col gap-2">
                <h4 className="font-headline text-sm font-bold uppercase text-[#000000]">
                  Total por Forma de Pagamento
                </h4>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#000000] print-border-dark">
                      <th className="py-1.5 pr-3 font-semibold">Forma de Pagamento</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Qtd.</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Entradas</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Saídas</th>
                      <th className="py-1.5 pl-2 font-semibold text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {reportData.byMethod.map((item) => (
                      <tr key={item.formaPagamento}>
                        <td className="py-1.5 pr-3">{item.formaPagamento}</td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">{item.count}</td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                          {formatBRL(item.receitas)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                          {formatBRL(item.despesas)}
                        </td>
                        <td className="py-1.5 pl-2 text-right font-mono font-semibold tabular-nums">
                          {formatBRL(item.saldo)}
                        </td>
                      </tr>
                    ))}
                    {reportData.byMethod.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-3 text-center text-[#6B7280]">
                          Sem movimentações efetivadas neste período.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>

              {/* Tabela: Despesas por Categoria */}
              <section className="flex flex-col gap-2">
                <h4 className="font-headline text-sm font-bold uppercase text-[#000000]">
                  Despesas por Categoria
                </h4>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#000000] print-border-dark">
                      <th className="py-1.5 pr-3 font-semibold">Categoria</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Qtd.</th>
                      <th className="py-1.5 px-2 font-semibold text-right">Total</th>
                      <th className="py-1.5 pl-2 font-semibold text-right">% das Despesas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {reportData.expenseCategories.map((item) => (
                      <tr key={item.categoria}>
                        <td className="py-1.5 pr-3">{item.categoria}</td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">{item.count}</td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                          {formatBRL(item.total)}
                        </td>
                        <td className="py-1.5 pl-2 text-right font-mono tabular-nums">
                          {item.percentual.toFixed(1).replace('.', ',')}%
                        </td>
                      </tr>
                    ))}
                    {reportData.expenseCategories.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-3 text-center text-[#6B7280]">
                          Nenhuma despesa efetivada neste período.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>

              <footer className="pt-3 border-t border-[#D1D5DB] flex items-center justify-between text-[11px] text-[#4B5563]">
                <span>{resolvedWorkshopName} • Relatório Financeiro</span>
                <span>{reportCashTotals.settledTx.length} lançamento(s) consolidado(s)</span>
              </footer>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAIS                                                              */}
      {/* =================================================================== */}
      <TransactionModal
        isOpen={modalOpen}
        initialType={modalInitialType}
        workshopName={workshopName}
        paymentMethods={effectivePaymentMethods}
        orders={orders}
        editingTransaction={editingTx}
        onClose={() => {
          setModalOpen(false);
          setEditingTx(null);
        }}
        onSave={async (tx, recurrence) => {
          await onAddTransaction(tx, recurrence);
          setFeedback({
            text: recurrence
              ? `Despesa salva em Contas a Pagar e adicionada às regras recorrentes (${recurrence.frequencia}).`
              : `${tx.tipo} salva com sucesso no Controle Financeiro.`,
          });
        }}
        onUpdate={async (tx) => {
          await onUpdateTransaction(tx);
          setFeedback({ text: `Lançamento "${tx.descricao}" atualizado com sucesso.` });
        }}
      />

      {/* MODAL DAR BAIXA COM DESCONTO E TAXA DA FORMA DE PAGAMENTO */}
      <CashierSettleModal
        isOpen={Boolean(settleTargetTx)}
        mode="settle"
        transactionType={settleTargetTx?.tipo || 'Receita'}
        title={
          settleTargetTx?.tipo === 'Despesa'
            ? 'Dar Baixa em Conta a Pagar'
            : 'Dar Baixa no Recebimento'
        }
        contextPrimary={settleTargetTx?.descricao || ''}
        contextSecondary={
          settleTargetTx
            ? [
                settleTargetTx.osNumero ? `OS #${settleTargetTx.osNumero}` : '',
                settleTargetTx.clienteNome || '',
                settleTargetTx.placa || '',
                settleTargetTx.fornecedor || '',
              ]
                .filter(Boolean)
                .join(' • ') || settleTargetTx.categoria
            : undefined
        }
        valorOriginal={settleTargetTx ? settleTargetTx.valorBruto ?? settleTargetTx.valor : 0}
        paymentMethods={effectivePaymentMethods}
        initialFormaPagamento={settleTargetTx?.formaPagamento}
        initialDescontoTipo={settleTargetTx?.descontoTipo || 'valor'}
        initialDescontoValor={settleTargetTx?.descontoValor || 0}
        initialTaxaPercentual={settleTargetTx?.taxaPercentual}
        submitting={settlingSubmitting}
        confirmLabel="Confirmar Baixa"
        onClose={() => {
          if (!settlingSubmitting) setSettleTargetTx(null);
        }}
        onConfirm={async ({ formaPagamento, descontoTipo, descontoValor, taxaPercentual, calc }) => {
          if (!settleTargetTx || settlingSubmitting) return;
          setSettlingSubmitting(true);
          try {
            await onSettleTransaction(settleTargetTx.id, {
              formaPagamento,
              descontoTipo,
              descontoValor,
              taxaPercentual,
            });
            setFeedback({
              text:
                calc.valorDesconto > 0 || calc.valorTaxa > 0
                  ? `Baixa registrada em "${settleTargetTx.descricao}" (${formaPagamento}) — Valor líquido: ${formatBRL(calc.valorLiquido)}.`
                  : `Baixa registrada: "${settleTargetTx.descricao}" marcado como Pago / Efetivado.`,
            });
            setSettleTargetTx(null);
          } finally {
            setSettlingSubmitting(false);
          }
        }}
      />

      {/* MODAL CONFIRMAR EXCLUSÃO DE LANÇAMENTO */}
      {txDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin flex items-center justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTxDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl flex flex-col gap-gutter-md shadow-xl">
            <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
              Excluir Lançamento?
            </h2>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Deseja excluir permanentemente{' '}
              <strong className="text-white">{txDeleteTarget.descricao}</strong>?
              {txDeleteTarget.compraId
                ? ' O registro correspondente na aba Compras também será removido.'
                : ''}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setTxDeleteTarget(null)}
                className="min-h-[42px] px-4 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteTransaction(txDeleteTarget.id);
                  setFeedback({
                    text: `Lançamento "${txDeleteTarget.descricao}" excluído.`,
                  });
                  setTxDeleteTarget(null);
                }}
                className="min-h-[42px] px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-md transition-colors"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL NOVA / EDITAR COMPRA */}
      {purchaseModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPurchaseModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl overflow-hidden my-auto">
            <header className="bg-[var(--bg-elevated)] px-gutter-xl py-gutter-lg border-b border-[var(--border-color)] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-[#0052CC] text-white flex items-center justify-center">
                  <Icon name="shopping_cart" className="text-[20px]" />
                </div>
                <div>
                  <h2
                    id="purchase-modal-title"
                    className="font-headline text-headline-md text-[var(--text-primary)]"
                  >
                    {editingPurchase ? 'Editar Compra' : 'Registrar Compra'}
                  </h2>
                  <p className="font-label text-label-sm text-[#93C5FD]">
                    Lançamento sincronizado automaticamente em Contas a Pagar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPurchaseModalOpen(false)}
                aria-label="Fechar"
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </header>

            <form onSubmit={handleSavePurchase} className="p-gutter-xl flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  Descrição do Item / Lote
                </span>
                <input
                  type="text"
                  required
                  value={purDescricao}
                  onChange={(e) => setPurDescricao(e.target.value)}
                  placeholder="Ex.: Kit embreagem, óleo 15W40 ou ferramentas pneumáticas"
                  className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Fornecedor
                  </span>
                  <input
                    type="text"
                    required
                    value={purFornecedor}
                    onChange={(e) => setPurFornecedor(e.target.value)}
                    placeholder="Ex.: AutoPeças BR101 Distribuidora"
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Nº Nota / Recibo (opcional)
                  </span>
                  <input
                    type="text"
                    value={purNotaRecibo}
                    onChange={(e) => setPurNotaRecibo(e.target.value)}
                    placeholder="Ex.: NF-009142"
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono focus:border-[#0052CC] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Data da Compra
                  </span>
                  <input
                    type="date"
                    required
                    value={purData}
                    onChange={(e) => setPurData(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Valor Total (R$)
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={purValorStr}
                    onChange={(e) => setPurValorStr(e.target.value)}
                    placeholder="0,00"
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-lg focus:border-[#0052CC] focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  Vínculo com OS específica (opcional)
                </span>
                <select
                  value={purOsNumero}
                  onChange={(e) => setPurOsNumero(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                >
                  <option value="">Sem vínculo de OS (Estoque / Consumo da Oficina)</option>
                  {orders.map((ord) => (
                    <option key={ord.id} value={ord.number}>
                      OS #{ord.number} — {ord.placa} • {ord.modelo} ({ord.cliente})
                    </option>
                  ))}
                  {purOsNumero && !orders.some((o) => o.number === purOsNumero) && (
                    <option value={purOsNumero}>OS #{purOsNumero}</option>
                  )}
                </select>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Forma de Pagamento
                  </span>
                  <select
                    value={purFormaPagamento}
                    onChange={(e) => setPurFormaPagamento(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  >
                    {activePaymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.nome}>
                        {pm.nome}
                      </option>
                    ))}
                    {purFormaPagamento &&
                      !activePaymentMethods.some((pm) => pm.nome === purFormaPagamento) && (
                        <option value={purFormaPagamento}>{purFormaPagamento}</option>
                      )}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Status</span>
                  <select
                    value={purStatusPagamento}
                    onChange={(e) =>
                      setPurStatusPagamento(
                        e.target.value as 'Pago / Efetivado' | 'Pendente / A Pagar'
                      )
                    }
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  >
                    <option value="Pago / Efetivado">Pago</option>
                    <option value="Pendente / A Pagar">Pendente</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  Observações (opcional)
                </span>
                <textarea
                  rows={2}
                  value={purObservacoes}
                  onChange={(e) => setPurObservacoes(e.target.value)}
                  placeholder="Prazo de garantia da peça, lote ou condições de pagamento..."
                  className="w-full px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                />
              </label>

              <footer className="pt-gutter-md border-t border-[var(--border-color)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPurchaseModalOpen(false)}
                  className="min-h-[44px] px-5 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-lg bg-[#18B818] text-[#041508] font-medium font-label text-label-md hover:bg-[#1FD01F] transition-colors"
                >
                  {editingPurchase ? 'Salvar Alterações' : 'Salvar Compra'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR EXCLUSÃO DE COMPRA */}
      {purchaseDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin flex items-center justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPurchaseDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl flex flex-col gap-gutter-md shadow-xl">
            <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
              Excluir Compra?
            </h2>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Deseja excluir <strong className="text-white">{purchaseDeleteTarget.descricao}</strong>?
              O lançamento vinculado em Contas a Pagar também será removido.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPurchaseDeleteTarget(null)}
                className="min-h-[42px] px-4 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeletePurchase(purchaseDeleteTarget.id);
                  setFeedback({
                    text: `Compra "${purchaseDeleteTarget.descricao}" removida de Compras e Contas a Pagar.`,
                  });
                  setPurchaseDeleteTarget(null);
                }}
                className="min-h-[42px] px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-md transition-colors"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL FORMA DE PAGAMENTO */}
      {pmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pm-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPmModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl overflow-hidden my-auto">
            <header className="bg-[var(--bg-elevated)] px-gutter-xl py-gutter-lg border-b border-[var(--border-color)] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-[#0052CC] text-white flex items-center justify-center">
                  <Icon name="credit_card" className="text-[20px]" />
                </div>
                <div>
                  <h2
                    id="pm-modal-title"
                    className="font-headline text-headline-md text-[var(--text-primary)]"
                  >
                    {editingPm ? 'Editar Forma de Pagamento' : 'Nova Forma de Pagamento'}
                  </h2>
                  <p className="font-label text-label-sm text-[var(--text-secondary)]">
                    Sincronizada globalmente com OS, Caixa e Contas
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPmModalOpen(false)}
                aria-label="Fechar"
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </header>

            <form
              onSubmit={handleSavePaymentMethod}
              className="p-gutter-xl flex flex-col gap-gutter-md"
            >
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[var(--text-primary)]">Nome</span>
                <input
                  type="text"
                  required
                  value={pmNome}
                  onChange={(e) => setPmNome(e.target.value)}
                  placeholder="Ex.: Cartão de Crédito 3x"
                  className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Tipo</span>
                  <select
                    value={pmTipo}
                    onChange={(e) => setPmTipo(e.target.value as PaymentMethodType)}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  >
                    {PAYMENT_METHOD_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Taxa (%) opcional
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={pmTaxaStr}
                    onChange={(e) => setPmTaxaStr(e.target.value)}
                    placeholder="0,00"
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono focus:border-[#0052CC] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Prazo de compensação (dias)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={pmPrazoStr}
                    onChange={(e) => setPmPrazoStr(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono focus:border-[#0052CC] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Status</span>
                  <select
                    value={pmAtivo ? 'Ativa' : 'Inativa'}
                    onChange={(e) => setPmAtivo(e.target.value === 'Ativa')}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  >
                    <option value="Ativa">Ativa</option>
                    <option value="Inativa">Inativa</option>
                  </select>
                </label>
              </div>

              <footer className="pt-gutter-md border-t border-[var(--border-color)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPmModalOpen(false)}
                  className="min-h-[44px] px-5 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-lg bg-[#18B818] text-[#041508] font-medium font-label text-label-md hover:bg-[#1FD01F] transition-colors"
                >
                  Salvar Forma de Pagamento
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR EXCLUSÃO FORMA DE PAGAMENTO */}
      {pmDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin flex items-center justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPmDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl flex flex-col gap-gutter-md shadow-xl">
            <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
              Excluir Forma de Pagamento?
            </h2>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Deseja remover <strong className="text-white">{pmDeleteTarget.nome}</strong>?
              Lançamentos históricos já registrados permanecerão intactos.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPmDeleteTarget(null)}
                className="min-h-[42px] px-4 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeletePaymentMethod(pmDeleteTarget.id);
                  setFeedback({
                    text: `Forma de pagamento "${pmDeleteTarget.nome}" excluída.`,
                  });
                  setPmDeleteTarget(null);
                }}
                className="min-h-[42px] px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-md transition-colors"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONTA FIXA / RECORRÊNCIA */}
      {recModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rec-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl overflow-hidden my-auto">
            <header className="bg-[var(--bg-elevated)] px-gutter-xl py-gutter-lg border-b border-[var(--border-color)] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-[#0052CC] text-white flex items-center justify-center">
                  <Icon name="autorenew" className="text-[20px]" />
                </div>
                <div>
                  <h2
                    id="rec-modal-title"
                    className="font-headline text-headline-md text-[var(--text-primary)]"
                  >
                    {editingRec ? 'Editar Conta Fixa' : 'Nova Conta Fixa / Recorrência'}
                  </h2>
                  <p className="font-label text-label-sm text-[var(--text-secondary)]">
                    Gera despesas pendentes em Contas a Pagar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRecModalOpen(false)}
                aria-label="Fechar"
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </header>

            <form
              onSubmit={handleSaveRecurringRule}
              className="p-gutter-xl flex flex-col gap-gutter-md"
            >
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  Descrição
                </span>
                <input
                  type="text"
                  required
                  value={recDescricao}
                  onChange={(e) => setRecDescricao(e.target.value)}
                  placeholder="Ex.: Aluguel Galpão Oficina"
                  className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Categoria
                  </span>
                  <select
                    value={recCategoria}
                    onChange={(e) => setRecCategoria(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  >
                    {(FIXED_EXPENSE_CATEGORIES.includes(recCategoria)
                      ? FIXED_EXPENSE_CATEGORIES
                      : [recCategoria, ...FIXED_EXPENSE_CATEGORIES]
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Valor Padrão (R$)
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={recValorStr}
                    onChange={(e) => setRecValorStr(e.target.value)}
                    placeholder="0,00"
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono focus:border-[#0052CC] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Frequência
                  </span>
                  <select
                    value={recFrequencia}
                    onChange={(e) => setRecFrequencia(e.target.value as RecurrenceFrequency)}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  >
                    {RECURRENCE_FREQUENCIES.map((freq) => (
                      <option key={freq} value={freq}>
                        {freq}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Dia de Vencimento (1–31)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={recDiaStr}
                    onChange={(e) => setRecDiaStr(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono focus:border-[#0052CC] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Forma de Pagamento
                  </span>
                  <select
                    value={recFormaPagamento}
                    onChange={(e) => setRecFormaPagamento(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  >
                    {activePaymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.nome}>
                        {pm.nome}
                      </option>
                    ))}
                    {recFormaPagamento &&
                      !activePaymentMethods.some((pm) => pm.nome === recFormaPagamento) && (
                        <option value={recFormaPagamento}>{recFormaPagamento}</option>
                      )}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Status</span>
                  <select
                    value={recStatus}
                    onChange={(e) => setRecStatus(e.target.value as 'Ativa' | 'Pausada')}
                    className="w-full min-h-[44px] px-3 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:border-[#0052CC] focus:outline-none"
                  >
                    <option value="Ativa">Ativa</option>
                    <option value="Pausada">Pausada</option>
                  </select>
                </label>
              </div>

              <footer className="pt-gutter-md border-t border-[var(--border-color)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setRecModalOpen(false)}
                  className="min-h-[44px] px-5 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-lg bg-[#18B818] text-[#041508] font-medium font-label text-label-md hover:bg-[#1FD01F] transition-colors"
                >
                  Salvar Conta Fixa
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR EXCLUSÃO CONTA FIXA */}
      {recDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin flex items-center justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl flex flex-col gap-gutter-md shadow-xl">
            <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
              Excluir Conta Fixa?
            </h2>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Deseja remover a regra{' '}
              <strong className="text-white">{recDeleteTarget.descricao}</strong>? Os lançamentos já
              gerados em Contas a Pagar serão mantidos.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRecDeleteTarget(null)}
                className="min-h-[42px] px-4 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteRecurringExpense(recDeleteTarget.id);
                  setFeedback({
                    text: `Regra de recorrência "${recDeleteTarget.descricao}" excluída.`,
                  });
                  setRecDeleteTarget(null);
                }}
                className="min-h-[42px] px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-md transition-colors"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
