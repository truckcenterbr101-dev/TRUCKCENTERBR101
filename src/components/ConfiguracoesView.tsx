import React, { useEffect, useState } from 'react';
import { FULL_ADMIN_PERMISSIONS } from '../services/oficinaService';
import { UserPermissions, WorkshopSettings } from '../types';
import {
  APP_ALLOWED_OPERATING_TIMES,
  formatWorkshopFullAddress,
  normalizeOperatingHours,
} from '../utils/format';
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_PLACEHOLDER,
} from '../utils/formatters';
import { convertImageToWebP } from '../utils/imageUtils';
import { Icon } from './Icon';

interface ConfiguracoesViewProps {
  settings: WorkshopSettings;
  permissions?: UserPermissions;
  onUpdateSettings: (settings: WorkshopSettings) => Promise<void>;
}

const BRAZIL_UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

export const ConfiguracoesView: React.FC<ConfiguracoesViewProps> = ({
  settings,
  permissions = FULL_ADMIN_PERMISSIONS,
  onUpdateSettings,
}) => {
  const canEdit = permissions.configuracoes.editarOficina;
  const [draftSettings, setDraftSettings] = useState<WorkshopSettings>(settings);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isOptimizingLogo, setIsOptimizingLogo] = useState(false);
  const [isOptimizingWatermark, setIsOptimizingWatermark] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setPhoneError('');
    if (draftSettings.telefone.trim() && !isValidPhoneBR(draftSettings.telefone)) {
      setPhoneError(PHONE_ERROR_MESSAGE);
      return;
    }
    setIsSaving(true);
    setImageError(null);
    try {
      const sanitized: WorkshopSettings = {
        ...draftSettings,
        nome: draftSettings.nome.trim() || settings.nome,
        subtitulo: draftSettings.subtitulo.trim(),
        cnpj: draftSettings.cnpj.trim(),
        telefone: draftSettings.telefone.trim(),
        email: draftSettings.email.trim(),
        cep: draftSettings.cep.trim(),
        endereco: draftSettings.endereco.trim(),
        numero: draftSettings.numero.trim(),
        uf: draftSettings.uf.trim().toUpperCase(),
        instagram: draftSettings.instagram.trim(),
        validadeOrcamentoDias: Math.max(1, Number(draftSettings.validadeOrcamentoDias) || 7),
        ...(() => {
          const norm = normalizeOperatingHours(
            draftSettings.horarioAbertura,
            draftSettings.horarioFechamento
          );
          return {
            horarioAbertura: norm.abertura,
            horarioFechamento: norm.fechamento,
          };
        })(),
        marcaDaguaAtiva: Boolean(draftSettings.marcaDaguaAtiva),
        marcaDaguaTexto: draftSettings.marcaDaguaTexto.trim() || draftSettings.nome.trim(),
        marcaDaguaImagemUrl: draftSettings.marcaDaguaImagemUrl || '',
        garantiaTexto: draftSettings.garantiaTexto.trim(),
        logoUrl: draftSettings.logoUrl?.trim() || '/logo-truck-center.jpeg',
      };
      await onUpdateSettings(sanitized);
      setIsModalOpen(false);
      setFeedback(
        'Alterações salvas! Portal do Cliente, menu lateral e Comprovante A4 atualizados automaticamente.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setDraftSettings(settings);
    setImageError(null);
    setIsModalOpen(false);
  };

  const handleLogoUpload = async (file?: File) => {
    if (!file) return;
    setImageError(null);
    setIsOptimizingLogo(true);
    try {
      const webpBase64 = await convertImageToWebP(file, 1200, 0.8);
      setDraftSettings((prev) => ({ ...prev, logoUrl: webpBase64 }));
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Erro ao otimizar a logo.');
    } finally {
      setIsOptimizingLogo(false);
    }
  };

  const handleWatermarkUpload = async (file?: File) => {
    if (!file) return;
    setImageError(null);
    setIsOptimizingWatermark(true);
    try {
      const webpBase64 = await convertImageToWebP(file, 1200, 0.8);
      setDraftSettings((prev) => ({
        ...prev,
        marcaDaguaAtiva: true,
        marcaDaguaImagemUrl: webpBase64,
      }));
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : "Erro ao otimizar a imagem da marca d'água."
      );
    } finally {
      setIsOptimizingWatermark(false);
    }
  };

  const fullAddress = formatWorkshopFullAddress(settings);

  return (
    <section aria-label="Configurações da oficina" className="flex flex-col gap-gutter-lg w-full max-w-5xl">
      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg text-[var(--text-primary)]">
          Configurações
        </h1>
        <p className="font-body text-body-md text-[var(--text-secondary)]">
          Centralize os dados da empresa exibidos no Portal do Cliente, menu lateral e Comprovante A4.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-[#0D2E1A] text-[var(--color-green-bright)] p-gutter-md border border-[var(--color-green)]/40 flex items-center justify-between gap-gutter-sm w-full"
        >
          <div className="flex items-center gap-gutter-sm">
            <Icon name="check_circle" filled className="text-[20px] shrink-0" />
            <p className="font-body text-body-md">{feedback}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg bg-transparent border border-white/10 px-3 py-1.5 font-label text-label-md text-slate-200 hover:bg-white/5 hover:border-white/20 transition-colors shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Card Principal de Visualização em 2 Colunas */}
      <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl shadow-sm w-full flex flex-col gap-gutter-xl">
        <header className="flex items-center justify-between gap-gutter-md pb-gutter-lg border-b border-[var(--border-color)]">
          <div className="flex items-center gap-gutter-md">
            <div className="w-10 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[var(--color-blue-bright)] flex items-center justify-center shrink-0">
              <Icon name="business" className="text-[22px]" />
            </div>
            <div className="flex flex-col gap-0.5">
              <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                Dados da Oficina
              </h2>
              <p className="font-body text-body-md text-[var(--text-secondary)]">
                Informações cadastrais exibidas no portal e comprovantes
              </p>
            </div>
          </div>

          {canEdit ? (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setImageError(null);
                setDraftSettings(settings);
                setIsModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-gutter-xs min-h-[40px] px-gutter-md py-gutter-xs rounded-lg bg-[var(--color-blue)] text-white font-medium text-label-md hover:bg-[var(--color-blue-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              <Icon name="edit" className="text-[17px]" />
              <span>Editar</span>
            </button>
          ) : (
            <span className="font-label text-label-sm text-[var(--text-secondary)] shrink-0">
              Somente leitura
            </span>
          )}
        </header>

        {/* Grid de Visualização em 2 Colunas no Desktop */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6">
          <div className="flex items-start justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">Nome Fantasia</span>
            <div className="flex flex-col items-end text-right">
              <span className="font-title text-title-md text-[var(--text-primary)]">{settings.nome}</span>
              {settings.subtitulo && (
                <span className="font-body text-body-md text-[var(--text-secondary)]">{settings.subtitulo}</span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">CNPJ</span>
            <span className="font-mono text-mono-md text-[var(--text-primary)] tabular-nums">{settings.cnpj || 'Não informado'}</span>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">Telefone / WhatsApp</span>
            <span className="font-mono text-mono-md text-[var(--text-primary)] tabular-nums">{settings.telefone || 'Não informado'}</span>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">E-mail</span>
            <span className="font-body text-body-md text-[var(--text-primary)] break-all text-right">{settings.email || 'Não informado'}</span>
          </div>

          <div className="flex items-start justify-between gap-4 py-2 border-b border-[var(--border-color)]/60 md:col-span-2">
            <span className="font-label text-label-md text-[var(--text-secondary)]">Endereço Completo</span>
            <span className="font-body text-body-md text-[var(--text-primary)] text-right">{fullAddress || 'Não informado'}</span>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">Instagram</span>
            <span className="font-body text-body-md text-[var(--color-blue-bright)] break-all text-right">{settings.instagram || 'Não informado'}</span>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">Validade padrão do Orçamento</span>
            <span className="font-mono text-mono-md text-[var(--text-primary)] tabular-nums">{settings.validadeOrcamentoDias} dias</span>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">Horário de Funcionamento</span>
            <span className="font-mono text-mono-md text-[var(--text-primary)] tabular-nums">
              {(() => {
                const h = normalizeOperatingHours(settings.horarioAbertura, settings.horarioFechamento);
                return `${h.abertura} às ${h.fechamento}`;
              })()}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">Marca d&apos;água (A4)</span>
            <div className="flex items-center justify-end gap-2 text-right">
              {settings.marcaDaguaAtiva ? (
                <>
                  {settings.marcaDaguaImagemUrl && (
                    <img
                      src={settings.marcaDaguaImagemUrl}
                      alt=""
                      className="w-7 h-7 rounded border border-[var(--border-color)] object-contain bg-white/90 p-0.5 shrink-0"
                    />
                  )}
                  <span className="font-body text-body-md text-[var(--color-green-bright)]">
                    Ativada · &ldquo;{settings.marcaDaguaTexto || settings.nome}&rdquo;
                  </span>
                </>
              ) : (
                <span className="font-body text-body-md text-[var(--text-secondary)]">Desativada</span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border-color)]/60">
            <span className="font-label text-label-md text-[var(--text-secondary)]">Logo / Imagens da Oficina</span>
            <div className="flex items-center gap-2">
              <span className="font-body text-body-md text-[var(--text-secondary)]">
                {settings.logoUrl?.startsWith('data:image/')
                  ? 'Personalizada'
                  : settings.logoUrl === '/logo-truck-center.jpeg'
                    ? 'Logo padrão'
                    : 'Externa'}
              </span>
              <div className="w-10 h-10 rounded-lg bg-[#06111A] border border-[var(--border-color)] flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src={settings.logoUrl || '/logo-truck-center.jpeg'}
                  alt={settings.nome}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.src = '/logo-truck-center.jpeg';
                  }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2 md:col-span-2">
            <span className="font-label text-label-md text-[var(--text-secondary)]">
              Termo de Garantia (Comprovante A4)
            </span>
            <p className="font-body text-body-md text-[var(--text-primary)] leading-relaxed bg-[var(--bg-primary)] p-4 rounded-md border border-[var(--border-color)]">
              {settings.garantiaTexto}
            </p>
          </div>
        </div>
      </article>

      {/* Modal / Pop-up de Edição */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-edit-title"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm p-4 md:p-8 overflow-y-auto flex items-center justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCancelEdit();
          }}
        >
          <div className="w-full max-w-3xl rounded-xl bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] shadow-2xl p-6 md:p-8 flex flex-col gap-6 my-auto max-h-[90vh] overflow-y-auto">
            <header className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[var(--color-blue)] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Icon name="edit" className="text-[20px]" />
                </div>
                <h2 id="modal-edit-title" className="font-headline text-headline-md text-[var(--text-primary)]">
                  Editar Dados da Oficina
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCancelEdit}
                aria-label="Fechar modal"
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <form onSubmit={handleSaveSettings} className="flex flex-col gap-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Nome da Oficina</span>
                  <input
                    type="text"
                    required
                    value={draftSettings.nome}
                    onChange={(e) => setDraftSettings({ ...draftSettings, nome: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Especialidade / Subtítulo</span>
                  <input
                    type="text"
                    value={draftSettings.subtitulo}
                    onChange={(e) => setDraftSettings({ ...draftSettings, subtitulo: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-[var(--text-primary)]">CNPJ</span>
                  <input
                    type="text"
                    required
                    value={draftSettings.cnpj}
                    onChange={(e) => setDraftSettings({ ...draftSettings, cnpj: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Telefone / WhatsApp</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={15}
                    required
                    placeholder={PHONE_PLACEHOLDER}
                    value={draftSettings.telefone}
                    onChange={(e) => {
                      setDraftSettings({
                        ...draftSettings,
                        telefone: formatPhoneBR(e.target.value),
                      });
                      if (phoneError) setPhoneError('');
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] font-mono text-mono-md focus:outline-none ${
                      phoneError ? 'border-light-error focus:border-light-error' : 'border-[var(--border-color)] focus:border-[var(--color-green)]'
                    }`}
                  />
                  {phoneError && (
                    <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                      {phoneError}
                    </span>
                  )}
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-[var(--text-primary)]">E-mail</span>
                  <input
                    type="email"
                    value={draftSettings.email}
                    onChange={(e) => setDraftSettings({ ...draftSettings, email: e.target.value })}
                    placeholder="contato@oficina.com.br"
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Instagram</span>
                  <input
                    type="text"
                    value={draftSettings.instagram}
                    onChange={(e) => setDraftSettings({ ...draftSettings, instagram: e.target.value })}
                    placeholder="@truckcenterbr101"
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>

                <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <label className="flex flex-col gap-1.5 sm:col-span-2">
                    <span className="font-label text-label-md text-[var(--text-primary)]">CEP</span>
                    <input
                      type="text"
                      value={draftSettings.cep}
                      onChange={(e) => setDraftSettings({ ...draftSettings, cep: e.target.value })}
                      placeholder="45820-000"
                      className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-[var(--text-primary)]">Número</span>
                    <input
                      type="text"
                      value={draftSettings.numero}
                      onChange={(e) => setDraftSettings({ ...draftSettings, numero: e.target.value })}
                      placeholder="180"
                      className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-[var(--text-primary)]">UF</span>
                    <select
                      value={draftSettings.uf}
                      onChange={(e) => setDraftSettings({ ...draftSettings, uf: e.target.value })}
                      className="w-full min-h-[42px] px-2 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                    >
                      {BRAZIL_UFS.map((uf) => (
                        <option key={uf} value={uf}>
                          {uf}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="flex flex-col gap-1.5 md:col-span-2">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Endereço (Rua, Bairro e Cidade)</span>
                  <input
                    type="text"
                    required
                    value={draftSettings.endereco}
                    onChange={(e) => setDraftSettings({ ...draftSettings, endereco: e.target.value })}
                    placeholder="Rua do Contorno, Nova Eunápolis, Eunápolis"
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5 md:col-span-2">
                  <span className="font-label text-label-md text-[var(--text-primary)]">Validade padrão do Orçamento (em dias)</span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={draftSettings.validadeOrcamentoDias}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        validadeOrcamentoDias: Math.max(1, Number(e.target.value) || 7),
                      })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md tabular-nums focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Horário de Abertura (mín. 08:00)
                  </span>
                  <select
                    value={normalizeOperatingHours(draftSettings.horarioAbertura, draftSettings.horarioFechamento).abertura}
                    onChange={(e) => {
                      const nextOpen = e.target.value;
                      const currentClose = normalizeOperatingHours(
                        draftSettings.horarioAbertura,
                        draftSettings.horarioFechamento
                      ).fechamento;
                      setDraftSettings({
                        ...draftSettings,
                        horarioAbertura: nextOpen,
                        horarioFechamento: currentClose < nextOpen ? nextOpen : currentClose,
                      });
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                  >
                    {APP_ALLOWED_OPERATING_TIMES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Horário de Fechamento (máx. 18:00)
                  </span>
                  <select
                    value={normalizeOperatingHours(draftSettings.horarioAbertura, draftSettings.horarioFechamento).fechamento}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        horarioFechamento: e.target.value,
                      })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                  >
                    {APP_ALLOWED_OPERATING_TIMES.filter(
                      (t) =>
                        t >=
                        normalizeOperatingHours(
                          draftSettings.horarioAbertura,
                          draftSettings.horarioFechamento
                        ).abertura
                    ).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Marca d'água */}
                <div className="md:col-span-2 pt-4 border-t border-[var(--border-color)] flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label text-label-md text-[var(--text-primary)]">Marca d&apos;água no Comprovante A4</span>
                      <span className="font-body text-body-md text-[var(--text-secondary)]">Exibe texto ou imagem suave no fundo da folha de impressão.</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draftSettings.marcaDaguaAtiva}
                      onClick={() =>
                        setDraftSettings((prev) => ({
                          ...prev,
                          marcaDaguaAtiva: !prev.marcaDaguaAtiva,
                        }))
                      }
                      className={`min-h-[36px] px-4 py-1 rounded-lg border font-label text-label-md transition-colors shrink-0 ${
                        draftSettings.marcaDaguaAtiva
                          ? 'bg-[#18B818]/15 text-[#2CE62C] border-[#18B818]/40'
                          : 'bg-transparent text-slate-300 border-white/10 hover:bg-white/5 hover:border-white/20'
                      }`}
                    >
                      {draftSettings.marcaDaguaAtiva ? 'Ativada' : 'Desativada'}
                    </button>
                  </div>

                  {draftSettings.marcaDaguaAtiva && (
                    <div className="grid grid-cols-1 gap-3 pt-1">
                      <label className="flex flex-col gap-1.5">
                        <span className="font-label text-label-md text-[var(--text-secondary)]">Texto da Marca d&apos;água</span>
                        <input
                          type="text"
                          value={draftSettings.marcaDaguaTexto}
                          onChange={(e) =>
                            setDraftSettings({
                              ...draftSettings,
                              marcaDaguaTexto: e.target.value,
                            })
                          }
                          placeholder="TRUCK CENTER BR101"
                          className="w-full min-h-[40px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                        />
                      </label>

                      <div className="flex flex-wrap items-center gap-3">
                        {draftSettings.marcaDaguaImagemUrl && (
                          <img
                            src={draftSettings.marcaDaguaImagemUrl}
                            alt=""
                            className="w-10 h-10 rounded border border-[var(--border-color)] object-contain bg-white p-0.5 shrink-0"
                          />
                        )}
                        <label
                          className={`inline-flex items-center gap-2 min-h-[38px] px-3 py-1.5 rounded-lg bg-transparent text-slate-200 border border-white/10 font-label text-label-md hover:bg-white/5 hover:border-white/20 cursor-pointer transition-colors ${
                            isOptimizingWatermark ? 'opacity-70 pointer-events-none' : ''
                          }`}
                        >
                          <Icon
                            name={isOptimizingWatermark ? 'hourglass_top' : 'upload'}
                            className="text-[16px] text-blue-400"
                          />
                          <span>
                            {isOptimizingWatermark ? 'Otimizando...' : "Enviar Imagem Marca d'água"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isOptimizingWatermark}
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              handleWatermarkUpload(file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {draftSettings.marcaDaguaImagemUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftSettings({
                                ...draftSettings,
                                marcaDaguaImagemUrl: '',
                              })
                            }
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-transparent border border-white/10 text-red-400/90 font-label text-label-md hover:bg-red-500/10 hover:border-red-500/30 transition-colors"
                          >
                            <Icon name="delete" className="text-[16px]" />
                            <span>Remover Imagem</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Logo da Oficina */}
                <div className="md:col-span-2 pt-4 border-t border-[var(--border-color)] flex flex-col gap-3">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Logo da Oficina (Portal, Menu Lateral e Comprovante A4)
                  </span>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-16 h-16 rounded-xl bg-[#06111A] border border-[var(--border-color)] flex items-center justify-center shrink-0 overflow-hidden">
                      <img
                        src={draftSettings.logoUrl || '/logo-truck-center.jpeg'}
                        alt={draftSettings.nome}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = '/logo-truck-center.jpeg';
                        }}
                      />
                    </div>

                    <div className="flex-1 flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={`inline-flex items-center gap-2 min-h-[38px] px-3 py-1.5 rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-label-md hover:bg-white/5 hover:border-white/20 cursor-pointer transition-colors ${
                            isOptimizingLogo ? 'opacity-75 pointer-events-none' : ''
                          }`}
                        >
                          <Icon
                            name={isOptimizingLogo ? 'hourglass_top' : 'upload'}
                            className="text-[16px] text-blue-400"
                          />
                          <span>{isOptimizingLogo ? 'Otimizando...' : 'Enviar Logo'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isOptimizingLogo}
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              handleLogoUpload(file);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => {
                            setImageError(null);
                            setDraftSettings({
                              ...draftSettings,
                              logoUrl: '/logo-truck-center.jpeg',
                            });
                          }}
                          className="inline-flex items-center gap-2 min-h-[38px] px-3 py-1.5 rounded-lg bg-transparent text-slate-200 border border-white/10 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors"
                        >
                          <Icon name="restart_alt" className="text-[16px]" />
                          <span>Logo Padrão</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        value={
                          draftSettings.logoUrl?.startsWith('data:image/')
                            ? ''
                            : draftSettings.logoUrl || ''
                        }
                        onChange={(e) =>
                          setDraftSettings({ ...draftSettings, logoUrl: e.target.value })
                        }
                        placeholder={
                          draftSettings.logoUrl?.startsWith('data:image/')
                            ? 'Logo enviada e otimizada em WebP'
                            : '/logo-truck-center.jpeg ou URL'
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-label-md focus:border-[var(--color-green)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {imageError && (
                  <p role="alert" className="md:col-span-2 font-body text-body-md text-[#FCA5A5]">
                    {imageError}
                  </p>
                )}

                <label className="flex flex-col gap-1.5 md:col-span-2 pt-4 border-t border-[var(--border-color)]">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Texto do Termo de Garantia (Comprovante A4)
                  </span>
                  <textarea
                    rows={3}
                    required
                    value={draftSettings.garantiaTexto}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, garantiaTexto: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>
              </div>

              <footer className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2 rounded-lg bg-transparent text-slate-200 border border-white/10 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors"
                >
                  <span>Cancelar</span>
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isOptimizingLogo || isOptimizingWatermark}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-8 py-2 rounded-lg bg-[var(--color-green)] text-[#041508] font-medium text-label-lg hover:bg-[var(--color-green-hover)] disabled:opacity-60 transition-colors"
                >
                  <Icon name="save" className="text-[18px]" />
                  <span>{isSaving ? 'Salvando...' : 'Salvar Alterações'}</span>
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
