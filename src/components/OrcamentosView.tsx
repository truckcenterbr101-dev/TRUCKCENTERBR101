import React, { useEffect, useMemo, useState } from 'react';
import { FULL_ADMIN_PERMISSIONS, resolveBudgetStatus } from '../services/oficinaService';
import {
  BudgetStatus,
  CatalogService,
  Customer,
  Orcamento,
  OsBudgetItem,
  ServiceOrder,
  UserPermissions,
  WorkshopSettings,
} from '../types';
import {
  addDaysISO,
  formatBRL,
  formatDateBR,
  getOsTotals,
  getPhonePlaceholderFromSettings,
  getTodaySP,
  normalizeDigits,
  normalizePlate,
} from '../utils/format';
import {
  displayPlateBR,
  formatPhoneBR,
  formatPlateBR,
  formatVehicleYear,
  isValidPhoneBR,
  isValidPlateBR,
  isValidVehicleYear,
  normalizePlateForDB,
  normalizeVehicleModel,
  PHONE_ERROR_MESSAGE,
  PHONE_PLACEHOLDER,
  PLATE_ERROR_MESSAGE,
  PLATE_PLACEHOLDER,
  YEAR_ERROR_MESSAGE,
  YEAR_PLACEHOLDER,
} from '../utils/formatters';
import { Icon } from './Icon';
import { QuickCustomerModal, QuickCustomerPayload } from './QuickCustomerModal';

interface OrcamentosViewProps {
  budgets: Orcamento[];
  customers: Customer[];
  services: CatalogService[];
  settings: WorkshopSettings;
  openCreateNonce?: number;
  onConsumeOpenCreate?: () => void;
  onUpsertBudget: (
    payload: Omit<Orcamento, 'id' | 'number'> & { id?: string; number?: string }
  ) => Promise<Orcamento>;
  onUpdateBudgetStatus: (budgetId: string, status: BudgetStatus) => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
  onConvertBudgetToOs: (budgetId: string) => Promise<{
    order: ServiceOrder | null;
    alreadyConverted?: boolean;
  }>;
  onQuickCreateCustomer: (payload: QuickCustomerPayload) => Promise<Customer>;
  onPrintBudget: (budget: Orcamento) => void;
  onEditOrder: (osId: string) => void;
  permissions?: UserPermissions;
}

type BudgetFilterKey =
  | 'all'
  | 'abertos'
  | 'aprovados_group'
  | 'recusados_group'
  | BudgetStatus;

const CUSTOM_CUSTOMER_OPTION = '__custom__';
const CUSTOM_VEHICLE_OPTION = '__custom_vehicle__';

const BUDGET_STATUS_BADGE: Record<BudgetStatus, string> = {
  'Aberto / Enviado': 'bg-[#0E2B52] text-[#93C5FD] border-[#1A73E8]/45',
  Aprovado: 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/45',
  'Convertido em OS': 'bg-[#18B818] text-[#041508] border-[#18B818]',
  Recusado: 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/40',
  Expirado: 'bg-[#3A280A] text-[#FBBF24] border-[#F59E0B]/40',
};

export const OrcamentosView: React.FC<OrcamentosViewProps> = ({
  budgets,
  customers,
  services,
  settings,
  openCreateNonce,
  onConsumeOpenCreate,
  onUpsertBudget,
  onUpdateBudgetStatus,
  onDeleteBudget,
  onConvertBudgetToOs,
  onQuickCreateCustomer,
  onPrintBudget,
  onEditOrder,
  permissions = FULL_ADMIN_PERMISSIONS,
}) => {
  const canCreateEdit = permissions.orcamentos.criarEditar;
  const canApprove = permissions.orcamentos.aprovarConverter;
  const canDelete = permissions.orcamentos.excluir;
  const canCreateCustomer = permissions.clientes.cadastrarEditar;
  const canViewPatio = permissions.patio.visualizar;

  const todaySP = getTodaySP();
  const phonePlaceholder = PHONE_PLACEHOLDER || getPhonePlaceholderFromSettings(settings.telefone);
  const defaultValidadeDias = Math.max(1, Number(settings.validadeOrcamentoDias) || 7);

  const [statusFilter, setStatusFilter] = useState<BudgetFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; osId?: string; osNumber?: string } | null>(
    null
  );
  const [budgetToDelete, setBudgetToDelete] = useState<Orcamento | null>(null);

  // Modal Criar / Editar Orçamento
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Orcamento | null>(null);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Campos do formulário
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [cliente, setCliente] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [pin, setPin] = useState('1234');
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [ano, setAno] = useState('2022');
  const [phoneError, setPhoneError] = useState('');
  const [plateError, setPlateError] = useState('');
  const [yearError, setYearError] = useState('');
  const [cor, setCor] = useState('');
  const [km, setKm] = useState('');
  const [dataCriacao, setDataCriacao] = useState(todaySP);
  const [validadeDias, setValidadeDias] = useState(defaultValidadeDias);
  const [dataValidade, setDataValidade] = useState(addDaysISO(todaySP, defaultValidadeDias));
  const [formStatus, setFormStatus] = useState<BudgetStatus>('Aberto / Enviado');
  const [descricao, setDescricao] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [informacoesVeiculo, setInformacoesVeiculo] = useState('');
  const [pecas, setPecas] = useState<OsBudgetItem[]>([]);
  const [mao, setMao] = useState<OsBudgetItem[]>([]);
  const [selectedCatalogServiceId, setSelectedCatalogServiceId] = useState<string>(
    services[0]?.id || ''
  );

  useEffect(() => {
    if (!selectedCatalogServiceId && services.length > 0) {
      setSelectedCatalogServiceId(services[0].id);
    }
  }, [services, selectedCatalogServiceId]);

  const resetModalForm = () => {
    const today = getTodaySP();
    const days = Math.max(1, Number(settings.validadeOrcamentoDias) || 7);
    setEditingBudget(null);
    setCustomerSearch('');
    setSelectedCustomerId('');
    setSelectedVehicleId('');
    setCliente('');
    setWhatsapp('');
    setCpfCnpj('');
    setPin('1234');
    setPlaca('');
    setModelo('');
    setAno('2022');
    setCor('');
    setKm('');
    setDataCriacao(today);
    setValidadeDias(days);
    setDataValidade(addDaysISO(today, days));
    setFormStatus('Aberto / Enviado');
    setDescricao('');
    setObservacoes('');
    setInformacoesVeiculo('');
    setPecas([]);
    setMao([]);
    setSelectedCatalogServiceId(services[0]?.id || '');
    setPhoneError('');
    setPlateError('');
    setYearError('');
  };

  const openNewBudgetModal = () => {
    if (!canCreateEdit) return;
    resetModalForm();
    setModalOpen(true);
  };

  useEffect(() => {
    if (openCreateNonce && openCreateNonce > 0) {
      if (canCreateEdit) {
        openNewBudgetModal();
      }
      if (onConsumeOpenCreate) {
        onConsumeOpenCreate();
      }
    }
  }, [openCreateNonce, canCreateEdit]);

  const openEditBudgetModal = (budget: Orcamento) => {
    setEditingBudget(budget);
    setCustomerSearch('');

    const bDigits = normalizeDigits(budget.whatsapp);
    const matchedCust = customers.find(
      (c) =>
        (bDigits && normalizeDigits(c.whatsapp) === bDigits) ||
        c.nome.trim().toLowerCase() === budget.cliente.trim().toLowerCase()
    );
    if (matchedCust) {
      setSelectedCustomerId(matchedCust.id);
      const matchedVeh = matchedCust.veiculos.find(
        (v) => normalizePlate(v.placa) === normalizePlate(budget.placa)
      );
      setSelectedVehicleId(matchedVeh?.id || CUSTOM_VEHICLE_OPTION);
    } else {
      setSelectedCustomerId(CUSTOM_CUSTOMER_OPTION);
      setSelectedVehicleId('');
    }

    setCliente(budget.cliente);
    setWhatsapp(formatPhoneBR(budget.whatsapp));
    setCpfCnpj(budget.cpfCnpj || '');
    setPin(budget.pin || '1234');
    setPlaca(formatPlateBR(budget.placa));
    setModelo(budget.modelo);
    setAno(budget.ano && budget.ano !== '-' ? formatVehicleYear(budget.ano) : '');
    setPhoneError('');
    setPlateError('');
    setYearError('');
    setCor(budget.cor || '');
    setKm(budget.km || '');
    setDataCriacao(budget.dataCriacao);
    setValidadeDias(budget.validadeDias || defaultValidadeDias);
    setDataValidade(budget.dataValidade);
    setFormStatus(resolveBudgetStatus(budget, todaySP));
    setDescricao(budget.descricao);
    setObservacoes(budget.observacoes || '');
    setInformacoesVeiculo(budget.informacoesVeiculo || '');
    setPecas(budget.pecas.map((p) => ({ ...p })));
    setMao(budget.mao.map((m) => ({ ...m })));
    setModalOpen(true);
  };

  const resolvedBudgets = useMemo(
    () =>
      budgets.map((b) => ({
        ...b,
        resolvedStatus: resolveBudgetStatus(b, todaySP),
      })),
    [budgets, todaySP]
  );

  const summaryCounts = useMemo(() => {
    let abertos = 0;
    let aprovados = 0;
    let recusadosExpirados = 0;
    resolvedBudgets.forEach((b) => {
      if (b.resolvedStatus === 'Aberto / Enviado') abertos += 1;
      else if (b.resolvedStatus === 'Aprovado' || b.resolvedStatus === 'Convertido em OS') {
        aprovados += 1;
      } else if (b.resolvedStatus === 'Recusado' || b.resolvedStatus === 'Expirado') {
        recusadosExpirados += 1;
      }
    });
    return { abertos, aprovados, recusadosExpirados };
  }, [resolvedBudgets]);

  const filteredBudgets = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    const qPlate = normalizePlate(q);
    return resolvedBudgets.filter((b) => {
      if (statusFilter === 'abertos' && b.resolvedStatus !== 'Aberto / Enviado') return false;
      if (
        statusFilter === 'aprovados_group' &&
        b.resolvedStatus !== 'Aprovado' &&
        b.resolvedStatus !== 'Convertido em OS'
      ) {
        return false;
      }
      if (
        statusFilter === 'recusados_group' &&
        b.resolvedStatus !== 'Recusado' &&
        b.resolvedStatus !== 'Expirado'
      ) {
        return false;
      }
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'abertos' &&
        statusFilter !== 'aprovados_group' &&
        statusFilter !== 'recusados_group' &&
        b.resolvedStatus !== statusFilter
      ) {
        return false;
      }

      if (!q) return true;
      const hay = `${b.number} ORC-${b.number} ${b.cliente} ${b.placa} ${b.modelo} ${b.descricao}`.toUpperCase();
      return hay.includes(q) || (qPlate !== '' && normalizePlate(b.placa).includes(qPlate));
    });
  }, [resolvedBudgets, statusFilter, searchQuery]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const qDigits = normalizeDigits(customerSearch);
    const qPlate = normalizePlate(customerSearch);
    if (!q) return customers;
    return customers.filter((c) => {
      const nameMatch = c.nome.toLowerCase().includes(q);
      const phoneMatch = qDigits !== '' && normalizeDigits(c.whatsapp).includes(qDigits);
      const vehicleMatch = c.veiculos.some(
        (v) =>
          v.modelo.toLowerCase().includes(q) ||
          v.placa.toLowerCase().includes(q) ||
          (qPlate !== '' && normalizePlate(v.placa).includes(qPlate))
      );
      return nameMatch || phoneMatch || vehicleMatch;
    });
  }, [customers, customerSearch]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const applyVehicleFields = (veh?: Customer['veiculos'][number]) => {
    setPlateError('');
    setYearError('');
    if (!veh) {
      setPlaca('');
      setModelo('');
      setAno('2022');
      setCor('');
      return;
    }
    setPlaca(formatPlateBR(veh.placa));
    setModelo(veh.modelo);
    setAno(veh.ano && veh.ano !== '-' ? formatVehicleYear(veh.ano) : '');
    setCor(veh.cor && veh.cor !== '-' ? veh.cor : '');
  };

  const handleCustomerSelectChange = (val: string) => {
    setSelectedCustomerId(val);
    if (!val || val === CUSTOM_CUSTOMER_OPTION) {
      setSelectedVehicleId('');
      if (val === CUSTOM_CUSTOMER_OPTION) {
        setCliente('');
        setWhatsapp('');
        setCpfCnpj('');
        setPin(String(Math.floor(1000 + Math.random() * 9000)));
        applyVehicleFields(undefined);
      }
      return;
    }
    const found = customers.find((c) => c.id === val);
    if (found) {
      setCliente(found.nome);
      setWhatsapp(formatPhoneBR(found.whatsapp));
      setPhoneError('');
      setCpfCnpj(found.cpfCnpj || '');
      setPin(found.pin || '1234');
      if (found.veiculos.length > 0) {
        const primary = found.veiculos[0];
        setSelectedVehicleId(primary.id);
        applyVehicleFields(primary);
      } else {
        setSelectedVehicleId(CUSTOM_VEHICLE_OPTION);
        applyVehicleFields(undefined);
      }
    }
  };

  const handleVehicleSelectChange = (vehId: string) => {
    setSelectedVehicleId(vehId);
    if (!selectedCustomer || vehId === CUSTOM_VEHICLE_OPTION) {
      applyVehicleFields(undefined);
      return;
    }
    const veh = selectedCustomer.veiculos.find((v) => v.id === vehId);
    if (veh) applyVehicleFields(veh);
  };

  const handleValidadeDiasChange = (nextDaysRaw: string) => {
    const days = Math.max(1, Math.round(Number(nextDaysRaw) || 1));
    setValidadeDias(days);
    setDataValidade(addDaysISO(dataCriacao, days));
  };

  const addCatalogServiceToBudget = () => {
    const srv = services.find((s) => s.id === selectedCatalogServiceId);
    if (!srv) return;
    setMao((prev) => [
      ...prev,
      {
        id: `om-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        desc: srv.nome,
        qtd: 1,
        unit: srv.precoSugerido,
      },
    ]);
    if (!descricao.trim()) {
      setDescricao(srv.nome);
    }
  };

  const addManualItem = (section: 'pecas' | 'mao') => {
    const item: OsBudgetItem = {
      id: `${section}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      desc: section === 'pecas' ? 'Peça / Material' : 'Serviço de Mão de Obra',
      qtd: 1,
      unit: 0,
    };
    if (section === 'pecas') setPecas((prev) => [...prev, item]);
    else setMao((prev) => [...prev, item]);
  };

  const updateBudgetItem = (
    section: 'pecas' | 'mao',
    idx: number,
    field: 'desc' | 'qtd' | 'unit',
    val: string
  ) => {
    const updater = (prev: OsBudgetItem[]) =>
      prev.map((item, i) =>
        i === idx
          ? {
              ...item,
              [field]:
                field === 'desc'
                  ? val
                  : field === 'qtd'
                    ? Math.max(1, Number(val) || 1)
                    : Math.max(0, Number(val.replace(',', '.')) || 0),
            }
          : item
      );
    if (section === 'pecas') setPecas(updater);
    else setMao(updater);
  };

  const removeBudgetItem = (section: 'pecas' | 'mao', idx: number) => {
    if (section === 'pecas') setPecas((prev) => prev.filter((_, i) => i !== idx));
    else setMao((prev) => prev.filter((_, i) => i !== idx));
  };

  const modalTotals = useMemo(() => getOsTotals(pecas, mao), [pecas, mao]);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    setPhoneError('');
    setPlateError('');
    setYearError('');

    let hasError = false;
    if (!isValidPhoneBR(whatsapp)) {
      setPhoneError(PHONE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidPlateBR(placa)) {
      setPlateError(PLATE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidVehicleYear(ano)) {
      setYearError(YEAR_ERROR_MESSAGE);
      hasError = true;
    }
    if (hasError) return;

    if (!cliente.trim() || !modelo.trim()) return;

    const resolvedDesc =
      descricao.trim() ||
      mao[0]?.desc ||
      pecas[0]?.desc ||
      'Orçamento de manutenção veicular';

    setSaving(true);
    try {
      const normalizedPlate = normalizePlateForDB(placa);
      const saved = await onUpsertBudget({
        id: editingBudget?.id,
        number: editingBudget?.number,
        cliente: cliente.trim(),
        whatsapp: formatPhoneBR(whatsapp),
        cpfCnpj: cpfCnpj.trim() || undefined,
        pin: pin.replace(/\D/g, '').slice(0, 4) || '1234',
        placa: normalizedPlate,
        modelo: normalizeVehicleModel(modelo),
        ano: ano.trim() || '2022',
        cor: cor.trim() || undefined,
        km: km.trim() || undefined,
        dataCriacao,
        validadeDias,
        dataValidade,
        status: editingBudget ? formStatus : 'Aberto / Enviado',
        descricao: resolvedDesc,
        observacoes: observacoes.trim() || undefined,
        informacoesVeiculo: informacoesVeiculo.trim() || undefined,
        pecas,
        mao,
        osId: editingBudget?.osId,
        osNumero: editingBudget?.osNumero,
      });
      setModalOpen(false);
      setEditingBudget(null);
      setFeedback({
        text: editingBudget
          ? `Orçamento ORC #${saved.number} (${displayPlateBR(saved.placa)}) atualizado com sucesso.`
          : `Orçamento ORC #${saved.number} criado para ${saved.cliente} (${displayPlateBR(saved.placa)}).`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (budget: Orcamento) => {
    const res = await onConvertBudgetToOs(budget.id);
    if (!res.order) return;
    if (res.alreadyConverted) {
      onEditOrder(res.order.id);
      return;
    }
    setFeedback({
      text: `Orçamento ORC #${budget.number} aprovado e convertido na OS #${res.order.number} no Pátio!`,
      osId: res.order.id,
      osNumber: res.order.number,
    });
  };

  const handleMarkRejected = async (budget: Orcamento) => {
    await onUpdateBudgetStatus(budget.id, 'Recusado');
    setFeedback({
      text: `Orçamento ORC #${budget.number} (${budget.placa}) marcado como Recusado.`,
    });
  };

  const buildWhatsappUrl = (budget: Orcamento): string | null => {
    const digits = normalizeDigits(budget.whatsapp);
    if (!digits) return null;
    const waPhone = digits.startsWith('55') ? digits : `55${digits}`;
    const { totalPecas, totalMao, totalGeral } = getOsTotals(budget.pecas, budget.mao);
    const itemsLines = [
      ...budget.pecas.map((p) => `• ${p.qtd}x ${p.desc}: ${formatBRL(p.qtd * p.unit)}`),
      ...budget.mao.map((m) => `• ${m.qtd}x ${m.desc}: ${formatBRL(m.qtd * m.unit)}`),
    ];
    const itemsBlock = itemsLines.length > 0 ? `\n\n*Itens do Orçamento:*\n${itemsLines.join('\n')}` : '';
    const message = `Olá ${budget.cliente}! Segue o *ORÇAMENTO #${budget.number}* da *${settings.nome}* para o veículo *${budget.modelo}* (${budget.placa}):\n\nServiço: ${budget.descricao}${itemsBlock}\n\nPeças: ${formatBRL(totalPecas)}\nMão de Obra: ${formatBRL(totalMao)}\n*Valor Total: ${formatBRL(totalGeral)}*\nVálido até: ${formatDateBR(budget.dataValidade)}${budget.observacoes ? `\nObs.: ${budget.observacoes}` : ''}\n\nResponda por aqui para aprovar e darmos entrada no pátio!`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
  };

  const summaryCards: Array<{
    key: BudgetFilterKey;
    label: string;
    count: number;
    icon: string;
    tone: string;
  }> = [
    {
      key: 'abertos',
      label: 'Abertos / Enviados',
      count: summaryCounts.abertos,
      icon: 'request_quote',
      tone: 'bg-[#0E2B52] text-[#93C5FD] border-[#1A73E8]/35',
    },
    {
      key: 'aprovados_group',
      label: 'Aprovados',
      count: summaryCounts.aprovados,
      icon: 'check_circle',
      tone: 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/35',
    },
    {
      key: 'recusados_group',
      label: 'Recusados / Expirados',
      count: summaryCounts.recusadosExpirados,
      icon: 'cancel',
      tone: 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/35',
    },
  ];

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Cabeçalho */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-[#F4F7F9]">Orçamentos</h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Crie propostas comerciais com validade, envie no WhatsApp, imprima em A4 e converta em OS com 1 clique.
          </p>
        </div>

        {canCreateEdit && (
          <button
            type="button"
            onClick={openNewBudgetModal}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-lg transition-colors shrink-0 self-start sm:self-auto"
          >
            <Icon name="add" className="text-[20px]" />
            <span>+ Novo Orçamento</span>
          </button>
        )}
      </header>

      {/* 3 Cards de Resumo no Topo */}
      <section aria-label="Resumo dos orçamentos" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {summaryCards.map((card) => {
          const isActive = statusFilter === card.key;
          return (
            <article
              key={card.key}
              onClick={() => setStatusFilter((prev) => (prev === card.key ? 'all' : card.key))}
              className={`rounded-lg bg-[#0D1E2D] border p-4 flex flex-col justify-between gap-3 cursor-pointer transition-all ${
                isActive
                  ? 'border-[#0052CC] ring-1 ring-[#0052CC]/60 bg-[#102537]'
                  : 'border-[#1D3549] hover:border-[#1A73E8]/50'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <span className="font-label text-label-md text-[var(--text-secondary)] truncate">
                    {card.label}
                  </span>
                  <span className="font-headline text-2xl font-bold text-[#F4F7F9] tabular-nums">
                    {card.count}
                  </span>
                </div>
                <div
                  className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${card.tone}`}
                >
                  <Icon name={card.icon} className="text-[20px]" />
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setStatusFilter(card.key);
                }}
                className="w-full pt-2.5 border-t border-[#1D3549] flex items-center justify-between font-label text-label-sm text-[#93C5FD] hover:text-[#18B818] transition-colors"
              >
                <span>Ver lista</span>
                <Icon name="arrow_forward" className="text-[15px]" />
              </button>
            </article>
          );
        })}
      </section>

      {/* Filtros */}
      <section
        aria-label="Filtros de orçamentos"
        className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <label className="md:col-span-7 flex flex-col gap-1">
          <span className="font-label text-label-sm text-[var(--text-secondary)]">
            Buscar por nº, cliente, placa ou serviço
          </span>
          <div className="relative flex items-center">
            <Icon
              name="search"
              className="text-[18px] text-[var(--text-secondary)] absolute left-3 pointer-events-none"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ex.: 0001, BRA-2E19, Volvo FH, Revisão..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
            />
          </div>
        </label>

        <label className="md:col-span-3 flex flex-col gap-1">
          <span className="font-label text-label-sm text-[var(--text-secondary)]">Situação</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as BudgetFilterKey)}
            className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
          >
            <option value="all">Todos ({budgets.length})</option>
            <option value="abertos">Abertos / Enviados ({summaryCounts.abertos})</option>
            <option value="aprovados_group">Aprovados / Convertidos ({summaryCounts.aprovados})</option>
            <option value="Aprovado">Somente Aprovados</option>
            <option value="Convertido em OS">Somente Convertidos em OS</option>
            <option value="recusados_group">
              Recusados / Expirados ({summaryCounts.recusadosExpirados})
            </option>
            <option value="Recusado">Somente Recusados</option>
            <option value="Expirado">Somente Expirados</option>
          </select>
        </label>

        <div className="md:col-span-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
          >
            Limpar Filtros
          </button>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-[#0D2E1A] text-[#2CE62C] px-4 py-3 border border-[#18B818]/40 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <Icon name="check_circle" filled className="text-[20px] shrink-0" />
            <p className="font-body text-body-md">{feedback.text}</p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {feedback.osId && canViewPatio && (
              <button
                type="button"
                onClick={() => onEditOrder(feedback.osId!)}
                className="px-3 py-1.5 rounded bg-[#18B818] text-[#041508] font-label text-label-sm hover:bg-[#1FD01F]"
              >
                Abrir OS #{feedback.osNumber} →
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="font-label text-label-md underline"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Listagem */}
      {filteredBudgets.length === 0 ? (
        <section className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] p-10 text-center flex flex-col items-center gap-3">
          <Icon name="request_quote" className="text-[36px] text-[var(--text-secondary)]" />
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Nenhum orçamento encontrado com os filtros atuais.
          </p>
          {canCreateEdit && (
            <button
              type="button"
              onClick={openNewBudgetModal}
              className="min-h-[40px] px-4 py-2 rounded-md bg-[#0052CC] hover:bg-[#1A73E8] text-white font-label text-label-md"
            >
              + Criar Primeiro Orçamento
            </button>
          )}
        </section>
      ) : (
        <section
          aria-label="Lista de orçamentos"
          className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] overflow-hidden"
        >
          {/* Tabela Desktop */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1D3549] text-[var(--text-secondary)] bg-[#0A1926]">
                  <th className="py-3 px-4 font-label text-label-sm">Orçamento</th>
                  <th className="py-3 px-4 font-label text-label-sm">Cliente</th>
                  <th className="py-3 px-4 font-label text-label-sm">Veículo</th>
                  <th className="py-3 px-4 font-label text-label-sm">Placa</th>
                  <th className="py-3 px-4 font-label text-label-sm">Validade</th>
                  <th className="py-3 px-4 font-label text-label-sm">Situação</th>
                  <th className="py-3 px-4 font-label text-label-sm">Valor Total</th>
                  <th className="py-3 px-4 font-label text-label-sm text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D3549]">
                {filteredBudgets.map((b) => {
                  const { totalGeral } = getOsTotals(b.pecas, b.mao);
                  const waHref = buildWhatsappUrl(b);
                  const isConverted = b.resolvedStatus === 'Convertido em OS';
                  const isRejected = b.resolvedStatus === 'Recusado';

                  return (
                    <tr key={b.id} className="hover:bg-[#102537]/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="font-mono text-mono-md font-bold text-[#93C5FD] tabular-nums">
                            ORC #{b.number}
                          </span>
                          <span className="font-body text-label-sm text-[var(--text-secondary)]">
                            {formatDateBR(b.dataCriacao)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col">
                          <span className="font-title text-title-sm text-[#F4F7F9]">
                            {b.cliente}
                          </span>
                          <span className="font-body text-label-sm text-[var(--text-secondary)]">
                            {b.whatsapp || 'Sem WhatsApp'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1">
                          <span className="font-body text-label-md text-[#F4F7F9]">
                            {b.modelo} {b.ano}
                          </span>
                          <span className="font-body text-label-sm text-[var(--text-secondary)] truncate max-w-[260px]">
                            {b.descricao}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-mono uppercase text-slate-200 tracking-wide">
                          {b.placa}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="font-mono text-label-md text-[#F4F7F9]">
                            {formatDateBR(b.dataValidade)}
                          </span>
                          <span className="font-body text-[11px] text-[var(--text-secondary)]">
                            {b.validadeDias} dia(s)
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full border font-label text-label-sm whitespace-nowrap ${BUDGET_STATUS_BADGE[b.resolvedStatus]}`}
                          >
                            {b.resolvedStatus}
                            {isConverted && b.osNumero ? ` · OS #${b.osNumero}` : ''}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-md font-bold text-[#2CE62C] whitespace-nowrap tabular-nums">
                        {formatBRL(totalGeral)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {isConverted && b.osId ? (
                            canViewPatio && (
                              <button
                                type="button"
                                onClick={() => onEditOrder(b.osId!)}
                                className="bg-transparent border-0 px-2 py-1 rounded-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 font-label text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                              >
                                <Icon name="open_in_new" className="text-[14px]" />
                                <span>Abrir OS #{b.osNumero}</span>
                              </button>
                            )
                          ) : (
                            canApprove && (
                              <button
                                type="button"
                                onClick={() => handleConvert(b)}
                                title="Aprovar e Converter em OS (1 clique)"
                                className="h-8 px-3 rounded-lg bg-[#18B818] hover:bg-[#1FD01F] text-[#041508] font-medium font-label text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                              >
                                <Icon name="assignment_turned_in" className="text-[15px]" />
                                <span>Aprovar → OS</span>
                              </button>
                            )
                          )}

                          <button
                            type="button"
                            onClick={() => onPrintBudget(b)}
                            title="Imprimir / Gerar PDF A4"
                            aria-label="Imprimir Orçamento A4"
                            className="bg-transparent border-0 p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center justify-center"
                          >
                            <Icon name="print" className="text-[18px]" />
                          </button>

                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Enviar orçamento no WhatsApp"
                              aria-label="Enviar orçamento no WhatsApp"
                              className="bg-transparent border-0 p-1.5 rounded-md text-[#18B818]/80 hover:text-[#18B818] hover:bg-[#18B818]/10 transition-colors inline-flex items-center justify-center"
                            >
                              <Icon name="chat" className="text-[18px]" />
                            </a>
                          )}

                          {canCreateEdit && !isConverted && !isRejected && (
                            <button
                              type="button"
                              onClick={() => handleMarkRejected(b)}
                              title="Marcar como Recusado"
                              aria-label="Marcar como Recusado"
                              className="bg-transparent border-0 p-1.5 rounded-md text-amber-400/80 hover:text-amber-300 hover:bg-amber-400/10 transition-colors inline-flex items-center justify-center"
                            >
                              <Icon name="block" className="text-[18px]" />
                            </button>
                          )}

                          {canCreateEdit && (
                            <button
                              type="button"
                              onClick={() => openEditBudgetModal(b)}
                              title="Editar Orçamento"
                              aria-label="Editar Orçamento"
                              className="bg-transparent border-0 p-1.5 rounded-md text-blue-400/80 hover:text-blue-300 hover:bg-blue-400/10 transition-colors inline-flex items-center justify-center"
                            >
                              <Icon name="edit" className="text-[18px]" />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setBudgetToDelete(b)}
                              title="Excluir Orçamento"
                              aria-label="Excluir Orçamento"
                              className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-400/10 transition-colors inline-flex items-center justify-center"
                            >
                              <Icon name="delete" className="text-[18px]" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Lista Mobile */}
          <div className="lg:hidden divide-y divide-[#1D3549]">
            {filteredBudgets.map((b) => {
              const { totalGeral } = getOsTotals(b.pecas, b.mao);
              const waHref = buildWhatsappUrl(b);
              const isConverted = b.resolvedStatus === 'Convertido em OS';
              const isRejected = b.resolvedStatus === 'Recusado';

              return (
                <article key={b.id} className="p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-mono-md font-bold text-[#93C5FD]">
                          ORC #{b.number}
                        </span>
                        <span className="font-title text-title-sm text-[#F4F7F9] truncate">
                          {b.cliente}
                        </span>
                      </div>
                      <span className="font-body text-label-sm text-[var(--text-secondary)] flex items-center gap-2 flex-wrap">
                        <span>{b.modelo} {b.ano}</span>
                        <span>·</span>
                        <span className="font-mono uppercase text-slate-200 tracking-wide">{b.placa}</span>
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border font-label text-[11px] shrink-0 ${BUDGET_STATUS_BADGE[b.resolvedStatus]}`}
                    >
                      {b.resolvedStatus}
                      {isConverted && b.osNumero ? ` · OS #${b.osNumero}` : ''}
                    </span>
                  </div>

                  <p className="font-body text-label-md text-[#CBD5E1]">{b.descricao}</p>

                  <div className="flex items-center justify-between gap-2 text-label-sm">
                    <span className="text-[var(--text-secondary)]">
                      Válido até <strong className="text-[#F4F7F9]">{formatDateBR(b.dataValidade)}</strong>
                    </span>
                    <span className="font-mono text-mono-md font-bold text-[#2CE62C] tabular-nums">
                      {formatBRL(totalGeral)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1D3549]">
                    {isConverted && b.osId ? (
                      canViewPatio && (
                        <button
                          type="button"
                          onClick={() => onEditOrder(b.osId!)}
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-md bg-transparent border-0 text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 font-label text-label-sm inline-flex items-center justify-center gap-1 transition-colors"
                        >
                          <Icon name="open_in_new" className="text-[15px]" />
                          <span>Abrir OS #{b.osNumero}</span>
                        </button>
                      )
                    ) : (
                      canApprove && (
                        <button
                          type="button"
                          onClick={() => handleConvert(b)}
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#18B818] hover:bg-[#1FD01F] text-[#041508] font-medium font-label text-label-sm inline-flex items-center justify-center gap-1 transition-colors"
                        >
                          <Icon name="assignment_turned_in" className="text-[16px]" />
                          <span>Aprovar e Converter em OS</span>
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => onPrintBudget(b)}
                      title="Imprimir / Gerar PDF A4"
                      aria-label="Imprimir A4"
                      className="bg-transparent border-0 p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center justify-center"
                    >
                      <Icon name="print" className="text-[18px]" />
                    </button>

                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Enviar orçamento no WhatsApp"
                        aria-label="Enviar no WhatsApp"
                        className="bg-transparent border-0 p-1.5 rounded-md text-[#18B818]/80 hover:text-[#18B818] hover:bg-[#18B818]/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="chat" className="text-[18px]" />
                      </a>
                    )}

                    {canCreateEdit && !isConverted && !isRejected && (
                      <button
                        type="button"
                        onClick={() => handleMarkRejected(b)}
                        title="Marcar como Recusado"
                        aria-label="Marcar como Recusado"
                        className="bg-transparent border-0 p-1.5 rounded-md text-amber-400/80 hover:text-amber-300 hover:bg-amber-400/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="block" className="text-[18px]" />
                      </button>
                    )}

                    {canCreateEdit && (
                      <button
                        type="button"
                        onClick={() => openEditBudgetModal(b)}
                        title="Editar Orçamento"
                        aria-label="Editar Orçamento"
                        className="bg-transparent border-0 p-1.5 rounded-md text-blue-400/80 hover:text-blue-300 hover:bg-blue-400/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="edit" className="text-[18px]" />
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setBudgetToDelete(b)}
                        title="Excluir Orçamento"
                        aria-label="Excluir Orçamento"
                        className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-400/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="delete" className="text-[18px]" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal: Criar / Editar Orçamento */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="orcamento-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto flex items-start justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setQuickCustomerOpen(false);
              setModalOpen(false);
            }
          }}
        >
          <div className="w-full max-w-3xl rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-2xl max-h-[94vh] overflow-y-auto flex flex-col my-auto">
            <header className="bg-[#112639] px-5 py-4 border-b border-[#1D3549] flex items-center justify-between gap-3 sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-[#0052CC] text-white flex items-center justify-center shrink-0">
                  <Icon name="request_quote" className="text-[22px]" />
                </div>
                <div className="flex flex-col">
                  <h2 id="orcamento-modal-title" className="font-headline text-headline-md text-[#F4F7F9]">
                    {editingBudget
                      ? `Editar Orçamento ORC #${editingBudget.number}`
                      : 'Novo Orçamento'}
                  </h2>
                  <span className="font-label text-label-sm text-[#93C5FD]">
                    Proposta separada do Pátio · Aprove e converta em OS com 1 clique
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar janela"
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <form onSubmit={handleSaveBudget} className="p-5 flex flex-col gap-5" noValidate>
              {/* Seletor Inteligente de Cliente com Botão + */}
              <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-4 flex flex-col gap-3">
                <span className="font-label text-label-md text-[#93C5FD]">
                  Cliente &amp; Veículo (busca rápida na base)
                </span>

                {customers.length > 0 && (
                  <div className="relative flex items-center">
                    <Icon
                      name="search"
                      className="text-[18px] text-[var(--text-secondary)] absolute left-3 pointer-events-none"
                    />
                    <input
                      type="search"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Filtrar cliente por nome, WhatsApp ou placa..."
                      className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-md bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex items-stretch gap-2">
                  <select
                    aria-label="Selecionar cliente cadastrado"
                    value={selectedCustomerId}
                    onChange={(e) => handleCustomerSelectChange(e.target.value)}
                    className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-md bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  >
                    <option value="">
                      {customers.length > 0
                        ? `Selecione um cliente (${filteredCustomers.length} encontrado${filteredCustomers.length === 1 ? '' : 's'})...`
                        : 'Nenhum cliente cadastrado ainda'}
                    </option>
                    {filteredCustomers.map((c) => {
                      const platesLabel = c.veiculos.map((v) => v.placa).join(', ');
                      return (
                        <option key={c.id} value={c.id}>
                          {c.nome} — {c.whatsapp}
                          {platesLabel ? ` [${platesLabel}]` : ''}
                        </option>
                      );
                    })}
                    <option value={CUSTOM_CUSTOMER_OPTION}>
                      + Outro cliente (digitar manualmente)
                    </option>
                  </select>

                  {canCreateCustomer && (
                    <button
                      type="button"
                      onClick={() => setQuickCustomerOpen(true)}
                      title="Cadastrar novo cliente"
                      aria-label="Cadastrar novo cliente"
                      className="w-[44px] h-[44px] shrink-0 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white flex items-center justify-center transition-colors"
                    >
                      <Icon name="add" className="text-[22px]" />
                    </button>
                  )}
                </div>

                {selectedCustomer && selectedCustomer.veiculos.length > 0 && (
                  <label className="flex flex-col gap-1 pt-1">
                    <span className="font-label text-label-sm text-[var(--text-secondary)]">
                      Veículo cadastrado de {selectedCustomer.nome}
                    </span>
                    <select
                      value={selectedVehicleId}
                      onChange={(e) => handleVehicleSelectChange(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                    >
                      {selectedCustomer.veiculos.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.placa} — {v.modelo} {v.ano !== '-' ? v.ano : ''}{' '}
                          {v.cor && v.cor !== '-' ? `(${v.cor})` : ''}
                        </option>
                      ))}
                      <option value={CUSTOM_VEHICLE_OPTION}>
                        Outro veículo deste cliente (digitar abaixo)
                      </option>
                    </select>
                  </label>
                )}
              </div>

              {/* Dados do Cliente e Veículo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Nome do Cliente</span>
                  <input
                    type="text"
                    required
                    placeholder="Ex.: Marcos Pereira"
                    value={cliente}
                    onChange={(e) => setCliente(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">WhatsApp</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder={phonePlaceholder}
                    value={whatsapp}
                    onChange={(e) => {
                      setWhatsapp(formatPhoneBR(e.target.value));
                      if (phoneError) setPhoneError('');
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border text-[#F4F7F9] font-body text-body-md focus:outline-none ${
                      phoneError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#18B818]'
                    }`}
                  />
                  {phoneError && (
                    <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                      {phoneError}
                    </span>
                  )}
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Placa (Mercosul / Antiga)</span>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    placeholder={PLATE_PLACEHOLDER}
                    value={placa}
                    onChange={(e) => {
                      setPlaca(formatPlateBR(e.target.value));
                      if (plateError) setPlateError('');
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border text-[#F4F7F9] font-mono text-mono-md uppercase focus:outline-none ${
                      plateError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#18B818]'
                    }`}
                  />
                  {plateError && (
                    <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                      {plateError}
                    </span>
                  )}
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Modelo do Veículo</span>
                  <input
                    type="text"
                    required
                    placeholder="Ex.: Volvo FH 540"
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[var(--text-secondary)]">Ano</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={9}
                    placeholder={YEAR_PLACEHOLDER}
                    value={ano}
                    onChange={(e) => {
                      setAno(formatVehicleYear(e.target.value));
                      if (yearError) setYearError('');
                    }}
                    className={`w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#06111A] border text-[#F4F7F9] font-mono text-mono-md focus:outline-none ${
                      yearError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#18B818]'
                    }`}
                  />
                  {yearError && (
                    <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                      {yearError}
                    </span>
                  )}
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[var(--text-secondary)]">Cor</span>
                  <input
                    type="text"
                    placeholder="Prata"
                    value={cor}
                    onChange={(e) => setCor(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[var(--text-secondary)]">KM</span>
                  <input
                    type="text"
                    placeholder="120.000"
                    value={km}
                    onChange={(e) => setKm(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[var(--text-secondary)]">
                    CPF / CNPJ
                  </span>
                  <input
                    type="text"
                    placeholder="Opcional"
                    value={cpfCnpj}
                    onChange={(e) => setCpfCnpj(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-label-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>
              </div>

              {/* Assunto & Validade */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <label className="sm:col-span-6 flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Descrição / Assunto do Orçamento
                  </span>
                  <input
                    type="text"
                    placeholder="Ex.: Revisão completa de freios e suspensão"
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>

                <label className="sm:col-span-3 flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Validade (dias)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={validadeDias}
                    onChange={(e) => handleValidadeDiasChange(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>

                <label className="sm:col-span-3 flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Válido até</span>
                  <input
                    type="date"
                    value={dataValidade}
                    onChange={(e) => setDataValidade(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-label-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>
              </div>

              {editingBudget && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Situação</span>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as BudgetStatus)}
                    disabled={editingBudget.status === 'Convertido em OS'}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none disabled:opacity-60"
                  >
                    <option value="Aberto / Enviado">Aberto / Enviado</option>
                    <option value="Aprovado">Aprovado</option>
                    <option value="Recusado">Recusado</option>
                    <option value="Expirado">Expirado</option>
                    {editingBudget.status === 'Convertido em OS' && (
                      <option value="Convertido em OS">Convertido em OS</option>
                    )}
                  </select>
                </label>
              )}

              {/* Seção: Mão de Obra / Catálogo de Serviços */}
              <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-title text-title-sm text-[#F4F7F9]">
                    Serviços / Mão de Obra (preço editável neste orçamento)
                  </span>
                  <button
                    type="button"
                    onClick={() => addManualItem('mao')}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm inline-flex items-center gap-1 transition-colors"
                  >
                    <Icon name="add" className="text-[16px] text-blue-400" />
                    <span>Serviço Manual</span>
                  </button>
                </div>

                {services.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Selecionar serviço do catálogo"
                      value={selectedCatalogServiceId}
                      onChange={(e) => setSelectedCatalogServiceId(e.target.value)}
                      className="flex-1 min-w-[200px] min-h-[40px] px-3 py-1.5 rounded bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                    >
                      {services.map((srv) => (
                        <option key={srv.id} value={srv.id}>
                          {srv.nome} — {srv.categoria} ({formatBRL(srv.precoSugerido)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={addCatalogServiceToBudget}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Icon name="playlist_add" className="text-[18px] text-[#18B818]" />
                      <span>Adicionar do Catálogo</span>
                    </button>
                  </div>
                )}

                {mao.length === 0 ? (
                  <p className="font-body text-label-md text-[var(--text-secondary)] py-1">
                    Nenhum serviço adicionado ainda. Escolha do catálogo acima ou adicione manualmente.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {mao.map((item, idx) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-12 gap-2 items-center bg-[#0D1E2D] p-2 rounded border border-[#1D3549]"
                      >
                        <input
                          type="text"
                          value={item.desc}
                          onChange={(e) => updateBudgetItem('mao', idx, 'desc', e.target.value)}
                          placeholder="Descrição do serviço"
                          className="col-span-12 sm:col-span-6 min-h-[38px] px-2.5 py-1 rounded bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-label-md"
                        />
                        <input
                          type="number"
                          min={1}
                          value={item.qtd}
                          onChange={(e) => updateBudgetItem('mao', idx, 'qtd', e.target.value)}
                          aria-label="Quantidade"
                          className="col-span-4 sm:col-span-2 min-h-[38px] px-2.5 py-1 rounded bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-label-md"
                        />
                        <input
                          type="number"
                          min={0}
                          step="10"
                          value={item.unit}
                          onChange={(e) => updateBudgetItem('mao', idx, 'unit', e.target.value)}
                          aria-label="Valor unitário"
                          className="col-span-6 sm:col-span-3 min-h-[38px] px-2.5 py-1 rounded bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-label-md"
                        />
                        <button
                          type="button"
                          onClick={() => removeBudgetItem('mao', idx)}
                          aria-label="Remover serviço"
                          className="col-span-2 sm:col-span-1 bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 flex items-center justify-center transition-colors"
                        >
                          <Icon name="delete" className="text-[18px]" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Seção: Peças / Materiais Avulsos */}
              <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-title text-title-sm text-[#F4F7F9]">
                    Peças / Materiais
                  </span>
                  <button
                    type="button"
                    onClick={() => addManualItem('pecas')}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm inline-flex items-center gap-1 transition-colors"
                  >
                    <Icon name="add" className="text-[16px] text-blue-400" />
                    <span>Adicionar Peça</span>
                  </button>
                </div>

                {pecas.length === 0 ? (
                  <p className="font-body text-label-md text-[var(--text-secondary)] py-1">
                    Nenhuma peça adicionada.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {pecas.map((item, idx) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-12 gap-2 items-center bg-[#0D1E2D] p-2 rounded border border-[#1D3549]"
                      >
                        <input
                          type="text"
                          value={item.desc}
                          onChange={(e) => updateBudgetItem('pecas', idx, 'desc', e.target.value)}
                          placeholder="Descrição da peça"
                          className="col-span-12 sm:col-span-6 min-h-[38px] px-2.5 py-1 rounded bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-label-md"
                        />
                        <input
                          type="number"
                          min={1}
                          value={item.qtd}
                          onChange={(e) => updateBudgetItem('pecas', idx, 'qtd', e.target.value)}
                          aria-label="Quantidade"
                          className="col-span-4 sm:col-span-2 min-h-[38px] px-2.5 py-1 rounded bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-label-md"
                        />
                        <input
                          type="number"
                          min={0}
                          step="10"
                          value={item.unit}
                          onChange={(e) => updateBudgetItem('pecas', idx, 'unit', e.target.value)}
                          aria-label="Valor unitário"
                          className="col-span-6 sm:col-span-3 min-h-[38px] px-2.5 py-1 rounded bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-label-md"
                        />
                        <button
                          type="button"
                          onClick={() => removeBudgetItem('pecas', idx)}
                          aria-label="Remover peça"
                          className="col-span-2 sm:col-span-1 bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 flex items-center justify-center transition-colors"
                        >
                          <Icon name="delete" className="text-[18px]" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Observações & Avarias */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Observações / Condições (opcional)
                  </span>
                  <textarea
                    rows={2}
                    placeholder="Condições de pagamento, prazo de entrega das peças..."
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    className="w-full px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Informações do Veículo / Avarias (opcional)
                  </span>
                  <textarea
                    rows={2}
                    placeholder="Detalhes observados na avaliação inicial..."
                    value={informacoesVeiculo}
                    onChange={(e) => setInformacoesVeiculo(e.target.value)}
                    className="w-full px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>
              </div>

              {/* Resumo de Valores */}
              <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 text-label-md text-[var(--text-secondary)]">
                  <span>
                    Peças: <strong className="text-[#F4F7F9] font-mono">{formatBRL(modalTotals.totalPecas)}</strong>
                  </span>
                  <span>
                    Mão de Obra: <strong className="text-[#F4F7F9] font-mono">{formatBRL(modalTotals.totalMao)}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-label text-label-md text-[#F4F7F9]">Total do Orçamento:</span>
                  <strong className="font-headline text-headline-md text-[#2CE62C] tabular-nums">
                    {formatBRL(modalTotals.totalGeral)}
                  </strong>
                </div>
              </div>

              <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2 rounded-lg bg-[#18B818] hover:bg-[#1FD01F] text-[#041508] font-medium font-label text-label-lg inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
                >
                  <Icon name="save" className="text-[18px]" />
                  <span>{saving ? 'Salvando...' : editingBudget ? 'Salvar Orçamento' : 'Criar Orçamento'}</span>
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Cadastro Rápido de Cliente (+) sobreposto sem fechar o orçamento */}
      {canCreateCustomer && (
        <QuickCustomerModal
          isOpen={quickCustomerOpen}
          settings={settings}
          onClose={() => setQuickCustomerOpen(false)}
          onSaveCustomer={onQuickCreateCustomer}
          onCustomerCreated={(created, submittedPlate) => {
            setCustomerSearch('');
            setSelectedCustomerId(created.id);
            setCliente(created.nome);
            setWhatsapp(created.whatsapp);
            setCpfCnpj(created.cpfCnpj || '');
            setPin(created.pin || '1234');
            const matchedVehicle =
              created.veiculos.find(
                (v) => normalizePlate(v.placa) === normalizePlate(submittedPlate)
              ) || created.veiculos[0];
            if (matchedVehicle) {
              setSelectedVehicleId(matchedVehicle.id);
              applyVehicleFields(matchedVehicle);
            }
          }}
        />
      )}

      {/* Modal de Confirmação de Exclusão */}
      {budgetToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-budget-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBudgetToDelete(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[#0D1E2D] text-[#F4F7F9] border border-[#1D3549] shadow-xl p-5 flex flex-col gap-4 my-auto">
            <header className="flex items-center gap-2.5 pb-3 border-b border-[#1D3549]">
              <Icon name="warning" className="text-[22px] text-[#FCA5A5]" />
              <h2 id="delete-budget-title" className="font-headline text-headline-md text-[#F4F7F9]">
                Excluir Orçamento ORC #{budgetToDelete.number}
              </h2>
            </header>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Tem certeza que deseja excluir o orçamento <strong className="text-[#F4F7F9]">ORC #{budgetToDelete.number}</strong> ({budgetToDelete.cliente} — {budgetToDelete.placa})?
            </p>
            <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setBudgetToDelete(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteBudget(budgetToDelete.id);
                  setBudgetToDelete(null);
                  setFeedback({ text: `Orçamento ORC #${budgetToDelete.number} excluído.` });
                }}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-lg transition-colors"
              >
                Confirmar Exclusão
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
};
