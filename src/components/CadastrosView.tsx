import React, { useMemo, useState } from 'react';
import { FULL_ADMIN_PERMISSIONS } from '../services/oficinaService';
import {
  AgendaSlot,
  Customer,
  ServiceOrder,
  UserPermissions,
  Vehicle,
} from '../types';
import {
  formatBRL,
  formatDateBR,
  getOsTotals,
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

interface CadastrosViewProps {
  customers: Customer[];
  orders: ServiceOrder[];
  slots: AgendaSlot[];
  permissions?: UserPermissions;
  onUpsertCustomer: (customer: Customer) => Promise<void>;
  onDeleteCustomer: (customerId: string) => Promise<void>;
  onEditOrder: (osId: string) => void;
}

export const CadastrosView: React.FC<CadastrosViewProps> = ({
  customers,
  orders,
  slots,
  permissions = FULL_ADMIN_PERMISSIONS,
  onUpsertCustomer,
  onDeleteCustomer,
  onEditOrder,
}) => {
  const canEdit = permissions.clientes.cadastrarEditar;
  const canDelete = permissions.clientes.excluir;
  const canViewPatio = permissions.patio.visualizar;

  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Cliente Drawer State
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [cliNome, setCliNome] = useState('');
  const [cliWhatsapp, setCliWhatsapp] = useState('');
  const [cliPin, setCliPin] = useState('1234');
  const [cliCpf, setCliCpf] = useState('');
  const [cliVeiculos, setCliVeiculos] = useState<Vehicle[]>([]);
  const [cliWhatsappError, setCliWhatsappError] = useState('');
  const [cliVehicleErrors, setCliVehicleErrors] = useState<
    Record<string, { placa?: string; ano?: string }>
  >({});

  // Histórico Modal State (por Cliente ou Placa específica)
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [historyPlateFilter, setHistoryPlateFilter] = useState<string>('ALL');

  // Exclusão Modal State
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);

  const deleteLinksSummary = useMemo(() => {
    if (!customerToDelete) return { osCount: 0, slotCount: 0 };
    const phoneDigits = normalizeDigits(customerToDelete.whatsapp);
    const plates = new Set(customerToDelete.veiculos.map((v) => normalizePlate(v.placa)).filter(Boolean));
    const nameLower = customerToDelete.nome.trim().toLowerCase();

    const osCount = orders.filter(
      (o) =>
        (phoneDigits && normalizeDigits(o.whatsapp) === phoneDigits) ||
        plates.has(normalizePlate(o.placa)) ||
        o.cliente.trim().toLowerCase() === nameLower
    ).length;

    const slotCount = slots.filter(
      (s) =>
        s.status === 'ocupado' &&
        ((phoneDigits && normalizeDigits(s.whatsapp || '') === phoneDigits) ||
          plates.has(normalizePlate(s.placa || '')) ||
          (s.cliente || '').trim().toLowerCase() === nameLower)
    ).length;

    return { osCount, slotCount };
  }, [customerToDelete, orders, slots]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    const qDigits = searchQuery.replace(/\D/g, '');
    const qPlate = normalizePlateForDB(q);
    if (!q) return customers;
    return customers.filter((c) => {
      const plates = c.veiculos.map((v) => `${v.placa} ${displayPlateBR(v.placa)} ${v.modelo}`).join(' ').toUpperCase();
      const hay = `${c.nome} ${c.whatsapp} ${c.cpfCnpj || ''} ${plates}`.toUpperCase();
      const plateMatch =
        qPlate.length >= 2 &&
        c.veiculos.some((v) => normalizePlateForDB(v.placa).includes(qPlate));
      return (
        hay.includes(q) ||
        plateMatch ||
        (qDigits !== '' && c.whatsapp.replace(/\D/g, '').includes(qDigits))
      );
    });
  }, [customers, searchQuery]);

  const openCustomerDrawer = (customer?: Customer) => {
    if (!canEdit) return;
    setCliWhatsappError('');
    setCliVehicleErrors({});
    if (customer) {
      setEditingCustomerId(customer.id);
      setCliNome(customer.nome);
      setCliWhatsapp(formatPhoneBR(customer.whatsapp));
      setCliPin(customer.pin || '1234');
      setCliCpf(customer.cpfCnpj || '');
      setCliVeiculos(
        customer.veiculos.map((v) => ({
          ...v,
          placa: formatPlateBR(v.placa),
          ano: v.ano && v.ano !== '-' ? formatVehicleYear(v.ano) : '',
        }))
      );
    } else {
      setEditingCustomerId(null);
      setCliNome('');
      setCliWhatsapp('');
      setCliPin(String(Math.floor(1000 + Math.random() * 9000)));
      setCliCpf('');
      setCliVeiculos([
        { id: `v-${Date.now()}`, placa: '', modelo: '', ano: '2022', cor: '' },
      ]);
    }
    setDrawerOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setCliWhatsappError('');
    setCliVehicleErrors({});

    let hasError = false;
    if (!isValidPhoneBR(cliWhatsapp)) {
      setCliWhatsappError(PHONE_ERROR_MESSAGE);
      hasError = true;
    }

    const vErrors: Record<string, { placa?: string; ano?: string }> = {};
    cliVeiculos.forEach((v) => {
      const hasAny = Boolean(v.placa.trim() || v.modelo.trim());
      if (!hasAny) return;
      if (!isValidPlateBR(v.placa)) {
        vErrors[v.id] = { ...(vErrors[v.id] || {}), placa: PLATE_ERROR_MESSAGE };
        hasError = true;
      }
      if (!isValidVehicleYear(v.ano)) {
        vErrors[v.id] = { ...(vErrors[v.id] || {}), ano: YEAR_ERROR_MESSAGE };
        hasError = true;
      }
    });
    if (Object.keys(vErrors).length > 0) {
      setCliVehicleErrors(vErrors);
    }
    if (hasError || !cliNome.trim()) return;

    const cleanPin = cliPin.replace(/\D/g, '').slice(0, 4).padEnd(4, '0');
    const validVehicles = cliVeiculos
      .filter((v) => v.placa.trim() || v.modelo.trim())
      .map((v) => ({
        ...v,
        placa: normalizePlateForDB(v.placa),
        modelo: normalizeVehicleModel(v.modelo),
        ano: v.ano.trim() || '-',
      }));

    await onUpsertCustomer({
      id: editingCustomerId || `cli-${Date.now()}`,
      nome: cliNome.trim(),
      whatsapp: formatPhoneBR(cliWhatsapp),
      pin: cleanPin,
      cpfCnpj: cliCpf.trim() || undefined,
      ultimaVisita: formatDateBR(getTodaySP()),
      veiculos: validVehicles,
    });
    setDrawerOpen(false);
    setFeedback(
      editingCustomerId
        ? 'Cadastro atualizado e propagado para as OS e agendamentos vinculados.'
        : 'Cliente e veículo(s) cadastrados com sucesso.'
    );
  };

  const openHistoryModal = (customer: Customer, plateFilter = 'ALL') => {
    setHistoryCustomer(customer);
    setHistoryPlateFilter(plateFilter);
  };

  const customerHistoryOrders = useMemo(() => {
    if (!historyCustomer) return [];
    const customerPlates = new Set(historyCustomer.veiculos.map((v) => normalizePlate(v.placa)));
    const customerPhone = historyCustomer.whatsapp.replace(/\D/g, '');
    return orders.filter((o) => {
      if (historyPlateFilter !== 'ALL') {
        return normalizePlate(o.placa) === normalizePlate(historyPlateFilter);
      }
      return (
        customerPlates.has(normalizePlate(o.placa)) ||
        (customerPhone && o.whatsapp.replace(/\D/g, '') === customerPhone) ||
        o.cliente.toLowerCase() === historyCustomer.nome.toLowerCase()
      );
    });
  }, [historyCustomer, historyPlateFilter, orders]);

  return (
    <>
      <section aria-label="Clientes e veículos" className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-[var(--text-primary)]">
            Clientes &amp; Veículos
          </h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Gerencie sua base de clientes, veículos vinculados e histórico de ordens de serviço.
          </p>
        </div>

        <div className="w-full flex flex-col gap-gutter-lg">
          {feedback && (
            <div
              role="status"
              className="rounded-lg bg-[#0D2E1A] text-[var(--color-green-bright)] p-gutter-md border border-[var(--color-green)]/40 flex items-center justify-between gap-gutter-sm"
            >
              <div className="flex items-center gap-gutter-sm">
                <Icon name="check_circle" filled className="text-[20px] shrink-0" />
                <p className="font-body text-body-md">{feedback}</p>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="font-label text-label-md underline"
              >
                Fechar
              </button>
            </div>
          )}

          <div className="flex flex-col gap-gutter-lg">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
                <label className="relative flex items-center w-full lg:max-w-md">
                  <span className="sr-only">Buscar por Nome, WhatsApp ou Placa</span>
                  <Icon
                    name="search"
                    className="text-[20px] text-[var(--text-secondary)] absolute left-gutter-md pointer-events-none"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por Nome, WhatsApp ou Placa..."
                    className="w-full min-h-[48px] pl-10 pr-gutter-md py-gutter-sm rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/80 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
                  />
                </label>

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openCustomerDrawer()}
                    className="inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded-lg bg-[var(--color-green)] text-[#041508] font-medium font-label text-label-lg hover:bg-[var(--color-green-hover)] transition-colors shrink-0"
                  >
                    <Icon name="person_add" className="text-[20px]" />
                    <span>Novo Cliente / Veículo</span>
                  </button>
                )}
              </div>

              <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
                {/* Tabela Desktop */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                        <th className="py-gutter-sm pr-gutter-md font-label text-label-md">
                          Cliente
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          WhatsApp / PIN
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Veículo(s) (clique na placa para histórico)
                        </th>
                        <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                          Última visita
                        </th>
                        <th className="py-gutter-sm pl-gutter-md font-label text-label-md text-right">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)]">
                      {filteredCustomers.map((c) => (
                        <tr key={c.id} className="hover:bg-[var(--bg-elevated)]/60 transition-colors">
                          <td className="py-gutter-md pr-gutter-md">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-title text-title-md text-[var(--text-primary)]">
                                {c.nome}
                              </span>
                              {c.cpfCnpj && (
                                <span className="font-mono text-label-sm text-[var(--text-secondary)]">
                                  CPF/CNPJ: {c.cpfCnpj}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-gutter-md px-gutter-md">
                            <div className="flex flex-col gap-gutter-xs">
                              <span className="font-mono text-mono-md text-[var(--text-secondary)] tabular-nums">
                                {c.whatsapp}
                              </span>
                              <span className="font-mono text-label-sm text-[var(--color-green-bright)]">
                                PIN: {c.pin}
                              </span>
                            </div>
                          </td>
                          <td className="py-gutter-md px-gutter-md">
                            <div className="flex flex-col gap-gutter-xs items-start">
                              {c.veiculos.map((v) => (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => openHistoryModal(c, v.placa)}
                                  className="text-left inline-flex items-center gap-gutter-xs font-body text-body-md text-[var(--text-primary)] hover:text-[var(--color-green-bright)] transition-colors"
                                >
                                  <span className="font-mono text-mono-md px-gutter-xs py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)]">
                                    {displayPlateBR(v.placa)}
                                  </span>
                                  <span>
                                    {v.modelo} {v.ano}{' '}
                                    {v.cor && v.cor !== '-' ? `(${v.cor})` : ''}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="py-gutter-md px-gutter-md font-mono text-mono-md text-[var(--text-secondary)] tabular-nums">
                            {c.ultimaVisita}
                          </td>
                          <td className="py-gutter-md pl-gutter-md text-right">
                            <div className="inline-flex items-center gap-1">
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openCustomerDrawer(c)}
                                  className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-md transition-colors"
                                >
                                  Editar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openHistoryModal(c, 'ALL')}
                                className="bg-transparent border-0 px-2 py-1 rounded-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 font-label text-label-md transition-colors"
                              >
                                Ver Histórico de OS
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  aria-label={`Excluir ${c.nome}`}
                                  title="Excluir cliente"
                                  onClick={() => setCustomerToDelete(c)}
                                  className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 transition-colors inline-flex items-center justify-center"
                                >
                                  <Icon name="delete" className="text-[18px]" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Cards Mobile */}
                <div className="lg:hidden flex flex-col gap-gutter-md">
                  {filteredCustomers.map((c) => (
                    <article
                      key={c.id}
                      className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-gutter-md"
                    >
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <div className="flex flex-col gap-gutter-xs">
                          <h3 className="font-title text-title-md text-[var(--text-primary)]">
                            {c.nome}
                          </h3>
                          <span className="font-mono text-mono-md text-[var(--text-secondary)] tabular-nums">
                            {c.whatsapp} · PIN {c.pin}
                          </span>
                          {c.cpfCnpj && (
                            <span className="font-mono text-label-sm text-[var(--text-secondary)]">
                              CPF/CNPJ: {c.cpfCnpj}
                            </span>
                          )}
                        </div>
                        <span className="font-label text-label-md text-[var(--text-secondary)]">
                          Visita: {c.ultimaVisita}
                        </span>
                      </div>
                      <div className="flex flex-col gap-gutter-xs pt-gutter-xs border-t border-[var(--border-color)] items-start">
                        {c.veiculos.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => openHistoryModal(c, v.placa)}
                            className="text-left font-body text-body-md text-[var(--text-primary)] hover:text-[var(--color-green-bright)]"
                          >
                            <span className="font-mono text-mono-md">{v.placa}</span> • {v.modelo}{' '}
                            {v.ano} {v.cor && v.cor !== '-' ? `(${v.cor})` : ''}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-gutter-xs border-t border-[var(--border-color)]">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openCustomerDrawer(c)}
                            className="bg-transparent border-0 px-2.5 py-1.5 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-md transition-colors"
                          >
                            Editar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openHistoryModal(c, 'ALL')}
                          className="bg-transparent border-0 px-2.5 py-1.5 rounded-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 font-label text-label-md transition-colors"
                        >
                          Histórico
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setCustomerToDelete(c)}
                            className="bg-transparent border-0 px-2.5 py-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 font-label text-label-md transition-colors"
                          >
                            Excluir
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </article>
          </div>
        </div>
      </section>

      {/* Modal Centralizado: Novo / Editar Cliente / Veículo */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cliente-drawer-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin md:p-gutter-xl flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] max-h-[90vh] overflow-y-auto p-gutter-xl shadow-xl flex flex-col gap-gutter-lg my-auto">
            <header className="flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-[var(--border-color)]">
              <h2
                id="cliente-drawer-title"
                className="font-headline text-headline-md text-[var(--text-primary)]"
              >
                {editingCustomerId ? 'Editar Cliente / Veículo' : 'Novo Cliente / Veículo'}
              </h2>
              <button
                type="button"
                aria-label="Fechar formulário"
                onClick={() => setDrawerOpen(false)}
                className="w-[44px] h-[44px] rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <form onSubmit={handleSaveCustomer} className="flex flex-col gap-gutter-md" noValidate>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  Nome Completo
                </span>
                <input
                  type="text"
                  required
                  value={cliNome}
                  onChange={(e) => setCliNome(e.target.value)}
                  placeholder="Ex.: Rafael Mendes"
                  className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-[var(--text-primary)]">WhatsApp</span>
                  <input
                    type="tel"
                    required
                    inputMode="numeric"
                    maxLength={15}
                    value={cliWhatsapp}
                    onChange={(e) => {
                      setCliWhatsapp(formatPhoneBR(e.target.value));
                      if (cliWhatsappError) setCliWhatsappError('');
                    }}
                    placeholder={PHONE_PLACEHOLDER}
                    className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:outline-none ${
                      cliWhatsappError
                        ? 'border-light-error focus:border-light-error'
                        : 'border-[var(--border-color)] focus:border-[var(--color-green)]'
                    }`}
                  />
                  {cliWhatsappError && (
                    <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                      {cliWhatsappError}
                    </span>
                  )}
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    PIN de Acesso (4 dígitos)
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    inputMode="numeric"
                    value={cliPin}
                    onChange={(e) => setCliPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4829"
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  CPF / CNPJ (opcional)
                </span>
                <input
                  type="text"
                  value={cliCpf}
                  onChange={(e) => setCliCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                />
              </label>

              <div className="flex flex-col gap-gutter-md pt-gutter-sm border-t border-[var(--border-color)]">
                {cliVeiculos.map((v, idx) => (
                  <div
                    key={v.id}
                    className="rounded-md bg-[var(--bg-primary)] p-gutter-md border border-[var(--border-color)] flex flex-col gap-gutter-sm"
                  >
                    <div className="flex items-center justify-between">
                      <strong className="font-label text-label-md text-[var(--text-primary)]">
                        Veículo {idx + 1}
                      </strong>
                      {cliVeiculos.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCliVeiculos((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="font-label text-label-md text-[#FCA5A5] hover:underline"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-[var(--text-primary)]">
                        Placa (Mercosul / Antiga)
                      </span>
                      <input
                        type="text"
                        required
                        maxLength={8}
                        value={v.placa}
                        onChange={(e) => {
                          const formatted = formatPlateBR(e.target.value);
                          setCliVeiculos((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, placa: formatted } : item))
                          );
                          if (cliVehicleErrors[v.id]?.placa) {
                            setCliVehicleErrors((prev) => ({
                              ...prev,
                              [v.id]: { ...prev[v.id], placa: undefined },
                            }));
                          }
                        }}
                        placeholder={PLATE_PLACEHOLDER}
                        className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md border font-mono text-mono-md uppercase bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none ${
                          cliVehicleErrors[v.id]?.placa
                            ? 'border-light-error focus:border-light-error'
                            : 'border-[var(--border-color)] focus:border-[var(--color-green)]'
                        }`}
                      />
                      {cliVehicleErrors[v.id]?.placa && (
                        <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                          {cliVehicleErrors[v.id]?.placa}
                        </span>
                      )}
                    </label>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-[var(--text-primary)]">
                        Marca / Modelo
                      </span>
                      <input
                        type="text"
                        required
                        value={v.modelo}
                        onChange={(e) =>
                          setCliVeiculos((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, modelo: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Ex.: Scania R450"
                        className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md border border-[var(--border-color)] font-body text-body-md bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--color-green)] focus:outline-none"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-gutter-sm">
                      <label className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-md text-[var(--text-primary)]">Ano</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={9}
                          value={v.ano}
                          onChange={(e) => {
                            const formatted = formatVehicleYear(e.target.value);
                            setCliVeiculos((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, ano: formatted } : item
                              )
                            );
                            if (cliVehicleErrors[v.id]?.ano) {
                              setCliVehicleErrors((prev) => ({
                                ...prev,
                                [v.id]: { ...prev[v.id], ano: undefined },
                              }));
                            }
                          }}
                          placeholder={YEAR_PLACEHOLDER}
                          className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md border font-mono text-mono-md bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none ${
                            cliVehicleErrors[v.id]?.ano
                              ? 'border-light-error focus:border-light-error'
                              : 'border-[var(--border-color)] focus:border-[var(--color-green)]'
                          }`}
                        />
                        {cliVehicleErrors[v.id]?.ano && (
                          <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                            {cliVehicleErrors[v.id]?.ano}
                          </span>
                        )}
                      </label>
                      <label className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-md text-[var(--text-primary)]">Cor</span>
                        <input
                          type="text"
                          value={v.cor}
                          onChange={(e) =>
                            setCliVeiculos((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, cor: e.target.value } : item
                              )
                            )
                          }
                          placeholder="Branco"
                          className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md border border-[var(--border-color)] font-body text-body-md bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--color-green)] focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  setCliVeiculos((prev) => [
                    ...prev,
                    { id: `v-${Date.now()}`, placa: '', modelo: '', ano: '2022', cor: '' },
                  ])
                }
                className="min-h-[44px] px-gutter-md py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md flex items-center justify-center gap-gutter-xs transition-colors"
              >
                <Icon name="add" className="text-[18px] text-blue-400" />
                <span>Vincular outro veículo</span>
              </button>

              <button
                type="submit"
                className="min-h-[48px] px-gutter-xl py-gutter-md rounded-lg bg-[var(--color-green)] text-[#041508] font-medium font-label text-label-lg hover:bg-[var(--color-green-hover)] mt-gutter-sm transition-colors"
              >
                Salvar Cadastro
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Histórico de OS por Placa / Cliente */}
      {historyCustomer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-gutter-md flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHistoryCustomer(null);
          }}
        >
          <div className="w-full max-w-xl rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] p-gutter-xl shadow-xl flex flex-col gap-gutter-lg my-auto">
            <header className="flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-[var(--border-color)]">
              <div className="flex flex-col">
                <h2
                  id="history-modal-title"
                  className="font-headline text-headline-md text-[var(--text-primary)]"
                >
                  Histórico de OS — {historyCustomer.nome}
                </h2>
                <span className="font-body text-body-md text-[var(--text-secondary)]">
                  {historyCustomer.whatsapp} · PIN {historyCustomer.pin}
                </span>
              </div>
              <button
                type="button"
                aria-label="Fechar histórico"
                onClick={() => setHistoryCustomer(null)}
                className="w-[44px] h-[44px] rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            {historyCustomer.veiculos.length > 0 && (
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={() => setHistoryPlateFilter('ALL')}
                  className={`min-h-[36px] px-gutter-md py-gutter-xs rounded-md font-label text-label-md ${
                    historyPlateFilter === 'ALL'
                      ? 'bg-[var(--color-blue)] text-white'
                      : 'bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Todas as placas
                </button>
                {historyCustomer.veiculos.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setHistoryPlateFilter(v.placa)}
                    className={`min-h-[36px] px-gutter-md py-gutter-xs rounded-md font-mono text-mono-md ${
                      normalizePlate(historyPlateFilter) === normalizePlate(v.placa)
                        ? 'bg-[var(--color-blue)] text-white'
                        : 'bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {displayPlateBR(v.placa)}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-gutter-md">
              {customerHistoryOrders.length === 0 ? (
                <p className="font-body text-body-md text-[var(--text-secondary)] py-gutter-lg text-center">
                  Nenhuma Ordem de Serviço registrada para este filtro até o momento.
                </p>
              ) : (
                customerHistoryOrders.map((os) => {
                  const { totalGeral } = getOsTotals(os.pecas, os.mao);
                  return (
                    <div
                      key={os.id}
                      className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                    >
                      <div className="flex flex-col gap-gutter-xs">
                        <div className="flex items-center gap-gutter-sm">
                          <span className="font-mono text-mono-md text-[var(--color-blue-bright)]">
                            OS #{os.number}
                          </span>
                          <span className="font-mono text-mono-md text-[var(--text-primary)]">
                            {displayPlateBR(os.placa)}
                          </span>
                          <span className="font-body text-body-md text-[var(--text-secondary)]">
                            {formatDateBR(os.dataEntrada)}
                          </span>
                        </div>
                        <p className="font-body text-body-md text-[var(--text-primary)]">
                          {os.modelo} — {os.descricao}
                        </p>
                        <span className="font-label text-label-md text-[var(--text-secondary)]">
                          Status: {os.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-gutter-md shrink-0">
                        <span className="font-mono text-mono-md text-[var(--color-green-bright)] tabular-nums">
                          {formatBRL(totalGeral)}
                        </span>
                        {canViewPatio && (
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryCustomer(null);
                              onEditOrder(os.id);
                            }}
                            className="min-h-[38px] px-gutter-md py-gutter-xs rounded-md bg-[var(--color-blue)] text-white font-label text-label-md hover:bg-[var(--color-blue-hover)]"
                          >
                            Abrir OS
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Exclusão do Cliente */}
      {customerToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-customer-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-gutter-md flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCustomerToDelete(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] p-gutter-xl shadow-xl flex flex-col gap-gutter-lg my-auto">
            <header className="flex items-center gap-gutter-sm pb-gutter-md border-b border-[var(--border-color)]">
              <Icon name="warning" className="text-[22px] text-[#FCA5A5]" />
              <h2
                id="delete-customer-modal-title"
                className="font-headline text-headline-md text-[var(--text-primary)]"
              >
                Excluir Cliente
              </h2>
            </header>

            <div className="flex flex-col gap-gutter-sm">
              <p className="font-body text-body-md text-[var(--text-secondary)]">
                Deseja realmente remover <strong className="text-[var(--text-primary)]">{customerToDelete.nome}</strong> da base de clientes?
              </p>

              {(deleteLinksSummary.osCount > 0 || deleteLinksSummary.slotCount > 0) && (
                <div className="rounded-md bg-[#3A280A] border border-[#F59E0B]/40 p-gutter-md flex items-start gap-gutter-sm">
                  <Icon name="report_problem" className="text-[20px] text-[#FBBF24] shrink-0 mt-0.5" />
                  <p className="font-body text-body-md text-[#FBBF24]">
                    Atenção: este cliente possui{' '}
                    <strong>{deleteLinksSummary.osCount} OS</strong> e{' '}
                    <strong>{deleteLinksSummary.slotCount} agendamento(s)</strong> vinculado(s). As OS e agendamentos existentes permanecerão preservados no histórico.
                  </p>
                </div>
              )}
            </div>

            <footer className="pt-gutter-md border-t border-[var(--border-color)] flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setCustomerToDelete(null)}
                className="min-h-[44px] px-gutter-lg py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targetName = customerToDelete.nome;
                  await onDeleteCustomer(customerToDelete.id);
                  setCustomerToDelete(null);
                  setFeedback(`Cliente "${targetName}" excluído da base.`);
                }}
                className="min-h-[44px] px-gutter-xl py-gutter-sm rounded-lg bg-[#B91C1C] text-white font-medium font-label text-label-lg hover:bg-[#991B1B] transition-colors"
              >
                Confirmar Exclusão
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
};
