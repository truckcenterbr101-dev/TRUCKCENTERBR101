import React, { useEffect, useRef, useState } from 'react';
import { oficinaService } from '../services/oficinaService';
import { WorkshopSettings } from '../types';
import {
  CORPORATE_USERNAME_PLACEHOLDER,
  formatarLoginCorporativo,
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_PLACEHOLDER,
} from '../utils/formatters';
import { sanitizePublicErrorMessage, sanitizeSafeImageSrc } from '../utils/security';
import { Icon } from './Icon';

interface LoginViewProps {
  settings?: WorkshopSettings;
  onLoginSuccess: () => void;
  onBackToPortal: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  settings,
  onLoginSuccess,
  onBackToPortal,
}) => {
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [checkingBootstrap, setCheckingBootstrap] = useState(true);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    let active = true;
    oficinaService
      .hasAnyEmployee()
      .then((hasAny) => {
        if (active) setNeedsBootstrap(!hasAny);
      })
      .finally(() => {
        if (active) setCheckingBootstrap(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;
    setError('');
    if (needsBootstrap && telefone.trim() && !isValidPhoneBR(telefone)) {
      setError(PHONE_ERROR_MESSAGE);
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const resolvedEmail = formatarLoginCorporativo(usuario);
      const result = needsBootstrap
        ? await oficinaService.bootstrapFirstAdmin({
            nome,
            email: resolvedEmail,
            telefone: telefone.trim() ? formatPhoneBR(telefone) : '',
            password,
          })
        : await oficinaService.authenticateAdmin(resolvedEmail, password);
      if (!result.ok) {
        setError(sanitizePublicErrorMessage(result.error, 'Falha na autenticação.'));
        return;
      }
      onLoginSuccess();
    } catch (err) {
      setError(sanitizePublicErrorMessage(err, 'Falha na autenticação.'));
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <header className="bg-[var(--bg-surface)] text-[var(--text-primary)] px-page-margin lg:px-gutter-xl py-gutter-md border-b border-[var(--border-color)]">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <div className="w-10 h-10 rounded-xl bg-[#06111A] border border-[var(--border-color)] flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={sanitizeSafeImageSrc(settings?.logoUrl, '/logo-truck-center.jpeg')}
                alt={settings?.nome || 'Truck Center BR101'}
                width={40}
                height={40}
                decoding="async"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col">
              <span className="font-title text-title-md text-[var(--text-primary)]">
                {settings?.nome || 'Truck Center BR101'}
              </span>
              <span className="font-label text-label-md text-[var(--color-blue-bright)]">
                Acesso Restrito
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-[var(--color-blue)] text-white border border-[var(--color-blue-bright)]/40">
            <Icon name="lock" className="text-[14px]" />
            <span className="font-label text-label-md">Área Administrativa</span>
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-page-margin py-section">
        <section
          aria-labelledby="login-title"
          className="w-full max-w-md rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-xl shadow-lg flex flex-col gap-gutter-xl"
        >
          <div className="flex flex-col items-center text-center gap-gutter-md">
            <div className="w-14 h-14 rounded-lg bg-[var(--color-blue)] text-white border border-[var(--color-blue-bright)]/50 flex items-center justify-center shadow-sm">
              <Icon name={needsBootstrap ? 'person_add' : 'admin_panel_settings'} className="text-[28px]" />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <h1 id="login-title" className="font-headline text-headline-lg text-[var(--text-primary)]">
                {needsBootstrap ? 'Primeiro Acesso — Admin Master' : 'Acesso da Oficina'}
              </h1>
              <p className="font-body text-body-md text-[var(--text-secondary)] text-pretty">
                {needsBootstrap
                  ? 'Nenhum funcionário encontrado no banco. Cadastre o primeiro Administrador Master.'
                  : 'Entre com suas credenciais cadastradas no Supabase Auth'}
              </p>
            </div>
          </div>

          {checkingBootstrap ? (
            <div className="py-gutter-lg text-center font-body text-body-md text-[var(--text-secondary)]">
              Verificando configuração de acesso...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg" noValidate>
              {needsBootstrap && (
                <>
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="admin-name" className="font-label text-label-lg text-[var(--text-primary)]">
                      Nome completo
                    </label>
                    <input
                      id="admin-name"
                      type="text"
                      required
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      placeholder="Ex.: Administrador Master"
                      className="w-full min-h-[48px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="admin-phone" className="font-label text-label-lg text-[var(--text-primary)]">
                      WhatsApp / Telefone (opcional)
                    </label>
                    <input
                      id="admin-phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      value={telefone}
                      onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                      placeholder={PHONE_PLACEHOLDER}
                      className="w-full min-h-[48px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="admin-email" className="font-label text-label-lg text-[var(--text-primary)]">
                  Usuário
                </label>
                <div className="relative flex items-center">
                  <Icon
                    name="person"
                    className="text-[20px] text-[var(--text-secondary)] absolute left-3 pointer-events-none"
                  />
                  <input
                    id="admin-email"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="characters"
                    required
                    value={usuario}
                    onChange={(e) => setUsuario(e.target.value)}
                    placeholder={CORPORATE_USERNAME_PLACEHOLDER}
                    className="w-full min-h-[48px] pl-10 pr-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label
                  htmlFor="admin-password"
                  className="font-label text-label-lg text-[var(--text-primary)]"
                >
                  Senha
                </label>
                <div className="relative flex items-center">
                  <Icon
                    name="vpn_key"
                    className="text-[20px] text-[var(--text-secondary)] absolute left-3 pointer-events-none"
                  />
                  <input
                    id="admin-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[48px] pl-10 pr-12 py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:ring-2 focus:ring-[var(--color-green)]/25 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 bg-transparent border-0 p-1.5 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-blue-bright)]"
                  >
                    <Icon
                      name={showPassword ? 'visibility_off' : 'visibility'}
                      className="text-[20px]"
                    />
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-md bg-light-error-container text-light-on-error-container border border-light-error/30 p-gutter-md flex items-center gap-gutter-sm"
                >
                  <Icon name="error" className="text-[18px] shrink-0" />
                  <p className="font-body text-body-md">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] px-gutter-lg py-gutter-md rounded-lg bg-[var(--color-green)] text-[#041508] font-medium text-label-lg hover:bg-[var(--color-green-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-green-bright)]/40 transition-colors flex items-center justify-center gap-gutter-sm disabled:opacity-60"
              >
                <Icon name={needsBootstrap ? 'how_to_reg' : 'login'} className="text-[20px]" />
                <span>
                  {isSubmitting
                    ? 'Processando...'
                    : needsBootstrap
                      ? 'Criar Administrador Master'
                      : 'Entrar no Painel'}
                </span>
              </button>
            </form>
          )}

          <div className="pt-gutter-md border-t border-[var(--border-color)] flex justify-center">
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center justify-center min-h-[42px] px-gutter-md py-gutter-xs rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
            >
              <span>← Voltar para o Portal do Cliente</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
