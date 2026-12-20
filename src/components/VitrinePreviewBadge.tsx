import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Truck,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_HERO_KICKER,
  DEFAULT_HERO_METRICS,
  DEFAULT_HERO_SUBTITLE,
  DEFAULT_HERO_TITLE,
  DEFAULT_SHOWCASE_SUBTITLE,
  DEFAULT_SHOWCASE_TITLE,
} from '../services/supabaseMappers';
import {
  ShowcaseServiceItem,
  SiteContentConfig,
  StructureHighlight,
  WorkshopSettings,
} from '../types';
import { formatBRL, formatWorkshopFullAddress, normalizeOperatingHours } from '../utils/format';

export type VitrinePreviewTarget =
  | 'hero'
  | 'hero-kicker'
  | 'hero-title'
  | 'hero-subtitle'
  | 'metrics'
  | 'metric-item'
  | 'service-cards'
  | 'service-card-item'
  | 'showcase-items'
  | 'showcase-item'
  | 'structure'
  | 'structure-header'
  | 'structure-item'
  | 'contact-footer'
  | 'contact-whatsapp'
  | 'contact-hours'
  | 'contact-address';

interface VitrinePreviewBadgeProps {
  target: VitrinePreviewTarget;
  label?: string;
  activeIndex?: number;
  siteContent: SiteContentConfig;
  showcaseItems: ShowcaseServiceItem[];
  highlights: StructureHighlight[];
  settings?: WorkshopSettings;
  defaultLogoUrl?: string;
  align?: 'left' | 'right';
  placement?: 'bottom' | 'top';
}

function getSectionCaption(target: VitrinePreviewTarget): {
  sectionTag: string;
  hint: string;
} {
  switch (target) {
    case 'hero':
    case 'hero-kicker':
    case 'hero-title':
    case 'hero-subtitle':
      return {
        sectionTag: 'Seção 01 • Primeira Dobra (Topo)',
        hint: 'Coluna principal de abertura do Portal do Cliente',
      };
    case 'metrics':
    case 'metric-item':
      return {
        sectionTag: 'Seção 01 • Barra de Métricas do Hero',
        hint: 'Faixa inferior de 3 indicadores técnicos do topo',
      };
    case 'service-cards':
    case 'service-card-item':
      return {
        sectionTag: 'Seção 02 • Bento Grid de Serviços',
        hint: 'Especialidades de linha pesada logo abaixo do Hero',
      };
    case 'showcase-items':
    case 'showcase-item':
      return {
        sectionTag: 'Seção 03 • Vitrine de Equipamentos',
        hint: 'Catálogo dinâmico de peças e produtos em 2 colunas',
      };
    case 'structure':
    case 'structure-header':
    case 'structure-item':
      return {
        sectionTag: 'Seção 04 • Estrutura & Diferenciais',
        hint: 'Bloco de autoridade + grid 2×2 de diferenciais',
      };
    case 'contact-footer':
    case 'contact-whatsapp':
    case 'contact-hours':
    case 'contact-address':
      return {
        sectionTag: 'Seção 01 & 05 • Contato, Pátio & Rodapé',
        hint: 'Exibido no cartão de Pátio do Hero, botões e rodapé',
      };
  }
}

export const VitrinePreviewBadge: React.FC<VitrinePreviewBadgeProps> = ({
  target,
  label = 'Ver na página',
  activeIndex = 0,
  siteContent,
  showcaseItems,
  highlights,
  settings,
  defaultLogoUrl = '/logo-truck-center.jpeg',
  align = 'left',
  placement = 'bottom',
}) => {
  const [hoverOpen, setHoverOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const isOpen = hoverOpen || focusOpen || pinnedOpen;

  useEffect(() => {
    if (!pinnedOpen) return;

    const handleDocPointer = (ev: MouseEvent | TouchEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(ev.target as Node)) {
        setPinnedOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setPinnedOpen(false);
        setFocusOpen(false);
      }
    };

    document.addEventListener('mousedown', handleDocPointer);
    document.addEventListener('touchstart', handleDocPointer, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleDocPointer);
      document.removeEventListener('touchstart', handleDocPointer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pinnedOpen]);

  const { sectionTag, hint } = getSectionCaption(target);

  const workshopName = settings?.nome?.trim() || 'TRUCK CENTER BR101';
  const heroKicker = siteContent.heroKicker.trim() || DEFAULT_HERO_KICKER;
  const heroTitle = siteContent.heroTitle.trim() || DEFAULT_HERO_TITLE;
  const heroSubtitle = siteContent.heroSubtitle.trim() || DEFAULT_HERO_SUBTITLE;

  const heroMetrics = [0, 1, 2].map((i) => ({
    label: siteContent.heroMetrics[i]?.label?.trim() || DEFAULT_HERO_METRICS[i].label,
    value: siteContent.heroMetrics[i]?.value?.trim() || DEFAULT_HERO_METRICS[i].value,
    sublabel: siteContent.heroMetrics[i]?.sublabel?.trim() || DEFAULT_HERO_METRICS[i].sublabel,
  }));

  const operatingHours = settings
    ? normalizeOperatingHours(settings.horarioAbertura, settings.horarioFechamento)
    : { abertura: '08:00', fechamento: '18:00' };
  const displayWhatsapp =
    siteContent.whatsappOficial.trim() || settings?.telefone?.trim() || '(73) 98132-5402';
  const displayHours =
    siteContent.horarioAtendimento.trim() ||
    `${operatingHours.abertura} às ${operatingHours.fechamento}`;
  const displayAddress =
    siteContent.enderecoBr101.trim() ||
    (settings ? formatWorkshopFullAddress(settings) : '') ||
    'Rodovia BR-101 · Atendimento Pesado';

  const showcaseTitleText = siteContent.showcaseTitle.trim() || DEFAULT_SHOWCASE_TITLE;
  const showcaseSubtitleText = siteContent.showcaseSubtitle.trim() || DEFAULT_SHOWCASE_SUBTITLE;

  const renderMiniature = () => {
    // 1. HERO & METRICS
    if (
      target === 'hero' ||
      target === 'hero-kicker' ||
      target === 'hero-title' ||
      target === 'hero-subtitle' ||
      target === 'metrics' ||
      target === 'metric-item'
    ) {
      const isHeroSection = target === 'hero';
      const isMetricsSection = target === 'metrics';
      const isMetricItem = target === 'metric-item';
      const highlightAllLeft = isHeroSection;

      return (
        <div className="rounded bg-[#071324] border border-[#1B365D] p-2.5 flex flex-col gap-2">
          {/* Mini Header */}
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#1B365D]/70 opacity-65">
            <div className="flex items-center gap-1">
              <div className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
              <span className="text-[8px] font-bold uppercase tracking-wider text-[#F8FAFC] truncate max-w-[110px]">
                {workshopName}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[7px] text-[#94A3B8]">
              <span>Serviços</span>
              <span>Vitrine</span>
              <span className="px-1 py-0.5 rounded bg-[#0D1F38] border border-[#1B365D] text-[#E2E8F0]">
                Oficina
              </span>
            </div>
          </div>

          {/* Hero Split */}
          <div className="grid grid-cols-12 gap-2 items-stretch">
            {/* Left 8 cols */}
            <div
              className={`col-span-8 rounded p-1.5 flex flex-col gap-1.5 transition-all ${
                highlightAllLeft
                  ? 'ring-2 ring-[#10B981] bg-[#0D1F38]/80'
                  : 'bg-transparent'
              }`}
            >
              <div
                className={`flex items-center gap-1 rounded px-1 py-0.5 ${
                  target === 'hero-kicker'
                    ? 'ring-2 ring-[#10B981] bg-[#0D1F38]'
                    : isHeroSection
                      ? ''
                      : 'opacity-70'
                }`}
              >
                <span className="w-2.5 h-[1.5px] bg-[#10B981] shrink-0" />
                <span className="text-[7px] font-semibold uppercase tracking-wider text-[#38BDF8] truncate">
                  {heroKicker}
                </span>
              </div>

              <div
                className={`rounded px-1 py-0.5 ${
                  target === 'hero-title'
                    ? 'ring-2 ring-[#10B981] bg-[#0D1F38]'
                    : isHeroSection
                      ? ''
                      : 'opacity-75'
                }`}
              >
                <p className="text-[11px] font-extrabold uppercase leading-[1.05] text-[#F8FAFC] line-clamp-2">
                  {heroTitle}
                </p>
              </div>

              <div
                className={`rounded px-1 py-0.5 ${
                  target === 'hero-subtitle'
                    ? 'ring-2 ring-[#10B981] bg-[#0D1F38]'
                    : isHeroSection
                      ? ''
                      : 'opacity-65'
                }`}
              >
                <p className="text-[7.5px] text-[#94A3B8] leading-snug line-clamp-2">
                  {heroSubtitle}
                </p>
              </div>

              <div className="flex items-center gap-1 pt-0.5 opacity-80">
                <span className="px-1.5 py-0.5 rounded bg-[#10B981] text-[#042F2E] text-[7px] font-bold uppercase">
                  Agendar Agora
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#0D1F38] border border-[#1B365D] text-[#F8FAFC] text-[7px]">
                  WhatsApp
                </span>
              </div>
            </div>

            {/* Right 4 cols (Pátio visual) */}
            <div className="col-span-4 rounded bg-[#0D1F38] border border-[#1B365D] p-1.5 flex flex-col justify-between opacity-55">
              <div className="flex items-center justify-center py-2 bg-[#071324] rounded border border-[#1B365D]/60">
                <Truck className="w-4 h-4 text-[#10B981]" />
              </div>
              <div className="flex flex-col gap-0.5 pt-1 border-t border-[#1B365D]">
                <span className="text-[6.5px] font-semibold uppercase text-[#10B981]">
                  Pátio Ativo
                </span>
                <span className="text-[6.5px] text-[#94A3B8] truncate">{displayHours}</span>
              </div>
            </div>
          </div>

          {/* 3-Column Metrics Strip */}
          <div
            className={`pt-1.5 border-t border-[#1B365D] grid grid-cols-3 gap-1.5 rounded p-1 ${
              isMetricsSection ? 'ring-2 ring-[#10B981] bg-[#0D1F38]/90' : ''
            }`}
          >
            {heroMetrics.map((m, idx) => {
              const isHighlighted =
                isMetricsSection || (isMetricItem && idx === activeIndex);
              return (
                <div
                  key={idx}
                  className={`rounded p-1 flex flex-col gap-0.5 transition-all ${
                    isMetricItem && idx === activeIndex
                      ? 'ring-2 ring-[#10B981] bg-[#0D1F38]'
                      : isHighlighted
                        ? 'bg-[#0D1F38]/60 border border-[#1B365D]'
                        : 'opacity-50'
                  }`}
                >
                  <span className="text-[6px] font-semibold uppercase tracking-wider text-[#38BDF8] truncate">
                    {m.label}
                  </span>
                  <span className="text-[8.5px] font-extrabold uppercase text-[#F8FAFC] truncate leading-tight">
                    {m.value}
                  </span>
                  <span className="text-[6px] text-[#94A3B8] truncate">{m.sublabel}</span>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 2. SERVICE CARDS (Bento Grid)
    if (target === 'service-cards' || target === 'service-card-item') {
      const cards = siteContent.serviceCards;
      const isSectionWide = target === 'service-cards';

      return (
        <div className="rounded bg-[#071324] border border-[#1B365D] p-2.5 flex flex-col gap-2">
          <div className="flex items-end justify-between gap-2 pb-1.5 border-b border-[#1B365D]">
            <div className="flex flex-col">
              <span className="text-[6.5px] font-semibold uppercase tracking-widest text-[#38BDF8]">
                Especialidades Técnicas
              </span>
              <span className="text-[10px] font-extrabold uppercase text-[#F8FAFC] leading-tight">
                Nossos Serviços de Linha Pesada
              </span>
            </div>
            <Wrench className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
          </div>

          {cards.length === 0 ? (
            <div className="rounded bg-[#0D1F38] border border-[#1B365D] ring-2 ring-[#10B981] p-2.5 text-[8px] text-[#94A3B8]">
              Sem cards ativos — exibe botão padrão &quot;Agendar Avaliação&quot;.
            </div>
          ) : (
            <div
              className={`grid grid-cols-12 gap-1.5 rounded p-0.5 ${
                isSectionWide ? 'ring-2 ring-[#10B981] bg-[#0D1F38]/30' : ''
              }`}
            >
              {cards.slice(0, 6).map((card, idx) => {
                const total = Math.min(cards.length, 6);
                const isLastOdd = total % 2 === 1 && idx === total - 1;
                const row = Math.floor(idx / 2);
                const isFirstInRow = idx % 2 === 0;
                const colSpan = isLastOdd
                  ? 'col-span-12'
                  : row % 2 === 0
                    ? isFirstInRow
                      ? 'col-span-7'
                      : 'col-span-5'
                    : isFirstInRow
                      ? 'col-span-5'
                      : 'col-span-7';
                const isTargetCard = target === 'service-card-item' && idx === activeIndex;
                const isHidden = !card.ativo;

                return (
                  <div
                    key={card.id || idx}
                    className={`${colSpan} rounded bg-[#0D1F38] border p-1.5 flex flex-col justify-between gap-1 ${
                      isTargetCard
                        ? 'ring-2 ring-[#10B981] border-[#10B981]'
                        : isSectionWide
                          ? 'border-[#1B365D]'
                          : 'border-[#1B365D] opacity-50'
                    } ${isHidden ? 'border-dashed opacity-45' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-extrabold text-[#10B981] leading-none">
                        {card.codigo || `${String(idx + 1).padStart(2, '0')}.`}
                      </span>
                      {isHidden && (
                        <span className="text-[6px] uppercase px-1 rounded bg-white/10 text-[#94A3B8]">
                          Oculto
                        </span>
                      )}
                    </div>
                    <p className="text-[8px] font-bold uppercase text-[#F8FAFC] leading-tight truncate">
                      {card.titulo || 'Título do Serviço'}
                    </p>
                    <span className="text-[6px] text-[#38BDF8] truncate">
                      {card.specs || 'Especificações técnicas'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    // 3. SHOWCASE ITEMS (Equipamentos & Peças)
    if (target === 'showcase-items' || target === 'showcase-item') {
      const isSectionWide = target === 'showcase-items';
      const displayed = showcaseItems.slice(0, 4);

      return (
        <div className="rounded bg-[#071324] border border-[#1B365D] p-2.5 flex flex-col gap-2">
          <div className="flex items-end justify-between gap-2 pb-1.5 border-b border-[#1B365D]">
            <div className="flex flex-col">
              <span className="text-[6.5px] font-semibold uppercase tracking-widest text-[#38BDF8]">
                Catálogo Técnico &amp; Equipamentos
              </span>
              <span className="text-[10px] font-extrabold uppercase text-[#F8FAFC] leading-tight">
                Vitrine de Equipamentos e Produtos
              </span>
            </div>
          </div>

          {displayed.length === 0 ? (
            <div className="rounded bg-[#0D1F38] border border-[#1B365D] ring-2 ring-[#10B981] p-2.5 text-[8px] text-[#94A3B8]">
              Catálogo vazio — exibe bloco &quot;Catálogo em atualização — consulte nossa equipe&quot;.
            </div>
          ) : (
            <div
              className={`grid grid-cols-2 gap-1.5 rounded p-0.5 ${
                isSectionWide ? 'ring-2 ring-[#10B981] bg-[#0D1F38]/30' : ''
              }`}
            >
              {displayed.map((item, idx) => {
                const isTargetCard = target === 'showcase-item' && idx === activeIndex;
                const isHidden = item.ativo === false;
                const priceText =
                  typeof item.preco === 'number' && item.preco > 0
                    ? formatBRL(item.preco)
                    : 'Sob Consulta';

                return (
                  <div
                    key={item.id || idx}
                    className={`rounded bg-[#0D1F38] border overflow-hidden flex flex-col ${
                      isTargetCard
                        ? 'ring-2 ring-[#10B981] border-[#10B981]'
                        : isSectionWide
                          ? 'border-[#1B365D]'
                          : 'border-[#1B365D] opacity-50'
                    } ${isHidden ? 'border-dashed opacity-45' : ''}`}
                  >
                    <div className="h-9 w-full bg-[#071324] border-b border-[#1B365D] relative overflow-hidden">
                      <img
                        src={item.imagemUrl || defaultLogoUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = defaultLogoUrl;
                        }}
                      />
                      <span className="absolute top-0.5 left-0.5 px-1 rounded bg-[#071324]/90 text-[6px] font-mono text-[#38BDF8]">
                        ITEM {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <div className="p-1.5 flex flex-col gap-0.5">
                      <span className="text-[8px] font-bold uppercase text-[#F8FAFC] truncate">
                        {item.titulo || 'Equipamento'}
                      </span>
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className="text-[8px] font-extrabold text-[#10B981] tabular-nums">
                          {priceText}
                        </span>
                        <span className="px-1 py-0.5 rounded bg-[#10B981] text-[#042F2E] text-[6px] font-bold uppercase">
                          Consultar
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {target === 'showcase-item' && activeIndex >= 4 && (
            <div className="rounded bg-[#0D1F38] border border-[#10B981] ring-1 ring-[#10B981] px-2 py-1 flex items-center justify-between gap-2">
              <span className="text-[7.5px] font-bold uppercase text-[#F8FAFC] truncate">
                ITEM {String(activeIndex + 1).padStart(2, '0')}:{' '}
                {showcaseItems[activeIndex]?.titulo || 'Equipamento'}
              </span>
              <span className="text-[7.5px] font-extrabold text-[#10B981] shrink-0">
                {typeof showcaseItems[activeIndex]?.preco === 'number' &&
                (showcaseItems[activeIndex]?.preco || 0) > 0
                  ? formatBRL(showcaseItems[activeIndex]!.preco!)
                  : 'Sob Consulta'}
              </span>
            </div>
          )}
        </div>
      );
    }

    // 4. STRUCTURE & 4 DIFERENCIAIS
    if (
      target === 'structure' ||
      target === 'structure-header' ||
      target === 'structure-item'
    ) {
      const isWholeSection = target === 'structure';
      const isHeader = target === 'structure-header';
      const isCard = target === 'structure-item';

      return (
        <div className="rounded bg-[#071324] border border-[#1B365D] p-2.5 flex flex-col gap-2">
          <div className="grid grid-cols-12 gap-2 items-start">
            {/* Coluna Esquerda: Título + Subtítulo + Garantia */}
            <div
              className={`col-span-5 rounded p-1.5 flex flex-col gap-1.5 ${
                isWholeSection || isHeader
                  ? 'ring-2 ring-[#10B981] bg-[#0D1F38]/80'
                  : 'opacity-55'
              }`}
            >
              <span className="text-[6px] font-semibold uppercase tracking-widest text-[#38BDF8] truncate">
                Por que escolher
              </span>
              <p className="text-[9.5px] font-extrabold uppercase text-[#F8FAFC] leading-tight line-clamp-2">
                {showcaseTitleText}
              </p>
              <p className="text-[7px] text-[#94A3B8] leading-snug line-clamp-2">
                {showcaseSubtitleText}
              </p>
              <div className="mt-0.5 rounded bg-[#0D1F38] border border-[#1B365D] p-1 flex items-center gap-1">
                <ShieldCheck className="w-2.5 h-2.5 text-[#38BDF8] shrink-0" />
                <span className="text-[6.5px] text-[#E2E8F0] truncate">
                  Garantia &amp; Frota
                </span>
              </div>
            </div>

            {/* Coluna Direita: Grid 2x2 de Diferenciais */}
            <div className="col-span-7 grid grid-cols-2 gap-1.5">
              {highlights.slice(0, 4).map((hl, idx) => {
                const isTargetCard = isCard && idx === activeIndex;
                return (
                  <div
                    key={hl.id || idx}
                    className={`rounded bg-[#0D1F38] border p-1.5 flex flex-col gap-0.5 ${
                      isTargetCard
                        ? 'ring-2 ring-[#10B981] border-[#10B981]'
                        : isWholeSection
                          ? 'border-[#1B365D]'
                          : 'border-[#1B365D] opacity-50'
                    }`}
                  >
                    <span className="text-[8px] font-extrabold text-[#10B981] leading-none">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <span className="text-[7.5px] font-bold uppercase text-[#F8FAFC] truncate">
                      {hl.titulo || `Diferencial #${idx + 1}`}
                    </span>
                    <span className="text-[6.5px] text-[#94A3B8] line-clamp-2 leading-tight">
                      {hl.descricao || 'Descrição técnica do diferencial'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // 5. CONTACT, HOURS & ADDRESS (Hero Pátio Box + Rodapé Institucional)
    return (
      <div className="rounded bg-[#071324] border border-[#1B365D] p-2.5 flex flex-col gap-2">
        {/* Top Reference: Hero Status Card */}
        <div className="rounded bg-[#0D1F38] border border-[#1B365D] p-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#1B365D]">
            <span className="inline-flex items-center gap-1 text-[7px] font-semibold uppercase text-[#10B981]">
              <CheckCircle2 className="w-2.5 h-2.5" />
              Cartão Pátio (Topo)
            </span>
            <span
              className={`font-mono text-[7px] px-1 py-0.5 rounded ${
                target === 'contact-hours'
                  ? 'ring-2 ring-[#10B981] bg-[#071324] text-[#F8FAFC]'
                  : 'text-[#E2E8F0]'
              }`}
            >
              {displayHours}
            </span>
          </div>

          <div
            className={`flex items-start gap-1 rounded px-1 py-0.5 ${
              target === 'contact-address'
                ? 'ring-2 ring-[#10B981] bg-[#071324]'
                : ''
            }`}
          >
            <MapPin className="w-2.5 h-2.5 text-[#38BDF8] shrink-0 mt-0.5" />
            <span className="text-[7px] text-[#E2E8F0] line-clamp-1">{displayAddress}</span>
          </div>

          <div
            className={`flex items-center justify-between gap-1 rounded px-1 py-0.5 ${
              target === 'contact-whatsapp' || target === 'contact-footer'
                ? 'ring-2 ring-[#10B981] bg-[#071324]'
                : ''
            }`}
          >
            <span className="inline-flex items-center gap-1 font-mono text-[7.5px] text-[#F8FAFC]">
              <Phone className="w-2.5 h-2.5 text-[#38BDF8]" />
              {displayWhatsapp}
            </span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#10B981] text-[#042F2E] text-[6.5px] font-bold uppercase">
              <MessageCircle className="w-2 h-2" />
              WhatsApp
            </span>
          </div>
        </div>

        {/* Bottom Reference: Institutional Footer */}
        <div
          className={`rounded bg-[#0D1F38]/70 border border-[#1B365D] p-2 grid grid-cols-2 gap-2 ${
            target === 'contact-footer' ? 'ring-2 ring-[#10B981]' : ''
          }`}
        >
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[7px] font-bold uppercase text-[#F8FAFC] truncate">
              Rodapé • Endereço
            </span>
            <span className="text-[6.5px] text-[#94A3B8] line-clamp-2">{displayAddress}</span>
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[7px] font-bold uppercase text-[#F8FAFC]">
              Contato Oficial
            </span>
            <span className="font-mono text-[7px] text-[#10B981] truncate">
              {displayWhatsapp}
            </span>
            <span className="text-[6.5px] text-[#94A3B8] truncate">{displayHours}</span>
          </div>
        </div>
      </div>
    );
  };

  const alignClass = align === 'right' ? 'right-0' : 'left-0';
  const placementClass = placement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2';

  return (
    <div
      ref={wrapperRef}
      className="relative inline-flex items-center shrink-0"
      onMouseEnter={() => setHoverOpen(true)}
      onMouseLeave={() => setHoverOpen(false)}
    >
      <span
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        aria-label={`${label} — ${sectionTag}`}
        onFocus={() => setFocusOpen(true)}
        onBlur={() => setFocusOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPinnedOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            setPinnedOpen((prev) => !prev);
          }
        }}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-label transition-colors select-none cursor-pointer ${
          isOpen
            ? 'bg-[#10B981]/15 border-[#10B981]/60 text-[#34D399]'
            : 'bg-[#06111A]/90 border-[#1B365D] text-[#94A3B8] hover:border-[#10B981]/50 hover:text-[#F8FAFC]'
        }`}
      >
        <Eye className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
        <span className="whitespace-nowrap">{label}</span>
      </span>

      {isOpen && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute ${placementClass} ${alignClass} z-50 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-lg bg-[#071324] border border-[#1B365D] shadow-[0_20px_50px_rgba(2,8,20,0.9)] p-2.5 flex flex-col gap-2`}
        >
          {/* Legenda de Localização */}
          <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-[#1B365D]">
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#10B981]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" />
                <span className="truncate">{sectionTag}</span>
              </span>
              <span className="text-[10px] text-[#94A3B8] leading-tight">{hint}</span>
            </div>
          </div>

          {/* Maquete fiel em miniatura */}
          {renderMiniature()}
        </div>
      )}
    </div>
  );
};
