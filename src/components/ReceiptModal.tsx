import React from 'react';
import { Orcamento, ServiceOrder, WorkshopSettings } from '../types';
import {
  addDaysISO,
  formatBRL,
  formatDateBR,
  formatWorkshopFullAddress,
  getOsTotals,
  normalizeOperatingHours,
} from '../utils/format';
import { sanitizeSafeImageSrc } from '../utils/security';
import { Icon } from './Icon';

interface ReceiptModalProps {
  order?: ServiceOrder | null;
  budget?: Orcamento | null;
  settings: WorkshopSettings;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  order = null,
  budget = null,
  settings,
  onClose,
}) => {
  const doc = order || budget;
  if (!doc) return null;

  const isBudget = !order && Boolean(budget);
  const { totalPecas, totalMao, totalGeral } = getOsTotals(doc.pecas, doc.mao);
  const validadeDias = isBudget && budget
    ? Math.max(1, Number(budget.validadeDias) || Number(settings.validadeOrcamentoDias) || 7)
    : Math.max(1, Number(settings.validadeOrcamentoDias) || 7);
  const dataEmissao = isBudget && budget ? budget.dataCriacao : order!.dataEntrada;
  const validadeData = isBudget && budget
    ? budget.dataValidade || addDaysISO(dataEmissao, validadeDias)
    : addDaysISO(dataEmissao, validadeDias);
  const fullAddress = formatWorkshopFullAddress(settings);
  const operatingHours = normalizeOperatingHours(
    settings.horarioAbertura,
    settings.horarioFechamento
  );
  const watermarkText = (settings.marcaDaguaTexto || settings.nome || '').trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-gutter-md md:p-gutter-xl overflow-y-auto flex items-start justify-center print:static print:bg-white print:p-0 print:block print:overflow-visible"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] shadow-xl p-gutter-xl flex flex-col gap-gutter-xl my-auto print:max-w-none print:bg-white print:text-black print:border-none print:shadow-none print:p-0 print:m-0">
        <div className="no-print flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-[var(--border-color)]">
          <h2 id="receipt-modal-title" className="font-title text-title-md text-[var(--text-primary)]">
            {isBudget
              ? 'Pré-visualização do Orçamento (A4)'
              : 'Pré-visualização do Comprovante (A4)'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar pré-visualização"
            className="w-[44px] h-[44px] rounded-lg bg-transparent text-slate-200 border border-white/10 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        {/* Folha A4 Simulada — estritamente fundo branco e texto preto para impressão limpa */}
        <div className="print-sheet relative overflow-hidden rounded-md border border-[#D1D5DB] p-gutter-xl bg-[#FFFFFF] text-[#000000] flex flex-col gap-gutter-lg print:border-none print:p-gutter-md">
          {settings.marcaDaguaAtiva && (
            <div
              aria-hidden="true"
              className="print-watermark pointer-events-none select-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 p-8 overflow-hidden"
            >
              {settings.marcaDaguaImagemUrl && (
                <img
                  src={sanitizeSafeImageSrc(settings.marcaDaguaImagemUrl, '/logo-truck-center.jpeg')}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="max-w-[260px] max-h-[260px] object-contain opacity-[0.09] grayscale"
                />
              )}
              {watermarkText && (
                <span className="print-watermark-text -rotate-[24deg] text-center font-headline font-extrabold uppercase tracking-[0.2em] text-3xl sm:text-5xl text-black/[0.08] whitespace-nowrap">
                  {watermarkText}
                </span>
              )}
            </div>
          )}

          <header className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-gutter-md pb-gutter-md border-b border-[#D1D5DB]">
            <div className="flex items-start gap-gutter-md">
              <div className="w-[56px] h-[56px] rounded-xl bg-white border border-[#D1D5DB] flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
                <img
                  src={sanitizeSafeImageSrc(settings.logoUrl, '/logo-truck-center.jpeg')}
                  alt={settings.nome}
                  width={56}
                  height={56}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex flex-col gap-0.5">
                <strong className="font-headline text-headline-md text-[#000000]">
                  {settings.nome}
                </strong>
                {settings.subtitulo && (
                  <span className="font-label text-label-md text-[#4B5563]">
                    {settings.subtitulo}
                  </span>
                )}
                <span className="font-body text-body-md text-[#374151]">
                  {fullAddress}
                </span>
                <span className="font-body text-body-md text-[#374151]">
                  CNPJ: {settings.cnpj} • {settings.telefone} • Atendimento: {operatingHours.abertura} às {operatingHours.fechamento}
                </span>
                {(settings.email || settings.instagram) && (
                  <span className="font-body text-label-md text-[#4B5563]">
                    {[settings.email, settings.instagram ? `Instagram: ${settings.instagram}` : '']
                      .filter(Boolean)
                      .join(' • ')}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-col sm:items-end gap-gutter-xs shrink-0">
              {isBudget && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded border border-[#111827] font-headline text-label-md tracking-wider uppercase text-[#000000]">
                  ORÇAMENTO
                </span>
              )}
              <span className="font-mono text-mono-lg text-[#000000] tabular-nums">
                {isBudget ? `ORC #${doc.number}` : `OS #${doc.number}`}
              </span>
              <span className="font-body text-body-md text-[#374151]">
                {isBudget ? `Emissão: ${formatDateBR(dataEmissao)}` : `Entrada: ${formatDateBR(dataEmissao)}`}
              </span>
              {!isBudget && order && (
                <span className="font-body text-body-md text-[#374151]">
                  {order.status === 'Entregue' && order.dataEntrega
                    ? `Entregue em: ${formatDateBR(order.dataEntrega)}`
                    : `Previsão: ${formatDateBR(order.previsaoEntrega)}${order.previsaoTexto ? ` (${order.previsaoTexto})` : ''}`}
                </span>
              )}
              <span className="font-body text-label-md text-[#000000] font-semibold">
                Validade do orçamento: {validadeDias} dias (até {formatDateBR(validadeData)})
              </span>
            </div>
          </header>

          {/* Dados do Carro e Cliente */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md p-gutter-md rounded border border-[#D1D5DB] bg-[#F9FAFB]">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[#374151]">Veículo</span>
              <span className="font-body text-body-md text-[#000000]">
                {doc.modelo} {doc.ano}
                {doc.cor && doc.cor !== '-' ? ` (${doc.cor})` : ''} • {doc.placa}
                {doc.km ? ` • KM ${doc.km}` : ''}
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[#374151]">Cliente</span>
              <span className="font-body text-body-md text-[#000000]">
                {doc.cliente}
                {doc.whatsapp ? ` • ${doc.whatsapp}` : ''}
              </span>
              {doc.cpfCnpj && (
                <span className="font-mono text-label-md text-[#374151]">
                  CPF/CNPJ: {doc.cpfCnpj}
                </span>
              )}
            </div>
          </div>

          {doc.informacoesVeiculo && doc.informacoesVeiculo.trim() && (
            <div className="rounded border border-[#111827] print-border-dark p-gutter-md bg-[#FFFFFF] flex flex-col gap-gutter-xs">
              <strong className="font-label text-label-md text-[#000000]">
                Informações do Veículo / Avarias Pré-existentes
              </strong>
              <p className="font-body text-body-md text-[#000000] whitespace-pre-line">
                {doc.informacoesVeiculo.trim()}
              </p>
            </div>
          )}

          {/* Itens Discriminados */}
          <div className="flex flex-col gap-gutter-md">
            {doc.pecas.length > 0 && (
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-label text-label-lg text-[#000000]">
                  Peças / Materiais
                </h3>
                <ul className="divide-y divide-[#D1D5DB] border-y border-[#D1D5DB]">
                  {doc.pecas.map((item) => (
                    <li
                      key={item.id}
                      className="py-gutter-xs flex items-center justify-between gap-gutter-md"
                    >
                      <span className="font-body text-body-md text-[#000000]">
                        {item.qtd}x {item.desc}
                      </span>
                      <span className="font-mono text-mono-md text-[#000000] tabular-nums shrink-0">
                        {formatBRL(item.qtd * item.unit)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {doc.mao.length > 0 && (
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-label text-label-lg text-[#000000]">Mão de Obra</h3>
                <ul className="divide-y divide-[#D1D5DB] border-y border-[#D1D5DB]">
                  {doc.mao.map((item) => (
                    <li
                      key={item.id}
                      className="py-gutter-xs flex items-center justify-between gap-gutter-md"
                    >
                      <span className="font-body text-body-md text-[#000000]">
                        {item.qtd}x {item.desc}
                      </span>
                      <span className="font-mono text-mono-md text-[#000000] tabular-nums shrink-0">
                        {formatBRL(item.qtd * item.unit)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {doc.pecas.length === 0 && doc.mao.length === 0 && (
              <p className="py-gutter-sm border-y border-[#D1D5DB] font-body text-body-md text-[#374151]">
                {doc.descricao} {isBudget ? '(Proposta de serviço)' : '(Avaliação técnica inicial)'}
              </p>
            )}

            <div className="flex flex-col gap-gutter-xs pt-gutter-xs">
              <div className="flex items-center justify-between text-[#374151]">
                <span className="font-body text-body-md">Subtotal Peças</span>
                <span className="font-mono text-mono-md tabular-nums">{formatBRL(totalPecas)}</span>
              </div>
              <div className="flex items-center justify-between text-[#374151]">
                <span className="font-body text-body-md">Subtotal Mão de Obra</span>
                <span className="font-mono text-mono-md tabular-nums">{formatBRL(totalMao)}</span>
              </div>
              <div className="flex items-center justify-between pt-gutter-sm border-t border-[#D1D5DB]">
                <strong className="font-title text-title-md text-[#000000]">
                  Valor Total Geral
                </strong>
                <strong className="font-headline text-headline-md text-[#000000] tabular-nums">
                  {formatBRL(totalGeral)}
                </strong>
              </div>
            </div>
          </div>

          {((!isBudget && order?.notaProgresso) || (isBudget && budget?.observacoes)) && (
            <div className="rounded border border-[#D1D5DB] p-gutter-md bg-[#FFFFFF]">
              <span className="font-label text-label-md text-[#374151] block mb-gutter-xs">
                {isBudget ? 'Observações e Condições do Orçamento' : 'Observações Técnicas'}
              </span>
              <p className="font-body text-body-md text-[#000000]">
                {isBudget ? budget?.observacoes : order?.notaProgresso}
              </p>
            </div>
          )}

          {/* Garantia configurável */}
          <div className="rounded border border-[#D1D5DB] bg-[#F9FAFB] p-gutter-md flex flex-col gap-gutter-xs">
            <strong className="font-label text-label-md text-[#000000]">
              {isBudget ? 'Condições Comerciais & Termo de Garantia' : 'Termo de Garantia'}
            </strong>
            {isBudget && (
              <p className="font-body text-label-md text-[#111827] font-semibold">
                Proposta válida por {validadeDias} dias (até {formatDateBR(validadeData)}). Valores sujeitos à conferência após desmontagem/aprovação.
              </p>
            )}
            <p className="font-body text-body-md text-[#374151] text-pretty">
              {settings.garantiaTexto}
            </p>
          </div>

          {/* Assinaturas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xl pt-gutter-xl">
            <div className="flex flex-col items-center gap-gutter-xs pt-gutter-lg border-t border-[#9CA3AF]">
              <span className="font-label text-label-md text-[#374151]">
                {isBudget
                  ? `Aprovação do Cliente (${doc.cliente})`
                  : `Assinatura do Cliente (${doc.cliente})`}
              </span>
            </div>
            <div className="flex flex-col items-center gap-gutter-xs pt-gutter-lg border-t border-[#9CA3AF]">
              <span className="font-label text-label-md text-[#374151]">
                Responsável Técnico — {settings.nome}
              </span>
            </div>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-end gap-gutter-md">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-gutter-xl py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-label-lg hover:bg-white/5 hover:border-white/20 transition-colors"
          >
            Fechar Pré-visualização
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-gutter-lg py-gutter-sm rounded-lg bg-[var(--color-green)] text-[#041508] font-medium text-label-lg hover:bg-[var(--color-green-hover)] inline-flex items-center gap-gutter-xs transition-colors"
          >
            <Icon name="print" className="text-[18px]" />
            <span>Imprimir Agora</span>
          </button>
        </div>
      </div>
    </div>
  );
};
