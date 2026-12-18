import { OsFilterKey, OsStage, WorkshopSettings } from '../types';

export const BRASIL_TIMEZONE = 'America/Sao_Paulo';

export function getTodaySP(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BRASIL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function getNowTimeSP(): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: BRASIL_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getOffsetDateSP(days: number): string {
  return addDaysISO(getTodaySP(), days);
}

export function getMonthStartSP(): string {
  const today = getTodaySP();
  return `${today.slice(0, 7)}-01`;
}

export function formatShortDateSP(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const months = [
    'Jan',
    'Fev',
    'Mar',
    'Abr',
    'Mai',
    'Jun',
    'Jul',
    'Ago',
    'Set',
    'Out',
    'Nov',
    'Dez',
  ];
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return `${String(dt.getUTCDate()).padStart(2, '0')} de ${months[dt.getUTCMonth()]}`;
}

export function formatBRL(val: number): string {
  const num = Number(val || 0);
  const abs = Math.abs(num);
  const formatted = abs
    .toFixed(2)
    .replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${num < 0 ? '-' : ''}R$ ${formatted}`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function normalizeDigits(value: string): string {
  return (value || '').replace(/\D/g, '');
}

export function normalizePlate(value: string): string {
  return (value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function stageToFilterKey(stage: OsStage): OsFilterKey {
  switch (stage) {
    case 'Aguardando Avaliação':
      return 'avaliacao';
    case 'Orçamento Pendente':
      return 'orcamento';
    case 'Aprovado':
      return 'aprovado';
    case 'Em Execução':
      return 'execucao';
    case 'Aguardando Peça':
      return 'peca';
    case 'Pronto':
      return 'pronto';
    case 'Entregue':
      return 'entregue';
  }
}

export function getOsTotals(
  pecas: { qtd: number; unit: number }[],
  mao: { qtd: number; unit: number }[]
) {
  const totalPecas = pecas.reduce((acc, i) => acc + Number(i.qtd || 0) * Number(i.unit || 0), 0);
  const totalMao = mao.reduce((acc, i) => acc + Number(i.qtd || 0) * Number(i.unit || 0), 0);
  return {
    totalPecas,
    totalMao,
    totalGeral: totalPecas + totalMao,
  };
}

export function downloadCSV(filename: string, rows: string[][]): void {
  const escapeCell = (cell: string) => {
    const str = String(cell ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const csvContent =
    '\uFEFF' + rows.map((row) => row.map(escapeCell).join(';')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function formatWorkshopFullAddress(
  settings: Pick<WorkshopSettings, 'endereco' | 'numero' | 'cep' | 'uf'>
): string {
  const street = (settings.endereco || '').trim();
  const num = (settings.numero || '').trim();
  const uf = (settings.uf || '').trim().toUpperCase();
  const cep = (settings.cep || '').trim();

  let full = street;
  if (num && !street.includes(`nº ${num}`)) {
    full = full ? `${full}, nº ${num}` : `nº ${num}`;
  }
  if (uf && !street.endsWith(`- ${uf}`)) {
    full = full ? `${full} - ${uf}` : uf;
  }
  if (cep) {
    full = full ? `${full} • CEP ${cep}` : `CEP ${cep}`;
  }
  return full;
}

export function formatInstagramUrl(instagram?: string): string | null {
  const raw = (instagram || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  const handle = raw.replace(/^@+/, '');
  return handle ? `https://instagram.com/${handle}` : null;
}

export function slugifyFilename(value: string, fallback = 'oficina'): string {
  const cleaned = (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function getPhonePlaceholderFromSettings(phone?: string): string {
  const digits = normalizeDigits(phone || '');
  const ddd = digits.length >= 2 ? digits.slice(0, 2) : '00';
  return `(${ddd}) 99999-9999`;
}

export const APP_MIN_OPERATING_TIME = '08:00';
export const APP_MAX_OPERATING_TIME = '18:00';

export const APP_ALLOWED_OPERATING_TIMES: readonly string[] = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
];

function parseHHMMToMinutes(time?: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec((time || '').trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function clampOperatingTime(time: string | undefined, fallback: string): string {
  const mins = parseHHMMToMinutes(time);
  const fallbackMins = parseHHMMToMinutes(fallback) ?? 480;
  const minAllowed = 8 * 60; // 08:00
  const maxAllowed = 18 * 60; // 18:00
  const target = mins === null ? fallbackMins : Math.min(maxAllowed, Math.max(minAllowed, mins));
  const hh = String(Math.floor(target / 60)).padStart(2, '0');
  const mm = String(target % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function normalizeOperatingHours(
  abertura?: string,
  fechamento?: string
): { abertura: string; fechamento: string } {
  const start = clampOperatingTime(abertura, APP_MIN_OPERATING_TIME);
  const end = clampOperatingTime(fechamento, APP_MAX_OPERATING_TIME);
  return start <= end ? { abertura: start, fechamento: end } : { abertura: start, fechamento: start };
}

export function generateOperatingTimeSlots(
  abertura = APP_MIN_OPERATING_TIME,
  fechamento = APP_MAX_OPERATING_TIME
): string[] {
  const norm = normalizeOperatingHours(abertura, fechamento);
  return APP_ALLOWED_OPERATING_TIMES.filter((t) => t >= norm.abertura && t <= norm.fechamento);
}

export function isTimeWithinOperatingHours(
  timeHHMM: string,
  abertura = APP_MIN_OPERATING_TIME,
  fechamento = APP_MAX_OPERATING_TIME
): boolean {
  const mins = parseHHMMToMinutes(timeHHMM);
  if (mins === null) return false;
  const norm = normalizeOperatingHours(abertura, fechamento);
  const startMins = parseHHMMToMinutes(norm.abertura) ?? 480;
  const endMins = parseHHMMToMinutes(norm.fechamento) ?? 1080;
  return mins >= startMins && mins <= endMins && mins >= 480 && mins <= 1080;
}

export function isWorkshopOpenNowSP(
  manualOpen: boolean,
  abertura = APP_MIN_OPERATING_TIME,
  fechamento = APP_MAX_OPERATING_TIME
): boolean {
  if (!manualOpen) return false;
  const nowSP = getNowTimeSP();
  return isTimeWithinOperatingHours(nowSP, abertura, fechamento);
}


