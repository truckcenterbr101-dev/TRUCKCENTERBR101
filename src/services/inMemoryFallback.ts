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
import {
  addDaysISO,
  downloadCSV,
  getTodaySP,
  normalizeDigits,
  normalizePlate,
  slugifyFilename,
} from '../utils/format';
import { createDefaultSiteContent, EMPTY_WORKSHOP_SETTINGS } from './supabaseMappers';
import {
  formatarLoginCorporativo,
  HIDDEN_SUPPORT_EMAIL,
  isHiddenSupportAccount,
} from '../utils/formatters';

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

let seq = 1;
const nextId = (prefix: string) => `${prefix}-local-${seq++}`;
const nextNumber = (items: Array<{ number: string }>) => {
  const max = items.reduce((acc, item) => {
    const n = parseInt(item.number, 10);
    return Number.isFinite(n) && n > acc ? n : acc;
  }, 0);
  return String(max + 1).padStart(4, '0');
};

export function createInMemoryOficinaService(
  fullAdminPermissions: UserPermissions,
  normalizePermissionsFn: (p: Partial<UserPermissions> | undefined, role: Employee['cargo']) => UserPermissions
) {
  let state: Required<WorkshopState> = {
    workshopOpen: true,
    settings: { ...EMPTY_WORKSHOP_SETTINGS },
    orders: [],
    budgets: [],
    slots: [],
    customers: [],
    services: [],
    serviceCategories: [],
    transactions: [],
    purchases: [],
    paymentMethods: [],
    recurringExpenses: [],
    employees: [],
    showcaseTitle: 'Estrutura Industrial & Padrão Técnico',
    showcaseSubtitle:
      'Tecnologia de diagnóstico, ferramental pesado e pátio estruturado para manter sua frota rodando com previsibilidade.',
    highlights: [],
    showcaseItems: [],
    siteContent: createDefaultSiteContent(EMPTY_WORKSHOP_SETTINGS),
  };

  let sessionEmployee: Employee | null = null;

  const snapshot = (): WorkshopState => clone(state);

  const ensureCustomer = (payload: {
    nome: string;
    whatsapp: string;
    cpfCnpj?: string;
    pin?: string;
    placa?: string;
    modelo?: string;
    ano?: string;
    cor?: string;
  }): Customer => {
    const digits = normalizeDigits(payload.whatsapp);
    const existing = state.customers.find((c) => normalizeDigits(c.whatsapp) === digits && digits);
    const todayBR = getTodaySP().split('-').reverse().join('/');
    if (existing) {
      if (payload.placa) {
        const normPlate = normalizePlate(payload.placa);
        const hasVehicle = existing.veiculos.some((v) => normalizePlate(v.placa) === normPlate);
        if (!hasVehicle) {
          existing.veiculos.push({
            id: nextId('veh'),
            placa: normPlate,
            modelo: payload.modelo || '-',
            ano: payload.ano || '-',
            cor: payload.cor || '-',
          });
        }
      }
      existing.ultimaVisita = todayBR;
      return existing;
    }

    const created: Customer = {
      id: nextId('cus'),
      nome: payload.nome.trim() || 'Cliente',
      whatsapp: payload.whatsapp.trim(),
      cpfCnpj: payload.cpfCnpj?.trim() || undefined,
      pin: payload.pin || '0000',
      ultimaVisita: todayBR,
      veiculos: payload.placa
        ? [
            {
              id: nextId('veh'),
              placa: normalizePlate(payload.placa),
              modelo: payload.modelo || '-',
              ano: payload.ano || '-',
              cor: payload.cor || '-',
            },
          ]
        : [],
    };
    state.customers.unshift(created);
    return created;
  };

  return {
    isConfigured(): boolean {
      return false;
    },

    async loadState(): Promise<WorkshopState> {
      return snapshot();
    },

    async hasAnyEmployee(): Promise<boolean> {
      return state.employees.length > 0;
    },

    async bootstrapFirstAdmin(payload: {
      nome: string;
      email: string;
      telefone?: string;
      password: string;
    }): Promise<{ ok: boolean; error?: string; employee?: Employee }> {
      let email = '';
      try {
        email = formatarLoginCorporativo(payload.email);
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Informe um usuário válido.',
        };
      }
      if (!payload.nome.trim() || !email || payload.password.trim().length < 6) {
        return {
          ok: false,
          error: 'Informe nome, usuário válido e senha com pelo menos 6 caracteres.',
        };
      }
      const emp: Employee = {
        id: nextId('emp'),
        nome: payload.nome.trim(),
        cargo: 'Administrador / Chefe',
        email,
        telefone: payload.telefone?.trim() || '',
        status: 'Ativo',
        permissoes: clone(fullAdminPermissions),
        criadoEm: getTodaySP(),
      };
      state.employees.unshift(emp);
      sessionEmployee = emp;
      return { ok: true, employee: clone(emp) };
    },

    async isAuthenticated(): Promise<boolean> {
      return Boolean(sessionEmployee && sessionEmployee.status === 'Ativo');
    },

    async getCurrentSessionEmployee(): Promise<Employee | null> {
      return sessionEmployee ? clone(sessionEmployee) : null;
    },

    async authenticateAdmin(
      email: string,
      password: string
    ): Promise<{ ok: boolean; error?: string; employee?: Employee }> {
      const p = password.trim();
      if (!email.trim() || !p) {
        return { ok: false, error: 'Informe seu usuário e senha de acesso.' };
      }
      let resolvedEmail = '';
      try {
        resolvedEmail = formatarLoginCorporativo(email);
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Usuário inválido.',
        };
      }
      const found = state.employees.find((emp) => emp.email.toLowerCase() === resolvedEmail);
      if (!found) {
        return { ok: false, error: 'Usuário ou senha inválidos.' };
      }
      if (found.status !== 'Ativo') {
        return { ok: false, error: 'Este colaborador está Inativo no momento.' };
      }
      sessionEmployee = found;
      return { ok: true, employee: clone(found) };
    },

    async logoutAdmin(): Promise<void> {
      sessionEmployee = null;
    },

    async upsertEmployee(
      payload: Omit<Employee, 'id' | 'permissoes' | 'criadoEm'> & {
        id?: string;
        permissoes?: UserPermissions;
        criadoEm?: string;
      }
    ): Promise<{ state: WorkshopState; saved: Employee }> {
      const cleanEmail = formatarLoginCorporativo(payload.email);
      const existingIdx = payload.id
        ? state.employees.findIndex((e) => e.id === payload.id)
        : state.employees.findIndex((e) => e.email.trim().toLowerCase() === cleanEmail);
      const prev = existingIdx >= 0 ? state.employees[existingIdx] : undefined;
      if ((prev && isHiddenSupportAccount(prev)) || cleanEmail === HIDDEN_SUPPORT_EMAIL) {
        throw new Error('Esta conta de suporte é protegida e não pode ser alterada pela interface.');
      }
      const saved: Employee = {
        id: prev ? prev.id : nextId('emp'),
        nome: payload.nome.trim(),
        cargo: payload.cargo,
        email: cleanEmail,
        telefone: payload.telefone?.trim() || '',
        authLinked: prev ? prev.authLinked : Boolean(payload.senhaProvisoria?.trim()),
        status: payload.status,
        permissoes: normalizePermissionsFn(payload.permissoes, payload.cargo),
        criadoEm: prev?.criadoEm || payload.criadoEm || getTodaySP(),
      };
      if (existingIdx >= 0) {
        state.employees[existingIdx] = saved;
      } else {
        state.employees.unshift(saved);
      }
      return { state: snapshot(), saved: clone(saved) };
    },

    async updateEmployeePermissions(employeeId: string, permissoes: UserPermissions): Promise<WorkshopState> {
      const emp = state.employees.find((e) => e.id === employeeId);
      if (emp) {
        if (isHiddenSupportAccount(emp)) {
          throw new Error('Esta conta de suporte é protegida e suas permissões não podem ser alteradas pela interface.');
        }
        emp.permissoes = normalizePermissionsFn(permissoes, emp.cargo);
      }
      return snapshot();
    },

    async deleteEmployee(employeeId: string): Promise<WorkshopState> {
      const target = state.employees.find((e) => e.id === employeeId);
      if (target && isHiddenSupportAccount(target)) {
        throw new Error('Esta conta de suporte é protegida e não pode ser excluída pela interface.');
      }
      state.employees = state.employees.filter((e) => e.id !== employeeId);
      if (sessionEmployee?.id === employeeId) {
        sessionEmployee = null;
      }
      return snapshot();
    },

    async toggleWorkshopOpen(): Promise<WorkshopState> {
      state.workshopOpen = !state.workshopOpen;
      return snapshot();
    },

    async updateSettings(settings: WorkshopSettings): Promise<WorkshopState> {
      state.settings = clone(settings);
      return snapshot();
    },

    async updateHighlights(highlights: StructureHighlight[]): Promise<WorkshopState> {
      state.highlights = clone(highlights);
      return snapshot();
    },

    async updateShowcaseItems(showcaseItems: ShowcaseServiceItem[]): Promise<WorkshopState> {
      state.showcaseItems = clone(showcaseItems);
      return snapshot();
    },

    async updateSiteContent(siteContent: SiteContentConfig): Promise<WorkshopState> {
      state.siteContent = clone(siteContent);
      state.showcaseTitle = siteContent.showcaseTitle;
      state.showcaseSubtitle = siteContent.showcaseSubtitle;
      return snapshot();
    },

    async fetchPublicPortalContent(currentSettings?: WorkshopSettings): Promise<{
      siteContent: SiteContentConfig;
      showcaseItems: ShowcaseServiceItem[];
      highlights: StructureHighlight[];
      showcaseTitle: string;
      showcaseSubtitle: string;
    }> {
      const siteContent = state.siteContent
        ? clone(state.siteContent)
        : createDefaultSiteContent(currentSettings || state.settings);
      return {
        siteContent,
        showcaseItems: clone(state.showcaseItems),
        highlights: clone(state.highlights),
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
      state.showcaseTitle = payload.siteContent?.showcaseTitle || payload.showcaseTitle;
      state.showcaseSubtitle = payload.siteContent?.showcaseSubtitle || payload.showcaseSubtitle;
      state.highlights = clone(payload.highlights);
      state.showcaseItems = clone(payload.showcaseItems);
      if (payload.siteContent) {
        state.siteContent = clone(payload.siteContent);
      }
      return snapshot();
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
      const today = getTodaySP();
      const customer = ensureCustomer({
        nome: payload.cliente,
        whatsapp: payload.whatsapp,
        cpfCnpj: payload.cpfCnpj,
        pin: payload.pin,
        placa: payload.placa,
        modelo: payload.modelo,
        ano: payload.ano,
        cor: payload.cor,
      });
      const created: ServiceOrder = {
        id: nextId('os'),
        number: nextNumber(state.orders),
        placa: normalizePlate(payload.placa),
        modelo: payload.modelo,
        ano: payload.ano || '-',
        cor: payload.cor,
        km: payload.km || '-',
        cliente: payload.cliente,
        whatsapp: payload.whatsapp,
        cpfCnpj: payload.cpfCnpj,
        pin: payload.pin || customer.pin,
        dataEntrada: today,
        previsaoEntrega: addDaysISO(today, 1),
        previsaoTexto: 'a definir',
        status: payload.status || 'Aguardando Avaliação',
        descricao: payload.descricao,
        notaProgresso: '',
        informacoesVeiculo: payload.informacoesVeiculo,
        pecas: [],
        mao:
          payload.valorInicial && payload.valorInicial > 0
            ? [{ id: nextId('item'), desc: payload.descricao || 'Serviço', qtd: 1, unit: payload.valorInicial }]
            : [],
      };
      state.orders.unshift(created);
      return { state: snapshot(), created: clone(created) };
    },

    async updateServiceOrder(updated: ServiceOrder): Promise<WorkshopState> {
      const idx = state.orders.findIndex((o) => o.id === updated.id);
      if (idx >= 0) {
        state.orders[idx] = clone(updated);
      }
      return snapshot();
    },

    async updateOsStage(osId: string, nextStatus: OsStage): Promise<WorkshopState> {
      const order = state.orders.find((o) => o.id === osId);
      if (order) {
        order.status = nextStatus;
        if (nextStatus === 'Entregue') {
          order.dataEntrega = getTodaySP();
        }
      }
      return snapshot();
    },

    async toggleOsChecklistItem(osId: string, itemId: string, concluido?: boolean): Promise<WorkshopState> {
      const order = state.orders.find((o) => o.id === osId);
      if (order) {
        order.mao = order.mao.map((item) =>
          item.id === itemId ? { ...item, concluido: concluido ?? !item.concluido } : item
        );
      }
      return snapshot();
    },

    async deleteServiceOrder(osId: string): Promise<WorkshopState> {
      state.orders = state.orders.filter((o) => o.id !== osId);
      return snapshot();
    },

    async upsertBudget(
      payload: Omit<Orcamento, 'id' | 'number'> & { id?: string; number?: string }
    ): Promise<{ state: WorkshopState; saved: Orcamento }> {
      const existingIdx = payload.id ? state.budgets.findIndex((b) => b.id === payload.id) : -1;
      const saved: Orcamento = {
        ...clone(payload),
        id: existingIdx >= 0 ? state.budgets[existingIdx].id : nextId('orc'),
        number:
          payload.number ||
          (existingIdx >= 0 ? state.budgets[existingIdx].number : nextNumber(state.budgets)),
      };
      if (existingIdx >= 0) {
        state.budgets[existingIdx] = saved;
      } else {
        state.budgets.unshift(saved);
      }
      return { state: snapshot(), saved: clone(saved) };
    },

    async updateBudgetStatus(budgetId: string, status: BudgetStatus): Promise<WorkshopState> {
      const b = state.budgets.find((item) => item.id === budgetId);
      if (b) b.status = status;
      return snapshot();
    },

    async deleteBudget(budgetId: string): Promise<WorkshopState> {
      state.budgets = state.budgets.filter((b) => b.id !== budgetId);
      return snapshot();
    },

    async convertBudgetToOs(
      budgetId: string
    ): Promise<{ state: WorkshopState; order: ServiceOrder; alreadyConverted: boolean }> {
      const existing = state.orders.find((o) => o.notaProgresso.includes(budgetId));
      const budget = state.budgets.find((b) => b.id === budgetId);
      if (existing) {
        return { state: snapshot(), order: clone(existing), alreadyConverted: true };
      }
      if (!budget) {
        throw new Error('Orçamento não encontrado.');
      }
      const today = getTodaySP();
      const order: ServiceOrder = {
        id: nextId('os'),
        number: nextNumber(state.orders),
        placa: budget.placa,
        modelo: budget.modelo,
        ano: budget.ano,
        cor: budget.cor,
        km: budget.km || '-',
        cliente: budget.cliente,
        whatsapp: budget.whatsapp,
        cpfCnpj: budget.cpfCnpj,
        pin: budget.pin || '0000',
        dataEntrada: today,
        previsaoEntrega: addDaysISO(today, 1),
        previsaoTexto: 'a definir',
        status: 'Aprovado',
        descricao: budget.descricao,
        notaProgresso: `Convertido do Orçamento #${budget.number}.`,
        informacoesVeiculo: budget.informacoesVeiculo,
        pecas: clone(budget.pecas),
        mao: clone(budget.mao),
      };
      state.orders.unshift(order);
      budget.status = 'Convertido em OS';
      budget.osId = order.id;
      budget.osNumero = order.number;
      return { state: snapshot(), order: clone(order), alreadyConverted: false };
    },

    async launchOrderToCashier(
      os: ServiceOrder,
      formaPagamento = 'Pix',
      statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar' = 'Pago / Efetivado',
      options?: Omit<CashierSettlementOptions, 'formaPagamento' | 'statusPagamento'>
    ): Promise<{ state: WorkshopState; action: 'created' | 'updated' }> {
      const grossTotal =
        os.pecas.reduce((s, p) => s + p.qtd * p.unit, 0) +
        os.mao.reduce((s, m) => s + m.qtd * m.unit, 0);
      const discountValue = options?.descontoValor ?? 0;
      const netDiscount =
        options?.descontoTipo === 'percentual'
          ? (grossTotal * discountValue) / 100
          : discountValue;
      const afterDiscount = Math.max(0, grossTotal - netDiscount);
      const feePercent = options?.taxaPercentual ?? 0;
      const feeAmount = (afterDiscount * feePercent) / 100;
      const netTotal = Math.max(0, afterDiscount - feeAmount);
      const existing = state.transactions.find((t) => t.osNumero === os.number && !t.estornado);
      const tx: FinancialTransaction = {
        id: existing ? existing.id : nextId('tx'),
        data: getTodaySP(),
        descricao: `OS #${os.number} — ${os.cliente}`,
        categoria: 'Serviços / OS',
        formaPagamento,
        statusPagamento,
        tipo: 'Receita',
        valor: netTotal,
        valorBruto: grossTotal,
        descontoTipo: options?.descontoTipo,
        descontoValor: options?.descontoValor,
        valorDesconto: netDiscount,
        taxaPercentual: feePercent,
        valorTaxa: feeAmount,
        valorLiquido: netTotal,
        osNumero: os.number,
      };
      if (existing) {
        Object.assign(existing, tx);
      } else {
        state.transactions.unshift(tx);
      }
      const order = state.orders.find((o) => o.id === os.id);
      if (order) order.lancadoNoCaixa = true;
      return { state: snapshot(), action: existing ? 'updated' : 'created' };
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
      const existingConflict = state.slots.find(
        (s) =>
          s.dateISO === payload.dataISO &&
          s.time === payload.horario &&
          (s.status === 'bloqueado' ||
            (s.status === 'ocupado' && s.agendaStatus !== 'Cancelado' && s.agendaStatus !== 'Falta'))
      );
      if (existingConflict) {
        throw new Error(
          existingConflict.status === 'bloqueado'
            ? 'Este horário está bloqueado pela oficina. Por favor, escolha outro horário disponível.'
            : 'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.'
        );
      }

      const { created } = await this.createServiceOrder({
        placa: payload.placa,
        modelo: payload.modelo,
        ano: '-',
        km: '-',
        cliente: payload.nome,
        whatsapp: payload.whatsapp,
        pin: payload.pin,
        descricao: payload.servico,
        informacoesVeiculo: payload.informacoesVeiculo,
      });
      const slot: AgendaSlot = {
        id: nextId('slot'),
        dateISO: payload.dataISO,
        time: payload.horario,
        status: 'ocupado',
        agendaStatus: 'Agendado',
        origin: 'online',
        placa: normalizePlate(payload.placa),
        modelo: payload.modelo,
        cliente: payload.nome,
        whatsapp: payload.whatsapp,
        servico: payload.servico,
        informacoesVeiculo: payload.informacoesVeiculo,
        pin: payload.pin,
        osId: created.id,
      };
      state.slots.push(slot);
      return { state: snapshot(), order: clone(created), slot: clone(slot) };
    },

    async getPublicAgendaAvailability(dateISO: string): Promise<AgendaSlot[]> {
      return state.slots
        .filter((s) => s.dateISO === dateISO)
        .map((s) => ({
          id: s.id,
          dateISO: s.dateISO,
          time: s.time,
          status:
            s.status === 'ocupado' && (s.agendaStatus === 'Cancelado' || s.agendaStatus === 'Falta')
              ? 'livre'
              : s.status,
        }));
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
      const digits = normalizeDigits(whatsapp);
      const orders = state.orders.filter(
        (o) => normalizeDigits(o.whatsapp) === digits && o.pin === pin
      );
      const upcomingSlots = state.slots.filter(
        (s) => normalizeDigits(s.whatsapp || '') === digits && s.pin === pin
      );
      const valid = orders.length > 0 || upcomingSlots.length > 0;
      return {
        valid,
        customerName: orders[0]?.cliente || upcomingSlots[0]?.cliente,
        orders: clone(orders),
        upcomingSlots: clone(upcomingSlots),
      };
    },

    async upsertAgendaSlot(slot: AgendaSlot): Promise<WorkshopState> {
      if (slot.status === 'ocupado') {
        const conflict = state.slots.find(
          (s) =>
            s.id !== slot.id &&
            s.dateISO === slot.dateISO &&
            s.time === slot.time &&
            (s.status === 'bloqueado' ||
              (s.status === 'ocupado' &&
                s.agendaStatus !== 'Cancelado' &&
                s.agendaStatus !== 'Falta'))
        );
        if (conflict) {
          throw new Error(
            conflict.status === 'bloqueado'
              ? 'Este horário está bloqueado pela oficina. Por favor, escolha outro horário disponível.'
              : 'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.'
          );
        }
      }
      const idx = state.slots.findIndex((s) => s.id === slot.id);
      if (idx >= 0) {
        state.slots[idx] = clone(slot);
      } else {
        state.slots.push({ ...clone(slot), id: slot.id || nextId('slot') });
      }
      return snapshot();
    },

    async upsertAgendaSlotsBatch(slots: AgendaSlot[]): Promise<WorkshopState> {
      for (const s of slots) {
        await this.upsertAgendaSlot(s);
      }
      return snapshot();
    },

    async cancelAgendaSlot(slotId: string): Promise<WorkshopState> {
      const slot = state.slots.find((s) => s.id === slotId);
      if (slot) {
        slot.status = 'livre';
        slot.agendaStatus = 'Cancelado';
      }
      return snapshot();
    },

    async confirmSlotToOs(slotId: string): Promise<{ state: WorkshopState; order: ServiceOrder | null }> {
      const slot = state.slots.find((s) => s.id === slotId);
      if (!slot) return { state: snapshot(), order: null };
      const { created } = await this.createServiceOrder({
        placa: slot.placa || '-',
        modelo: slot.modelo || '-',
        ano: '-',
        km: '-',
        cliente: slot.cliente || 'Cliente',
        whatsapp: slot.whatsapp || '',
        pin: slot.pin,
        descricao: slot.servico || 'Atendimento agendado',
        informacoesVeiculo: slot.informacoesVeiculo,
      });
      slot.osId = created.id;
      slot.agendaStatus = 'Convertido em OS';
      return { state: snapshot(), order: clone(created) };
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
      const customer = ensureCustomer(payload);
      return { state: snapshot(), customer: clone(customer) };
    },

    async upsertCustomer(customer: Customer): Promise<WorkshopState> {
      const normalized: Customer = {
        ...clone(customer),
        id: customer.id || nextId('cus'),
        veiculos: (customer.veiculos || []).map((v) => ({
          ...v,
          placa: normalizePlate(v.placa),
        })),
      };
      const idx = state.customers.findIndex((c) => c.id === customer.id);
      if (idx >= 0) {
        state.customers[idx] = normalized;
      } else {
        state.customers.unshift(normalized);
      }
      return snapshot();
    },

    async deleteCustomer(customerId: string): Promise<WorkshopState> {
      state.customers = state.customers.filter((c) => c.id !== customerId);
      return snapshot();
    },

    async upsertService(service: CatalogService): Promise<WorkshopState> {
      const idx = state.services.findIndex((s) => s.id === service.id);
      if (idx >= 0) {
        state.services[idx] = clone(service);
      } else {
        state.services.push({ ...clone(service), id: service.id || nextId('srv') });
      }
      return snapshot();
    },

    async deleteService(serviceId: string): Promise<WorkshopState> {
      state.services = state.services.filter((s) => s.id !== serviceId);
      return snapshot();
    },

    async addServiceCategory(category: string): Promise<WorkshopState> {
      const name = category.trim();
      if (name && !state.serviceCategories.includes(name)) {
        state.serviceCategories.push(name);
      }
      return snapshot();
    },

    async toggleServiceOnline(serviceId: string): Promise<WorkshopState> {
      const srv = state.services.find((s) => s.id === serviceId);
      if (srv) srv.ativoOnline = !srv.ativoOnline;
      return snapshot();
    },

    async addTransaction(
      tx: Omit<FinancialTransaction, 'id'>,
      recurrence?: { frequencia: RecurrenceFrequency; diaVencimento: number }
    ): Promise<WorkshopState> {
      if (recurrence) {
        state.recurringExpenses.push({
          id: nextId('rec'),
          descricao: tx.descricao,
          categoria: tx.categoria,
          formaPagamento: tx.formaPagamento,
          valorPadrao: tx.valor,
          frequencia: recurrence.frequencia,
          diaVencimento: recurrence.diaVencimento,
          status: 'Ativa',
          ultimoMesGerado: tx.data.slice(0, 7),
        });
      }
      state.transactions.unshift({ ...clone(tx), id: nextId('tx') });
      return snapshot();
    },

    async updateTransaction(tx: FinancialTransaction): Promise<WorkshopState> {
      const idx = state.transactions.findIndex((t) => t.id === tx.id);
      if (idx >= 0) state.transactions[idx] = clone(tx);
      return snapshot();
    },

    async settleTransaction(txId: string, options?: CashierSettlementOptions): Promise<WorkshopState> {
      const tx = state.transactions.find((t) => t.id === txId);
      if (tx) {
        tx.statusPagamento = options?.statusPagamento || 'Pago / Efetivado';
        if (options?.formaPagamento) tx.formaPagamento = options.formaPagamento;
        if (options?.descontoTipo !== undefined) tx.descontoTipo = options.descontoTipo;
        if (options?.descontoValor !== undefined) tx.descontoValor = options.descontoValor;
        if (options?.taxaPercentual !== undefined) tx.taxaPercentual = options.taxaPercentual;
      }
      return snapshot();
    },

    async reverseTransaction(txId: string): Promise<WorkshopState> {
      const tx = state.transactions.find((t) => t.id === txId);
      if (tx) tx.estornado = true;
      return snapshot();
    },

    async deleteTransaction(txId: string): Promise<WorkshopState> {
      state.transactions = state.transactions.filter((t) => t.id !== txId);
      return snapshot();
    },

    async upsertPurchase(
      payload: Omit<PurchaseRecord, 'id' | 'transactionId'> & { id?: string }
    ): Promise<WorkshopState> {
      const idx = payload.id ? state.purchases.findIndex((p) => p.id === payload.id) : -1;
      const saved: PurchaseRecord = {
        ...clone(payload),
        id: idx >= 0 ? state.purchases[idx].id : nextId('pur'),
      };
      if (idx >= 0) {
        state.purchases[idx] = saved;
      } else {
        state.purchases.unshift(saved);
      }
      return snapshot();
    },

    async deletePurchase(purchaseId: string): Promise<WorkshopState> {
      state.purchases = state.purchases.filter((p) => p.id !== purchaseId);
      return snapshot();
    },

    async upsertPaymentMethod(pm: Omit<PaymentMethod, 'id'> & { id?: string }): Promise<WorkshopState> {
      const idx = pm.id ? state.paymentMethods.findIndex((p) => p.id === pm.id) : -1;
      const saved: PaymentMethod = {
        ...clone(pm),
        id: idx >= 0 ? state.paymentMethods[idx].id : nextId('pm'),
      };
      if (idx >= 0) {
        state.paymentMethods[idx] = saved;
      } else {
        state.paymentMethods.push(saved);
      }
      return snapshot();
    },

    async togglePaymentMethodActive(pmId: string): Promise<WorkshopState> {
      const pm = state.paymentMethods.find((p) => p.id === pmId);
      if (pm) pm.ativo = !pm.ativo;
      return snapshot();
    },

    async deletePaymentMethod(pmId: string): Promise<WorkshopState> {
      state.paymentMethods = state.paymentMethods.filter((p) => p.id !== pmId);
      return snapshot();
    },

    async upsertRecurringExpense(
      rule: Omit<RecurringExpenseRule, 'id'> & { id?: string }
    ): Promise<WorkshopState> {
      const idx = rule.id ? state.recurringExpenses.findIndex((r) => r.id === rule.id) : -1;
      const saved: RecurringExpenseRule = {
        ...clone(rule),
        id: idx >= 0 ? state.recurringExpenses[idx].id : nextId('rec'),
      };
      if (idx >= 0) {
        state.recurringExpenses[idx] = saved;
      } else {
        state.recurringExpenses.push(saved);
      }
      return snapshot();
    },

    async toggleRecurringExpenseStatus(ruleId: string): Promise<WorkshopState> {
      const r = state.recurringExpenses.find((item) => item.id === ruleId);
      if (r) r.status = r.status === 'Pausada' ? 'Ativa' : 'Pausada';
      return snapshot();
    },

    async deleteRecurringExpense(ruleId: string): Promise<WorkshopState> {
      state.recurringExpenses = state.recurringExpenses.filter((r) => r.id !== ruleId);
      return snapshot();
    },

    async generateMonthlyRecurringTransactions(targetMonthYM?: string): Promise<{
      state: WorkshopState;
      createdCount: number;
      skippedCount: number;
      monthLabel: string;
    }> {
      const ym = targetMonthYM || getTodaySP().slice(0, 7);
      return { state: snapshot(), createdCount: 0, skippedCount: 0, monthLabel: ym };
    },

    async exportFinanceCsv(periodLabel: string, list: FinancialTransaction[]): Promise<string> {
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
}
