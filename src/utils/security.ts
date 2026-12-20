/**
 * Utilitários centrais de sanitização, validação segura de URLs
 * e mascaramento de erros técnicos para o Portal Público.
 */

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const BIDI_ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF\u202A-\u202E]/g;
const HTML_TAG_RE = /<[^>]*>/g;
const ANGLE_BRACKETS_RE = /[<>]/g;

/**
 * Sanitiza entrada de texto em linha única durante a digitação
 * (preserva espaço no cursor enquanto remove tags, caracteres de controle e <>).
 */
export function sanitizePortalInputLive(value: string, maxLength = 120): string {
  return String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(BIDI_ZERO_WIDTH_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(ANGLE_BRACKETS_RE, '')
    .slice(0, maxLength);
}

/**
 * Sanitiza entrada de texto multilinha (ex.: sintomas/observações) durante a digitação.
 */
export function sanitizePortalMultilineLive(value: string, maxLength = 400): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(CONTROL_CHARS_RE, '')
    .replace(BIDI_ZERO_WIDTH_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(ANGLE_BRACKETS_RE, '')
    .slice(0, maxLength);
}

/**
 * Sanitiza e normaliza texto final de campo curto antes do envio/persistência.
 */
export function sanitizePortalText(value: string, maxLength = 120): string {
  return sanitizePortalInputLive(value, maxLength * 2)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Sanitiza e normaliza texto final multilinha antes do envio/persistência.
 */
export function sanitizePortalMultilineText(value: string, maxLength = 400): string {
  return sanitizePortalMultilineLive(value, maxLength * 2)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength);
}

/**
 * Valida se um e-mail institucional é seguro para uso em href="mailto:...".
 */
export function sanitizeMailtoAddress(email?: string | null): string | null {
  const clean = String(email ?? '').trim();
  if (!clean || clean.length > 160) return null;
  if (/[?\s<>'"\\]/.test(clean)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return clean;
}

/**
 * Valida e permite apenas URLs de imagem seguras para <img> e backgroundImage CSS:
 * - Caminhos relativos locais (/logo-truck-center.jpeg)
 * - URLs http:// ou https:// válidas
 * - Data URLs exclusivamente de imagens raster (png, jpeg, jpg, webp, gif) sem SVG/HTML
 */
export function sanitizeSafeImageSrc(
  url?: string | null,
  fallback = '/logo-truck-center.jpeg'
): string {
  const raw = String(url ?? '').trim();
  if (!raw) return fallback;
  if (/[\r\n"'()<>]/.test(raw)) return fallback;

  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }

  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(raw)) {
    return raw;
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // URL inválida retorna fallback seguro
  }

  return fallback;
}

/**
 * Valida URL externa http/https (ex.: links sociais), bloqueando javascript:, data:, etc.
 */
export function sanitizeExternalHttpUrl(url?: string | null): string | null {
  const raw = String(url ?? '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

const INTERNAL_DB_LEAK_RE =
  /(postgres|postgrest|pgrst\d*|plpgsql|pg_advisory|supabase|schema cache|relation\s+"?|column\s+"?|constraint\s+"?|violates\s+(unique|foreign key|not-null|check)|permission denied|row-level security|\brls\b|function\s+public\.|duplicate key|syntax error|agenda_slots|service_orders|service_order_items|catalog_services|workshop_settings|customers|vehicles|employees|budgets|cpf_cnpj|whatsapp_digits|lancado_no_caixa|p_data_iso|p_horario|p_pin|p_placa|sqlstate|\b(23505|23503|22p02|42501|42p01)\b|\.sql\b|stack|jwt)/i;

const SAFE_PORTAL_BUSINESS_MESSAGES: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /horário já foi reservado|já foi reservado por outro cliente/i,
    message: 'Este horário já foi reservado por outro cliente. Por favor, escolha outro horário disponível.',
  },
  {
    pattern: /horário está bloqueado/i,
    message: 'Este horário está bloqueado pela oficina. Por favor, escolha outro horário disponível.',
  },
  {
    pattern: /data ou horário já encerrado/i,
    message: 'Não é possível agendar em data ou horário já encerrado. Escolha outro horário disponível.',
  },
  {
    pattern: /dados inválidos para agendamento/i,
    message: 'Dados inválidos para agendamento. Verifique nome, WhatsApp, placa e PIN de 4 dígitos.',
  },
  {
    pattern: /placa já está vinculada a outro cadastro/i,
    message: 'Esta placa já está vinculada a outro cadastro. Confirme o WhatsApp cadastrado ou fale com a recepção.',
  },
  {
    pattern: /prazo máximo.*agendamento|data muito distante/i,
    message: 'Selecione uma data dentro dos próximos 180 dias para o agendamento online.',
  },
  {
    pattern: /failed to fetch|networkerror|network request failed|load failed|fetch/i,
    message: 'Falha de conexão no momento. Verifique sua internet e tente novamente em instantes.',
  },
];

/**
 * Converte qualquer erro técnico do Supabase/PostgreSQL em mensagem amigável
 * para visitantes anônimos do Portal Público, evitando vazar nomes de tabelas,
 * colunas, constraints ou arquivos SQL internos.
 */
export function sanitizePublicErrorMessage(err: unknown, fallbackMessage: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const cleaned = raw.trim();
  if (!cleaned) return fallbackMessage;

  for (const rule of SAFE_PORTAL_BUSINESS_MESSAGES) {
    if (rule.pattern.test(cleaned)) {
      return rule.message;
    }
  }

  if (INTERNAL_DB_LEAK_RE.test(cleaned)) {
    return fallbackMessage;
  }

  // Limita mensagens longas desconhecidas que possam conter traces técnicos
  if (cleaned.length > 180 || cleaned.includes('\n')) {
    return fallbackMessage;
  }

  return cleaned;
}
