/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from './components/AdminLayout';
import { AgendaView } from './components/AgendaView';
import { CadastrosView } from './components/CadastrosView';
import { ConfiguracoesView } from './components/ConfiguracoesView';
import { EditOsView } from './components/EditOsView';
import { FinanceiroView, FinancePeriodFilter } from './components/FinanceiroView';
import { FuncionariosView } from './components/FuncionariosView';
import { LoginView } from './components/LoginView';
import { NewOsModal } from './components/NewOsModal';
import { OrcamentosView } from './components/OrcamentosView';
import { PainelPeriod, PainelView } from './components/PainelView';
import { PatioView } from './components/PatioView';
import { PortalView } from './components/PortalView';
import { ReceiptModal } from './components/ReceiptModal';
import { ServicosView } from './components/ServicosView';
import { VitrineView } from './components/VitrineView';
import {
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_SERVICE_CATEGORIES,
  FULL_ADMIN_PERMISSIONS,
  getAllowedFinanceSubTabs,
  getFirstAllowedSection,
  hasSectionAccess,
  normalizePermissions,
  oficinaService,
} from './services/oficinaService';
import { useWorkshopStore } from './store/useWorkshopStore';
import {
  AdminSection,
  AppRoute,
  Employee,
  FinanceSubTab,
  Orcamento,
  OsFilterKey,
  ServiceOrder,
} from './types';
import { isWorkshopOpenNowSP, normalizeOperatingHours } from './utils/format';

function parseLocationToRoute(): AppRoute {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const rawHash = window.location.hash.replace(/^#/, '').trim();

  if (rawHash.startsWith('editar-os/')) {
    const osId = rawHash.slice('editar-os/'.length);
    if (osId) return { view: 'admin', section: 'editar-os', osId };
  }
  if (rawHash === 'painel') return { view: 'admin', section: 'painel' };
  if (rawHash === 'patio') return { view: 'admin', section: 'patio' };
  if (rawHash === 'orcamentos') return { view: 'admin', section: 'orcamentos' };
  if (rawHash === 'agenda') return { view: 'admin', section: 'agenda' };
  if (rawHash === 'clientes' || rawHash === 'cadastros') {
    return { view: 'admin', section: 'clientes' };
  }
  if (rawHash === 'servicos') return { view: 'admin', section: 'servicos' };
  if (rawHash === 'vitrine') return { view: 'admin', section: 'vitrine' };
  if (rawHash === 'financeiro') return { view: 'admin', section: 'financeiro' };
  if (rawHash === 'configuracoes') return { view: 'admin', section: 'configuracoes' };
  if (rawHash === 'funcionarios') return { view: 'admin', section: 'funcionarios' };
  if (rawHash === 'login') return { view: 'login' };

  if (path === '/admin' || path.startsWith('/admin/')) {
    const sub = path.slice('/admin'.length).replace(/^\/+/, '');
    if (sub === 'patio') return { view: 'admin', section: 'patio' };
    if (sub === 'orcamentos') return { view: 'admin', section: 'orcamentos' };
    if (sub === 'agenda') return { view: 'admin', section: 'agenda' };
    if (sub === 'clientes' || sub === 'cadastros') return { view: 'admin', section: 'clientes' };
    if (sub === 'servicos') return { view: 'admin', section: 'servicos' };
    if (sub === 'vitrine') return { view: 'admin', section: 'vitrine' };
    if (sub === 'financeiro') return { view: 'admin', section: 'financeiro' };
    if (sub === 'configuracoes') return { view: 'admin', section: 'configuracoes' };
    if (sub === 'funcionarios') return { view: 'admin', section: 'funcionarios' };
    if (sub.startsWith('editar-os/')) {
      const osId = sub.slice('editar-os/'.length);
      if (osId) return { view: 'admin', section: 'editar-os', osId };
    }
    return { view: 'admin', section: 'painel' };
  }

  return { view: 'portal' };
}

function routeToUrl(route: AppRoute): string {
  if (route.view === 'portal') return '/';
  if (route.view === 'login') return '/admin';
  if (route.section === 'painel') return '/admin';
  if (route.section === 'editar-os' && route.osId) {
    return `/admin#editar-os/${route.osId}`;
  }
  return `/admin#${route.section}`;
}

const SECTION_META: Record<Exclude<AdminSection, 'editar-os'>, { title: string; icon: string }> = {
  painel: { title: 'Painel', icon: 'dashboard' },
  patio: { title: 'Pátio (OS)', icon: 'garage' },
  orcamentos: { title: 'Orçamentos', icon: 'request_quote' },
  agenda: { title: 'Agenda & Encaixes', icon: 'calendar_month' },
  clientes: { title: 'Clientes & Veículos', icon: 'directions_car' },
  servicos: { title: 'Catálogo de Serviços', icon: 'home_repair_service' },
  vitrine: { title: 'Editar Vitrine', icon: 'storefront' },
  financeiro: { title: 'Controle Financeiro', icon: 'payments' },
  configuracoes: { title: 'Configurações', icon: 'settings' },
  funcionarios: { title: 'Funcionários', icon: 'badge' },
};

export default function App() {
  const {
    state,
    loading,
    error,
    clearError,
    reloadState,
    toggleWorkshopOpen,
    updateSettings,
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
  } = useWorkshopStore();

  const [route, setRoute] = useState<AppRoute>(parseLocationToRoute);
  const [activeFinanceSubTab, setActiveFinanceSubTab] = useState<FinanceSubTab>('visao-geral');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [currentEmployee, setCurrentEmployee] = useState<Employee | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [pendingAdminRoute, setPendingAdminRoute] = useState<AppRoute | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<ServiceOrder | null>(null);
  const [receiptBudget, setReceiptBudget] = useState<Orcamento | null>(null);
  const [newOsModalOpen, setNewOsModalOpen] = useState(false);
  const [openCreateBudgetNonce, setOpenCreateBudgetNonce] = useState(0);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [patioNotice, setPatioNotice] = useState<string | null>(null);
  const [patioFilterPreset, setPatioFilterPreset] = useState<{
    key: OsFilterKey;
    period?: PainelPeriod | null;
    nonce: number;
  } | null>(null);
  const [financeiroFilterPreset, setFinanceiroFilterPreset] = useState<{
    period: FinancePeriodFilter;
    statusFilter: 'all' | 'pendencias';
    nonce: number;
  } | null>(null);

  const [clockTick, setClockTick] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setClockTick((t) => t + 1);
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (state?.settings.nome) {
      document.title = `${state.settings.nome} — Gestão de Oficina & Portal do Cliente`;
    }
  }, [state?.settings.nome]);

  useEffect(() => {
    if (!patioNotice) return;
    const timer = window.setTimeout(() => setPatioNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [patioNotice]);

  useEffect(() => {
    Promise.all([
      oficinaService.isAuthenticated(),
      oficinaService.getCurrentSessionEmployee(),
    ]).then(([auth, emp]) => {
      setIsAuthenticated(auth);
      setCurrentEmployee(auth ? emp : null);
      setAuthChecked(true);
    });
  }, []);

  const currentEmployeeId = currentEmployee?.id || null;
  const resolvedEmployee = useMemo(() => {
    if (!isAuthenticated || !state) return null;
    if (currentEmployeeId) {
      const live = (state.employees || []).find((e) => e.id === currentEmployeeId);
      if (live) {
        return {
          ...live,
          permissoes: normalizePermissions(live.permissoes, live.cargo),
        };
      }
      return null;
    }
    return currentEmployee;
  }, [isAuthenticated, state, currentEmployeeId, currentEmployee]);

  useEffect(() => {
    if (!isAuthenticated || !authChecked || !state || !currentEmployeeId) return;
    const live = (state.employees || []).find((e) => e.id === currentEmployeeId);
    if (!live || live.status !== 'Ativo') {
      oficinaService.logoutAdmin().then(() => {
        setIsAuthenticated(false);
        setCurrentEmployee(null);
      });
    }
  }, [isAuthenticated, authChecked, state, currentEmployeeId]);

  const effectivePermissions = useMemo(() => {
    if (!resolvedEmployee) return FULL_ADMIN_PERMISSIONS;
    return normalizePermissions(resolvedEmployee.permissoes, resolvedEmployee.cargo);
  }, [resolvedEmployee]);

  const allowedFinanceSubTabs = useMemo(
    () => getAllowedFinanceSubTabs(effectivePermissions),
    [effectivePermissions]
  );

  const effectiveFinanceSubTab: FinanceSubTab = allowedFinanceSubTabs.includes(activeFinanceSubTab)
    ? activeFinanceSubTab
    : allowedFinanceSubTabs[0] || 'visao-geral';

  const navigate = (next: AppRoute) => {
    setRoute(next);
    const nextUrl = routeToUrl(next);
    if (`${window.location.pathname}${window.location.hash}` !== nextUrl) {
      window.history.pushState(null, '', nextUrl);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onLocationChange = () => {
      setRoute(parseLocationToRoute());
    };
    window.addEventListener('popstate', onLocationChange);
    window.addEventListener('hashchange', onLocationChange);
    return () => {
      window.removeEventListener('popstate', onLocationChange);
      window.removeEventListener('hashchange', onLocationChange);
    };
  }, []);

  if (error && !state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)] text-[var(--text-primary)] px-page-margin">
        <div className="max-w-lg w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl flex flex-col gap-gutter-lg text-center shadow-lg">
          <h1 className="font-headline text-headline-lg text-[var(--text-primary)]">
            Erro de conexão com o banco de dados
          </h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            {error}
          </p>
          <p className="font-body text-body-sm text-[var(--text-secondary)]">
            Verifique se o arquivo <code className="font-mono">.env</code> possui{' '}
            <code className="font-mono">VITE_SUPABASE_URL</code> e{' '}
            <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> e se o script{' '}
            <code className="font-mono">supabase/schema.sql</code> já foi executado no Supabase.
          </p>
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => void reloadState()}
              className="px-gutter-lg py-gutter-sm rounded-lg bg-[var(--color-green)] text-[#041508] font-medium text-label-lg hover:bg-[var(--color-green-hover)] transition-colors"
            >
              Tentar novamente
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading || !state || !authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)] text-[var(--text-primary)] font-body text-body-md">
        Carregando sistema da oficina...
      </div>
    );
  }

  const handleLoginSuccess = async () => {
    const emp = await oficinaService.getCurrentSessionEmployee();
    await reloadState();
    const perms = emp
      ? normalizePermissions(emp.permissoes, emp.cargo)
      : FULL_ADMIN_PERMISSIONS;
    setCurrentEmployee(emp);
    setIsAuthenticated(true);
    const firstAllowed = getFirstAllowedSection(perms);
    const requested = pendingAdminRoute;
    setPendingAdminRoute(null);

    if (
      requested &&
      requested.view === 'admin' &&
      requested.section !== 'editar-os' &&
      hasSectionAccess(perms, requested.section)
    ) {
      navigate(requested);
    } else {
      navigate({ view: 'admin', section: firstAllowed });
    }
  };

  const handleLogout = async () => {
    await oficinaService.logoutAdmin();
    await reloadState();
    setIsAuthenticated(false);
    setCurrentEmployee(null);
    navigate({ view: 'login' });
  };

  const handleBackupCsv = async () => {
    if (!effectivePermissions.configuracoes.exportarBackup) return;
    const res = await oficinaService.exportFullBackupCsv();
    setBackupMessage(
      `Backup CSV "${res.filename}" exportado (${res.osCount} OS e ${res.txCount} movimentações).`
    );
  };

  const handleEditOrder = (osId: string) => {
    if (!effectivePermissions.patio.visualizar) return;
    navigate({ view: 'admin', section: 'editar-os', osId });
  };

  const operatingHours = normalizeOperatingHours(
    state.settings.horarioAbertura,
    state.settings.horarioFechamento
  );
  // clockTick garante reavaliação periódica da janela 08:00-18:00 (America/Sao_Paulo)
  const effectiveWorkshopOpen =
    clockTick >= 0 &&
    isWorkshopOpenNowSP(
      state.workshopOpen,
      operatingHours.abertura,
      operatingHours.fechamento
    );

  const renderContent = () => {
    if (route.view === 'portal') {
      return (
        <PortalView
          workshopOpen={effectiveWorkshopOpen}
          settings={state.settings}
          services={state.services}
          slots={state.slots}
          orders={state.orders}
          showcaseTitle={state.showcaseTitle}
          showcaseSubtitle={state.showcaseSubtitle}
          highlights={state.highlights || []}
          showcaseItems={state.showcaseItems || []}
          onBookAppointment={bookFromPortal}
          onGoToAdminLogin={() => {
            if (isAuthenticated) {
              navigate({ view: 'admin', section: 'painel' });
            } else {
              setPendingAdminRoute({ view: 'admin', section: 'painel' });
              navigate({ view: 'login' });
            }
          }}
        />
      );
    }

    if (route.view === 'login' || !isAuthenticated) {
      return (
        <LoginView
          settings={state.settings}
          onLoginSuccess={async () => {
            if (route.view === 'admin' && !isAuthenticated) {
              const emp = await oficinaService.getCurrentSessionEmployee();
              await reloadState();
              setCurrentEmployee(emp);
              setIsAuthenticated(true);
              if (emp) {
                const perms = normalizePermissions(emp.permissoes, emp.cargo);
                const requestedSection = route.section;
                const canAccessRequested =
                  requestedSection === 'editar-os'
                    ? perms.patio.visualizar
                    : hasSectionAccess(perms, requestedSection);
                if (!canAccessRequested) {
                  navigate({ view: 'admin', section: getFirstAllowedSection(perms) });
                }
              }
              return;
            }
            await handleLoginSuccess();
          }}
          onBackToPortal={() => navigate({ view: 'portal' })}
        />
      );
    }

    if (route.section === 'editar-os' && effectivePermissions.patio.visualizar) {
      const targetOrder = state.orders.find((o) => o.id === route.osId);
      if (targetOrder) {
        return (
          <EditOsView
            order={targetOrder}
            settings={state.settings}
            services={state.services}
            transactions={state.transactions}
            paymentMethods={state.paymentMethods || DEFAULT_PAYMENT_METHODS}
            permissions={effectivePermissions}
            onBack={() => navigate({ view: 'admin', section: 'patio' })}
            onSave={updateServiceOrder}
            onUpdateStage={updateOsStage}
            onToggleChecklistItem={toggleOsChecklistItem}
            onSaveSuccess={() => {
              setPatioNotice('Alterações salvas');
              navigate({ view: 'admin', section: 'patio' });
            }}
            onDelete={async (osId) => {
              await deleteServiceOrder(osId);
              setPatioNotice('Ordem de Serviço excluída.');
              navigate({ view: 'admin', section: 'patio' });
            }}
            onLaunchCashier={launchOrderToCashier}
            onPrintReceipt={(ord) => setReceiptOrder(ord)}
          />
        );
      }
    }

    const rawSection: Exclude<AdminSection, 'editar-os'> =
      route.section === 'editar-os' ? 'patio' : route.section;
    const activeSection: Exclude<AdminSection, 'editar-os'> = hasSectionAccess(
      effectivePermissions,
      rawSection
    )
      ? rawSection
      : getFirstAllowedSection(effectivePermissions);
    const meta = SECTION_META[activeSection];

    return (
      <AdminLayout
        workshopName={state.settings.nome}
        logoUrl={state.settings.logoUrl}
        activeSection={activeSection}
        activeFinanceSubTab={effectiveFinanceSubTab}
        mobileTitle={meta.title}
        mobileIcon={meta.icon}
        workshopOpen={state.workshopOpen}
        effectiveWorkshopOpen={effectiveWorkshopOpen}
        operatingHoursLabel={`${operatingHours.abertura}–${operatingHours.fechamento}`}
        permissions={effectivePermissions}
        currentEmployee={resolvedEmployee}
        onToggleWorkshopOpen={() => {
          if (effectivePermissions.configuracoes.editarOficina) {
            toggleWorkshopOpen();
          }
        }}
        onNavigate={(section) => {
          setBackupMessage(null);
          if (section === 'editar-os') return;
          if (!hasSectionAccess(effectivePermissions, section)) return;
          if (section === 'patio') setPatioFilterPreset(null);
          if (section === 'financeiro') {
            setFinanceiroFilterPreset(null);
            setActiveFinanceSubTab(allowedFinanceSubTabs[0] || 'visao-geral');
          }
          navigate({ view: 'admin', section });
        }}
        onSelectFinanceSubTab={(subTab) => {
          if (!allowedFinanceSubTabs.includes(subTab)) return;
          setBackupMessage(null);
          setFinanceiroFilterPreset(null);
          setActiveFinanceSubTab(subTab);
          if (activeSection !== 'financeiro') {
            navigate({ view: 'admin', section: 'financeiro' });
          }
        }}
        onBackupCsv={handleBackupCsv}
        onGoToPortal={() => navigate({ view: 'portal' })}
        onLogout={handleLogout}
        backupMessage={backupMessage}
        onClearBackupMessage={() => setBackupMessage(null)}
      >
        {activeSection === 'painel' && (
          <PainelView
            workshopName={state.settings.nome}
            orders={state.orders}
            slots={state.slots}
            customers={state.customers}
            transactions={state.transactions}
            permissions={effectivePermissions}
            onNavigatePatio={(filterKey, period) => {
              setBackupMessage(null);
              setPatioFilterPreset({ key: filterKey, period: period ?? null, nonce: Date.now() });
              navigate({ view: 'admin', section: 'patio' });
            }}
            onNavigateSection={(section) => {
              setBackupMessage(null);
              navigate({ view: 'admin', section });
            }}
            onNavigateFinanceiro={(period, statusFilter, subTab) => {
              setBackupMessage(null);
              setFinanceiroFilterPreset({ period, statusFilter, nonce: Date.now() });
              setActiveFinanceSubTab(subTab || 'visao-geral');
              navigate({ view: 'admin', section: 'financeiro' });
            }}
          />
        )}

        {activeSection === 'patio' && (
          <PatioView
            orders={state.orders}
            transactions={state.transactions}
            paymentMethods={state.paymentMethods || DEFAULT_PAYMENT_METHODS}
            workshopName={state.settings.nome}
            permissions={effectivePermissions}
            initialFilter={patioFilterPreset}
            saveNotice={patioNotice}
            onClearSaveNotice={() => setPatioNotice(null)}
            onEditOrder={handleEditOrder}
            onPrintOrder={(ord) => {
              setReceiptBudget(null);
              setReceiptOrder(ord);
            }}
            onAdvanceOrderStage={updateOsStage}
            onLaunchCashier={launchOrderToCashier}
            onDeleteOrder={async (osId) => {
              await deleteServiceOrder(osId);
              setPatioNotice('Ordem de Serviço excluída.');
            }}
            onOpenNewOs={() => {
              if (effectivePermissions.patio.abrirOs) {
                setNewOsModalOpen(true);
              }
            }}
            onOpenNewBudget={() => {
              if (!effectivePermissions.orcamentos.criarEditar) return;
              setBackupMessage(null);
              setOpenCreateBudgetNonce((n) => n + 1);
              navigate({ view: 'admin', section: 'orcamentos' });
            }}
          />
        )}

        {activeSection === 'orcamentos' && (
          <OrcamentosView
            budgets={state.budgets || []}
            customers={state.customers}
            services={state.services}
            settings={state.settings}
            permissions={effectivePermissions}
            openCreateNonce={openCreateBudgetNonce}
            onConsumeOpenCreate={() => setOpenCreateBudgetNonce(0)}
            onUpsertBudget={upsertBudget}
            onUpdateBudgetStatus={updateBudgetStatus}
            onDeleteBudget={deleteBudget}
            onConvertBudgetToOs={convertBudgetToOs}
            onQuickCreateCustomer={quickCreateCustomer}
            onPrintBudget={(b) => {
              setReceiptOrder(null);
              setReceiptBudget(b);
            }}
            onEditOrder={handleEditOrder}
          />
        )}

        {activeSection === 'agenda' && (
          <AgendaView
            slots={state.slots}
            services={state.services}
            customers={state.customers}
            orders={state.orders}
            settings={state.settings}
            permissions={effectivePermissions}
            onUpsertSlot={upsertAgendaSlot}
            onUpsertSlotsBatch={upsertAgendaSlotsBatch}
            onCancelSlot={cancelAgendaSlot}
            onConfirmSlotToOs={confirmSlotToOs}
            onQuickCreateCustomer={quickCreateCustomer}
            onUpdateOrder={updateServiceOrder}
            onEditOrder={handleEditOrder}
          />
        )}

        {activeSection === 'clientes' && (
          <CadastrosView
            customers={state.customers}
            orders={state.orders}
            slots={state.slots}
            permissions={effectivePermissions}
            onUpsertCustomer={upsertCustomer}
            onDeleteCustomer={deleteCustomer}
            onEditOrder={handleEditOrder}
          />
        )}

        {activeSection === 'servicos' && (
          <ServicosView
            services={state.services}
            categories={state.serviceCategories || DEFAULT_SERVICE_CATEGORIES}
            permissions={effectivePermissions}
            onUpsertService={upsertService}
            onDeleteService={deleteService}
            onAddCategory={addServiceCategory}
            onToggleServiceOnline={toggleServiceOnline}
          />
        )}

        {activeSection === 'vitrine' && (
          <VitrineView
            showcaseTitle={state.showcaseTitle || 'Nossa Estrutura, Máquinas e Qualidade'}
            showcaseSubtitle={
              state.showcaseSubtitle ||
              'Tecnologia de diagnóstico, ferramental pesado e padrão técnico para manter seu veículo e sua frota rodando com segurança.'
            }
            highlights={state.highlights || []}
            showcaseItems={state.showcaseItems || []}
            services={state.services}
            defaultLogoUrl={state.settings.logoUrl || '/logo-truck-center.jpeg'}
            permissions={effectivePermissions}
            onSaveShowcase={updateShowcaseConfig}
          />
        )}

        {activeSection === 'financeiro' && (
          <FinanceiroView
            workshopName={state.settings.nome}
            workshopSettings={state.settings}
            activeSubTab={effectiveFinanceSubTab}
            onChangeSubTab={(sub) => {
              if (allowedFinanceSubTabs.includes(sub)) {
                setActiveFinanceSubTab(sub);
              }
            }}
            orders={state.orders}
            transactions={state.transactions}
            purchases={state.purchases || []}
            paymentMethods={state.paymentMethods || DEFAULT_PAYMENT_METHODS}
            recurringExpenses={state.recurringExpenses || []}
            permissions={effectivePermissions}
            initialFilter={financeiroFilterPreset}
            onAddTransaction={addTransaction}
            onUpdateTransaction={updateTransaction}
            onSettleTransaction={settleTransaction}
            onReverseTransaction={reverseTransaction}
            onDeleteTransaction={deleteTransaction}
            onUpsertPurchase={upsertPurchase}
            onDeletePurchase={deletePurchase}
            onUpsertPaymentMethod={upsertPaymentMethod}
            onTogglePaymentMethodActive={togglePaymentMethodActive}
            onDeletePaymentMethod={deletePaymentMethod}
            onUpsertRecurringExpense={upsertRecurringExpense}
            onToggleRecurringExpenseStatus={toggleRecurringExpenseStatus}
            onDeleteRecurringExpense={deleteRecurringExpense}
            onGenerateMonthlyRecurring={generateMonthlyRecurringTransactions}
            onEditOrder={handleEditOrder}
            onPrintOrder={(ord) => setReceiptOrder(ord)}
          />
        )}

        {activeSection === 'configuracoes' && (
          <ConfiguracoesView
            settings={state.settings}
            permissions={effectivePermissions}
            onUpdateSettings={updateSettings}
          />
        )}

        {activeSection === 'funcionarios' && (
          <FuncionariosView
            employees={state.employees || []}
            currentEmployeeId={resolvedEmployee?.id}
            onUpsertEmployee={upsertEmployee}
            onUpdateEmployeePermissions={updateEmployeePermissions}
            onDeleteEmployee={deleteEmployee}
          />
        )}
      </AdminLayout>
    );
  };

  return (
    <>
      {error && (
        <div
          role="alert"
          className="no-print fixed bottom-4 right-4 z-50 max-w-md rounded-lg bg-red-950/95 border border-red-500/40 text-red-100 px-gutter-md py-gutter-sm shadow-xl flex items-center justify-between gap-gutter-md"
        >
          <span className="font-body text-body-sm">{error}</span>
          <button
            type="button"
            onClick={clearError}
            className="text-red-200 hover:text-white font-label text-label-sm shrink-0"
          >
            Fechar
          </button>
        </div>
      )}
      <div className={receiptOrder || receiptBudget ? 'no-print' : undefined}>{renderContent()}</div>

      <NewOsModal
        isOpen={newOsModalOpen && effectivePermissions.patio.abrirOs}
        services={state.services}
        customers={state.customers}
        settings={state.settings}
        permissions={effectivePermissions}
        onQuickCreateCustomer={quickCreateCustomer}
        onClose={() => setNewOsModalOpen(false)}
        onCreate={async (payload) => {
          const created = await createServiceOrder(payload);
          navigate({ view: 'admin', section: 'editar-os', osId: created.id });
        }}
      />

      <ReceiptModal
        order={receiptOrder}
        budget={receiptBudget}
        settings={state.settings}
        onClose={() => {
          setReceiptOrder(null);
          setReceiptBudget(null);
        }}
      />
    </>
  );
}
