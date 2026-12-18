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
  StructureHighlight,
  UserPermissions,
  WorkshopSettings,
  WorkshopState,
} from '../types';

export function useWorkshopStore() {
  const [state, setState] = useState<WorkshopState | null>(null);

  useEffect(() => {
    let active = true;
    oficinaService.loadState().then((loaded) => {
      if (active) setState(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleWorkshopOpen = useCallback(async () => {
    const next = await oficinaService.toggleWorkshopOpen();
    setState(next);
  }, []);

  const updateSettings = useCallback(async (settings: WorkshopSettings) => {
    const next = await oficinaService.updateSettings(settings);
    setState(next);
  }, []);

  const updateHighlights = useCallback(async (highlights: StructureHighlight[]) => {
    const next = await oficinaService.updateHighlights(highlights);
    setState(next);
  }, []);

  const updateShowcaseItems = useCallback(async (showcaseItems: ShowcaseServiceItem[]) => {
    const next = await oficinaService.updateShowcaseItems(showcaseItems);
    setState(next);
  }, []);

  const updateShowcaseConfig = useCallback(
    async (payload: {
      showcaseTitle: string;
      showcaseSubtitle: string;
      highlights: StructureHighlight[];
      showcaseItems: ShowcaseServiceItem[];
    }) => {
      const next = await oficinaService.updateShowcaseConfig(payload);
      setState(next);
    },
    []
  );

  const createServiceOrder = useCallback(
    async (payload: {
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
    }): Promise<ServiceOrder> => {
      const { state: next, created } = await oficinaService.createServiceOrder(payload);
      setState(next);
      return created;
    },
    []
  );

  const updateServiceOrder = useCallback(async (updated: ServiceOrder) => {
    const next = await oficinaService.updateServiceOrder(updated);
    setState(next);
  }, []);

  const updateOsStage = useCallback(async (osId: string, nextStatus: OsStage) => {
    const next = await oficinaService.updateOsStage(osId, nextStatus);
    setState(next);
  }, []);

  const toggleOsChecklistItem = useCallback(
    async (osId: string, itemId: string, concluido?: boolean) => {
      const next = await oficinaService.toggleOsChecklistItem(osId, itemId, concluido);
      setState(next);
    },
    []
  );

  const deleteServiceOrder = useCallback(async (osId: string) => {
    const next = await oficinaService.deleteServiceOrder(osId);
    setState(next);
  }, []);

  const upsertBudget = useCallback(
    async (payload: Omit<Orcamento, 'id' | 'number'> & { id?: string; number?: string }) => {
      const { state: next, saved } = await oficinaService.upsertBudget(payload);
      setState(next);
      return saved;
    },
    []
  );

  const updateBudgetStatus = useCallback(async (budgetId: string, status: BudgetStatus) => {
    const next = await oficinaService.updateBudgetStatus(budgetId, status);
    setState(next);
  }, []);

  const deleteBudget = useCallback(async (budgetId: string) => {
    const next = await oficinaService.deleteBudget(budgetId);
    setState(next);
  }, []);

  const convertBudgetToOs = useCallback(async (budgetId: string) => {
    const res = await oficinaService.convertBudgetToOs(budgetId);
    setState(res.state);
    return { order: res.order, alreadyConverted: res.alreadyConverted };
  }, []);

  const launchOrderToCashier = useCallback(
    async (
      os: ServiceOrder,
      formaPagamento = 'Pix',
      statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar' = 'Pago / Efetivado',
      options?: Omit<CashierSettlementOptions, 'formaPagamento' | 'statusPagamento'>
    ) => {
      const { state: next, action } = await oficinaService.launchOrderToCashier(
        os,
        formaPagamento,
        statusPagamento,
        options
      );
      setState(next);
      return action;
    },
    []
  );

  const bookFromPortal = useCallback(
    async (payload: {
      nome: string;
      whatsapp: string;
      placa: string;
      modelo: string;
      servico: string;
      dataISO: string;
      horario: string;
      pin: string;
      informacoesVeiculo?: string;
    }) => {
      const { state: next, order, slot } = await oficinaService.bookFromPortal(payload);
      setState(next);
      return { order, slot };
    },
    []
  );

  const upsertAgendaSlot = useCallback(async (slot: AgendaSlot) => {
    const next = await oficinaService.upsertAgendaSlot(slot);
    setState(next);
  }, []);

  const upsertAgendaSlotsBatch = useCallback(async (slots: AgendaSlot[]) => {
    const next = await oficinaService.upsertAgendaSlotsBatch(slots);
    setState(next);
  }, []);

  const cancelAgendaSlot = useCallback(async (slotId: string) => {
    const next = await oficinaService.cancelAgendaSlot(slotId);
    setState(next);
  }, []);

  const confirmSlotToOs = useCallback(async (slotId: string): Promise<ServiceOrder | null> => {
    const { state: next, order } = await oficinaService.confirmSlotToOs(slotId);
    setState(next);
    return order;
  }, []);

  const quickCreateCustomer = useCallback(
    async (payload: {
      nome: string;
      whatsapp: string;
      cpfCnpj?: string;
      pin: string;
      placa: string;
      modelo: string;
      ano?: string;
      cor?: string;
    }): Promise<Customer> => {
      const { state: next, customer } = await oficinaService.quickCreateCustomer(payload);
      setState(next);
      return customer;
    },
    []
  );

  const upsertCustomer = useCallback(async (customer: Customer) => {
    const next = await oficinaService.upsertCustomer(customer);
    setState(next);
  }, []);

  const deleteCustomer = useCallback(async (customerId: string) => {
    const next = await oficinaService.deleteCustomer(customerId);
    setState(next);
  }, []);

  const upsertService = useCallback(async (service: CatalogService) => {
    const next = await oficinaService.upsertService(service);
    setState(next);
  }, []);

  const deleteService = useCallback(async (serviceId: string) => {
    const next = await oficinaService.deleteService(serviceId);
    setState(next);
  }, []);

  const addServiceCategory = useCallback(async (category: string) => {
    const next = await oficinaService.addServiceCategory(category);
    setState(next);
  }, []);

  const toggleServiceOnline = useCallback(async (serviceId: string) => {
    const next = await oficinaService.toggleServiceOnline(serviceId);
    setState(next);
  }, []);

  const addTransaction = useCallback(
    async (
      tx: Omit<FinancialTransaction, 'id'>,
      recurrence?: { frequencia: RecurrenceFrequency; diaVencimento: number }
    ) => {
      const next = await oficinaService.addTransaction(tx, recurrence);
      setState(next);
    },
    []
  );

  const updateTransaction = useCallback(async (tx: FinancialTransaction) => {
    const next = await oficinaService.updateTransaction(tx);
    setState(next);
  }, []);

  const settleTransaction = useCallback(
    async (txId: string, options?: CashierSettlementOptions) => {
      const next = await oficinaService.settleTransaction(txId, options);
      setState(next);
    },
    []
  );

  const reverseTransaction = useCallback(async (txId: string) => {
    const next = await oficinaService.reverseTransaction(txId);
    setState(next);
  }, []);

  const deleteTransaction = useCallback(async (txId: string) => {
    const next = await oficinaService.deleteTransaction(txId);
    setState(next);
  }, []);

  const upsertPurchase = useCallback(
    async (payload: Omit<PurchaseRecord, 'id' | 'transactionId'> & { id?: string }) => {
      const next = await oficinaService.upsertPurchase(payload);
      setState(next);
    },
    []
  );

  const deletePurchase = useCallback(async (purchaseId: string) => {
    const next = await oficinaService.deletePurchase(purchaseId);
    setState(next);
  }, []);

  const upsertPaymentMethod = useCallback(
    async (pm: Omit<PaymentMethod, 'id'> & { id?: string }) => {
      const next = await oficinaService.upsertPaymentMethod(pm);
      setState(next);
    },
    []
  );

  const togglePaymentMethodActive = useCallback(async (pmId: string) => {
    const next = await oficinaService.togglePaymentMethodActive(pmId);
    setState(next);
  }, []);

  const deletePaymentMethod = useCallback(async (pmId: string) => {
    const next = await oficinaService.deletePaymentMethod(pmId);
    setState(next);
  }, []);

  const upsertRecurringExpense = useCallback(
    async (rule: Omit<RecurringExpenseRule, 'id'> & { id?: string }) => {
      const next = await oficinaService.upsertRecurringExpense(rule);
      setState(next);
    },
    []
  );

  const toggleRecurringExpenseStatus = useCallback(async (ruleId: string) => {
    const next = await oficinaService.toggleRecurringExpenseStatus(ruleId);
    setState(next);
  }, []);

  const deleteRecurringExpense = useCallback(async (ruleId: string) => {
    const next = await oficinaService.deleteRecurringExpense(ruleId);
    setState(next);
  }, []);

  const generateMonthlyRecurringTransactions = useCallback(async (targetMonthYM?: string) => {
    const res = await oficinaService.generateMonthlyRecurringTransactions(targetMonthYM);
    setState(res.state);
    return res;
  }, []);

  const upsertEmployee = useCallback(
    async (
      payload: Omit<Employee, 'id' | 'permissoes' | 'criadoEm'> & {
        id?: string;
        permissoes?: UserPermissions;
        criadoEm?: string;
      }
    ): Promise<Employee> => {
      const { state: next, saved } = await oficinaService.upsertEmployee(payload);
      setState(next);
      return saved;
    },
    []
  );

  const updateEmployeePermissions = useCallback(
    async (employeeId: string, permissoes: UserPermissions) => {
      const next = await oficinaService.updateEmployeePermissions(employeeId, permissoes);
      setState(next);
    },
    []
  );

  const deleteEmployee = useCallback(async (employeeId: string) => {
    const next = await oficinaService.deleteEmployee(employeeId);
    setState(next);
  }, []);

  return {
    state,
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
