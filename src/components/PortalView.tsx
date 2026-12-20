import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Disc,
  Droplets,
  Gauge,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  ShieldCheck,
  Truck,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import heroTruckImg from '../assets/images/hero_truck_workshop_1797688809039.webp';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  getOsChecklistProgress,
  getOsWorkflowStepIndex,
  oficinaService,
  OS_WORKFLOW_STEPS,
} from '../services/oficinaService';
import {
  createDefaultSiteContent,
  DEFAULT_HERO_KICKER,
  DEFAULT_HERO_METRICS,
  DEFAULT_HERO_SUBTITLE,
  DEFAULT_HERO_TITLE,
  DEFAULT_STRUCTURE_HIGHLIGHTS,
} from '../services/supabaseMappers';
import {
  AgendaSlot,
  CatalogService,
  PortalServiceCardConfig,
  PortalServiceCardIcon,
  ServiceOrder,
  ShowcaseServiceItem,
  SiteContentConfig,
  StructureHighlight,
  WorkshopSettings,
} from '../types';
import {
  addDaysISO,
  formatBRL,
  formatDateBR,
  formatInstagramUrl,
  formatWorkshopFullAddress,
  generateOperatingTimeSlots,
  getNowTimeSP,
  getOffsetDateSP,
  getOsTotals,
  getPhonePlaceholderFromSettings,
  getTodaySP,
  normalizeDigits,
  normalizeOperatingHours,
} from '../utils/format';
import {
  displayPlateBR,
  formatPhoneBR,
  formatPlateBR,
  isValidPhoneBR,
  isValidPlateBR,
  normalizePlateForDB,
  normalizeVehicleModel,
  PHONE_ERROR_MESSAGE,
  PHONE_PLACEHOLDER,
  PLATE_ERROR_MESSAGE,
  PLATE_PLACEHOLDER,
} from '../utils/formatters';
import {
  sanitizeMailtoAddress,
  sanitizePortalInputLive,
  sanitizePortalMultilineLive,
  sanitizePortalMultilineText,
  sanitizePortalText,
  sanitizePublicErrorMessage,
  sanitizeSafeImageSrc,
} from '../utils/security';
import { Icon } from './Icon';
import type { PortalLegalDocType } from './PortalLegalModal';
import { useToast } from './ToastProvider';

const PortalLegalModal = lazy(() =>
  import('./PortalLegalModal').then((m) => ({ default: m.PortalLegalModal }))
);

interface PortalViewProps {
  workshopOpen: boolean;
  settings: WorkshopSettings;
  services: CatalogService[];
  slots: AgendaSlot[];
  orders: ServiceOrder[];
  showcaseTitle?: string;
  showcaseSubtitle?: string;
  highlights?: StructureHighlight[];
  showcaseItems?: ShowcaseServiceItem[];
  siteContent?: SiteContentConfig;
  onBookAppointment: (payload: {
    nome: string;
    whatsapp: string;
    placa: string;
    modelo: string;
    servico: string;
    dataISO: string;
    horario: string;
    pin: string;
    informacoesVeiculo?: string;
  }) => Promise<{ order: ServiceOrder; slot: AgendaSlot }>;
}

const PORTAL_CARD_ICONS: Record<
  PortalServiceCardIcon,
  React.ComponentType<{ className?: string }>
> = {
  wrench: Wrench,
  disc: Disc,
  cpu: Cpu,
  droplets: Droplets,
  gauge: Gauge,
  shield: ShieldCheck,
  truck: Truck,
  zap: Zap,
};

function getBentoSpanClass(idx: number, total: number): string {
  if (total <= 1) return 'lg:col-span-12';
  if (total % 2 === 1 && idx === total - 1) return 'lg:col-span-12';
  const row = Math.floor(idx / 2);
  const isEvenRow = row % 2 === 0;
  const isFirstInRow = idx % 2 === 0;
  if (isEvenRow) {
    return isFirstInRow ? 'lg:col-span-7' : 'lg:col-span-5';
  }
  return isFirstInRow ? 'lg:col-span-5' : 'lg:col-span-7';
}

export const PortalView: React.FC<PortalViewProps> = ({
  workshopOpen,
  settings,
  services,
  slots,
  orders,
  showcaseTitle = 'Estrutura Industrial & Padrão Técnico',
  showcaseSubtitle = 'Tecnologia de diagnóstico, ferramental pesado e pátio estruturado para manter sua frota rodando com previsibilidade.',
  highlights = [],
  showcaseItems = [],
  siteContent,
  onBookAppointment,
}) => {
  const { toast } = useToast();
  const todaySP = getTodaySP();
  const defaultDateSP = getOffsetDateSP(1);
  const [activeTab, setActiveTab] = useState<'agendar' | 'acompanhar'>('agendar');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const bookingAreaRef = useRef<HTMLDivElement | null>(null);

  const activeServices = useMemo(
    () => services.filter((s) => s.ativoOnline).map((s) => s.nome),
    [services]
  );

  const operatingHours = useMemo(
    () => normalizeOperatingHours(settings.horarioAbertura, settings.horarioFechamento),
    [settings.horarioAbertura, settings.horarioFechamento]
  );
  const portalTimeSlots = useMemo(
    () => generateOperatingTimeSlots(operatingHours.abertura, operatingHours.fechamento),
    [operatingHours.abertura, operatingHours.fechamento]
  );
  const nowSP = getNowTimeSP();

  const [nome, setNome] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [servico, setServico] = useState(activeServices[0] || '');
  const [dataISO, setDataISO] = useState(defaultDateSP);
  const [horario, setHorario] = useState(operatingHours.abertura);
  const [informacoesVeiculo, setInformacoesVeiculo] = useState('');
  const [pin, setPin] = useState('');
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [privacyError, setPrivacyError] = useState('');
  const [legalModalDoc, setLegalModalDoc] = useState<PortalLegalDocType>(null);
  const [bookingTrap, setBookingTrap] = useState('');
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [bookingCooldownSeconds, setBookingCooldownSeconds] = useState(0);
  const bookingSubmitLockRef = useRef(false);
  const [bookingWhatsappError, setBookingWhatsappError] = useState('');
  const [bookingPlacaError, setBookingPlacaError] = useState('');

  const phonePlaceholder = PHONE_PLACEHOLDER || getPhonePlaceholderFromSettings(settings.telefone);
  const maxBookingDateSP = useMemo(() => addDaysISO(todaySP, 180), [todaySP]);
  const safeLogoSrc = useMemo(
    () => sanitizeSafeImageSrc(settings.logoUrl, '/logo-truck-center.jpeg'),
    [settings.logoUrl]
  );
  const [failedShowcaseIds, setFailedShowcaseIds] = useState<Record<string, boolean>>({});

  // Tracking form state
  const [trackWhatsapp, setTrackWhatsapp] = useState('');
  const [trackWhatsappError, setTrackWhatsappError] = useState('');
  const [trackPin, setTrackPin] = useState('');
  const [trackPinError, setTrackPinError] = useState('');
  const [trackTrap, setTrackTrap] = useState('');
  const [isSubmittingTracking, setIsSubmittingTracking] = useState(false);
  const [trackCooldownSeconds, setTrackCooldownSeconds] = useState(0);
  const trackingSubmitLockRef = useRef(false);
  const trackingFailedAttemptsRef = useRef<number[]>([]);
  const [trackValidated, setTrackValidated] = useState(false);
  const [trackedCustomerName, setTrackedCustomerName] = useState('');
  const [trackedOrders, setTrackedOrders] = useState<ServiceOrder[]>([]);
  const [trackedSlots, setTrackedSlots] = useState<AgendaSlot[]>([]);

  const [liveSiteContent, setLiveSiteContent] = useState<SiteContentConfig>(
    () => siteContent || createDefaultSiteContent(settings, showcaseTitle, showcaseSubtitle)
  );
  const [liveShowcaseItems, setLiveShowcaseItems] = useState<ShowcaseServiceItem[]>(showcaseItems);
  const [liveHighlights, setLiveHighlights] = useState<StructureHighlight[]>(highlights);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    if (siteContent) {
      setLiveSiteContent(siteContent);
    } else {
      setLiveSiteContent(createDefaultSiteContent(settingsRef.current, showcaseTitle, showcaseSubtitle));
    }
  }, [siteContent, showcaseTitle, showcaseSubtitle]);

  useEffect(() => {
    setLiveShowcaseItems(showcaseItems);
  }, [showcaseItems]);

  useEffect(() => {
    setLiveHighlights(highlights);
  }, [highlights]);

  const hasInitialSiteContent = Boolean(siteContent);

  useEffect(() => {
    let active = true;
    let realtimeDebounceTimer: number | null = null;

    const syncPublicPortal = async () => {
      try {
        const fresh = await oficinaService.fetchPublicPortalContent(settingsRef.current);
        if (!active) return;
        setLiveSiteContent(fresh.siteContent);
        setLiveShowcaseItems(fresh.showcaseItems);
        setLiveHighlights(fresh.highlights);
      } catch {
        // Fallback silencioso mantendo dados locais/padrão
      }
    };

    const scheduleRealtimeSync = () => {
      if (realtimeDebounceTimer !== null) {
        window.clearTimeout(realtimeDebounceTimer);
      }
      realtimeDebounceTimer = window.setTimeout(() => {
        realtimeDebounceTimer = null;
        void syncPublicPortal();
      }, 300);
    };

    // Evita consulta redundante na abertura inicial quando App.tsx já carregou site_content
    if (!hasInitialSiteContent) {
      void syncPublicPortal();
    }

    if (!isSupabaseConfigured) {
      return () => {
        active = false;
        if (realtimeDebounceTimer !== null) {
          window.clearTimeout(realtimeDebounceTimer);
        }
      };
    }

    const sb = getSupabaseClient();
    const channel = sb
      .channel('portal-vitrine-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'site_content' },
        scheduleRealtimeSync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'showcase_items' },
        scheduleRealtimeSync
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'structure_highlights' },
        scheduleRealtimeSync
      )
      .subscribe();

    return () => {
      active = false;
      if (realtimeDebounceTimer !== null) {
        window.clearTimeout(realtimeDebounceTimer);
      }
      void sb.removeChannel(channel);
    };
  }, [hasInitialSiteContent]);

  // Dados institucionais e links de contato sanitizados (priorizando ADM > Configurações da Oficina)
  const workshopName = settings.nome.trim() || 'TRUCK CENTER BR101';
  const fullAddress =
    liveSiteContent.enderecoBr101.trim() || formatWorkshopFullAddress(settings);
  const phoneDisplay =
    liveSiteContent.whatsappOficial.trim() || settings.telefone.trim();
  const displayOperatingHours =
    liveSiteContent.horarioAtendimento.trim() ||
    `${operatingHours.abertura} às ${operatingHours.fechamento}`;
  const phoneDigits = normalizeDigits(phoneDisplay);
  const whatsappBaseUrl =
    phoneDigits.length >= 10 && phoneDigits.length <= 11
      ? `https://wa.me/55${phoneDigits}`
      : phoneDigits.length >= 12 && phoneDigits.startsWith('55')
        ? `https://wa.me/${phoneDigits}`
        : null;
  const phoneHref = whatsappBaseUrl || (phoneDigits ? `tel:${phoneDigits}` : null);
  const cnpjDisplay = settings.cnpj.trim();
  const emailDisplay = settings.email.trim();
  const safeMailto = sanitizeMailtoAddress(emailDisplay) || 'truckcenterbr101@gmail.com';
  const instagramDisplay = settings.instagram.trim();
  const igUrl = instagramDisplay ? formatInstagramUrl(instagramDisplay) : null;

  const buildWhatsappUrl = (customText?: string): string | null => {
    if (!whatsappBaseUrl) return null;
    if (!customText) return whatsappBaseUrl;
    return `${whatsappBaseUrl}?text=${encodeURIComponent(customText)}`;
  };

  const heroWhatsappHref = buildWhatsappUrl(
    `Olá, equipe ${workshopName}! Preciso de atendimento / orçamento para veículo pesado.`
  );

  const heroKicker = liveSiteContent.heroKicker.trim() || DEFAULT_HERO_KICKER;
  const heroTitle = liveSiteContent.heroTitle.trim() || DEFAULT_HERO_TITLE;
  const heroSubtitle = liveSiteContent.heroSubtitle.trim() || DEFAULT_HERO_SUBTITLE;
  const heroMetrics = useMemo(
    () =>
      (liveSiteContent.heroMetrics.length > 0
        ? liveSiteContent.heroMetrics
        : DEFAULT_HERO_METRICS
      ).slice(0, 3),
    [liveSiteContent.heroMetrics]
  );

  const visibleServiceCards = useMemo(
    () =>
      liveSiteContent.serviceCards.filter(
        (card) => card.ativo !== false && Boolean(card.titulo && card.titulo.trim())
      ),
    [liveSiteContent.serviceCards]
  );

  const visibleShowcaseItems = useMemo(
    () =>
      liveShowcaseItems.filter((item) => {
        if (item.ativo === false) return false;
        return Boolean(item.titulo && item.titulo.trim());
      }),
    [liveShowcaseItems]
  );

  const resolvedShowcaseTitle =
    liveSiteContent.showcaseTitle.trim() || showcaseTitle;
  const resolvedShowcaseSubtitle =
    liveSiteContent.showcaseSubtitle.trim() || showcaseSubtitle;

  const displayedHighlights = useMemo(
    () => (liveHighlights.length > 0 ? liveHighlights : DEFAULT_STRUCTURE_HIGHLIGHTS),
    [liveHighlights]
  );

  useEffect(() => {
    if (bookingCooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setBookingCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [bookingCooldownSeconds]);

  useEffect(() => {
    if (trackCooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setTrackCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [trackCooldownSeconds]);

  useEffect(() => {
    if (activeServices.length === 0) {
      if (servico !== '') setServico('');
      return;
    }
    if (!activeServices.includes(servico)) {
      setServico(activeServices[0]);
    }
  }, [activeServices, servico]);

  const [liveAvailability, setLiveAvailability] = useState<{
    dateISO: string;
    slots: AgendaSlot[];
  } | null>(null);

  const refreshAvailabilityForDate = async (targetDateISO: string) => {
    if (!targetDateISO) return;
    try {
      const freshSlots = await oficinaService.getPublicAgendaAvailability(targetDateISO);
      setLiveAvailability({ dateISO: targetDateISO, slots: freshSlots });
    } catch {
      // Fallback silencioso para os slots já carregados no estado
    }
  };

  const slotsDateSignature = useMemo(
    () =>
      slots
        .filter((s) => s.dateISO === dataISO)
        .map((s) => `${s.time}:${s.status}:${s.agendaStatus || ''}`)
        .sort()
        .join('|'),
    [slots, dataISO]
  );

  useEffect(() => {
    let active = true;
    if (!dataISO) return;
    oficinaService
      .getPublicAgendaAvailability(dataISO)
      .then((freshSlots) => {
        if (!active) return;
        setLiveAvailability({ dateISO: dataISO, slots: freshSlots });
      })
      .catch(() => {
        // Mantém fallback dos slots já carregados
      });
    return () => {
      active = false;
    };
  }, [dataISO, slotsDateSignature]);

  const occupiedTimesForDate = useMemo(() => {
    const sourceSlots =
      liveAvailability && liveAvailability.dateISO === dataISO
        ? liveAvailability.slots
        : slots.filter((s) => s.dateISO === dataISO);
    const set = new Set<string>();
    sourceSlots.forEach((s) => {
      const isOccupiedOrBlocked =
        s.status === 'bloqueado' ||
        (s.status === 'ocupado' && s.agendaStatus !== 'Cancelado' && s.agendaStatus !== 'Falta');
      if (isOccupiedOrBlocked) {
        set.add(s.time);
      }
    });
    return set;
  }, [liveAvailability, slots, dataISO]);

  const unavailableTimesForDate = useMemo(() => {
    const unavailable = new Set<string>(occupiedTimesForDate);
    if (dataISO === todaySP) {
      portalTimeSlots.forEach((slotTime) => {
        if (slotTime <= nowSP) unavailable.add(slotTime);
      });
    }
    return unavailable;
  }, [occupiedTimesForDate, dataISO, todaySP, portalTimeSlots, nowSP]);

  useEffect(() => {
    if (!horario || !portalTimeSlots.includes(horario) || unavailableTimesForDate.has(horario)) {
      const firstFree = portalTimeSlots.find((t) => !unavailableTimesForDate.has(t));
      setHorario(firstFree || '');
    }
  }, [unavailableTimesForDate, portalTimeSlots, horario]);

  useEffect(() => {
    if (!trackValidated) return;
    let active = true;
    oficinaService
      .findCustomerTracking(trackWhatsapp, trackPin)
      .then((res) => {
        if (!active) return;
        if (res.valid) {
          setTrackedCustomerName(res.customerName || '');
          setTrackedOrders(res.orders);
          setTrackedSlots(res.upcomingSlots);
        }
      })
      .catch((err) => {
        if (!active) return;
        toast.error(
          sanitizePublicErrorMessage(
            err,
            'Não foi possível atualizar o acompanhamento do veículo. Tente novamente em instantes.'
          )
        );
      });
    return () => {
      active = false;
    };
  }, [orders, slots, trackValidated, trackWhatsapp, trackPin]);

  const scrollToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollToBooking = (tab: 'agendar' | 'acompanhar' = 'agendar') => {
    setMobileMenuOpen(false);
    setActiveTab(tab);
    window.setTimeout(() => {
      bookingAreaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const findMatchingCatalogService = (
    keywords: string[],
    preferredExact?: string
  ): { matchedName: string; exactOrKeywordMatch: boolean } => {
    if (preferredExact && activeServices.includes(preferredExact)) {
      return { matchedName: preferredExact, exactOrKeywordMatch: true };
    }
    const normalizedServices = activeServices.map((name) => ({
      raw: name,
      norm: name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase(),
    }));
    for (const kw of keywords) {
      const found = normalizedServices.find((item) => item.norm.includes(kw));
      if (found) {
        return { matchedName: found.raw, exactOrKeywordMatch: true };
      }
    }
    return {
      matchedName: activeServices[0] || '',
      exactOrKeywordMatch: false,
    };
  };

  const handleRequestCoreService = (card: PortalServiceCardConfig) => {
    if (card.preSelecionarAgendamento) {
      const normalizedSource = `${card.titulo} ${card.specs}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      const keywords = normalizedSource
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4);
      const { matchedName, exactOrKeywordMatch } = findMatchingCatalogService(
        keywords,
        card.servicoRelacionado
      );
      if (matchedName) {
        setServico(matchedName);
      }
      if (!exactOrKeywordMatch) {
        setInformacoesVeiculo((prev) => {
          const prefix = `Serviço solicitado: ${card.titulo}`;
          if (prev.includes(card.titulo)) return prev;
          return prev.trim() ? `${prefix}\n${prev.trim()}` : prefix;
        });
      }
    }
    scrollToBooking('agendar');
  };

  const handleBookFromShowcase = (card: ShowcaseServiceItem) => {
    const keywords = card.titulo
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    const { matchedName } = findMatchingCatalogService(keywords, card.servicoRelacionado);
    if (matchedName) {
      setServico(matchedName);
    }
    setInformacoesVeiculo((prev) => {
      const note = `Interesse na Vitrine: ${card.titulo}`;
      if (prev.includes(card.titulo)) return prev;
      return prev.trim() ? `${note}\n${prev.trim()}` : note;
    });
    scrollToBooking('agendar');
  };

  const runTrackingLookup = async (
    phone: string,
    pinCode: string,
    options?: { skipCooldown?: boolean }
  ) => {
    if (trackingSubmitLockRef.current) return;
    if (!options?.skipCooldown && trackCooldownSeconds > 0) {
      toast.error(`Aguarde ${trackCooldownSeconds}s antes de realizar uma nova consulta.`);
      return;
    }

    setTrackWhatsappError('');
    setTrackPinError('');

    const cleanPin = String(pinCode || '').replace(/\D/g, '').slice(0, 4);
    let hasValidationError = false;

    if (!isValidPhoneBR(phone)) {
      setTrackWhatsappError(PHONE_ERROR_MESSAGE);
      hasValidationError = true;
    }
    if (cleanPin.length !== 4) {
      setTrackPinError('Informe o PIN numérico de exatamente 4 dígitos.');
      hasValidationError = true;
    }
    if (hasValidationError) {
      setTrackValidated(false);
      setTrackedOrders([]);
      setTrackedSlots([]);
      setTrackedCustomerName('');
      toast.error('Verifique o WhatsApp e o PIN de 4 dígitos informados.');
      return;
    }

    trackingSubmitLockRef.current = true;
    setIsSubmittingTracking(true);
    try {
      const res = await oficinaService.findCustomerTracking(formatPhoneBR(phone), cleanPin);
      if (!res.valid) {
        const nowMs = Date.now();
        trackingFailedAttemptsRef.current = [
          ...trackingFailedAttemptsRef.current.filter((ts) => nowMs - ts < 60_000),
          nowMs,
        ];
        const cooldown = trackingFailedAttemptsRef.current.length >= 5 ? 15 : 3;
        setTrackCooldownSeconds(cooldown);

        setTrackValidated(false);
        setTrackedOrders([]);
        setTrackedSlots([]);
        setTrackedCustomerName('');
        toast.error(
          `Nenhum veículo encontrado com este WhatsApp e PIN. Confira os dados cadastrados ou ${
            phoneDisplay
              ? `fale com a oficina (${phoneDisplay})`
              : 'fale com a recepção da oficina'
          }.`
        );
        return;
      }
      trackingFailedAttemptsRef.current = [];
      setTrackCooldownSeconds(2);
      setTrackValidated(true);
      setTrackedCustomerName(res.customerName || '');
      setTrackedOrders(res.orders);
      setTrackedSlots(res.upcomingSlots);
    } catch (err) {
      setTrackCooldownSeconds(3);
      setTrackValidated(false);
      setTrackedOrders([]);
      setTrackedSlots([]);
      setTrackedCustomerName('');
      toast.error(
        sanitizePublicErrorMessage(
          err,
          'Não foi possível consultar seu veículo no momento. Tente novamente em instantes.'
        )
      );
    } finally {
      trackingSubmitLockRef.current = false;
      setIsSubmittingTracking(false);
    }
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bookingSubmitLockRef.current || isSubmittingBooking) return;
    if (bookingTrap.trim() !== '') {
      return;
    }
    if (bookingCooldownSeconds > 0) {
      toast.error(`Aguarde ${bookingCooldownSeconds}s antes de enviar outro agendamento.`);
      return;
    }

    setBookingWhatsappError('');
    setBookingPlacaError('');
    setPrivacyError('');

    const cleanNome = sanitizePortalText(nome, 100);
    const cleanModelo = sanitizePortalText(normalizeVehicleModel(modelo), 80);
    const cleanInfo = sanitizePortalMultilineText(informacoesVeiculo, 400);
    const cleanPin = pin.replace(/\D/g, '').slice(0, 4);

    let hasFieldError = false;
    if (!isValidPhoneBR(whatsapp)) {
      setBookingWhatsappError(PHONE_ERROR_MESSAGE);
      hasFieldError = true;
    }
    if (!isValidPlateBR(placa)) {
      setBookingPlacaError(PLATE_ERROR_MESSAGE);
      hasFieldError = true;
    }
    if (hasFieldError) {
      toast.error('Confira o WhatsApp e a placa do veículo antes de confirmar.');
      return;
    }

    if (activeServices.length === 0) {
      toast.error(
        `Nenhum serviço disponível para agendamento online no momento. ${
          phoneDisplay
            ? `Fale com a oficina (${phoneDisplay}).`
            : 'Fale com a recepção da oficina.'
        }`
      );
      return;
    }
    if (!servico || !activeServices.includes(servico)) {
      toast.error('Selecione um tipo de serviço disponível.');
      return;
    }
    if (cleanNome.length < 3) {
      toast.error('Informe seu nome completo (mínimo 3 caracteres).');
      return;
    }
    if (cleanModelo.length < 2) {
      toast.error('Informe o modelo do veículo.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataISO) || dataISO < todaySP || dataISO > maxBookingDateSP) {
      toast.error('Selecione uma data válida a partir de hoje para o agendamento.');
      return;
    }
    if (!horario || unavailableTimesForDate.has(horario) || !portalTimeSlots.includes(horario)) {
      toast.error(
        `Selecione um horário disponível entre ${operatingHours.abertura} e ${operatingHours.fechamento}.`
      );
      return;
    }
    if (cleanPin.length !== 4) {
      toast.error('Crie um PIN numérico de exatamente 4 dígitos.');
      return;
    }
    if (!acceptedPrivacy) {
      const msg =
        'Para concluir o agendamento, confirme que leu e concorda com a Política de Privacidade e os Termos de Uso.';
      setPrivacyError(msg);
      toast.error(msg);
      return;
    }

    bookingSubmitLockRef.current = true;
    setIsSubmittingBooking(true);
    try {
      const plateDb = normalizePlateForDB(placa);
      const formattedPhone = formatPhoneBR(whatsapp);
      const { order } = await onBookAppointment({
        nome: cleanNome,
        whatsapp: formattedPhone,
        placa: plateDb,
        modelo: cleanModelo,
        servico,
        dataISO,
        horario,
        pin: cleanPin,
        informacoesVeiculo: cleanInfo || undefined,
      });

      toast.success(
        `OS #${order.number} (${servico}) para a placa ${displayPlateBR(plateDb)} em ${formatDateBR(dataISO)} às ${horario}. Use seu PIN para acompanhar.`,
        {
          title: 'Agendamento confirmado!',
          actionLabel: 'Acompanhar Agora →',
          onAction: () => {
            void runTrackingLookup(formattedPhone, cleanPin, { skipCooldown: true });
            setActiveTab('acompanhar');
          },
        }
      );

      setTrackWhatsapp(formattedPhone);
      setTrackPin(cleanPin);
      setNome('');
      setWhatsapp('');
      setPlaca('');
      setModelo('');
      setInformacoesVeiculo('');
      setPin('');
      setAcceptedPrivacy(false);
      setPrivacyError('');
      setBookingCooldownSeconds(15);
      await refreshAvailabilityForDate(dataISO);
    } catch (err) {
      setBookingCooldownSeconds(3);
      toast.error(
        sanitizePublicErrorMessage(
          err,
          `Não foi possível confirmar o agendamento no momento. Os atendimentos funcionam das ${operatingHours.abertura} às ${operatingHours.fechamento}.`
        )
      );
      await refreshAvailabilityForDate(dataISO);
    } finally {
      bookingSubmitLockRef.current = false;
      setIsSubmittingBooking(false);
    }
  };

  const handleTrackingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (trackTrap.trim() !== '') {
      return;
    }
    await runTrackingLookup(trackWhatsapp, trackPin);
  };

  return (
    <div className="min-h-screen w-full max-w-full flex flex-col relative bg-[#071324] text-[#F8FAFC] font-portal-sans overflow-x-clip">
      {/* Camada de Fundo Ambientada Fixa: Carretas & Oficina em Desfoque Profundo */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
      >
        <div
          className="absolute inset-[-16px] bg-cover bg-center bg-no-repeat scale-105 opacity-45"
          style={{ backgroundImage: `url(${heroTruckImg})` }}
        />
        <div className="absolute inset-0 backdrop-blur-[6px] bg-[#071324]/80" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#071324]/55 via-[#071324]/85 to-[#071324]/95" />
      </div>

      {/* 1. Top Bar Industrial (Contrato 3 zonas: Marca — Links — Ação) */}
      <header className="sticky top-0 z-30 w-full max-w-full bg-[#071324]/85 backdrop-blur-md border-b border-[#1B365D]">
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zona 1: Logo Verde & Aço + Wordmark em linha única */}
          <a
            href="#topo"
            onClick={(e) => {
              e.preventDefault();
              setMobileMenuOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="min-w-0 flex items-center gap-2 sm:gap-2.5 group"
          >
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-md overflow-hidden border border-[#10B981]/45 bg-[#0D1F38] shadow-[0_0_16px_rgba(16,185,129,0.2)] shrink-0">
              <img
                src={safeLogoSrc}
                alt=""
                aria-hidden="true"
                width={36}
                height={36}
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </span>
            <span className="font-portal-display text-sm sm:text-lg lg:text-2xl font-extrabold uppercase tracking-wide text-[#F8FAFC] group-hover:text-[#10B981] transition-colors whitespace-nowrap truncate">
              {workshopName}
            </span>
          </a>

          {/* Zona 2: Links limpos de navegação */}
          <nav
            aria-label="Navegação principal do portal"
            className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[#94A3B8]"
          >
            <a
              href="#servicos"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('servicos');
              }}
              className="hover:text-[#F8FAFC] hover:underline underline-offset-8 decoration-[#10B981] transition-colors whitespace-nowrap shrink-0"
            >
              Serviços
            </a>
            <a
              href="#vitrine"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('vitrine');
              }}
              className="hover:text-[#F8FAFC] hover:underline underline-offset-8 decoration-[#10B981] transition-colors whitespace-nowrap shrink-0"
            >
              Vitrine
            </a>
            <a
              href="#estrutura"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('estrutura');
              }}
              className="hover:text-[#F8FAFC] hover:underline underline-offset-8 decoration-[#10B981] transition-colors whitespace-nowrap shrink-0"
            >
              Estrutura
            </a>
            <a
              href="#agendamento"
              onClick={(e) => {
                e.preventDefault();
                scrollToBooking('agendar');
              }}
              className="hover:text-[#10B981] hover:underline underline-offset-8 decoration-[#10B981] transition-colors whitespace-nowrap shrink-0"
            >
              Agendar
            </a>
          </nav>

          {/* Zona 3: Ação única + Toggle mobile */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => scrollToBooking('acompanhar')}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-md bg-[#0D1F38] border border-[#1B365D] text-xs font-medium text-[#E2E8F0] hover:border-[#10B981]/70 hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              <span className="sm:hidden">Acompanhar</span>
              <span className="hidden sm:inline">Acompanhar OS</span>
            </button>

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden shrink-0 inline-flex items-center justify-center p-2 rounded-lg bg-[#0D1F38] border border-slate-700/80 text-slate-200 hover:border-[#10B981]/70 transition-colors"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Menu Mobile compacto */}
        {mobileMenuOpen && (
          <nav
            aria-label="Menu rápido mobile"
            className="md:hidden border-t border-[#1B365D] bg-[#0D1F38] px-3 py-3 flex flex-col gap-1 shadow-xl"
          >
            <button
              type="button"
              onClick={() => scrollToSection('servicos')}
              className="text-left px-3 py-2.5 rounded-md text-sm font-medium text-[#E2E8F0] hover:bg-[#071324] transition-colors"
            >
              Serviços
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('vitrine')}
              className="text-left px-3 py-2.5 rounded-md text-sm font-medium text-[#E2E8F0] hover:bg-[#071324] transition-colors"
            >
              Vitrine
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('estrutura')}
              className="text-left px-3 py-2.5 rounded-md text-sm font-medium text-[#E2E8F0] hover:bg-[#071324] transition-colors"
            >
              Estrutura
            </button>
            <button
              type="button"
              onClick={() => scrollToBooking('agendar')}
              className="text-left px-3 py-2.5 rounded-md text-sm font-semibold text-[#10B981] hover:bg-[#071324] transition-colors"
            >
              Agendar Serviço
            </button>
            <button
              type="button"
              onClick={() => scrollToBooking('acompanhar')}
              className="text-left px-3 py-2.5 rounded-md text-sm font-medium text-[#38BDF8] hover:bg-[#071324] transition-colors"
            >
              Acompanhar OS
            </button>
          </nav>
        )}
      </header>

      <main id="topo" className="relative z-10 flex-1 w-full max-w-full overflow-x-hidden">
        {/* 2. Hero Split Assimétrico (Scania / Volvo Trucks Industrial) */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#071324]/45 via-[#071324]/70 to-[#071324]/92 border-b border-[#1B365D]">
          {/* Atmosfera do Hero: Carretas em profundidade + Brilho Esmeralda + Logo Verde & Aço */}
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none select-none">
            <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#071324]/80 to-transparent" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_24%_32%,rgba(16,185,129,0.14),transparent_58%)]" />
            <div className="hidden sm:block absolute -top-6 left-[34%] lg:left-[40%] w-72 h-72 rounded-full overflow-hidden opacity-[0.08] blur-[1px] mix-blend-screen">
              <img
                src={safeLogoSrc}
                alt=""
                width={288}
                height={288}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#071324]/95 to-transparent" />
          </div>

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 py-10 sm:py-14 lg:py-16">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch"
            >
              {/* Coluna Esquerda (7 cols): Autoridade Tipográfica + Ações + Especificações */}
              <div className="lg:col-span-7 flex flex-col justify-between gap-8">
                <div className="flex flex-col gap-5">
                  <div className="flex items-center gap-3">
                    <span className="h-[2px] w-7 bg-[#10B981]" aria-hidden="true" />
                    <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#38BDF8]">
                      {heroKicker}
                    </span>
                  </div>

                  <h1 className="font-portal-display text-[42px] sm:text-[54px] lg:text-[64px] leading-[0.94] font-extrabold uppercase tracking-tight text-[#F8FAFC] text-balance max-w-2xl drop-shadow-[0_2px_14px_rgba(7,19,36,0.85)]">
                    {heroTitle}
                  </h1>

                  <p className="text-[15px] sm:text-base text-[#CBD5E1] max-w-xl leading-relaxed">
                    {heroSubtitle}
                  </p>

                  {/* Botões de Ação */}
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => scrollToBooking('agendar')}
                      className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 py-3 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#042F2E] font-portal-display text-lg font-bold uppercase tracking-wider shadow-[0_8px_24px_rgba(16,185,129,0.25)] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Calendar className="w-4 h-4 shrink-0" />
                      <span>Agendar Serviço Agora</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>

                    {heroWhatsappHref ? (
                      <a
                        href={heroWhatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-md bg-[#0D1F38] hover:bg-[#132948] border border-[#1B365D] hover:border-[#10B981]/60 text-[#F8FAFC] text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-4 h-4 text-[#38BDF8] shrink-0" />
                        <span>Chamar no WhatsApp</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => scrollToBooking('acompanhar')}
                        className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-md bg-[#0D1F38] hover:bg-[#132948] border border-[#1B365D] hover:border-[#10B981]/60 text-[#F8FAFC] text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        <Clock className="w-4 h-4 text-[#38BDF8] shrink-0" />
                        <span>Acompanhar Meu Veículo</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => scrollToBooking('acompanhar')}
                      className="inline-flex items-center gap-1 px-2 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#94A3B8] hover:text-[#10B981] transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Acompanhar OS com PIN</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Barra de Especificações Técnicas (Sem caixas aninhadas) */}
                <div className="pt-6 border-t border-[#1B365D] grid grid-cols-1 sm:grid-cols-3 gap-6">
                  {heroMetrics.map((metric, metricIdx) => (
                    <div key={`${metric.label}-${metricIdx}`} className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#38BDF8]">
                        {metric.label}
                      </span>
                      <strong className="font-portal-display text-2xl font-bold uppercase tracking-wide text-[#F8FAFC]">
                        {metric.value}
                      </strong>
                      <span className="text-xs text-[#94A3B8]">{metric.sublabel}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Coluna Direita (5 cols): Painel Visual de Oficina + Card Flutuante de Pátio */}
              <div className="lg:col-span-5 flex">
                <div className="relative w-full min-h-[380px] lg:h-full rounded-md overflow-hidden border border-[#1B365D] bg-[#0D1F38]">
                  {heroImgFailed ? (
                    <div className="w-full h-full min-h-[380px] flex flex-col items-center justify-center gap-3 p-8 bg-[#0D1F38] text-center">
                      <Truck className="w-12 h-12 text-[#10B981]" />
                      <span className="font-portal-display text-2xl font-bold uppercase tracking-wide text-[#F8FAFC]">
                        {workshopName}
                      </span>
                      <span className="text-xs uppercase tracking-[0.16em] text-[#94A3B8]">
                        Manutenção Pesada na BR-101
                      </span>
                    </div>
                  ) : (
                    <img
                      src={heroTruckImg}
                      alt="Cavalo mecânico pesado em box industrial da Truck Center BR101"
                      width={1200}
                      height={896}
                      fetchPriority="high"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={() => setHeroImgFailed(true)}
                    />
                  )}

                  {/* Scrim de contraste para leitura rigorosa do painel inferior */}
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[#071324] via-[#071324]/40 to-transparent pointer-events-none"
                    aria-hidden="true"
                  />

                  {/* Painel Técnico de Status do Pátio */}
                  <div className="absolute bottom-4 left-4 right-4 rounded-md bg-[#0D1F38]/95 backdrop-blur-md border border-[#1B365D] p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[#1B365D]">
                      <div className="flex items-center gap-2">
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${
                            workshopOpen ? 'text-[#10B981]' : 'text-[#FCA5A5]'
                          }`}
                        />
                        <span
                          className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${
                            workshopOpen ? 'text-[#10B981]' : 'text-[#FCA5A5]'
                          }`}
                        >
                          {workshopOpen ? 'Pátio em Operação' : 'Expediente Encerrado'}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-[#E2E8F0] tabular-nums">
                        {displayOperatingHours}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5 text-xs text-[#E2E8F0]">
                      <div className="flex items-start gap-2">
                        <MapPin className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                        <span className="leading-snug">
                          {fullAddress || 'Rodovia BR-101 · Acesso facilitado para linha pesada'}
                        </span>
                      </div>

                      {phoneDisplay && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="inline-flex items-center gap-2 font-mono text-[#F8FAFC] tabular-nums">
                            <Phone className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                            <span>{phoneDisplay}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => scrollToBooking('agendar')}
                            className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#10B981] hover:underline whitespace-nowrap"
                          >
                            Reservar Box →
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 3. Serviços em Bento Grid Técnico (Assimetria intencional) */}
        <section
          id="servicos"
          aria-labelledby="nossos-servicos-titulo"
          className="scroll-mt-20 bg-[#071324]/82 backdrop-blur-[2px] border-b border-[#1B365D]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-8 py-14 sm:py-16 flex flex-col gap-10">
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-[#1B365D]">
              <div className="flex flex-col gap-2 max-w-2xl">
                <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#38BDF8]">
                  Especialidades Técnicas
                </span>
                <h2
                  id="nossos-servicos-titulo"
                  className="font-portal-display text-3xl sm:text-5xl font-extrabold uppercase tracking-tight text-[#F8FAFC] text-balance"
                >
                  Nossos Serviços de Linha Pesada
                </h2>
              </div>

              <p className="text-sm text-[#94A3B8] max-w-md leading-relaxed">
                Selecione a especialidade abaixo para preencher automaticamente o agendamento e
                reservar seu box no pátio.
              </p>
            </header>

            {visibleServiceCards.length === 0 ? (
              <div className="rounded-md bg-[#0D1F38] border border-[#1B365D] p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <p className="text-sm text-[#94A3B8]">
                  Consulte nossas especialidades de manutenção pesada diretamente no agendamento online.
                </p>
                <button
                  type="button"
                  onClick={() => scrollToBooking('agendar')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#042F2E] font-portal-display text-base font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
                >
                  <span>Agendar Avaliação</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {visibleServiceCards.map((card, idx) => {
                  const ServiceIcon = PORTAL_CARD_ICONS[card.icone] || Wrench;
                  const bentoSpan = getBentoSpanClass(idx, visibleServiceCards.length);
                  const isWideBanner = bentoSpan === 'lg:col-span-12';
                  const displayCode =
                    card.codigo.trim() || `${String(idx + 1).padStart(2, '0')}.`;
                  return (
                    <article
                      key={card.id}
                      className={`${bentoSpan} group rounded-md bg-[#0D1F38] border border-[#1B365D] hover:border-[#10B981]/70 transition-colors p-6 flex ${
                        isWideBanner
                          ? 'flex-col md:flex-row md:items-center justify-between gap-6'
                          : 'flex-col justify-between gap-6'
                      }`}
                    >
                      <div className="flex flex-col gap-4 max-w-3xl">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-baseline gap-3">
                            <span className="font-portal-display text-3xl sm:text-4xl font-extrabold text-[#10B981] tabular-nums leading-none">
                              {displayCode}
                            </span>
                            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#38BDF8]">
                              {card.specs}
                            </span>
                          </div>
                          <ServiceIcon className="w-5 h-5 text-[#38BDF8]/80 group-hover:text-[#10B981] transition-colors shrink-0" />
                        </div>

                        <div className="flex flex-col gap-2">
                          <h3 className="font-portal-display text-2xl sm:text-[28px] font-bold uppercase tracking-wide text-[#F8FAFC] leading-tight">
                            {card.titulo}
                          </h3>
                          <p className="text-sm text-[#94A3B8] leading-relaxed text-pretty">
                            {card.descricao}
                          </p>
                        </div>
                      </div>

                      <div
                        className={
                          isWideBanner
                            ? 'shrink-0 pt-4 md:pt-0 border-t md:border-t-0 border-[#1B365D]'
                            : 'pt-4 border-t border-[#1B365D] flex items-center justify-between gap-4'
                        }
                      >
                        <button
                          type="button"
                          onClick={() => handleRequestCoreService(card)}
                          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md font-portal-display text-base font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                            card.destaque
                              ? 'bg-[#10B981] text-[#042F2E] hover:bg-[#059669]'
                              : 'bg-[#071324] border border-[#1B365D] text-[#F8FAFC] group-hover:border-[#10B981] group-hover:text-[#10B981]'
                          }`}
                        >
                          <span>Solicitar este serviço</span>
                          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 4. Vitrine de Equipamentos estilo Catálogo Técnico (Dinâmica com Supabase) */}
        <section
          id="vitrine"
          aria-labelledby="vitrine-equipamentos-titulo"
          className="scroll-mt-20 bg-[#071324]/82 backdrop-blur-[2px] border-b border-[#1B365D]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-8 py-14 sm:py-16 flex flex-col gap-10">
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-[#1B365D]">
              <div className="flex flex-col gap-2 max-w-2xl">
                <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#38BDF8]">
                  Catálogo Técnico &amp; Equipamentos
                </span>
                <h2
                  id="vitrine-equipamentos-titulo"
                  className="font-portal-display text-3xl sm:text-5xl font-extrabold uppercase tracking-tight text-[#F8FAFC]"
                >
                  Vitrine de Equipamentos e Produtos
                </h2>
              </div>

              {heroWhatsappHref && (
                <a
                  href={heroWhatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="self-start md:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#0D1F38] border border-[#1B365D] hover:border-[#10B981]/70 text-xs font-semibold uppercase tracking-[0.14em] text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-4 h-4 text-[#38BDF8] shrink-0" />
                  <span>Consultar Peças no WhatsApp</span>
                </a>
              )}
            </header>

            {visibleShowcaseItems.length === 0 ? (
              <div className="rounded-md bg-[#0D1F38] border border-[#1B365D] p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div className="flex flex-col gap-2 max-w-xl">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#38BDF8]">
                    Disponibilidade em Estoque
                  </span>
                  <h3 className="font-portal-display text-2xl sm:text-3xl font-bold uppercase text-[#F8FAFC]">
                    Catálogo em atualização — consulte nossa equipe
                  </h3>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">
                    Nossa equipe técnica consulta peças, componentes diesel e disponibilidade de
                    equipamentos sob demanda para seu caminhão ou frota.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {heroWhatsappHref && (
                    <a
                      href={
                        buildWhatsappUrl(
                          `Olá! Gostaria de consultar a disponibilidade de peças/equipamentos na ${workshopName}.`
                        ) || heroWhatsappHref
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#042F2E] font-portal-display text-base font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Consultar Disponibilidade</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => scrollToBooking('agendar')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-md bg-[#071324] border border-[#1B365D] hover:border-[#10B981]/70 text-[#F8FAFC] text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    <Calendar className="w-4 h-4 text-[#38BDF8]" />
                    <span>Agendar Avaliação</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {visibleShowcaseItems.map((card, idx) => {
                  const linkedService = card.servicoRelacionado
                    ? services.find(
                        (srv) =>
                          srv.nome.toLowerCase() === card.servicoRelacionado?.toLowerCase()
                      )
                    : undefined;
                  const categoryLabel =
                    card.badge?.trim() || linkedService?.categoria || 'Equipamento & Serviço';
                  const itemCode = `ITEM ${String(idx + 1).padStart(2, '0')}`;
                  const priceLabel =
                    typeof card.preco === 'number' && card.preco > 0
                      ? formatBRL(card.preco)
                      : linkedService && linkedService.precoSugerido > 0
                        ? formatBRL(linkedService.precoSugerido)
                        : 'Sob Consulta';
                  const whatsappItemUrl = buildWhatsappUrl(
                    `Olá, equipe ${workshopName}! Gostaria de consultar a disponibilidade de: "${card.titulo}" (${categoryLabel}).`
                  );

                  return (
                    <article
                      key={card.id}
                      className="rounded-md bg-[#0D1F38] border border-[#1B365D] hover:border-[#10B981]/70 transition-colors overflow-hidden flex flex-col sm:flex-row"
                    >
                      {/* Área de Foto Bem Enquadrada */}
                      <div className="relative sm:w-56 md:w-64 aspect-[4/3] sm:aspect-auto shrink-0 bg-[#071324] border-b sm:border-b-0 sm:border-r border-[#1B365D] overflow-hidden">
                        {failedShowcaseIds[card.id] ? (
                          <div className="w-full h-full min-h-[180px] flex flex-col items-center justify-center gap-2 px-4 text-center bg-[#071324]">
                            <Truck className="w-7 h-7 text-[#38BDF8]" />
                            <span className="font-portal-display text-lg font-bold uppercase text-[#F8FAFC]">
                              {workshopName}
                            </span>
                          </div>
                        ) : (
                          <img
                            src={sanitizeSafeImageSrc(card.imagemUrl, safeLogoSrc)}
                            alt={card.titulo}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            onError={() =>
                              setFailedShowcaseIds((prev) => ({ ...prev, [card.id]: true }))
                            }
                          />
                        )}
                      </div>

                      {/* Especificações Técnicas & Preço Tabular */}
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4 min-w-0">
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#38BDF8]">
                            <span className="font-mono tabular-nums">{itemCode}</span>
                            <span aria-hidden="true" className="text-[#1B365D]">
                              /
                            </span>
                            <span className="text-[#94A3B8] truncate">{categoryLabel}</span>
                          </div>

                          <h3 className="font-portal-display text-2xl font-bold uppercase tracking-wide text-[#F8FAFC] leading-tight">
                            {card.titulo}
                          </h3>

                          <p className="text-sm text-[#94A3B8] leading-relaxed text-pretty">
                            {card.descricao}
                          </p>
                        </div>

                        <div className="pt-4 border-t border-[#1B365D] flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-col">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">
                              Valor de referência
                            </span>
                            <span className="font-portal-display text-2xl font-bold uppercase text-[#10B981] tabular-nums leading-none">
                              {priceLabel}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {whatsappItemUrl ? (
                              <a
                                href={whatsappItemUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#042F2E] font-portal-display text-base font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
                              >
                                <MessageCircle className="w-4 h-4 shrink-0" />
                                <span>Consultar</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleBookFromShowcase(card)}
                                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#042F2E] font-portal-display text-base font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
                              >
                                <Calendar className="w-4 h-4 shrink-0" />
                                <span>Consultar</span>
                              </button>
                            )}

                            <button
                              type="button"
                              title="Agendar serviço relacionado"
                              aria-label={`Agendar ${card.titulo}`}
                              onClick={() => handleBookFromShowcase(card)}
                              className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-[#071324] border border-[#1B365D] text-[#E2E8F0] hover:border-[#10B981] hover:text-[#10B981] transition-colors shrink-0"
                            >
                              <Calendar className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 5. Estrutura, Garantia e Padrão Operacional */}
        <section
          id="estrutura"
          aria-labelledby="estrutura-qualidade-titulo"
          className="scroll-mt-20 bg-[#071324]/82 backdrop-blur-[2px] border-b border-[#1B365D]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-8 py-14 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Coluna Esquerda: Argumento Institucional & Garantia */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#38BDF8]">
                  Por que escolher a {workshopName}
                </span>
                <h2
                  id="estrutura-qualidade-titulo"
                  className="font-portal-display text-3xl sm:text-5xl font-extrabold uppercase tracking-tight text-[#F8FAFC] text-balance"
                >
                  {resolvedShowcaseTitle}
                </h2>
                {resolvedShowcaseSubtitle && (
                  <p className="text-sm text-[#94A3B8] leading-relaxed text-pretty">
                    {resolvedShowcaseSubtitle}
                  </p>
                )}
              </div>

              <div className="rounded-md bg-[#0D1F38] border border-[#1B365D] p-5 flex flex-col gap-3">
                <div className="flex items-center gap-2.5 text-[#38BDF8]">
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">
                    Garantia &amp; Transparência de Frota
                  </span>
                </div>
                <p className="text-sm text-[#E2E8F0] leading-relaxed">
                  {settings.garantiaTexto.trim() ||
                    'Todos os serviços e peças aplicadas contam com garantia técnica formalizada na Ordem de Serviço, aprovação prévia de orçamento e rastreabilidade completa.'}
                </p>
                <div className="pt-3 border-t border-[#1B365D] flex flex-col gap-1 text-xs text-[#94A3B8]">
                  <span>
                    {fullAddress || 'Rodovia BR-101 · Atendimento automotivo e linha pesada'}
                  </span>
                  <span className="font-mono text-[#E2E8F0] tabular-nums">
                    Expediente: {displayOperatingHours}
                  </span>
                </div>
              </div>
            </div>

            {/* Coluna Direita: Grid 2x2 de Diferenciais */}
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {displayedHighlights.map((item, idx) => (
                <article
                  key={item.id}
                  className="rounded-md bg-[#0D1F38] border border-[#1B365D] hover:border-[#10B981]/60 transition-colors p-5 flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-portal-display text-2xl font-bold text-[#10B981] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <div className="w-9 h-9 rounded-md bg-[#071324] border border-[#1B365D] text-[#38BDF8] flex items-center justify-center shrink-0">
                      <Icon name={item.icone} className="text-[20px]" />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <h3 className="font-portal-display text-2xl font-bold uppercase tracking-wide text-[#F8FAFC]">
                      {item.titulo}
                    </h3>
                    <p className="text-sm text-[#94A3B8] leading-relaxed text-pretty">
                      {item.descricao}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Agendamento Online & Acompanhamento de OS (100% Preservado) */}
        <section
          id="agendamento"
          aria-labelledby="agendamento-online-titulo"
          className="bg-[#071324]/88 backdrop-blur-[2px]"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-8 py-14 sm:py-16 flex flex-col items-center gap-8">
            <header className="flex flex-col gap-2 text-center max-w-2xl">
              <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#38BDF8]">
                Portal do Cliente
              </span>
              <h2
                id="agendamento-online-titulo"
                className="font-portal-display text-3xl sm:text-5xl font-extrabold uppercase tracking-tight text-[#F8FAFC]"
              >
                Agendamento Online &amp; Acompanhamento de OS
              </h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed text-pretty">
                Reserve seu horário no pátio ou consulte em tempo real o andamento do seu veículo
                usando seu WhatsApp e PIN de 4 dígitos.
              </p>
            </header>

            <div
              ref={bookingAreaRef}
              className="w-full max-w-xl flex flex-col gap-5 scroll-mt-24"
            >
              {/* Abas Principais */}
              <div
                role="tablist"
                aria-label="Serviços do portal Truck Center BR101"
                className="grid grid-cols-1 sm:grid-cols-2 w-full gap-2 p-1.5 rounded-xl bg-[#0D1F38] border border-[#1B365D]"
              >
                <button
                  role="tab"
                  type="button"
                  aria-selected={activeTab === 'agendar'}
                  onClick={() => setActiveTab('agendar')}
                  className={`w-full inline-flex items-center justify-center gap-2 text-center text-xs sm:text-sm font-semibold uppercase tracking-wide px-3 py-2.5 leading-tight rounded-lg transition-colors ${
                    activeTab === 'agendar'
                      ? 'bg-[#10B981] text-[#042F2E]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#071324]'
                  }`}
                >
                  <Icon name="calendar_month" className="text-[18px] shrink-0" />
                  <span>Agendar Avaliação</span>
                </button>

                <button
                  role="tab"
                  type="button"
                  aria-selected={activeTab === 'acompanhar'}
                  onClick={() => setActiveTab('acompanhar')}
                  className={`w-full inline-flex items-center justify-center gap-2 text-center text-xs sm:text-sm font-semibold uppercase tracking-wide px-3 py-2.5 leading-tight rounded-lg transition-colors ${
                    activeTab === 'acompanhar'
                      ? 'bg-[#10B981] text-[#042F2E]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#071324]'
                  }`}
                >
                  <Icon name="directions_car" className="text-[18px] shrink-0" />
                  <span>Acompanhar Meu Veículo</span>
                </button>
              </div>

              {/* Aba 1: Agendar Avaliação */}
              {activeTab === 'agendar' && (
                <section role="tabpanel" className="flex flex-col gap-4">
                  <article className="rounded-md bg-[#0D1F38] border border-[#1B365D] p-4 sm:p-8 flex flex-col gap-6">
                    <header className="flex flex-col gap-1.5 pb-4 border-b border-[#1B365D]">
                      <h3 className="font-portal-display text-2xl font-bold uppercase tracking-wide text-[#F8FAFC]">
                        Agendar Avaliação
                      </h3>
                      <p className="text-sm text-[#94A3B8] text-pretty">
                        Reserve seu horário das {operatingHours.abertura} às{' '}
                        {operatingHours.fechamento} e crie um PIN de 4 dígitos para acompanhar o
                        serviço.
                      </p>
                      {!workshopOpen && (
                        <div className="mt-2 rounded-md bg-[#071324] border border-[#1B365D] px-3 py-2 flex items-center gap-2 text-[#38BDF8]">
                          <Icon name="schedule" className="text-[17px] shrink-0" />
                          <span className="text-xs leading-snug">
                            Atendimento presencial das {operatingHours.abertura} às{' '}
                            {operatingHours.fechamento}. Seu agendamento ficará reservado para o
                            próximo expediente.
                          </span>
                        </div>
                      )}
                    </header>

                    <form onSubmit={handleBookingSubmit} className="flex flex-col gap-5" noValidate>
                      {/* Campo honeypot invisível anti-spam */}
                      <div className="sr-only" aria-hidden="true">
                        <label>
                          Não preencher
                          <input
                            type="text"
                            tabIndex={-1}
                            autoComplete="off"
                            value={bookingTrap}
                            onChange={(e) => setBookingTrap(e.target.value)}
                          />
                        </label>
                      </div>

                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                          Nome Completo
                        </span>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={nome}
                          onChange={(e) => setNome(sanitizePortalInputLive(e.target.value, 100))}
                          placeholder="Ex.: Rafael Mendes"
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-[#071324] border border-[#1B365D] text-[#F8FAFC] placeholder:text-[#64748B] text-sm focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 focus:outline-none"
                        />
                      </label>

                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                          WhatsApp
                        </span>
                        <div className="relative flex items-center">
                          <Icon
                            name="call"
                            className="text-[18px] text-[#38BDF8]/80 absolute left-3.5 pointer-events-none"
                          />
                          <input
                            type="tel"
                            required
                            inputMode="numeric"
                            maxLength={15}
                            value={whatsapp}
                            onChange={(e) => {
                              setWhatsapp(formatPhoneBR(e.target.value));
                              if (bookingWhatsappError) setBookingWhatsappError('');
                            }}
                            placeholder={phonePlaceholder}
                            className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-md bg-[#071324] border text-[#F8FAFC] placeholder:text-[#64748B] text-sm focus:ring-2 focus:outline-none ${
                              bookingWhatsappError
                                ? 'border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/20'
                                : 'border-[#1B365D] focus:border-[#10B981] focus:ring-[#10B981]/20'
                            }`}
                          />
                        </div>
                        {bookingWhatsappError && (
                          <span role="alert" className="text-xs text-[#FCA5A5]">
                            {bookingWhatsappError}
                          </span>
                        )}
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <label className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                            Placa do Veículo
                          </span>
                          <input
                            type="text"
                            required
                            maxLength={8}
                            value={placa}
                            onChange={(e) => {
                              setPlaca(formatPlateBR(e.target.value));
                              if (bookingPlacaError) setBookingPlacaError('');
                            }}
                            placeholder={PLATE_PLACEHOLDER}
                            className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-[#071324] border text-[#F8FAFC] placeholder:text-[#64748B] font-mono text-sm uppercase focus:ring-2 focus:outline-none ${
                              bookingPlacaError
                                ? 'border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/20'
                                : 'border-[#1B365D] focus:border-[#10B981] focus:ring-[#10B981]/20'
                            }`}
                          />
                          {bookingPlacaError && (
                            <span role="alert" className="text-xs text-[#FCA5A5]">
                              {bookingPlacaError}
                            </span>
                          )}
                        </label>

                        <label className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                            Modelo / Ano
                          </span>
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={modelo}
                            onChange={(e) => setModelo(sanitizePortalInputLive(e.target.value, 80))}
                            placeholder="Ex.: Volvo FH 540 / Scania R450"
                            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-[#071324] border border-[#1B365D] text-[#F8FAFC] placeholder:text-[#64748B] text-sm focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <label className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                            Tipo de Serviço
                          </span>
                          <select
                            value={activeServices.length > 0 ? servico : ''}
                            disabled={activeServices.length === 0}
                            onChange={(e) => setServico(e.target.value)}
                            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-[#071324] border border-[#1B365D] text-[#F8FAFC] text-sm focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            {activeServices.length === 0 ? (
                              <option value="">Nenhum serviço cadastrado no momento</option>
                            ) : (
                              activeServices.map((srv) => (
                                <option key={srv} value={srv}>
                                  {srv}
                                </option>
                              ))
                            )}
                          </select>
                          {activeServices.length === 0 && (
                            <span className="text-xs text-[#94A3B8]">
                              A oficina ainda não cadastrou serviços disponíveis para agendamento
                              online.
                            </span>
                          )}
                        </label>

                        <label className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                            Data desejada
                          </span>
                          <input
                            type="date"
                            min={todaySP}
                            max={maxBookingDateSP}
                            value={dataISO}
                            onChange={(e) => setDataISO(e.target.value)}
                            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-md bg-[#071324] border border-[#1B365D] text-[#F8FAFC] text-sm focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 focus:outline-none"
                          />
                        </label>
                      </div>

                      {/* Grade de Horários Disponíveis */}
                      <fieldset className="flex flex-col gap-2">
                        <legend className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                          Horários disponíveis ({formatDateBR(dataISO)} · {operatingHours.abertura}{' '}
                          às {operatingHours.fechamento})
                        </legend>
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {portalTimeSlots.map((slotTime) => {
                            const isOccupied = occupiedTimesForDate.has(slotTime);
                            const isPastToday =
                              !isOccupied && dataISO === todaySP && slotTime <= nowSP;
                            const isUnavailable = isOccupied || isPastToday;
                            const isSelected = horario === slotTime && !isUnavailable;
                            return (
                              <button
                                key={slotTime}
                                type="button"
                                disabled={isUnavailable}
                                aria-pressed={isSelected}
                                aria-label={
                                  isOccupied
                                    ? `${slotTime} — Ocupado`
                                    : isPastToday
                                      ? `${slotTime} — Encerrado`
                                      : `${slotTime} — Disponível`
                                }
                                onClick={() => setHorario(slotTime)}
                                className={`min-h-[46px] px-2 py-1.5 rounded-md border font-mono text-xs tabular-nums transition-colors flex flex-col items-center justify-center leading-tight ${
                                  isOccupied
                                    ? 'border-[#7F1D1D]/50 bg-[#1B1014] text-[#FCA5A5]/80 cursor-not-allowed'
                                    : isPastToday
                                      ? 'border-[#1B365D]/60 bg-[#071324] text-[#64748B] line-through cursor-not-allowed'
                                      : isSelected
                                        ? 'border-[#10B981] bg-[#10B981] text-[#042F2E] font-bold'
                                        : 'border-[#1B365D] bg-[#071324] text-[#F8FAFC] hover:border-[#10B981]/70'
                                }`}
                              >
                                <span className={isOccupied ? 'line-through' : ''}>{slotTime}</span>
                                {isOccupied && (
                                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#FCA5A5]">
                                    Ocupado
                                  </span>
                                )}
                                {isPastToday && (
                                  <span className="text-[10px] font-medium uppercase tracking-wide text-[#64748B] no-underline">
                                    Encerrado
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>

                      {/* Observações / Sintomas do Veículo */}
                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                          Sintomas ou Observações do Veículo (opcional)
                        </span>
                        <textarea
                          rows={2}
                          maxLength={400}
                          value={informacoesVeiculo}
                          onChange={(e) =>
                            setInformacoesVeiculo(sanitizePortalMultilineLive(e.target.value, 400))
                          }
                          placeholder="Ex.: Barulho ao frear, luz de injeção acesa, falha no ARLA ou observação para a recepção..."
                          className="w-full px-3.5 py-2.5 rounded-md bg-[#071324] border border-[#1B365D] text-[#F8FAFC] placeholder:text-[#64748B] text-sm focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 focus:outline-none"
                        />
                      </label>

                      {/* PIN de 4 dígitos */}
                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                          Criar PIN de 4 dígitos
                        </span>
                        <div className="relative flex items-center">
                          <Icon
                            name="lock"
                            className="text-[18px] text-[#38BDF8]/80 absolute left-3.5 pointer-events-none"
                          />
                          <input
                            type="password"
                            required
                            maxLength={4}
                            inputMode="numeric"
                            value={pin}
                            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="••••"
                            className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-md bg-[#071324] border border-[#1B365D] text-[#F8FAFC] placeholder:text-[#64748B] font-mono text-base tracking-widest focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 focus:outline-none"
                          />
                        </div>
                        <span className="text-xs text-[#94A3B8]">
                          Você usará este PIN na aba &quot;Acompanhar Meu Veículo&quot;.
                        </span>
                      </label>

                      {/* Aceite obrigatório LGPD / Política de Privacidade e Termos */}
                      <div className="rounded-md bg-[#071324] border border-[#1B365D] p-3.5 flex flex-col gap-1.5">
                        <label className="flex items-start gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            required
                            checked={acceptedPrivacy}
                            onChange={(e) => {
                              setAcceptedPrivacy(e.target.checked);
                              if (e.target.checked && privacyError) setPrivacyError('');
                            }}
                            className="mt-0.5 w-4 h-4 rounded border-[#1B365D] bg-[#071324] accent-[#10B981] shrink-0 cursor-pointer"
                          />
                          <span className="text-xs text-[#94A3B8] leading-relaxed">
                            Li e concordo com a{' '}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setLegalModalDoc('privacidade');
                              }}
                              className="text-[#10B981] font-medium underline underline-offset-2 hover:text-[#34D399]"
                            >
                              Política de Privacidade
                            </button>{' '}
                            e{' '}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setLegalModalDoc('termos');
                              }}
                              className="text-[#38BDF8] font-medium underline underline-offset-2 hover:text-[#10B981]"
                            >
                              Termos de Uso
                            </button>
                            , autorizando o tratamento dos meus dados para este agendamento.
                          </span>
                        </label>
                        {!acceptedPrivacy && !privacyError && (
                          <span className="text-[11px] text-[#94A3B8]/80 pl-6">
                            Marque esta caixa para liberar o envio do agendamento.
                          </span>
                        )}
                        {privacyError && (
                          <span role="alert" className="text-xs text-[#FCA5A5] pl-6">
                            {privacyError}
                          </span>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={
                          isSubmittingBooking ||
                          activeServices.length === 0 ||
                          bookingCooldownSeconds > 0 ||
                          !acceptedPrivacy
                        }
                        className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#042F2E] font-portal-display text-lg font-bold uppercase tracking-wider transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
                      >
                        <Icon name="event_available" className="text-[20px]" />
                        <span>
                          {isSubmittingBooking
                            ? 'Salvando...'
                            : bookingCooldownSeconds > 0
                              ? `Aguarde ${bookingCooldownSeconds}s`
                              : 'Confirmar Agendamento'}
                        </span>
                      </button>
                    </form>
                  </article>
                </section>
              )}

              {/* Aba 2: Acompanhar Meu Veículo */}
              {activeTab === 'acompanhar' && (
                <section role="tabpanel" className="flex flex-col gap-5">
                  <article className="rounded-md bg-[#0D1F38] border border-[#1B365D] p-4 sm:p-8 flex flex-col gap-5">
                    <header className="flex flex-col gap-1.5 pb-4 border-b border-[#1B365D]">
                      <h3 className="font-portal-display text-2xl font-bold uppercase tracking-wide text-[#F8FAFC]">
                        Consultar Andamento
                      </h3>
                      <p className="text-sm text-[#94A3B8] text-pretty">
                        Digite seu WhatsApp e o PIN de 4 dígitos para visualizar seus agendamentos e
                        Ordens de Serviço.
                      </p>
                    </header>

                    <form onSubmit={handleTrackingSubmit} className="flex flex-col gap-5" noValidate>
                      {/* Campo honeypot invisível anti-spam */}
                      <div className="sr-only" aria-hidden="true">
                        <label>
                          Não preencher
                          <input
                            type="text"
                            tabIndex={-1}
                            autoComplete="off"
                            value={trackTrap}
                            onChange={(e) => setTrackTrap(e.target.value)}
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <label className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                            WhatsApp
                          </span>
                          <div className="relative flex items-center">
                            <Icon
                              name="call"
                              className="text-[18px] text-[#38BDF8]/80 absolute left-3.5 pointer-events-none"
                            />
                            <input
                              type="tel"
                              inputMode="numeric"
                              maxLength={15}
                              value={trackWhatsapp}
                              onChange={(e) => {
                                setTrackWhatsapp(formatPhoneBR(e.target.value));
                                if (trackWhatsappError) setTrackWhatsappError('');
                              }}
                              placeholder={phonePlaceholder}
                              className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-md bg-[#071324] border text-[#F8FAFC] placeholder:text-[#64748B] text-sm focus:ring-2 focus:outline-none ${
                                trackWhatsappError
                                  ? 'border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/20'
                                  : 'border-[#1B365D] focus:border-[#10B981] focus:ring-[#10B981]/20'
                              }`}
                            />
                          </div>
                          {trackWhatsappError && (
                            <span role="alert" className="text-xs text-[#FCA5A5]">
                              {trackWhatsappError}
                            </span>
                          )}
                        </label>

                        <label className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E2E8F0]">
                            PIN de 4 dígitos
                          </span>
                          <div className="relative flex items-center">
                            <Icon
                              name="lock"
                              className="text-[18px] text-[#38BDF8]/80 absolute left-3.5 pointer-events-none"
                            />
                            <input
                              type="password"
                              maxLength={4}
                              inputMode="numeric"
                              value={trackPin}
                              onChange={(e) => {
                                setTrackPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                                if (trackPinError) setTrackPinError('');
                              }}
                              placeholder="••••"
                              className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-md bg-[#071324] border text-[#F8FAFC] placeholder:text-[#64748B] font-mono text-base tracking-widest focus:ring-2 focus:outline-none ${
                                trackPinError
                                  ? 'border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]/20'
                                  : 'border-[#1B365D] focus:border-[#10B981] focus:ring-[#10B981]/20'
                              }`}
                            />
                          </div>
                          {trackPinError && (
                            <span role="alert" className="text-xs text-[#FCA5A5]">
                              {trackPinError}
                            </span>
                          )}
                        </label>
                      </div>

                      <p className="text-xs text-[#94A3B8]">
                        Use o WhatsApp e o PIN de 4 dígitos criados no agendamento ou informados na
                        abertura da OS.
                      </p>

                      <button
                        type="submit"
                        disabled={isSubmittingTracking || trackCooldownSeconds > 0}
                        className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#042F2E] font-portal-display text-lg font-bold uppercase tracking-wider transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
                      >
                        <Icon name="search" className="text-[20px]" />
                        <span>
                          {isSubmittingTracking
                            ? 'Consultando...'
                            : trackCooldownSeconds > 0
                              ? `Aguarde ${trackCooldownSeconds}s`
                              : 'Acompanhar Meu Veículo'}
                        </span>
                      </button>
                    </form>
                  </article>

                  {/* Resultados exclusivos do cliente validado */}
                  {trackValidated && (
                    <div className="flex flex-col gap-4">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-sm font-semibold text-[#F8FAFC]">
                          Veículos de {trackedCustomerName}
                        </span>
                        <span className="text-xs font-mono text-[#94A3B8] tabular-nums">
                          {trackedOrders.length} OS · {trackedSlots.length} agendamento(s)
                        </span>
                      </div>

                      {trackedOrders.length === 0 && trackedSlots.length === 0 && (
                        <article className="rounded-md bg-[#0D1F38] border border-[#1B365D] p-8 text-center flex flex-col items-center gap-2">
                          <Icon
                            name="directions_car"
                            className="text-[32px] text-[#38BDF8]"
                          />
                          <p className="text-sm text-[#94A3B8]">
                            Nenhum agendamento ou Ordem de Serviço ativa encontrada para este
                            cadastro.
                          </p>
                        </article>
                      )}

                      {trackedSlots.map((slot) => (
                        <article
                          key={slot.id}
                          className="rounded-md bg-[#0D1F38] border border-[#1B365D] p-5 flex flex-col gap-1.5"
                        >
                          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#38BDF8]">
                            <Icon name="event_available" className="text-[14px]" />
                            <span>
                              Agendado para {formatDateBR(slot.dateISO)} às {slot.time}
                            </span>
                          </div>
                          <h4 className="font-portal-display text-xl font-bold uppercase text-[#F8FAFC]">
                            {slot.modelo} ({displayPlateBR(slot.placa || '')})
                          </h4>
                          <p className="text-sm text-[#94A3B8]">{slot.servico}</p>
                        </article>
                      ))}

                      {trackedOrders.map((ord) => {
                        const stepIndex = getOsWorkflowStepIndex(ord.status);
                        const lastStepIdx = OS_WORKFLOW_STEPS.length - 1;
                        const checklistProgress = getOsChecklistProgress(ord);
                        const totals = getOsTotals(ord.pecas, ord.mao);
                        return (
                          <article
                            key={ord.id}
                            className="rounded-md bg-[#0D1F38] border border-[#1B365D] p-4 sm:p-6 flex flex-col gap-6"
                          >
                            <header className="flex flex-wrap items-start justify-between gap-2 sm:gap-4">
                              <div className="flex flex-col gap-1 min-w-0">
                                <span className="text-xs font-mono text-[#94A3B8]">
                                  OS #{ord.number} · {ord.cliente}
                                </span>
                                <h4 className="font-portal-display text-2xl font-bold uppercase text-[#F8FAFC]">
                                  {ord.modelo} {ord.ano}
                                </h4>
                              </div>
                              <span className="px-3 py-1 rounded-md bg-[#071324] text-[#F8FAFC] border border-[#1B365D] font-mono text-xs tabular-nums shrink-0">
                                {displayPlateBR(ord.placa)}
                              </span>
                            </header>

                            {/* Barra de Progresso das 6 Etapas */}
                            <div className="flex flex-col gap-4" aria-label="Progresso do serviço">
                              <div className="grid grid-cols-3 sm:grid-cols-6 gap-y-3 gap-x-1 items-start">
                                {OS_WORKFLOW_STEPS.map((stage, idx) => {
                                  const isDone =
                                    idx < stepIndex ||
                                    (stepIndex === lastStepIdx && idx === lastStepIdx);
                                  const isCurrent = idx === stepIndex && stepIndex < lastStepIdx;
                                  const stepLabel =
                                    idx === 1 && ord.status === 'Aprovado'
                                      ? 'Aprovado'
                                      : stage.shortLabel;
                                  return (
                                    <div
                                      key={stage.key}
                                      className="flex flex-col items-center gap-1.5 text-center"
                                    >
                                      <div className="w-full flex items-center justify-center">
                                        <div
                                          className={`hidden sm:block flex-1 h-0.5 ${
                                            idx === 0
                                              ? 'bg-transparent'
                                              : idx <= stepIndex
                                                ? 'bg-[#10B981]'
                                                : 'bg-[#1B365D]'
                                          }`}
                                        />
                                        <div
                                          className={`w-[30px] h-[30px] rounded-md flex items-center justify-center shrink-0 ${
                                            isDone
                                              ? 'bg-[#10B981] text-[#042F2E]'
                                              : isCurrent
                                                ? 'bg-[#38BDF8] text-[#071324]'
                                                : 'bg-[#071324] text-[#64748B] border border-[#1B365D]'
                                          }`}
                                        >
                                          <Icon
                                            name={isDone ? 'check' : stage.icon}
                                            className="text-[17px]"
                                          />
                                        </div>
                                        <div
                                          className={`hidden sm:block flex-1 h-0.5 ${
                                            idx === lastStepIdx
                                              ? 'bg-transparent'
                                              : idx < stepIndex
                                                ? 'bg-[#10B981]'
                                                : 'bg-[#1B365D]'
                                          }`}
                                        />
                                      </div>
                                      <span
                                        className={`text-[11px] font-medium leading-tight px-0.5 ${
                                          isCurrent
                                            ? 'text-[#38BDF8]'
                                            : isDone
                                              ? 'text-[#10B981]'
                                              : 'text-[#64748B]'
                                        }`}
                                      >
                                        {stepLabel}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="rounded-md bg-[#071324] border border-[#1B365D] px-3.5 py-2.5 flex items-center gap-2.5">
                                <Icon
                                  name="engineering"
                                  className="text-[18px] text-[#38BDF8] shrink-0"
                                />
                                <p className="text-sm text-[#E2E8F0]">
                                  {ord.notaProgresso || ord.descricao}
                                </p>
                              </div>

                              {checklistProgress.total > 0 && (
                                <div className="rounded-md bg-[#071324] border border-[#1B365D] px-3.5 py-2.5 flex flex-col gap-1.5">
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="inline-flex items-center gap-1.5 font-medium text-[#F8FAFC]">
                                      <Icon
                                        name="task_alt"
                                        className={`text-[16px] ${
                                          checklistProgress.completed === checklistProgress.total
                                            ? 'text-[#10B981]'
                                            : 'text-[#38BDF8]'
                                        }`}
                                      />
                                      <span>
                                        Serviços concluídos: {checklistProgress.completed} de{' '}
                                        {checklistProgress.total} ({checklistProgress.percent}%)
                                      </span>
                                    </span>
                                    <span className="font-mono text-[#94A3B8] tabular-nums">
                                      {checklistProgress.completed}/{checklistProgress.total}
                                    </span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-sm bg-[#0D1F38] overflow-hidden">
                                    <div
                                      className="h-full bg-[#10B981] transition-all duration-300"
                                      style={{ width: `${checklistProgress.percent}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              {ord.informacoesVeiculo && ord.informacoesVeiculo.trim() && (
                                <div className="rounded-md bg-[#071324] border border-[#38BDF8]/40 px-3.5 py-2.5 flex items-start gap-2.5">
                                  <Icon
                                    name="warning"
                                    className="text-[18px] text-[#38BDF8] shrink-0 mt-0.5"
                                  />
                                  <div className="flex flex-col gap-0.5">
                                    <span className="text-xs font-semibold text-[#38BDF8]">
                                      Avarias / Condições Pré-existentes registradas
                                    </span>
                                    <p className="text-sm text-[#F8FAFC] whitespace-pre-line">
                                      {ord.informacoesVeiculo.trim()}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>

                            <footer className="pt-4 border-t border-[#1B365D] flex flex-wrap items-center justify-between gap-2 sm:gap-4">
                              <span className="text-xs sm:text-sm text-[#94A3B8]">
                                Status: <strong className="text-[#F8FAFC]">{ord.status}</strong> ·{' '}
                                {ord.status === 'Entregue' && ord.dataEntrega
                                  ? `Entregue em: ${formatDateBR(ord.dataEntrega)}`
                                  : `Previsão: ${formatDateBR(ord.previsaoEntrega)}${ord.previsaoTexto ? ` (${ord.previsaoTexto})` : ''}`}
                              </span>
                              <span className="font-portal-display text-2xl font-bold text-[#10B981] tabular-nums shrink-0">
                                {formatBRL(totals.totalGeral)}
                              </span>
                            </footer>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Rodapé Institucional Silencioso + Conformidade LGPD */}
      <footer className="relative z-10 w-full max-w-full overflow-x-hidden border-t border-[#1B365D] bg-[#071324]/92 backdrop-blur-[2px] px-4 sm:px-8 py-10 text-[#94A3B8]">
        <div className="max-w-7xl mx-auto flex flex-col gap-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* Identidade & Endereço */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <strong className="font-portal-display text-xl font-extrabold uppercase tracking-wide text-[#F8FAFC]">
                  {workshopName}
                </strong>
                {cnpjDisplay && (
                  <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                    CNPJ: {cnpjDisplay}
                  </span>
                )}
              </div>
              <p className="text-sm text-[#94A3B8]">
                {fullAddress || 'Rodovia BR-101 · Atendimento automotivo e linha pesada'}
              </p>
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                Expediente: {displayOperatingHours}
              </span>
            </div>

            {/* Links de Navegação Rápida */}
            <div className="flex flex-col gap-2.5">
              <strong className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
                Navegação
              </strong>
              <nav aria-label="Links do rodapé" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <button
                  type="button"
                  onClick={() => scrollToSection('servicos')}
                  className="hover:text-[#F8FAFC] hover:underline"
                >
                  Serviços
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('vitrine')}
                  className="hover:text-[#F8FAFC] hover:underline"
                >
                  Vitrine
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('estrutura')}
                  className="hover:text-[#F8FAFC] hover:underline"
                >
                  Estrutura
                </button>
                <button
                  type="button"
                  onClick={() => scrollToBooking('agendar')}
                  className="text-[#10B981] hover:underline"
                >
                  Agendar Serviço
                </button>
                <button
                  type="button"
                  onClick={() => scrollToBooking('acompanhar')}
                  className="hover:text-[#F8FAFC] hover:underline"
                >
                  Acompanhar OS
                </button>
              </nav>
            </div>

            {/* Contatos Oficiais */}
            <div className="flex flex-col gap-2.5">
              <strong className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
                Contato Oficial
              </strong>
              <div className="flex flex-col gap-1.5 text-sm">
                {phoneDisplay &&
                  (phoneHref ? (
                    <a
                      href={phoneHref}
                      target={phoneHref.startsWith('https://') ? '_blank' : undefined}
                      rel={
                        phoneHref.startsWith('https://') ? 'noopener noreferrer' : undefined
                      }
                      className="inline-flex items-center gap-1.5 font-mono text-[#10B981] hover:underline tabular-nums"
                    >
                      <Icon name="call" className="text-[15px] shrink-0" />
                      <span>{phoneDisplay}</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[#F8FAFC] tabular-nums">
                      <Icon name="call" className="text-[15px] shrink-0" />
                      <span>{phoneDisplay}</span>
                    </span>
                  ))}

                {safeMailto && (
                  <a
                    href={`mailto:${safeMailto}`}
                    className="inline-flex items-center gap-1.5 hover:text-[#F8FAFC] hover:underline"
                  >
                    <Icon name="mail" className="text-[15px] shrink-0 text-[#38BDF8]" />
                    <span className="break-all">{safeMailto}</span>
                  </a>
                )}

                {instagramDisplay &&
                  (igUrl ? (
                    <a
                      href={igUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 hover:text-[#F8FAFC] hover:underline"
                    >
                      <span>Instagram: {instagramDisplay}</span>
                    </a>
                  ) : (
                    <span>Instagram: {instagramDisplay}</span>
                  ))}
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-[#1B365D] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <span className="text-xs text-[#94A3B8]">
              © {todaySP.slice(0, 4)} {workshopName}. Dados protegidos conforme a LGPD.
            </span>

            <nav aria-label="Documentos legais" className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <button
                type="button"
                onClick={() => setLegalModalDoc('privacidade')}
                className="text-xs font-medium text-[#10B981] hover:underline"
              >
                Política de Privacidade
              </button>
              <span aria-hidden="true" className="text-[#1B365D]">
                ·
              </span>
              <button
                type="button"
                onClick={() => setLegalModalDoc('termos')}
                className="text-xs font-medium text-[#E2E8F0] hover:text-[#F8FAFC] hover:underline"
              >
                Termos de Uso
              </button>
            </nav>
          </div>
        </div>
      </footer>

      {legalModalDoc !== null && (
        <Suspense fallback={null}>
          <PortalLegalModal
            docType={legalModalDoc}
            settings={settings}
            siteContent={liveSiteContent}
            onClose={() => setLegalModalDoc(null)}
            onSwitchDoc={(next) => setLegalModalDoc(next)}
          />
        </Suspense>
      )}
    </div>
  );
};
