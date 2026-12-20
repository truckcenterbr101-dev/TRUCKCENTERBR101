import React, { useEffect } from 'react';
import { SiteContentConfig, WorkshopSettings } from '../types';
import { formatWorkshopFullAddress, normalizeDigits } from '../utils/format';
import { sanitizeMailtoAddress } from '../utils/security';
import { Icon } from './Icon';

export type PortalLegalDocType = 'privacidade' | 'termos' | null;

const OFFICIAL_LGPD_EMAIL = 'truckcenterbr101@gmail.com';

interface PortalLegalModalProps {
  docType: PortalLegalDocType;
  settings: WorkshopSettings;
  siteContent?: SiteContentConfig;
  onClose: () => void;
  onSwitchDoc: (next: Exclude<PortalLegalDocType, null>) => void;
}

export const PortalLegalModal: React.FC<PortalLegalModalProps> = ({
  docType,
  settings,
  siteContent,
  onClose,
  onSwitchDoc,
}) => {
  useEffect(() => {
    if (!docType) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [docType, onClose]);

  if (!docType) return null;

  const workshopName = settings.nome.trim() || 'TRUCK CENTER BR101';
  const fullAddress =
    siteContent?.enderecoBr101.trim() ||
    formatWorkshopFullAddress(settings) ||
    'Rodovia BR-101';
  const phoneDisplay =
    siteContent?.whatsappOficial.trim() || settings.telefone.trim();
  const phoneDigits = normalizeDigits(phoneDisplay);
  const phoneHref =
    phoneDigits.length >= 10 && phoneDigits.length <= 11
      ? `https://wa.me/55${phoneDigits}`
      : phoneDigits.length >= 12 && phoneDigits.startsWith('55')
        ? `https://wa.me/${phoneDigits}`
        : phoneDigits
          ? `tel:${phoneDigits}`
          : null;
  const safeEmail = sanitizeMailtoAddress(settings.email) || OFFICIAL_LGPD_EMAIL;
  const cnpjDisplay = settings.cnpj.trim();

  const isPrivacy = docType === 'privacidade';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-legal-modal-title"
      onClick={onClose}
    >
      <article
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl bg-[#0D1F38] border border-[#1B365D] shadow-2xl text-[#F8FAFC] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-6 py-4 border-b border-[#1B365D] bg-[#071324]/90 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#071324] border border-[#10B981]/40 text-[#10B981] flex items-center justify-center shrink-0">
              <Icon name={isPrivacy ? 'privacy_tip' : 'gavel'} className="text-[20px]" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2
                id="portal-legal-modal-title"
                className="font-portal-display text-2xl font-bold uppercase tracking-wide text-[#F8FAFC] truncate"
              >
                {isPrivacy ? 'Política de Privacidade (LGPD)' : 'Termos de Uso do Portal'}
              </h2>
              <span className="text-xs font-medium text-[#94A3B8] truncate">
                {workshopName} · Lei nº 13.709/2018
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="w-9 h-9 rounded-lg bg-[#0D1F38] hover:bg-[#1B365D]/80 border border-[#1B365D] text-[#E2E8F0] hover:text-[#F8FAFC] flex items-center justify-center transition-colors shrink-0"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        <div className="px-6 py-5 overflow-y-auto flex flex-col gap-5 text-sm text-[#94A3B8] leading-relaxed">
          {isPrivacy ? (
            <>
              <section className="flex flex-col gap-1.5">
                <h3 className="font-title text-title-sm text-[#F8FAFC]">
                  1. Controlador dos Dados
                </h3>
                <p>
                  Este portal é operado por <strong className="text-[#F8FAFC]">{workshopName}</strong>
                  {cnpjDisplay ? ` (CNPJ: ${cnpjDisplay})` : ''}
                  {fullAddress ? `, localizada em ${fullAddress}` : ''}. Tratamos seus dados pessoais em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
                </p>
              </section>

              <section className="flex flex-col gap-1.5">
                <h3 className="font-title text-title-sm text-[#F8FAFC]">
                  2. Coleta Mínima de Dados
                </h3>
                <p>
                  Coletamos apenas os dados estritamente necessários para prestar nosso atendimento:
                </p>
                <ul className="list-disc pl-5 flex flex-col gap-1">
                  <li>
                    <strong className="text-[#F8FAFC]">Nome completo:</strong> identificação do proprietário ou responsável pelo veículo.
                  </li>
                  <li>
                    <strong className="text-[#F8FAFC]">Telefone / WhatsApp:</strong> confirmação de agendamento, contato operacional e validação na consulta online.
                  </li>
                  <li>
                    <strong className="text-[#F8FAFC]">Placa, modelo e observações técnicas do veículo:</strong> identificação correta no pátio, avaliação preliminar e histórico de manutenção.
                  </li>
                  <li>
                    <strong className="text-[#F8FAFC]">PIN de acompanhamento (4 dígitos):</strong> proteção de acesso para que apenas você consulte o andamento do seu serviço.
                  </li>
                </ul>
              </section>

              <section className="flex flex-col gap-1.5">
                <h3 className="font-title text-title-sm text-[#F8FAFC]">
                  3. Finalidade Exclusiva e Não Compartilhamento
                </h3>
                <p>
                  <strong className="text-[#F8FAFC]">Finalidade exclusiva:</strong> os dados informados são utilizados unicamente para agendamento de atendimento mecânico, emissão de orçamento, acompanhamento de Ordem de Serviço (OS) e contato operacional pela equipe da <strong className="text-[#F8FAFC]">{workshopName}</strong>.
                </p>
                <p>
                  <strong className="text-[#F8FAFC]">Não compartilhamento:</strong> seus dados pessoais <strong className="text-[#F8FAFC]">não são vendidos, cedidos ou repassados a terceiros</strong> para fins publicitários ou comerciais. As informações trafegam via HTTPS com acesso restrito à equipe autorizada da oficina e à consulta vinculada ao seu WhatsApp + PIN.
                </p>
              </section>

              <section className="rounded-lg bg-[#071324] border border-[#1B365D] p-4 flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-[#10B981]">
                  4. Direitos do Titular (Art. 18 da LGPD)
                </h3>
                <p>
                  Nos termos do <strong className="text-[#F8FAFC]">Art. 18 da LGPD</strong>, você pode solicitar a qualquer momento o <strong className="text-[#F8FAFC]">acesso, correção ou exclusão dos seus dados pessoais</strong> (observadas eventuais obrigações legais, fiscais ou de garantia de serviços concluídos) diretamente pelos nossos canais oficiais:
                </p>
                <div className="flex flex-col gap-1.5 text-xs font-medium text-[#F8FAFC]">
                  {phoneDisplay && (
                    <span>
                      WhatsApp oficial:{' '}
                      {phoneHref ? (
                        <a
                          href={phoneHref}
                          target={phoneHref.startsWith('https://') ? '_blank' : undefined}
                          rel={phoneHref.startsWith('https://') ? 'noopener noreferrer' : undefined}
                          className="text-[#10B981] hover:underline font-mono"
                        >
                          {phoneDisplay}
                        </a>
                      ) : (
                        <span className="font-mono">{phoneDisplay}</span>
                      )}
                    </span>
                  )}
                  <span>
                    E-mail:{' '}
                    <a
                      href={`mailto:${safeEmail}?subject=Solicita%C3%A7%C3%A3o%20LGPD%20-%20Dados%20Pessoais`}
                      className="text-[#38BDF8] hover:underline"
                    >
                      {safeEmail}
                    </a>
                  </span>
                </div>
              </section>
            </>
          ) : (
            <>
              <section className="flex flex-col gap-1.5">
                <h3 className="font-title text-title-sm text-[#F8FAFC]">
                  1. Objeto e Finalidade do Portal
                </h3>
                <p>
                  O Portal do Cliente da <strong className="text-[#F8FAFC]">{workshopName}</strong> destina-se exclusivamente ao agendamento de atendimento mecânico, solicitação de avaliação, emissão de orçamento e acompanhamento de Ordens de Serviço (OS) em andamento.
                </p>
              </section>

              <section className="flex flex-col gap-1.5">
                <h3 className="font-title text-title-sm text-[#F8FAFC]">
                  2. Veracidade dos Dados e Sigilo do PIN
                </h3>
                <p>
                  Ao preencher o agendamento, o usuário declara fornecer dados verdadeiros e mínimos necessários (nome, telefone/WhatsApp, placa/modelo, observações técnicas e PIN de acompanhamento). O PIN de 4 dígitos é pessoal e intransferível — mantenha-o em sigilo para impedir acessos indevidos ao status da sua OS.
                </p>
              </section>

              <section className="flex flex-col gap-1.5">
                <h3 className="font-title text-title-sm text-[#F8FAFC]">
                  3. Privacidade e Não Compartilhamento
                </h3>
                <p>
                  Em conformidade com a Lei nº 13.709/2018 (LGPD), os dados coletados são usados exclusivamente pela equipe da <strong className="text-[#F8FAFC]">{workshopName}</strong> para contato operacional e execução do serviço solicitado, não sendo vendidos nem repassados a terceiros para fins publicitários ou comerciais.
                </p>
              </section>

              <section className="flex flex-col gap-1.5">
                <h3 className="font-title text-title-sm text-[#F8FAFC]">
                  4. Horários, Diagnósticos e Uso Adequado
                </h3>
                <p>
                  A reserva de horário garante a avaliação inicial no período escolhido dentro do expediente informado. Diagnósticos definitivos, prazos de entrega e valores de peças/mão de obra dependem de inspeção presencial e aprovação prévia do cliente. Não é permitido o uso de robôs ou envios repetidos para bloquear a agenda.
                </p>
              </section>

              <section className="rounded-lg bg-[#071324] border border-[#1B365D] p-4 flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-[#10B981]">
                  5. Canal de Contato e Direitos do Titular (Art. 18 da LGPD)
                </h3>
                <p>
                  Para reagendamentos, cancelamentos ou solicitações de acesso, correção ou exclusão dos seus dados pessoais, fale diretamente com a nossa equipe:
                </p>
                <div className="flex flex-col gap-1.5 text-xs font-medium text-[#F8FAFC]">
                  {phoneDisplay && (
                    <span>
                      WhatsApp oficial:{' '}
                      {phoneHref ? (
                        <a
                          href={phoneHref}
                          target={phoneHref.startsWith('https://') ? '_blank' : undefined}
                          rel={phoneHref.startsWith('https://') ? 'noopener noreferrer' : undefined}
                          className="text-[#10B981] hover:underline font-mono"
                        >
                          {phoneDisplay}
                        </a>
                      ) : (
                        <span className="font-mono">{phoneDisplay}</span>
                      )}
                    </span>
                  )}
                  <span>
                    E-mail:{' '}
                    <a
                      href={`mailto:${safeEmail}?subject=Contato%20-%20Termos%20de%20Uso%20e%20LGPD`}
                      className="text-[#38BDF8] hover:underline"
                    >
                      {safeEmail}
                    </a>
                  </span>
                </div>
              </section>
            </>
          )}
        </div>

        <footer className="px-6 py-3.5 border-t border-[#1B365D] bg-[#071324]/90 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSwitchDoc(isPrivacy ? 'termos' : 'privacidade')}
            className="text-xs font-medium text-[#38BDF8] hover:underline"
          >
            {isPrivacy ? 'Ler Termos de Uso →' : 'Ler Política de Privacidade (LGPD) →'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-5 py-1.5 rounded-lg bg-[#10B981] text-[#042F2E] font-semibold text-xs hover:bg-[#059669] transition-colors"
          >
            Entendi e Fechar
          </button>
        </footer>
      </article>
    </div>
  );
};
