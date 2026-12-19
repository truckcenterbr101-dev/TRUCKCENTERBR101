import React, { useMemo, useState } from 'react';
import { FULL_ADMIN_PERMISSIONS, resolveAgendaStatus } from '../services/oficinaService';
import {
  AgendaAppointmentStatus,
  AgendaSlot,
  CatalogService,
  Customer,
  ServiceOrder,
  UserPermissions,
  WorkshopSettings,
} from '../types';
import {
  addDaysISO,
  formatBRL,
  formatDateBR,
  generateOperatingTimeSlots,
  getPhonePlaceholderFromSettings,
  getTodaySP,
  normalizeDigits,
  normalizeOperatingHours,
  normalizePlate,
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
import { QuickCustomerModal, QuickCustomerPayload } from './QuickCustomerModal';

interface AgendaViewProps {
  slots: AgendaSlot[];
  services: CatalogService[];
  customers: Customer[];
  orders: ServiceOrder[];
  settings: WorkshopSettings;
  onUpsertSlot: (slot: AgendaSlot) => Promise<void>;
  onUpsertSlotsBatch?: (slots: AgendaSlot[]) => Promise<void>;
  onCancelSlot: (slotId: string) => Promise<void>;
  onConfirmSlotToOs: (slotId: string) => Promise<ServiceOrder | null>;
  onQuickCreateCustomer: (payload: QuickCustomerPayload) => Promise<Customer>;
  onUpdateOrder?: (updated: ServiceOrder) => Promise<void>;
  onEditOrder: (osId: string) => void;
  permissions?: UserPermissions;
}

type AgendaViewMode = 'dia' | 'semana' | 'lista';
type StatusFilterValue = 'Todas' | AgendaAppointmentStatus;

const CUSTOM_SERVICE_OPTION = '__custom__';
const CUSTOM_CUSTOMER_OPTION = '__custom__';

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAY_LABELS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const WEEKDAY_FULL_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const STATUS_BADGE_CLASSES: Record<AgendaAppointmentStatus, string> = {
  Agendado: 'bg-[#0E2B52] text-[#93C5FD] border-[#1A73E8]/40',
  Confirmado: 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/40',
  Chegou: 'bg-[#3A280A] text-[#FBBF24] border-[#F59E0B]/40',
  'Convertido em OS': 'bg-[#0052CC] text-white border-[#1A73E8]/60',
  Falta: 'bg-[#2C1810] text-[#FDBA74] border-[#F97316]/40',
  Cancelado: 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/40',
};

function formatDateISO(year: number, monthZeroBased: number, day: number): string {
  const m = String(monthZeroBased + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function formatFullDatePT(iso: string): string {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return iso;
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekday = WEEKDAY_FULL_PT[dt.getUTCDay()] || '';
  const month = MONTH_NAMES_PT[m - 1] || '';
  return `${weekday}, ${String(d).padStart(2, '0')} de ${month} de ${y}`;
}

function getWeekDatesAround(iso: string): string[] {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return [iso];
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dayOfWeek = dt.getUTCDay(); // 0=Dom .. 6=Sab
  const sundayISO = addDaysISO(iso, -dayOfWeek);
  return Array.from({ length: 7 }, (_, i) => addDaysISO(sundayISO, i));
}

function buildWhatsAppHref(slot: AgendaSlot, workshopName: string): string | null {
  const rawDigits = normalizeDigits(slot.whatsapp || '');
  if (!rawDigits) return null;
  const withCountry =
    rawDigits.length === 10 || rawDigits.length === 11 ? `55${rawDigits}` : rawDigits;
  const message = `Olá, ${slot.cliente || 'cliente'}! Aqui é da ${workshopName}. Confirmando seu agendamento para ${formatDateBR(slot.dateISO)} às ${slot.time} (${slot.placa || ''}${slot.modelo ? ` - ${slot.modelo}` : ''}) — Serviço: ${slot.servico || 'Atendimento'}.`;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  slots,
  services,
  customers,
  orders,
  settings,
  onUpsertSlot,
  onUpsertSlotsBatch,
  onCancelSlot,
  onConfirmSlotToOs,
  onQuickCreateCustomer,
  onUpdateOrder,
  onEditOrder,
  permissions = FULL_ADMIN_PERMISSIONS,
}) => {
  const canEdit = permissions.agenda.criarEditar;
  const canBlock = permissions.agenda.bloquearHorarios;
  const canCancel = permissions.agenda.cancelar;
  const canCreateCustomer = permissions.clientes.cadastrarEditar;
  const canOpenOs = permissions.patio.abrirOs;
  const canViewPatio = permissions.patio.visualizar;

  const phonePlaceholder = PHONE_PLACEHOLDER || getPhonePlaceholderFromSettings(settings.telefone);
  const todayISO = getTodaySP();
  const operatingHours = useMemo(
    () => normalizeOperatingHours(settings.horarioAbertura, settings.horarioFechamento),
    [settings.horarioAbertura, settings.horarioFechamento]
  );
  const operatingTimes = useMemo(
    () => generateOperatingTimeSlots(operatingHours.abertura, operatingHours.fechamento),
    [operatingHours.abertura, operatingHours.fechamento]
  );

  const [viewMode, setViewMode] = useState<AgendaViewMode>('dia');
  const [selectedDateISO, setSelectedDateISO] = useState<string>(todayISO);

  // Filtros (draft + applied)
  const [draftQuery, setDraftQuery] = useState('');
  const [draftDate, setDraftDate] = useState(todayISO);
  const [draftStatus, setDraftStatus] = useState<StatusFilterValue>('Todas');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [appliedListDate, setAppliedListDate] = useState(''); // vazio = todas as datas no modo Lista
  const [appliedStatus, setAppliedStatus] = useState<StatusFilterValue>('Todas');

  const [feedback, setFeedback] = useState<string | null>(null);

  // Modal de Ações Rápidas (ao clicar em um agendamento)
  const [quickActionSlotId, setQuickActionSlotId] = useState<string | null>(null);

  // Modal Novo / Editar Agendamento
  const [appointmentModalOpen, setAppointmentModalOpen] = useState(false);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<AgendaSlot | null>(null);
  const [slotModalError, setSlotModalError] = useState<string | null>(null);
  const [formDateISO, setFormDateISO] = useState(todayISO);
  const [timeInput, setTimeInput] = useState(operatingHours.abertura);
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [cliente, setCliente] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [plateError, setPlateError] = useState('');
  const [selectedCustomerPin, setSelectedCustomerPin] = useState<string | undefined>(undefined);
  const [vehicleEditedManually, setVehicleEditedManually] = useState(false);
  const [selectedServiceOption, setSelectedServiceOption] = useState('');
  const [customServico, setCustomServico] = useState('');
  const [informacoesVeiculo, setInformacoesVeiculo] = useState('');
  const [formAgendaStatus, setFormAgendaStatus] = useState<AgendaAppointmentStatus>('Agendado');

  // Modal Bloqueio de Horários / Dias
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockTimeStart, setBlockTimeStart] = useState(operatingHours.abertura);
  const [blockTimeEnd, setBlockTimeEnd] = useState(operatingHours.fechamento);
  const [blockCalendarYear, setBlockCalendarYear] = useState(() => Number(todayISO.slice(0, 4)));
  const [blockCalendarMonth, setBlockCalendarMonth] = useState(
    () => Number(todayISO.slice(5, 7)) - 1
  );
  const [selectedBlockDates, setSelectedBlockDates] = useState<string[]>([todayISO]);

  // Modal Cancelamento
  const [slotPendingCancel, setSlotPendingCancel] = useState<AgendaSlot | null>(null);
  const [cancelOsAction, setCancelOsAction] = useState<'only_slot' | 'close_os' | 'edit_os'>(
    'only_slot'
  );

  // Todos os agendamentos reais (ocupados + cancelados arquivados)
  const appointmentRecords = useMemo(() => {
    return slots
      .filter((s) => s.status === 'ocupado' || s.agendaStatus === 'Cancelado')
      .map((s) => ({
        ...s,
        resolvedStatus: resolveAgendaStatus(s),
      }))
      .sort((a, b) => {
        const cmpDate = a.dateISO.localeCompare(b.dateISO);
        return cmpDate !== 0 ? cmpDate : a.time.localeCompare(b.time);
      });
  }, [slots]);

  // Contadores dos 4 cards do topo (ativos)
  const statusCounts = useMemo(() => {
    const counts = {
      Agendado: 0,
      Confirmado: 0,
      Chegou: 0,
      'Convertido em OS': 0,
    };
    appointmentRecords.forEach((s) => {
      if (s.status !== 'ocupado') return;
      if (s.resolvedStatus === 'Agendado') counts.Agendado += 1;
      else if (s.resolvedStatus === 'Confirmado') counts.Confirmado += 1;
      else if (s.resolvedStatus === 'Chegou') counts.Chegou += 1;
      else if (s.resolvedStatus === 'Convertido em OS') counts['Convertido em OS'] += 1;
    });
    return counts;
  }, [appointmentRecords]);

  // Filtro auxiliar por texto e situação
  const matchesAppointmentFilters = (
    s: AgendaSlot & { resolvedStatus: AgendaAppointmentStatus },
    ignoreDate = true
  ) => {
    if (!ignoreDate && appliedListDate && s.dateISO !== appliedListDate) {
      return false;
    }
    if (appliedStatus !== 'Todas' && s.resolvedStatus !== appliedStatus) {
      return false;
    }
    const q = appliedQuery.trim().toLowerCase();
    if (q) {
      const hay = `${s.cliente || ''} ${s.placa || ''} ${s.modelo || ''} ${s.servico || ''} ${s.whatsapp || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  // Slots do dia selecionado (dentro do expediente 08:00..18:00)
  const dayActiveSlotsMap = useMemo(() => {
    const map = new Map<string, AgendaSlot>();
    slots
      .filter((s) => s.dateISO === selectedDateISO && s.agendaStatus !== 'Cancelado')
      .forEach((s) => {
        const existing = map.get(s.time);
        if (!existing || existing.status === 'livre') {
          map.set(s.time, s);
        }
      });
    return map;
  }, [slots, selectedDateISO]);

  // Agendamentos do dia (inclui cancelados apenas se Situação === 'Cancelado')
  const dayAppointmentsByTime = useMemo(() => {
    const map = new Map<string, Array<AgendaSlot & { resolvedStatus: AgendaAppointmentStatus }>>();
    appointmentRecords
      .filter((s) => s.dateISO === selectedDateISO)
      .filter((s) => {
        if (s.resolvedStatus === 'Cancelado' && appliedStatus !== 'Cancelado') return false;
        return matchesAppointmentFilters(s, true);
      })
      .forEach((s) => {
        const list = map.get(s.time) || [];
        list.push(s);
        map.set(s.time, list);
      });
    return map;
  }, [appointmentRecords, selectedDateISO, appliedQuery, appliedStatus]);

  const dayActiveAppointmentCount = useMemo(() => {
    return appointmentRecords.filter(
      (s) =>
        s.dateISO === selectedDateISO &&
        s.status === 'ocupado' &&
        matchesAppointmentFilters(s, true)
    ).length;
  }, [appointmentRecords, selectedDateISO, appliedQuery, appliedStatus]);

  const weekDates = useMemo(() => getWeekDatesAround(selectedDateISO), [selectedDateISO]);

  const listaAppointments = useMemo(() => {
    return appointmentRecords.filter((s) => matchesAppointmentFilters(s, false));
  }, [appointmentRecords, appliedQuery, appliedListDate, appliedStatus]);

  const quickActionSlot = useMemo(() => {
    if (!quickActionSlotId) return null;
    return slots.find((s) => s.id === quickActionSlotId) || null;
  }, [slots, quickActionSlotId]);

  const orderById = useMemo(() => {
    const map = new Map<string, ServiceOrder>();
    orders.forEach((o) => map.set(o.id, o));
    return map;
  }, [orders]);

  const selectedRegisteredCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const filteredCustomersForSelect = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const plates = c.veiculos.map((v) => `${v.placa} ${v.modelo}`).join(' ').toLowerCase();
      return (
        c.nome.toLowerCase().includes(q) ||
        c.whatsapp.toLowerCase().includes(q) ||
        plates.includes(q)
      );
    });
  }, [customers, customerSearch]);

  // Slots livres/ocupados na data do modal de criação/edição
  const modalDayBusyMap = useMemo(() => {
    const map = new Map<string, AgendaSlot>();
    slots
      .filter((s) => s.dateISO === formDateISO && s.status !== 'livre' && s.agendaStatus !== 'Cancelado')
      .forEach((s) => map.set(s.time, s));
    return map;
  }, [slots, formDateISO]);

  const hasAnyFreeSlotForModalDate = useMemo(() => {
    return operatingTimes.some((t) => {
      const busy = modalDayBusyMap.get(t);
      return !busy || (editingSlot && busy.id === editingSlot.id);
    });
  }, [operatingTimes, modalDayBusyMap, editingSlot]);

  // Bloqueio calendário
  const blockedDatesSet = useMemo(() => {
    const set = new Set<string>();
    slots.forEach((s) => {
      if (s.status === 'bloqueado') set.add(s.dateISO);
    });
    return set;
  }, [slots]);

  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(blockCalendarYear, blockCalendarMonth, 1)).getUTCDay();
    const totalDays = new Date(Date.UTC(blockCalendarYear, blockCalendarMonth + 1, 0)).getUTCDate();
    return { firstWeekday, totalDays };
  }, [blockCalendarYear, blockCalendarMonth]);

  const blockTimesRange = useMemo(
    () => operatingTimes.filter((t) => t >= blockTimeStart && t <= blockTimeEnd),
    [operatingTimes, blockTimeStart, blockTimeEnd]
  );

  // Handlers de Navegação & Filtros
  const shiftDate = (direction: -1 | 1) => {
    const delta = viewMode === 'semana' ? direction * 7 : direction;
    const nextDate = addDaysISO(selectedDateISO, delta);
    setSelectedDateISO(nextDate);
    setDraftDate(nextDate);
    if (viewMode === 'lista' && appliedListDate) {
      setAppliedListDate(nextDate);
    }
  };

  const goToday = () => {
    setSelectedDateISO(todayISO);
    setDraftDate(todayISO);
    if (viewMode === 'lista' && appliedListDate) {
      setAppliedListDate(todayISO);
    }
  };

  const handleApplyFilters = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAppliedQuery(draftQuery);
    setAppliedStatus(draftStatus);
    if (draftDate) {
      setSelectedDateISO(draftDate);
    }
    setAppliedListDate(viewMode === 'lista' ? draftDate : '');
  };

  const handleClearFilters = () => {
    setDraftQuery('');
    setDraftStatus('Todas');
    setDraftDate(todayISO);
    setAppliedQuery('');
    setAppliedStatus('Todas');
    setAppliedListDate('');
    setSelectedDateISO(todayISO);
  };

  const handleSummaryCardOpenList = (status: AgendaAppointmentStatus) => {
    setViewMode('lista');
    setDraftStatus(status);
    setAppliedStatus(status);
    setDraftDate('');
    setAppliedListDate('');
  };

  // Handlers Novo / Editar Agendamento
  const openNewAppointmentModal = (dateISO = selectedDateISO, preferredTime?: string) => {
    const busyForDate = new Set(
      slots
        .filter((s) => s.dateISO === dateISO && s.status !== 'livre' && s.agendaStatus !== 'Cancelado')
        .map((s) => s.time)
    );
    const chosenTime =
      preferredTime && operatingTimes.includes(preferredTime) && !busyForDate.has(preferredTime)
        ? preferredTime
        : operatingTimes.find((t) => !busyForDate.has(t)) ||
          operatingTimes[0] ||
          operatingHours.abertura;

    setEditingSlot(null);
    setSlotModalError(null);
    setFormDateISO(dateISO);
    setTimeInput(chosenTime);
    setPlaca('');
    setModelo('');
    setVehicleEditedManually(false);
    setCustomerSearch('');
    setSelectedCustomerId(customers.length > 0 ? '' : CUSTOM_CUSTOMER_OPTION);
    setCliente('');
    setWhatsapp('');
    setPhoneError('');
    setPlateError('');
    setSelectedCustomerPin(undefined);
    setSelectedServiceOption(services.length > 0 ? '' : CUSTOM_SERVICE_OPTION);
    setCustomServico('');
    setInformacoesVeiculo('');
    setFormAgendaStatus('Agendado');
    setAppointmentModalOpen(true);
  };

  const openEditAppointmentModal = (slot: AgendaSlot) => {
    setQuickActionSlotId(null);
    setEditingSlot(slot);
    setSlotModalError(null);
    setFormDateISO(slot.dateISO);
    setTimeInput(slot.time);
    setPlaca(formatPlateBR(slot.placa || ''));
    setModelo(slot.modelo || '');
    setPhoneError('');
    setPlateError('');
    setVehicleEditedManually(true);
    setCustomerSearch('');

    const slotDigits = normalizeDigits(slot.whatsapp || '');
    const matchedCust = customers.find(
      (c) =>
        (slotDigits && normalizeDigits(c.whatsapp) === slotDigits) ||
        c.nome.trim().toLowerCase() === (slot.cliente || '').trim().toLowerCase()
    );
    if (matchedCust) {
      setSelectedCustomerId(matchedCust.id);
    } else {
      setSelectedCustomerId(CUSTOM_CUSTOMER_OPTION);
    }
    setCliente(slot.cliente || '');
    setWhatsapp(formatPhoneBR(slot.whatsapp || ''));
    setSelectedCustomerPin(slot.pin);

    const matchedService = services.find(
      (s) => s.nome.trim().toLowerCase() === (slot.servico || '').trim().toLowerCase()
    );
    if (matchedService) {
      setSelectedServiceOption(matchedService.nome);
      setCustomServico('');
    } else if (slot.servico) {
      setSelectedServiceOption(CUSTOM_SERVICE_OPTION);
      setCustomServico(slot.servico);
    } else {
      setSelectedServiceOption(services.length > 0 ? '' : CUSTOM_SERVICE_OPTION);
      setCustomServico('');
    }

    setInformacoesVeiculo(slot.informacoesVeiculo || '');
    setFormAgendaStatus(resolveAgendaStatus(slot));
    setAppointmentModalOpen(true);
  };

  const handleCustomerSelectChange = (val: string) => {
    setSelectedCustomerId(val);
    if (val === CUSTOM_CUSTOMER_OPTION) {
      setCliente('');
      setWhatsapp('');
      setSelectedCustomerPin(undefined);
      return;
    }
    const found = customers.find((c) => c.id === val);
    if (found) {
      setCliente(found.nome);
      setWhatsapp(formatPhoneBR(found.whatsapp));
      setPhoneError('');
      setSelectedCustomerPin(found.pin);
      if (!vehicleEditedManually) {
        if (found.veiculos.length > 0) {
          const primaryVehicle = found.veiculos[0];
          setPlaca(formatPlateBR(primaryVehicle.placa));
          setPlateError('');
          setModelo(
            primaryVehicle.ano && primaryVehicle.ano !== '-'
              ? `${primaryVehicle.modelo} ${primaryVehicle.ano}`
              : primaryVehicle.modelo
          );
        } else {
          setPlaca('');
          setModelo('');
        }
      }
    }
  };

  const handleSaveAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError('');
    setPlateError('');

    const conflict = modalDayBusyMap.get(timeInput);
    if (conflict && (!editingSlot || conflict.id !== editingSlot.id)) {
      setSlotModalError(
        conflict.status === 'bloqueado'
          ? `O horário das ${timeInput} em ${formatDateBR(formDateISO)} está bloqueado.`
          : `O horário das ${timeInput} em ${formatDateBR(formDateISO)} já está ocupado por ${conflict.cliente || conflict.placa}.`
      );
      return;
    }

    let hasError = false;
    if (!isValidPhoneBR(whatsapp)) {
      setPhoneError(PHONE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidPlateBR(placa)) {
      setPlateError(PLATE_ERROR_MESSAGE);
      hasError = true;
    }
    if (hasError) return;

    const resolvedServico =
      selectedServiceOption === CUSTOM_SERVICE_OPTION
        ? customServico.trim()
        : selectedServiceOption.trim();

    if (!modelo.trim() || !cliente.trim() || !resolvedServico) return;
    setSlotModalError(null);

    const normalizedPlate = normalizePlateForDB(placa);
    const nextSlot: AgendaSlot = {
      id:
        editingSlot?.id ||
        `slot-${formDateISO}-${timeInput.replace(':', '')}-${Date.now()}`,
      dateISO: formDateISO,
      time: timeInput,
      status: 'ocupado',
      agendaStatus: editingSlot ? formAgendaStatus : 'Agendado',
      origin: editingSlot?.origin || 'encaixe',
      placa: normalizedPlate,
      modelo: normalizeVehicleModel(modelo),
      cliente: cliente.trim(),
      whatsapp: formatPhoneBR(whatsapp),
      pin: selectedCustomerPin,
      servico: resolvedServico,
      informacoesVeiculo: informacoesVeiculo.trim() || undefined,
      osId: editingSlot?.osId,
    };

    try {
      await onUpsertSlot(nextSlot);
    } catch (err) {
      setSlotModalError(err instanceof Error ? err.message : 'Horário indisponível.');
      return;
    }
    setSelectedDateISO(formDateISO);
    const isNewCustomer = selectedCustomerId === CUSTOM_CUSTOMER_OPTION || customers.length === 0;
    setFeedback(
      editingSlot
        ? `Agendamento de ${nextSlot.cliente} (${displayPlateBR(nextSlot.placa || '')}) atualizado para ${formatDateBR(formDateISO)} às ${timeInput}.`
        : `Agendamento salvo para ${displayPlateBR(nextSlot.placa || '')} em ${formatDateBR(formDateISO)} às ${timeInput}.${
            isNewCustomer ? ' Cliente registrado na base.' : ''
          }`
    );
    setAppointmentModalOpen(false);
    setEditingSlot(null);
  };

  // Bloqueio handlers
  const openBlockModal = (presetDateISO = selectedDateISO, presetTime?: string) => {
    const startT =
      presetTime && operatingTimes.includes(presetTime) ? presetTime : operatingHours.abertura;
    const endT =
      presetTime && operatingTimes.includes(presetTime) ? presetTime : operatingHours.fechamento;
    setBlockTimeStart(startT);
    setBlockTimeEnd(endT < startT ? startT : endT);
    const [yr, mo] = presetDateISO.split('-').map(Number);
    if (yr && mo) {
      setBlockCalendarYear(yr);
      setBlockCalendarMonth(mo - 1);
    }
    setSelectedBlockDates([presetDateISO]);
    setBlockModalOpen(true);
  };

  const toggleBlockDate = (dateISO: string) => {
    setSelectedBlockDates((prev) =>
      prev.includes(dateISO) ? prev.filter((d) => d !== dateISO) : [...prev, dateISO].sort()
    );
  };

  const shiftBlockCalendarMonth = (delta: number) => {
    const dt = new Date(Date.UTC(blockCalendarYear, blockCalendarMonth + delta, 1));
    setBlockCalendarYear(dt.getUTCFullYear());
    setBlockCalendarMonth(dt.getUTCMonth());
  };

  const selectAllDaysOfDisplayedMonth = () => {
    const allMonthDates: string[] = [];
    for (let d = 1; d <= calendarDays.totalDays; d++) {
      allMonthDates.push(formatDateISO(blockCalendarYear, blockCalendarMonth, d));
    }
    setSelectedBlockDates((prev) => Array.from(new Set([...prev, ...allMonthDates])).sort());
  };

  const handleSaveBlockModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedBlockDates.length === 0 || blockTimesRange.length === 0) return;

    const slotsToBlock: AgendaSlot[] = [];
    let skippedOccupied = 0;

    for (const dateISO of selectedBlockDates) {
      for (const time of blockTimesRange) {
        const existing = slots.find(
          (s) => s.dateISO === dateISO && s.time === time && s.agendaStatus !== 'Cancelado'
        );
        if (existing && existing.status === 'ocupado') {
          skippedOccupied += 1;
          continue;
        }
        slotsToBlock.push({
          id: existing?.id || `slot-${dateISO}-${time.replace(':', '')}`,
          dateISO,
          time,
          status: 'bloqueado',
          agendaStatus: undefined,
          origin: undefined,
          placa: undefined,
          modelo: undefined,
          cliente: undefined,
          whatsapp: undefined,
          servico: 'Horário bloqueado pela oficina',
        });
      }
    }

    if (slotsToBlock.length > 0) {
      if (onUpsertSlotsBatch) {
        await onUpsertSlotsBatch(slotsToBlock);
      } else {
        for (const item of slotsToBlock) {
          await onUpsertSlot(item);
        }
      }
    }

    if (slotsToBlock.length === 0 && skippedOccupied > 0) {
      setFeedback(
        'Nenhum horário foi bloqueado porque todos os horários selecionados já possuem agendamentos.'
      );
    } else {
      const rangeLabel =
        blockTimeStart === blockTimeEnd
          ? `às ${blockTimeStart}`
          : `de ${blockTimeStart} até ${blockTimeEnd}`;
      const daysLabel =
        selectedBlockDates.length === 1
          ? `em ${formatDateBR(selectedBlockDates[0])}`
          : `em ${selectedBlockDates.length} dias selecionados`;
      setFeedback(
        `${slotsToBlock.length} horário(s) bloqueado(s) ${rangeLabel} ${daysLabel}${
          skippedOccupied > 0
            ? ` (${skippedOccupied} horário(s) já ocupado(s) foram preservados)`
            : ''
        }.`
      );
    }
    setBlockModalOpen(false);
  };

  const handleUnblock = async (slot: AgendaSlot) => {
    await onUpsertSlot({
      id: slot.id,
      dateISO: slot.dateISO,
      time: slot.time,
      status: 'livre',
    });
    setFeedback(`Horário das ${slot.time} em ${formatDateBR(slot.dateISO)} desbloqueado.`);
  };

  // Ações rápidas de status / conversão OS / cancelamento
  const handleChangeAgendaStatus = async (
    slot: AgendaSlot,
    nextAgendaStatus: AgendaAppointmentStatus
  ) => {
    await onUpsertSlot({
      ...slot,
      status: 'ocupado',
      agendaStatus: nextAgendaStatus,
    });
    setFeedback(
      `Agendamento de ${slot.cliente || slot.placa} (${slot.time}) atualizado para "${nextAgendaStatus}".`
    );
  };

  const handleConvertOrOpenOs = async (slot: AgendaSlot) => {
    if (slot.osId) {
      setQuickActionSlotId(null);
      onEditOrder(slot.osId);
      return;
    }
    const os = await onConfirmSlotToOs(slot.id);
    if (os) {
      setFeedback(`OS #${os.number} (${os.placa}) aberta no Pátio e vinculada ao agendamento!`);
    }
  };

  const requestCancelSlot = (slot: AgendaSlot) => {
    setQuickActionSlotId(null);
    setCancelOsAction('only_slot');
    setSlotPendingCancel(slot);
  };

  const handleConfirmCancel = async () => {
    if (!slotPendingCancel) return;
    const target = slotPendingCancel;
    const linkedOrder = target.osId
      ? orders.find((o) => o.id === target.osId) || null
      : null;
    setSlotPendingCancel(null);

    await onCancelSlot(target.id);

    if (linkedOrder && cancelOsAction === 'close_os' && onUpdateOrder) {
      await onUpdateOrder({
        ...linkedOrder,
        status: 'Entregue',
        dataEntrega: getTodaySP(),
        previsaoTexto: 'Encerrada via cancelamento na Agenda',
        notaProgresso: linkedOrder.notaProgresso
          ? `${linkedOrder.notaProgresso} | Agendamento cancelado na Agenda e OS encerrada.`
          : 'Agendamento cancelado na Agenda e OS encerrada.',
      });
      setFeedback(
        `Agendamento das ${target.time} cancelado e OS #${linkedOrder.number} encerrada no Pátio.`
      );
      return;
    }

    if (linkedOrder && cancelOsAction === 'edit_os') {
      onEditOrder(linkedOrder.id);
      return;
    }

    setFeedback(
      `Agendamento das ${target.time} marcado como Cancelado e horário liberado.${
        linkedOrder ? ` OS #${linkedOrder.number} mantida no Pátio.` : ''
      }`
    );
  };

  const summaryCards: Array<{
    status: AgendaAppointmentStatus;
    label: string;
    count: number;
    icon: string;
    tone: string;
  }> = [
    {
      status: 'Agendado',
      label: 'Agendado',
      count: statusCounts.Agendado,
      icon: 'calendar_today',
      tone: 'bg-[#0E2B52] text-[#93C5FD] border-[#1A73E8]/35',
    },
    {
      status: 'Confirmado',
      label: 'Confirmado',
      count: statusCounts.Confirmado,
      icon: 'check_circle',
      tone: 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/35',
    },
    {
      status: 'Chegou',
      label: 'Chegou',
      count: statusCounts.Chegou,
      icon: 'schedule',
      tone: 'bg-[#3A280A] text-[#FBBF24] border-[#F59E0B]/35',
    },
    {
      status: 'Convertido em OS',
      label: 'Convertido em OS',
      count: statusCounts['Convertido em OS'],
      icon: 'description',
      tone: 'bg-[#0E2B52] text-white border-[#0052CC]/60',
    },
  ];

  const renderStatusBadge = (status: AgendaAppointmentStatus, osId?: string) => {
    const linkedOrder = osId ? orderById.get(osId) : undefined;
    const label =
      status === 'Convertido em OS' && linkedOrder
        ? `${status} · ${linkedOrder.status}`
        : status;

    return (
      <span
        title={label}
        className={`inline-flex items-center max-w-full px-2.5 py-0.5 rounded-full border font-label text-label-sm shrink-0 ${STATUS_BADGE_CLASSES[status]}`}
      >
        <span className="truncate">{label}</span>
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* 1. Cabeçalho da Agenda */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-[#F4F7F9]">Agenda</h1>
          <p className="font-body text-body-md text-[var(--text-secondary)]">
            Confirme, registre a chegada e converta o agendamento em ordem de serviço.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {canBlock && (
            <button
              type="button"
              onClick={() => openBlockModal(selectedDateISO)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-red-400/90 hover:bg-red-500/10 hover:border-red-500/30 font-label text-label-md transition-colors"
            >
              <Icon name="block" className="text-[18px]" />
              <span>Bloquear Horários / Dias</span>
            </button>
          )}

          {canEdit && (
            <button
              type="button"
              onClick={() => openNewAppointmentModal(selectedDateISO)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-lg transition-colors"
            >
              <Icon name="add" className="text-[20px]" />
              <span>+ Novo agendamento</span>
            </button>
          )}
        </div>
      </header>

      {/* 2. 4 Cards de Resumo por Status no Topo */}
      <section aria-label="Resumo por status da agenda" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map((card) => (
          <article
            key={card.status}
            className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] p-4 flex flex-col justify-between gap-3 hover:border-[#1A73E8]/50 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="font-label text-label-md text-[var(--text-secondary)] truncate">
                  {card.label}
                </span>
                <span className="font-headline text-2xl font-bold text-[#F4F7F9] tabular-nums">
                  {card.count}
                </span>
              </div>
              <div
                className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${card.tone}`}
              >
                <Icon name={card.icon} className="text-[20px]" />
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleSummaryCardOpenList(card.status)}
              className="w-full pt-2.5 border-t border-[#1D3549] flex items-center justify-between font-label text-label-sm text-[#93C5FD] hover:text-[#18B818] transition-colors"
            >
              <span>Ver lista</span>
              <Icon name="arrow_forward" className="text-[15px]" />
            </button>
          </article>
        ))}
      </section>

      {/* 3. Barra de Navegação e Filtros */}
      <section
        aria-label="Navegação e filtros da agenda"
        className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] p-4 flex flex-col gap-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Alternador Dia | Semana | Lista */}
          <div
            role="tablist"
            aria-label="Modo de visualização"
            className="inline-flex items-center p-1 rounded-md bg-[#06111A] border border-[#1D3549] self-start"
          >
            {(
              [
                { id: 'dia', label: 'Dia', icon: 'view_day' },
                { id: 'semana', label: 'Semana', icon: 'calendar_view_week' },
                { id: 'lista', label: 'Lista', icon: 'format_list_bulleted' },
              ] as Array<{ id: AgendaViewMode; label: string; icon: string }>
            ).map((tab) => {
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setViewMode(tab.id);
                    if (tab.id !== 'lista') {
                      setAppliedListDate('');
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded font-label text-label-md transition-colors ${
                    active
                      ? 'bg-[#0052CC] text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[#F4F7F9]'
                  }`}
                >
                  <Icon name={tab.icon} className="text-[16px]" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Atalhos de Data: <- Anterior | Hoje | Próximo -> */}
          <div
            role="group"
            aria-label="Atalhos de data"
            className="inline-flex items-center rounded-md bg-[#06111A] border border-[#1D3549] p-1 self-start sm:self-auto"
          >
            <button
              type="button"
              onClick={() => shiftDate(-1)}
              className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded font-label text-label-md text-[var(--text-secondary)] hover:bg-[#132A3E] hover:text-[#F4F7F9] transition-colors"
            >
              <Icon name="arrow_back" className="text-[16px]" />
              <span>Anterior</span>
            </button>
            <span className="h-5 w-[1px] bg-[#1D3549] mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={goToday}
              className={`min-h-[38px] px-3.5 py-1.5 rounded font-label text-label-md transition-colors ${
                selectedDateISO === todayISO
                  ? 'bg-[#18B818]/20 text-[#2CE62C] border border-[#18B818]/40'
                  : 'text-[#F4F7F9] hover:bg-[#132A3E]'
              }`}
            >
              Hoje
            </button>
            <span className="h-5 w-[1px] bg-[#1D3549] mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={() => shiftDate(1)}
              className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded font-label text-label-md text-[var(--text-secondary)] hover:bg-[#132A3E] hover:text-[#F4F7F9] transition-colors"
            >
              <span>Próximo</span>
              <Icon name="arrow_forward" className="text-[16px]" />
            </button>
          </div>
        </div>

        {/* Linha de Filtros (sem Profissional e sem Prioridade) */}
        <form
          onSubmit={handleApplyFilters}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-3 border-t border-[#1D3549]"
        >
          <label className="md:col-span-5 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">
              Cliente ou placa
            </span>
            <div className="relative flex items-center">
              <Icon
                name="search"
                className="text-[18px] text-[var(--text-secondary)] absolute left-3 pointer-events-none"
              />
              <input
                type="search"
                value={draftQuery}
                onChange={(e) => {
                  setDraftQuery(e.target.value);
                  setAppliedQuery(e.target.value);
                }}
                placeholder="Buscar por nome do cliente, placa ou serviço..."
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
              />
            </div>
          </label>

          <label className="md:col-span-3 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">Data</span>
            <input
              type="date"
              value={draftDate}
              onChange={(e) => {
                const val = e.target.value;
                setDraftDate(val);
                if (val) {
                  setSelectedDateISO(val);
                }
                if (viewMode === 'lista') {
                  setAppliedListDate(val);
                }
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#0052CC] focus:outline-none"
            />
          </label>

          <label className="md:col-span-2 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">Situação</span>
            <select
              value={draftStatus}
              onChange={(e) => {
                const val = e.target.value as StatusFilterValue;
                setDraftStatus(val);
                setAppliedStatus(val);
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
            >
              <option value="Todas">Todas</option>
              <option value="Agendado">Agendado</option>
              <option value="Confirmado">Confirmado</option>
              <option value="Chegou">Chegou</option>
              <option value="Convertido em OS">Convertido em OS</option>
              <option value="Cancelado">Cancelado</option>
              <option value="Falta">Falta</option>
            </select>
          </label>

          <div className="md:col-span-2 flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-md transition-colors"
            >
              Filtrar
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
            >
              Limpar
            </button>
          </div>
        </form>
      </section>

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-[#0D2E1A] text-[#2CE62C] px-4 py-3 border border-[#18B818]/40 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <Icon name="check_circle" filled className="text-[20px] shrink-0" />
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

      {/* 4. Visualizações Interativas */}
      {viewMode === 'dia' && (
        <section
          aria-label="Grade horária do dia"
          className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] overflow-hidden"
        >
          {/* Cabeçalho da Grade do Dia */}
          <header className="px-5 py-4 bg-[#112639] border-b border-[#1D3549] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-title text-title-md text-[#F4F7F9]">
                  {formatFullDatePT(selectedDateISO)}
                </h2>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#06111A] border border-[#1D3549] font-label text-label-sm text-[#93C5FD]">
                  {dayActiveAppointmentCount}{' '}
                  {dayActiveAppointmentCount === 1 ? 'agendamento' : 'agendamentos'}
                </span>
              </div>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                Expediente: {operatingHours.abertura} às {operatingHours.fechamento} · Intervalos de 60 minutos
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setFeedback(`Agenda de ${formatDateBR(selectedDateISO)} atualizada.`);
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors self-start sm:self-auto"
            >
              <Icon name="refresh" className="text-[17px]" />
              <span>Atualizar</span>
            </button>
          </header>

          {/* Linhas Horárias dentro do expediente */}
          <div className="divide-y divide-[#1D3549]">
            {operatingTimes.map((time) => {
              const slotRecord = dayActiveSlotsMap.get(time);
              const isBlocked = slotRecord?.status === 'bloqueado';
              const slotAppointments = dayAppointmentsByTime.get(time) || [];
              const isOccupied = slotRecord?.status === 'ocupado';

              return (
                <div
                  key={time}
                  className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-[#102537]/60 transition-colors"
                >
                  {/* Coluna da Hora */}
                  <div className="w-20 shrink-0 flex items-center gap-2">
                    <span className="font-mono text-mono-md font-semibold text-[#F4F7F9] tabular-nums">
                      {time}
                    </span>
                  </div>

                  {/* Conteúdo da Faixa Horária */}
                  <div className="flex-1 min-w-0">
                    {isBlocked && slotRecord ? (
                      <div className="w-full rounded-md bg-[#2A1014]/70 border border-[#F87171]/35 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-[#FCA5A5]">
                          <Icon name="block" className="text-[18px] shrink-0" />
                          <div className="flex flex-col">
                            <span className="font-label text-label-md">Horário Bloqueado</span>
                            <span className="font-body text-label-sm text-[#FCA5A5]/80">
                              Indisponível para agendamentos online e balcão
                            </span>
                          </div>
                        </div>
                        {canBlock && (
                          <button
                            type="button"
                            onClick={() => handleUnblock(slotRecord)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm transition-colors self-start sm:self-auto"
                          >
                            <Icon name="lock_open" className="text-[16px] text-[#18B818]" />
                            <span>Desbloquear</span>
                          </button>
                        )}
                      </div>
                    ) : slotAppointments.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        {slotAppointments.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => setQuickActionSlotId(app.id)}
                            className="w-full text-left rounded-md bg-[#06111A] border border-[#1D3549] hover:border-[#0052CC] px-4 py-2.5 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 group"
                          >
                            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                              <span className="font-mono text-label-md text-[#93C5FD] tabular-nums">
                                {app.time}
                              </span>
                              <span className="font-title text-title-sm text-[#F4F7F9] truncate">
                                {app.cliente}
                              </span>
                              <span className="text-[var(--text-secondary)] hidden sm:inline">·</span>
                              <span className="font-mono text-label-sm px-2 py-0.5 rounded bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] uppercase">
                                {app.placa}
                              </span>
                              {app.modelo && (
                                <span className="font-body text-label-md text-[var(--text-secondary)] truncate">
                                  {app.modelo}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                              <span className="font-body text-label-md text-[#CBD5E1] truncate max-w-[260px]">
                                {app.servico}
                              </span>
                              {renderStatusBadge(app.resolvedStatus, app.osId)}
                              <Icon
                                name="chevron_right"
                                className="text-[18px] text-[var(--text-secondary)] group-hover:text-[#F4F7F9]"
                              />
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : isOccupied && slotRecord ? (
                      // Ocupado mas filtrado pelos filtros ativos de busca/situação
                      <div className="px-3 py-2 rounded-md border border-dashed border-[#1D3549] text-[var(--text-secondary)] font-body text-label-md">
                        Horário ocupado (oculto pelos filtros atuais)
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-body text-label-md text-[var(--text-secondary)]/70">
                          Horário disponível
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openNewAppointmentModal(selectedDateISO, time)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm transition-colors"
                          >
                            <Icon name="add" className="text-[16px] text-blue-400" />
                            <span>Agendar às {time}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {viewMode === 'semana' && (
        <section
          aria-label="Grade semanal da agenda"
          className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] overflow-hidden"
        >
          <header className="px-5 py-4 bg-[#112639] border-b border-[#1D3549] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-md text-[#F4F7F9]">
                Semana de {formatDateBR(weekDates[0])} a {formatDateBR(weekDates[6])}
              </h2>
              <span className="font-label text-label-sm text-[var(--text-secondary)]">
                Clique em qualquer agendamento para confirmar, marcar chegada ou abrir OS
              </span>
            </div>
          </header>

          <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-[#1D3549]">
            {weekDates.map((dISO, idx) => {
              const isToday = dISO === todayISO;
              const isSelected = dISO === selectedDateISO;
              const dayApps = appointmentRecords
                .filter((s) => s.dateISO === dISO)
                .filter((s) => {
                  if (s.resolvedStatus === 'Cancelado' && appliedStatus !== 'Cancelado') {
                    return false;
                  }
                  return matchesAppointmentFilters(s, true);
                });
              const blockedCount = slots.filter(
                (s) => s.dateISO === dISO && s.status === 'bloqueado'
              ).length;

              return (
                <div
                  key={dISO}
                  className={`flex flex-col min-h-[220px] ${
                    isSelected ? 'bg-[#102537]/50' : ''
                  }`}
                >
                  <div className="px-3 py-2.5 border-b border-[#1D3549] flex items-center justify-between gap-1 bg-[#0A1926]">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDateISO(dISO);
                        setDraftDate(dISO);
                      }}
                      className="flex flex-col text-left"
                    >
                      <span
                        className={`font-label text-label-sm uppercase ${
                          isToday ? 'text-[#2CE62C]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {WEEKDAY_LABELS_PT[idx]}
                      </span>
                      <span className="font-mono text-label-md font-bold text-[#F4F7F9]">
                        {formatDateBR(dISO).slice(0, 5)}
                      </span>
                    </button>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openNewAppointmentModal(dISO)}
                        title={`Agendar em ${formatDateBR(dISO)}`}
                        aria-label={`Agendar em ${formatDateBR(dISO)}`}
                        className="w-7 h-7 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
                      >
                        <Icon name="add" className="text-[16px] text-blue-400" />
                      </button>
                    )}
                  </div>

                  <div className="p-2 flex flex-col gap-2 flex-1">
                    {blockedCount > 0 && (
                      <div className="px-2 py-1 rounded bg-[#2A1014]/70 border border-[#F87171]/30 text-[#FCA5A5] font-label text-[11px] flex items-center gap-1">
                        <Icon name="block" className="text-[13px]" />
                        <span>{blockedCount} bloqueado(s)</span>
                      </div>
                    )}

                    {dayApps.length === 0 ? (
                      <span className="font-body text-label-sm text-[var(--text-secondary)]/60 py-4 text-center">
                        Sem agendamentos
                      </span>
                    ) : (
                      dayApps.map((app) => (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => setQuickActionSlotId(app.id)}
                          className="w-full text-left rounded-md bg-[#06111A] border border-[#1D3549] hover:border-[#0052CC] p-2 flex flex-col gap-1 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-label-sm font-bold text-[#93C5FD]">
                              {app.time}
                            </span>
                            <span className="font-mono text-[11px] text-[#F4F7F9] uppercase">
                              {app.placa}
                            </span>
                          </div>
                          <span className="font-label text-label-sm text-[#F4F7F9] truncate">
                            {app.cliente}
                          </span>
                          <span className="font-body text-[11px] text-[var(--text-secondary)] truncate">
                            {app.servico}
                          </span>
                          <div className="pt-0.5 max-w-full">{renderStatusBadge(app.resolvedStatus, app.osId)}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {viewMode === 'lista' && (
        <section
          aria-label="Lista de agendamentos"
          className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] overflow-hidden"
        >
          <header className="px-5 py-4 bg-[#112639] border-b border-[#1D3549] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="font-title text-title-md text-[#F4F7F9]">Lista de Agendamentos</h2>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#06111A] border border-[#1D3549] font-label text-label-sm text-[#93C5FD]">
                {listaAppointments.length} encontrado(s)
              </span>
            </div>
            {appliedListDate && (
              <button
                type="button"
                onClick={() => {
                  setDraftDate('');
                  setAppliedListDate('');
                }}
                className="font-label text-label-sm text-[#93C5FD] hover:underline"
              >
                Exibindo {formatDateBR(appliedListDate)} · Ver todas as datas
              </button>
            )}
          </header>

          {listaAppointments.length === 0 ? (
            <div className="p-10 text-center flex flex-col items-center gap-2">
              <Icon name="event_busy" className="text-[32px] text-[var(--text-secondary)]" />
              <p className="font-body text-body-md text-[var(--text-secondary)]">
                Nenhum agendamento encontrado para os filtros selecionados.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1D3549] text-[var(--text-secondary)] bg-[#0A1926]">
                      <th className="py-3 px-4 font-label text-label-sm">Data / Hora</th>
                      <th className="py-3 px-4 font-label text-label-sm">Cliente</th>
                      <th className="py-3 px-4 font-label text-label-sm">Veículo</th>
                      <th className="py-3 px-4 font-label text-label-sm">Placa</th>
                      <th className="py-3 px-4 font-label text-label-sm">Serviço</th>
                      <th className="py-3 px-4 font-label text-label-sm">Situação</th>
                      <th className="py-3 px-4 font-label text-label-sm text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1D3549]">
                    {listaAppointments.map((app) => (
                      <tr
                        key={app.id}
                        onClick={() => setQuickActionSlotId(app.id)}
                        className="hover:bg-[#132A3E]/60 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-label-md text-[#F4F7F9] whitespace-nowrap">
                          {formatDateBR(app.dateISO)} · {app.time}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col">
                            <span className="font-title text-title-sm text-[#F4F7F9]">
                              {app.cliente}
                            </span>
                            <span className="font-body text-label-sm text-[var(--text-secondary)]">
                              {app.whatsapp || 'Sem WhatsApp'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-body text-label-md text-[#F4F7F9]">
                          {app.modelo}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono uppercase text-slate-200 tracking-wide">
                            {app.placa}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-body text-label-md text-[#CBD5E1]">
                          {app.servico}
                        </td>
                        <td className="py-3 px-4">{renderStatusBadge(app.resolvedStatus, app.osId)}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setQuickActionSlotId(app.id);
                            }}
                            className="bg-transparent border-0 px-2.5 py-1 rounded-md text-blue-400/90 hover:text-blue-300 hover:bg-blue-400/10 inline-flex items-center gap-1 font-label text-label-sm transition-colors"
                          >
                            <span>Gerenciar</span>
                            <Icon name="chevron_right" className="text-[16px]" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="lg:hidden divide-y divide-[#1D3549]">
                {listaAppointments.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setQuickActionSlotId(app.id)}
                    className="w-full text-left p-4 flex flex-col gap-2 hover:bg-[#132A3E]/50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-label-md text-[#93C5FD]">
                        {formatDateBR(app.dateISO)} · {app.time}
                      </span>
                      {renderStatusBadge(app.resolvedStatus, app.osId)}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-title text-title-sm text-[#F4F7F9]">{app.cliente}</span>
                      <span className="font-mono text-label-sm px-2 py-0.5 rounded bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] uppercase">
                        {app.placa}
                      </span>
                    </div>
                    <span className="font-body text-label-md text-[var(--text-secondary)]">
                      {app.modelo} · {app.servico}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* Modal: Menu de Ações Rápidas do Agendamento */}
      {quickActionSlot && (() => {
        const currentStatus = resolveAgendaStatus(quickActionSlot);
        const linkedOrder = quickActionSlot.osId
          ? orders.find((o) => o.id === quickActionSlot.osId) || null
          : null;
        const waHref = buildWhatsAppHref(quickActionSlot, settings.nome);
        const isCancelled = currentStatus === 'Cancelado';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-action-title"
            className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) setQuickActionSlotId(null);
            }}
          >
            <div className="w-full max-w-lg rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-2xl overflow-hidden flex flex-col my-auto">
              <header className="bg-[#112639] px-5 py-4 border-b border-[#1D3549] flex items-center justify-between gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-mono-md text-[#93C5FD]">
                      {formatDateBR(quickActionSlot.dateISO)} às {quickActionSlot.time}
                    </span>
                    {renderStatusBadge(currentStatus, quickActionSlot.osId)}
                  </div>
                  <h2 id="quick-action-title" className="font-headline text-headline-md text-[#F4F7F9] truncate">
                    {quickActionSlot.cliente}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickActionSlotId(null)}
                  aria-label="Fechar"
                  className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
                >
                  <Icon name="close" className="text-[20px]" />
                </button>
              </header>

              <div className="p-5 flex flex-col gap-4">
                {/* Resumo do Veículo & Serviço */}
                <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-3.5 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-label-md px-2 py-0.5 rounded bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] uppercase">
                        {quickActionSlot.placa}
                      </span>
                      <span className="font-title text-title-sm text-[#F4F7F9]">
                        {quickActionSlot.modelo}
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-[var(--text-secondary)]">
                      {quickActionSlot.origin === 'online' ? 'Agendamento Online' : 'Balcão'}
                    </span>
                  </div>
                  <span className="font-body text-body-md text-[#CBD5E1]">
                    Serviço: {quickActionSlot.servico}
                  </span>
                  {quickActionSlot.whatsapp && (
                    <span className="font-body text-label-md text-[var(--text-secondary)]">
                      WhatsApp: {quickActionSlot.whatsapp}
                    </span>
                  )}
                  {quickActionSlot.informacoesVeiculo && (
                    <span className="font-body text-label-md text-[#FBBF24]">
                      Avarias / Obs.: {quickActionSlot.informacoesVeiculo}
                    </span>
                  )}
                  {linkedOrder && (
                    <span className="font-mono text-label-sm text-[#2CE62C] pt-1">
                      Vinculado à OS #{linkedOrder.number} ({linkedOrder.status})
                    </span>
                  )}
                </div>

                {/* Ações Rápidas */}
                {!isCancelled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleChangeAgendaStatus(quickActionSlot, 'Confirmado')}
                        disabled={currentStatus === 'Confirmado'}
                        className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md flex items-center justify-center gap-2 transition-colors disabled:opacity-45"
                      >
                        <Icon name="check_circle" className="text-[18px] text-[#18B818]" />
                        <span>Confirmar</span>
                      </button>
                    )}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleChangeAgendaStatus(quickActionSlot, 'Chegou')}
                        disabled={currentStatus === 'Chegou'}
                        className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md flex items-center justify-center gap-2 transition-colors disabled:opacity-45"
                      >
                        <Icon name="schedule" className="text-[18px] text-[#FBBF24]" />
                        <span>Marcar Chegada</span>
                      </button>
                    )}

                    {(linkedOrder ? canViewPatio : canOpenOs) && (
                      <button
                        type="button"
                        onClick={() => handleConvertOrOpenOs(quickActionSlot)}
                        className="sm:col-span-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-lg flex items-center justify-center gap-2 transition-colors"
                      >
                        <Icon name={linkedOrder ? 'open_in_new' : 'assignment_add'} className="text-[19px]" />
                        <span>
                          {linkedOrder
                            ? `Abrir OS #${linkedOrder.number} no Pátio`
                            : 'Converter / Abrir OS no Pátio'}
                        </span>
                      </button>
                    )}

                    {waHref ? (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md flex items-center justify-center gap-2 transition-colors"
                      >
                        <Icon name="chat" className="text-[18px] text-[#18B818]" />
                        <span>Avisar no WhatsApp</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-400 opacity-50 font-label text-label-md flex items-center justify-center gap-2 cursor-not-allowed"
                      >
                        <Icon name="chat" className="text-[18px]" />
                        <span>Sem WhatsApp</span>
                      </button>
                    )}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleChangeAgendaStatus(quickActionSlot, 'Falta')}
                        disabled={currentStatus === 'Falta'}
                        className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md flex items-center justify-center gap-2 transition-colors disabled:opacity-45"
                      >
                        <Icon name="person_off" className="text-[18px] text-[#FBBF24]" />
                        <span>Marcar Falta</span>
                      </button>
                    )}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditAppointmentModal(quickActionSlot)}
                        className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md flex items-center justify-center gap-2 transition-colors"
                      >
                        <Icon name="edit" className="text-[18px]" />
                        <span>Editar</span>
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => requestCancelSlot(quickActionSlot)}
                        className="min-h-[42px] px-3 py-2 rounded-lg bg-transparent border border-white/10 text-red-400/90 hover:bg-red-500/10 hover:border-red-500/30 font-label text-label-md flex items-center justify-center gap-2 transition-colors"
                      >
                        <Icon name="cancel" className="text-[18px]" />
                        <span>Cancelar</span>
                      </button>
                    )}
                  </div>
                )}

                {isCancelled && (
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setQuickActionSlotId(null)}
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                    >
                      Fechar
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Novo Agendamento / Editar Agendamento */}
      {appointmentModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="appointment-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setAppointmentModalOpen(false);
              setEditingSlot(null);
            }
          }}
        >
          <div className="w-full max-w-lg rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-xl max-h-[92vh] overflow-y-auto flex flex-col my-auto">
            <header className="bg-[#112639] text-[#F4F7F9] px-5 py-4 border-b border-[#1D3549] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-[#0052CC] text-white flex items-center justify-center shrink-0">
                  <Icon name="calendar_month" className="text-[22px]" />
                </div>
                <div className="flex flex-col">
                  <h2 id="appointment-modal-title" className="font-headline text-headline-md text-[#F4F7F9]">
                    {editingSlot ? 'Editar Agendamento' : 'Novo Agendamento'}
                  </h2>
                  <span className="font-label text-label-sm text-[#93C5FD]">
                    {formatDateBR(formDateISO)} · Integração automática com Clientes &amp; Pátio
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAppointmentModalOpen(false);
                  setEditingSlot(null);
                }}
                aria-label="Fechar"
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <form onSubmit={handleSaveAppointment} className="p-5 flex flex-col gap-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Data</span>
                  <input
                    type="date"
                    required
                    value={formDateISO}
                    onChange={(e) => {
                      setFormDateISO(e.target.value);
                      setSlotModalError(null);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#0052CC] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Horário</span>
                  <select
                    value={timeInput}
                    onChange={(e) => {
                      const chosen = e.target.value;
                      const busy = modalDayBusyMap.get(chosen);
                      if (busy && (!editingSlot || busy.id !== editingSlot.id)) {
                        setSlotModalError(`O horário das ${chosen} está indisponível.`);
                        return;
                      }
                      setSlotModalError(null);
                      setTimeInput(chosen);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#0052CC] focus:outline-none"
                  >
                    {operatingTimes.map((t) => {
                      const existing = modalDayBusyMap.get(t);
                      const isSelf = Boolean(editingSlot && existing?.id === editingSlot.id);
                      const isBusy = Boolean(existing && !isSelf);
                      const statusText = !isBusy
                        ? `${t} — Livre`
                        : existing?.status === 'bloqueado'
                          ? `${t} — Bloqueado`
                          : `${t} — Ocupado (${existing?.placa || existing?.cliente})`;
                      return (
                        <option key={t} value={t} disabled={isBusy}>
                          {statusText}
                        </option>
                      );
                    })}
                  </select>
                </label>
              </div>

              {(!hasAnyFreeSlotForModalDate || slotModalError) && (
                <div
                  role="alert"
                  className="rounded-md bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/40 p-3 flex items-center gap-2"
                >
                  <Icon name="warning" className="text-[18px] shrink-0" />
                  <p className="font-body text-label-md">
                    {slotModalError || 'Todos os horários desta data estão ocupados ou bloqueados.'}
                  </p>
                </div>
              )}

              {/* Seletor Inteligente de Cliente */}
              <div className="flex flex-col gap-2 rounded-md bg-[#06111A] border border-[#1D3549] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-[#F4F7F9]">Cliente</span>
                  {customers.length > 0 && (
                    <input
                      type="search"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Filtrar cliente ou placa..."
                      className="px-2.5 py-1 rounded bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-label-sm focus:border-[#0052CC] focus:outline-none w-44"
                    />
                  )}
                </div>

                <div className="flex items-stretch gap-2">
                  <select
                    required
                    value={selectedCustomerId}
                    onChange={(e) => handleCustomerSelectChange(e.target.value)}
                    className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-md bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  >
                    {customers.length > 0 && (
                      <option value="" disabled>
                        Selecione um cliente cadastrado...
                      </option>
                    )}
                    {filteredCustomersForSelect.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({c.whatsapp})
                      </option>
                    ))}
                    <option value={CUSTOM_CUSTOMER_OPTION}>
                      Outro cliente (digitar manualmente)
                    </option>
                  </select>

                  {canCreateCustomer && (
                    <button
                      type="button"
                      onClick={() => setQuickCustomerOpen(true)}
                      title="Cadastrar novo cliente"
                      aria-label="Cadastrar novo cliente"
                      className="w-[42px] h-[42px] shrink-0 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white flex items-center justify-center transition-colors"
                    >
                      <Icon name="add" className="text-[20px]" />
                    </button>
                  )}
                </div>

                {(selectedCustomerId === CUSTOM_CUSTOMER_OPTION || customers.length === 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <input
                      type="text"
                      required
                      aria-label="Nome do cliente"
                      placeholder="Nome completo do cliente"
                      value={cliente}
                      onChange={(e) => setCliente(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                    />
                    <div className="flex flex-col gap-1">
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={15}
                        aria-label="WhatsApp"
                        placeholder={phonePlaceholder}
                        value={whatsapp}
                        onChange={(e) => {
                          setWhatsapp(formatPhoneBR(e.target.value));
                          if (phoneError) setPhoneError('');
                        }}
                        className={`w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0D1E2D] border text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:outline-none ${
                          phoneError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#0052CC]'
                        }`}
                      />
                      {phoneError && (
                        <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                          {phoneError}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {selectedCustomerId &&
                  selectedCustomerId !== CUSTOM_CUSTOMER_OPTION && (
                    <div className="flex flex-col gap-1">
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={15}
                        aria-label="WhatsApp"
                        placeholder={phonePlaceholder}
                        value={whatsapp}
                        onChange={(e) => {
                          setWhatsapp(formatPhoneBR(e.target.value));
                          if (phoneError) setPhoneError('');
                        }}
                        className={`w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#0D1E2D] border text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-label-md focus:outline-none ${
                          phoneError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#0052CC]'
                        }`}
                      />
                      {phoneError && (
                        <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                          {phoneError}
                        </span>
                      )}
                    </div>
                  )}
              </div>

              {selectedRegisteredCustomer && selectedRegisteredCustomer.veiculos.length > 1 && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-[var(--text-secondary)]">
                    Veículos cadastrados de {selectedRegisteredCustomer.nome}
                  </span>
                  <select
                    value=""
                    onChange={(e) => {
                      const v = selectedRegisteredCustomer.veiculos.find(
                        (item) => item.id === e.target.value
                      );
                      if (v) {
                        setPlaca(formatPlateBR(v.placa));
                        setPlateError('');
                        setModelo(v.ano && v.ano !== '-' ? `${v.modelo} ${v.ano}` : v.modelo);
                        setVehicleEditedManually(false);
                      }
                    }}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  >
                    <option value="" disabled>
                      Trocar entre veículos deste cliente...
                    </option>
                    {selectedRegisteredCustomer.veiculos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.placa} — {v.modelo} {v.ano}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Placa (Mercosul / Antiga)</span>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    placeholder={PLATE_PLACEHOLDER}
                    value={placa}
                    onChange={(e) => {
                      setVehicleEditedManually(true);
                      setPlaca(formatPlateBR(e.target.value));
                      if (plateError) setPlateError('');
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md uppercase focus:outline-none ${
                      plateError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#0052CC]'
                    }`}
                  />
                  {plateError && (
                    <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                      {plateError}
                    </span>
                  )}
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Modelo / Ano</span>
                  <input
                    type="text"
                    required
                    placeholder="Ex.: Mercedes Sprinter 2022"
                    value={modelo}
                    onChange={(e) => {
                      setVehicleEditedManually(true);
                      setModelo(e.target.value);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Serviço (Catálogo)</span>
                  <select
                    required
                    value={selectedServiceOption}
                    onChange={(e) => setSelectedServiceOption(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  >
                    {services.length > 0 && (
                      <option value="" disabled>
                        Selecione um serviço cadastrado...
                      </option>
                    )}
                    {services.map((srv) => (
                      <option key={srv.id} value={srv.nome}>
                        {srv.nome} — {srv.categoria} ({formatBRL(srv.precoSugerido)})
                      </option>
                    ))}
                    <option value={CUSTOM_SERVICE_OPTION}>
                      Outro serviço (digitar manualmente)
                    </option>
                  </select>
                </label>

                {(selectedServiceOption === CUSTOM_SERVICE_OPTION || services.length === 0) && (
                  <input
                    type="text"
                    required
                    aria-label="Descrever serviço manualmente"
                    placeholder="Ex.: Troca de óleo e revisão rápida"
                    value={customServico}
                    onChange={(e) => setCustomServico(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  />
                )}
              </div>

              {editingSlot && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Situação</span>
                  <select
                    value={formAgendaStatus}
                    onChange={(e) => setFormAgendaStatus(e.target.value as AgendaAppointmentStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  >
                    <option value="Agendado">Agendado</option>
                    <option value="Confirmado">Confirmado</option>
                    <option value="Chegou">Chegou</option>
                    <option value="Convertido em OS">Convertido em OS</option>
                    <option value="Falta">Falta</option>
                  </select>
                </label>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[#F4F7F9]">
                  Informações do Veículo / Avarias Pré-existentes (opcional)
                </span>
                <textarea
                  rows={2}
                  placeholder="Ex: Lataria riscada na lateral direita, farol trincado..."
                  value={informacoesVeiculo}
                  onChange={(e) => setInformacoesVeiculo(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                />
              </label>

              <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setAppointmentModalOpen(false);
                    setEditingSlot(null);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!hasAnyFreeSlotForModalDate}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-lg transition-colors disabled:opacity-50"
                >
                  {editingSlot ? 'Salvar Alterações' : 'Salvar Agendamento'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Bloquear Horários / Dias (preservado) */}
      {blockModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="block-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBlockModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-xl max-h-[92vh] overflow-y-auto flex flex-col my-auto">
            <header className="bg-[#112639] text-[#F4F7F9] px-5 py-4 border-b border-[#1D3549] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/40 flex items-center justify-center shrink-0">
                  <Icon name="block" className="text-[22px]" />
                </div>
                <div className="flex flex-col">
                  <h2 id="block-modal-title" className="font-headline text-headline-md text-[#F4F7F9]">
                    Bloquear Horários / Dias
                  </h2>
                  <span className="font-label text-label-sm text-[#FCA5A5]">
                    Bloqueie faixas de horário sem afetar atendimentos já marcados
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlockModalOpen(false)}
                aria-label="Fechar"
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <form onSubmit={handleSaveBlockModal} className="p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Intervalo de Horários
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const start = operatingHours.abertura;
                        const end = '12:00' >= start && '12:00' <= operatingHours.fechamento ? '12:00' : operatingHours.fechamento;
                        setBlockTimeStart(start);
                        setBlockTimeEnd(end < start ? start : end);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm transition-colors"
                    >
                      Manhã (08–12h)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const start = '13:00' >= operatingHours.abertura ? '13:00' : operatingHours.abertura;
                        const end = operatingHours.fechamento;
                        setBlockTimeStart(start <= end ? start : end);
                        setBlockTimeEnd(end);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm transition-colors"
                    >
                      Tarde (13–{operatingHours.fechamento.slice(0, 2)}h)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBlockTimeStart(operatingHours.abertura);
                        setBlockTimeEnd(operatingHours.fechamento);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm transition-colors"
                    >
                      Dia inteiro
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-[var(--text-secondary)]">
                      De (Início)
                    </span>
                    <select
                      value={blockTimeStart}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBlockTimeStart(val);
                        if (val > blockTimeEnd) setBlockTimeEnd(val);
                      }}
                      className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#0052CC] focus:outline-none"
                    >
                      {operatingTimes.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-[var(--text-secondary)]">
                      Até (Fim)
                    </span>
                    <select
                      value={blockTimeEnd}
                      onChange={(e) => setBlockTimeEnd(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-mono text-mono-md focus:border-[#0052CC] focus:outline-none"
                    >
                      {operatingTimes.filter((t) => t >= blockTimeStart).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {/* Calendário do Mês */}
              <div className="flex flex-col gap-2 rounded-md bg-[#06111A] border border-[#1D3549] p-4">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Dias do Mês ({selectedBlockDates.length} selecionado
                    {selectedBlockDates.length === 1 ? '' : 's'})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllDaysOfDisplayedMonth}
                      className="px-2.5 py-1 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-sm transition-colors"
                    >
                      Mês todo
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBlockDates([])}
                      className="px-2.5 py-1 rounded-lg bg-transparent border border-white/10 text-red-400/90 hover:bg-red-500/10 hover:border-red-500/30 font-label text-label-sm transition-colors"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 py-1">
                  <button
                    type="button"
                    onClick={() => shiftBlockCalendarMonth(-1)}
                    aria-label="Mês anterior"
                    className="w-9 h-9 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
                  >
                    <Icon name="chevron_left" className="text-[18px]" />
                  </button>
                  <span className="font-title text-title-sm text-[#F4F7F9]">
                    {MONTH_NAMES_PT[blockCalendarMonth]} {blockCalendarYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => shiftBlockCalendarMonth(1)}
                    aria-label="Próximo mês"
                    className="w-9 h-9 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
                  >
                    <Icon name="chevron_right" className="text-[18px]" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center pt-1">
                  {WEEKDAY_LABELS_PT.map((wd) => (
                    <span
                      key={wd}
                      className="font-label text-label-sm text-[var(--text-secondary)] py-1"
                    >
                      {wd}
                    </span>
                  ))}
                  {Array.from({ length: calendarDays.firstWeekday }).map((_, idx) => (
                    <span key={`empty-${idx}`} aria-hidden="true" />
                  ))}
                  {Array.from({ length: calendarDays.totalDays }, (_, idx) => {
                    const day = idx + 1;
                    const iso = formatDateISO(blockCalendarYear, blockCalendarMonth, day);
                    const isSelected = selectedBlockDates.includes(iso);
                    const hasExistingBlock = blockedDatesSet.has(iso);
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => toggleBlockDate(iso)}
                        aria-pressed={isSelected}
                        className={`relative h-[38px] rounded font-mono text-label-md transition-colors flex flex-col items-center justify-center ${
                          isSelected
                            ? 'bg-red-500/15 text-red-300 border border-red-400/50 font-bold'
                            : 'bg-[#0D1E2D] text-[#F4F7F9] border border-[#1D3549] hover:border-[#0052CC]'
                        }`}
                      >
                        <span>{String(day).padStart(2, '0')}</span>
                        {hasExistingBlock && !isSelected && (
                          <span
                            className="w-1 h-1 rounded-full bg-[#F87171] absolute bottom-1"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="font-body text-label-md text-[var(--text-secondary)] p-3 rounded-md bg-[#06111A] border border-[#1D3549]">
                {selectedBlockDates.length === 0 ? (
                  'Selecione ao menos um dia no calendário acima para bloquear os horários.'
                ) : (
                  <>
                    Serão bloqueados{' '}
                    <strong className="text-[#F4F7F9]">
                      {blockTimesRange.length * selectedBlockDates.length} horário(s)
                    </strong>{' '}
                    (
                    {blockTimeStart === blockTimeEnd
                      ? `às ${blockTimeStart}`
                      : `de ${blockTimeStart} até ${blockTimeEnd}`}{' '}
                    em {selectedBlockDates.length}{' '}
                    {selectedBlockDates.length === 1 ? 'dia' : 'dias'}). Horários já ocupados por
                    clientes serão preservados.
                  </>
                )}
              </p>

              <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setBlockModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={selectedBlockDates.length === 0}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-lg transition-colors disabled:opacity-50"
                >
                  Confirmar Bloqueio
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Cancelamento */}
      {slotPendingCancel && (() => {
        const linkedOrder = slotPendingCancel.osId
          ? orders.find((o) => o.id === slotPendingCancel.osId) || null
          : null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-confirm-modal-title"
            className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSlotPendingCancel(null);
            }}
          >
            <div className="w-full max-w-md rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-xl overflow-hidden flex flex-col my-auto">
              <header className="bg-[#112639] text-[#F4F7F9] px-5 py-4 border-b border-[#1D3549] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-md bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/40 flex items-center justify-center shrink-0">
                    <Icon name="warning" className="text-[22px]" />
                  </div>
                  <div className="flex flex-col">
                    <h2 id="cancel-confirm-modal-title" className="font-headline text-headline-md text-[#F4F7F9]">
                      Confirmar Cancelamento
                    </h2>
                    <span className="font-label text-label-md text-[#FCA5A5]">
                      {slotPendingCancel.time} · {formatDateBR(slotPendingCancel.dateISO)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSlotPendingCancel(null)}
                  aria-label="Fechar"
                  className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
                >
                  <Icon name="close" className="text-[20px]" />
                </button>
              </header>

              <div className="p-5 flex flex-col gap-4">
                <p className="font-body text-body-md text-[#F4F7F9]">
                  Deseja realmente cancelar este agendamento? O horário voltará a ficar disponível
                  para novos clientes e o registro ficará salvo como <strong>Cancelado</strong> na
                  lista.
                </p>

                <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-3.5 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-mono-md text-[#F4F7F9]">
                      {slotPendingCancel.placa}
                    </span>
                    <span className="font-label text-label-md text-[var(--text-secondary)]">
                      {slotPendingCancel.modelo}
                    </span>
                  </div>
                  <span className="font-body text-label-md text-[var(--text-secondary)]">
                    Cliente: {slotPendingCancel.cliente}
                  </span>
                  <span className="font-body text-label-md text-[#F4F7F9]">
                    Serviço: {slotPendingCancel.servico}
                  </span>
                </div>

                {linkedOrder && (
                  <div className="rounded-md bg-[#3A280A] border border-[#F59E0B]/50 p-3.5 flex flex-col gap-2">
                    <div className="flex items-start gap-2 text-[#FBBF24]">
                      <Icon name="assignment_late" className="text-[20px] shrink-0 mt-0.5" />
                      <p className="font-body text-label-md text-[#FDE68A]">
                        Existe a <strong>OS #{linkedOrder.number}</strong> ({linkedOrder.placa} ·{' '}
                        <strong>{linkedOrder.status}</strong>) aberta no Pátio para este horário. O
                        que deseja fazer?
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 pt-1">
                      <label className="flex items-start gap-2 cursor-pointer text-[#F4F7F9] font-body text-label-md">
                        <input
                          type="radio"
                          name="cancelOsAction"
                          value="only_slot"
                          checked={cancelOsAction === 'only_slot'}
                          onChange={() => setCancelOsAction('only_slot')}
                          className="mt-1 accent-[#18B818]"
                        />
                        <span>Apenas cancelar o agendamento (manter OS #{linkedOrder.number} no Pátio)</span>
                      </label>
                      {permissions.patio.editarOs && (
                        <label className="flex items-start gap-2 cursor-pointer text-[#F4F7F9] font-body text-label-md">
                          <input
                            type="radio"
                            name="cancelOsAction"
                            value="close_os"
                            checked={cancelOsAction === 'close_os'}
                            onChange={() => setCancelOsAction('close_os')}
                            className="mt-1 accent-[#18B818]"
                          />
                          <span>
                            Cancelar agendamento e encerrar a OS #{linkedOrder.number} (marcar como Entregue)
                          </span>
                        </label>
                      )}
                      {canViewPatio && (
                        <label className="flex items-start gap-2 cursor-pointer text-[#F4F7F9] font-body text-label-md">
                          <input
                            type="radio"
                            name="cancelOsAction"
                            value="edit_os"
                            checked={cancelOsAction === 'edit_os'}
                            onChange={() => setCancelOsAction('edit_os')}
                            className="mt-1 accent-[#18B818]"
                          />
                          <span>
                            Cancelar agendamento e abrir a OS #{linkedOrder.number} para atualizar
                          </span>
                        </label>
                      )}
                    </div>
                  </div>
                )}

                <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setSlotPendingCancel(null)}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmCancel}
                    className="min-h-[42px] px-5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-lg transition-colors"
                  >
                    Sim, Cancelar
                  </button>
                </footer>
              </div>
            </div>
          </div>
        );
      })()}
      {canCreateCustomer && (
        <QuickCustomerModal
          isOpen={quickCustomerOpen}
          settings={settings}
          onClose={() => setQuickCustomerOpen(false)}
          onSaveCustomer={onQuickCreateCustomer}
          onCustomerCreated={(created, submittedPlate) => {
            setCustomerSearch('');
            setSelectedCustomerId(created.id);
            setCliente(created.nome);
            setWhatsapp(created.whatsapp);
            setSelectedCustomerPin(created.pin);
            const matchedVehicle =
              created.veiculos.find(
                (v) => normalizePlate(v.placa) === normalizePlate(submittedPlate)
              ) || created.veiculos[0];
            if (matchedVehicle) {
              setPlaca(matchedVehicle.placa);
              setModelo(
                matchedVehicle.ano && matchedVehicle.ano !== '-'
                  ? `${matchedVehicle.modelo} ${matchedVehicle.ano}`
                  : matchedVehicle.modelo
              );
              setVehicleEditedManually(false);
            }
          }}
        />
      )}
    </div>
  );
};
