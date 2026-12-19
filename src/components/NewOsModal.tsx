import React, { useMemo, useState } from 'react';
import { FULL_ADMIN_PERMISSIONS } from '../services/oficinaService';
import { CatalogService, Customer, OsStage, UserPermissions, WorkshopSettings } from '../types';
import {
  formatBRL,
  getPhonePlaceholderFromSettings,
  normalizeDigits,
  normalizePlate,
} from '../utils/format';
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
import { QuickCustomerModal, QuickCustomerPayload } from './QuickCustomerModal';

interface NewOsModalProps {
  isOpen: boolean;
  services: CatalogService[];
  customers: Customer[];
  settings: WorkshopSettings;
  permissions?: UserPermissions;
  onQuickCreateCustomer: (payload: QuickCustomerPayload) => Promise<Customer>;
  onClose: () => void;
  onCreate: (payload: {
    placa: string;
    modelo: string;
    ano: string;
    cor?: string;
    km: string;
    cliente: string;
    whatsapp: string;
    cpfCnpj?: string;
    pin: string;
    descricao: string;
    informacoesVeiculo?: string;
    status: OsStage;
    valorInicial: number;
  }) => Promise<void> | void;
}

const CUSTOM_SERVICE_OPTION = '__custom__';
const CUSTOM_CUSTOMER_OPTION = '__custom__';
const CUSTOM_VEHICLE_OPTION = '__custom_vehicle__';

export const NewOsModal: React.FC<NewOsModalProps> = ({
  isOpen,
  services,
  customers,
  settings,
  permissions = FULL_ADMIN_PERMISSIONS,
  onQuickCreateCustomer,
  onClose,
  onCreate,
}) => {
  const canCreateCustomer = permissions.clientes.cadastrarEditar;
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [ano, setAno] = useState('2022');
  const [cor, setCor] = useState('');
  const [km, setKm] = useState('');
  const [cliente, setCliente] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [pin, setPin] = useState('1234');
  const [selectedServiceOption, setSelectedServiceOption] = useState('');
  const [descricao, setDescricao] = useState('');
  const [informacoesVeiculo, setInformacoesVeiculo] = useState('');
  const [status, setStatus] = useState<OsStage>('Aguardando Avaliação');
  const [valorInicial, setValorInicial] = useState('0');
  const [plateError, setPlateError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [yearError, setYearError] = useState('');

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const qDigits = normalizeDigits(customerSearch);
    const qPlate = normalizePlate(customerSearch);
    if (!q) return customers;
    return customers.filter((c) => {
      const nameMatch = c.nome.toLowerCase().includes(q);
      const phoneMatch = qDigits !== '' && normalizeDigits(c.whatsapp).includes(qDigits);
      const vehicleMatch = c.veiculos.some(
        (v) =>
          v.modelo.toLowerCase().includes(q) ||
          v.placa.toLowerCase().includes(q) ||
          (qPlate !== '' && normalizePlate(v.placa).includes(qPlate))
      );
      return nameMatch || phoneMatch || vehicleMatch;
    });
  }, [customers, customerSearch]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  if (!isOpen) return null;

  const phonePlaceholder = PHONE_PLACEHOLDER || getPhonePlaceholderFromSettings(settings.telefone);

  const applyVehicleFields = (veh?: Customer['veiculos'][number]) => {
    setPlateError('');
    setYearError('');
    if (!veh) {
      setPlaca('');
      setModelo('');
      setAno('2022');
      setCor('');
      return;
    }
    setPlaca(formatPlateBR(veh.placa));
    setModelo(veh.modelo);
    setAno(veh.ano && veh.ano !== '-' ? formatVehicleYear(veh.ano) : '');
    setCor(veh.cor && veh.cor !== '-' ? veh.cor : '');
  };

  const handleCustomerSelectChange = (val: string) => {
    setSelectedCustomerId(val);
    if (!val || val === CUSTOM_CUSTOMER_OPTION) {
      setSelectedVehicleId('');
      if (val === CUSTOM_CUSTOMER_OPTION) {
        setCliente('');
        setWhatsapp('');
        setCpfCnpj('');
        setPin(String(Math.floor(1000 + Math.random() * 9000)));
        applyVehicleFields(undefined);
      }
      return;
    }
    const found = customers.find((c) => c.id === val);
    if (found) {
      setCliente(found.nome);
      setWhatsapp(formatPhoneBR(found.whatsapp));
      setPhoneError('');
      setCpfCnpj(found.cpfCnpj || '');
      setPin(found.pin || '1234');
      if (found.veiculos.length > 0) {
        const primary = found.veiculos[0];
        setSelectedVehicleId(primary.id);
        applyVehicleFields(primary);
      } else {
        setSelectedVehicleId(CUSTOM_VEHICLE_OPTION);
        applyVehicleFields(undefined);
      }
    }
  };

  const handleVehicleSelectChange = (vehId: string) => {
    setSelectedVehicleId(vehId);
    if (!selectedCustomer || vehId === CUSTOM_VEHICLE_OPTION) {
      applyVehicleFields(undefined);
      return;
    }
    const veh = selectedCustomer.veiculos.find((v) => v.id === vehId);
    if (veh) applyVehicleFields(veh);
  };

  const handleCatalogServiceChange = (value: string) => {
    setSelectedServiceOption(value);
    if (value === CUSTOM_SERVICE_OPTION || !value) {
      if (value === CUSTOM_SERVICE_OPTION) {
        setDescricao('');
        setValorInicial('0');
      }
      return;
    }
    const found = services.find((s) => s.nome === value);
    if (found) {
      setDescricao(found.nome);
      setValorInicial(String(found.precoSugerido));
    }
  };

  const resetForm = () => {
    setCustomerSearch('');
    setSelectedCustomerId('');
    setSelectedVehicleId('');
    setPlaca('');
    setModelo('');
    setAno('2022');
    setCor('');
    setKm('');
    setCliente('');
    setWhatsapp('');
    setCpfCnpj('');
    setPin('1234');
    setSelectedServiceOption('');
    setDescricao('');
    setInformacoesVeiculo('');
    setValorInicial('0');
    setPlateError('');
    setPhoneError('');
    setYearError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlateError('');
    setPhoneError('');
    setYearError('');

    let hasError = false;
    if (!isValidPlateBR(placa)) {
      setPlateError(PLATE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidPhoneBR(whatsapp)) {
      setPhoneError(PHONE_ERROR_MESSAGE);
      hasError = true;
    }
    if (!isValidVehicleYear(ano)) {
      setYearError(YEAR_ERROR_MESSAGE);
      hasError = true;
    }
    if (hasError) return;

    if (!modelo.trim() || !cliente.trim() || !descricao.trim()) return;
    await onCreate({
      placa: normalizePlateForDB(placa),
      modelo: normalizeVehicleModel(modelo),
      ano: ano.trim() || '2022',
      cor: cor.trim() || undefined,
      km: km.trim() || 'A conferir',
      cliente: cliente.trim(),
      whatsapp: formatPhoneBR(whatsapp),
      cpfCnpj: cpfCnpj.trim() || undefined,
      pin: pin.replace(/\D/g, '').slice(0, 4).padEnd(4, '0'),
      descricao: descricao.trim(),
      informacoesVeiculo: informacoesVeiculo.trim() || undefined,
      status,
      valorInicial: Number(valorInicial.replace(',', '.')) || 0,
    });
    resetForm();
    onClose();
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nova-os-title"
        className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-page-margin md:p-gutter-xl overflow-y-auto flex items-center justify-center"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setQuickCustomerOpen(false);
            onClose();
          }
        }}
      >
      <div className="w-full max-w-xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl max-h-[92vh] overflow-y-auto flex flex-col my-auto">
        <header className="bg-[var(--bg-elevated)] text-[var(--text-primary)] px-gutter-xl py-gutter-lg border-b border-[var(--border-color)] flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <div className="w-[40px] h-[40px] rounded-md bg-[var(--color-green)] text-[#041508] flex items-center justify-center shrink-0">
              <Icon name="assignment_add" className="text-[22px]" />
            </div>
            <div className="flex flex-col">
              <h2 id="nova-os-title" className="font-headline text-headline-md text-[var(--text-primary)]">
                Nova Ordem de Serviço / Encaixe
              </h2>
              <span className="font-label text-label-md text-[var(--color-blue-bright)]">
                Entrada direta no Pátio
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="w-[44px] h-[44px] rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="p-gutter-xl flex flex-col gap-gutter-md" noValidate>
          {/* Seletor Pesquisável de Cliente e Veículo Cadastrado */}
          <div className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-gutter-sm">
            <span className="font-label text-label-md text-[var(--color-blue-bright)]">
              Cliente &amp; Veículo (busca rápida na base)
            </span>

            {customers.length > 0 && (
              <div className="relative flex items-center">
                <Icon
                  name="search"
                  className="text-[18px] text-[var(--text-secondary)] absolute left-3 pointer-events-none"
                />
                <input
                  type="search"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Filtrar cliente por nome, WhatsApp ou placa..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-blue-bright)] focus:outline-none"
                />
              </div>
            )}

            <div className="flex items-stretch gap-2">
              <select
                aria-label="Selecionar cliente cadastrado"
                value={selectedCustomerId}
                onChange={(e) => handleCustomerSelectChange(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
              >
                <option value="">
                  {customers.length > 0
                    ? `Selecione um cliente (${filteredCustomers.length} encontrado${filteredCustomers.length === 1 ? '' : 's'})...`
                    : 'Nenhum cliente cadastrado ainda'}
                </option>
                {filteredCustomers.map((c) => {
                  const platesLabel = c.veiculos.map((v) => v.placa).join(', ');
                  return (
                    <option key={c.id} value={c.id}>
                      {c.nome} — {c.whatsapp}
                      {platesLabel ? ` [${platesLabel}]` : ''}
                    </option>
                  );
                })}
                <option value={CUSTOM_CUSTOMER_OPTION}>
                  + Novo cliente / Digitar manualmente
                </option>
              </select>

              {canCreateCustomer && (
                <button
                  type="button"
                  onClick={() => setQuickCustomerOpen(true)}
                  title="Cadastrar novo cliente"
                  aria-label="Cadastrar novo cliente"
                  className="w-[44px] h-[44px] shrink-0 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white flex items-center justify-center transition-colors"
                >
                  <Icon name="add" className="text-[22px]" />
                </button>
              )}
            </div>

            {selectedCustomer && selectedCustomer.veiculos.length > 0 && (
              <label className="flex flex-col gap-gutter-xs pt-1">
                <span className="font-label text-label-sm text-[var(--text-secondary)]">
                  Veículo cadastrado de {selectedCustomer.nome}
                </span>
                <select
                  value={selectedVehicleId}
                  onChange={(e) => handleVehicleSelectChange(e.target.value)}
                  className="w-full min-h-[40px] px-gutter-md py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                >
                  {selectedCustomer.veiculos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.placa} — {v.modelo} {v.ano !== '-' ? v.ano : ''}{' '}
                      {v.cor && v.cor !== '-' ? `(${v.cor})` : ''}
                    </option>
                  ))}
                  <option value={CUSTOM_VEHICLE_OPTION}>Outro veículo deste cliente (digitar abaixo)</option>
                </select>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Placa (Mercosul / Antiga)</span>
              <input
                type="text"
                required
                maxLength={8}
                placeholder={PLATE_PLACEHOLDER}
                value={placa}
                onChange={(e) => {
                  setPlaca(formatPlateBR(e.target.value));
                  if (plateError) setPlateError('');
                }}
                className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md uppercase focus:outline-none ${
                  plateError ? 'border-light-error focus:border-light-error' : 'border-[var(--border-color)] focus:border-[var(--color-green)]'
                }`}
              />
              {plateError && (
                <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                  {plateError}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Modelo do Veículo</span>
              <input
                type="text"
                required
                placeholder="Ex.: VW Delivery 11.180"
                value={modelo}
                onChange={(e) => setModelo(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Ano</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={9}
                placeholder={YEAR_PLACEHOLDER}
                value={ano}
                onChange={(e) => {
                  setAno(formatVehicleYear(e.target.value));
                  if (yearError) setYearError('');
                }}
                className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] font-mono text-mono-md focus:outline-none ${
                  yearError ? 'border-light-error focus:border-light-error' : 'border-[var(--border-color)] focus:border-[var(--color-green)]'
                }`}
              />
              {yearError && (
                <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                  {yearError}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Cor</span>
              <input
                type="text"
                placeholder="Ex.: Prata"
                value={cor}
                onChange={(e) => setCor(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">KM Entrada</span>
              <input
                type="text"
                placeholder="45.000"
                value={km}
                onChange={(e) => setKm(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">PIN Cliente</span>
              <input
                type="text"
                maxLength={4}
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Nome do Cliente</span>
              <input
                type="text"
                required
                placeholder="Ex.: Marcos Pereira"
                value={cliente}
                onChange={(e) => setCliente(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">WhatsApp</span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={15}
                placeholder={phonePlaceholder}
                value={whatsapp}
                onChange={(e) => {
                  setWhatsapp(formatPhoneBR(e.target.value));
                  if (phoneError) setPhoneError('');
                }}
                className={`w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:outline-none ${
                  phoneError ? 'border-light-error focus:border-light-error' : 'border-[var(--border-color)] focus:border-[var(--color-green)]'
                }`}
              />
              {phoneError && (
                <span role="alert" className="font-body text-label-sm text-[#FCA5A5]">
                  {phoneError}
                </span>
              )}
            </label>
          </div>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-[var(--text-primary)]">
              CPF / CNPJ do Cliente (opcional)
            </span>
            <input
              type="text"
              placeholder="000.000.000-00"
              value={cpfCnpj}
              onChange={(e) => setCpfCnpj(e.target.value)}
              className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
            />
          </label>

          {services.length > 0 && (
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">
                Selecionar Serviço do Catálogo (opcional)
              </span>
              <select
                value={selectedServiceOption}
                onChange={(e) => handleCatalogServiceChange(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
              >
                <option value="">Escolha um serviço padrão ou digite abaixo...</option>
                {services.map((srv) => (
                  <option key={srv.id} value={srv.nome}>
                    {srv.nome} — {srv.categoria} ({formatBRL(srv.precoSugerido)})
                  </option>
                ))}
                <option value={CUSTOM_SERVICE_OPTION}>Outro serviço (digitar manualmente)</option>
              </select>
            </label>
          )}

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-[var(--text-primary)]">Serviço / Queixa Principal</span>
            <input
              type="text"
              required
              placeholder="Ex.: Diagnóstico de injeção eletrônica e revisão"
              value={descricao}
              onChange={(e) => {
                setDescricao(e.target.value);
                if (selectedServiceOption && selectedServiceOption !== CUSTOM_SERVICE_OPTION) {
                  setSelectedServiceOption(CUSTOM_SERVICE_OPTION);
                }
              }}
              className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-[var(--text-primary)]">
              Informações do Veículo / Avarias Pré-existentes (opcional)
            </span>
            <textarea
              rows={2}
              placeholder="Ex: Lataria riscada na lateral direita, farol trincado, nível de óleo baixo, vazamento pré-existente..."
              value={informacoesVeiculo}
              onChange={(e) => setInformacoesVeiculo(e.target.value)}
              className="w-full px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Etapa Inicial</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OsStage)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
              >
                <option value="Aguardando Avaliação">Aguardando Avaliação</option>
                <option value="Orçamento Pendente">Orçamento Pendente</option>
                <option value="Aprovado">Aprovado</option>
                <option value="Em Execução">Em Execução</option>
                <option value="Aguardando Peça">Aguardando Peça</option>
                <option value="Pronto">Pronto</option>
                <option value="Entregue">Entregue</option>
              </select>
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-[var(--text-primary)]">Valor Inicial Estimado (R$)</span>
              <input
                type="number"
                min="0"
                step="10"
                value={valorInicial}
                onChange={(e) => setValorInicial(e.target.value)}
                className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
              />
            </label>
          </div>

          <footer className="pt-gutter-md border-t border-[var(--border-color)] flex items-center justify-end gap-gutter-md">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-gutter-lg py-gutter-sm rounded-lg border border-white/10 bg-transparent text-slate-200 font-label text-label-lg hover:bg-white/5 hover:border-white/20 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-gutter-xl py-gutter-sm rounded-lg bg-[var(--color-green)] text-[#041508] font-medium text-label-lg hover:bg-[var(--color-green-hover)] inline-flex items-center gap-gutter-xs transition-colors"
            >
              <Icon name="check" className="text-[18px]" />
              <span>Abrir OS no Pátio</span>
            </button>
          </footer>
        </form>
      </div>
    </div>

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
            setWhatsapp(formatPhoneBR(created.whatsapp));
            setPhoneError('');
            setCpfCnpj(created.cpfCnpj || '');
            setPin(created.pin || '1234');
            const matchedVehicle =
              created.veiculos.find(
                (v) => normalizePlate(v.placa) === normalizePlate(submittedPlate)
              ) || created.veiculos[0];
            if (matchedVehicle) {
              setSelectedVehicleId(matchedVehicle.id);
              applyVehicleFields(matchedVehicle);
            }
          }}
        />
      )}
    </>
  );
};
