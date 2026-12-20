/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { FinancePeriodFilter } from './components/FinanceiroView';
import type { PainelPeriod } from './components/PainelView';
import { PortalView } from './components/PortalView';
import { useToast } from './components/ToastProvider';

const AdminLayout = lazy(() =>
  import('./components/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);
const AgendaView = lazy(() =>
  import('./components/AgendaView').then((m) => ({ default: m.AgendaView }))
);
const CadastrosView = lazy(() =>
  import('./components/CadastrosView').then((m) => ({ default: m.CadastrosView }))
);
const ConfiguracoesView = lazy(() =>
  import('./components/ConfiguracoesView').then((m) => ({ default: m.ConfiguracoesView }))
);
const EditOsView = lazy(() =>
  import('./components/EditOsView').then((m) => ({ default: m.EditOsView }))
);
const FinanceiroView = lazy(() =>
  import('./components/FinanceiroView').then((m) => ({ default: m.FinanceiroView }))
);
const FuncionariosView = lazy(() =>
  import('./components/FuncionariosView').then((m) => ({ default: m.FuncionariosView }))
);
const LoginView = lazy(() =>
  import('./components/LoginView').then((m) => ({ default: m.LoginView }))
);
const NewOsModal = lazy(() =>
  import('./components/NewOsModal').then((m) => ({ default: m.NewOsModal }))
);
const OrcamentosView = lazy(() =>
  import('./components/OrcamentosView').then((m) => ({ default: m.OrcamentosView }))
);
const PainelView = lazy(() =>
  import('./components/PainelView').then((m) => ({ default: m.PainelView }))
);
const PatioView = lazy(() =>
  import('./components/PatioView').then((m) => ({ default: m.PatioView }))
);
const ReceiptModal = lazy(() =>
  import('./components/ReceiptModal').then((m) => ({ default: m.ReceiptModal }))
);
const ServicosView = lazy(() =>
  import('./components/ServicosView').then((m) => ({ default: m.ServicosView }))
);
const VitrineView = lazy(() =>
  import('./components/VitrineView').then((m) => ({ default: m.VitrineView }))
);

function RouteLoadingFallback({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`${
        compact ? 'min-h-[260px]' : 'min-h-screen'
      } w-full flex flex-col items-center justify-center gap-3 bg-[#071324] text-[#94A3B8]`}
      role="status"
      aria-live="polite"
    >
      <span
        className="w-7 h-7 rounded-full border-2 border-[#1B365D] border-t-[#10B981] animate-spin"
        aria-hidden="true"
      />
      <span className="text-xs font-medium uppercase tracking-[0.16em]">Carregando...</span>
    </div>
  );
}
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
import { supabase } from './lib/supabase';
import { filterVisibleEmployees, isHiddenSupportAccount } from './utils/formatters';
import { useWorkshopStore } from './store/useWorkshopStore';
import {
  AdminSection,
  AppRoute,
  Employee,
  FinanceSubTab,
  Orcamento,
  OsFilterKey,
  ServiceOrder,
  UserPermissions,
} from './types';
import { isWorkshopOpenNowSP, normalizeOperatingHours } from './utils/format';

const NO_PERMISSIONS: UserPermissions = {
  painel: { visualizar: false },
  patio: { visualizar: false, abrirOs: false, editarOs: false, excluirOs: false },
  orcamentos: { visualizar: false, criarEditar: false, aprovarConverter: false, excluir: false },
  agenda: { visualizar: false, criarEditar: false, bloquearHorarios: false, cancelar: false },
  clientes: { visualizar: false, cadastrarEditar: false, excluir: false },
  servicos: { visualizar: false, gerenciar: false },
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

const INTERNAL_BASE_PATH = '/operacao-br101';

function isInternalPathname(pathname: string): boolean {
  return pathname === INTERNAL_BASE_PATH || pathname.startsWith(`${INTERNAL_BASE_PATH}/`);
}

function normalizePathname(): string {
  return window.location.pathname.replace(/\/+$/, '') || '/';
}

function parseLocationToRoute(): AppRoute {
  const path = normalizePathname();

  if (!isInternalPathname(path)) {
    return { view: 'portal' };
  }

  const sub = path.slice(INTERNAL_BASE_PATH.length).replace(/^\/+/, '');
  const rawHash = window.location.hash.replace(/^#/, '').trim();
  const target = sub || rawHash;

  if (target.startsWith('editar-os/')) {
    const osId = target.slice('editar-os/'.length);
    if (osId) return { view: 'admin', section: 'editar-os', osId };
  }
  if (target === 'patio') return { view: 'admin', section: 'patio' };
  if (target === 'orcamentos') return { view: 'admin', section: 'orcamentos' };
  if (target === 'agenda') return { view: 'admin', section: 'agenda' };
  if (target === 'clientes' || target === 'cadastros') {
    return { view: 'admin', section: 'clientes' };
  }
  if (target === 'servicos') return { view: 'admin', section: 'servicos' };
  if (target === 'vitrine') return { view: 'admin', section: 'vitrine' };
  if (target === 'financeiro') return { view: 'admin', section: 'financeiro' };
  if (target === 'configuracoes') return { view: 'admin', section: 'configuracoes' };
  if (target === 'funcionarios') return { view: 'admin', section: 'funcionarios' };

  return { view: 'admin', section: 'painel' };
}

function routeToUrl(route: AppRoute): string {
  if (route.view === 'portal') return '/';
  if (route.view === 'login') return INTERNAL_BASE_PATH;
  if (route.section === 'painel') return INTERNAL_BASE_PATH;
  if (route.section === 'editar-os' && route.osId) {
    return `${INTERNAL_BASE_PATH}#editar-os/${route.osId}`;
  }
  return `${INTERNAL_BASE_PATH}#${route.section}`;
}

function silentlyRedirectUnknownPathToRoot(): void {
  const path = normalizePathname();
  if (path !== '/' && !isInternalPathname(path)) {
    window.history.replaceState(null, '', '/');
  }
}

const SECTION_META: Record<Exclude<AdminSection, 'editar-os'>, { title: string }> = {
  painel: { title: 'Painel' },
  patio: { title: 'Pátio (OS)' },
  orcamentos: { title: 'Orçamentos' },
  agenda: { title: 'Agenda & Encaixes' },
  clientes: { title: 'Clientes & Veículos' },
  servicos: { title: 'Catálogo de Serviços' },
  vitrine: { title: 'Editar Vitrine' },
  financeiro: { title: 'Controle Financeiro' },
  configuracoes: { title: 'Configurações' },
  funcionarios: { title: 'Funcionários' },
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

  const { toast } = useToast();
  const [route, setRoute] = useState<AppRoute>(parseLocationToRoute);
  const [activeFinanceSubTab, setActiveFinanceSubTab] = useState<FinanceSubTab>('visao-geral');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [currentEmployee, setCurrentEmployee] = useState<Employee | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [receiptOrder, setReceiptOrder] = useState<ServiceOrder | null>(null);
  const [receiptBudget, setReceiptBudget] = useState<Orcamento | null>(null);
  const [newOsModalOpen, setNewOsModalOpen] = useState(false);
  const [openCreateBudgetNonce, setOpenCreateBudgetNonce] = useState(0);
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
    if (!error) return;
    toast.error(error);
    clearError();
  }, [error, clearError, toast]);

  useEffect(() => {
    let active = true;
    Promise.all([
      oficinaService.isAuthenticated(),
      oficinaService.getCurrentSessionEmployee(),
    ]).then(([auth, emp]) => {
      if (!active) return;
      const validSession = Boolean(auth && emp && emp.status === 'Ativo');
      setIsAuthenticated(validSession);
      setCurrentEmployee(validSession ? emp : null);
      setAuthChecked(true);
    });

    if (!supabase) {
      return () => {
        active = false;
      };
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setIsAuthenticated(false);
        setCurrentEmployee(null);
        setNewOsModalOpen(false);
        setReceiptOrder(null);
        setReceiptBudget(null);
        setRoute((prev) => {
          if (prev.view === 'admin') {
            window.history.replaceState(null, '', INTERNAL_BASE_PATH);
            return { view: 'login' };
          }
          return prev;
        });
        void reloadState();
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void oficinaService.getCurrentSessionEmployee().then((emp) => {
          if (!active) return;
          if (!emp || emp.status !== 'Ativo') {
            void oficinaService.logoutAdmin().then(() => {
              setIsAuthenticated(false);
              setCurrentEmployee(null);
              setRoute((prev) => (prev.view === 'admin' ? { view: 'login' } : prev));
            });
            return;
          }
          setIsAuthenticated(true);
          setCurrentEmployee(emp);
        });
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [reloadState]);

  const currentEmployeeId = currentEmployee?.id || null;
  const resolvedEmployee = useMemo(() => {
    if (!isAuthenticated || !state) return null;
    if (currentEmployeeId) {
      const live = (state.employees || []).find((e) => e.id === currentEmployeeId);
      if (live) {
        if (isHiddenSupportAccount(live)) {
          return {
            ...live,
            cargo: 'Administrador / Chefe' as const,
            permissoes: FULL_ADMIN_PERMISSIONS,
          };
        }
        return {
          ...live,
          permissoes: normalizePermissions(live.permissoes, live.cargo),
        };
      }
      return null;
    }
    return currentEmployee;
  }, [isAuthenticated, state, currentEmployeeId, currentEmployee]);

  const visibleEmployees = useMemo(
    () => filterVisibleEmployees(state?.employees || []),
    [state?.employees]
  );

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
    if (!isAuthenticated || !resolvedEmployee || resolvedEmployee.status !== 'Ativo') {
      return NO_PERMISSIONS;
    }
    return normalizePermissions(resolvedEmployee.permissoes, resolvedEmployee.cargo);
  }, [isAuthenticated, resolvedEmployee]);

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
    silentlyRedirectUnknownPathToRoot();
    const onLocationChange = () => {
      silentlyRedirectUnknownPathToRoot();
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
    const isPortalRoute = route.view === 'portal';
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)] text-[var(--text-primary)] px-page-margin">
        <div className="max-w-lg w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl flex flex-col gap-gutter-lg text-center shadow-lg">
          <h1 className="font-headline text-headline-lg text-[var(--text-primary)]">
            {isPortalRoute
              ? 'Portal temporariamente indisponível'
              : 'Erro de conexão com o banco de dados'}
          </h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            {isPortalRoute
              ? 'Não foi possível carregar os dados da oficina no momento. Por favor, tente novamente em instantes.'
              : error}
          </p>
          {!isPortalRoute && (
            <p className="font-body text-body-sm text-[var(--text-secondary)]">
              Verifique a configuração do ambiente (<code className="font-mono">VITE_SUPABASE_URL</code> e{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>) e as migrações no Supabase.
            </p>
          )}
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
    return <RouteLoadingFallback />;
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
    navigate({ view: 'admin', section: firstAllowed });
  };

  const handleLogout = async () => {
    await oficinaService.logoutAdmin();
    await reloadState();
    setIsAuthenticated(false);
    setCurrentEmployee(null);
    setNewOsModalOpen(false);
    setReceiptOrder(null);
    setReceiptBudget(null);
    navigate({ view: 'login' });
  };

  const handleBackupCsv = async () => {
    if (!effectivePermissions.configuracoes.exportarBackup) return;
    const res = await oficinaService.exportFullBackupCsv();
    toast.success(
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
          siteContent={state.siteContent}
          onBookAppointment={bookFromPortal}
        />
      );
    }

    const hasValidAdminSession =
      isAuthenticated && Boolean(resolvedEmployee) && resolvedEmployee?.status === 'Ativo';

    if (route.view === 'login' || !hasValidAdminSession) {
      return (
        <Suspense fallback={<RouteLoadingFallback />}>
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
        </Suspense>
      );
    }

    if (route.section === 'editar-os' && effectivePermissions.patio.visualizar) {
      const targetOrder = state.orders.find((o) => o.id === route.osId);
      if (targetOrder) {
        return (
          <Suspense fallback={<RouteLoadingFallback />}>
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
                toast.success('Alterações salvas com sucesso.');
                navigate({ view: 'admin', section: 'patio' });
              }}
              onDelete={async (osId) => {
                await deleteServiceOrder(osId);
                toast.success('Ordem de Serviço excluída.');
                navigate({ view: 'admin', section: 'patio' });
              }}
              onLaunchCashier={launchOrderToCashier}
              onPrintReceipt={(ord) => setReceiptOrder(ord)}
            />
          </Suspense>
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
      <Suspense fallback={<RouteLoadingFallback />}>
        <AdminLayout
          workshopName={state.settings.nome}
          logoUrl={state.settings.logoUrl}
          activeSection={activeSection}
          activeFinanceSubTab={effectiveFinanceSubTab}
          mobileTitle={meta.title}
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
          setFinanceiroFilterPreset(null);
          setActiveFinanceSubTab(subTab);
          if (activeSection !== 'financeiro') {
            navigate({ view: 'admin', section: 'financeiro' });
          }
        }}
        onBackupCsv={handleBackupCsv}
        onGoToPortal={() => navigate({ view: 'portal' })}
        onLogout={handleLogout}
      >
        <Suspense fallback={<RouteLoadingFallback compact />}>
        {activeSection === 'painel' && (
          <PainelView
            workshopName={state.settings.nome}
            orders={state.orders}
            slots={state.slots}
            customers={state.customers}
            transactions={state.transactions}
            permissions={effectivePermissions}
            onNavigatePatio={(filterKey, period) => {
              setPatioFilterPreset({ key: filterKey, period: period ?? null, nonce: Date.now() });
              navigate({ view: 'admin', section: 'patio' });
            }}
            onNavigateSection={(section) => {
              navigate({ view: 'admin', section });
            }}
            onNavigateFinanceiro={(period, statusFilter, subTab) => {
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
            onEditOrder={handleEditOrder}
            onPrintOrder={(ord) => {
              setReceiptBudget(null);
              setReceiptOrder(ord);
            }}
            onAdvanceOrderStage={updateOsStage}
            onLaunchCashier={launchOrderToCashier}
            onDeleteOrder={async (osId) => {
              await deleteServiceOrder(osId);
              toast.success('Ordem de Serviço excluída.');
            }}
            onOpenNewOs={() => {
              if (effectivePermissions.patio.abrirOs) {
                setNewOsModalOpen(true);
              }
            }}
            onOpenNewBudget={() => {
              if (!effectivePermissions.orcamentos.criarEditar) return;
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
            showcaseTitle={state.showcaseTitle || 'Estrutura Industrial & Padrão Técnico'}
            showcaseSubtitle={
              state.showcaseSubtitle ||
              'Tecnologia de diagnóstico, ferramental pesado e pátio estruturado para manter sua frota rodando com previsibilidade.'
            }
            highlights={state.highlights || []}
            showcaseItems={state.showcaseItems || []}
            siteContent={state.siteContent}
            settings={state.settings}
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
            employees={visibleEmployees}
            currentEmployeeId={resolvedEmployee?.id}
            onUpsertEmployee={upsertEmployee}
            onUpdateEmployeePermissions={updateEmployeePermissions}
            onDeleteEmployee={deleteEmployee}
          />
        )}
        </Suspense>
      </AdminLayout>
      </Suspense>
    );
  };

  return (
    <>
      <div className={receiptOrder || receiptBudget ? 'no-print' : undefined}>{renderContent()}</div>

      {isAuthenticated && resolvedEmployee?.status === 'Ativo' && (
        <Suspense fallback={null}>
          {newOsModalOpen && effectivePermissions.patio.abrirOs && (
            <NewOsModal
              isOpen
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
          )}

          {(receiptOrder || receiptBudget) && (
            <ReceiptModal
              order={receiptOrder}
              budget={receiptBudget}
              settings={state.settings}
              onClose={() => {
                setReceiptOrder(null);
                setReceiptBudget(null);
              }}
            />
          )}
        </Suspense>
      )}
    </>
  );
}
