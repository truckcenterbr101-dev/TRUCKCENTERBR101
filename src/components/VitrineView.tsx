import React, { useEffect, useState } from 'react';
import { FULL_ADMIN_PERMISSIONS } from '../services/oficinaService';
import {
  CatalogService,
  ShowcaseServiceItem,
  StructureHighlight,
  UserPermissions,
} from '../types';
import { convertImageToWebP } from '../utils/imageUtils';
import { Icon } from './Icon';

interface VitrineViewProps {
  showcaseTitle: string;
  showcaseSubtitle: string;
  highlights: StructureHighlight[];
  showcaseItems: ShowcaseServiceItem[];
  services: CatalogService[];
  defaultLogoUrl?: string;
  permissions?: UserPermissions;
  onSaveShowcase: (payload: {
    showcaseTitle: string;
    showcaseSubtitle: string;
    highlights: StructureHighlight[];
    showcaseItems: ShowcaseServiceItem[];
  }) => Promise<void>;
}


const HIGHLIGHT_ICON_OPTIONS: { value: string; label: string }[] = [
  { value: 'precision_manufacturing', label: 'Maquinário / Equipamentos' },
  { value: 'verified', label: 'Garantia / Qualidade' },
  { value: 'local_shipping', label: 'Caminhões / Linha Pesada' },
  { value: 'smartphone', label: 'Celular / Acompanhamento' },
  { value: 'build', label: 'Ferramentas / Mecânica' },
  { value: 'engineering', label: 'Equipe Técnica' },
  { value: 'handyman', label: 'Manutenção Geral' },
  { value: 'tire_repair', label: 'Pneus / Suspensão' },
  { value: 'oil_barrel', label: 'Óleos e Lubrificantes' },
  { value: 'speed', label: 'Diagnóstico Rápido' },
  { value: 'shield', label: 'Segurança / Confiança' },
  { value: 'workspace_premium', label: 'Padrão Premium' },
  { value: 'schedule', label: 'Agilidade / Prazo' },
  { value: 'fact_check', label: 'Checklist / Inspeção' },
  { value: 'support_agent', label: 'Atendimento' },
  { value: 'car_repair', label: 'Box / Elevador' },
];

export const VitrineView: React.FC<VitrineViewProps> = ({
  showcaseTitle,
  showcaseSubtitle,
  highlights,
  showcaseItems,
  services,
  defaultLogoUrl = '/logo-truck-center.jpeg',
  permissions = FULL_ADMIN_PERMISSIONS,
  onSaveShowcase,
}) => {
  const canEdit = permissions.configuracoes.editarVitrine;
  const [draftTitle, setDraftTitle] = useState(showcaseTitle);
  const [draftSubtitle, setDraftSubtitle] = useState(showcaseSubtitle);
  const [draftHighlights, setDraftHighlights] = useState<StructureHighlight[]>(highlights);
  const [draftItems, setDraftItems] = useState<ShowcaseServiceItem[]>(showcaseItems);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingCardId, setUploadingCardId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraftTitle(showcaseTitle);
  }, [showcaseTitle]);

  useEffect(() => {
    setDraftSubtitle(showcaseSubtitle);
  }, [showcaseSubtitle]);

  useEffect(() => {
    setDraftHighlights(highlights);
  }, [highlights]);

  useEffect(() => {
    setDraftItems(showcaseItems);
  }, [showcaseItems]);

  const handleHighlightChange = (
    idx: number,
    field: 'titulo' | 'descricao' | 'icone',
    value: string
  ) => {
    setDraftHighlights((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleCardChange = <K extends keyof ShowcaseServiceItem>(
    idx: number,
    field: K,
    value: ShowcaseServiceItem[K]
  ) => {
    setDraftItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleAddCard = () => {
    if (!canEdit) return;
    const newCard: ShowcaseServiceItem = {
      id: `sc-${Date.now()}`,
      titulo: 'Novo Serviço / Equipamento',
      descricao:
        'Descreva o equipamento utilizado, os cuidados técnicos e o padrão de qualidade entregue ao cliente.',
      imagemUrl: defaultLogoUrl,
      badge: 'Destaque',
      servicoRelacionado: services[0]?.nome || '',
      destaqueAcao: 'blue',
    };
    setDraftItems((prev) => [...prev, newCard]);
    setFeedback(null);
  };

  const handleDeleteCard = (id: string) => {
    if (!canEdit) return;
    setDraftItems((prev) => prev.filter((item) => item.id !== id));
    setFeedback(null);
  };

  const handleImageUpload = async (idx: number, cardId: string, file?: File) => {
    if (!canEdit || !file) return;
    setErrorMsg(null);
    setUploadingCardId(cardId);
    try {
      const webpBase64 = await convertImageToWebP(file, 1200, 0.8);
      handleCardChange(idx, 'imagemUrl', webpBase64);
      setFeedback(
        'Imagem convertida e otimizada para WebP com sucesso. Clique em "Salvar Alterações" para publicar.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao otimizar a imagem.');
    } finally {
      setUploadingCardId(null);
    }
  };

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canEdit) return;
    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSaveShowcase({
        showcaseTitle: draftTitle.trim() || 'Nossa Estrutura, Máquinas e Qualidade',
        showcaseSubtitle: draftSubtitle.trim(),
        highlights: draftHighlights,
        showcaseItems: draftItems,
      });
      setFeedback(
        'Alterações da vitrine salvas com sucesso! O Portal do Cliente já está atualizado.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveAll} className="flex flex-col gap-gutter-xl">
      {/* Cabeçalho da Página */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-[#F4F7F9]">
            Editar Vitrine do Portal
          </h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Personalize o cabeçalho, os 4 diferenciais e os cards de serviços/máquinas exibidos no Portal do Cliente.
          </p>
        </div>

        {canEdit && (
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-lg py-gutter-sm rounded-lg bg-[#18B818] text-[#041508] font-medium text-label-lg hover:bg-[#1FD01F] transition-colors shrink-0 disabled:opacity-60"
          >
            <Icon name="save" className="text-[20px]" />
            <span>{isSaving ? 'Salvando...' : 'Salvar Alterações'}</span>
          </button>
        )}
      </header>

      {!canEdit && (
        <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-md flex items-center gap-gutter-sm text-[var(--text-secondary)]">
          <Icon name="lock" className="text-[18px] text-[var(--color-blue-bright)] shrink-0" />
          <p className="font-body text-body-md">
            Visualização em modo somente leitura. Solicite ao administrador para habilitar alterações na vitrine.
          </p>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-[#0D2E1A] text-[var(--color-green-bright)] p-gutter-md border border-[#18B818]/40 flex items-center justify-between gap-gutter-md"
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

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg bg-light-error-container text-light-on-error-container p-gutter-md border border-light-error/30 flex items-center justify-between gap-gutter-md"
        >
          <div className="flex items-center gap-gutter-sm">
            <Icon name="error" className="text-[20px] shrink-0" />
            <p className="font-body text-body-md">{errorMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="rounded-lg bg-transparent border border-white/10 px-3 py-1.5 font-label text-label-md text-slate-200 hover:bg-white/5 hover:border-white/20 transition-colors shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      <fieldset
        disabled={!canEdit}
        className="flex flex-col gap-gutter-xl border-0 p-0 m-0 min-w-0 disabled:opacity-90"
      >
      {/* 1. Cabeçalho da Seção */}
      <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
        <div className="flex items-center gap-gutter-sm pb-gutter-md border-b border-[var(--border-color)]">
          <Icon name="title" className="text-[22px] text-[#18B818]" />
          <h2 className="font-headline text-headline-md text-[#F4F7F9]">
            Cabeçalho da Seção
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-gutter-lg">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-[#F4F7F9]">
              Título Principal da Seção
            </span>
            <input
              type="text"
              required
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Ex.: Nossa Estrutura, Máquinas e Qualidade"
              className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-[#F4F7F9]">
              Subtítulo / Descrição de Apresentação
            </span>
            <textarea
              rows={2}
              value={draftSubtitle}
              onChange={(e) => setDraftSubtitle(e.target.value)}
              placeholder="Texto explicando o padrão de qualidade e estrutura da oficina..."
              className="w-full px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
            />
          </label>
        </div>
      </section>

      {/* 2. Os 4 Mini-Cards de Diferenciais */}
      <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
        <div className="flex items-center gap-gutter-sm pb-gutter-md border-b border-[var(--border-color)]">
          <Icon name="verified" className="text-[22px] text-[#18B818]" />
          <h2 className="font-headline text-headline-md text-[#F4F7F9]">
            Diferenciais da Oficina (4 Mini-Cards)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
          {draftHighlights.map((hl, idx) => (
            <div
              key={hl.id}
              className="rounded-lg bg-[#06111A] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <div className="w-9 h-9 rounded-md bg-[#0D2E1A] border border-[#18B818]/40 text-[#18B818] flex items-center justify-center shrink-0">
                    <Icon name={hl.icone} className="text-[20px]" />
                  </div>
                  <span className="font-label text-label-md text-[var(--text-secondary)]">
                    Diferencial #{idx + 1}
                  </span>
                </div>
                <select
                  aria-label={`Ícone do diferencial ${idx + 1}`}
                  value={hl.icone}
                  onChange={(e) => handleHighlightChange(idx, 'icone', e.target.value)}
                  className="min-h-[36px] max-w-[210px] px-gutter-sm py-1 rounded-md bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                >
                  {!HIGHLIGHT_ICON_OPTIONS.some((opt) => opt.value === hl.icone) && (
                    <option value={hl.icone}>{hl.icone}</option>
                  )}
                  {HIGHLIGHT_ICON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[#F4F7F9]">Título</span>
                <input
                  type="text"
                  required
                  value={hl.titulo}
                  onChange={(e) => handleHighlightChange(idx, 'titulo', e.target.value)}
                  className="w-full min-h-[42px] px-gutter-md py-gutter-xs rounded-md bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[#F4F7F9]">Descrição Curta</span>
                <textarea
                  rows={2}
                  required
                  value={hl.descricao}
                  onChange={(e) => handleHighlightChange(idx, 'descricao', e.target.value)}
                  className="w-full px-gutter-md py-gutter-xs rounded-md bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                />
              </label>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Cards de Apresentação (Serviços / Máquinas) */}
      <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-4 md:p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2.5">
            <Icon name="photo_library" className="text-[20px] text-[#0052CC]" />
            <div className="flex flex-col">
              <h2 className="font-headline text-title-md text-[#F4F7F9]">
                Cards da Vitrine ({draftItems.length})
              </h2>
              <span className="font-body text-xs text-[var(--text-secondary)]">
                Envie fotos reais das máquinas ou cole um link de imagem.
              </span>
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={handleAddCard}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-transparent text-slate-200 border border-white/10 font-label text-xs hover:bg-white/5 hover:border-white/20 transition-colors"
            >
              <Icon name="add" className="text-[16px] text-blue-400" />
              <span>Adicionar Novo Card</span>
            </button>
          )}
        </div>

        {draftItems.length === 0 ? (
          <div className="rounded-lg bg-[#06111A] border border-dashed border-[var(--border-color)] p-6 text-center flex flex-col items-center gap-2">
            <Icon name="photo_library" className="text-[28px] text-[var(--text-secondary)]" />
            <p className="font-body text-xs text-[var(--text-secondary)]">
              Nenhum card cadastrado na vitrine. Clique em &quot;Adicionar Novo Card&quot; para criar o primeiro.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {draftItems.map((card, idx) => (
              <article
                key={card.id}
                className="rounded-lg bg-[#06111A] border border-[var(--border-color)] overflow-hidden flex flex-col"
              >
                {/* Preview da Imagem Compacto */}
                <div className="relative h-28 w-full bg-[#040B12] border-b border-[var(--border-color)] overflow-hidden">
                  <img
                    src={card.imagemUrl || defaultLogoUrl}
                    alt={card.titulo}
                    className="w-full h-28 object-cover"
                    onError={(e) => {
                      e.currentTarget.src = defaultLogoUrl;
                    }}
                  />
                  {card.badge && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#06111A]/85 backdrop-blur-sm border border-[#1D3549] font-label text-[11px] text-[#F4F7F9]">
                      {card.badge}
                    </span>
                  )}
                  <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-[#06111A]/85 border border-[#1D3549] font-mono text-[11px] text-[var(--text-secondary)]">
                    #{idx + 1}
                  </span>
                </div>

                {/* Formulário Compacto do Card */}
                <div className="p-3 flex flex-col gap-2.5 flex-1">
                  {/* Controles de Imagem */}
                  {canEdit && (
                    <div className="flex flex-col gap-1.5 p-2 rounded-md bg-[#0D1E2D] border border-[var(--border-color)]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label
                          className={`inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-xs hover:bg-white/5 hover:border-white/20 cursor-pointer transition-colors ${
                            uploadingCardId === card.id ? 'opacity-75 pointer-events-none' : ''
                          }`}
                        >
                          <Icon
                            name={uploadingCardId === card.id ? 'hourglass_top' : 'upload'}
                            className="text-[14px] text-blue-400"
                          />
                          <span>
                            {uploadingCardId === card.id ? 'Otimizando...' : 'Enviar Foto'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingCardId === card.id}
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              handleImageUpload(idx, card.id, file);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => handleCardChange(idx, 'imagemUrl', defaultLogoUrl)}
                          className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-transparent text-slate-200 border border-white/10 font-label text-xs hover:bg-white/5 hover:border-white/20 transition-colors"
                        >
                          <Icon name="restart_alt" className="text-[14px]" />
                          <span>Logo Padrão</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        aria-label="URL da imagem"
                        value={
                          card.imagemUrl.startsWith('data:image/')
                            ? ''
                            : card.imagemUrl
                        }
                        onChange={(e) => handleCardChange(idx, 'imagemUrl', e.target.value)}
                        placeholder={
                          card.imagemUrl.startsWith('data:image/')
                            ? 'Foto enviada do dispositivo'
                            : 'Ou cole uma URL da imagem...'
                        }
                        className="w-full min-h-[32px] px-2.5 py-1 rounded bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-mono text-xs focus:border-[#18B818] focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-xs text-[var(--text-secondary)]">
                        Etiqueta / Badge
                      </span>
                      <input
                        type="text"
                        value={card.badge || ''}
                        onChange={(e) => handleCardChange(idx, 'badge', e.target.value)}
                        placeholder="Ex.: Scanner Diesel"
                        className="w-full min-h-[34px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-xs text-[var(--text-secondary)]">
                        Cor do Botão
                      </span>
                      <select
                        value={card.destaqueAcao || 'blue'}
                        onChange={(e) =>
                          handleCardChange(
                            idx,
                            'destaqueAcao',
                            e.target.value === 'green' ? 'green' : 'blue'
                          )
                        }
                        className="w-full min-h-[34px] px-2 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                      >
                        <option value="blue">Azul (#0052CC)</option>
                        <option value="green">Verde (#18B818)</option>
                      </select>
                    </label>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-xs text-[var(--text-secondary)]">
                      Título do Serviço / Máquina
                    </span>
                    <input
                      type="text"
                      required
                      value={card.titulo}
                      onChange={(e) => handleCardChange(idx, 'titulo', e.target.value)}
                      placeholder="Ex.: Diagnóstico Eletrônico"
                      className="w-full min-h-[34px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-xs text-[var(--text-secondary)]">Descrição</span>
                    <textarea
                      rows={2}
                      required
                      value={card.descricao}
                      onChange={(e) => handleCardChange(idx, 'descricao', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs leading-snug focus:border-[#18B818] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-xs text-[var(--text-secondary)]">
                      Serviço no Agendamento (Opcional)
                    </span>
                    <select
                      value={card.servicoRelacionado || ''}
                      onChange={(e) =>
                        handleCardChange(idx, 'servicoRelacionado', e.target.value)
                      }
                      className="w-full min-h-[34px] px-2 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                    >
                      <option value="">Padrão do formulário</option>
                      {services.map((srv) => (
                        <option key={srv.id} value={srv.nome}>
                          {srv.nome}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between gap-2 mt-auto">
                    <span
                      className={`inline-flex items-center px-2 py-1 rounded text-[11px] font-label ${
                        card.destaqueAcao === 'green'
                          ? 'bg-[#18B818] text-[#041508]'
                          : 'bg-[#0052CC] text-white'
                      }`}
                    >
                      Botão {card.destaqueAcao === 'green' ? 'Verde' : 'Azul'}
                    </span>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCard(card.id)}
                        className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-transparent text-red-400/90 border border-white/10 font-label text-xs hover:bg-red-500/10 hover:border-red-500/30 transition-colors"
                      >
                        <Icon name="delete" className="text-[14px]" />
                        <span>Excluir</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      </fieldset>

      {/* Rodapé com Salvar Alterações */}
      {canEdit && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-xl py-gutter-sm rounded-lg bg-[#18B818] text-[#041508] font-medium text-label-lg hover:bg-[#1FD01F] transition-colors disabled:opacity-60"
          >
            <Icon name="save" className="text-[20px]" />
            <span>{isSaving ? 'Salvando...' : 'Salvar Alterações'}</span>
          </button>
        </div>
      )}
    </form>
  );
};
