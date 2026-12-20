import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  Disc,
  Droplets,
  Eye,
  EyeOff,
  Gauge,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Truck,
  Wrench,
  Zap,
} from 'lucide-react';
import { FULL_ADMIN_PERMISSIONS } from '../services/oficinaService';
import {
  createDefaultSiteContent,
  DEFAULT_PORTAL_SERVICE_CARDS,
  DEFAULT_STRUCTURE_HIGHLIGHTS,
} from '../services/supabaseMappers';
import {
  CatalogService,
  PortalServiceCardConfig,
  PortalServiceCardIcon,
  ShowcaseServiceItem,
  SiteContentConfig,
  StructureHighlight,
  UserPermissions,
  WorkshopSettings,
} from '../types';
import { convertImageToWebP } from '../utils/imageUtils';
import { Icon } from './Icon';
import { useToast } from './ToastProvider';
import { VitrinePreviewBadge } from './VitrinePreviewBadge';

interface VitrineViewProps {
  showcaseTitle: string;
  showcaseSubtitle: string;
  highlights: StructureHighlight[];
  showcaseItems: ShowcaseServiceItem[];
  siteContent?: SiteContentConfig;
  settings?: WorkshopSettings;
  services: CatalogService[];
  defaultLogoUrl?: string;
  permissions?: UserPermissions;
  onSaveShowcase: (payload: {
    showcaseTitle: string;
    showcaseSubtitle: string;
    highlights: StructureHighlight[];
    showcaseItems: ShowcaseServiceItem[];
    siteContent?: SiteContentConfig;
  }) => Promise<void>;
}

type VitrineSubTab = 'equipamentos' | 'servicos' | 'topo';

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

const SERVICE_CARD_ICON_OPTIONS: {
  value: PortalServiceCardIcon;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: 'wrench', label: 'Chave / Mecânica Diesel', icon: Wrench },
  { value: 'disc', label: 'Disco / Freios e Suspensão', icon: Disc },
  { value: 'cpu', label: 'Scanner / Injeção Eletrônica', icon: Cpu },
  { value: 'droplets', label: 'Lubrificante / Troca de Óleo', icon: Droplets },
  { value: 'gauge', label: 'Manômetro / Alinhamento', icon: Gauge },
  { value: 'truck', label: 'Caminhão / Linha Pesada', icon: Truck },
  { value: 'shield', label: 'Escudo / Garantia e Inspeção', icon: ShieldCheck },
  { value: 'zap', label: 'Elétrica / Alta Potência', icon: Zap },
];

function moveItem<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  const [removed] = copy.splice(index, 1);
  copy.splice(target, 0, removed);
  return copy;
}

export const VitrineView: React.FC<VitrineViewProps> = ({
  showcaseTitle,
  showcaseSubtitle,
  highlights,
  showcaseItems,
  siteContent,
  settings,
  services,
  defaultLogoUrl = '/logo-truck-center.jpeg',
  permissions = FULL_ADMIN_PERMISSIONS,
  onSaveShowcase,
}) => {
  const canEdit = permissions.configuracoes.editarVitrine;
  const [activeSubTab, setActiveSubTab] = useState<VitrineSubTab>('equipamentos');

  const buildInitialSiteContent = (): SiteContentConfig =>
    siteContent
      ? {
          ...siteContent,
          heroMetrics: siteContent.heroMetrics.map((m) => ({ ...m })),
          serviceCards: siteContent.serviceCards.map((c) => ({ ...c })),
        }
      : createDefaultSiteContent(settings, showcaseTitle, showcaseSubtitle);

  const [draftSiteContent, setDraftSiteContent] = useState<SiteContentConfig>(
    buildInitialSiteContent
  );
  const [draftHighlights, setDraftHighlights] = useState<StructureHighlight[]>(
    highlights.length > 0 ? highlights : DEFAULT_STRUCTURE_HIGHLIGHTS
  );
  const [draftItems, setDraftItems] = useState<ShowcaseServiceItem[]>(showcaseItems);

  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingCardId, setUploadingCardId] = useState<string | null>(null);

  useEffect(() => {
    if (siteContent) {
      setDraftSiteContent({
        ...siteContent,
        heroMetrics: siteContent.heroMetrics.map((m) => ({ ...m })),
        serviceCards: siteContent.serviceCards.map((c) => ({ ...c })),
      });
    } else {
      setDraftSiteContent(createDefaultSiteContent(settings, showcaseTitle, showcaseSubtitle));
    }
  }, [siteContent, settings, showcaseTitle, showcaseSubtitle]);

  useEffect(() => {
    setDraftHighlights(highlights.length > 0 ? highlights : DEFAULT_STRUCTURE_HIGHLIGHTS);
  }, [highlights]);

  useEffect(() => {
    setDraftItems(showcaseItems);
  }, [showcaseItems]);

  // ---------------------------------------------------------------------------
  // Handlers: Aba 1 — Equipamentos & Peças (showcase_items)
  // ---------------------------------------------------------------------------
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
      titulo: 'Novo Equipamento / Produto',
      descricao:
        'Descreva as especificações técnicas, aplicações na linha pesada e disponibilidade na oficina.',
      imagemUrl: defaultLogoUrl,
      badge: 'Equipamento',
      servicoRelacionado: services[0]?.nome || '',
      destaqueAcao: 'blue',
      preco: undefined,
      ativo: true,
    };
    setDraftItems((prev) => [...prev, newCard]);
  };

  const handleDeleteCard = (id: string) => {
    if (!canEdit) return;
    setDraftItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMoveShowcaseItem = (idx: number, dir: -1 | 1) => {
    if (!canEdit) return;
    setDraftItems((prev) => moveItem(prev, idx, dir));
  };

  const handleImageUpload = async (idx: number, cardId: string, file?: File) => {
    if (!canEdit || !file) return;
    setUploadingCardId(cardId);
    try {
      const webpBase64 = await convertImageToWebP(file, 1200, 0.8);
      handleCardChange(idx, 'imagemUrl', webpBase64);
      toast.success(
        'Imagem convertida e otimizada para WebP com sucesso. Clique em "Salvar Alterações" para publicar.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao otimizar a imagem.');
    } finally {
      setUploadingCardId(null);
    }
  };

  // ---------------------------------------------------------------------------
  // Handlers: Aba 2 — Cards de Serviços (site_content.service_cards)
  // ---------------------------------------------------------------------------
  const handleServiceCardChange = <K extends keyof PortalServiceCardConfig>(
    idx: number,
    field: K,
    value: PortalServiceCardConfig[K]
  ) => {
    setDraftSiteContent((prev) => ({
      ...prev,
      serviceCards: prev.serviceCards.map((card, i) =>
        i === idx ? { ...card, [field]: value } : card
      ),
    }));
  };

  const handleAddServiceCard = () => {
    if (!canEdit) return;
    const nextIdx = draftSiteContent.serviceCards.length + 1;
    const newCard: PortalServiceCardConfig = {
      id: `srv-card-${Date.now()}`,
      codigo: `${String(nextIdx).padStart(2, '0')}.`,
      titulo: 'Novo Serviço Especializado',
      specs: 'Especificação Técnica · Linha Pesada',
      descricao: 'Descreva o escopo técnico do serviço e os benefícios para caminhões e frotas.',
      icone: 'wrench',
      ativo: true,
      preSelecionarAgendamento: true,
      servicoRelacionado: services[0]?.nome || '',
      destaque: false,
    };
    setDraftSiteContent((prev) => ({
      ...prev,
      serviceCards: [...prev.serviceCards, newCard],
    }));
  };

  const handleMoveServiceCard = (idx: number, dir: -1 | 1) => {
    if (!canEdit) return;
    setDraftSiteContent((prev) => ({
      ...prev,
      serviceCards: moveItem(prev.serviceCards, idx, dir),
    }));
  };

  const handleDeleteServiceCard = (id: string) => {
    if (!canEdit) return;
    setDraftSiteContent((prev) => ({
      ...prev,
      serviceCards: prev.serviceCards.filter((c) => c.id !== id),
    }));
  };

  const handleRestoreDefaultServiceCards = () => {
    if (!canEdit) return;
    setDraftSiteContent((prev) => ({
      ...prev,
      serviceCards: DEFAULT_PORTAL_SERVICE_CARDS.map((c) => ({ ...c })),
    }));
    toast.success(
      'Cards padrão restaurados no rascunho. Clique em "Salvar Alterações" para publicar.'
    );
  };

  // ---------------------------------------------------------------------------
  // Handlers: Aba 3 — Topo, Métricas, Contato & Estrutura
  // ---------------------------------------------------------------------------
  const handleMetricChange = (
    idx: number,
    field: 'label' | 'value' | 'sublabel',
    val: string
  ) => {
    setDraftSiteContent((prev) => {
      const nextMetrics = [...prev.heroMetrics];
      while (nextMetrics.length < 3) {
        nextMetrics.push({ label: '', value: '', sublabel: '' });
      }
      nextMetrics[idx] = { ...nextMetrics[idx], [field]: val };
      return { ...prev, heroMetrics: nextMetrics };
    });
  };

  const handleHighlightChange = (
    idx: number,
    field: 'titulo' | 'descricao' | 'icone',
    value: string
  ) => {
    setDraftHighlights((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canEdit) return;
    setIsSaving(true);
    try {
      const sanitizedTitle =
        draftSiteContent.showcaseTitle.trim() || 'Estrutura Industrial & Padrão Técnico';
      const sanitizedSubtitle = draftSiteContent.showcaseSubtitle.trim();
      const nextSiteContent: SiteContentConfig = {
        ...draftSiteContent,
        id: 'main',
        showcaseTitle: sanitizedTitle,
        showcaseSubtitle: sanitizedSubtitle,
      };
      await onSaveShowcase({
        showcaseTitle: sanitizedTitle,
        showcaseSubtitle: sanitizedSubtitle,
        highlights: draftHighlights,
        showcaseItems: draftItems,
        siteContent: nextSiteContent,
      });
      toast.success(
        'Alterações publicadas com sucesso! O Portal do Cliente será atualizado em tempo real.'
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Não foi possível salvar as alterações da vitrine.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const activeItemsCount = draftItems.filter((i) => i.ativo !== false).length;
  const activeServicesCount = draftSiteContent.serviceCards.filter((c) => c.ativo).length;

  return (
    <form onSubmit={handleSaveAll} className="flex flex-col gap-gutter-xl">
      {/* Cabeçalho da Página */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-[#F4F7F9]">
            Gerenciar Vitrine &amp; Portal do Cliente
          </h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Edite o catálogo de equipamentos, os cards de serviços e os textos/contatos do topo do
            Portal com atualização imediata em tempo real.
          </p>
        </div>

        {canEdit && (
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-gutter-lg py-gutter-sm rounded-lg bg-[#18B818] text-[#041508] font-medium text-label-lg hover:bg-[#1FD01F] transition-colors shrink-0 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Publicando...' : 'Salvar Alterações'}</span>
          </button>
        )}
      </header>

      {!canEdit && (
        <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-md flex items-center gap-gutter-sm text-[var(--text-secondary)]">
          <Icon name="lock" className="text-[18px] text-[var(--color-blue-bright)] shrink-0" />
          <p className="font-body text-body-md">
            Visualização em modo somente leitura. Solicite ao administrador para habilitar alterações
            na vitrine.
          </p>
        </div>
      )}

      {/* Sub-abas da Vitrine */}
      <nav
        aria-label="Seções da Vitrine do Portal"
        className="flex flex-wrap gap-2 p-1.5 rounded-xl bg-[#0D1E2D] border border-[var(--border-color)]"
      >
        <button
          type="button"
          onClick={() => setActiveSubTab('equipamentos')}
          className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg font-label text-label-md transition-colors ${
            activeSubTab === 'equipamentos'
              ? 'bg-[#18B818] text-[#041508] font-bold'
              : 'text-[var(--text-secondary)] hover:text-[#F4F7F9] hover:bg-white/5'
          }`}
        >
          <Icon name="inventory_2" className="text-[18px]" />
          <span>
            Equipamentos &amp; Peças ({activeItemsCount}/{draftItems.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('servicos')}
          className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg font-label text-label-md transition-colors ${
            activeSubTab === 'servicos'
              ? 'bg-[#18B818] text-[#041508] font-bold'
              : 'text-[var(--text-secondary)] hover:text-[#F4F7F9] hover:bg-white/5'
          }`}
        >
          <Wrench className="w-4 h-4" />
          <span>
            Cards de Serviços ({activeServicesCount}/{draftSiteContent.serviceCards.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('topo')}
          className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg font-label text-label-md transition-colors ${
            activeSubTab === 'topo'
              ? 'bg-[#18B818] text-[#041508] font-bold'
              : 'text-[var(--text-secondary)] hover:text-[#F4F7F9] hover:bg-white/5'
          }`}
        >
          <Icon name="tune" className="text-[18px]" />
          <span>Topo, Métricas &amp; Contato</span>
        </button>
      </nav>

      <fieldset
        disabled={!canEdit}
        className="flex flex-col gap-gutter-xl border-0 p-0 m-0 min-w-0 disabled:opacity-90"
      >
        {/* =================================================================== */}
        {/* ABA 1: EQUIPAMENTOS & PEÇAS                                         */}
        {/* =================================================================== */}
        {activeSubTab === 'equipamentos' && (
          <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-4 md:p-5 shadow-sm flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2.5">
                <Icon name="photo_library" className="text-[20px] text-[#18B818]" />
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-headline text-title-md text-[#F4F7F9]">
                      Vitrine de Equipamentos e Produtos ({draftItems.length})
                    </h2>
                    <VitrinePreviewBadge
                      target="showcase-items"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <span className="font-body text-xs text-[var(--text-secondary)]">
                    Apenas itens marcados como &quot;Ativo no Portal&quot; são exibidos na página
                    pública.
                  </span>
                </div>
              </div>

              {canEdit && (
                <button
                  type="button"
                  onClick={handleAddCard}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#18B818]/15 text-[#2CE62C] border border-[#18B818]/40 font-label text-xs hover:bg-[#18B818] hover:text-[#041508] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Adicionar Equipamento / Peça</span>
                </button>
              )}
            </div>

            {draftItems.length === 0 ? (
              <div className="rounded-lg bg-[#06111A] border border-dashed border-[var(--border-color)] p-8 text-center flex flex-col items-center gap-3">
                <Icon name="inventory_2" className="text-[30px] text-[var(--text-secondary)]" />
                <p className="font-body text-sm text-[var(--text-secondary)] max-w-md">
                  Nenhum equipamento ou peça cadastrado no banco. No Portal do Cliente será exibido o
                  aviso de catálogo em atualização até que você adicione itens aqui.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {draftItems.map((card, idx) => {
                  const isActive = card.ativo !== false;
                  return (
                    <article
                      key={card.id}
                      className={`rounded-lg bg-[#06111A] border flex flex-col transition-opacity ${
                        isActive
                          ? 'border-[var(--border-color)]'
                          : 'border-white/10 opacity-75'
                      }`}
                    >
                      {/* Preview da Imagem */}
                      <div className="relative h-32 w-full rounded-t-lg bg-[#040B12] border-b border-[var(--border-color)] overflow-hidden">
                        <img
                          src={card.imagemUrl || defaultLogoUrl}
                          alt={card.titulo}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-32 object-cover"
                          onError={(e) => {
                            e.currentTarget.src = defaultLogoUrl;
                          }}
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#06111A]/90 border border-[#1D3549] font-mono text-[11px] text-[#F4F7F9]">
                          ITEM {String(idx + 1).padStart(2, '0')}
                          {card.badge ? ` · ${card.badge}` : ''}
                        </span>
                        <span
                          className={`absolute top-2 right-2 px-2 py-0.5 rounded font-label text-[11px] border ${
                            isActive
                              ? 'bg-[#0D2E1A]/95 text-[#2CE62C] border-[#18B818]/50'
                              : 'bg-[#27272A]/95 text-slate-300 border-white/15'
                          }`}
                        >
                          {isActive ? 'Ativo' : 'Oculto'}
                        </span>
                      </div>

                      <div className="p-3.5 flex flex-col gap-3 flex-1">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]/60">
                          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                            Card #{String(idx + 1).padStart(2, '0')} na Vitrine
                          </span>
                          <VitrinePreviewBadge
                            target="showcase-item"
                            activeIndex={idx}
                            align="right"
                            siteContent={draftSiteContent}
                            showcaseItems={draftItems}
                            highlights={draftHighlights}
                            settings={settings}
                            defaultLogoUrl={defaultLogoUrl}
                          />
                        </div>

                        {/* Controles de Imagem */}
                        {canEdit && (
                          <div className="flex flex-col gap-1.5 p-2 rounded-md bg-[#0D1E2D] border border-[var(--border-color)]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <label
                                className={`inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-transparent border border-white/10 text-slate-200 font-label text-xs hover:bg-white/5 hover:border-white/20 cursor-pointer transition-colors ${
                                  uploadingCardId === card.id
                                    ? 'opacity-75 pointer-events-none'
                                    : ''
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
                                onClick={() =>
                                  handleCardChange(idx, 'imagemUrl', defaultLogoUrl)
                                }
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
                              onChange={(e) =>
                                handleCardChange(idx, 'imagemUrl', e.target.value)
                              }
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
                              Categoria / Etiqueta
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
                              Valor (R$) — Opcional
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={
                                card.preco !== undefined && card.preco > 0
                                  ? String(card.preco)
                                  : ''
                              }
                              onChange={(e) => {
                                const raw = e.target.value;
                                const parsed = raw === '' ? undefined : Number(raw);
                                handleCardChange(
                                  idx,
                                  'preco',
                                  parsed !== undefined && Number.isFinite(parsed) && parsed > 0
                                    ? parsed
                                    : undefined
                                );
                              }}
                              placeholder="Sob Consulta"
                              className="w-full min-h-[34px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-mono text-xs focus:border-[#18B818] focus:outline-none"
                            />
                          </label>
                        </div>

                        <label className="flex flex-col gap-1">
                          <span className="font-label text-xs text-[var(--text-secondary)]">
                            Nome do Equipamento / Produto
                          </span>
                          <input
                            type="text"
                            required
                            value={card.titulo}
                            onChange={(e) => handleCardChange(idx, 'titulo', e.target.value)}
                            placeholder="Ex.: Scanner Texa Truck / Filtro Racor"
                            className="w-full min-h-[34px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                          />
                        </label>

                        <label className="flex flex-col gap-1">
                          <span className="font-label text-xs text-[var(--text-secondary)]">
                            Especificações / Descrição
                          </span>
                          <textarea
                            rows={2}
                            required
                            value={card.descricao}
                            onChange={(e) =>
                              handleCardChange(idx, 'descricao', e.target.value)
                            }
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

                        {/* Rodapé do Card: Ativo + Reordenar + Excluir */}
                        <div className="pt-2.5 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 mt-auto">
                          <button
                            type="button"
                            onClick={() => handleCardChange(idx, 'ativo', !isActive)}
                            className={`inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 rounded-lg border font-label text-xs transition-colors ${
                              isActive
                                ? 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/40 hover:bg-[#18B818]/20'
                                : 'bg-[#18181B] text-slate-300 border-white/15 hover:bg-white/5'
                            }`}
                          >
                            {isActive ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                            <span>{isActive ? 'Ativo no Portal' : 'Oculto'}</span>
                          </button>

                          {canEdit && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Mover para cima"
                                disabled={idx === 0}
                                onClick={() => handleMoveShowcaseItem(idx, -1)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/10 text-slate-300 hover:bg-white/5 disabled:opacity-35"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Mover para baixo"
                                disabled={idx === draftItems.length - 1}
                                onClick={() => handleMoveShowcaseItem(idx, 1)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/10 text-slate-300 hover:bg-white/5 disabled:opacity-35"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Excluir item"
                                onClick={() => handleDeleteCard(card.id)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-red-400/90 border border-white/10 hover:bg-red-500/10 hover:border-red-500/30 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* =================================================================== */}
        {/* ABA 2: CARDS DE SERVIÇOS (site_content.service_cards)               */}
        {/* =================================================================== */}
        {activeSubTab === 'servicos' && (
          <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-4 md:p-5 shadow-sm flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
              <div className="flex items-center gap-2.5">
                <Wrench className="w-5 h-5 text-[#18B818]" />
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-headline text-title-md text-[#F4F7F9]">
                      Cards da Seção &quot;Nossos Serviços&quot; ({draftSiteContent.serviceCards.length})
                    </h2>
                    <VitrinePreviewBadge
                      target="service-cards"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <span className="font-body text-xs text-[var(--text-secondary)]">
                    Configure numeração, título, descrição técnica, ícone, ordem e pré-seleção no
                    agendamento.
                  </span>
                </div>
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestoreDefaultServiceCards}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-transparent text-slate-300 border border-white/10 font-label text-xs hover:bg-white/5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar Padrão</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleAddServiceCard}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#18B818]/15 text-[#2CE62C] border border-[#18B818]/40 font-label text-xs hover:bg-[#18B818] hover:text-[#041508] transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Adicionar Card de Serviço</span>
                  </button>
                </div>
              )}
            </div>

            {draftSiteContent.serviceCards.length === 0 ? (
              <div className="rounded-lg bg-[#06111A] border border-dashed border-[var(--border-color)] p-8 text-center flex flex-col items-center gap-3">
                <Wrench className="w-7 h-7 text-[var(--text-secondary)]" />
                <p className="font-body text-sm text-[var(--text-secondary)]">
                  Nenhum card de serviço configurado. Adicione um card ou restaure os 5 serviços
                  padrão da oficina.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {draftSiteContent.serviceCards.map((card, idx) => {
                  const iconOpt =
                    SERVICE_CARD_ICON_OPTIONS.find((opt) => opt.value === card.icone) ||
                    SERVICE_CARD_ICON_OPTIONS[0];
                  const IconPreview = iconOpt.icon;
                  return (
                    <article
                      key={card.id}
                      className={`rounded-lg bg-[#06111A] border p-4 flex flex-col gap-3 transition-opacity ${
                        card.ativo
                          ? 'border-[var(--border-color)]'
                          : 'border-white/10 opacity-70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-color)]/70">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="w-9 h-9 rounded-md bg-[#0D1E2D] border border-[var(--border-color)] text-[#F59E0B] flex items-center justify-center shrink-0">
                            <IconPreview className="w-4 h-4" />
                          </div>
                          <span className="font-mono text-xs text-[#F4F7F9]">
                            {card.codigo || `${String(idx + 1).padStart(2, '0')}.`} · Posição #
                            {idx + 1}
                          </span>
                          <VitrinePreviewBadge
                            target="service-card-item"
                            activeIndex={idx}
                            siteContent={draftSiteContent}
                            showcaseItems={draftItems}
                            highlights={draftHighlights}
                            settings={settings}
                            defaultLogoUrl={defaultLogoUrl}
                          />
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleServiceCardChange(idx, 'ativo', !card.ativo)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-label ${
                              card.ativo
                                ? 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/40'
                                : 'bg-[#18181B] text-slate-300 border-white/15'
                            }`}
                          >
                            {card.ativo ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                            <span>{card.ativo ? 'Ativo' : 'Oculto'}</span>
                          </button>

                          {canEdit && (
                            <>
                              <button
                                type="button"
                                aria-label="Mover serviço para cima"
                                disabled={idx === 0}
                                onClick={() => handleMoveServiceCard(idx, -1)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-white/10 text-slate-300 hover:bg-white/5 disabled:opacity-35"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Mover serviço para baixo"
                                disabled={idx === draftSiteContent.serviceCards.length - 1}
                                onClick={() => handleMoveServiceCard(idx, 1)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-white/10 text-slate-300 hover:bg-white/5 disabled:opacity-35"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Remover card de serviço"
                                onClick={() => handleDeleteServiceCard(card.id)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-white/10 text-red-400 hover:bg-red-500/10"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-xs text-[var(--text-secondary)]">
                            Código / Numeração
                          </span>
                          <input
                            type="text"
                            required
                            maxLength={12}
                            value={card.codigo}
                            onChange={(e) =>
                              handleServiceCardChange(idx, 'codigo', e.target.value)
                            }
                            placeholder="Ex.: 01."
                            className="w-full min-h-[36px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-mono text-xs focus:border-[#18B818] focus:outline-none"
                          />
                        </label>

                        <label className="sm:col-span-2 flex flex-col gap-1">
                          <span className="font-label text-xs text-[var(--text-secondary)]">
                            Ícone do Card
                          </span>
                          <select
                            value={card.icone}
                            onChange={(e) =>
                              handleServiceCardChange(
                                idx,
                                'icone',
                                e.target.value as PortalServiceCardIcon
                              )
                            }
                            className="w-full min-h-[36px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                          >
                            {SERVICE_CARD_ICON_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-xs text-[var(--text-secondary)]">
                          Título do Serviço
                        </span>
                        <input
                          type="text"
                          required
                          value={card.titulo}
                          onChange={(e) =>
                            handleServiceCardChange(idx, 'titulo', e.target.value)
                          }
                          placeholder="Ex.: Mecânica Diesel Pesada"
                          className="w-full min-h-[38px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-sm focus:border-[#18B818] focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-xs text-[var(--text-secondary)]">
                          Linha de Especificações (separadas por · )
                        </span>
                        <input
                          type="text"
                          value={card.specs}
                          onChange={(e) =>
                            handleServiceCardChange(idx, 'specs', e.target.value)
                          }
                          placeholder="Ex.: Motores Diesel · Transmissão · Diferencial"
                          className="w-full min-h-[36px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-xs text-[var(--text-secondary)]">
                          Descrição Técnica
                        </span>
                        <textarea
                          rows={2}
                          required
                          value={card.descricao}
                          onChange={(e) =>
                            handleServiceCardChange(idx, 'descricao', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs leading-snug focus:border-[#18B818] focus:outline-none"
                        />
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-color)]/60 items-center">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={card.preSelecionarAgendamento}
                            onChange={(e) =>
                              handleServiceCardChange(
                                idx,
                                'preSelecionarAgendamento',
                                e.target.checked
                              )
                            }
                            className="w-4 h-4 rounded accent-[#18B818]"
                          />
                          <span className="font-label text-xs text-[#F4F7F9]">
                            Pré-selecionar no agendamento
                          </span>
                        </label>

                        <label className="flex flex-col gap-1">
                          <span className="font-label text-[11px] text-[var(--text-secondary)]">
                            Serviço vinculado no Catálogo
                          </span>
                          <select
                            disabled={!card.preSelecionarAgendamento}
                            value={card.servicoRelacionado || ''}
                            onChange={(e) =>
                              handleServiceCardChange(
                                idx,
                                'servicoRelacionado',
                                e.target.value
                              )
                            }
                            className="w-full min-h-[34px] px-2 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none disabled:opacity-50"
                          >
                            <option value="">Auto-corresponder por nome</option>
                            {services
                              .filter((s) => s.ativoOnline)
                              .map((srv) => (
                                <option key={srv.id} value={srv.nome}>
                                  {srv.nome}
                                </option>
                              ))}
                          </select>
                        </label>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* =================================================================== */}
        {/* ABA 3: TOPO, MÉTRICAS & CONTATO                                     */}
        {/* =================================================================== */}
        {activeSubTab === 'topo' && (
          <div className="flex flex-col gap-gutter-xl">
            {/* Hero Banner */}
            <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
              <div className="flex flex-wrap items-center gap-2.5 pb-gutter-md border-b border-[var(--border-color)]">
                <Icon name="campaign" className="text-[22px] text-[#18B818]" />
                <h2 className="font-headline text-headline-md text-[#F4F7F9]">
                  Hero Banner (Primeira Dobra do Portal)
                </h2>
                <VitrinePreviewBadge
                  target="hero"
                  siteContent={draftSiteContent}
                  showcaseItems={draftItems}
                  highlights={draftHighlights}
                  settings={settings}
                  defaultLogoUrl={defaultLogoUrl}
                />
              </div>

              <div className="grid grid-cols-1 gap-gutter-lg">
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="vitrine-hero-kicker"
                      className="font-label text-label-md text-[#F4F7F9]"
                    >
                      Selo Técnico Superior (Kicker)
                    </label>
                    <VitrinePreviewBadge
                      target="hero-kicker"
                      align="right"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <input
                    id="vitrine-hero-kicker"
                    type="text"
                    required
                    value={draftSiteContent.heroKicker}
                    onChange={(e) =>
                      setDraftSiteContent((prev) => ({
                        ...prev,
                        heroKicker: e.target.value,
                      }))
                    }
                    placeholder="Ex.: BR-101 · Atendimento Pesado & Frotas"
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="vitrine-hero-title"
                      className="font-label text-label-md text-[#F4F7F9]"
                    >
                      Título Principal do Hero
                    </label>
                    <VitrinePreviewBadge
                      target="hero-title"
                      align="right"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <input
                    id="vitrine-hero-title"
                    type="text"
                    required
                    value={draftSiteContent.heroTitle}
                    onChange={(e) =>
                      setDraftSiteContent((prev) => ({
                        ...prev,
                        heroTitle: e.target.value,
                      }))
                    }
                    placeholder="Ex.: Manutenção Pesada, Diagnóstico e Performance na BR-101"
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="vitrine-hero-subtitle"
                      className="font-label text-label-md text-[#F4F7F9]"
                    >
                      Subtítulo / Proposta de Valor
                    </label>
                    <VitrinePreviewBadge
                      target="hero-subtitle"
                      align="right"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <textarea
                    id="vitrine-hero-subtitle"
                    rows={3}
                    required
                    value={draftSiteContent.heroSubtitle}
                    onChange={(e) =>
                      setDraftSiteContent((prev) => ({
                        ...prev,
                        heroSubtitle: e.target.value,
                      }))
                    }
                    className="w-full px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Barra Técnica de 3 Indicadores / Métricas */}
            <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
              <div className="flex flex-wrap items-center gap-2.5 pb-gutter-md border-b border-[var(--border-color)]">
                <Icon name="analytics" className="text-[22px] text-[#18B818]" />
                <h2 className="font-headline text-headline-md text-[#F4F7F9]">
                  Barra de Indicadores Técnicos (3 Colunas do Hero)
                </h2>
                <VitrinePreviewBadge
                  target="metrics"
                  siteContent={draftSiteContent}
                  showcaseItems={draftItems}
                  highlights={draftHighlights}
                  settings={settings}
                  defaultLogoUrl={defaultLogoUrl}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[0, 1, 2].map((idx) => {
                  const metric = draftSiteContent.heroMetrics[idx] || {
                    label: '',
                    value: '',
                    sublabel: '',
                  };
                  return (
                    <div
                      key={idx}
                      className="rounded-lg bg-[#06111A] border border-[var(--border-color)] p-4 flex flex-col gap-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-[#F59E0B]">
                          Indicador #{idx + 1}
                        </span>
                        <VitrinePreviewBadge
                          target="metric-item"
                          activeIndex={idx}
                          align="right"
                          siteContent={draftSiteContent}
                          showcaseItems={draftItems}
                          highlights={draftHighlights}
                          settings={settings}
                          defaultLogoUrl={defaultLogoUrl}
                        />
                      </div>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-xs text-[var(--text-secondary)]">
                          Etiqueta Técnica (Ex.: 01 / Frota &amp; Carga)
                        </span>
                        <input
                          type="text"
                          required
                          value={metric.label}
                          onChange={(e) => handleMetricChange(idx, 'label', e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-xs text-[var(--text-secondary)]">
                          Destaque Principal (Ex.: Linha Pesada)
                        </span>
                        <input
                          type="text"
                          required
                          value={metric.value}
                          onChange={(e) => handleMetricChange(idx, 'value', e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-sm focus:border-[#18B818] focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-label text-xs text-[var(--text-secondary)]">
                          Descrição Curta
                        </span>
                        <input
                          type="text"
                          required
                          value={metric.sublabel}
                          onChange={(e) => handleMetricChange(idx, 'sublabel', e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1 rounded bg-[#0D1E2D] border border-[var(--border-color)] text-[#F4F7F9] font-body text-xs focus:border-[#18B818] focus:outline-none"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* WhatsApp Oficial, Endereço BR-101 & Horário de Atendimento */}
            <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
              <div className="flex flex-wrap items-center gap-2.5 pb-gutter-md border-b border-[var(--border-color)]">
                <Icon name="contact_phone" className="text-[22px] text-[#18B818]" />
                <h2 className="font-headline text-headline-md text-[#F4F7F9]">
                  Contato Oficial, Endereço na BR-101 e Horário
                </h2>
                <VitrinePreviewBadge
                  target="contact-footer"
                  siteContent={draftSiteContent}
                  showcaseItems={draftItems}
                  highlights={draftHighlights}
                  settings={settings}
                  defaultLogoUrl={defaultLogoUrl}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="vitrine-whatsapp-oficial"
                      className="font-label text-label-md text-[#F4F7F9]"
                    >
                      Número de WhatsApp Oficial (Portal)
                    </label>
                    <VitrinePreviewBadge
                      target="contact-whatsapp"
                      align="right"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <input
                    id="vitrine-whatsapp-oficial"
                    type="text"
                    value={draftSiteContent.whatsappOficial}
                    onChange={(e) =>
                      setDraftSiteContent((prev) => ({
                        ...prev,
                        whatsappOficial: e.target.value,
                      }))
                    }
                    placeholder="Ex.: (73) 98132-5402"
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-mono text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                  <span className="font-body text-xs text-[var(--text-secondary)]">
                    Usado nos botões &quot;Chamar no WhatsApp&quot; e &quot;Consultar
                    Disponibilidade&quot;.
                  </span>
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="vitrine-horario-atendimento"
                      className="font-label text-label-md text-[#F4F7F9]"
                    >
                      Horário de Atendimento (Texto Exibido)
                    </label>
                    <VitrinePreviewBadge
                      target="contact-hours"
                      align="right"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <input
                    id="vitrine-horario-atendimento"
                    type="text"
                    value={draftSiteContent.horarioAtendimento}
                    onChange={(e) =>
                      setDraftSiteContent((prev) => ({
                        ...prev,
                        horarioAtendimento: e.target.value,
                      }))
                    }
                    placeholder="Ex.: 08:00 às 18:00 · Seg a Sáb"
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2 flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="vitrine-endereco-br101"
                      className="font-label text-label-md text-[#F4F7F9]"
                    >
                      Endereço Completo na BR-101
                    </label>
                    <VitrinePreviewBadge
                      target="contact-address"
                      align="right"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <input
                    id="vitrine-endereco-br101"
                    type="text"
                    value={draftSiteContent.enderecoBr101}
                    onChange={(e) =>
                      setDraftSiteContent((prev) => ({
                        ...prev,
                        enderecoBr101: e.target.value,
                      }))
                    }
                    placeholder="Ex.: Rua do Contorno, nº 180, Nova Eunápolis, Eunápolis - BA"
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Seção Estrutura & 4 Diferenciais */}
            <section className="rounded-lg bg-[#0D1E2D] border border-[var(--border-color)] p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
              <div className="flex flex-wrap items-center gap-2.5 pb-gutter-md border-b border-[var(--border-color)]">
                <Icon name="verified" className="text-[22px] text-[#18B818]" />
                <h2 className="font-headline text-headline-md text-[#F4F7F9]">
                  Seção Estrutura &amp; 4 Diferenciais
                </h2>
                <VitrinePreviewBadge
                  target="structure"
                  siteContent={draftSiteContent}
                  showcaseItems={draftItems}
                  highlights={draftHighlights}
                  settings={settings}
                  defaultLogoUrl={defaultLogoUrl}
                />
              </div>

              <div className="grid grid-cols-1 gap-gutter-lg">
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="vitrine-estrutura-title"
                      className="font-label text-label-md text-[#F4F7F9]"
                    >
                      Título da Seção Estrutura
                    </label>
                    <VitrinePreviewBadge
                      target="structure-header"
                      align="right"
                      siteContent={draftSiteContent}
                      showcaseItems={draftItems}
                      highlights={draftHighlights}
                      settings={settings}
                      defaultLogoUrl={defaultLogoUrl}
                    />
                  </div>
                  <input
                    id="vitrine-estrutura-title"
                    type="text"
                    required
                    value={draftSiteContent.showcaseTitle}
                    onChange={(e) =>
                      setDraftSiteContent((prev) => ({
                        ...prev,
                        showcaseTitle: e.target.value,
                      }))
                    }
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </div>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Subtítulo da Seção Estrutura
                  </span>
                  <textarea
                    rows={2}
                    value={draftSiteContent.showcaseSubtitle}
                    onChange={(e) =>
                      setDraftSiteContent((prev) => ({
                        ...prev,
                        showcaseSubtitle: e.target.value,
                      }))
                    }
                    className="w-full px-gutter-md py-gutter-sm rounded-md bg-[#06111A] border border-[var(--border-color)] text-[#F4F7F9] font-body text-body-md focus:border-[#18B818] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
                {draftHighlights.map((hl, idx) => (
                  <div
                    key={hl.id}
                    className="rounded-lg bg-[#06111A] border border-[var(--border-color)] p-gutter-lg flex flex-col gap-gutter-md"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <div className="w-9 h-9 rounded-md bg-[#0D2E1A] border border-[#18B818]/40 text-[#18B818] flex items-center justify-center shrink-0">
                          <Icon name={hl.icone} className="text-[20px]" />
                        </div>
                        <span className="font-label text-label-md text-[var(--text-secondary)]">
                          Diferencial #{idx + 1}
                        </span>
                        <VitrinePreviewBadge
                          target="structure-item"
                          activeIndex={idx}
                          placement="top"
                          siteContent={draftSiteContent}
                          showcaseItems={draftItems}
                          highlights={draftHighlights}
                          settings={settings}
                          defaultLogoUrl={defaultLogoUrl}
                        />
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
                      <span className="font-label text-label-md text-[#F4F7F9]">
                        Descrição Curta
                      </span>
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
          </div>
        )}
      </fieldset>

      {/* Rodapé com Salvar Alterações */}
      {canEdit && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-gutter-xl py-gutter-sm rounded-lg bg-[#18B818] text-[#041508] font-medium text-label-lg hover:bg-[#1FD01F] transition-colors disabled:opacity-60"
          >
            <Save className="w-5 h-5" />
            <span>{isSaving ? 'Publicando...' : 'Salvar Alterações'}</span>
          </button>
        </div>
      )}
    </form>
  );
};
