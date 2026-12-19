import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getOsChecklistProgress,
  getOsWorkflowStepIndex,
  oficinaService,
  OS_WORKFLOW_STEPS,
} from '../services/oficinaService';
import {
  AgendaSlot,
  CatalogService,
  ServiceOrder,
  ShowcaseServiceItem,
  StructureHighlight,
  WorkshopSettings,
} from '../types';
import {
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
import { Icon } from './Icon';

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
  onGoToAdminLogin: () => void;
}


export const PortalView: React.FC<PortalViewProps> = ({
  workshopOpen,
  settings,
  services,
  slots,
  orders,
  showcaseTitle = 'Nossa Estrutura, Máquinas e Qualidade',
  showcaseSubtitle = 'Tecnologia de diagnóstico, ferramental pesado e padrão técnico para manter seu veículo e sua frota rodando com segurança.',
  highlights = [],
  showcaseItems = [],
  onBookAppointment,
  onGoToAdminLogin,
}) => {
  const todaySP = getTodaySP();
  const defaultDateSP = getOffsetDateSP(1);
  const [activeTab, setActiveTab] = useState<'agendar' | 'acompanhar'>('agendar');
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
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingWhatsappError, setBookingWhatsappError] = useState('');
  const [bookingPlacaError, setBookingPlacaError] = useState('');
  const [bookingConfirmation, setBookingConfirmation] = useState<{
    message: string;
    whatsapp: string;
    pin: string;
  } | null>(null);

  const phonePlaceholder = PHONE_PLACEHOLDER || getPhonePlaceholderFromSettings(settings.telefone);

  // Tracking form state
  const [trackWhatsapp, setTrackWhatsapp] = useState('');
  const [trackWhatsappError, setTrackWhatsappError] = useState('');
  const [trackPin, setTrackPin] = useState('');
  const [trackValidated, setTrackValidated] = useState(false);
  const [trackedCustomerName, setTrackedCustomerName] = useState('');
  const [trackedOrders, setTrackedOrders] = useState<ServiceOrder[]>([]);
  const [trackedSlots, setTrackedSlots] = useState<AgendaSlot[]>([]);
  const [trackError, setTrackError] = useState('');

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
  }, [dataISO, slots]);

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
        setTrackError(
          err instanceof Error
            ? err.message
            : 'Erro ao atualizar o acompanhamento do veículo. Tente novamente.'
        );
      });
    return () => {
      active = false;
    };
  }, [orders, slots, trackValidated, trackWhatsapp, trackPin]);

  const runTrackingLookup = async (phone: string, pinCode: string) => {
    setTrackError('');
    setTrackWhatsappError('');
    if (!isValidPhoneBR(phone)) {
      setTrackValidated(false);
      setTrackedOrders([]);
      setTrackedSlots([]);
      setTrackedCustomerName('');
      setTrackWhatsappError(PHONE_ERROR_MESSAGE);
      return;
    }
    try {
      const res = await oficinaService.findCustomerTracking(phone, pinCode);
      if (!res.valid) {
        setTrackValidated(false);
        setTrackedOrders([]);
        setTrackedSlots([]);
        setTrackedCustomerName('');
        setTrackError(
          `Nenhum veículo encontrado com este WhatsApp e PIN. Confira os dados cadastrados ou ${
            settings.telefone.trim()
              ? `fale com a oficina (${settings.telefone.trim()})`
              : 'fale com a recepção da oficina'
          }.`
        );
        return;
      }
      setTrackValidated(true);
      setTrackedCustomerName(res.customerName || '');
      setTrackedOrders(res.orders);
      setTrackedSlots(res.upcomingSlots);
    } catch (err) {
      setTrackValidated(false);
      setTrackedOrders([]);
      setTrackedSlots([]);
      setTrackedCustomerName('');
      setTrackError(
        err instanceof Error
          ? err.message
          : 'Erro ao consultar veículo no portal. Tente novamente.'
      );
    }
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');
    setBookingWhatsappError('');
    setBookingPlacaError('');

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
      return;
    }

    if (activeServices.length === 0) {
      setBookingError(
        `Nenhum serviço disponível para agendamento online no momento. ${
          settings.telefone.trim()
            ? `Fale com a oficina (${settings.telefone.trim()}).`
            : 'Fale com a recepção da oficina.'
        }`
      );
      return;
    }
    if (!servico || !activeServices.includes(servico)) {
      setBookingError('Selecione um tipo de serviço disponível.');
      return;
    }
    if (!nome.trim() || !modelo.trim()) {
      setBookingError('Preencha nome, WhatsApp, placa e modelo do veículo para confirmar.');
      return;
    }
    if (!horario || unavailableTimesForDate.has(horario) || !portalTimeSlots.includes(horario)) {
      setBookingError(
        `Selecione um horário disponível entre ${operatingHours.abertura} e ${operatingHours.fechamento}.`
      );
      return;
    }
    const cleanPin = pin.replace(/\D/g, '');
    if (cleanPin.length !== 4) {
      setBookingError('Crie um PIN numérico de exatamente 4 dígitos.');
      return;
    }

    setIsSubmittingBooking(true);
    try {
      const plateDb = normalizePlateForDB(placa);
      const formattedPhone = formatPhoneBR(whatsapp);
      const { order } = await onBookAppointment({
        nome: nome.trim(),
        whatsapp: formattedPhone,
        placa: plateDb,
        modelo: normalizeVehicleModel(modelo),
        servico,
        dataISO,
        horario,
        pin: cleanPin,
        informacoesVeiculo: informacoesVeiculo.trim() || undefined,
      });

      setBookingConfirmation({
        message: `OS #${order.number} (${servico}) para a placa ${displayPlateBR(plateDb)} em ${formatDateBR(dataISO)} às ${horario}. Use seu PIN para acompanhar.`,
        whatsapp: formattedPhone,
        pin: cleanPin,
      });

      setTrackWhatsapp(formattedPhone);
      setTrackPin(cleanPin);
      setNome('');
      setWhatsapp('');
      setPlaca('');
      setModelo('');
      setInformacoesVeiculo('');
      setPin('');
      await refreshAvailabilityForDate(dataISO);
    } catch (err) {
      setBookingError(
        err instanceof Error
          ? err.message
          : `Horário indisponível. Os atendimentos funcionam das ${operatingHours.abertura} às ${operatingHours.fechamento}.`
      );
      await refreshAvailabilityForDate(dataISO);
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const handleTrackingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runTrackingLookup(trackWhatsapp, trackPin);
  };

  return (
    <div className="min-h-screen flex flex-col relative bg-[#06111A] text-[var(--text-primary)] overflow-hidden">
      {/* Fundo com imagem desfocada + overlay escuro */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center blur-md scale-105 opacity-25 pointer-events-none"
        style={{ backgroundImage: `url(${settings.logoUrl || '/logo-truck-center.jpeg'})` }}
      />
      <div className="absolute inset-0 z-0 bg-gradient-to-b from-[#06111A]/90 via-[#06111A]/75 to-[#06111A]/95 pointer-events-none" />

      {/* Cabeçalho Truck Center BR101 */}
      <header className="relative z-10 bg-[#0D1E2D]/75 backdrop-blur-md text-[var(--text-primary)] px-page-margin py-gutter-xl border-b border-[#1D3549]/80 shadow-2xl">
        <div className="max-w-xl mx-auto flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-md">
              <div className="w-[46px] h-[46px] rounded-xl bg-[#06111A] border border-[var(--border-color)] flex items-center justify-center shrink-0 overflow-hidden shadow-[0_0_16px_rgba(24,184,24,0.28)]">
                <img
                  src={settings.logoUrl || '/logo-truck-center.jpeg'}
                  alt={settings.nome}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const parent = e.currentTarget.parentElement;
                    if (parent && !parent.querySelector('.fallback-logo')) {
                      const span = document.createElement('span');
                      span.className = 'fallback-logo font-title text-[10px] text-[var(--color-green-bright)] font-bold px-1 text-center';
                      span.innerText = settings.nome;
                      parent.appendChild(span);
                    }
                  }}
                />
              </div>
              <div className="flex flex-col">
                <h1 className="font-headline text-headline-md text-[var(--text-primary)]">
                  {settings.nome || 'TRUCK CENTER BR101'}
                </h1>
                <span className="font-label text-label-md text-[var(--color-blue-bright)]">
                  {settings.subtitulo.trim() || 'Oficina Mecânica & Diagnóstico Especializado'}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              <span
                className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border shrink-0 ${
                  workshopOpen
                    ? 'bg-[#0D2E1A] text-[var(--color-green-bright)] border-[var(--color-green)]/40'
                    : 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/40'
                }`}
              >
                <Icon
                  name={workshopOpen ? 'check_circle' : 'schedule'}
                  filled
                  className="text-[14px]"
                />
                <span className="font-label text-label-md">
                  {workshopOpen ? 'Aberto agora' : 'Fechado'}
                </span>
              </span>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                Atendimento: {operatingHours.abertura} às {operatingHours.fechamento}
              </span>
            </div>
          </div>

          {(() => {
            const fullAddress = formatWorkshopFullAddress(settings);
            const phoneDisplay = settings.telefone.trim();
            const phoneDigits = normalizeDigits(phoneDisplay);
            const phoneHref =
              phoneDigits.length >= 10 && phoneDigits.length <= 11
                ? `https://wa.me/55${phoneDigits}`
                : phoneDigits
                  ? `tel:${phoneDigits}`
                  : null;
            const cnpjDisplay = settings.cnpj.trim();
            const emailDisplay = settings.email.trim();
            const instagramDisplay = settings.instagram.trim();
            const igUrl = instagramDisplay ? formatInstagramUrl(instagramDisplay) : null;

            return (
              <div className="flex flex-wrap items-start justify-between gap-gutter-sm pt-gutter-sm border-t border-[var(--border-color)]">
                <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                  {/* Endereço completo com ícone ou fallback institucional limpo */}
                  <div className="flex items-start gap-gutter-sm">
                    <Icon
                      name="location_on"
                      className="text-[18px] text-[var(--color-green-bright)] shrink-0 mt-0.5"
                    />
                    <p className="font-body text-body-md text-[var(--text-secondary)]">
                      {fullAddress ||
                        'BR-101 • Configure o endereço e telefone em Configurações no Painel Administrativo'}
                    </p>
                  </div>

                  {/* Telefone / WhatsApp clicável + CNPJ */}
                  {(phoneDisplay || cnpjDisplay) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-[26px]">
                      {phoneDisplay &&
                        (phoneHref ? (
                          <a
                            href={phoneHref}
                            target={phoneHref.startsWith('https://') ? '_blank' : undefined}
                            rel={
                              phoneHref.startsWith('https://') ? 'noopener noreferrer' : undefined
                            }
                            className="inline-flex items-center gap-1.5 font-mono text-label-md text-[var(--color-green-bright)] hover:underline"
                          >
                            <Icon name="call" className="text-[15px] shrink-0" />
                            <span>{phoneDisplay}</span>
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-mono text-label-md text-[var(--text-primary)]">
                            <Icon
                              name="call"
                              className="text-[15px] text-[var(--color-green-bright)] shrink-0"
                            />
                            <span>{phoneDisplay}</span>
                          </span>
                        ))}

                      {cnpjDisplay && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-label-md text-[var(--text-secondary)] tabular-nums">
                          <Icon name="badge" className="text-[15px] shrink-0" />
                          <span>CNPJ: {cnpjDisplay}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Instagram e E-mail */}
                  {(instagramDisplay || emailDisplay) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-[26px] font-body text-label-md text-[var(--text-secondary)]">
                      {instagramDisplay &&
                        (igUrl ? (
                          <a
                            href={igUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--color-blue-bright)] hover:underline"
                          >
                            Instagram: {instagramDisplay}
                          </a>
                        ) : (
                          <span>Instagram: {instagramDisplay}</span>
                        ))}
                      {instagramDisplay && emailDisplay && <span aria-hidden="true">·</span>}
                      {emailDisplay && (
                        <a
                          href={`mailto:${emailDisplay}`}
                          className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                        >
                          <Icon name="mail" className="text-[14px] shrink-0" />
                          <span>{emailDisplay}</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onGoToAdminLogin}
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-lg bg-transparent text-slate-200 hover:bg-white/5 hover:border-white/20 border border-white/10 font-label text-label-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Icon name="lock" className="text-[15px]" />
                  <span>Acesso Oficina</span>
                </button>
              </div>
            );
          })()}
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-page-margin py-gutter-xl flex flex-col items-center gap-10">
        <div ref={bookingAreaRef} className="w-full max-w-xl flex flex-col gap-gutter-lg scroll-mt-6">
          {/* Abas Principais */}
          <div
            role="tablist"
            aria-label="Serviços do portal Truck Center BR101"
            className="grid grid-cols-2 gap-gutter-xs p-gutter-xs rounded-lg bg-[#0D1E2D]/75 backdrop-blur-md border border-[#1D3549]/80 shadow-2xl"
          >
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'agendar'}
              onClick={() => setActiveTab('agendar')}
              className={`inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-md py-gutter-sm rounded-lg font-medium text-label-lg transition-colors duration-150 ${
                activeTab === 'agendar'
                  ? 'bg-[var(--color-green)] text-[#041508]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5'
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
              className={`inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-md py-gutter-sm rounded-lg font-medium text-label-lg transition-colors duration-150 ${
                activeTab === 'acompanhar'
                  ? 'bg-[var(--color-blue)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5'
              }`}
            >
              <Icon name="directions_car" className="text-[18px] shrink-0" />
              <span>Acompanhar Meu Veículo</span>
            </button>
          </div>

          {/* Aba 1: Agendar Avaliação */}
          {activeTab === 'agendar' && (
            <section role="tabpanel" className="flex flex-col gap-gutter-lg">
              <article className="rounded-lg bg-[#0D1E2D]/75 backdrop-blur-md border border-[#1D3549]/80 shadow-2xl p-gutter-xl flex flex-col gap-gutter-xl hover:border-[#18B818]/60 transition-all duration-300">
                <header className="flex flex-col gap-gutter-xs pb-gutter-md border-b border-[#1D3549]/80">
                  <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                    Agendar Avaliação
                  </h2>
                  <p className="font-body text-body-md text-[var(--text-secondary)] text-pretty">
                    Reserve seu horário das {operatingHours.abertura} às {operatingHours.fechamento} e crie um PIN de 4 dígitos para acompanhar o serviço.
                  </p>
                  {!workshopOpen && (
                    <div className="mt-1 rounded-md bg-[#06111A] border border-[#1D3549] px-3 py-2 flex items-center gap-2 text-[#FBBF24]">
                      <Icon name="schedule" className="text-[17px] shrink-0" />
                      <span className="font-body text-label-md">
                        Atendimento presencial restrito das {operatingHours.abertura} às{' '}
                        {operatingHours.fechamento}. Você pode deixar seu agendamento reservado para o próximo expediente.
                      </span>
                    </div>
                  )}
                </header>

                <form onSubmit={handleBookingSubmit} className="flex flex-col gap-gutter-lg" noValidate>
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-[var(--text-primary)]">
                      Nome Completo
                    </span>
                    <input
                      type="text"
                      required
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      placeholder="Ex.: Rafael Mendes"
                      className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-[var(--text-primary)]">
                      WhatsApp
                    </span>
                    <div className="relative flex items-center">
                      <Icon
                        name="call"
                        className="text-[20px] text-[var(--text-secondary)] absolute left-gutter-md pointer-events-none"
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
                        className={`w-full min-h-[44px] pl-[40px] pr-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:ring-2 focus:outline-none ${
                          bookingWhatsappError
                            ? 'border-light-error focus:border-light-error focus:ring-light-error/25'
                            : 'border-[var(--border-color)] focus:border-[var(--color-green)] focus:ring-[var(--color-green)]/25'
                        }`}
                      />
                    </div>
                    {bookingWhatsappError && (
                      <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                        {bookingWhatsappError}
                      </span>
                    )}
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-[var(--text-primary)]">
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
                        className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md uppercase focus:ring-2 focus:outline-none ${
                          bookingPlacaError
                            ? 'border-light-error focus:border-light-error focus:ring-light-error/25'
                            : 'border-[var(--border-color)] focus:border-[var(--color-green)] focus:ring-[var(--color-green)]/25'
                        }`}
                      />
                      {bookingPlacaError && (
                        <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                          {bookingPlacaError}
                        </span>
                      )}
                    </label>

                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-[var(--text-primary)]">
                        Modelo / Ano
                      </span>
                      <input
                        type="text"
                        required
                        value={modelo}
                        onChange={(e) => setModelo(e.target.value)}
                        placeholder="Ex.: Volvo FH 540 / Hilux"
                        className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-[var(--text-primary)]">
                        Tipo de Serviço
                      </span>
                      <select
                        value={activeServices.length > 0 ? servico : ''}
                        disabled={activeServices.length === 0}
                        onChange={(e) => setServico(e.target.value)}
                        className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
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
                        <span className="font-body text-body-sm text-[var(--text-secondary)]">
                          A oficina ainda não cadastrou serviços disponíveis para agendamento online.
                        </span>
                      )}
                    </label>

                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-[var(--text-primary)]">
                        Data desejada
                      </span>
                      <input
                        type="date"
                        min={todaySP}
                        value={dataISO}
                        onChange={(e) => setDataISO(e.target.value)}
                        className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                      />
                    </label>
                  </div>

                  {/* Grade de Horários Disponíveis */}
                  <fieldset className="flex flex-col gap-gutter-sm">
                    <legend className="font-label text-label-md text-[var(--text-primary)]">
                      Horários disponíveis ({formatDateBR(dataISO)} · {operatingHours.abertura} às {operatingHours.fechamento})
                    </legend>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-gutter-sm">
                      {portalTimeSlots.map((slotTime) => {
                        const isOccupied = occupiedTimesForDate.has(slotTime);
                        const isPastToday = !isOccupied && dataISO === todaySP && slotTime <= nowSP;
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
                            className={`min-h-[48px] px-gutter-sm py-gutter-xs rounded border font-mono text-mono-md tabular-nums transition-colors flex flex-col items-center justify-center leading-tight ${
                              isOccupied
                                ? 'border-[#7F1D1D]/50 bg-[#1B1014] text-[#FCA5A5]/80 cursor-not-allowed'
                                : isPastToday
                                  ? 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)]/40 line-through cursor-not-allowed'
                                  : isSelected
                                    ? 'border-[var(--color-green)] bg-[var(--color-green)] text-[#041508] shadow-sm'
                                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--color-green)]/70'
                            }`}
                          >
                            <span className={isOccupied ? 'line-through' : ''}>{slotTime}</span>
                            {isOccupied && (
                              <span className="font-label text-[10px] font-semibold uppercase tracking-wide text-[#FCA5A5]">
                                Ocupado
                              </span>
                            )}
                            {isPastToday && (
                              <span className="font-label text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)]/50 no-underline">
                                Encerrado
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  {/* Observações / Sintomas do Veículo */}
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-[var(--text-primary)]">
                      Sintomas ou Observações do Veículo (opcional)
                    </span>
                    <textarea
                      rows={2}
                      value={informacoesVeiculo}
                      onChange={(e) => setInformacoesVeiculo(e.target.value)}
                      placeholder="Ex.: Barulho ao frear, luz de injeção acesa, risco lateral ou observação para a recepção..."
                      className="w-full px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                    />
                  </label>

                  {/* PIN de 4 dígitos */}
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-[var(--text-primary)]">
                      Criar PIN de 4 dígitos
                    </span>
                    <div className="relative flex items-center">
                      <Icon
                        name="lock"
                        className="text-[20px] text-[var(--text-secondary)] absolute left-gutter-md pointer-events-none"
                      />
                      <input
                        type="password"
                        required
                        maxLength={4}
                        inputMode="numeric"
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="••••"
                        className="w-full min-h-[44px] pl-[40px] pr-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-lg tracking-widest focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                      />
                    </div>
                    <span className="font-body text-body-md text-[var(--text-secondary)]">
                      Você usará este PIN na aba &quot;Acompanhar Meu Veículo&quot;.
                    </span>
                  </label>

                  {bookingError && (
                    <div
                      role="alert"
                      className="rounded-md bg-light-error-container text-light-on-error-container border border-light-error/30 p-gutter-md flex items-center gap-gutter-sm"
                    >
                      <Icon name="error" className="text-[20px] shrink-0" />
                      <p className="font-body text-body-md">{bookingError}</p>
                    </div>
                  )}

                  {bookingConfirmation && (
                    <div
                      role="status"
                      className="rounded-md bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40 p-gutter-md flex flex-col gap-gutter-sm"
                    >
                      <div className="flex items-start gap-gutter-sm">
                        <Icon name="check_circle" filled className="text-[20px] shrink-0" />
                        <div className="flex flex-col gap-gutter-xs">
                          <strong className="font-label text-label-lg">
                            Agendamento confirmado!
                          </strong>
                          <p className="font-body text-body-md text-[var(--text-primary)]">
                            {bookingConfirmation.message}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await runTrackingLookup(
                            bookingConfirmation.whatsapp,
                            bookingConfirmation.pin
                          );
                          setActiveTab('acompanhar');
                        }}
                        className="self-start min-h-[38px] px-gutter-md py-gutter-xs rounded-lg bg-[var(--color-green)] text-[#041508] font-medium text-label-md hover:bg-[var(--color-green-hover)] transition-colors"
                      >
                        Acompanhar Agora →
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmittingBooking || activeServices.length === 0}
                    className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded-lg bg-[var(--color-green)] text-[#041508] font-medium text-label-lg hover:bg-[var(--color-green-hover)] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <Icon name="event_available" className="text-[20px]" />
                    <span>{isSubmittingBooking ? 'Salvando...' : 'Confirmar Agendamento'}</span>
                  </button>
                </form>
              </article>
            </section>
          )}

          {/* Aba 2: Acompanhar Meu Veículo */}
          {activeTab === 'acompanhar' && (
            <section role="tabpanel" className="flex flex-col gap-gutter-xl">
              <article className="rounded-lg bg-[#0D1E2D]/75 backdrop-blur-md border border-[#1D3549]/80 shadow-2xl p-gutter-xl flex flex-col gap-gutter-lg hover:border-[#18B818]/60 transition-all duration-300">
                <header className="flex flex-col gap-gutter-xs pb-gutter-md border-b border-[#1D3549]/80">
                  <h2 className="font-headline text-headline-md text-[var(--text-primary)]">
                    Consultar Andamento
                  </h2>
                  <p className="font-body text-body-md text-[var(--text-secondary)] text-pretty">
                    Digite seu WhatsApp e o PIN de 4 dígitos para visualizar seus agendamentos e Ordens de Serviço.
                  </p>
                </header>

                <form onSubmit={handleTrackingSubmit} className="flex flex-col gap-gutter-lg" noValidate>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-[var(--text-primary)]">
                        WhatsApp
                      </span>
                      <div className="relative flex items-center">
                        <Icon
                          name="call"
                          className="text-[20px] text-[var(--text-secondary)] absolute left-gutter-md pointer-events-none"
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
                          className={`w-full min-h-[44px] pl-[40px] pr-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] font-body text-body-md focus:ring-2 focus:outline-none ${
                            trackWhatsappError
                              ? 'border-light-error focus:border-light-error focus:ring-light-error/25'
                              : 'border-[var(--border-color)] focus:border-[var(--color-blue-bright)] focus:ring-[var(--color-blue-bright)]/30'
                          }`}
                        />
                      </div>
                      {trackWhatsappError && (
                        <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                          {trackWhatsappError}
                        </span>
                      )}
                    </label>

                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-[var(--text-primary)]">
                        PIN de 4 dígitos
                      </span>
                      <div className="relative flex items-center">
                        <Icon
                          name="lock"
                          className="text-[20px] text-[var(--text-secondary)] absolute left-gutter-md pointer-events-none"
                        />
                        <input
                          type="password"
                          maxLength={4}
                          inputMode="numeric"
                          value={trackPin}
                          onChange={(e) => setTrackPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="••••"
                          className="w-full min-h-[44px] pl-[40px] pr-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-lg tracking-widest focus:border-[var(--color-blue-bright)] focus:ring-2 focus:ring-[var(--color-blue-bright)]/30 focus:outline-none"
                        />
                      </div>
                    </label>
                  </div>

                  <p className="font-body text-body-md text-[var(--text-secondary)]">
                    Use o WhatsApp e o PIN de 4 dígitos criados no agendamento ou informados na abertura da OS.
                  </p>

                  {trackError && (
                    <div
                      role="alert"
                      className="rounded-md bg-light-error-container text-light-on-error-container border border-light-error/30 p-gutter-md flex items-center gap-gutter-sm"
                    >
                      <Icon name="error" className="text-[20px] shrink-0" />
                      <p className="font-body text-body-md">{trackError}</p>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded-lg bg-[var(--color-blue)] text-white font-medium text-label-lg hover:bg-[var(--color-blue-hover)] transition-colors"
                  >
                    <Icon name="search" className="text-[20px]" />
                    <span>Acompanhar Meu Veículo</span>
                  </button>
                </form>
              </article>

              {/* Resultados exclusivos do cliente validado */}
              {trackValidated && (
                <div className="flex flex-col gap-gutter-lg">
                  <div className="flex items-center justify-between gap-gutter-sm px-gutter-xs">
                    <span className="font-label text-label-lg text-[var(--text-primary)]">
                      Veículos de {trackedCustomerName}
                    </span>
                    <span className="font-label text-label-md text-[var(--text-secondary)]">
                      {trackedOrders.length} OS · {trackedSlots.length} agendamento(s)
                    </span>
                  </div>

                  {trackedOrders.length === 0 && trackedSlots.length === 0 && (
                    <article className="rounded-lg bg-[#0D1E2D]/75 backdrop-blur-md border border-[#1D3549]/80 shadow-2xl p-gutter-xl text-center flex flex-col items-center gap-gutter-sm hover:border-[#18B818]/60 transition-all duration-300">
                      <Icon
                        name="directions_car"
                        className="text-[32px] text-[var(--text-secondary)]"
                      />
                      <p className="font-body text-body-md text-[var(--text-secondary)]">
                        Nenhum agendamento ou Ordem de Serviço ativa encontrada para este cadastro.
                      </p>
                    </article>
                  )}

                  {trackedSlots.map((slot) => (
                    <article
                      key={slot.id}
                      className="rounded-lg bg-[#0D1E2D]/75 backdrop-blur-md border border-[#1D3549]/80 shadow-2xl p-gutter-lg flex items-center justify-between gap-gutter-md hover:border-[#0052CC]/60 transition-all duration-300"
                    >
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="inline-flex self-start items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-[var(--color-blue)] text-white font-label text-label-md">
                          <Icon name="event_available" className="text-[14px]" />
                          Agendado para {formatDateBR(slot.dateISO)} às {slot.time}
                        </span>
                        <h3 className="font-title text-title-md text-[var(--text-primary)]">
                          {slot.modelo} ({displayPlateBR(slot.placa || '')})
                        </h3>
                        <p className="font-body text-body-md text-[var(--text-secondary)]">
                          {slot.servico}
                        </p>
                      </div>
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
                        className="rounded-lg bg-[#0D1E2D]/75 backdrop-blur-md border border-[#1D3549]/80 shadow-2xl p-gutter-xl flex flex-col gap-gutter-xl hover:border-[#0052CC]/60 transition-all duration-300"
                      >
                        <header className="flex items-start justify-between gap-gutter-md">
                          <div className="flex flex-col gap-gutter-xs">
                            <span className="font-label text-label-md text-[var(--text-secondary)]">
                              OS #{ord.number} · {ord.cliente}
                            </span>
                            <h3 className="font-headline text-headline-md text-[var(--text-primary)]">
                              {ord.modelo} {ord.ano}
                            </h3>
                          </div>
                          <span className="px-gutter-md py-gutter-xs rounded bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-color)] font-mono text-mono-md tabular-nums shrink-0">
                            {displayPlateBR(ord.placa)}
                          </span>
                        </header>

                        {/* Barra de Progresso das 6 Etapas (espelhada da OS) */}
                        <div className="flex flex-col gap-gutter-md" aria-label="Progresso do serviço">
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
                                  className="flex flex-col items-center gap-gutter-xs text-center"
                                >
                                  <div className="w-full flex items-center justify-center">
                                    <div
                                      className={`hidden sm:block flex-1 h-1 ${
                                        idx === 0
                                          ? 'bg-transparent'
                                          : idx <= stepIndex
                                            ? 'bg-[var(--color-green)]'
                                            : 'bg-[var(--border-color)]'
                                      }`}
                                    />
                                    <div
                                      className={`w-[32px] h-[32px] rounded-full flex items-center justify-center shrink-0 ${
                                        isDone
                                          ? 'bg-[var(--color-green)] text-[#041508]'
                                          : isCurrent
                                            ? 'bg-[var(--color-blue)] text-white border-2 border-[var(--color-blue-bright)]'
                                            : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-color)]'
                                      }`}
                                    >
                                      <Icon
                                        name={isDone ? 'check' : stage.icon}
                                        className="text-[18px]"
                                      />
                                    </div>
                                    <div
                                      className={`hidden sm:block flex-1 h-1 ${
                                        idx === lastStepIdx
                                          ? 'bg-transparent'
                                          : idx < stepIndex
                                            ? 'bg-[var(--color-green)]'
                                            : 'bg-[var(--border-color)]'
                                      }`}
                                    />
                                  </div>
                                  <span
                                    className={`font-label text-label-sm leading-tight px-0.5 ${
                                      isCurrent
                                        ? 'text-[#93C5FD]'
                                        : isDone
                                          ? 'text-[var(--color-green-bright)]'
                                          : 'text-[var(--text-secondary)]'
                                    }`}
                                  >
                                    {stepLabel}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          <div className="rounded-md bg-[var(--bg-elevated)] border border-[var(--border-color)] px-gutter-md py-gutter-sm flex items-center gap-gutter-sm">
                            <Icon
                              name="engineering"
                              className="text-[18px] text-[var(--color-green-bright)] shrink-0"
                            />
                            <p className="font-body text-body-md text-[var(--text-primary)]">
                              {ord.notaProgresso || ord.descricao}
                            </p>
                          </div>

                          {checklistProgress.total > 0 && (
                            <div className="rounded-md bg-[#06111A] border border-[var(--border-color)] px-gutter-md py-gutter-sm flex flex-col gap-1.5">
                              <div className="flex items-center justify-between gap-2 text-label-sm">
                                <span className="inline-flex items-center gap-1.5 font-label text-[var(--text-primary)]">
                                  <Icon
                                    name="task_alt"
                                    className={`text-[16px] ${
                                      checklistProgress.completed === checklistProgress.total
                                        ? 'text-[#2CE62C]'
                                        : 'text-[#93C5FD]'
                                    }`}
                                  />
                                  <span>
                                    Serviços concluídos: {checklistProgress.completed} de{' '}
                                    {checklistProgress.total} ({checklistProgress.percent}%)
                                  </span>
                                </span>
                                <span className="font-mono text-[var(--text-secondary)] tabular-nums">
                                  {checklistProgress.completed}/{checklistProgress.total}
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                                <div
                                  className="h-full bg-[#18B818] transition-all duration-300"
                                  style={{ width: `${checklistProgress.percent}%` }}
                                />
                              </div>
                            </div>
                          )}

                          {ord.informacoesVeiculo && ord.informacoesVeiculo.trim() && (
                            <div className="rounded-md bg-[#3A280A]/70 border border-[#F59E0B]/40 px-gutter-md py-gutter-sm flex items-start gap-gutter-sm">
                              <Icon
                                name="warning"
                                className="text-[18px] text-[#FBBF24] shrink-0 mt-0.5"
                              />
                              <div className="flex flex-col gap-0.5">
                                <span className="font-label text-label-sm text-[#FBBF24]">
                                  Avarias / Condições Pré-existentes registradas
                                </span>
                                <p className="font-body text-body-md text-[var(--text-primary)] whitespace-pre-line">
                                  {ord.informacoesVeiculo.trim()}
                                </p>
                              </div>
                            </div>
                          )}
                        </div>

                        <footer className="pt-gutter-lg border-t border-[var(--border-color)] flex items-center justify-between gap-gutter-md">
                          <span className="font-body text-body-md text-[var(--text-secondary)]">
                            Status: <strong className="text-[var(--text-primary)]">{ord.status}</strong> ·{' '}
                            {ord.status === 'Entregue' && ord.dataEntrega
                              ? `Entregue em: ${formatDateBR(ord.dataEntrega)}`
                              : `Previsão: ${formatDateBR(ord.previsaoEntrega)}${ord.previsaoTexto ? ` (${ord.previsaoTexto})` : ''}`}
                          </span>
                          <span className="font-mono text-mono-lg text-[var(--color-green-bright)] tabular-nums shrink-0">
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

        {/* Seção: Nossa Estrutura, Máquinas e Qualidade */}
        {(highlights.length > 0 || showcaseItems.length > 0) && (
          <section
            aria-labelledby="estrutura-qualidade-titulo"
            className="w-full flex flex-col gap-6 pt-6 border-t border-[#1D3549]/80"
          >
            <header className="flex flex-col gap-2 text-center max-w-2xl mx-auto">
              <span className="font-label text-label-md uppercase tracking-wider text-[var(--color-green-bright)]">
                {settings.nome}
              </span>
              <h2
                id="estrutura-qualidade-titulo"
                className="font-headline text-headline-lg text-[#F4F7F9]"
              >
                {showcaseTitle}
              </h2>
              {showcaseSubtitle && (
                <p className="font-body text-body-md text-[var(--text-secondary)] text-pretty">
                  {showcaseSubtitle}
                </p>
              )}
            </header>

            {/* 1. Faixa de Diferenciais */}
            {highlights.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {highlights.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl bg-[#0D1E2D]/75 backdrop-blur-md border border-[#1D3549]/80 shadow-xl p-5 flex flex-col gap-3 hover:border-[#18B818]/60 transition-all duration-300"
                  >
                    <div className="w-11 h-11 rounded-lg bg-[#0D2E1A] border border-[#18B818]/40 text-[#18B818] flex items-center justify-center shrink-0">
                      <Icon name={item.icone} className="text-[24px]" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <h3 className="font-title text-title-md text-[#F4F7F9]">
                        {item.titulo}
                      </h3>
                      <p className="font-body text-body-md text-[var(--text-secondary)] text-pretty">
                        {item.descricao}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* 2. Vitrine de Apresentação dos Serviços */}
            {showcaseItems.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {showcaseItems.map((card) => {
                  const isGreenCta = card.destaqueAcao === 'green';
                  return (
                    <article
                      key={card.id}
                      className="rounded-xl bg-[#0D1E2D]/75 backdrop-blur-md border border-[#1D3549]/80 shadow-2xl overflow-hidden flex flex-col hover:border-[#18B818]/60 transition-all duration-300"
                    >
                      <div className="relative h-44 w-full bg-[#06111A] overflow-hidden rounded-t-xl border-b border-[#1D3549]/80">
                        <img
                          src={card.imagemUrl || settings.logoUrl || '/logo-truck-center.jpeg'}
                          alt={card.titulo}
                          className="w-full h-44 object-cover rounded-t-xl"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                            const parent = e.currentTarget.parentElement;
                            if (parent && !parent.querySelector('.fallback-showcase-img')) {
                              const div = document.createElement('div');
                              div.className =
                                'fallback-showcase-img w-full h-full flex items-center justify-center px-4 text-center bg-[#06111A]';
                              const span = document.createElement('span');
                              span.className =
                                'font-headline text-title-md text-[var(--color-green-bright)] tracking-wide';
                              span.innerText = settings.nome;
                              div.appendChild(span);
                              parent.appendChild(div);
                            }
                          }}
                        />
                        {card.badge && (
                          <span className="absolute top-3 left-3 px-3 py-1 rounded-md bg-[#06111A]/85 backdrop-blur-sm border border-[#1D3549] font-label text-label-md text-[#F4F7F9]">
                            {card.badge}
                          </span>
                        )}
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="flex flex-col gap-2">
                          <h3 className="font-title text-title-md text-[#F4F7F9]">
                            {card.titulo}
                          </h3>
                          <p className="font-body text-body-md text-[var(--text-secondary)] text-pretty">
                            {card.descricao}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('agendar');
                            if (
                              card.servicoRelacionado &&
                              activeServices.includes(card.servicoRelacionado)
                            ) {
                              setServico(card.servicoRelacionado);
                            }
                            bookingAreaRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                          }}
                          className={`w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg font-medium text-label-md transition-colors ${
                            isGreenCta
                              ? 'bg-[#18B818] text-[#041508] hover:bg-[#1FD01F]'
                              : 'bg-[#0052CC] text-white hover:bg-[#1A73E8]'
                          }`}
                        >
                          <Icon name="calendar_month" className="text-[18px]" />
                          <span>Agendar este serviço</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
};
