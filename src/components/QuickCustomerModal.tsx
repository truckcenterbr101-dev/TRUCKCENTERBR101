import React, { useEffect, useState } from 'react';
import { Customer, WorkshopSettings } from '../types';
import { getPhonePlaceholderFromSettings } from '../utils/format';
import {
  formatPhoneBR,
  formatPlateBR,
  formatVehicleYear,
  isValidPhoneBR,
  isValidPlateBR,
  isValidVehicleYear,
  normalizePlateForDB,
  normalizeVehicleModel,
  PHONE_ERROR_MESSAGE,
  PHONE_PLACEHOLDER,
  PLATE_ERROR_MESSAGE,
  PLATE_PLACEHOLDER,
  YEAR_ERROR_MESSAGE,
  YEAR_PLACEHOLDER,
} from '../utils/formatters';
import { Icon } from './Icon';

export interface QuickCustomerPayload {
  nome: string;
  whatsapp: string;
  cpfCnpj?: string;
  pin: string;
  placa: string;
  modelo: string;
  ano?: string;
  cor?: string;
}

interface QuickCustomerModalProps {
  isOpen: boolean;
  settings: WorkshopSettings;
  onClose: () => void;
  onSaveCustomer: (payload: QuickCustomerPayload) => Promise<Customer>;
  onCustomerCreated: (customer: Customer, createdPlate: string) => void;
}

export const QuickCustomerModal: React.FC<QuickCustomerModalProps> = ({
  isOpen,
  settings,
  onClose,
  onSaveCustomer,
  onCustomerCreated,
}) => {
  const [nome, setNome] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [pin, setPin] = useState('1234');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [ano, setAno] = useState('2022');
  const [cor, setCor] = useState('');
  const [saving, setSaving] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [plateError, setPlateError] = useState('');
  const [yearError, setYearError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setNome('');
    setWhatsapp('');
    setPin(String(Math.floor(1000 + Math.random() * 9000)));
    setCpfCnpj('');
    setPlaca('');
    setModelo('');
    setAno('2022');
    setCor('');
    setSaving(false);
    setPhoneError('');
    setPlateError('');
    setYearError('');
  }, [isOpen]);

  if (!isOpen) return null;

  const phonePlaceholder = PHONE_PLACEHOLDER || getPhonePlaceholderFromSettings(settings.telefone);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (saving) return;

    setPhoneError('');
    setPlateError('');
    setYearError('');

    let hasError = false;
    if (!isValidPhoneBR(whatsapp)) {
      setPhoneError(PHONE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidPlateBR(placa)) {
      setPlateError(PLATE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidVehicleYear(ano)) {
      setYearError(YEAR_ERROR_MESSAGE);
      hasError = true;
    }
    if (hasError) return;
    if (!nome.trim() || !modelo.trim()) return;

    setSaving(true);
    try {
      const submittedPlate = normalizePlateForDB(placa);
      const created = await onSaveCustomer({
        nome: nome.trim(),
        whatsapp: formatPhoneBR(whatsapp),
        cpfCnpj: cpfCnpj.trim() || undefined,
        pin: pin.replace(/\D/g, '').slice(0, 4).padEnd(4, '0'),
        placa: submittedPlate,
        modelo: normalizeVehicleModel(modelo),
        ano: ano.trim() || '2022',
        cor: cor.trim() || undefined,
      });
      onCustomerCreated(created, submittedPlate);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-customer-modal-title"
      className="fixed inset-0 z-[60] bg-[#040B12]/85 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-2xl max-h-[90vh] overflow-y-auto flex flex-col my-auto">
        <header className="bg-[#112639] text-[#F4F7F9] px-5 py-4 border-b border-[#1D3549] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-[#18B818] text-[#041508] flex items-center justify-center shrink-0">
              <Icon name="person_add" className="text-[22px]" />
            </div>
            <div className="flex flex-col">
              <h2
                id="quick-customer-modal-title"
                className="font-headline text-headline-md text-[#F4F7F9]"
              >
                Cadastro Rápido de Cliente
              </h2>
              <span className="font-label text-label-sm text-[#93C5FD]">
                Salva na base de Clientes e seleciona automaticamente
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar cadastro rápido"
            className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-[#F4F7F9]">Nome Completo</span>
            <input
              type="text"
              required
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Rafael Mendes"
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#18B818] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-[#F4F7F9]">WhatsApp / Telefone</span>
              <input
                type="tel"
                required
                inputMode="numeric"
                maxLength={15}
                value={whatsapp}
                onChange={(e) => {
                  setWhatsapp(formatPhoneBR(e.target.value));
                  if (phoneError) setPhoneError('');
                }}
                placeholder={phonePlaceholder}
                className={`w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:outline-none ${
                  phoneError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#18B818]'
                }`}
              />
              {phoneError && (
                <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                  {phoneError}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-[#F4F7F9]">
                PIN de Acompanhamento (4 dígitos)
              </span>
              <input
                type="text"
                required
                maxLength={4}
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4829"
                className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[#18B818] focus:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-[#F4F7F9]">CPF / CNPJ (opcional)</span>
            <input
              type="text"
              value={cpfCnpj}
              onChange={(e) => setCpfCnpj(e.target.value)}
              placeholder="000.000.000-00"
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[#18B818] focus:outline-none"
            />
          </label>

          <div className="rounded-md bg-[#06111A] border border-[#1D3549] p-4 flex flex-col gap-3">
            <span className="font-label text-label-md text-[#93C5FD]">Veículo Principal</span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[#F4F7F9]">Placa (Mercosul / Antiga)</span>
                <input
                  type="text"
                  required
                  maxLength={8}
                  value={placa}
                  onChange={(e) => {
                    setPlaca(formatPlateBR(e.target.value));
                    if (plateError) setPlateError('');
                  }}
                  placeholder={PLATE_PLACEHOLDER}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0D1E2D] border text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md uppercase focus:outline-none ${
                    plateError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#18B818]'
                  }`}
                />
                {plateError && (
                  <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                    {plateError}
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[#F4F7F9]">Marca / Modelo</span>
                <input
                  type="text"
                  required
                  value={modelo}
                  onChange={(e) => setModelo(e.target.value)}
                  placeholder="Ex.: Scania R450"
                  className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#18B818] focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[#F4F7F9]">Ano</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={9}
                  value={ano}
                  onChange={(e) => {
                    setAno(formatVehicleYear(e.target.value));
                    if (yearError) setYearError('');
                  }}
                  placeholder={YEAR_PLACEHOLDER}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0D1E2D] border text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:outline-none ${
                    yearError ? 'border-light-error focus:border-light-error' : 'border-[#1D3549] focus:border-[#18B818]'
                  }`}
                />
                {yearError && (
                  <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                    {yearError}
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[#F4F7F9]">Cor</span>
                <input
                  type="text"
                  value={cor}
                  onChange={(e) => setCor(e.target.value)}
                  placeholder="Ex.: Branco"
                  className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#0D1E2D] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#18B818] focus:outline-none"
                />
              </label>
            </div>
          </div>

          <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-white/10 bg-transparent text-slate-200 font-label text-label-md hover:bg-white/5 hover:border-white/20 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-[#18B818] hover:bg-[#1FD01F] text-[#041508] font-medium text-label-lg inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <Icon name="check" className="text-[18px]" />
              <span>{saving ? 'Salvando...' : 'Salvar e Selecionar'}</span>
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
