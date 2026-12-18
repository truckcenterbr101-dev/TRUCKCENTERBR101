import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import {
  DEFAULT_PAYMENT_METHODS,
  FULL_ADMIN_PERMISSIONS,
  OS_WORKFLOW_STEPS,
} from '../services/oficinaService';
import {
  CashierSettlementOptions,
  FinancialTransaction,
  OsFilterKey,
  OsStage,
  PaymentMethod,
  ServiceOrder,
  UserPermissions,
} from '../types';
import {
  formatBRL,
  formatDateBR,
  getOffsetDateSP,
  getOsTotals,
  getTodaySP,
  normalizeDigits,
  normalizePlate,
  stageToFilterKey,
} from '../utils/format';
import { CashierSettleModal } from './CashierSettleModal';
import { Icon } from './Icon';
import { PainelPeriod } from './PainelView';

interface PatioViewProps {
  orders: ServiceOrder[];
  transactions: FinancialTransaction[];
  paymentMethods?: PaymentMethod[];
  workshopName?: string;
  initialFilter?: { key: OsFilterKey; period?: PainelPeriod | null; nonce: number } | null;
  saveNotice?: string | null;
  onClearSaveNotice?: () => void;
  onEditOrder: (osId: string) => void;
  onPrintOrder: (order: ServiceOrder) => void;
  onAdvanceOrderStage: (osId: string, nextStatus: OsStage) => Promise<void>;
  onLaunchCashier: (
    order: ServiceOrder,
    formaPagamento: string,
    statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar',
    options?: Omit<CashierSettlementOptions, 'formaPagamento' | 'statusPagamento'>
  ) => Promise<'created' | 'updated'>;
  onDeleteOrder: (osId: string) => Promise<void>;
  onOpenNewOs: () => void;
  onOpenNewBudget?: () => void;
  permissions?: UserPermissions;
}

type PatioViewMode = 'lista' | 'cards';
type PeriodSelectValue = 'all' | PainelPeriod;

const STAGE_BADGE_CLASSES: Record<OsStage, string> = {
  'Aguardando Avaliação': 'bg-[#132A3E] text-[#F4F7F9] border-[#264766]',
  'Orçamento Pendente': 'bg-[#3A280A] text-[#FBBF24] border-[#F59E0B]/40',
  Aprovado: 'bg-[#0E2B52] text-[#93C5FD] border-[#1A73E8]/50',
  'Em Execução': 'bg-[#0052CC] text-white border-[#1A73E8]/60',
  'Aguardando Peça': 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/40',
  Pronto: 'bg-[#18B818] text-[#041508] border-[#18B818]',
  Entregue: 'bg-[#06111A] text-[var(--text-secondary)] border-[#1D3549]',
};

const SUMMARY_CARD_TONES = {
  blue: 'bg-[#0E2B52] text-[#93C5FD] border-[#1A73E8]/35',
  amber: 'bg-[#3A280A] text-[#FBBF24] border-[#F59E0B]/35',
  red: 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/35',
  green: 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/35',
};

export const PatioView: React.FC<PatioViewProps> = ({
  orders,
  transactions,
  paymentMethods = DEFAULT_PAYMENT_METHODS,
  workshopName = 'TRUCK CENTER BR101',
  initialFilter,
  saveNotice,
  onClearSaveNotice,
  onEditOrder,
  onPrintOrder,
  onAdvanceOrderStage,
  onLaunchCashier,
  onDeleteOrder,
  onOpenNewOs,
  onOpenNewBudget,
  permissions = FULL_ADMIN_PERMISSIONS,
}) => {
  const canCreateOs = permissions.patio.abrirOs;
  const canCreateBudget = Boolean(onOpenNewBudget) && permissions.orcamentos.criarEditar;
  const canEditOs = permissions.patio.editarOs;
  const canDeleteOs = permissions.patio.excluirOs;
  const canLaunchCashier = permissions.financeiro.contasReceber;

  const activePaymentMethods = useMemo(() => {
    const active = paymentMethods.filter((pm) => pm.ativo);
    return active.length > 0 ? active : DEFAULT_PAYMENT_METHODS;
  }, [paymentMethods]);

  const [viewMode, setViewMode] = useState<PatioViewMode>('lista');

  // Filtros aplicados + rascunho
  const [stageFilter, setStageFilter] = useState<OsFilterKey>(initialFilter?.key || 'all');
  const [periodFilter, setPeriodFilter] = useState<PeriodSelectValue>(
    initialFilter?.period || 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');

  const [draftQuery, setDraftQuery] = useState('');
  const [draftPeriod, setDraftPeriod] = useState<PeriodSelectValue>(
    initialFilter?.period || 'all'
  );
  const [draftStage, setDraftStage] = useState<OsFilterKey>(initialFilter?.key || 'all');

  const [cashierOsTarget, setCashierOsTarget] = useState<ServiceOrder | null>(null);
  const [launchingCashier, setLaunchingCashier] = useState(false);

  const [orderToDelete, setOrderToDelete] = useState<ServiceOrder | null>(null);
  const [choiceModalOpen, setChoiceModalOpen] = useState(false);
  const [localFeedback, setLocalFeedback] = useState<string | null>(null);
  const [statusDropdown, setStatusDropdown] = useState<{
    osId: string;
    top: number;
    left: number;
  } | null>(null);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialFilter) {
      const nextPeriod: PeriodSelectValue = initialFilter.period || 'all';
      setStageFilter(initialFilter.key);
      setDraftStage(initialFilter.key);
      setPeriodFilter(nextPeriod);
      setDraftPeriod(nextPeriod);
    }
  }, [initialFilter]);

  useEffect(() => {
    if (!statusDropdown) return;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (statusMenuRef.current?.contains(target)) return;
      if (target.closest('[data-status-dropdown-trigger]')) return;
      setStatusDropdown(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStatusDropdown(null);
      }
    };

    const handleScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && statusMenuRef.current?.contains(e.target as Node)) {
        return;
      }
      setStatusDropdown(null);
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [statusDropdown]);

  // Mapa rápido de transações ativas por número da OS
  const activeTxByOsNumber = useMemo(() => {
    const map = new Map<string, FinancialTransaction>();
    transactions.forEach((t) => {
      if (!t.estornado && t.tipo === 'Receita' && t.osNumero) {
        map.set(t.osNumero, t);
      }
    });
    return map;
  }, [transactions]);

  const buildWhatsappUrl = (os: ServiceOrder, totalGeral: number): string | null => {
    const digits = normalizeDigits(os.whatsapp);
    if (!digits) return null;
    const waPhone = digits.startsWith('55') ? digits : `55${digits}`;
    const isDone = os.status === 'Pronto' || os.status === 'Entregue';
    const message = isDone
      ? `Olá ${os.cliente}! Seu veículo *${os.modelo}* (${os.placa}) referente à OS #${os.number} está *${os.status}* na ${workshopName}.\nValor total: *${formatBRL(totalGeral)}*.${os.notaProgresso ? `\nObs.: ${os.notaProgresso}` : ''}`
      : `Olá ${os.cliente}! Acompanhamento da sua *OS #${os.number}* (${os.modelo} - ${os.placa}) na ${workshopName}:\nEtapa atual: *${os.status}*\nPrevisão: ${os.previsaoTexto || formatDateBR(os.previsaoEntrega)}\nValor estimado: *${formatBRL(totalGeral)}*${os.notaProgresso ? `\nObs.: ${os.notaProgresso}` : ''}`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
  };

  const counts = useMemo(() => {
    return {
      all: orders.length,
      abertas: orders.filter(
        (o) => o.status === 'Aguardando Avaliação' || o.status === 'Orçamento Pendente'
      ).length,
      orcamento: orders.filter((o) => o.status === 'Orçamento Pendente').length,
      peca: orders.filter((o) => o.status === 'Aguardando Peça').length,
      execucao: orders.filter((o) => o.status === 'Em Execução').length,
      pronto: orders.filter((o) => o.status === 'Pronto').length,
    };
  }, [orders]);

  const summaryCards: Array<{
    key: OsFilterKey;
    label: string;
    count: number;
    icon: string;
    tone: keyof typeof SUMMARY_CARD_TONES;
  }> = [
    {
      key: 'all',
      label: 'Todas',
      count: counts.all,
      icon: 'format_list_bulleted',
      tone: 'blue',
    },
    {
      key: 'abertas',
      label: 'Abertas / Avaliação',
      count: counts.abertas,
      icon: 'assignment',
      tone: 'blue',
    },
    {
      key: 'orcamento',
      label: 'Aguard. Aprovação',
      count: counts.orcamento,
      icon: 'pending_actions',
      tone: 'amber',
    },
    {
      key: 'peca',
      label: 'Aguard. Peça',
      count: counts.peca,
      icon: 'inventory_2',
      tone: 'red',
    },
    {
      key: 'execucao',
      label: 'Em Execução',
      count: counts.execucao,
      icon: 'build',
      tone: 'blue',
    },
    {
      key: 'pronto',
      label: 'Prontas',
      count: counts.pronto,
      icon: 'check_circle',
      tone: 'green',
    },
  ];

  const todaySP = getTodaySP();
  const start7DaysSP = getOffsetDateSP(-6);
  const start30DaysSP = getOffsetDateSP(-29);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    const qNorm = normalizePlate(q);

    return orders.filter((o) => {
      const matchesStage =
        stageFilter === 'all' ||
        (stageFilter === 'abertas'
          ? o.status === 'Aguardando Avaliação' || o.status === 'Orçamento Pendente'
          : stageToFilterKey(o.status) === stageFilter);
      if (!matchesStage) return false;

      if (periodFilter !== 'all') {
        const refDate =
          o.status === 'Entregue'
            ? o.dataEntrega || o.previsaoEntrega || o.dataEntrada
            : o.dataEntrada;
        if (periodFilter === 'hoje' && refDate !== todaySP) return false;
        if (periodFilter === '7dias' && (refDate < start7DaysSP || refDate > todaySP)) return false;
        if (periodFilter === '30dias' && (refDate < start30DaysSP || refDate > todaySP)) {
          return false;
        }
      }

      if (!q) return true;
      const haystack =
        `${o.placa} ${o.modelo} ${o.cor || ''} ${o.cliente} ${o.number} ${o.descricao}`.toUpperCase();
      return haystack.includes(q) || (qNorm !== '' && normalizePlate(o.placa).includes(qNorm));
    });
  }, [orders, stageFilter, periodFilter, searchQuery, todaySP, start7DaysSP, start30DaysSP]);

  const handleSummaryCardClick = (key: OsFilterKey) => {
    setStageFilter(key);
    setDraftStage(key);
    if (key !== 'entregue' && periodFilter !== 'all') {
      setPeriodFilter('all');
      setDraftPeriod('all');
    }
  };

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(draftQuery);
    setPeriodFilter(draftPeriod);
    setStageFilter(draftStage);
  };

  const handleClearFilters = () => {
    setDraftQuery('');
    setDraftPeriod('all');
    setDraftStage('all');
    setSearchQuery('');
    setPeriodFilter('all');
    setStageFilter('all');
  };

  const openCashierLaunchModal = (os: ServiceOrder) => {
    setCashierOsTarget(os);
  };

  const getCashierStatusBadge = (os: ServiceOrder) => {
    const tx = activeTxByOsNumber.get(os.number);
    if (!tx) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#06111A] border border-[#1D3549] text-[var(--text-secondary)] font-label text-[11px] whitespace-nowrap">
          Não lançado
        </span>
      );
    }
    if (tx.statusPagamento === 'Pago / Efetivado') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0D2E1A] border border-[#18B818]/40 text-[#2CE62C] font-label text-[11px] whitespace-nowrap">
          <Icon name="check_circle" className="text-[12px]" />
          <span>Pago</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#3A280A] border border-[#F59E0B]/40 text-[#FBBF24] font-label text-[11px] whitespace-nowrap">
        <Icon name="schedule" className="text-[12px]" />
        <span>Pendente</span>
      </span>
    );
  };

  const getPrevisaoLabel = (os: ServiceOrder) => {
    if (os.status === 'Entregue' && os.dataEntrega) {
      return `Entregue em ${formatDateBR(os.dataEntrega)}`;
    }
    return os.previsaoTexto?.trim() || formatDateBR(os.previsaoEntrega);
  };

  const openStatusDropdown = (osId: string, anchorEl: HTMLElement) => {
    if (statusDropdown?.osId === osId) {
      setStatusDropdown(null);
      return;
    }
    const rect = anchorEl.getBoundingClientRect();
    const menuWidth = 228;
    const menuHeight = 264;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpwards = spaceBelow < menuHeight && rect.top > menuHeight;
    const top = openUpwards
      ? Math.max(8, rect.top - menuHeight - 6)
      : Math.min(window.innerHeight - menuHeight - 8, rect.bottom + 6);
    const left =
      rect.left + menuWidth > window.innerWidth - 8
        ? Math.max(8, rect.right - menuWidth)
        : Math.max(8, rect.left);

    setStatusDropdown({ osId, top, left });
  };

  const handleSelectStageFromDropdown = async (
    os: ServiceOrder,
    nextStatus: OsStage,
    label: string
  ) => {
    setStatusDropdown(null);
    if (os.status === nextStatus) return;
    await onAdvanceOrderStage(os.id, nextStatus);
    setLocalFeedback(`OS #${os.number} (${os.placa}) atualizada para "${label}".`);
  };

  const renderStatusControl = (os: ServiceOrder, badgeTextSize = 'text-[11px] lg:text-label-sm') => {
    if (!canEditOs) {
      return (
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full border font-label ${badgeTextSize} whitespace-nowrap ${STAGE_BADGE_CLASSES[os.status]}`}
        >
          <span>{os.status}</span>
        </span>
      );
    }

    const isOpen = statusDropdown?.osId === os.id;
    return (
      <div
        data-status-dropdown-trigger
        className="inline-flex items-center gap-1 shrink-0"
      >
        <button
          type="button"
          onClick={(e) =>
            openStatusDropdown(os.id, e.currentTarget.parentElement || e.currentTarget)
          }
          title="Alterar status do serviço"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full border font-label ${badgeTextSize} whitespace-nowrap cursor-pointer hover:brightness-110 transition-all ${STAGE_BADGE_CLASSES[os.status]}`}
        >
          <span>{os.status}</span>
        </button>
        <button
          type="button"
          onClick={(e) =>
            openStatusDropdown(os.id, e.currentTarget.parentElement || e.currentTarget)
          }
          title="Alterar status do serviço"
          aria-label={`Alterar status do serviço da OS #${os.number}`}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          className="bg-transparent border-0 p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center justify-center"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>
    );
  };

  const bannerMessage = localFeedback || saveNotice;

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* 1. Cabeçalho do Pátio (OS) */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-[#F4F7F9]">Pátio (OS)</h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Acompanhe os veículos no pátio, atualize etapas, lance no caixa e emita comprovantes.
          </p>
        </div>

        {(canCreateOs || canCreateBudget) && (
          <button
            type="button"
            onClick={() => {
              if (canCreateOs && canCreateBudget) {
                setChoiceModalOpen(true);
              } else if (canCreateOs) {
                onOpenNewOs();
              } else if (onOpenNewBudget) {
                onOpenNewBudget();
              }
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-lg transition-colors shrink-0 self-start sm:self-auto"
          >
            <Icon name="assignment_add" className="text-[19px]" />
            <span>{canCreateOs ? '+ Nova OS' : '+ Novo Orçamento'}</span>
          </button>
        )}
      </header>

      {/* 2. 6 Cards de Resumo por Status no Topo */}
      <section
        aria-label="Resumo por etapa do pátio"
        className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3"
      >
        {summaryCards.map((card) => {
          const isActive = stageFilter === card.key;
          return (
            <article
              key={card.key}
              onClick={() => handleSummaryCardClick(card.key)}
              className={`rounded-lg bg-[#0D1E2D] border p-3.5 flex flex-col justify-between gap-2.5 cursor-pointer transition-all ${
                isActive
                  ? 'border-[#0052CC] ring-1 ring-[#0052CC]/60 bg-[#102537]'
                  : 'border-[#1D3549] hover:border-[#1A73E8]/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-label text-label-sm text-[var(--text-secondary)] truncate">
                    {card.label}
                  </span>
                  <span className="font-headline text-2xl font-bold text-[#F4F7F9] tabular-nums">
                    {card.count}
                  </span>
                </div>
                <div
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${SUMMARY_CARD_TONES[card.tone]}`}
                >
                  <Icon name={card.icon} className="text-[18px]" />
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSummaryCardClick(card.key);
                }}
                className="w-full pt-2 border-t border-[#1D3549] flex items-center justify-between font-label text-[12px] text-[#93C5FD] hover:text-[#18B818] transition-colors"
              >
                <span>Ver lista</span>
                <Icon name="arrow_forward" className="text-[14px]" />
              </button>
            </article>
          );
        })}
      </section>

      {/* 3. Barra de Navegação e Filtros */}
      <section
        aria-label="Navegação e filtros do pátio"
        className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] p-4 flex flex-col gap-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Alternador Lista | Cards */}
          <div
            role="tablist"
            aria-label="Modo de visualização do pátio"
            className="inline-flex items-center p-1 rounded-md bg-[#06111A] border border-[#1D3549] self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'lista'}
              onClick={() => setViewMode('lista')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded font-label text-label-md transition-colors ${
                viewMode === 'lista'
                  ? 'bg-[#0052CC] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[#F4F7F9]'
              }`}
            >
              <Icon name="format_list_bulleted" className="text-[16px]" />
              <span>Lista</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded font-label text-label-md transition-colors ${
                viewMode === 'cards'
                  ? 'bg-[#0052CC] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[#F4F7F9]'
              }`}
            >
              <Icon name="grid_view" className="text-[16px]" />
              <span>Cards</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {stageFilter === 'entregue' && (
              <span className="inline-flex items-center px-2.5 py-1 rounded bg-[#06111A] border border-[#1D3549] font-label text-label-sm text-[#93C5FD]">
                Exibindo: Entregues
              </span>
            )}
            <span className="font-label text-label-md text-[var(--text-secondary)]">
              Exibindo <strong className="text-[#F4F7F9]">{filteredOrders.length}</strong> de{' '}
              <strong className="text-[#F4F7F9]">{orders.length}</strong> OS
            </span>
          </div>
        </div>

        <form
          onSubmit={handleApplyFilters}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-3 border-t border-[#1D3549]"
        >
          <label className="md:col-span-5 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">
              Cliente, placa ou nº da OS
            </span>
            <div className="relative flex items-center">
              <Icon
                name="search"
                className="text-[18px] text-[var(--text-secondary)] absolute left-3 pointer-events-none"
              />
              <input
                type="search"
                value={draftQuery}
                onChange={(e) => {
                  setDraftQuery(e.target.value);
                  setSearchQuery(e.target.value);
                }}
                placeholder="Buscar por nº OS, cliente, placa, modelo ou serviço..."
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
              />
            </div>
          </label>

          <label className="md:col-span-2 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">
              Período / Data
            </span>
            <select
              value={draftPeriod}
              onChange={(e) => {
                const val = e.target.value as PeriodSelectValue;
                setDraftPeriod(val);
                setPeriodFilter(val);
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
            >
              <option value="all">Todos</option>
              <option value="hoje">Hoje</option>
              <option value="7dias">Últimos 7 dias</option>
              <option value="30dias">Últimos 30 dias</option>
            </select>
          </label>

          <label className="md:col-span-3 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">Situação</span>
            <select
              value={draftStage}
              onChange={(e) => {
                const val = e.target.value as OsFilterKey;
                setDraftStage(val);
                setStageFilter(val);
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
            >
              <option value="all">Todas</option>
              <option value="abertas">Avaliação / Orçamento</option>
              {stageFilter === 'avaliacao' && (
                <option value="avaliacao">Aguardando Avaliação</option>
              )}
              <option value="orcamento">Aguardando Aprovação</option>
              <option value="aprovado">Aprovado</option>
              <option value="peca">Aguardando Peça</option>
              <option value="execucao">Em Execução</option>
              <option value="pronto">Pronto</option>
              <option value="entregue">Entregue</option>
            </select>
          </label>

          <div className="md:col-span-2 flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-md transition-colors"
            >
              Filtrar
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
            >
              Limpar
            </button>
          </div>
        </form>
      </section>

      {bannerMessage && (
        <div
          role="status"
          className="rounded-lg bg-[#0D2E1A] text-[#2CE62C] px-4 py-3 border border-[#18B818]/40 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <Icon name="check_circle" filled className="text-[20px] shrink-0" />
            <p className="font-body text-body-md">{bannerMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLocalFeedback(null);
              if (onClearSaveNotice) onClearSaveNotice();
            }}
            className="font-label text-label-md underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* 4. Listagem / Cards de OS */}
      {filteredOrders.length === 0 ? (
        <section className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] p-10 text-center flex flex-col items-center gap-2">
          <Icon name="garage" className="text-[36px] text-[var(--text-secondary)]" />
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Nenhuma Ordem de Serviço encontrada com os filtros selecionados.
          </p>
        </section>
      ) : viewMode === 'lista' ? (
        <section
          aria-label="Lista de ordens de serviço"
          className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] overflow-hidden"
        >
          {/* Tabela Desktop */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1D3549] text-[var(--text-secondary)] bg-[#0A1926]">
                  <th className="py-3 px-4 font-label text-label-sm">OS</th>
                  <th className="py-3 px-4 font-label text-label-sm">Cliente</th>
                  <th className="py-3 px-4 font-label text-label-sm">Veículo</th>
                  <th className="py-3 px-4 font-label text-label-sm">Placa</th>
                  <th className="py-3 px-4 font-label text-label-sm">Situação</th>
                  <th className="py-3 px-4 font-label text-label-sm">Previsão</th>
                  <th className="py-3 px-4 font-label text-label-sm">Total</th>
                  <th className="py-3 px-4 font-label text-label-sm">Caixa</th>
                  <th className="py-3 px-4 font-label text-label-sm text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D3549]">
                {filteredOrders.map((os) => {
                  const { totalGeral } = getOsTotals(os.pecas, os.mao);
                  const tx = activeTxByOsNumber.get(os.number);
                  const waHref = buildWhatsappUrl(os, totalGeral);
                  const hasAvaria = Boolean(os.informacoesVeiculo && os.informacoesVeiculo.trim());

                  return (
                    <tr key={os.id} className="hover:bg-[#102537]/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-mono-md font-bold text-[#93C5FD] whitespace-nowrap tabular-nums">
                        #{os.number}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col">
                          <span className="font-title text-title-sm text-[#F4F7F9]">
                            {os.cliente}
                          </span>
                          <span className="font-body text-label-sm text-[var(--text-secondary)]">
                            {os.whatsapp || 'Sem WhatsApp'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-body text-label-md text-[#F4F7F9]">
                              {os.modelo} {os.ano}
                              {os.cor ? ` · ${os.cor}` : ''}
                            </span>
                            {hasAvaria && (
                              <span
                                title={`Avaria / Observação: ${os.informacoesVeiculo?.trim()}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#3A280A] text-[#FBBF24] border border-[#F59E0B]/40 font-label text-[11px]"
                              >
                                <Icon name="warning" className="text-[12px]" />
                                <span>Avaria</span>
                              </span>
                            )}
                          </div>
                          <span className="font-body text-label-sm text-[var(--text-secondary)] truncate max-w-[280px]">
                            {os.descricao}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-mono uppercase text-slate-200 tracking-wide">
                          {os.placa}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">{renderStatusControl(os, 'text-label-sm')}</td>
                      <td className="py-3.5 px-4 font-body text-label-md text-[#CBD5E1] whitespace-nowrap">
                        {getPrevisaoLabel(os)}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-md font-bold text-[#2CE62C] whitespace-nowrap tabular-nums">
                        {formatBRL(totalGeral)}
                      </td>
                      <td className="py-3.5 px-4">{getCashierStatusBadge(os)}</td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditOrder(os.id)}
                            title={canEditOs ? 'Editar / Abrir OS' : 'Visualizar OS'}
                            aria-label={canEditOs ? 'Editar / Abrir OS' : 'Visualizar OS'}
                            className="bg-transparent border-0 p-1.5 rounded-md text-blue-400/80 hover:text-blue-300 hover:bg-blue-400/10 transition-colors inline-flex items-center justify-center"
                          >
                            <Icon name={canEditOs ? 'edit' : 'visibility'} className="text-[18px]" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onPrintOrder(os)}
                            title="Imprimir Comprovante A4"
                            aria-label="Imprimir Comprovante A4"
                            className="bg-transparent border-0 p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center justify-center"
                          >
                            <Icon name="print" className="text-[18px]" />
                          </button>

                          {!tx && canLaunchCashier && (
                            <button
                              type="button"
                              onClick={() => openCashierLaunchModal(os)}
                              title="Lançar no Caixa"
                              aria-label="Lançar no Caixa"
                              className="bg-transparent border-0 p-1.5 rounded-md text-[#18B818]/80 hover:text-[#18B818] hover:bg-[#18B818]/10 transition-colors inline-flex items-center justify-center"
                            >
                              <Icon name="payments" className="text-[18px]" />
                            </button>
                          )}

                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Avisar no WhatsApp"
                              aria-label="Avisar no WhatsApp"
                              className="bg-transparent border-0 p-1.5 rounded-md text-[#18B818]/80 hover:text-[#18B818] hover:bg-[#18B818]/10 transition-colors inline-flex items-center justify-center"
                            >
                              <Icon name="chat" className="text-[18px]" />
                            </a>
                          )}

                          {canDeleteOs && (
                            <button
                              type="button"
                              onClick={() => setOrderToDelete(os)}
                              title="Excluir OS"
                              aria-label="Excluir OS"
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

          {/* Mobile Stack (Lista responsiva sem quebra horizontal) */}
          <div className="lg:hidden divide-y divide-[#1D3549]">
            {filteredOrders.map((os) => {
              const { totalGeral } = getOsTotals(os.pecas, os.mao);
              const tx = activeTxByOsNumber.get(os.number);
              const waHref = buildWhatsappUrl(os, totalGeral);
              const hasAvaria = Boolean(os.informacoesVeiculo && os.informacoesVeiculo.trim());

              return (
                <article key={os.id} className="p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-mono-md font-bold text-[#93C5FD]">
                          #{os.number}
                        </span>
                        <span className="font-title text-title-sm text-[#F4F7F9] truncate">
                          {os.cliente}
                        </span>
                      </div>
                      <span className="font-body text-label-sm text-[var(--text-secondary)]">
                        {os.modelo} {os.ano}
                        {os.cor ? ` · ${os.cor}` : ''}
                      </span>
                    </div>

                    {renderStatusControl(os, 'text-[11px]')}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono uppercase text-slate-200 tracking-wide">
                      {os.placa}
                    </span>
                    {hasAvaria && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3A280A] text-[#FBBF24] border border-[#F59E0B]/40 font-label text-[11px]">
                        <Icon name="warning" className="text-[12px]" />
                        <span>Avaria</span>
                      </span>
                    )}
                    {getCashierStatusBadge(os)}
                  </div>

                  <p className="font-body text-label-md text-[#CBD5E1]">{os.descricao}</p>

                  <div className="flex items-center justify-between gap-2 text-label-sm pt-1">
                    <span className="text-[var(--text-secondary)]">
                      Prev.: <strong className="text-[#F4F7F9]">{getPrevisaoLabel(os)}</strong>
                    </span>
                    <span className="font-mono text-mono-md font-bold text-[#2CE62C] tabular-nums">
                      {formatBRL(totalGeral)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#1D3549]">
                    <button
                      type="button"
                      onClick={() => onEditOrder(os.id)}
                      className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-sm inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Icon name="edit" className="text-[15px]" />
                      <span>Abrir OS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrintOrder(os)}
                      title="Imprimir Comprovante A4"
                      aria-label="Imprimir Comprovante A4"
                      className="bg-transparent border-0 p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center justify-center"
                    >
                      <Icon name="print" className="text-[18px]" />
                    </button>
                    {!tx && canLaunchCashier && (
                      <button
                        type="button"
                        onClick={() => openCashierLaunchModal(os)}
                        title="Lançar no Caixa"
                        aria-label="Lançar no Caixa"
                        className="bg-transparent border-0 p-1.5 rounded-md text-[#18B818]/80 hover:text-[#18B818] hover:bg-[#18B818]/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="payments" className="text-[18px]" />
                      </button>
                    )}
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Avisar no WhatsApp"
                        aria-label="Avisar no WhatsApp"
                        className="bg-transparent border-0 p-1.5 rounded-md text-[#18B818]/80 hover:text-[#18B818] hover:bg-[#18B818]/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="chat" className="text-[18px]" />
                      </a>
                    )}
                    {canDeleteOs && (
                      <button
                        type="button"
                        onClick={() => setOrderToDelete(os)}
                        title="Excluir OS"
                        aria-label="Excluir OS"
                        className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 transition-colors inline-flex items-center justify-center"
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
      ) : (
        /* Modo Cards */
        <section
          aria-label="Quadro de ordens de serviço em cards"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
        >
          {filteredOrders.map((os) => {
            const { totalGeral } = getOsTotals(os.pecas, os.mao);
            const tx = activeTxByOsNumber.get(os.number);
            const waHref = buildWhatsappUrl(os, totalGeral);
            const hasAvaria = Boolean(os.informacoesVeiculo && os.informacoesVeiculo.trim());

            return (
              <article
                key={os.id}
                className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] hover:border-[#0052CC]/70 p-4 flex flex-col justify-between gap-3.5 transition-colors"
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-mono-md font-bold text-[#93C5FD]">
                        #{os.number}
                      </span>
                      <span className="font-mono uppercase text-slate-200 tracking-wide">
                        {os.placa}
                      </span>
                    </div>
                    {renderStatusControl(os, 'text-[11px]')}
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <h2 className="font-title text-title-md text-[#F4F7F9] truncate">
                      {os.cliente}
                    </h2>
                    <span className="font-body text-label-md text-[var(--text-secondary)]">
                      {os.modelo} {os.ano}
                      {os.cor ? ` · ${os.cor}` : ''}
                    </span>
                  </div>

                  <p className="font-body text-label-md text-[#CBD5E1] line-clamp-2">
                    {os.descricao}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    {getCashierStatusBadge(os)}
                    {hasAvaria && (
                      <span
                        title={`Avaria / Observação: ${os.informacoesVeiculo?.trim()}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#3A280A] text-[#FBBF24] border border-[#F59E0B]/40 font-label text-[11px]"
                      >
                        <Icon name="warning" className="text-[12px]" />
                        <span>Avaria registrada</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-3 pt-3 border-t border-[#1D3549]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <span className="font-label text-[11px] text-[var(--text-secondary)]">
                        Previsão / Entrega
                      </span>
                      <span className="font-body text-label-md text-[#F4F7F9]">
                        {getPrevisaoLabel(os)}
                      </span>
                    </div>
                    <div className="flex flex-col items-end">
                      <span className="font-label text-[11px] text-[var(--text-secondary)]">
                        Valor Total
                      </span>
                      <span className="font-mono text-mono-md font-bold text-[#2CE62C] tabular-nums">
                        {formatBRL(totalGeral)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEditOrder(os.id)}
                      className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-sm inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Icon name="edit" className="text-[15px]" />
                      <span>Abrir OS</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onPrintOrder(os)}
                      title="Imprimir Comprovante A4"
                      aria-label="Imprimir Comprovante A4"
                      className="bg-transparent border-0 p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center justify-center"
                    >
                      <Icon name="print" className="text-[18px]" />
                    </button>

                    {!tx && canLaunchCashier && (
                      <button
                        type="button"
                        onClick={() => openCashierLaunchModal(os)}
                        title="Lançar no Caixa"
                        aria-label="Lançar no Caixa"
                        className="bg-transparent border-0 p-1.5 rounded-md text-[#18B818]/80 hover:text-[#18B818] hover:bg-[#18B818]/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="payments" className="text-[18px]" />
                      </button>
                    )}

                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Avisar no WhatsApp"
                        aria-label="Avisar no WhatsApp"
                        className="bg-transparent border-0 p-1.5 rounded-md text-[#18B818]/80 hover:text-[#18B818] hover:bg-[#18B818]/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="chat" className="text-[18px]" />
                      </a>
                    )}

                    {canDeleteOs && (
                      <button
                        type="button"
                        onClick={() => setOrderToDelete(os)}
                        title="Excluir OS"
                        aria-label="Excluir OS"
                        className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-400/10 transition-colors inline-flex items-center justify-center"
                      >
                        <Icon name="delete" className="text-[18px]" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Modal: Lançar OS no Caixa */}
      {cashierOsTarget && (
        <CashierSettleModal
          isOpen={Boolean(cashierOsTarget)}
          mode="launch"
          transactionType="Receita"
          title="Lançar OS no Caixa"
          contextPrimary={`OS #${cashierOsTarget.number} · ${cashierOsTarget.placa}`}
          contextSecondary={cashierOsTarget.cliente}
          valorOriginal={getOsTotals(cashierOsTarget.pecas, cashierOsTarget.mao).totalGeral}
          paymentMethods={paymentMethods}
          initialFormaPagamento={activePaymentMethods[0]?.nome || 'Pix'}
          initialStatusPagamento="Pago / Efetivado"
          allowStatusChoice
          submitting={launchingCashier}
          confirmLabel="Confirmar Lançamento"
          onClose={() => setCashierOsTarget(null)}
          onConfirm={async ({
            formaPagamento,
            statusPagamento,
            descontoTipo,
            descontoValor,
            taxaPercentual,
            calc,
          }) => {
            if (!cashierOsTarget || launchingCashier) return;
            setLaunchingCashier(true);
            try {
              const action = await onLaunchCashier(
                cashierOsTarget,
                formaPagamento,
                statusPagamento,
                {
                  descontoTipo,
                  descontoValor,
                  taxaPercentual,
                }
              );
              const details: string[] = [];
              if (calc.valorDesconto > 0) details.push(`Desc.: -${formatBRL(calc.valorDesconto)}`);
              if (calc.valorTaxa > 0) details.push(`Taxa: -${formatBRL(calc.valorTaxa)}`);
              const suffix = details.length > 0 ? ` (${details.join(' · ')})` : '';
              setLocalFeedback(
                action === 'updated'
                  ? `Lançamento da OS #${cashierOsTarget.number} atualizado no Caixa: líquido ${formatBRL(calc.valorLiquido)}${suffix}.`
                  : `OS #${cashierOsTarget.number} lançada no Caixa: líquido ${formatBRL(calc.valorLiquido)} · ${formaPagamento}${suffix}.`
              );
              setCashierOsTarget(null);
            } finally {
              setLaunchingCashier(false);
            }
          }}
        />
      )}

      {/* Modal: Confirmação de Exclusão */}
      {orderToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="patio-delete-os-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOrderToDelete(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[#0D1E2D] text-[#F4F7F9] border border-[#1D3549] shadow-xl p-5 flex flex-col gap-4 my-auto">
            <header className="flex items-center gap-2.5 pb-3 border-b border-[#1D3549]">
              <Icon name="warning" className="text-[22px] text-[#FCA5A5]" />
              <h2 id="patio-delete-os-title" className="font-headline text-headline-md text-[#F4F7F9]">
                Excluir OS #{orderToDelete.number}
              </h2>
            </header>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Tem certeza que deseja excluir a Ordem de Serviço{' '}
              <strong className="text-[#F4F7F9]">#{orderToDelete.number}</strong> (
              {orderToDelete.cliente} — {orderToDelete.placa})? Essa ação não pode ser desfeita.
            </p>
            <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setOrderToDelete(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteOrder(orderToDelete.id);
                  setOrderToDelete(null);
                }}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-lg transition-colors"
              >
                Confirmar Exclusão
              </button>
            </footer>
          </div>
        </div>
      )}
      {/* Modal: Escolha rápida (+ Nova OS) */}
      {choiceModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="patio-choice-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setChoiceModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[#0D1E2D] text-[#F4F7F9] border border-[#1D3549] shadow-2xl p-5 flex flex-col gap-4 my-auto">
            <header className="flex items-center justify-between gap-3 pb-3 border-b border-[#1D3549]">
              <div className="flex flex-col">
                <h2 id="patio-choice-modal-title" className="font-headline text-headline-md text-[#F4F7F9]">
                  Como deseja iniciar?
                </h2>
                <span className="font-body text-label-sm text-[var(--text-secondary)]">
                  Escolha entre enviar uma proposta ou dar entrada direta no pátio
                </span>
              </div>
              <button
                type="button"
                aria-label="Fechar janela"
                onClick={() => setChoiceModalOpen(false)}
                className="w-9 h-9 rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </header>

            <div className="flex flex-col gap-3">
              {canCreateBudget && (
                <button
                  type="button"
                  onClick={() => {
                    setChoiceModalOpen(false);
                    if (onOpenNewBudget) onOpenNewBudget();
                  }}
                  className="w-full text-left rounded-lg bg-[#06111A] border border-white/10 hover:border-[#0052CC] hover:bg-white/5 p-4 flex items-start gap-3.5 transition-all group"
                >
                  <div className="w-11 h-11 rounded-lg bg-[#0052CC]/15 text-[#93C5FD] group-hover:bg-[#0052CC] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                    <Icon name="request_quote" className="text-[22px]" />
                  </div>
                  <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                    <span className="font-title text-title-md text-[#F4F7F9]">Fazer Orçamento</span>
                    <span className="font-body text-label-md text-[var(--text-secondary)]">
                      Enviar proposta ao cliente antes de abrir a OS.
                    </span>
                  </div>
                  <Icon name="chevron_right" className="text-[20px] text-[var(--text-secondary)] group-hover:text-[#F4F7F9] self-center" />
                </button>
              )}

              {canCreateOs && (
                <button
                  type="button"
                  onClick={() => {
                    setChoiceModalOpen(false);
                    onOpenNewOs();
                  }}
                  className="w-full text-left rounded-lg bg-[#06111A] border border-white/10 hover:border-[#18B818] hover:bg-white/5 p-4 flex items-start gap-3.5 transition-all group"
                >
                  <div className="w-11 h-11 rounded-lg bg-[#18B818]/15 text-[#18B818] group-hover:bg-[#18B818] group-hover:text-[#041508] flex items-center justify-center shrink-0 transition-colors">
                    <Icon name="assignment_add" className="text-[22px]" />
                  </div>
                  <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                    <span className="font-title text-title-md text-[#F4F7F9]">Abrir OS Direto</span>
                    <span className="font-body text-label-md text-[var(--text-secondary)]">
                      Veículo já aprovado para entrar no pátio.
                    </span>
                  </div>
                  <Icon name="chevron_right" className="text-[20px] text-[var(--text-secondary)] group-hover:text-[#F4F7F9] self-center" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Portal Dropdown: Alteração rápida de status sem corte por overflow */}
      {statusDropdown &&
        (() => {
          const targetOs = orders.find((o) => o.id === statusDropdown.osId);
          if (!targetOs || typeof document === 'undefined') return null;

          return createPortal(
            <div
              ref={statusMenuRef}
              role="menu"
              aria-label={`Alterar status da OS #${targetOs.number}`}
              style={{
                position: 'fixed',
                top: `${statusDropdown.top}px`,
                left: `${statusDropdown.left}px`,
              }}
              className="z-[70] w-[228px] rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-2xl p-1.5 flex flex-col gap-0.5"
            >
              <div className="px-2.5 py-1 border-b border-[#1D3549] mb-0.5 flex items-center justify-between">
                <span className="font-label text-[11px] text-[var(--text-secondary)]">
                  Etapa da OS #{targetOs.number}
                </span>
              </div>
              {OS_WORKFLOW_STEPS.map((step) => {
                const isCurrent = targetOs.status === step.key;
                return (
                  <button
                    key={step.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isCurrent}
                    onClick={() => handleSelectStageFromDropdown(targetOs, step.key, step.label)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-md font-label text-label-sm flex items-center justify-between gap-2 transition-colors ${
                      isCurrent
                        ? 'bg-[#0052CC]/25 text-[#F4F7F9] font-semibold'
                        : 'text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{step.label}</span>
                    {isCurrent && <Check className="w-3.5 h-3.5 text-[#18B818] shrink-0" />}
                  </button>
                );
              })}
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
