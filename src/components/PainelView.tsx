import React, { useMemo, useState } from 'react';
import {
  computePeriodCashTotals,
  FULL_ADMIN_PERMISSIONS,
  getAllowedFinanceSubTabs,
} from '../services/oficinaService';
import {
  AdminSection,
  AgendaSlot,
  Customer,
  FinanceSubTab,
  FinancialTransaction,
  OsFilterKey,
  ServiceOrder,
  UserPermissions,
} from '../types';
import { formatBRL, getOffsetDateSP, getTodaySP } from '../utils/format';
import { Icon } from './Icon';

export type PainelPeriod = 'hoje' | '7dias' | '30dias';

interface PainelViewProps {
  workshopName?: string;
  orders: ServiceOrder[];
  slots: AgendaSlot[];
  customers: Customer[];
  transactions: FinancialTransaction[];
  permissions?: UserPermissions;
  onNavigatePatio: (filter: OsFilterKey, period?: PainelPeriod) => void;
  onNavigateSection: (section: Exclude<AdminSection, 'editar-os'>) => void;
  onNavigateFinanceiro: (
    period: PainelPeriod,
    statusFilter: 'all' | 'pendencias',
    subTab?: FinanceSubTab
  ) => void;
}

interface KpiCardConfig {
  id: string;
  title: string;
  value: string | number;
  description: string;
  badgeText: string;
  icon: string;
  iconTone: 'blue' | 'green' | 'amber' | 'red';
  valueTone?: 'default' | 'green' | 'red' | 'amber' | 'blue';
  onOpen: () => void;
}

const ICON_TONE_CLASSES: Record<KpiCardConfig['iconTone'], string> = {
  blue: 'bg-[#0E2B52] text-[#93C5FD] border-[#1A73E8]/35',
  green: 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/35',
  amber: 'bg-[#3A280A] text-[#FBBF24] border-[#F59E0B]/35',
  red: 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/35',
};

const VALUE_TONE_CLASSES: Record<NonNullable<KpiCardConfig['valueTone']>, string> = {
  default: 'text-[#F4F7F9]',
  green: 'text-[#2CE62C]',
  red: 'text-[#FCA5A5]',
  amber: 'text-[#FBBF24]',
  blue: 'text-[#93C5FD]',
};

export const PainelView: React.FC<PainelViewProps> = ({
  workshopName = 'TRUCK CENTER BR101',
  orders,
  slots,
  customers,
  transactions,
  permissions = FULL_ADMIN_PERMISSIONS,
  onNavigatePatio,
  onNavigateSection,
  onNavigateFinanceiro,
}) => {
  const [period, setPeriod] = useState<PainelPeriod>('hoje');
  const todaySP = getTodaySP();
  const start7Days = getOffsetDateSP(-6);
  const start30Days = getOffsetDateSP(-29);

  const periodLabel =
    period === 'hoje' ? 'Hoje' : period === '7dias' ? 'Últimos 7 dias' : 'Últimos 30 dias';

  const mappedFinancePeriod: PainelPeriod = period;

  const isDateInPeriod = (isoDate: string) => {
    if (!isoDate) return false;
    if (period === 'hoje') return isoDate === todaySP;
    if (period === '7dias') return isoDate >= start7Days && isoDate <= todaySP;
    return isoDate >= start30Days && isoDate <= todaySP;
  };

  const metrics = useMemo(() => {
    const osAbertas = orders.filter(
      (o) => o.status === 'Aguardando Avaliação' || o.status === 'Orçamento Pendente'
    ).length;
    const osEmAndamento = orders.filter((o) => o.status === 'Em Execução').length;
    const osAguardandoAprovacao = orders.filter((o) => o.status === 'Orçamento Pendente').length;
    const osAguardandoPeca = orders.filter((o) => o.status === 'Aguardando Peça').length;

    const osProntas = orders.filter((o) => o.status === 'Pronto').length;
    const osConcluidasPeriodo = orders.filter(
      (o) =>
        o.status === 'Entregue' &&
        isDateInPeriod(o.dataEntrega || o.previsaoEntrega || o.dataEntrada)
    ).length;
    const agendamentosHoje = slots.filter(
      (s) =>
        s.dateISO === todaySP &&
        s.status === 'ocupado' &&
        s.agendaStatus !== 'Falta' &&
        s.agendaStatus !== 'Cancelado'
    ).length;
    const totalClientes = customers.length;

    const cashTotals = computePeriodCashTotals(transactions, isDateInPeriod);
    const entradasPeriodo = cashTotals.entradas;
    const saidasPeriodo = cashTotals.saidas;
    const saldoLiquido = cashTotals.saldo;
    const pendenciasPeriodo = cashTotals.pendencias;

    return {
      osAbertas,
      osEmAndamento,
      osAguardandoAprovacao,
      osAguardandoPeca,
      osProntas,
      osConcluidasPeriodo,
      agendamentosHoje,
      totalClientes,
      entradasPeriodo,
      saidasPeriodo,
      saldoLiquido,
      pendenciasPeriodo,
    };
  }, [orders, slots, customers, transactions, period, todaySP, start7Days, start30Days]);

  const allowedFinanceTabs = getAllowedFinanceSubTabs(permissions);
  const canPatio = permissions.patio.visualizar;
  const canAgenda = permissions.agenda.visualizar;
  const canClientes = permissions.clientes.visualizar;
  const canFinance = allowedFinanceTabs.length > 0;
  const defaultReceivableTab: FinanceSubTab = allowedFinanceTabs.includes('visao-geral')
    ? 'visao-geral'
    : allowedFinanceTabs[0] || 'visao-geral';
  const defaultPayableTab: FinanceSubTab = allowedFinanceTabs.includes('contas-pagar')
    ? 'contas-pagar'
    : allowedFinanceTabs[0] || 'contas-pagar';

  const cards: KpiCardConfig[] = [
    ...(canPatio
      ? [
          {
            id: 'os-abertas',
            title: 'OS Abertas',
            value: metrics.osAbertas,
            description: 'Ordens abertas, ainda não iniciadas.',
            badgeText: 'Situação atual',
            icon: 'assignment',
            iconTone: 'blue' as const,
            valueTone: 'default' as const,
            onOpen: () => onNavigatePatio('abertas'),
          },
          {
            id: 'os-andamento',
            title: 'OS em Andamento',
            value: metrics.osEmAndamento,
            description: 'Veículos em serviço no pátio.',
            badgeText: 'Situação atual',
            icon: 'build',
            iconTone: 'blue' as const,
            valueTone: 'blue' as const,
            onOpen: () => onNavigatePatio('execucao'),
          },
          {
            id: 'os-aprovacao',
            title: 'Aguardando Aprovação',
            value: metrics.osAguardandoAprovacao,
            description: 'Pendentes de aprovação do cliente.',
            badgeText: 'Situação atual',
            icon: 'pending_actions',
            iconTone: 'amber' as const,
            valueTone: 'amber' as const,
            onOpen: () => onNavigatePatio('orcamento'),
          },
          {
            id: 'os-peca',
            title: 'Aguardando Peça',
            value: metrics.osAguardandoPeca,
            description: 'Paradas aguardando peça/material.',
            badgeText: 'Situação atual',
            icon: 'inventory_2',
            iconTone: 'red' as const,
            valueTone: 'red' as const,
            onOpen: () => onNavigatePatio('peca'),
          },
          {
            id: 'os-prontas',
            title: 'OS Prontas para Retirada',
            value: metrics.osProntas,
            description: 'Veículos finalizados aguardando cliente.',
            badgeText: 'Situação atual',
            icon: 'check_circle',
            iconTone: 'green' as const,
            valueTone: 'green' as const,
            onOpen: () => onNavigatePatio('pronto'),
          },
          {
            id: 'os-concluidas',
            title: 'OS Concluídas no Período',
            value: metrics.osConcluidasPeriodo,
            description: 'Serviços entregues no período.',
            badgeText: periodLabel,
            icon: 'task_alt',
            iconTone: 'green' as const,
            valueTone: 'default' as const,
            onOpen: () => onNavigatePatio('entregue', period),
          },
        ]
      : []),
    ...(canAgenda
      ? [
          {
            id: 'agendamentos-hoje',
            title: 'Agendamentos de Hoje',
            value: metrics.agendamentosHoje,
            description: 'Agendados online ou encaixes de hoje.',
            badgeText: 'Hoje',
            icon: 'calendar_today',
            iconTone: 'blue' as const,
            valueTone: 'default' as const,
            onOpen: () => onNavigateSection('agenda'),
          },
        ]
      : []),
    ...(canClientes
      ? [
          {
            id: 'clientes-cadastrados',
            title: 'Clientes Cadastrados',
            value: metrics.totalClientes,
            description: 'Base com histórico por placa.',
            badgeText: 'Situação atual',
            icon: 'group',
            iconTone: 'blue' as const,
            valueTone: 'default' as const,
            onOpen: () => onNavigateSection('clientes'),
          },
        ]
      : []),
    ...(canFinance
      ? [
          {
            id: 'fin-entradas',
            title: 'Entradas no Período',
            value: formatBRL(metrics.entradasPeriodo),
            description: 'Recebimentos efetivados no período.',
            badgeText: periodLabel,
            icon: 'trending_up',
            iconTone: 'green' as const,
            valueTone: 'green' as const,
            onOpen: () => onNavigateFinanceiro(mappedFinancePeriod, 'all', defaultReceivableTab),
          },
          {
            id: 'fin-saidas',
            title: 'Saídas / Gastos no Período',
            value: formatBRL(metrics.saidasPeriodo),
            description: 'Despesas lançadas no período.',
            badgeText: periodLabel,
            icon: 'trending_down',
            iconTone: 'red' as const,
            valueTone: 'red' as const,
            onOpen: () => onNavigateFinanceiro(mappedFinancePeriod, 'all', defaultPayableTab),
          },
          {
            id: 'fin-saldo',
            title: 'Saldo Líquido',
            value: formatBRL(metrics.saldoLiquido),
            description: 'Resultado líquido do caixa no período.',
            badgeText: periodLabel,
            icon: 'account_balance_wallet',
            iconTone: (metrics.saldoLiquido >= 0 ? 'blue' : 'red') as KpiCardConfig['iconTone'],
            valueTone: (metrics.saldoLiquido >= 0 ? 'blue' : 'red') as NonNullable<
              KpiCardConfig['valueTone']
            >,
            onOpen: () => onNavigateFinanceiro(mappedFinancePeriod, 'all', defaultReceivableTab),
          },
          {
            id: 'fin-pendencias',
            title: 'Contas a Receber / Pendências',
            value: formatBRL(metrics.pendenciasPeriodo),
            description: 'Valores pendentes em aberto.',
            badgeText: periodLabel,
            icon: 'schedule',
            iconTone: 'amber' as const,
            valueTone: 'amber' as const,
            onOpen: () =>
              onNavigateFinanceiro(mappedFinancePeriod, 'pendencias', defaultReceivableTab),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Cabeçalho da Tela */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-headline text-headline-lg text-[#F4F7F9]">Painel</h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Visão geral da operação da {workshopName}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1 font-label text-label-md text-[var(--text-secondary)]">
            <span className="text-[var(--color-green-bright)]">Situação atual</span>
            {canPatio && (
              <>
                <span aria-hidden="true">·</span>
                <span>Pátio (OS)</span>
              </>
            )}
            {canAgenda && (
              <>
                <span aria-hidden="true">·</span>
                <span>Agenda</span>
              </>
            )}
            {canClientes && (
              <>
                <span aria-hidden="true">·</span>
                <span>Clientes</span>
              </>
            )}
            {canFinance && (
              <>
                <span aria-hidden="true">·</span>
                <span>Financeiro ({periodLabel})</span>
              </>
            )}
          </div>
        </div>

        {/* Seletor de Período */}
        <div
          role="group"
          aria-label="Selecionar período do painel"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0D1E2D] border border-[#1D3549] w-full lg:w-auto shrink-0"
        >
          {(
            [
              { key: 'hoje', label: 'Hoje' },
              { key: '7dias', label: 'Últimos 7 dias' },
              { key: '30dias', label: 'Últimos 30 dias' },
            ] as { key: PainelPeriod; label: string }[]
          ).map((item) => {
            const active = period === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(item.key)}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg font-medium text-label-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0052CC] text-white'
                    : 'bg-transparent text-[var(--text-secondary)] hover:text-[#F4F7F9] hover:bg-white/5'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Grade de Cards de Indicadores */}
      <section aria-label="Indicadores executivos da oficina" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => (
          <article
            key={card.id}
            className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] p-5 flex flex-col justify-between gap-4 hover:border-[#1A73E8]/50 transition-colors"
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${ICON_TONE_CLASSES[card.iconTone]}`}
                >
                  <Icon name={card.icon} className="text-[20px]" />
                </div>
                <span className="font-label text-label-sm text-[var(--text-secondary)] text-right">
                  {card.badgeText}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <h2 className="font-label text-label-md text-[var(--text-secondary)]">
                  {card.title}
                </h2>
                <span
                  className={`font-headline text-2xl font-bold tabular-nums ${VALUE_TONE_CLASSES[card.valueTone || 'default']}`}
                >
                  {card.value}
                </span>
                <p className="font-body text-body-md text-[var(--text-secondary)]">
                  {card.description}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={card.onOpen}
              className="w-full pt-3 border-t border-[#1D3549] bg-transparent flex items-center justify-between font-label text-label-md text-blue-400 hover:text-[#18B818] transition-colors"
            >
              <span>Abrir</span>
              <Icon name="arrow_forward" className="text-[16px]" />
            </button>
          </article>
        ))}
      </section>
    </div>
  );
};
