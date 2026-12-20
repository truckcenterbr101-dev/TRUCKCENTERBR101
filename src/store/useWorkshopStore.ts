import { useCallback, useEffect, useState } from 'react';
import { oficinaService } from '../services/oficinaService';
import {
  AgendaSlot,
  BudgetStatus,
  CashierSettlementOptions,
  CatalogService,
  Customer,
  Employee,
  FinancialTransaction,
  Orcamento,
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
  WorkshopSettings,
  WorkshopState,
} from '../types';

export function useWorkshopStore() {
  const [state, setState] = useState<WorkshopState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const reloadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loaded = await oficinaService.loadState();
      setState(loaded);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro de conexão com o Supabase. Verifique o arquivo .env e a execução do schema.sql.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadState();
  }, [reloadState]);

  const runAction = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setError(null);
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao executar operação no Supabase.';
      setError(msg);
      throw err;
    }
  }, []);

  const toggleWorkshopOpen = useCallback(
    () =>
      runAction(async () => {
        const next = await oficinaService.toggleWorkshopOpen();
        setState(next);
      }),
    [runAction]
  );

  const updateSettings = useCallback(
    (settings: WorkshopSettings) =>
      runAction(async () => {
        const next = await oficinaService.updateSettings(settings);
        setState(next);
      }),
    [runAction]
  );

  const updateHighlights = useCallback(
    (highlights: StructureHighlight[]) =>
      runAction(async () => {
        const next = await oficinaService.updateHighlights(highlights);
        setState(next);
      }),
    [runAction]
  );

  const updateShowcaseItems = useCallback(
    (showcaseItems: ShowcaseServiceItem[]) =>
      runAction(async () => {
        const next = await oficinaService.updateShowcaseItems(showcaseItems);
        setState(next);
      }),
    [runAction]
  );

  const updateShowcaseConfig = useCallback(
    (payload: {
      showcaseTitle: string;
      showcaseSubtitle: string;
      highlights: StructureHighlight[];
      showcaseItems: ShowcaseServiceItem[];
      siteContent?: SiteContentConfig;
    }) =>
      runAction(async () => {
        const next = await oficinaService.updateShowcaseConfig(payload);
        setState(next);
      }),
    [runAction]
  );

  const createServiceOrder = useCallback(
    (payload: {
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
    }): Promise<ServiceOrder> =>
      runAction(async () => {
        const { state: next, created } = await oficinaService.createServiceOrder(payload);
        setState(next);
        return created;
      }),
    [runAction]
  );

  const updateServiceOrder = useCallback(
    (updated: ServiceOrder) =>
      runAction(async () => {
        const next = await oficinaService.updateServiceOrder(updated);
        setState(next);
      }),
    [runAction]
  );

  const updateOsStage = useCallback(
    (osId: string, nextStatus: OsStage) =>
      runAction(async () => {
        const next = await oficinaService.updateOsStage(osId, nextStatus);
        setState(next);
      }),
    [runAction]
  );

  const toggleOsChecklistItem = useCallback(
    (osId: string, itemId: string, concluido?: boolean) =>
      runAction(async () => {
        const next = await oficinaService.toggleOsChecklistItem(osId, itemId, concluido);
        setState(next);
      }),
    [runAction]
  );

  const deleteServiceOrder = useCallback(
    (osId: string) =>
      runAction(async () => {
        const next = await oficinaService.deleteServiceOrder(osId);
        setState(next);
      }),
    [runAction]
  );

  const upsertBudget = useCallback(
    (payload: Omit<Orcamento, 'id' | 'number'> & { id?: string; number?: string }) =>
      runAction(async () => {
        const { state: next, saved } = await oficinaService.upsertBudget(payload);
        setState(next);
        return saved;
      }),
    [runAction]
  );

  const updateBudgetStatus = useCallback(
    (budgetId: string, status: BudgetStatus) =>
      runAction(async () => {
        const next = await oficinaService.updateBudgetStatus(budgetId, status);
        setState(next);
      }),
    [runAction]
  );

  const deleteBudget = useCallback(
    (budgetId: string) =>
      runAction(async () => {
        const next = await oficinaService.deleteBudget(budgetId);
        setState(next);
      }),
    [runAction]
  );

  const convertBudgetToOs = useCallback(
    (budgetId: string) =>
      runAction(async () => {
        const res = await oficinaService.convertBudgetToOs(budgetId);
        setState(res.state);
        return { order: res.order, alreadyConverted: res.alreadyConverted };
      }),
    [runAction]
  );

  const launchOrderToCashier = useCallback(
    (
      os: ServiceOrder,
      formaPagamento = 'Pix',
      statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar' = 'Pago / Efetivado',
      options?: Omit<CashierSettlementOptions, 'formaPagamento' | 'statusPagamento'>
    ) =>
      runAction(async () => {
        const { state: next, action } = await oficinaService.launchOrderToCashier(
          os,
          formaPagamento,
          statusPagamento,
          options
        );
        setState(next);
        return action;
      }),
    [runAction]
  );

  const bookFromPortal = useCallback(
    (payload: {
      nome: string;
      whatsapp: string;
      placa: string;
      modelo: string;
      servico: string;
      dataISO: string;
      horario: string;
      pin: string;
      informacoesVeiculo?: string;
    }) =>
      runAction(async () => {
        const { state: next, order, slot } = await oficinaService.bookFromPortal(payload);
        setState(next);
        return { order, slot };
      }),
    [runAction]
  );

  const upsertAgendaSlot = useCallback(
    (slot: AgendaSlot) =>
      runAction(async () => {
        const next = await oficinaService.upsertAgendaSlot(slot);
        setState(next);
      }),
    [runAction]
  );

  const upsertAgendaSlotsBatch = useCallback(
    (slots: AgendaSlot[]) =>
      runAction(async () => {
        const next = await oficinaService.upsertAgendaSlotsBatch(slots);
        setState(next);
      }),
    [runAction]
  );

  const cancelAgendaSlot = useCallback(
    (slotId: string) =>
      runAction(async () => {
        const next = await oficinaService.cancelAgendaSlot(slotId);
        setState(next);
      }),
    [runAction]
  );

  const confirmSlotToOs = useCallback(
    (slotId: string): Promise<ServiceOrder | null> =>
      runAction(async () => {
        const { state: next, order } = await oficinaService.confirmSlotToOs(slotId);
        setState(next);
        return order;
      }),
    [runAction]
  );

  const quickCreateCustomer = useCallback(
    (payload: {
      nome: string;
      whatsapp: string;
      cpfCnpj?: string;
      pin: string;
      placa: string;
      modelo: string;
      ano?: string;
      cor?: string;
    }): Promise<Customer> =>
      runAction(async () => {
        const { state: next, customer } = await oficinaService.quickCreateCustomer(payload);
        setState(next);
        return customer;
      }),
    [runAction]
  );

  const upsertCustomer = useCallback(
    (customer: Customer) =>
      runAction(async () => {
        const next = await oficinaService.upsertCustomer(customer);
        setState(next);
      }),
    [runAction]
  );

  const deleteCustomer = useCallback(
    (customerId: string) =>
      runAction(async () => {
        const next = await oficinaService.deleteCustomer(customerId);
        setState(next);
      }),
    [runAction]
  );

  const upsertService = useCallback(
    (service: CatalogService) =>
      runAction(async () => {
        const next = await oficinaService.upsertService(service);
        setState(next);
      }),
    [runAction]
  );

  const deleteService = useCallback(
    (serviceId: string) =>
      runAction(async () => {
        const next = await oficinaService.deleteService(serviceId);
        setState(next);
      }),
    [runAction]
  );

  const addServiceCategory = useCallback(
    (category: string) =>
      runAction(async () => {
        const next = await oficinaService.addServiceCategory(category);
        setState(next);
      }),
    [runAction]
  );

  const toggleServiceOnline = useCallback(
    (serviceId: string) =>
      runAction(async () => {
        const next = await oficinaService.toggleServiceOnline(serviceId);
        setState(next);
      }),
    [runAction]
  );

  const addTransaction = useCallback(
    (
      tx: Omit<FinancialTransaction, 'id'>,
      recurrence?: { frequencia: RecurrenceFrequency; diaVencimento: number }
    ) =>
      runAction(async () => {
        const next = await oficinaService.addTransaction(tx, recurrence);
        setState(next);
      }),
    [runAction]
  );

  const updateTransaction = useCallback(
    (tx: FinancialTransaction) =>
      runAction(async () => {
        const next = await oficinaService.updateTransaction(tx);
        setState(next);
      }),
    [runAction]
  );

  const settleTransaction = useCallback(
    (txId: string, options?: CashierSettlementOptions) =>
      runAction(async () => {
        const next = await oficinaService.settleTransaction(txId, options);
        setState(next);
      }),
    [runAction]
  );

  const reverseTransaction = useCallback(
    (txId: string) =>
      runAction(async () => {
        const next = await oficinaService.reverseTransaction(txId);
        setState(next);
      }),
    [runAction]
  );

  const deleteTransaction = useCallback(
    (txId: string) =>
      runAction(async () => {
        const next = await oficinaService.deleteTransaction(txId);
        setState(next);
      }),
    [runAction]
  );

  const upsertPurchase = useCallback(
    (payload: Omit<PurchaseRecord, 'id' | 'transactionId'> & { id?: string }) =>
      runAction(async () => {
        const next = await oficinaService.upsertPurchase(payload);
        setState(next);
      }),
    [runAction]
  );

  const deletePurchase = useCallback(
    (purchaseId: string) =>
      runAction(async () => {
        const next = await oficinaService.deletePurchase(purchaseId);
        setState(next);
      }),
    [runAction]
  );

  const upsertPaymentMethod = useCallback(
    (pm: Omit<PaymentMethod, 'id'> & { id?: string }) =>
      runAction(async () => {
        const next = await oficinaService.upsertPaymentMethod(pm);
        setState(next);
      }),
    [runAction]
  );

  const togglePaymentMethodActive = useCallback(
    (pmId: string) =>
      runAction(async () => {
        const next = await oficinaService.togglePaymentMethodActive(pmId);
        setState(next);
      }),
    [runAction]
  );

  const deletePaymentMethod = useCallback(
    (pmId: string) =>
      runAction(async () => {
        const next = await oficinaService.deletePaymentMethod(pmId);
        setState(next);
      }),
    [runAction]
  );

  const upsertRecurringExpense = useCallback(
    (rule: Omit<RecurringExpenseRule, 'id'> & { id?: string }) =>
      runAction(async () => {
        const next = await oficinaService.upsertRecurringExpense(rule);
        setState(next);
      }),
    [runAction]
  );

  const toggleRecurringExpenseStatus = useCallback(
    (ruleId: string) =>
      runAction(async () => {
        const next = await oficinaService.toggleRecurringExpenseStatus(ruleId);
        setState(next);
      }),
    [runAction]
  );

  const deleteRecurringExpense = useCallback(
    (ruleId: string) =>
      runAction(async () => {
        const next = await oficinaService.deleteRecurringExpense(ruleId);
        setState(next);
      }),
    [runAction]
  );

  const generateMonthlyRecurringTransactions = useCallback(
    (targetMonthYM?: string) =>
      runAction(async () => {
        const res = await oficinaService.generateMonthlyRecurringTransactions(targetMonthYM);
        setState(res.state);
        return res;
      }),
    [runAction]
  );

  const upsertEmployee = useCallback(
    (
      payload: Omit<Employee, 'id' | 'permissoes' | 'criadoEm'> & {
        id?: string;
        permissoes?: UserPermissions;
        criadoEm?: string;
      }
    ): Promise<Employee> =>
      runAction(async () => {
        const { state: next, saved } = await oficinaService.upsertEmployee(payload);
        setState(next);
        return saved;
      }),
    [runAction]
  );

  const updateEmployeePermissions = useCallback(
    (employeeId: string, permissoes: UserPermissions) =>
      runAction(async () => {
        const next = await oficinaService.updateEmployeePermissions(employeeId, permissoes);
        setState(next);
      }),
    [runAction]
  );

  const deleteEmployee = useCallback(
    (employeeId: string) =>
      runAction(async () => {
        const next = await oficinaService.deleteEmployee(employeeId);
        setState(next);
      }),
    [runAction]
  );

  return {
    state,
    loading,
    error,
    clearError,
    reloadState,
    toggleWorkshopOpen,
    updateSettings,
    updateHighlights,
    updateShowcaseItems,
    updateShowcaseConfig,
    createServiceOrder,
    updateServiceOrder,
    updateOsStage,
    toggleOsChecklistItem,
    deleteServiceOrder,
    upsertBudget,
    updateBudgetStatus,
    deleteBudget,
    convertBudgetToOs,
    launchOrderToCashier,
    bookFromPortal,
    upsertAgendaSlot,
    upsertAgendaSlotsBatch,
    cancelAgendaSlot,
    confirmSlotToOs,
    quickCreateCustomer,
    upsertCustomer,
    deleteCustomer,
    upsertService,
    deleteService,
    addServiceCategory,
    toggleServiceOnline,
    addTransaction,
    updateTransaction,
    settleTransaction,
    reverseTransaction,
    deleteTransaction,
    upsertPurchase,
    deletePurchase,
    upsertPaymentMethod,
    togglePaymentMethodActive,
    deletePaymentMethod,
    upsertRecurringExpense,
    toggleRecurringExpenseStatus,
    deleteRecurringExpense,
    generateMonthlyRecurringTransactions,
    upsertEmployee,
    updateEmployeePermissions,
    deleteEmployee,
  };
}
