export const PHONE_PLACEHOLDER = '(31) 99999-9999';
export const PHONE_ERROR_MESSAGE =
  'Informe um WhatsApp válido com DDD: (31) 99999-9999';
export const LANDLINE_ERROR_MESSAGE =
  'Informe um telefone válido com DDD: (31) 99999-9999';

export const PLATE_PLACEHOLDER = 'ABC-1D23';
export const PLATE_ERROR_MESSAGE =
  'Informe uma placa válida no padrão ABC-1234 ou ABC-1D23';
export const PLATE_REGEX = /^[A-Z]{3}-?[0-9][A-Z0-9][0-9]{2}$/;

export const YEAR_PLACEHOLDER = '2024';
export const YEAR_ERROR_MESSAGE =
  'Informe um ano válido (ex.: 2022 ou 2022/2023)';

export const VALID_BR_DDDS = new Set<string>([
  '11', '12', '13', '14', '15', '16', '17', '18', '19',
  '21', '22', '24', '27', '28',
  '31', '32', '33', '34', '35', '37', '38',
  '41', '42', '43', '44', '45', '46', '47', '48', '49',
  '51', '53', '54', '55',
  '61', '62', '63', '64', '65', '66', '67', '68', '69',
  '71', '73', '74', '75', '77', '79',
  '81', '82', '83', '84', '85', '86', '87', '88', '89',
  '91', '92', '93', '94', '95', '96', '97', '98', '99',
]);

/**
 * Remove todos os caracteres não numéricos e limita a 11 dígitos (padrão BR).
 */
export function normalizePhoneDigits(value: string): string {
  return String(value || '').replace(/\D/g, '').slice(0, 11);
}

/**
 * Aplica máscara dinâmica de telefone brasileiro:
 * - 11 dígitos (celular): (XX) XXXXX-XXXX
 * - 10 dígitos (fixo):    (XX) XXXX-XXXX
 */
export function formatPhoneBR(value: string): string {
  const digits = normalizePhoneDigits(value);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}

/**
 * Valida se o telefone/WhatsApp possui DDD válido, 10 ou 11 dígitos
 * e não é uma sequência de dígitos todos iguais (ex.: (11) 11111-1111).
 */
export function isValidPhoneBR(value: string): boolean {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 10 && digits.length !== 11) return false;
  if (!VALID_BR_DDDS.has(digits.slice(0, 2))) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  return true;
}

/**
 * Filtra caractere a caractere segundo a estrutura oficial da placa brasileira:
 * - Posições 1-3: letras (A-Z)
 * - Posição 4: número (0-9)
 * - Posição 5: letra ou número (A-Z ou 0-9) — padrão Antigo e Mercosul
 * - Posições 6-7: números (0-9)
 */
export function sanitizePlateInput(value: string): string {
  const raw = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let result = '';

  for (let i = 0; i < raw.length && result.length < 7; i++) {
    const ch = raw[i];
    const pos = result.length;
    if (pos < 3) {
      if (/[A-Z]/.test(ch)) result += ch;
    } else if (pos === 3) {
      if (/[0-9]/.test(ch)) result += ch;
    } else if (pos === 4) {
      if (/[A-Z0-9]/.test(ch)) result += ch;
    } else {
      if (/[0-9]/.test(ch)) result += ch;
    }
  }

  return result;
}

/**
 * Aplica máscara visual automática AAA-0A00 ou AAA-0000 durante a digitação.
 */
export function formatPlateBR(value: string): string {
  const clean = sanitizePlateInput(value);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

/**
 * Formata uma placa já salva no banco (ex.: ABC1D23) para exibição visual (ABC-1D23).
 * Caso não siga o padrão brasileiro estrito, retorna o valor em maiúsculas preservado.
 */
export function displayPlateBR(value: string): string {
  const clean = normalizePlateForDB(value);
  if (PLATE_REGEX.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return String(value || '').toUpperCase().trim();
}

/**
 * Normaliza a placa para gravação consistente no banco de dados:
 * sempre em MAIÚSCULAS e sem hífen (ex.: ABC1D23).
 */
export function normalizePlateForDB(value: string): string {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 7);
}

/**
 * Valida placa brasileira (Antiga AAA-0000 ou Mercosul AAA-0A00),
 * aceitando com ou sem hífen.
 */
export function isValidPlateBR(value: string): boolean {
  const trimmed = String(value || '').toUpperCase().trim();
  if (!trimmed) return false;
  return PLATE_REGEX.test(trimmed);
}

/**
 * Compara duas placas ignorando hífen, espaços e capitalização.
 */
export function matchesPlateNormalized(a: string, b: string): boolean {
  const na = normalizePlateForDB(a);
  const nb = normalizePlateForDB(b);
  return Boolean(na && nb && na === nb);
}

/**
 * Aplica máscara para Ano do Veículo (aceita YYYY ou YYYY/YYYY).
 */
export function formatVehicleYear(value: string): string {
  const cleaned = String(value || '').replace(/[^\d/]/g, '');
  const digits = cleaned.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 4) {
    return cleaned.endsWith('/') && digits.length === 4 ? `${digits}/` : digits;
  }
  return `${digits.slice(0, 4)}/${digits.slice(4, 8)}`;
}

/**
 * Valida ano do veículo (vazio ou '-' é aceito quando opcional).
 */
export function isValidVehicleYear(value: string, required = false): boolean {
  const trimmed = String(value || '').trim();
  if (!trimmed || trimmed === '-') return !required;
  const match = /^(\d{4})(?:\/(\d{4}))?$/.exec(trimmed);
  if (!match) return false;
  const maxYear = new Date().getFullYear() + 2;
  const y1 = Number(match[1]);
  if (y1 < 1950 || y1 > maxYear) return false;
  if (match[2]) {
    const y2 = Number(match[2]);
    if (y2 < y1 || y2 > y1 + 1 || y2 > maxYear) return false;
  }
  return true;
}

/**
 * Padroniza texto de modelo de veículo (remove espaços duplicados nas bordas/meio).
 */
export function normalizeVehicleModel(value: string): string {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

export const INTERNAL_AUTH_DOMAIN = '@truckcenter.local';
export const CORPORATE_USERNAME_PLACEHOLDER = 'Ex: DANILO.BASTOS';

/**
 * Centraliza a validação e conversão de usuário corporativo (ex: DANILO.BASTOS)
 * para o e-mail interno do Supabase Auth (`nome.sobrenome@truckcenter.local`),
 * preservando logins antigos que já contenham `@`.
 */
export function formatarLoginCorporativo(entrada: string): string {
  const entradaLimpa = String(entrada || '').trim().toLowerCase().replace(/\s+/g, '');

  if (entradaLimpa.includes('@')) {
    return entradaLimpa;
  }

  if (!entradaLimpa.includes('.')) {
    throw new Error(`Usuário inválido (${entradaLimpa}). Use o padrão NOME.SOBRENOME`);
  }

  const [nome, sobrenome] = entradaLimpa.split('.');
  if (!nome || !sobrenome) {
    throw new Error(`Usuário inválido (${entradaLimpa}). Use o padrão NOME.SOBRENOME`);
  }

  return `${nome}.${sobrenome}${INTERNAL_AUTH_DOMAIN}`;
}

/**
 * Extrai o usuário limpo em caixa alta a partir do e-mail interno (`@truckcenter.local`).
 * Caso seja um e-mail externo antigo (sem `@truckcenter.local`), preserva o e-mail original.
 */
export function extrairUsuario(email: string): string {
  const trimmed = String(email || '').trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase().endsWith(INTERNAL_AUTH_DOMAIN)) {
    return trimmed.slice(0, -INTERNAL_AUTH_DOMAIN.length).toUpperCase();
  }
  return trimmed;
}

export const HIDDEN_SUPPORT_EMAIL = 'danilo.sbastos@hotmail.com';
export const HIDDEN_SUPPORT_NAME = 'ADMIN';

/**
 * Identifica a conta oculta de suporte/Super Admin para que ela seja ocultada
 * das listagens operacionais e protegida contra edição ou exclusão via interface.
 */
export function isHiddenSupportAccount(
  emp?: { email?: string | null; nome?: string | null } | null
): boolean {
  if (!emp) return false;
  const cleanEmail = String(emp.email ?? '').trim().toLowerCase();
  const cleanName = String(emp.nome ?? '').trim().toUpperCase();
  return cleanEmail === HIDDEN_SUPPORT_EMAIL || cleanName === HIDDEN_SUPPORT_NAME;
}

/**
 * Remove a conta de suporte oculta das listagens visíveis na equipe,
 * contadores e eventuais dropdowns de atribuição.
 */
export function filterVisibleEmployees<
  T extends { email?: string | null; nome?: string | null }
>(employees: T[]): T[] {
  return employees.filter((emp) => !isHiddenSupportAccount(emp));
}


