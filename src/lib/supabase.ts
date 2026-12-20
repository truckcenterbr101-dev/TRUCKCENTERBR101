import { createClient, SupabaseClient } from '@supabase/supabase-js';

function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.replace(/\/rest\/v1$/i, '');
}

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? '';
const supabaseUrl = normalizeSupabaseUrl(rawSupabaseUrl);
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured: boolean =
  Boolean(supabaseUrl) && Boolean(supabaseAnonKey) && isValidHttpUrl(supabaseUrl);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env.'
    );
  }
  return supabase;
}

const NOOP_AUTH_STORAGE = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

let ephemeralEmployeeClient: SupabaseClient | null = null;

/**
 * Cliente secundário singleton sem persistência de sessão para criar usuários no Supabase Auth
 * a partir do painel administrativo sem encerrar a sessão do administrador atual
 * e sem disparar avisos de múltiplas instâncias GoTrueClient.
 */
export function createEphemeralSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!ephemeralEmployeeClient) {
    ephemeralEmployeeClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'sb-temp-employee-creator',
        storage: NOOP_AUTH_STORAGE,
      },
    });
  }
  return ephemeralEmployeeClient;
}
