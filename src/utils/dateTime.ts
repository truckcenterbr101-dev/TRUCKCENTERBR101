export const BRASILIA_TIMEZONE = 'America/Sao_Paulo';

const DATE_PARTS_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  timeZone: BRASILIA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DATE_TIME_PARTS_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  timeZone: BRASILIA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function extractParts(
  formatter: Intl.DateTimeFormat,
  date: Date
): Record<string, string> {
  const result: Record<string, string> = {};
  formatter.formatToParts(date).forEach((part) => {
    if (part.type !== 'literal') {
      result[part.type] = part.value;
    }
  });
  // Alguns navegadores retornam "24" na meia-noite com hour12: false
  if (result.hour === '24') {
    result.hour = '00';
  }
  return result;
}

/**
 * Retorna a data atual no fuso oficial de Brasília (America/Sao_Paulo)
 * no formato YYYY-MM-DD — nunca sofre desvio de UTC após as 21:00.
 */
export function getTodayBrasiliaISO(): string {
  const parts = extractParts(DATE_PARTS_FORMATTER, new Date());
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Retorna o horário atual no fuso oficial de Brasília (America/Sao_Paulo)
 * no formato HH:mm.
 */
export function getNowTimeBrasilia(): string {
  const parts = extractParts(DATE_TIME_PARTS_FORMATTER, new Date());
  return `${parts.hour}:${parts.minute}`;
}

/**
 * Retorna um timestamp ISO 8601 no fuso oficial de Brasília (UTC-03:00),
 * ex.: 2026-12-18T21:50:12-03:00.
 */
export function getNowBrasiliaTimestampISO(): string {
  const parts = extractParts(DATE_TIME_PARTS_FORMATTER, new Date());
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}-03:00`;
}

/**
 * Soma ou subtrai dias a partir de uma data YYYY-MM-DD sem sofrer desvio de timezone.
 */
export function addDaysBrasiliaISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Retorna uma data deslocada em N dias a partir do dia atual de Brasília (YYYY-MM-DD).
 */
export function getOffsetDateBrasiliaISO(days: number): string {
  return addDaysBrasiliaISO(getTodayBrasiliaISO(), days);
}

/**
 * Retorna o primeiro dia do mês atual em Brasília (YYYY-MM-01).
 */
export function getMonthStartBrasiliaISO(): string {
  return `${getTodayBrasiliaISO().slice(0, 7)}-01`;
}

/**
 * Formata uma data ISO (YYYY-MM-DD) ou timestamp completo para DD/MM/YYYY
 * sempre respeitando o fuso horário de Brasília (America/Sao_Paulo).
 */
export function formatDateBR(value: string | Date | number): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return trimmed;
    const parts = extractParts(DATE_PARTS_FORMATTER, parsed);
    return `${parts.day}/${parts.month}/${parts.year}`;
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  const parts = extractParts(DATE_PARTS_FORMATTER, parsed);
  return `${parts.day}/${parts.month}/${parts.year}`;
}

/**
 * Formata um timestamp (ISO string, Date ou epoch ms) para DD/MM/YYYY HH:mm
 * sempre respeitando o fuso horário de Brasília (America/Sao_Paulo).
 */
export function formatDateTimeBR(timestamp: string | Date | number): string {
  if (!timestamp) return '';
  if (typeof timestamp === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(timestamp.trim())) {
    return `${formatDateBR(timestamp.trim())} 00:00`;
  }
  const parsed = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return String(timestamp);
  const parts = extractParts(DATE_TIME_PARTS_FORMATTER, parsed);
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/**
 * Formata uma data YYYY-MM-DD de forma curta (ex.: "18 de Dez") sem desvio de UTC.
 */
export function formatShortDateBrasilia(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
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
