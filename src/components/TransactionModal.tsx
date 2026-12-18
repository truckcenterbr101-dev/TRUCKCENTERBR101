import React, { useEffect, useMemo, useState } from 'react';
import { DEFAULT_PAYMENT_METHODS } from '../services/oficinaService';
import {
  FinancialTransaction,
  PaymentMethod,
  RecurrenceFrequency,
  ServiceOrder,
  TransactionType,
} from '../types';
import { getTodaySP } from '../utils/format';
import { Icon } from './Icon';

interface TransactionModalProps {
  isOpen: boolean;
  initialType: TransactionType;
  workshopName: string;
  paymentMethods?: PaymentMethod[];
  orders?: ServiceOrder[];
  editingTransaction?: FinancialTransaction | null;
  onClose: () => void;
  onSave: (
    tx: Omit<FinancialTransaction, 'id'>,
    recurrence?: { frequencia: RecurrenceFrequency; diaVencimento: number }
  ) => Promise<void> | void;
  onUpdate?: (tx: FinancialTransaction) => Promise<void> | void;
}

const EXPENSE_CATEGORIES = [
  'Compra de Peças / Fornecedor',
  'Despesa Fixa - Luz/Água/Aluguel',
  'Ferramentas e Equipamentos',
  'Mão de Obra / Terceiros',
  'Impostos e Contabilidade',
  'Outros',
];

const INCOME_CATEGORIES = [
  'Serviço & Peças',
  'Manutenção',
  'Venda Avulsa de Peças',
  'Diagnóstico / Avaliação',
  'Outros',
];

const RECURRENCE_FREQUENCIES: RecurrenceFrequency[] = [
  'Mensal',
  'Quinzenal',
  'Semanal',
  'Anual',
];

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  initialType,
  workshopName,
  paymentMethods = DEFAULT_PAYMENT_METHODS,
  orders = [],
  editingTransaction,
  onClose,
  onSave,
  onUpdate,
}) => {
  const activePaymentMethods = useMemo(() => {
    const active = paymentMethods.filter((pm) => pm.ativo);
    return active.length > 0 ? active : DEFAULT_PAYMENT_METHODS;
  }, [paymentMethods]);

  const [tipo, setTipo] = useState<TransactionType>(initialType);
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState(EXPENSE_CATEGORIES[0]);
  const [valorStr, setValorStr] = useState('480,00');
  const [data, setData] = useState(getTodaySP);
  const [dataVencimento, setDataVencimento] = useState(getTodaySP);
  const [dueEditedManually, setDueEditedManually] = useState(false);
  const [statusPagamento, setStatusPagamento] = useState<
    'Pago / Efetivado' | 'Pendente / A Pagar'
  >('Pago / Efetivado');
  const [formaPagamento, setFormaPagamento] = useState(activePaymentMethods[0]?.nome || 'Pix');
  const [osNumero, setOsNumero] = useState('');
  const [observacoes, setObservacoes] = useState('');

  // Expense recurrence option (pontual vs recorrente)
  const [isRecurrentExpense, setIsRecurrentExpense] = useState(false);
  const [recFrequencia, setRecFrequencia] = useState<RecurrenceFrequency>('Mensal');
  const [recDiaVencimento, setRecDiaVencimento] = useState('10');

  useEffect(() => {
    if (!isOpen) return;
    if (editingTransaction) {
      setTipo(editingTransaction.tipo);
      setDescricao(editingTransaction.descricao);
      setCategoria(editingTransaction.categoria);
      setValorStr(editingTransaction.valor.toFixed(2).replace('.', ','));
      setData(editingTransaction.data);
      setDataVencimento(editingTransaction.dataVencimento || editingTransaction.data);
      setDueEditedManually(true);
      setStatusPagamento(editingTransaction.statusPagamento);
      setFormaPagamento(editingTransaction.formaPagamento);
      setOsNumero(editingTransaction.osNumero || '');
      setObservacoes(editingTransaction.observacoes || '');
      setIsRecurrentExpense(false);
    } else {
      const today = getTodaySP();
      setTipo(initialType);
      setDescricao('');
      setValorStr('480,00');
      setData(today);
      setDataVencimento(today);
      setDueEditedManually(false);
      setStatusPagamento('Pago / Efetivado');
      setFormaPagamento(activePaymentMethods[0]?.nome || 'Pix');
      setOsNumero('');
      setObservacoes('');
      setCategoria(
        initialType === 'Despesa' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]
      );
      setIsRecurrentExpense(false);
      setRecFrequencia('Mensal');
      setRecDiaVencimento(String(Number(today.slice(8, 10)) || 10));
    }
  }, [isOpen, initialType, editingTransaction, activePaymentMethods]);

  if (!isOpen) return null;

  const baseCategories = tipo === 'Despesa' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const categories = baseCategories.includes(categoria)
    ? baseCategories
    : [categoria, ...baseCategories];

  const handleTabChange = (nextType: TransactionType) => {
    setTipo(nextType);
    setCategoria(
      nextType === 'Despesa' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]
    );
    if (nextType === 'Receita') {
      setIsRecurrentExpense(false);
    }
  };

  const handleDateChange = (nextDate: string) => {
    setData(nextDate);
    if (!dueEditedManually) {
      setDataVencimento(nextDate);
      const dayNum = Number(nextDate.slice(8, 10));
      if (Number.isFinite(dayNum) && dayNum >= 1 && dayNum <= 31) {
        setRecDiaVencimento(String(dayNum));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!descricao.trim()) return;
    const normalizedVal = Number(
      valorStr.replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '')
    );
    if (!Number.isFinite(normalizedVal) || normalizedVal <= 0) return;

    const cleanOs = osNumero.replace(/\D/g, '') || undefined;
    const matchedOrder = cleanOs ? orders.find((o) => o.number === cleanOs) : undefined;

    const payload: Omit<FinancialTransaction, 'id'> = {
      tipo,
      descricao: descricao.trim(),
      categoria,
      valor: normalizedVal,
      data,
      dataVencimento: dataVencimento || data,
      statusPagamento,
      formaPagamento,
      osNumero: cleanOs,
      clienteNome: matchedOrder?.cliente || editingTransaction?.clienteNome,
      placa: matchedOrder?.placa || editingTransaction?.placa,
      observacoes: observacoes.trim() || undefined,
    };

    if (editingTransaction && onUpdate) {
      const valueChanged = Math.abs(normalizedVal - editingTransaction.valor) > 0.009;
      await onUpdate({
        ...editingTransaction,
        ...payload,
        ...(valueChanged
          ? {
              valorBruto: undefined,
              descontoTipo: undefined,
              descontoValor: undefined,
              valorDesconto: undefined,
              taxaPercentual: undefined,
              valorTaxa: undefined,
              valorLiquido: undefined,
            }
          : {}),
      });
    } else {
      const recurrencePayload =
        tipo === 'Despesa' && isRecurrentExpense
          ? {
              frequencia: recFrequencia,
              diaVencimento: Math.min(31, Math.max(1, Number(recDiaVencimento) || 1)),
            }
          : undefined;
      await onSave(payload, recurrencePayload);
    }

    setDescricao('');
    setOsNumero('');
    setObservacoes('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin md:p-gutter-xl flex items-center justify-center overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl overflow-hidden flex flex-col my-auto">
        {/* Cabeçalho do Modal */}
        <header className="bg-[var(--bg-elevated)] text-[var(--text-primary)] px-gutter-xl py-gutter-lg border-b border-[var(--border-color)] flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <div className="w-[40px] h-[40px] rounded-md bg-[var(--color-green)] text-[#041508] flex items-center justify-center shrink-0">
              <Icon name="payments" className="text-[22px]" />
            </div>
            <div className="flex flex-col">
              <h1
                id="modal-title"
                className="font-headline text-headline-md text-[var(--text-primary)]"
              >
                {editingTransaction
                  ? 'Editar Lançamento'
                  : tipo === 'Receita'
                    ? 'Nova Receita'
                    : 'Nova Despesa'}
              </h1>
              <span className="font-label text-label-md text-[var(--color-blue-bright)]">
                {workshopName} • Controle Financeiro
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="w-[44px] h-[44px] rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-blue-bright)] transition-colors shrink-0"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        {/* Corpo do Modal */}
        <form onSubmit={handleSubmit} className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
          {/* Seletor de Duas Abas Grandes */}
          <div
            role="tablist"
            aria-label="Tipo de movimentação"
            className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tipo === 'Despesa'}
              onClick={() => handleTabChange('Despesa')}
              className={`flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded-lg font-medium text-label-lg transition-colors ${
                tipo === 'Despesa'
                  ? 'bg-red-500/10 text-red-300 border border-red-400/50'
                  : 'bg-transparent text-slate-300 border border-white/10 hover:bg-white/5 hover:border-white/20'
              }`}
            >
              <Icon name="arrow_downward" className="text-[20px]" />
              <span>Saída / Gasto (Despesa)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={tipo === 'Receita'}
              onClick={() => handleTabChange('Receita')}
              className={`flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded-lg font-medium text-label-lg transition-colors ${
                tipo === 'Receita'
                  ? 'bg-[#18B818]/10 text-[#2CE62C] border border-[#18B818]/50'
                  : 'bg-transparent text-slate-300 border border-white/10 hover:bg-white/5 hover:border-white/20'
              }`}
            >
              <Icon name="arrow_upward" className="text-[20px]" />
              <span>Entrada / Receita</span>
            </button>
          </div>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-[var(--text-primary)]">
              Descrição do Gasto ou Receita
            </span>
            <input
              type="text"
              required
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder={
                tipo === 'Receita'
                  ? 'Ex.: Serviço de alinhamento avulso ou venda de peça'
                  : 'Ex.: Energia elétrica, aluguel ou material de escritório'
              }
              className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Categoria</span>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Valor (R$)</span>
              <input
                type="text"
                inputMode="decimal"
                required
                value={valorStr}
                onChange={(e) => setValorStr(e.target.value)}
                placeholder="0,00"
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-lg tabular-nums focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Data do Lançamento
              </span>
              <input
                type="date"
                required
                value={data}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Data de Vencimento
              </span>
              <input
                type="date"
                required
                value={dataVencimento}
                onChange={(e) => {
                  setDueEditedManually(true);
                  setDataVencimento(e.target.value);
                  const d = Number(e.target.value.slice(8, 10));
                  if (Number.isFinite(d) && d >= 1 && d <= 31) {
                    setRecDiaVencimento(String(d));
                  }
                }}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Status de Pagamento
              </span>
              <select
                value={statusPagamento}
                onChange={(e) =>
                  setStatusPagamento(
                    e.target.value as 'Pago / Efetivado' | 'Pendente / A Pagar'
                  )
                }
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              >
                <option value="Pago / Efetivado">Pago / Efetivado</option>
                <option value="Pendente / A Pagar">Pendente / A Pagar</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Forma de Pagamento
              </span>
              <select
                value={formaPagamento}
                onChange={(e) => setFormaPagamento(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
              >
                {activePaymentMethods.map((pm) => (
                  <option key={pm.id} value={pm.nome}>
                    {pm.nome}
                    {pm.taxaPercentual > 0
                      ? ` (${pm.taxaPercentual.toFixed(2).replace('.', ',')}% taxa)`
                      : ''}
                  </option>
                ))}
                {formaPagamento &&
                  !activePaymentMethods.some((pm) => pm.nome === formaPagamento) && (
                    <option value={formaPagamento}>{formaPagamento}</option>
                  )}
              </select>
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Vincular à OS (opcional)
              </span>
              {orders.length > 0 ? (
                <select
                  value={osNumero}
                  onChange={(e) => setOsNumero(e.target.value)}
                  className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
                >
                  <option value="">Sem vínculo com OS</option>
                  {orders.map((ord) => (
                    <option key={ord.id} value={ord.number}>
                      OS #{ord.number} — {ord.placa} • {ord.cliente}
                    </option>
                  ))}
                  {osNumero && !orders.some((o) => o.number === osNumero) && (
                    <option value={osNumero}>OS #{osNumero}</option>
                  )}
                </select>
              ) : (
                <input
                  type="text"
                  value={osNumero}
                  onChange={(e) => setOsNumero(e.target.value)}
                  placeholder="Ex.: 0142"
                  className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
                />
              )}
            </label>
          </div>

          {/* Opção Pontual vs Recorrente ao criar nova Despesa */}
          {!editingTransaction && tipo === 'Despesa' && (
            <div className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  Natureza da Despesa
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsRecurrentExpense(false)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg font-label text-label-sm border transition-colors ${
                      !isRecurrentExpense
                        ? 'bg-[#0052CC] text-white border-transparent'
                        : 'bg-transparent text-slate-300 border-white/10 hover:bg-white/5 hover:border-white/20'
                    }`}
                  >
                    Conta Pontual
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRecurrentExpense(true)}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-lg font-label text-label-sm border transition-colors ${
                      isRecurrentExpense
                        ? 'bg-[#0052CC] text-white border-transparent'
                        : 'bg-transparent text-slate-300 border-white/10 hover:bg-white/5 hover:border-white/20'
                    }`}
                  >
                    <Icon name="autorenew" className="text-[15px]" />
                    <span>Conta Fixa / Recorrente</span>
                  </button>
                </div>
              </div>

              {isRecurrentExpense && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-2 border-t border-[var(--border-color)]">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-[var(--text-secondary)]">
                      Frequência na aba Recorrência
                    </span>
                    <select
                      value={recFrequencia}
                      onChange={(e) => setRecFrequencia(e.target.value as RecurrenceFrequency)}
                      className="w-full min-h-[40px] px-3 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:outline-none focus:border-[#0052CC]"
                    >
                      {RECURRENCE_FREQUENCIES.map((freq) => (
                        <option key={freq} value={freq}>
                          {freq}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-[var(--text-secondary)]">
                      Dia de Vencimento (1–31)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={recDiaVencimento}
                      onChange={(e) => setRecDiaVencimento(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono focus:outline-none focus:border-[#0052CC]"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-[var(--text-primary)]">Observações</span>
            <textarea
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Nota fiscal, fornecedor ou detalhes adicionais..."
              className="w-full px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/20 focus:outline-none"
            />
          </label>

          <footer className="pt-gutter-md border-t border-[var(--border-color)] grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-gutter-md">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-gutter-xl py-gutter-sm rounded-lg bg-transparent text-slate-200 border border-white/10 font-label text-label-lg hover:bg-white/5 hover:border-white/20 transition-colors"
            >
              Cancelar
            </button>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-xl py-gutter-sm rounded-lg bg-[var(--color-green)] text-[#041508] font-medium text-label-lg hover:bg-[var(--color-green-hover)] transition-colors"
            >
              <Icon name="check" className="text-[20px]" />
              <span>{editingTransaction ? 'Salvar Alterações' : 'Salvar Lançamento'}</span>
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
