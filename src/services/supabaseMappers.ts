import {
  AgendaAppointmentStatus,
  AgendaSlot,
  BudgetStatus,
  CatalogService,
  Customer,
  Employee,
  EmployeeRole,
  FinancialTransaction,
  Orcamento,
  OsBudgetItem,
  OsStage,
  PaymentMethod,
  PaymentMethodType,
  PortalServiceCardConfig,
  PortalServiceCardIcon,
  RecurrenceFrequency,
  RecurringExpenseRule,
  ServiceOrder,
  ShowcaseServiceItem,
  SiteContentConfig,
  SiteHeroMetric,
  SlotOrigin,
  SlotStatus,
  StructureHighlight,
  TransactionType,
  UserPermissions,
  Vehicle,
  WorkshopSettings,
  PurchaseRecord,
} from '../types';
import {
  APP_MAX_OPERATING_TIME,
  APP_MIN_OPERATING_TIME,
  formatDateBR,
  formatWorkshopFullAddress,
  normalizeOperatingHours,
} from '../utils/format';

export const EMPTY_WORKSHOP_SETTINGS: WorkshopSettings = {
  nome: 'TRUCK CENTER BR101',
  subtitulo: '',
  cnpj: '',
  telefone: '',
  email: '',
  cep: '',
  endereco: '',
  numero: '',
  uf: '',
  instagram: '',
  validadeOrcamentoDias: 7,
  horarioAbertura: APP_MIN_OPERATING_TIME,
  horarioFechamento: APP_MAX_OPERATING_TIME,
  marcaDaguaAtiva: false,
  marcaDaguaTexto: '',
  marcaDaguaImagemUrl: '',
  garantiaTexto: '',
  logoUrl: '/logo-truck-center.jpeg',
};

export const DEFAULT_HERO_KICKER = 'BR-101 · Atendimento Pesado & Frotas';
export const DEFAULT_HERO_TITLE = 'Manutenção Pesada, Diagnóstico e Performance na BR-101';
export const DEFAULT_HERO_SUBTITLE =
  'Engenharia diesel, freios pneumáticos e eletrônica embarcada para frotistas e caminhoneiros autônomos que exigem precisão técnica e retorno rápido à rodovia.';
export const DEFAULT_SHOWCASE_TITLE = 'Estrutura Industrial & Padrão Técnico';
export const DEFAULT_SHOWCASE_SUBTITLE =
  'Tecnologia de diagnóstico, ferramental pesado e pátio estruturado para manter sua frota rodando com previsibilidade.';

export const DEFAULT_HERO_METRICS: SiteHeroMetric[] = [
  {
    label: '01 / Frota & Carga',
    value: 'Linha Pesada',
    sublabel: 'Caminhões, carretas e utilitários',
  },
  {
    label: '02 / Telemetria',
    value: 'Scanner Diesel',
    sublabel: 'Diagnóstico eletrônico avançado',
  },
  {
    label: '03 / Infraestrutura',
    value: 'Pátio Amplo',
    sublabel: 'Acesso direto para carretas na BR-101',
  },
];

export const DEFAULT_PORTAL_SERVICE_CARDS: PortalServiceCardConfig[] = [
  {
    id: 'srv-card-1',
    codigo: '01.',
    titulo: 'Mecânica Diesel Pesada',
    specs: 'Motores Diesel · Transmissão · Diferencial · Embreagem',
    descricao:
      'Intervenção técnica completa em motores diesel, cabeçotes, turbocompressores, caixas de câmbio e diferenciais para cavalos mecânicos, trucks e utilitários.',
    icone: 'wrench',
    ativo: true,
    preSelecionarAgendamento: true,
    servicoRelacionado: '',
    destaque: true,
  },
  {
    id: 'srv-card-2',
    codigo: '02.',
    titulo: 'Freios Pneumáticos e Suspensão',
    specs: 'Válvulas · Cuícas · Feixes de Molas · Embuchamento',
    descricao:
      'Revisão rigorosa de circuitos pneumáticos, tambores, lonas, bolsas de ar, amortecedores e eixos para frenagem segura sob carga máxima.',
    icone: 'disc',
    ativo: true,
    preSelecionarAgendamento: true,
    servicoRelacionado: '',
    destaque: false,
  },
  {
    id: 'srv-card-3',
    codigo: '03.',
    titulo: 'Elétrica e Injeção Eletrônica',
    specs: 'Scanner Diesel · Unidades Injetoras · ARLA 32 · Chicotes',
    descricao:
      'Leitura computadorizada de módulos eletrônicos, calibração de injeção, diagnóstico de sensores, alternadores e partida pesada.',
    icone: 'cpu',
    ativo: true,
    preSelecionarAgendamento: true,
    servicoRelacionado: '',
    destaque: false,
  },
  {
    id: 'srv-card-4',
    codigo: '04.',
    titulo: 'Revisão Preventiva e Troca de Óleo',
    specs: 'Lubrificantes Homologados · Filtros · Checklist de Frota',
    descricao:
      'Manutenção programada de motor, câmbio e diferencial com lubrificantes especificados e inspeção multiponto para evitar paradas não planejadas na BR-101.',
    icone: 'droplets',
    ativo: true,
    preSelecionarAgendamento: true,
    servicoRelacionado: '',
    destaque: true,
  },
  {
    id: 'srv-card-5',
    codigo: '05.',
    titulo: 'Alinhamento e Balanceamento Pesado',
    specs: 'Geometria de Eixos · Cambagem · Estabilidade Direcional · Economia de Pneus',
    descricao:
      'Alinhamento técnico de múltiplos eixos e balanceamento de precisão para reduzir desgaste irregular de pneus e consumo de diesel.',
    icone: 'gauge',
    ativo: true,
    preSelecionarAgendamento: true,
    servicoRelacionado: '',
    destaque: false,
  },
];

export const DEFAULT_STRUCTURE_HIGHLIGHTS: StructureHighlight[] = [
  {
    id: 'hl-default-1',
    titulo: 'Boxes Amplos para Carretas',
    descricao:
      'Pátio estruturado às margens da BR-101 para manobra direta de cavalos mecânicos, bitrens, trucks e utilitários.',
    icone: 'local_shipping',
  },
  {
    id: 'hl-default-2',
    titulo: 'Menos Tempo Parado',
    descricao:
      'Diagnóstico assertivo e fluxo ágil de orçamento para devolver seu caminhão à rodovia no menor prazo possível.',
    icone: 'schedule',
  },
  {
    id: 'hl-default-3',
    titulo: 'Garantia Documentada',
    descricao:
      'Peças de procedência, execução técnica padronizada e garantia formalizada na Ordem de Serviço.',
    icone: 'verified',
  },
  {
    id: 'hl-default-4',
    titulo: 'Acompanhamento Online',
    descricao:
      'Consulte cada etapa da manutenção pelo celular usando seu WhatsApp e PIN de 4 dígitos em tempo real.',
    icone: 'smartphone',
  },
];

export function createDefaultSiteContent(
  settings?: WorkshopSettings | null,
  legacyShowcaseTitle?: string,
  legacyShowcaseSubtitle?: string
): SiteContentConfig {
  const hours = normalizeOperatingHours(settings?.horarioAbertura, settings?.horarioFechamento);
  const addressFromSettings = settings ? formatWorkshopFullAddress(settings) : '';
  return {
    id: 'main',
    heroKicker: DEFAULT_HERO_KICKER,
    heroTitle: DEFAULT_HERO_TITLE,
    heroSubtitle: DEFAULT_HERO_SUBTITLE,
    heroMetrics: DEFAULT_HERO_METRICS.map((m) => ({ ...m })),
    serviceCards: DEFAULT_PORTAL_SERVICE_CARDS.map((c) => ({ ...c })),
    whatsappOficial: settings?.telefone?.trim() || '',
    enderecoBr101:
      addressFromSettings || 'Rodovia BR-101 · Acesso facilitado para linha pesada',
    horarioAtendimento: `${hours.abertura} às ${hours.fechamento}`,
    showcaseTitle: legacyShowcaseTitle?.trim() || DEFAULT_SHOWCASE_TITLE,
    showcaseSubtitle: legacyShowcaseSubtitle?.trim() || DEFAULT_SHOWCASE_SUBTITLE,
  };
}

const VALID_SERVICE_CARD_ICONS: PortalServiceCardIcon[] = [
  'wrench',
  'disc',
  'cpu',
  'droplets',
  'gauge',
  'shield',
  'truck',
  'zap',
];

export function mapSiteContentRow(
  row: Record<string, unknown> | null | undefined,
  settings?: WorkshopSettings | null,
  legacyShowcaseTitle?: string,
  legacyShowcaseSubtitle?: string
): SiteContentConfig {
  const defaults = createDefaultSiteContent(settings, legacyShowcaseTitle, legacyShowcaseSubtitle);
  if (!row) return defaults;

  const rawMetrics = Array.isArray(row.hero_metrics) ? row.hero_metrics : [];
  const parsedMetrics: SiteHeroMetric[] =
    rawMetrics.length > 0
      ? rawMetrics.slice(0, 3).map((item, idx) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const fb = defaults.heroMetrics[idx] || { label: '', value: '', sublabel: '' };
          return {
            label: String(obj.label ?? '').trim() || fb.label,
            value: String(obj.value ?? '').trim() || fb.value,
            sublabel: String(obj.sublabel ?? '').trim() || fb.sublabel,
          };
        })
      : defaults.heroMetrics;

  while (parsedMetrics.length < 3) {
    parsedMetrics.push({ ...defaults.heroMetrics[parsedMetrics.length] });
  }

  const rawCards = Array.isArray(row.service_cards) ? row.service_cards : [];
  const parsedCards: PortalServiceCardConfig[] =
    rawCards.length > 0
      ? rawCards.map((item, idx) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const rawIcon = String(obj.icone ?? 'wrench') as PortalServiceCardIcon;
          return {
            id: String(obj.id ?? `srv-card-${idx + 1}`),
            codigo: String(obj.codigo ?? `${String(idx + 1).padStart(2, '0')}.`),
            titulo: String(obj.titulo ?? ''),
            specs: String(obj.specs ?? ''),
            descricao: String(obj.descricao ?? ''),
            icone: VALID_SERVICE_CARD_ICONS.includes(rawIcon) ? rawIcon : 'wrench',
            ativo: obj.ativo === undefined ? true : Boolean(obj.ativo),
            preSelecionarAgendamento:
              obj.preSelecionarAgendamento === undefined
                ? true
                : Boolean(obj.preSelecionarAgendamento),
            servicoRelacionado: obj.servicoRelacionado
              ? String(obj.servicoRelacionado)
              : undefined,
            destaque: Boolean(obj.destaque),
          };
        })
      : defaults.serviceCards;

  return {
    id: String(row.id ?? 'main') || 'main',
    heroKicker: String(row.hero_kicker ?? '').trim() || defaults.heroKicker,
    heroTitle: String(row.hero_title ?? '').trim() || defaults.heroTitle,
    heroSubtitle: String(row.hero_subtitle ?? '').trim() || defaults.heroSubtitle,
    heroMetrics: parsedMetrics,
    serviceCards: parsedCards,
    whatsappOficial: String(row.whatsapp_oficial ?? '').trim() || defaults.whatsappOficial,
    enderecoBr101: String(row.endereco_br101 ?? '').trim() || defaults.enderecoBr101,
    horarioAtendimento:
      String(row.horario_atendimento ?? '').trim() || defaults.horarioAtendimento,
    showcaseTitle: String(row.showcase_title ?? '').trim() || defaults.showcaseTitle,
    showcaseSubtitle: String(row.showcase_subtitle ?? '').trim() || defaults.showcaseSubtitle,
  };
}

export function assertSupabaseOk<T>(
  res: { data: T; error: { message: string; code?: string } | null },
  context: string
): T {
  if (res.error) {
    throw new Error(`${context}: ${res.error.message}`);
  }
  return res.data;
}

export function assertSupabaseSingle<T>(
  res: { data: T | null; error: { message: string; code?: string } | null },
  context: string
): NonNullable<T> {
  if (res.error) {
    throw new Error(`${context}: ${res.error.message}`);
  }
  if (res.data === null || res.data === undefined) {
    throw new Error(`${context}: registro não encontrado.`);
  }
  return res.data as NonNullable<T>;
}

export function normalizeTimeHHMM(raw?: string | null): string {
  if (!raw) return '08:00';
  return String(raw).slice(0, 5);
}

export function isUuid(val?: string | null): boolean {
  if (!val) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
}

export function mapSettingsRow(row: Record<string, unknown> | null): WorkshopSettings {
  if (!row) return { ...EMPTY_WORKSHOP_SETTINGS };
  return {
    nome: String(row.nome ?? EMPTY_WORKSHOP_SETTINGS.nome),
    subtitulo: String(row.subtitulo ?? ''),
    cnpj: String(row.cnpj ?? ''),
    telefone: String(row.telefone ?? ''),
    email: String(row.email ?? ''),
    cep: String(row.cep ?? ''),
    endereco: String(row.endereco ?? ''),
    numero: String(row.numero ?? ''),
    uf: String(row.uf ?? ''),
    instagram: String(row.instagram ?? ''),
    validadeOrcamentoDias: Number(row.validade_orcamento_dias) || 7,
    horarioAbertura: normalizeTimeHHMM(row.horario_abertura as string | null) || APP_MIN_OPERATING_TIME,
    horarioFechamento: normalizeTimeHHMM(row.horario_fechamento as string | null) || APP_MAX_OPERATING_TIME,
    marcaDaguaAtiva: Boolean(row.marca_dagua_ativa),
    marcaDaguaTexto: String(row.marca_dagua_texto ?? ''),
    marcaDaguaImagemUrl: (row.marca_dagua_imagem_url as string) || '',
    garantiaTexto: String(row.garantia_texto ?? ''),
    logoUrl: (row.logo_url as string) || '/logo-truck-center.jpeg',
  };
}

export function mapHighlightRow(row: Record<string, unknown>): StructureHighlight {
  return {
    id: String(row.id),
    titulo: String(row.titulo ?? ''),
    descricao: String(row.descricao ?? ''),
    icone: String(row.icone ?? 'verified'),
  };
}

export function mapShowcaseItemRow(row: Record<string, unknown>): ShowcaseServiceItem {
  return {
    id: String(row.id),
    titulo: String(row.titulo ?? ''),
    descricao: String(row.descricao ?? ''),
    imagemUrl: String(row.imagem_url ?? ''),
    badge: (row.badge as string) || undefined,
    servicoRelacionado: (row.servico_relacionado as string) || undefined,
    destaqueAcao: (row.destaque_acao as 'green' | 'blue') || undefined,
    preco:
      row.preco !== null && row.preco !== undefined && Number.isFinite(Number(row.preco))
        ? Number(row.preco)
        : undefined,
    ativo: row.ativo === undefined ? true : Boolean(row.ativo),
  };
}

export function mapCatalogServiceRow(
  row: Record<string, unknown>,
  categoryMap: Map<string, string>
): CatalogService {
  const catId = row.category_id ? String(row.category_id) : '';
  return {
    id: String(row.id),
    nome: String(row.nome ?? ''),
    categoria: categoryMap.get(catId) || 'Geral',
    tempoEstimado: String(row.tempo_estimado ?? ''),
    precoSugerido: Number(row.preco_sugerido) || 0,
    ativoOnline: Boolean(row.ativo_online),
  };
}

export function mapVehicleRow(row: Record<string, unknown>): Vehicle & { customer_id: string } {
  return {
    id: String(row.id),
    customer_id: String(row.customer_id),
    placa: String(row.placa ?? ''),
    modelo: String(row.modelo ?? ''),
    ano: String(row.ano ?? '-'),
    cor: String(row.cor ?? '-'),
  };
}

export function mapCustomerRow(
  row: Record<string, unknown>,
  vehicles: Vehicle[]
): Customer {
  const rawDate = row.ultima_visita ? String(row.ultima_visita) : '';
  return {
    id: String(row.id),
    nome: String(row.nome ?? ''),
    whatsapp: String(row.whatsapp ?? ''),
    pin: String(row.pin ?? '0000'),
    cpfCnpj: (row.cpf_cnpj as string) || undefined,
    ultimaVisita: rawDate ? formatDateBR(rawDate) : '',
    veiculos: vehicles,
  };
}

export function mapBudgetItemRow(row: Record<string, unknown>): OsBudgetItem & { tipo: 'peca' | 'mao' } {
  return {
    id: String(row.id),
    desc: String(row.descricao ?? ''),
    qtd: Number(row.quantidade) || 1,
    unit: Number(row.valor_unitario) || 0,
    concluido: Boolean(row.concluido),
    tipo: row.tipo === 'mao' ? 'mao' : 'peca',
  };
}

export function mapBudgetRow(
  row: Record<string, unknown>,
  customerMap: Map<string, Customer>,
  vehicleMap: Map<string, Vehicle>,
  items: (OsBudgetItem & { tipo: 'peca' | 'mao' })[],
  osByBudgetMap: Map<string, { id: string; number: string }>
): Orcamento {
  const cust = customerMap.get(String(row.customer_id));
  const veh = vehicleMap.get(String(row.vehicle_id));
  const linkedOs = osByBudgetMap.get(String(row.id));

  return {
    id: String(row.id),
    number: String(row.number ?? ''),
    cliente: cust?.nome || '',
    whatsapp: cust?.whatsapp || '',
    cpfCnpj: cust?.cpfCnpj,
    pin: (row.pin as string) || cust?.pin,
    placa: veh?.placa || '',
    modelo: veh?.modelo || '',
    ano: veh?.ano || '-',
    cor: veh?.cor,
    km: (row.km as string) || '',
    dataCriacao: String(row.data_criacao ?? ''),
    validadeDias: Number(row.validade_dias) || 7,
    dataValidade: String(row.data_validade ?? ''),
    status: String(row.status) as BudgetStatus,
    descricao: String(row.descricao ?? ''),
    observacoes: (row.observacoes as string) || undefined,
    informacoesVeiculo: (row.informacoes_veiculo as string) || undefined,
    pecas: items.filter((i) => i.tipo === 'peca').map(({ tipo: _t, ...rest }) => rest),
    mao: items.filter((i) => i.tipo === 'mao').map(({ tipo: _t, ...rest }) => rest),
    osId: linkedOs?.id,
    osNumero: linkedOs?.number,
  };
}

export function mapServiceOrderRow(
  row: Record<string, unknown>,
  customerMap: Map<string, Customer>,
  vehicleMap: Map<string, Vehicle>,
  items: (OsBudgetItem & { tipo: 'peca' | 'mao' })[]
): ServiceOrder {
  const cust = customerMap.get(String(row.customer_id));
  const veh = vehicleMap.get(String(row.vehicle_id));

  return {
    id: String(row.id),
    number: String(row.number ?? ''),
    placa: veh?.placa || '',
    modelo: veh?.modelo || '',
    ano: veh?.ano || '-',
    cor: veh?.cor,
    km: String(row.km ?? ''),
    cliente: cust?.nome || '',
    whatsapp: cust?.whatsapp || '',
    cpfCnpj: cust?.cpfCnpj,
    pin: String(row.pin ?? cust?.pin ?? '0000'),
    dataEntrada: String(row.data_entrada ?? ''),
    previsaoEntrega: String(row.previsao_entrega ?? ''),
    dataEntrega: (row.data_entrega as string) || undefined,
    previsaoTexto: String(row.previsao_texto ?? ''),
    status: String(row.status) as OsStage,
    descricao: String(row.descricao ?? ''),
    notaProgresso: String(row.nota_progresso ?? ''),
    informacoesVeiculo: (row.informacoes_veiculo as string) || undefined,
    pecas: items.filter((i) => i.tipo === 'peca').map(({ tipo: _t, ...rest }) => rest),
    mao: items.filter((i) => i.tipo === 'mao').map(({ tipo: _t, ...rest }) => rest),
    lancadoNoCaixa: Boolean(row.lancado_no_caixa),
  };
}

export function mapAgendaSlotRow(
  row: Record<string, unknown>,
  customerMap: Map<string, Customer>,
  vehicleMap: Map<string, Vehicle>
): AgendaSlot {
  const cust = row.customer_id ? customerMap.get(String(row.customer_id)) : undefined;
  const veh = row.vehicle_id ? vehicleMap.get(String(row.vehicle_id)) : undefined;

  return {
    id: String(row.id),
    dateISO: String(row.date_iso ?? ''),
    time: normalizeTimeHHMM(row.time_slot as string),
    status: String(row.status) as SlotStatus,
    agendaStatus: (row.agenda_status as AgendaAppointmentStatus) || undefined,
    origin: (row.origin as SlotOrigin) || undefined,
    placa: veh?.placa,
    modelo: veh?.modelo,
    cliente: cust?.nome,
    whatsapp: cust?.whatsapp,
    servico: (row.servico_nome as string) || undefined,
    informacoesVeiculo: (row.informacoes_veiculo as string) || undefined,
    pin: (row.pin as string) || cust?.pin,
    osId: (row.service_order_id as string) || undefined,
  };
}

export function mapPaymentMethodRow(row: Record<string, unknown>): PaymentMethod {
  return {
    id: String(row.id),
    nome: String(row.nome ?? ''),
    tipo: String(row.tipo) as PaymentMethodType,
    taxaPercentual: Number(row.taxa_percentual) || 0,
    prazoCompensacaoDias: Number(row.prazo_compensacao_dias) || 0,
    ativo: Boolean(row.ativo),
  };
}

export function mapRecurringExpenseRow(
  row: Record<string, unknown>,
  pmMap: Map<string, PaymentMethod>
): RecurringExpenseRule {
  const pm = row.payment_method_id ? pmMap.get(String(row.payment_method_id)) : undefined;
  return {
    id: String(row.id),
    descricao: String(row.descricao ?? ''),
    categoria: String(row.categoria ?? ''),
    valorPadrao: Number(row.valor_padrao) || 0,
    frequencia: String(row.frequencia) as RecurrenceFrequency,
    diaVencimento: Number(row.dia_vencimento) || 1,
    formaPagamento: pm?.nome || 'Pix',
    status: row.status === 'Pausada' ? 'Pausada' : 'Ativa',
    ultimoMesGerado: (row.ultimo_mes_gerado as string) || undefined,
  };
}

export function mapPurchaseRow(
  row: Record<string, unknown>,
  orderMap: Map<string, ServiceOrder>,
  pmMap: Map<string, PaymentMethod>,
  txByPurchaseMap: Map<string, string>
): PurchaseRecord {
  const os = row.service_order_id ? orderMap.get(String(row.service_order_id)) : undefined;
  const pm = row.payment_method_id ? pmMap.get(String(row.payment_method_id)) : undefined;
  const id = String(row.id);

  return {
    id,
    descricao: String(row.descricao ?? ''),
    fornecedor: String(row.fornecedor ?? ''),
    notaRecibo: (row.nota_recibo as string) || undefined,
    data: String(row.data_compra ?? ''),
    valorTotal: Number(row.valor_total) || 0,
    osNumero: os?.number,
    formaPagamento: pm?.nome || 'Pix',
    statusPagamento:
      row.status_pagamento === 'Pendente / A Pagar' ? 'Pendente / A Pagar' : 'Pago / Efetivado',
    observacoes: (row.observacoes as string) || undefined,
    transactionId: txByPurchaseMap.get(id),
    estornado: Boolean(row.estornado),
  };
}

export function mapTransactionRow(
  row: Record<string, unknown>,
  orderMap: Map<string, ServiceOrder>,
  customerMap: Map<string, Customer>,
  vehicleMap: Map<string, Vehicle>,
  pmMap: Map<string, PaymentMethod>
): FinancialTransaction {
  const os = row.service_order_id ? orderMap.get(String(row.service_order_id)) : undefined;
  const cust = row.customer_id ? customerMap.get(String(row.customer_id)) : undefined;
  const veh = row.vehicle_id ? vehicleMap.get(String(row.vehicle_id)) : undefined;
  const pm = row.payment_method_id ? pmMap.get(String(row.payment_method_id)) : undefined;

  return {
    id: String(row.id),
    data: String(row.data_lancamento ?? ''),
    dataVencimento: (row.data_vencimento as string) || undefined,
    descricao: String(row.descricao ?? ''),
    categoria: String(row.categoria ?? ''),
    formaPagamento: pm?.nome || 'Pix',
    statusPagamento:
      row.status_pagamento === 'Pendente / A Pagar' ? 'Pendente / A Pagar' : 'Pago / Efetivado',
    valor: Number(row.valor) || 0,
    valorBruto: row.valor_bruto !== null && row.valor_bruto !== undefined ? Number(row.valor_bruto) : undefined,
    descontoTipo: (row.desconto_tipo as 'percentual' | 'valor') || undefined,
    descontoValor:
      row.desconto_valor !== null && row.desconto_valor !== undefined ? Number(row.desconto_valor) : undefined,
    valorDesconto:
      row.valor_desconto !== null && row.valor_desconto !== undefined ? Number(row.valor_desconto) : undefined,
    taxaPercentual:
      row.taxa_percentual !== null && row.taxa_percentual !== undefined ? Number(row.taxa_percentual) : undefined,
    valorTaxa:
      row.valor_taxa !== null && row.valor_taxa !== undefined ? Number(row.valor_taxa) : undefined,
    valorLiquido:
      row.valor_liquido !== null && row.valor_liquido !== undefined ? Number(row.valor_liquido) : undefined,
    tipo: String(row.tipo) as TransactionType,
    osNumero: os?.number,
    clienteNome: cust?.nome || os?.cliente,
    placa: veh?.placa || os?.placa,
    fornecedor: (row.fornecedor as string) || undefined,
    notaRecibo: (row.nota_recibo as string) || undefined,
    compraId: (row.purchase_id as string) || undefined,
    observacoes: (row.observacoes as string) || undefined,
    recorrenciaId: (row.recurring_expense_id as string) || undefined,
    competenciaMes: (row.competencia_mes as string) || undefined,
    estornado: Boolean(row.estornado),
    estornadoEm: (row.estornado_em as string) || undefined,
  };
}

export function mapEmployeeRow(
  row: Record<string, unknown>,
  normalizePermissionsFn: (perms?: Partial<UserPermissions>, role?: EmployeeRole) => UserPermissions
): Employee {
  const cargo = String(row.cargo) as EmployeeRole;
  return {
    id: String(row.id),
    nome: String(row.nome ?? ''),
    cargo,
    email: String(row.email ?? ''),
    telefone: String(row.telefone ?? ''),
    authLinked: row.auth_user_id !== undefined ? Boolean(row.auth_user_id) : undefined,
    status: row.status === 'Inativo' ? 'Inativo' : 'Ativo',
    permissoes: normalizePermissionsFn(row.permissoes as Partial<UserPermissions>, cargo),
    criadoEm: (row.criado_em as string) || undefined,
  };
}
