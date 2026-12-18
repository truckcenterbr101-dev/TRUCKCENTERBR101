import React, { useEffect, useState } from 'react';
import {
  FULL_ADMIN_PERMISSIONS,
  getAllowedFinanceSubTabs,
  hasSectionAccess,
} from '../services/oficinaService';
import { AdminSection, Employee, FinanceSubTab, UserPermissions } from '../types';
import { Icon } from './Icon';

export const FINANCE_SUB_ITEMS: { key: FinanceSubTab; label: string; icon: string }[] = [
  { key: 'visao-geral', label: 'Contas a Receber', icon: 'account_balance_wallet' },
  { key: 'contas-pagar', label: 'Contas a Pagar', icon: 'receipt_long' },
  { key: 'compras', label: 'Compras', icon: 'shopping_cart' },
  { key: 'relatorios', label: 'Relatórios', icon: 'bar_chart' },
  { key: 'lucro', label: 'Detalhamento de Lucro', icon: 'trending_up' },
  { key: 'formas-pagamento', label: 'Formas de Pagamento', icon: 'credit_card' },
  { key: 'recorrencia', label: 'Frequência / Recorrência', icon: 'autorenew' },
];

interface AdminLayoutProps {
  workshopName: string;
  logoUrl?: string;
  activeSection: AdminSection;
  activeFinanceSubTab?: FinanceSubTab;
  mobileTitle: string;
  mobileIcon?: string;
  workshopOpen: boolean;
  effectiveWorkshopOpen?: boolean;
  operatingHoursLabel?: string;
  permissions?: UserPermissions;
  currentEmployee?: Employee | null;
  onToggleWorkshopOpen: () => void;
  onNavigate: (section: AdminSection) => void;
  onSelectFinanceSubTab?: (subTab: FinanceSubTab) => void;
  onBackupCsv: () => void;
  onGoToPortal: () => void;
  onLogout: () => void;
  backupMessage?: string | null;
  onClearBackupMessage?: () => void;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  workshopName,
  logoUrl,
  activeSection,
  activeFinanceSubTab = 'visao-geral',
  mobileTitle,
  mobileIcon = 'build',
  workshopOpen,
  effectiveWorkshopOpen,
  operatingHoursLabel = '08:00–18:00',
  permissions = FULL_ADMIN_PERMISSIONS,
  currentEmployee,
  onToggleWorkshopOpen,
  onNavigate,
  onSelectFinanceSubTab,
  onBackupCsv,
  onGoToPortal,
  onLogout,
  backupMessage,
  onClearBackupMessage,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [financeExpanded, setFinanceExpanded] = useState(activeSection === 'financeiro');

  useEffect(() => {
    if (activeSection === 'financeiro') {
      setFinanceExpanded(true);
    }
  }, [activeSection]);

  const allNavItems: {
    key: Exclude<AdminSection, 'editar-os'>;
    label: string;
    shortLabel: string;
    icon: string;
  }[] = [
    { key: 'painel', label: 'Painel', shortLabel: 'Painel', icon: 'dashboard' },
    { key: 'patio', label: 'Pátio (OS)', shortLabel: 'Pátio', icon: 'garage' },
    { key: 'orcamentos', label: 'Orçamentos', shortLabel: 'Orçam.', icon: 'request_quote' },
    { key: 'agenda', label: 'Agenda', shortLabel: 'Agenda', icon: 'calendar_month' },
    { key: 'clientes', label: 'Clientes', shortLabel: 'Clientes', icon: 'directions_car' },
    { key: 'servicos', label: 'Catálogo de Serviços', shortLabel: 'Serviços', icon: 'home_repair_service' },
    { key: 'vitrine', label: 'Editar Vitrine', shortLabel: 'Vitrine', icon: 'storefront' },
    { key: 'financeiro', label: 'Financeiro', shortLabel: 'Caixa', icon: 'payments' },
    { key: 'configuracoes', label: 'Configurações', shortLabel: 'Config.', icon: 'settings' },
    { key: 'funcionarios', label: 'Funcionários', shortLabel: 'Equipe', icon: 'badge' },
  ];

  const navItems = allNavItems.filter((item) => hasSectionAccess(permissions, item.key));
  const allowedFinanceSubTabs = getAllowedFinanceSubTabs(permissions);
  const visibleFinanceSubItems = FINANCE_SUB_ITEMS.filter((sub) =>
    allowedFinanceSubTabs.includes(sub.key)
  );
  const canExportBackup = permissions.configuracoes.exportarBackup;
  const canToggleWorkshop = permissions.configuracoes.editarOficina;

  const handleNavClick = (key: AdminSection) => {
    if (key === 'financeiro') {
      if (activeSection === 'financeiro') {
        setFinanceExpanded((prev) => !prev);
      } else {
        setFinanceExpanded(true);
        onNavigate('financeiro');
      }
      return;
    }
    setMobileMenuOpen(false);
    onNavigate(key);
  };

  const handleFinanceSubTabClick = (subTab: FinanceSubTab) => {
    setMobileMenuOpen(false);
    setFinanceExpanded(true);
    if (onSelectFinanceSubTab) {
      onSelectFinanceSubTab(subTab);
    } else {
      onNavigate('financeiro');
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Menu Lateral Fixo (Desktop PC) */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-[248px] lg:shrink-0 bg-[var(--bg-surface)] text-[var(--text-primary)] border-r border-[var(--border-color)]">
        <div className="p-gutter-xl border-b border-[var(--border-color)] flex items-center gap-gutter-md">
          <div className="w-[40px] h-[40px] rounded-xl bg-[#06111A] border border-[var(--border-color)] flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
            <img
              src={logoUrl || '/logo-truck-center.jpeg'}
              alt={workshopName}
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                const parent = e.currentTarget.parentElement;
                if (parent && !parent.querySelector('.fallback-logo')) {
                  const span = document.createElement('span');
                  span.className = 'fallback-logo font-title text-[9px] text-[var(--color-green-bright)] font-bold px-0.5 text-center leading-tight';
                  span.innerText = 'BR101';
                  parent.appendChild(span);
                }
              }}
            />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-title text-title-md text-[var(--text-primary)] truncate">
              {workshopName}
            </span>
            <span className="font-label text-label-md text-[var(--color-blue-bright)]">
              Painel Oficina
            </span>
          </div>
        </div>

        <nav aria-label="Menu principal" className="flex-1 p-gutter-md flex flex-col gap-gutter-xs">
          {navItems.map((item) => {
            const isActive = activeSection === item.key;
            const isFinanceItem = item.key === 'financeiro';
            return (
              <div key={item.key} className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => handleNavClick(item.key)}
                  aria-current={isActive && !isFinanceItem ? 'page' : undefined}
                  aria-expanded={isFinanceItem ? financeExpanded : undefined}
                  className={`w-full text-left flex items-center justify-between gap-gutter-sm min-h-[44px] px-gutter-md py-gutter-sm rounded-lg font-label text-label-lg transition-colors ${
                    isActive
                      ? isFinanceItem
                        ? 'bg-white/10 text-white'
                        : 'bg-[var(--color-blue)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-gutter-md min-w-0">
                    <Icon name={item.icon} className="text-[20px] shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {isFinanceItem && (
                    <Icon
                      name={financeExpanded ? 'expand_more' : 'chevron_right'}
                      className="text-[18px] shrink-0 opacity-85"
                    />
                  )}
                </button>

                {isFinanceItem && financeExpanded && (
                  <div
                    role="group"
                    aria-label="Sub-abas do Financeiro"
                    className="ml-3 pl-3 border-l border-[#1D3549] flex flex-col gap-1 py-0.5"
                  >
                    {visibleFinanceSubItems.map((sub) => {
                      const subActive =
                        activeSection === 'financeiro' && activeFinanceSubTab === sub.key;
                      return (
                        <button
                          key={sub.key}
                          type="button"
                          onClick={() => handleFinanceSubTabClick(sub.key)}
                          aria-current={subActive ? 'page' : undefined}
                          className={`w-full text-left flex items-center gap-2.5 min-h-[36px] px-2.5 py-1.5 rounded-lg font-label text-label-sm transition-colors ${
                            subActive
                              ? 'bg-[#0052CC] text-white'
                              : 'text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Icon name={sub.icon} className="text-[16px] shrink-0" />
                          <span className="leading-snug">{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {canExportBackup && (
            <button
              type="button"
              onClick={onBackupCsv}
              className="w-full text-left flex items-center gap-gutter-md min-h-[44px] px-gutter-md py-gutter-sm rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] font-label text-label-lg transition-colors"
            >
              <Icon name="cloud_download" className="text-[20px] shrink-0" />
              <span>Exportar Backup CSV</span>
            </button>
          )}

          <div className="mt-auto pt-gutter-md border-t border-[var(--border-color)] flex flex-col gap-gutter-xs">
            {currentEmployee && (
              <div className="px-gutter-md py-2 mb-1 rounded-md bg-[#06111A] border border-[#1D3549] flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#0E2B52] text-[#93C5FD] flex items-center justify-center shrink-0">
                  <Icon name="person" className="text-[18px]" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-sm text-[#F4F7F9] truncate">
                    {currentEmployee.nome}
                  </span>
                  <span className="font-body text-[11px] text-[var(--text-secondary)] truncate">
                    {currentEmployee.cargo}
                  </span>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={onGoToPortal}
              className="w-full text-left flex items-center gap-gutter-md min-h-[40px] px-gutter-md py-gutter-xs rounded-md text-[var(--color-blue-bright)] hover:bg-[var(--bg-elevated)] hover:text-white font-label text-label-md transition-colors"
            >
              <Icon name="public" className="text-[18px] shrink-0" />
              <span>Portal do Cliente</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-full text-left flex items-center gap-gutter-md min-h-[40px] px-gutter-md py-gutter-xs rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] font-label text-label-md transition-colors"
            >
              <Icon name="logout" className="text-[18px] shrink-0" />
              <span>Sair</span>
            </button>
          </div>
        </nav>

        <div className="p-gutter-lg border-t border-[var(--border-color)] flex items-center gap-gutter-sm">
          {(() => {
            const isEffectivelyOpen = effectiveWorkshopOpen ?? workshopOpen;
            const outsideHoursWhileEnabled = workshopOpen && !isEffectivelyOpen;
            return (
              <button
                type="button"
                disabled={!canToggleWorkshop}
                onClick={onToggleWorkshopOpen}
                title={
                  canToggleWorkshop
                    ? `Funcionamento restrito das ${operatingHoursLabel}. Clique para alternar abertura manual no Portal do Cliente.`
                    : `Funcionamento das ${operatingHoursLabel}`
                }
                className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border transition-opacity ${
                  canToggleWorkshop ? 'hover:opacity-90 cursor-pointer' : 'cursor-default opacity-85'
                } ${
                  isEffectivelyOpen
                    ? 'bg-[#0D2E1A] text-[var(--color-green-bright)] border-[var(--color-green)]/40'
                    : outsideHoursWhileEnabled
                      ? 'bg-[#3A280A] text-[#FBBF24] border-[#F59E0B]/40'
                      : 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/35'
                }`}
              >
                <Icon
                  name={isEffectivelyOpen ? 'check_circle' : 'schedule'}
                  filled
                  className="text-[14px] shrink-0"
                />
                <span className="font-label text-label-sm">
                  {isEffectivelyOpen
                    ? `Aberta (${operatingHoursLabel})`
                    : outsideHoursWhileEnabled
                      ? `Fechada · ${operatingHoursLabel}`
                      : `Fechada (${operatingHoursLabel})`}
                </span>
              </button>
            );
          })()}
        </div>
      </aside>

      {/* Cabeçalho Mobile */}
      <header className="no-print lg:hidden bg-[var(--bg-surface)] text-[var(--text-primary)] px-page-margin py-gutter-md flex items-center justify-between gap-gutter-md sticky top-0 z-20 border-b border-[var(--border-color)]">
        <div className="flex items-center gap-gutter-md">
          <div className="w-[40px] h-[40px] rounded-xl bg-[#06111A] border border-[var(--border-color)] flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={logoUrl || '/logo-truck-center.jpeg'}
              alt={workshopName}
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                const parent = e.currentTarget.parentElement;
                if (parent && !parent.querySelector('.fallback-logo')) {
                  const span = document.createElement('span');
                  span.className = 'fallback-logo font-title text-[9px] text-[var(--color-green-bright)] font-bold px-0.5 text-center leading-tight';
                  span.innerText = 'BR101';
                  parent.appendChild(span);
                }
              }}
            />
          </div>
          <div className="flex flex-col">
            <span className="font-title text-title-md text-[var(--text-primary)]">
              {workshopName}
            </span>
            <span className="font-label text-label-md text-[var(--color-blue-bright)]">
              {mobileTitle}
            </span>
          </div>
        </div>

        <button
          type="button"
          aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="w-[44px] h-[44px] rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-blue-bright)] transition-colors"
        >
          <Icon name={mobileMenuOpen ? 'close' : 'menu'} className="text-[24px]" />
        </button>
      </header>

      {/* Menu Gaveta Mobile (Hambúrguer) */}
      {mobileMenuOpen && (
        <nav
          aria-label="Menu mobile"
          className="no-print lg:hidden bg-[var(--bg-surface)] text-[var(--text-primary)] px-page-margin pb-gutter-lg pt-gutter-sm border-b border-[var(--border-color)] flex flex-col gap-gutter-xs"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.key;
            const isFinanceItem = item.key === 'financeiro';
            return (
              <div key={item.key} className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => handleNavClick(item.key)}
                  aria-expanded={isFinanceItem ? financeExpanded : undefined}
                  className={`w-full text-left flex items-center justify-between gap-gutter-md min-h-[44px] px-gutter-md py-gutter-sm rounded-lg font-label text-label-lg transition-colors ${
                    isActive
                      ? isFinanceItem
                        ? 'bg-white/10 text-white'
                        : 'bg-[var(--color-blue)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-gutter-md">
                    <Icon name={item.icon} className="text-[20px]" />
                    <span>{item.label}</span>
                  </span>
                  {isFinanceItem && (
                    <Icon
                      name={financeExpanded ? 'expand_more' : 'chevron_right'}
                      className="text-[18px]"
                    />
                  )}
                </button>
                {isFinanceItem && financeExpanded && (
                  <div className="ml-4 pl-3 border-l border-[#1D3549] flex flex-col gap-1 py-0.5">
                    {visibleFinanceSubItems.map((sub) => {
                      const subActive =
                        activeSection === 'financeiro' && activeFinanceSubTab === sub.key;
                      return (
                        <button
                          key={sub.key}
                          type="button"
                          onClick={() => handleFinanceSubTabClick(sub.key)}
                          className={`w-full text-left flex items-center gap-2.5 min-h-[38px] px-3 py-1.5 rounded-lg font-label text-label-sm transition-colors ${
                            subActive
                              ? 'bg-[#0052CC] text-white'
                              : 'text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Icon name={sub.icon} className="text-[16px] shrink-0" />
                          <span>{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {canExportBackup && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onBackupCsv();
              }}
              className="w-full text-left flex items-center gap-gutter-md min-h-[44px] px-gutter-md py-gutter-sm rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] font-label text-label-lg"
            >
              <Icon name="cloud_download" className="text-[20px]" />
              <span>Exportar Backup CSV</span>
            </button>
          )}
          {currentEmployee && (
            <div className="px-gutter-md py-2 rounded-md bg-[#06111A] border border-[#1D3549] flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-[#F4F7F9] truncate">
                {currentEmployee.nome}
              </span>
              <span className="font-body text-[11px] text-[var(--text-secondary)] shrink-0">
                {currentEmployee.cargo}
              </span>
            </div>
          )}
          <div className="pt-gutter-xs border-t border-[var(--border-color)] flex items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onGoToPortal();
              }}
              className="min-h-[40px] px-gutter-md py-gutter-xs rounded-md text-[var(--color-blue-bright)] hover:bg-[var(--bg-elevated)] font-label text-label-md inline-flex items-center gap-gutter-xs"
            >
              <Icon name="public" className="text-[18px]" />
              <span>Portal do Cliente</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] px-gutter-md py-gutter-xs rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] font-label text-label-md inline-flex items-center gap-gutter-xs"
            >
              <Icon name="logout" className="text-[18px]" />
              <span>Sair</span>
            </button>
          </div>
        </nav>
      )}

      {/* Área Principal */}
      <main className="flex-1 min-w-0 px-page-margin lg:px-gutter-xl py-gutter-lg lg:py-gutter-xl pb-[88px] lg:pb-gutter-xl flex flex-col gap-gutter-xl">
        {backupMessage && (
          <div
            role="status"
            className="no-print rounded-lg bg-[#0D2E1A] text-[var(--color-green-bright)] p-gutter-md border border-[var(--color-green)]/40 flex items-center justify-between gap-gutter-sm"
          >
            <div className="flex items-center gap-gutter-sm min-w-0">
              <Icon name="check_circle" filled className="text-[20px] shrink-0" />
              <p className="font-body text-body-md">{backupMessage}</p>
            </div>
            {onClearBackupMessage && (
              <button
                type="button"
                onClick={onClearBackupMessage}
                aria-label="Fechar aviso de backup"
                title="Fechar"
                className="bg-transparent border-0 p-1.5 rounded-md text-[#2CE62C] hover:bg-white/10 inline-flex items-center justify-center shrink-0 transition-colors"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            )}
          </div>
        )}
        {children}
      </main>

      {/* Barra de Navegação Inferior Fixa (Mobile) */}
      <nav
        aria-label="Navegação rápida inferior"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)] text-[var(--text-primary)] border-t border-[var(--border-color)] flex items-center overflow-x-auto px-1 py-gutter-xs"
      >
        {navItems.map((item) => {
          const isActive = activeSection === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNavClick(item.key)}
              className={`flex flex-col items-center justify-center gap-gutter-xs min-h-[52px] min-w-[54px] flex-1 px-1 rounded-md shrink-0 ${
                isActive
                  ? 'bg-[var(--color-blue)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon name={item.icon} className="text-[20px]" />
              <span className="font-label text-[10px] sm:text-label-md leading-tight truncate max-w-full">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
