import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_PAYMENT_METHODS,
  FULL_ADMIN_PERMISSIONS,
  getOsChecklistProgress,
  getOsWorkflowStepIndex,
  OS_WORKFLOW_STEPS,
} from '../services/oficinaService';
import {
  CashierSettlementOptions,
  CatalogService,
  FinancialTransaction,
  OsBudgetItem,
  OsStage,
  PaymentMethod,
  ServiceOrder,
  UserPermissions,
  WorkshopSettings,
} from '../types';
import { formatBRL, formatDateBR, getOsTotals, getTodaySP, normalizeDigits } from '../utils/format';
import {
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
import { CashierSettleModal } from './CashierSettleModal';
import { Icon } from './Icon';

interface EditOsViewProps {
  order: ServiceOrder;
  settings: WorkshopSettings;
  services: CatalogService[];
  transactions: FinancialTransaction[];
  paymentMethods?: PaymentMethod[];
  onBack: () => void;
  onSave: (updated: ServiceOrder) => Promise<void>;
  onUpdateStage?: (osId: string, nextStatus: OsStage) => Promise<void>;
  onToggleChecklistItem?: (
    osId: string,
    itemId: string,
    concluido?: boolean
  ) => Promise<void>;
  onSaveSuccess?: () => void;
  onDelete?: (osId: string) => Promise<void>;
  onLaunchCashier: (
    order: ServiceOrder,
    formaPagamento: string,
    statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar',
    options?: Omit<CashierSettlementOptions, 'formaPagamento' | 'statusPagamento'>
  ) => Promise<'created' | 'updated'>;
  onPrintReceipt: (order: ServiceOrder) => void;
  permissions?: UserPermissions;
}

const STATUS_BADGE_STYLE: Record<OsStage, string> = {
  'Aguardando Avaliação':
    'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-color)]',
  'Orçamento Pendente': 'bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/35',
  Aprovado: 'bg-[#0E2B52] text-[#93C5FD] border border-[var(--color-blue-bright)]/50',
  'Em Execução': 'bg-[var(--color-blue)] text-white border border-[var(--color-blue-bright)]/60',
  'Aguardando Peça':
    'bg-[#0E2B52] text-[#93C5FD] border border-[var(--color-blue-bright)]/40',
  Pronto: 'bg-[var(--color-green)] text-[#041508]',
  Entregue: 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border-color)]',
};

export const EditOsView: React.FC<EditOsViewProps> = ({
  order,
  settings,
  services,
  transactions,
  paymentMethods = DEFAULT_PAYMENT_METHODS,
  onBack,
  onSave,
  onUpdateStage,
  onToggleChecklistItem,
  onSaveSuccess,
  onDelete,
  onLaunchCashier,
  onPrintReceipt,
  permissions = FULL_ADMIN_PERMISSIONS,
}) => {
  const canEdit = permissions.patio.editarOs;
  const canDelete = permissions.patio.excluirOs && Boolean(onDelete);
  const canCashier = permissions.financeiro.contasReceber;

  const activePaymentMethods = useMemo(() => {
    const active = paymentMethods.filter((pm) => pm.ativo);
    return active.length > 0 ? active : DEFAULT_PAYMENT_METHODS;
  }, [paymentMethods]);

  const [draft, setDraft] = useState<ServiceOrder>({
    ...order,
    placa: formatPlateBR(order.placa),
    whatsapp: formatPhoneBR(order.whatsapp),
    ano: order.ano && order.ano !== '-' ? formatVehicleYear(order.ano) : '',
  });
  const [plateError, setPlateError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [yearError, setYearError] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [selectedCatalogServiceId, setSelectedCatalogServiceId] = useState<string>(
    services[0]?.id || ''
  );

  // Mini-modal de lançamento / atualização no Caixa
  const [cashierModalOpen, setCashierModalOpen] = useState(false);

  useEffect(() => {
    setDraft({
      ...order,
      placa: formatPlateBR(order.placa),
      whatsapp: formatPhoneBR(order.whatsapp),
      ano: order.ano && order.ano !== '-' ? formatVehicleYear(order.ano) : '',
    });
    setPlateError('');
    setPhoneError('');
    setYearError('');
  }, [order]);

  useEffect(() => {
    if (!selectedCatalogServiceId && services.length > 0) {
      setSelectedCatalogServiceId(services[0].id);
    }
  }, [services, selectedCatalogServiceId]);

  const { totalPecas, totalMao, totalGeral } = getOsTotals(draft.pecas, draft.mao);

  const linkedCashierTx = useMemo(
    () =>
      transactions.find(
        (t) => !t.estornado && t.osNumero === draft.number && t.tipo === 'Receita'
      ) || null,
    [transactions, draft.number]
  );

  const isInCashier = Boolean(linkedCashierTx);
  const hasCashierDivergence = Boolean(
    linkedCashierTx &&
      (Math.abs((linkedCashierTx.valorBruto ?? linkedCashierTx.valor) - totalGeral) > 0.009 ||
        linkedCashierTx.descricao !== `OS #${draft.number} — ${draft.modelo} (${draft.descricao})`)
  );

  const whatsappUrl = useMemo(() => {
    const digits = normalizeDigits(draft.whatsapp);
    const waPhone = digits.startsWith('55') ? digits : `55${digits}`;
    const isReady = draft.status === 'Pronto' || draft.status === 'Entregue';
    const message = isReady
      ? `Olá ${draft.cliente}! Seu veículo *${draft.modelo}* (${draft.placa}) referente à OS #${draft.number} está *${draft.status}* na ${settings.nome}.\nValor total: *${formatBRL(totalGeral)}*.\n${draft.notaProgresso ? `Obs.: ${draft.notaProgresso}` : ''}`
      : `Olá ${draft.cliente}! Segue o orçamento/atualização da OS #${draft.number} (${draft.modelo} - ${draft.placa}) na ${settings.nome}:\nStatus: *${draft.status}*\nPrevisão: ${formatDateBR(draft.previsaoEntrega)}\nPeças: ${formatBRL(totalPecas)}\nMão de Obra: ${formatBRL(totalMao)}\n*Total Geral: ${formatBRL(totalGeral)}*\n${draft.notaProgresso ? `Obs.: ${draft.notaProgresso}` : ''}`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
  }, [draft, settings.nome, totalPecas, totalMao, totalGeral]);

  const updateItem = (
    section: 'pecas' | 'mao',
    idx: number,
    field: keyof OsBudgetItem,
    value: string | number
  ) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const list = [...prev[section]];
      list[idx] = {
        ...list[idx],
        [field]: field === 'desc' ? String(value) : Math.max(0, Number(value) || 0),
      };
      return { ...prev, [section]: list };
    });
  };

  const addItem = (section: 'pecas' | 'mao') => {
    if (!canEdit) return;
    setDraft((prev) => ({
      ...prev,
      [section]: [
        ...prev[section],
        {
          id: `${section}-${Date.now()}`,
          desc: section === 'pecas' ? 'Novo item de peça' : 'Novo serviço de mão de obra',
          qtd: 1,
          unit: section === 'pecas' ? 100 : 0,
          ...(section === 'mao' ? { concluido: false } : {}),
        },
      ],
    }));
  };

  const addCatalogLaborItem = () => {
    if (!canEdit) return;
    const srv = services.find((s) => s.id === selectedCatalogServiceId);
    if (!srv) return;
    setDraft((prev) => ({
      ...prev,
      mao: [
        ...prev.mao,
        {
          id: `mao-${Date.now()}`,
          desc: srv.nome,
          qtd: 1,
          unit: srv.precoSugerido,
          concluido: false,
        },
      ],
    }));
  };

  const removeItem = (section: 'pecas' | 'mao', idx: number) => {
    if (!canEdit) return;
    setDraft((prev) => ({
      ...prev,
      [section]: prev[section].filter((_, i) => i !== idx),
    }));
  };

  const handleSelectWorkflowStage = async (nextStatus: OsStage, label: string) => {
    if (!canEdit) return;
    const nextDataEntrega =
      nextStatus === 'Entregue' ? draft.dataEntrega || getTodaySP() : undefined;
    const nextOrder: ServiceOrder = {
      ...draft,
      status: nextStatus,
      dataEntrega: nextDataEntrega,
      lancadoNoCaixa: isInCashier,
    };
    const isDirty = JSON.stringify(draft) !== JSON.stringify(order);
    setDraft(nextOrder);
    if (!isDirty && onUpdateStage) {
      await onUpdateStage(draft.id, nextStatus);
    } else {
      await onSave(nextOrder);
    }
    setFeedback(`Etapa da OS atualizada para "${label}".`);
  };

  const handleToggleChecklist = async (idx: number) => {
    if (!canEdit) return;
    const target = draft.mao[idx];
    if (!target) return;
    const nextChecked = !target.concluido;
    const nextMao = draft.mao.map((item, i) =>
      i === idx ? { ...item, concluido: nextChecked } : item
    );
    const nextOrder: ServiceOrder = {
      ...draft,
      mao: nextMao,
      lancadoNoCaixa: isInCashier,
    };
    const isDirty = JSON.stringify(draft) !== JSON.stringify(order);
    const itemExistsInStore = order.mao.some((m) => m.id === target.id);
    setDraft(nextOrder);
    if (!isDirty && itemExistsInStore && onToggleChecklistItem) {
      await onToggleChecklistItem(draft.id, target.id, nextChecked);
    } else {
      await onSave(nextOrder);
    }
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setPlateError('');
    setPhoneError('');
    setYearError('');

    let hasError = false;
    if (!isValidPlateBR(draft.placa)) {
      setPlateError(PLATE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidPhoneBR(draft.whatsapp)) {
      setPhoneError(PHONE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidVehicleYear(draft.ano)) {
      setYearError(YEAR_ERROR_MESSAGE);
      hasError = true;
    }
    if (hasError) return;

    const syncedDraft: ServiceOrder = {
      ...draft,
      placa: normalizePlateForDB(draft.placa),
      modelo: normalizeVehicleModel(draft.modelo),
      whatsapp: formatPhoneBR(draft.whatsapp),
      ano: draft.ano.trim() || '-',
      lancadoNoCaixa: isInCashier,
    };
    await onSave(syncedDraft);
    if (onSaveSuccess) {
      onSaveSuccess();
    } else {
      setFeedback('Alterações salvas');
    }
  };

  const openCashierModal = () => {
    if (!canCashier) return;
    setCashierModalOpen(true);
  };

  const checklistProgress = useMemo(
    () => getOsChecklistProgress({ mao: draft.mao }),
    [draft.mao]
  );

  const renderItemSection = (
    sectionKey: 'pecas' | 'mao',
    title: string,
    iconName: string,
    items: OsBudgetItem[]
  ) => (
    <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
      <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-[var(--border-color)]">
        <div className="flex items-center gap-gutter-sm">
          <Icon name={iconName} className="text-[20px] text-[var(--color-blue-bright)]" />
          <h3 className="font-title text-title-md text-[var(--text-primary)]">{title}</h3>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {sectionKey === 'mao' && services.length > 0 && (
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <select
                  aria-label="Selecionar serviço do catálogo"
                  value={selectedCatalogServiceId}
                  onChange={(e) => setSelectedCatalogServiceId(e.target.value)}
                  className="min-h-[44px] max-w-[260px] px-gutter-sm py-gutter-xs rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                >
                  {services.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.nome} ({formatBRL(srv.precoSugerido)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={addCatalogLaborItem}
                  className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors"
                >
                  <Icon name="playlist_add" className="text-[18px] text-[#18B818]" />
                  <span>Adicionar do Catálogo</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => addItem(sectionKey)}
              className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors"
            >
              <Icon name="add" className="text-[18px] text-blue-400" />
              <span>{sectionKey === 'mao' ? 'Adicionar Manual' : 'Adicionar Item'}</span>
            </button>
          </div>
        )}
      </header>

      {sectionKey === 'mao' && (
        <div className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] px-gutter-md py-gutter-sm flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-label text-label-md text-[var(--text-primary)]">
              <Icon
                name="task_alt"
                className={`text-[17px] ${
                  checklistProgress.total > 0 &&
                  checklistProgress.completed === checklistProgress.total
                    ? 'text-[#2CE62C]'
                    : 'text-[#93C5FD]'
                }`}
              />
              <span>
                {checklistProgress.total === 0
                  ? 'Nenhum serviço lançado para checklist'
                  : `${checklistProgress.completed} de ${checklistProgress.total} serviço${
                      checklistProgress.total === 1 ? '' : 's'
                    } concluído${checklistProgress.completed === 1 ? '' : 's'} · ${checklistProgress.percent}%`}
              </span>
            </span>
            {checklistProgress.total > 0 && (
              <span className="font-mono text-label-sm text-[var(--text-secondary)] tabular-nums">
                {checklistProgress.completed}/{checklistProgress.total}
              </span>
            )}
          </div>
          {checklistProgress.total > 0 && (
            <div className="w-full h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden border border-[var(--border-color)]">
              <div
                className="h-full bg-[#18B818] transition-all duration-300"
                style={{ width: `${checklistProgress.percent}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Tabela Desktop */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
              {sectionKey === 'mao' && (
                <th className="py-gutter-sm pr-gutter-sm font-label text-label-md w-24 text-center">
                  Concluída
                </th>
              )}
              <th className="py-gutter-sm pr-gutter-md font-label text-label-md">Descrição</th>
              <th className="py-gutter-sm px-gutter-md font-label text-label-md w-24">Qtd</th>
              <th className="py-gutter-sm px-gutter-md font-label text-label-md w-40">
                Valor Unitário
              </th>
              <th className="py-gutter-sm px-gutter-md font-label text-label-md text-right w-36">
                Subtotal
              </th>
              <th className="py-gutter-sm pl-gutter-sm font-label text-label-md w-12">
                <span className="sr-only">Remover</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-color)]">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={sectionKey === 'mao' ? 6 : 5}
                  className="py-gutter-lg text-center font-body text-body-md text-[var(--text-secondary)]"
                >
                  Nenhum item lançado nesta seção. Clique em &quot;Adicionar Item&quot;.
                </td>
              </tr>
            ) : (
              items.map((item, idx) => (
                <tr key={item.id}>
                  {sectionKey === 'mao' && (
                    <td className="py-gutter-sm pr-gutter-sm text-center">
                      <label className={`inline-flex items-center justify-center p-1 ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'}`}>
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={Boolean(item.concluido)}
                          onChange={() => handleToggleChecklist(idx)}
                          aria-label={`Marcar serviço "${item.desc}" como concluído`}
                          className="w-5 h-5 rounded accent-[#18B818] cursor-pointer disabled:cursor-not-allowed"
                        />
                      </label>
                    </td>
                  )}
                  <td className="py-gutter-sm pr-gutter-md">
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={item.desc}
                      onChange={(e) => updateItem(sectionKey, idx, 'desc', e.target.value)}
                      className={`w-full min-h-[44px] px-gutter-sm py-gutter-xs rounded border bg-[var(--bg-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none disabled:opacity-75 ${
                        sectionKey === 'mao' && item.concluido
                          ? 'border-[#18B818]/45 text-[var(--color-green-bright)]'
                          : 'border-[var(--border-color)] text-[var(--text-primary)]'
                      }`}
                    />
                  </td>
                  <td className="py-gutter-sm px-gutter-md">
                    <input
                      type="number"
                      min={1}
                      disabled={!canEdit}
                      value={item.qtd}
                      onChange={(e) => updateItem(sectionKey, idx, 'qtd', e.target.value)}
                      className="w-full min-h-[44px] px-gutter-sm py-gutter-xs rounded border border-[var(--border-color)] bg-[var(--bg-primary)] font-mono text-mono-md tabular-nums text-[var(--text-primary)] focus:border-[var(--color-green)] focus:outline-none disabled:opacity-75"
                    />
                  </td>
                  <td className="py-gutter-sm px-gutter-md">
                    <input
                      type="number"
                      min={0}
                      step={10}
                      disabled={!canEdit}
                      value={item.unit}
                      onChange={(e) => updateItem(sectionKey, idx, 'unit', e.target.value)}
                      className="w-full min-h-[44px] px-gutter-sm py-gutter-xs rounded border border-[var(--border-color)] bg-[var(--bg-primary)] font-mono text-mono-md tabular-nums text-[var(--text-primary)] focus:border-[var(--color-green)] focus:outline-none disabled:opacity-75"
                    />
                  </td>
                  <td className="py-gutter-sm px-gutter-md text-right">
                    <span className="font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
                      {formatBRL(item.qtd * item.unit)}
                    </span>
                  </td>
                  <td className="py-gutter-sm pl-gutter-sm text-right">
                    {canEdit && (
                      <button
                        type="button"
                        aria-label={`Remover ${item.desc}`}
                        onClick={() => removeItem(sectionKey, idx)}
                        className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 inline-flex items-center justify-center transition-colors"
                      >
                        <Icon name="delete" className="text-[18px]" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Cards Mobile */}
      <div className="md:hidden flex flex-col gap-gutter-md">
        {items.map((item, idx) => (
          <div
            key={item.id}
            className={`rounded-md bg-[var(--bg-primary)] border p-gutter-md flex flex-col gap-gutter-sm ${
              sectionKey === 'mao' && item.concluido
                ? 'border-[#18B818]/45'
                : 'border-[var(--border-color)]'
            }`}
          >
            {sectionKey === 'mao' && (
              <label className={`flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)] ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'}`}>
                <span
                  className={`font-label text-label-md ${
                    item.concluido ? 'text-[#2CE62C]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {item.concluido ? 'Tarefa Concluída' : 'Marcar como concluída'}
                </span>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={Boolean(item.concluido)}
                  onChange={() => handleToggleChecklist(idx)}
                  className="w-5 h-5 rounded accent-[#18B818] cursor-pointer disabled:cursor-not-allowed"
                />
              </label>
            )}
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-secondary)]">
                Descrição
              </span>
              <input
                type="text"
                disabled={!canEdit}
                value={item.desc}
                onChange={(e) => updateItem(sectionKey, idx, 'desc', e.target.value)}
                className="w-full min-h-[44px] px-gutter-sm py-gutter-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] font-body text-body-md text-[var(--text-primary)] focus:border-[var(--color-green)] focus:outline-none disabled:opacity-75"
              />
            </label>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[var(--text-secondary)]">Qtd</span>
                <input
                  type="number"
                  min={1}
                  disabled={!canEdit}
                  value={item.qtd}
                  onChange={(e) => updateItem(sectionKey, idx, 'qtd', e.target.value)}
                  className="w-full min-h-[44px] px-gutter-sm py-gutter-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] font-mono text-mono-md tabular-nums text-[var(--text-primary)] focus:border-[var(--color-green)] focus:outline-none disabled:opacity-75"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[var(--text-secondary)]">
                  Unitário (R$)
                </span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  disabled={!canEdit}
                  value={item.unit}
                  onChange={(e) => updateItem(sectionKey, idx, 'unit', e.target.value)}
                  className="w-full min-h-[44px] px-gutter-sm py-gutter-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] font-mono text-mono-md tabular-nums text-[var(--text-primary)] focus:border-[var(--color-green)] focus:outline-none disabled:opacity-75"
                />
              </label>
            </div>
            <div className="flex items-center justify-between pt-gutter-xs border-t border-[var(--border-color)]">
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => removeItem(sectionKey, idx)}
                  className="bg-transparent border-0 px-2 py-1 rounded-md font-label text-label-md text-red-400/90 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                >
                  Remover
                </button>
              ) : (
                <span />
              )}
              <span className="font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
                {formatBRL(item.qtd * item.unit)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </article>
  );

  const currentStepIdx = getOsWorkflowStepIndex(draft.status);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Cabeçalho Contextual */}
      <header className="no-print bg-[var(--bg-surface)] text-[var(--text-primary)] px-page-margin md:px-gutter-xl py-gutter-lg border-b border-[var(--border-color)] sticky top-0 z-20">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Voltar ao Pátio"
              className="w-[44px] h-[44px] rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-blue-bright)] shrink-0 transition-colors"
            >
              <Icon name="arrow_back" className="text-[22px]" />
            </button>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-gutter-sm flex-wrap">
                <h1 className="font-headline text-headline-md text-[var(--text-primary)]">
                  Ordem de Serviço #{draft.number}
                </h1>
                <span
                  className={`inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-md ${STATUS_BADGE_STYLE[draft.status]}`}
                >
                  {draft.status}
                </span>
              </div>
              <span className="font-body text-body-md text-[var(--color-blue-bright)]">
                {settings.nome} • Controle de Pátio
              </span>
            </div>
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-xs rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors shrink-0"
          >
            <Icon name="chat" className="text-[18px] text-[#18B818]" />
            <span>Enviar no WhatsApp</span>
          </a>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-page-margin md:px-gutter-xl py-gutter-xl pb-[196px] md:pb-gutter-xl flex flex-col gap-gutter-xl">
        {feedback && (
          <div
            role="status"
            className="rounded-lg bg-[#0D2E1A] text-[var(--color-green-bright)] p-gutter-lg border border-[var(--color-green)]/40 flex items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-md">
              <Icon name="check_circle" filled className="text-[22px] shrink-0" />
              <p className="font-body text-body-md">{feedback}</p>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="font-label text-label-md underline shrink-0"
            >
              Fechar
            </button>
          </div>
        )}

        {!canEdit && (
          <div className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] px-4 py-3 flex items-center gap-2.5 text-slate-300">
            <Icon name="visibility" className="text-[18px] text-[#93C5FD] shrink-0" />
            <p className="font-body text-body-md">
              Modo leitura: você possui acesso apenas para visualizar esta Ordem de Serviço.
            </p>
          </div>
        )}

        {/* Barra de Etapas Clicável (Stepper) */}
        <section
          aria-label="Fluxo de execução do serviço"
          className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="route" className="text-[20px] text-[#93C5FD]" />
              <h2 className="font-title text-title-md text-[var(--text-primary)]">
                Fluxo de Execução do Serviço
              </h2>
              {draft.status === 'Aprovado' && (
                <span className="inline-flex px-2 py-0.5 rounded bg-[#0E2B52] text-[#93C5FD] border border-[#1A73E8]/40 font-label text-label-sm">
                  Aprovado
                </span>
              )}
            </div>
            <span className="font-label text-label-sm text-[var(--text-secondary)]">
              {canEdit
                ? 'Clique em uma etapa para atualizar imediatamente'
                : 'Acompanhamento de etapas do serviço'}
            </span>
          </header>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {OS_WORKFLOW_STEPS.map((step, idx) => {
              const isDone = idx < currentStepIdx;
              const isCurrent = idx === currentStepIdx;
              return (
                <button
                  key={step.key}
                  type="button"
                  disabled={!canEdit}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => handleSelectWorkflowStage(step.key, step.label)}
                  className={`rounded-lg border p-2.5 text-left flex items-center gap-2 transition-colors disabled:cursor-default ${
                    isCurrent
                      ? 'bg-[#0052CC] border-[#0052CC] text-white shadow-sm'
                      : isDone
                        ? 'bg-transparent border-white/10 text-[#F4F7F9] hover:bg-white/5 hover:border-white/20'
                        : 'bg-transparent border-white/5 text-slate-400 hover:border-white/15 hover:text-slate-200'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 font-mono text-label-sm font-bold ${
                      isCurrent
                        ? 'bg-white/20 text-white'
                        : isDone
                          ? 'bg-[#18B818]/15 text-[#18B818]'
                          : 'bg-white/5 text-slate-400 border border-white/10'
                    }`}
                  >
                    {isDone ? (
                      <Icon name="check" className="text-[16px]" />
                    ) : (
                      idx + 1
                    )}
                  </span>
                  <span className="font-label text-label-sm leading-tight">
                    {step.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 1. Dados do Veículo e Cliente */}
        <section
          aria-labelledby="sec-dados-titulo"
          className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl shadow-sm flex flex-col gap-gutter-lg"
        >
          <header className="flex items-center gap-gutter-sm pb-gutter-md border-b border-[var(--border-color)]">
            <Icon name="directions_car" className="text-[22px] text-[var(--color-blue-bright)]" />
            <h2 id="sec-dados-titulo" className="font-headline text-headline-md text-[var(--text-primary)]">
              Dados do Veículo e Cliente
            </h2>
          </header>

          <fieldset
            disabled={!canEdit}
            className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg disabled:opacity-85"
          >
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Placa (Mercosul / Antiga)
              </span>
              <input
                type="text"
                maxLength={8}
                placeholder={PLATE_PLACEHOLDER}
                value={draft.placa}
                onChange={(e) => {
                  setDraft({ ...draft, placa: formatPlateBR(e.target.value) });
                  if (plateError) setPlateError('');
                }}
                className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] font-mono text-mono-md uppercase focus:ring-2 focus:outline-none ${
                  plateError
                    ? 'border-light-error focus:border-light-error focus:ring-light-error/20'
                    : 'border-[var(--border-color)] focus:border-[var(--color-green)] focus:ring-[var(--color-green)]/20'
                }`}
              />
              {plateError && (
                <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                  {plateError}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Modelo</span>
              <input
                type="text"
                value={draft.modelo}
                onChange={(e) => setDraft({ ...draft, modelo: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Ano</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={9}
                placeholder={YEAR_PLACEHOLDER}
                value={draft.ano}
                onChange={(e) => {
                  setDraft({ ...draft, ano: formatVehicleYear(e.target.value) });
                  if (yearError) setYearError('');
                }}
                className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] font-mono text-mono-md tabular-nums focus:ring-2 focus:outline-none ${
                  yearError
                    ? 'border-light-error focus:border-light-error focus:ring-light-error/20'
                    : 'border-[var(--border-color)] focus:border-[var(--color-green)] focus:ring-[var(--color-green)]/20'
                }`}
              />
              {yearError && (
                <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                  {yearError}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Cor</span>
              <input
                type="text"
                placeholder="Ex.: Prata"
                value={draft.cor || ''}
                onChange={(e) => setDraft({ ...draft, cor: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                KM de entrada
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={draft.km}
                onChange={(e) => setDraft({ ...draft, km: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md tabular-nums focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Nome do Cliente
              </span>
              <input
                type="text"
                value={draft.cliente}
                onChange={(e) => setDraft({ ...draft, cliente: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">WhatsApp</span>
              <div className="relative flex items-center">
                <Icon
                  name="call"
                  className="text-[20px] text-[var(--text-secondary)] absolute left-gutter-md pointer-events-none"
                />
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={15}
                  placeholder={PHONE_PLACEHOLDER}
                  value={draft.whatsapp}
                  onChange={(e) => {
                    setDraft({ ...draft, whatsapp: formatPhoneBR(e.target.value) });
                    if (phoneError) setPhoneError('');
                  }}
                  className={`w-full min-h-[44px] pl-10 pr-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] font-body text-body-md focus:ring-2 focus:outline-none ${
                    phoneError
                      ? 'border-light-error focus:border-light-error focus:ring-light-error/20'
                      : 'border-[var(--border-color)] focus:border-[var(--color-green)] focus:ring-[var(--color-green)]/20'
                  }`}
                />
              </div>
              {phoneError && (
                <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                  {phoneError}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                CPF / CNPJ do Cliente (opcional)
              </span>
              <input
                type="text"
                placeholder="000.000.000-00"
                value={draft.cpfCnpj || ''}
                onChange={(e) => setDraft({ ...draft, cpfCnpj: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Data de Entrada
              </span>
              <input
                type="date"
                value={draft.dataEntrada}
                onChange={(e) => setDraft({ ...draft, dataEntrada: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Previsão de Entrega
              </span>
              <input
                type="date"
                value={draft.previsaoEntrega}
                onChange={(e) => setDraft({ ...draft, previsaoEntrega: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Previsão em Texto (Portal / Recibo)
              </span>
              <input
                type="text"
                placeholder="Ex.: hoje às 17:00"
                value={draft.previsaoTexto}
                onChange={(e) => setDraft({ ...draft, previsaoTexto: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Status da OS</span>
              <select
                value={draft.status}
                onChange={(e) => {
                  const nextStatus = e.target.value as OsStage;
                  setDraft((prev) => ({
                    ...prev,
                    status: nextStatus,
                    dataEntrega:
                      nextStatus === 'Entregue'
                        ? prev.dataEntrega || getTodaySP()
                        : undefined,
                  }));
                }}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              >
                <option value="Aguardando Avaliação">Aguardando Avaliação</option>
                <option value="Orçamento Pendente">Orçamento Pendente</option>
                <option value="Aprovado">Aprovado</option>
                <option value="Em Execução">Em Execução</option>
                <option value="Aguardando Peça">Aguardando Peça</option>
                <option value="Pronto">Pronto</option>
                <option value="Entregue">Entregue</option>
              </select>
            </label>

            {draft.status === 'Entregue' && (
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[var(--color-green-bright)]">
                  Data Real da Entrega
                </span>
                <input
                  type="date"
                  value={draft.dataEntrega || getTodaySP()}
                  onChange={(e) => setDraft({ ...draft, dataEntrega: e.target.value })}
                  className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--color-green)]/50 text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
                />
              </label>
            )}

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                PIN de Acompanhamento (Portal)
              </span>
              <input
                type="text"
                maxLength={4}
                inputMode="numeric"
                value={draft.pin}
                onChange={(e) =>
                  setDraft({ ...draft, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })
                }
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs md:col-span-2">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Serviço Principal
              </span>
              <input
                type="text"
                value={draft.descricao}
                onChange={(e) => setDraft({ ...draft, descricao: e.target.value })}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs md:col-span-2">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Observações / Nota para o Cliente
              </span>
              <textarea
                rows={2}
                value={draft.notaProgresso}
                onChange={(e) => setDraft({ ...draft, notaProgresso: e.target.value })}
                className="w-full px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs md:col-span-2">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Informações do Veículo / Avarias Pré-existentes (opcional)
              </span>
              <textarea
                rows={3}
                placeholder="Ex: Lataria riscada na lateral direita, farol trincado, nível de óleo baixo, vazamento pré-existente..."
                value={draft.informacoesVeiculo || ''}
                onChange={(e) => setDraft({ ...draft, informacoesVeiculo: e.target.value })}
                className="w-full px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>
          </fieldset>
        </section>

        {/* 2. Itens do Orçamento */}
        <section aria-labelledby="sec-orcamento-titulo" className="flex flex-col gap-gutter-xl">
          <div className="flex items-center gap-gutter-sm">
            <Icon name="receipt_long" className="text-[22px] text-[var(--color-green-bright)]" />
            <h2
              id="sec-orcamento-titulo"
              className="font-headline text-headline-md text-[var(--text-primary)]"
            >
              Itens do Orçamento
            </h2>
          </div>

          {renderItemSection('pecas', 'Peças / Materiais', 'inventory_2', draft.pecas)}
          {renderItemSection('mao', 'Mão de Obra', 'engineering', draft.mao)}

          {/* Resumo Automático */}
          <article className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] p-gutter-xl flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-md">
              <span className="font-body text-body-md text-[var(--text-secondary)]">
                Total de Peças
              </span>
              <span className="font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
                {formatBRL(totalPecas)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-gutter-md">
              <span className="font-body text-body-md text-[var(--text-secondary)]">
                Total de Mão de Obra
              </span>
              <span className="font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
                {formatBRL(totalMao)}
              </span>
            </div>
            <div className="pt-gutter-md border-t border-[var(--border-color)] flex items-center justify-between gap-gutter-md">
              <span className="font-title text-title-md text-[var(--text-primary)]">
                Valor Total Geral
              </span>
              <span className="font-headline text-headline-md text-[var(--color-green-bright)] tabular-nums">
                {formatBRL(totalGeral)}
              </span>
            </div>

            {hasCashierDivergence && linkedCashierTx && (
              <div
                role="alert"
                className="rounded-md bg-[#3A280A] text-[#FBBF24] border border-[#F59E0B]/40 p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm"
              >
                <div className="flex items-center gap-gutter-sm">
                  <Icon name="sync_problem" className="text-[20px] shrink-0" />
                  <p className="font-body text-body-md">
                    Valor atual da OS (<strong>{formatBRL(totalGeral)}</strong>) está diferente do lançado no Caixa (
                    <strong>{formatBRL(linkedCashierTx.valor)}</strong>). Clique em &quot;Atualizar no Caixa&quot; para sincronizar.
                  </p>
                </div>
                {canCashier && (
                  <button
                    type="button"
                    onClick={openCashierModal}
                    className="min-h-[36px] px-gutter-md py-gutter-xs rounded-lg bg-transparent border border-[#F59E0B]/40 text-[#FBBF24] font-label text-label-md hover:bg-[#F59E0B]/10 transition-colors shrink-0"
                  >
                    Sincronizar Caixa
                  </button>
                )}
              </div>
            )}
          </article>
        </section>

        {/* 3. Rodapé de Ações */}
        <footer className="no-print fixed bottom-0 inset-x-0 z-30 md:static bg-[var(--bg-surface)] md:bg-transparent border-t border-[var(--border-color)] md:border-t-0 p-gutter-md md:p-0 shadow-lg md:shadow-none">
          <div className="max-w-5xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-sm md:gap-gutter-md">
            {canDelete ? (
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(true)}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] md:min-h-[48px] px-gutter-lg py-gutter-sm rounded-lg bg-transparent border border-white/10 text-red-400/90 font-medium font-label text-label-md hover:bg-red-500/10 hover:border-red-500/30 transition-colors"
              >
                <Icon name="delete" className="text-[18px]" />
                <span>Excluir OS</span>
              </button>
            ) : (
              <span />
            )}

            <div className="grid grid-cols-2 md:flex md:flex-wrap md:items-center md:justify-end gap-gutter-sm md:gap-gutter-md">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] md:min-h-[48px] px-gutter-lg py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="chat" className="text-[18px] text-[#18B818]" />
                <span>Enviar no WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => onPrintReceipt(draft)}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] md:min-h-[48px] px-gutter-lg py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="print" className="text-[18px]" />
                <span>Imprimir Comprovante A4</span>
              </button>

              {canCashier && (
                <button
                  type="button"
                  onClick={openCashierModal}
                  className={`inline-flex items-center justify-center gap-gutter-xs min-h-[44px] md:min-h-[48px] px-gutter-lg py-gutter-sm rounded-lg font-label text-label-md transition-colors ${
                    hasCashierDivergence
                      ? 'bg-transparent border border-amber-400/35 text-amber-300 hover:bg-amber-400/10'
                      : 'bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20'
                  }`}
                >
                  <Icon
                    name={hasCashierDivergence ? 'sync' : 'payments'}
                    className={`text-[18px] ${
                      hasCashierDivergence ? 'text-amber-300' : 'text-[#18B818]'
                    }`}
                  />
                  <span>
                    {hasCashierDivergence
                      ? 'Atualizar no Caixa'
                      : isInCashier
                        ? 'Lançado no Caixa'
                        : 'Lançar no Caixa'}
                  </span>
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] md:min-h-[48px] px-gutter-xl py-gutter-sm rounded-lg bg-[#18B818] hover:bg-[#1FD01F] text-[#041508] font-medium font-label text-label-md transition-colors"
                >
                  <Icon name="save" className="text-[18px]" />
                  <span>Salvar Alterações</span>
                </button>
              )}
            </div>
          </div>
        </footer>
      </main>

      {/* Mini-modal: Forma de Pagamento, Desconto, Taxa e Status ao Lançar / Atualizar no Caixa */}
      <CashierSettleModal
        isOpen={cashierModalOpen}
        mode="launch"
        transactionType="Receita"
        title={isInCashier ? 'Atualizar Lançamento no Caixa' : 'Lançar OS no Caixa'}
        contextPrimary={`OS #${draft.number} · ${draft.placa}`}
        contextSecondary={draft.cliente}
        valorOriginal={totalGeral}
        paymentMethods={paymentMethods}
        initialFormaPagamento={
          linkedCashierTx?.formaPagamento || activePaymentMethods[0]?.nome || 'Pix'
        }
        initialStatusPagamento={linkedCashierTx?.statusPagamento || 'Pago / Efetivado'}
        initialDescontoTipo={linkedCashierTx?.descontoTipo || 'valor'}
        initialDescontoValor={linkedCashierTx?.descontoValor || 0}
        initialTaxaPercentual={linkedCashierTx?.taxaPercentual}
        previousRegisteredValue={linkedCashierTx?.valor}
        allowStatusChoice
        confirmLabel={isInCashier ? 'Atualizar no Caixa' : 'Confirmar Lançamento'}
        onClose={() => setCashierModalOpen(false)}
        onConfirm={async ({
          formaPagamento,
          statusPagamento,
          descontoTipo,
          descontoValor,
          taxaPercentual,
          calc,
        }) => {
          const syncedDraft: ServiceOrder = { ...draft, lancadoNoCaixa: true };
          await onSave(syncedDraft);
          const action = await onLaunchCashier(syncedDraft, formaPagamento, statusPagamento, {
            descontoTipo,
            descontoValor,
            taxaPercentual,
          });
          setDraft(syncedDraft);
          setCashierModalOpen(false);
          const details: string[] = [];
          if (calc.valorDesconto > 0) details.push(`Desc.: -${formatBRL(calc.valorDesconto)}`);
          if (calc.valorTaxa > 0) details.push(`Taxa: -${formatBRL(calc.valorTaxa)}`);
          const suffix = details.length > 0 ? ` (${details.join(' · ')})` : '';
          setFeedback(
            action === 'updated'
              ? `Lançamento da OS #${draft.number} atualizado no Financeiro: líquido ${formatBRL(calc.valorLiquido)} · ${formaPagamento}${suffix}.`
              : `OS #${draft.number} lançada no Caixa: líquido ${formatBRL(calc.valorLiquido)} · ${formaPagamento}${suffix}.`
          );
        }}
      />

      {/* Modal de confirmação de exclusão da OS */}
      {deleteConfirmOpen && onDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-os-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteConfirmOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] shadow-xl p-gutter-xl flex flex-col gap-gutter-lg my-auto">
            <header className="flex items-center gap-gutter-sm pb-gutter-md border-b border-[var(--border-color)]">
              <Icon name="warning" className="text-[22px] text-[#FCA5A5]" />
              <h2 id="delete-os-modal-title" className="font-headline text-headline-md text-[var(--text-primary)]">
                Excluir OS #{draft.number}
              </h2>
            </header>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Tem certeza que deseja excluir a Ordem de Serviço <strong className="text-[var(--text-primary)]">#{draft.number}</strong> ({draft.cliente} — {draft.placa})? Essa ação não pode ser desfeita.
            </p>
            <footer className="pt-gutter-md border-t border-[var(--border-color)] flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                className="min-h-[44px] px-gutter-lg py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  setDeleteConfirmOpen(false);
                  await onDelete(draft.id);
                }}
                className="min-h-[44px] px-gutter-xl py-gutter-sm rounded-lg bg-[#B91C1C] text-white font-medium font-label text-label-lg hover:bg-[#991B1B] transition-colors"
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
