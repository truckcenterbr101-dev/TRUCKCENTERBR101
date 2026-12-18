import React, { useEffect, useMemo, useState } from 'react';
import {
  calculateSettlementAmounts,
  DEFAULT_PAYMENT_METHODS,
  getPaymentMethodFeePercent,
  SettlementCalculationResult,
} from '../services/oficinaService';
import { PaymentMethod, TransactionType } from '../types';
import { formatBRL } from '../utils/format';
import { Icon } from './Icon';

interface CashierSettleModalProps {
  isOpen: boolean;
  mode: 'launch' | 'settle';
  transactionType?: TransactionType;
  title: string;
  contextPrimary: string;
  contextSecondary?: string;
  valorOriginal: number;
  paymentMethods?: PaymentMethod[];
  initialFormaPagamento?: string;
  initialStatusPagamento?: 'Pago / Efetivado' | 'Pendente / A Pagar';
  initialDescontoTipo?: 'percentual' | 'valor';
  initialDescontoValor?: number;
  initialTaxaPercentual?: number;
  allowStatusChoice?: boolean;
  previousRegisteredValue?: number;
  submitting?: boolean;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (result: {
    formaPagamento: string;
    statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar';
    descontoTipo: 'percentual' | 'valor';
    descontoValor: number;
    taxaPercentual: number;
    calc: SettlementCalculationResult;
  }) => Promise<void> | void;
}

const parseDecimalInput = (raw: string): number => {
  const cleaned = raw.trim().replace(',', '.').replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const formatDecimalForInput = (val: number): string => {
  if (!Number.isFinite(val) || val <= 0) return '0,00';
  return val.toFixed(2).replace('.', ',');
};

export const CashierSettleModal: React.FC<CashierSettleModalProps> = ({
  isOpen,
  mode,
  transactionType = 'Receita',
  title,
  contextPrimary,
  contextSecondary,
  valorOriginal,
  paymentMethods = DEFAULT_PAYMENT_METHODS,
  initialFormaPagamento,
  initialStatusPagamento = 'Pago / Efetivado',
  initialDescontoTipo = 'valor',
  initialDescontoValor = 0,
  initialTaxaPercentual,
  allowStatusChoice = false,
  previousRegisteredValue,
  submitting = false,
  confirmLabel,
  onClose,
  onConfirm,
}) => {
  const activePaymentMethods = useMemo(() => {
    const active = paymentMethods.filter((pm) => pm.ativo);
    return active.length > 0 ? active : DEFAULT_PAYMENT_METHODS;
  }, [paymentMethods]);

  const [formaPagamento, setFormaPagamento] = useState(
    initialFormaPagamento || activePaymentMethods[0]?.nome || 'Pix'
  );
  const [statusPagamento, setStatusPagamento] = useState<
    'Pago / Efetivado' | 'Pendente / A Pagar'
  >(initialStatusPagamento);
  const [descontoTipo, setDescontoTipo] = useState<'percentual' | 'valor'>(
    initialDescontoTipo
  );
  const [descontoStr, setDescontoStr] = useState('');
  const [taxaStr, setTaxaStr] = useState('0,00');

  useEffect(() => {
    if (!isOpen) return;
    const resolvedMethod =
      initialFormaPagamento || activePaymentMethods[0]?.nome || 'Pix';
    setFormaPagamento(resolvedMethod);
    setStatusPagamento(
      mode === 'settle' ? 'Pago / Efetivado' : initialStatusPagamento
    );
    setDescontoTipo(initialDescontoTipo);
    setDescontoStr(
      initialDescontoValor && initialDescontoValor > 0
        ? initialDescontoValor.toFixed(2).replace('.', ',')
        : ''
    );

    const resolvedFee =
      typeof initialTaxaPercentual === 'number'
        ? initialTaxaPercentual
        : transactionType === 'Despesa'
          ? 0
          : getPaymentMethodFeePercent(paymentMethods, resolvedMethod);
    setTaxaStr(formatDecimalForInput(resolvedFee));
  }, [
    isOpen,
    mode,
    transactionType,
    initialFormaPagamento,
    initialStatusPagamento,
    initialDescontoTipo,
    initialDescontoValor,
    initialTaxaPercentual,
    activePaymentMethods,
    paymentMethods,
  ]);

  const configuredMethodFee = useMemo(() => {
    if (transactionType === 'Despesa') return 0;
    return getPaymentMethodFeePercent(paymentMethods, formaPagamento);
  }, [paymentMethods, formaPagamento, transactionType]);

  const descontoValor = parseDecimalInput(descontoStr);
  const taxaPercentual =
    transactionType === 'Despesa' ? 0 : parseDecimalInput(taxaStr);

  const calc = useMemo(
    () =>
      calculateSettlementAmounts({
        valorBruto: valorOriginal,
        descontoTipo,
        descontoValor,
        taxaPercentual,
      }),
    [valorOriginal, descontoTipo, descontoValor, taxaPercentual]
  );

  if (!isOpen) return null;

  const handleMethodChange = (nextMethod: string) => {
    setFormaPagamento(nextMethod);
    if (transactionType !== 'Despesa') {
      const fee = getPaymentMethodFeePercent(paymentMethods, nextMethod);
      setTaxaStr(formatDecimalForInput(fee));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    await onConfirm({
      formaPagamento,
      statusPagamento: mode === 'settle' ? 'Pago / Efetivado' : statusPagamento,
      descontoTipo,
      descontoValor,
      taxaPercentual,
      calc,
    });
  };

  const isFeeOverridden =
    transactionType !== 'Despesa' &&
    Math.abs(taxaPercentual - configuredMethodFee) > 0.009;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cashier-settle-modal-title"
      className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-[#0D1E2D] text-[#F4F7F9] border border-[#1D3549] shadow-2xl p-5 flex flex-col gap-4 my-auto">
        <header className="flex items-center justify-between gap-3 pb-3 border-b border-[#1D3549]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon name="payments" className="text-[22px] text-[#18B818] shrink-0" />
            <h2
              id="cashier-settle-modal-title"
              className="font-headline text-headline-md text-[#F4F7F9] truncate"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Fechar janela"
            onClick={onClose}
            disabled={submitting}
            className="bg-transparent border-0 p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center justify-center shrink-0"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {/* Contexto do lançamento */}
          <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-3.5 flex items-center justify-between gap-3">
            <div className="flex flex-col min-w-0">
              <span className="font-mono text-label-md text-[#93C5FD] truncate">
                {contextPrimary}
              </span>
              {contextSecondary && (
                <span className="font-body text-label-sm text-[var(--text-secondary)] truncate">
                  {contextSecondary}
                </span>
              )}
              {typeof previousRegisteredValue === 'number' && (
                <span className="font-label text-[11px] text-[#FBBF24] mt-0.5">
                  Atual no caixa: {formatBRL(previousRegisteredValue)}
                </span>
              )}
            </div>
            <div className="text-right shrink-0">
              <span className="block font-label text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                Original
              </span>
              <strong className="font-mono text-mono-md text-[#F4F7F9] tabular-nums">
                {formatBRL(calc.valorBruto)}
              </strong>
            </div>
          </div>

          {/* Forma de Pagamento */}
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-[#F4F7F9]">
              Forma de Pagamento
            </span>
            <select
              value={formaPagamento}
              onChange={(e) => handleMethodChange(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
            >
              {activePaymentMethods.map((pm) => (
                <option key={pm.id} value={pm.nome}>
                  {pm.nome}
                  {transactionType !== 'Despesa' && pm.taxaPercentual > 0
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

          {/* Status do Pagamento (para Lançar no Caixa) */}
          {allowStatusChoice && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-[#F4F7F9]">
                Status do Pagamento
              </span>
              <select
                value={statusPagamento}
                onChange={(e) =>
                  setStatusPagamento(
                    e.target.value as 'Pago / Efetivado' | 'Pendente / A Pagar'
                  )
                }
                className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
              >
                <option value="Pago / Efetivado">Pago / Efetivado</option>
                <option value="Pendente / A Pagar">Pendente / A Pagar</option>
              </select>
            </label>
          )}

          {/* Desconto (R$ ou %) + Taxa da Maquininha (%) */}
          <div
            className={`grid gap-3 ${
              transactionType !== 'Despesa' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-[#F4F7F9]">
                  Desconto
                </span>
                <div
                  role="group"
                  aria-label="Tipo de desconto"
                  className="inline-flex rounded-md bg-[#06111A] border border-[#1D3549] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setDescontoTipo('valor')}
                    className={`px-2 py-0.5 rounded font-mono text-[11px] transition-colors ${
                      descontoTipo === 'valor'
                        ? 'bg-[#0052CC] text-white'
                        : 'text-[var(--text-secondary)] hover:text-white'
                    }`}
                  >
                    R$
                  </button>
                  <button
                    type="button"
                    onClick={() => setDescontoTipo('percentual')}
                    className={`px-2 py-0.5 rounded font-mono text-[11px] transition-colors ${
                      descontoTipo === 'percentual'
                        ? 'bg-[#0052CC] text-white'
                        : 'text-[var(--text-secondary)] hover:text-white'
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>
              <div className="relative flex items-center">
                <span className="absolute left-3 font-mono text-label-sm text-[var(--text-secondary)] pointer-events-none">
                  {descontoTipo === 'valor' ? 'R$' : '%'}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={descontoStr}
                  onChange={(e) => setDescontoStr(e.target.value)}
                  placeholder="0,00"
                  aria-label="Valor do desconto"
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#0052CC] focus:outline-none"
                />
              </div>
            </div>

            {transactionType !== 'Despesa' && (
              <label className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Taxa da Maquininha (%)
                  </span>
                  {isFeeOverridden && (
                    <button
                      type="button"
                      onClick={() => setTaxaStr(formatDecimalForInput(configuredMethodFee))}
                      title="Restaurar taxa padrão cadastrada"
                      className="bg-transparent border-0 font-label text-[11px] text-blue-400 hover:text-blue-300 hover:underline transition-colors"
                    >
                      Padrão ({configuredMethodFee.toFixed(2).replace('.', ',')}%)
                    </button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={taxaStr}
                    onChange={(e) => setTaxaStr(e.target.value)}
                    placeholder="0,00"
                    className="w-full min-h-[42px] pl-3 pr-8 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#0052CC] focus:outline-none"
                  />
                  <span className="absolute right-3 font-mono text-label-sm text-[var(--text-secondary)] pointer-events-none">
                    %
                  </span>
                </div>
              </label>
            )}
          </div>

          {/* Resumo ao Vivo */}
          <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-3.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-label-sm">
              <span className="text-[var(--text-secondary)]">Valor Original</span>
              <span className="font-mono text-[#F4F7F9] tabular-nums">
                {formatBRL(calc.valorBruto)}
              </span>
            </div>

            {calc.valorDesconto > 0 && (
              <div className="flex items-center justify-between text-label-sm">
                <span className="text-[#FBBF24]">
                  (-) Desconto
                  {calc.descontoTipo === 'percentual'
                    ? ` (${calc.descontoValor.toFixed(2).replace('.', ',')}%)`
                    : ''}
                </span>
                <span className="font-mono text-[#FBBF24] tabular-nums">
                  - {formatBRL(calc.valorDesconto)}
                </span>
              </div>
            )}

            {calc.valorTaxa > 0 && (
              <div className="flex items-center justify-between text-label-sm">
                <span className="text-[#FCA5A5]">
                  (-) Taxa da Forma de Pagamento ({calc.taxaPercentual.toFixed(2).replace('.', ',')}%)
                </span>
                <span className="font-mono text-[#FCA5A5] tabular-nums">
                  - {formatBRL(calc.valorTaxa)}
                </span>
              </div>
            )}

            <div className="pt-2 mt-1 border-t border-[#1D3549] flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-[#F4F7F9]">
                {transactionType === 'Despesa'
                  ? 'Valor Líquido a Pagar'
                  : 'Valor Líquido a Receber'}
              </span>
              <strong className="font-mono text-mono-lg font-bold text-[#18B818] tabular-nums">
                {formatBRL(calc.valorLiquido)}
              </strong>
            </div>
          </div>

          <footer className="pt-2 border-t border-[#1D3549] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-[#18B818] hover:bg-[#1FD01F] text-[#041508] font-medium text-label-lg disabled:opacity-50 transition-colors"
            >
              {submitting
                ? 'Salvando...'
                : confirmLabel ||
                  (mode === 'settle' ? 'Confirmar Baixa' : 'Confirmar Lançamento')}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
