export type OsStage =
  | 'Aguardando Avaliação'
  | 'Orçamento Pendente'
  | 'Aprovado'
  | 'Em Execução'
  | 'Aguardando Peça'
  | 'Pronto'
  | 'Entregue';

export type OsFilterKey =
  | 'all'
  | 'abertas'
  | 'avaliacao'
  | 'orcamento'
  | 'aprovado'
  | 'execucao'
  | 'peca'
  | 'pronto'
  | 'entregue';

export interface OsBudgetItem {
  id: string;
  desc: string;
  qtd: number;
  unit: number;
  concluido?: boolean;
}

export type BudgetStatus =
  | 'Aberto / Enviado'
  | 'Aprovado'
  | 'Convertido em OS'
  | 'Recusado'
  | 'Expirado';

export interface Orcamento {
  id: string;
  number: string; // e.g., "0001" -> exibido como ORC #0001
  cliente: string;
  whatsapp: string;
  cpfCnpj?: string;
  pin?: string;
  placa: string;
  modelo: string;
  ano: string;
  cor?: string;
  km?: string;
  dataCriacao: string; // YYYY-MM-DD (America/Sao_Paulo)
  validadeDias: number;
  dataValidade: string; // YYYY-MM-DD (America/Sao_Paulo)
  status: BudgetStatus;
  descricao: string;
  observacoes?: string;
  informacoesVeiculo?: string;
  pecas: OsBudgetItem[];
  mao: OsBudgetItem[];
  osId?: string;
  osNumero?: string;
}

export interface ServiceOrder {
  id: string;
  number: string; // e.g., "0142"
  placa: string;
  modelo: string;
  ano: string;
  cor?: string;
  km: string;
  cliente: string;
  whatsapp: string;
  cpfCnpj?: string;
  pin: string;
  dataEntrada: string; // YYYY-MM-DD (America/Sao_Paulo)
  previsaoEntrega: string; // YYYY-MM-DD (America/Sao_Paulo)
  dataEntrega?: string; // YYYY-MM-DD (America/Sao_Paulo) - preenchida ao marcar como Entregue
  previsaoTexto: string; // e.g. "hoje às 17:00"
  status: OsStage;
  descricao: string;
  notaProgresso: string;
  informacoesVeiculo?: string;
  pecas: OsBudgetItem[];
  mao: OsBudgetItem[];
  lancadoNoCaixa?: boolean;
}

export type AgendaDayKey = 'ontem' | 'hoje' | 'amanha';

export type SlotOrigin = 'online' | 'encaixe';

export type SlotStatus = 'ocupado' | 'livre' | 'bloqueado';

export type AgendaAppointmentStatus =
  | 'Agendado'
  | 'Confirmado'
  | 'Chegou'
  | 'Convertido em OS'
  | 'Falta'
  | 'Cancelado';

export interface AgendaSlot {
  id: string;
  dayKey?: AgendaDayKey;
  dateISO: string; // YYYY-MM-DD (America/Sao_Paulo)
  time: string; // "08:00"
  status: SlotStatus;
  agendaStatus?: AgendaAppointmentStatus;
  origin?: SlotOrigin;
  placa?: string;
  modelo?: string;
  cliente?: string;
  whatsapp?: string;
  servico?: string;
  informacoesVeiculo?: string;
  pin?: string;
  osId?: string;
}

export interface Vehicle {
  id: string;
  placa: string;
  modelo: string;
  ano: string;
  cor: string;
}

export interface Customer {
  id: string;
  nome: string;
  whatsapp: string;
  pin: string; // 4-digit PIN
  cpfCnpj?: string;
  ultimaVisita: string; // DD/MM/YYYY
  veiculos: Vehicle[];
}

export interface CatalogService {
  id: string;
  nome: string;
  categoria: string;
  tempoEstimado: string;
  precoSugerido: number;
  ativoOnline: boolean;
}

export type TransactionType = 'Receita' | 'Despesa';

export type FinanceSubTab =
  | 'visao-geral'
  | 'contas-pagar'
  | 'compras'
  | 'relatorios'
  | 'lucro'
  | 'formas-pagamento'
  | 'recorrencia';

export type PaymentMethodType =
  | 'Pix'
  | 'Dinheiro'
  | 'Cartão de Débito'
  | 'Cartão de Crédito'
  | 'Boleto'
  | 'Transferência'
  | 'Outro';

export interface PaymentMethod {
  id: string;
  nome: string;
  tipo: PaymentMethodType;
  taxaPercentual: number;
  prazoCompensacaoDias: number;
  ativo: boolean;
}

export type RecurrenceFrequency = 'Mensal' | 'Quinzenal' | 'Semanal' | 'Anual';

export interface RecurringExpenseRule {
  id: string;
  descricao: string;
  categoria: string;
  valorPadrao: number;
  frequencia: RecurrenceFrequency;
  diaVencimento: number;
  formaPagamento: string;
  status: 'Ativa' | 'Pausada';
  ultimoMesGerado?: string; // YYYY-MM
}

export interface CashierSettlementOptions {
  formaPagamento?: string;
  statusPagamento?: 'Pago / Efetivado' | 'Pendente / A Pagar';
  descontoTipo?: 'percentual' | 'valor';
  descontoValor?: number;
  taxaPercentual?: number;
}

export interface FinancialTransaction {
  id: string;
  data: string; // YYYY-MM-DD (America/Sao_Paulo)
  dataVencimento?: string; // YYYY-MM-DD (America/Sao_Paulo)
  descricao: string;
  categoria: string;
  formaPagamento: string;
  statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar';
  valor: number;
  valorBruto?: number;
  descontoTipo?: 'percentual' | 'valor';
  descontoValor?: number;
  valorDesconto?: number;
  taxaPercentual?: number;
  valorTaxa?: number;
  valorLiquido?: number;
  tipo: TransactionType;
  osNumero?: string;
  clienteNome?: string;
  placa?: string;
  fornecedor?: string;
  notaRecibo?: string;
  compraId?: string;
  observacoes?: string;
  recorrenciaId?: string;
  competenciaMes?: string; // YYYY-MM ou YYYY-MM#N
  estornado?: boolean;
  estornadoEm?: string;
}

export interface PurchaseRecord {
  id: string;
  descricao: string;
  fornecedor: string;
  notaRecibo?: string;
  data: string; // YYYY-MM-DD (America/Sao_Paulo)
  valorTotal: number;
  osNumero?: string;
  formaPagamento: string;
  statusPagamento: 'Pago / Efetivado' | 'Pendente / A Pagar';
  observacoes?: string;
  transactionId?: string;
  estornado?: boolean;
}

export interface WorkshopSettings {
  nome: string;
  subtitulo: string;
  cnpj: string;
  telefone: string;
  email: string;
  cep: string;
  endereco: string;
  numero: string;
  uf: string;
  instagram: string;
  validadeOrcamentoDias: number;
  horarioAbertura: string; // HH:MM restrito entre 08:00 e 18:00
  horarioFechamento: string; // HH:MM restrito entre 08:00 e 18:00
  marcaDaguaAtiva: boolean;
  marcaDaguaTexto: string;
  marcaDaguaImagemUrl?: string;
  garantiaTexto: string;
  logoUrl?: string;
}

export interface StructureHighlight {
  id: string;
  titulo: string;
  descricao: string;
  icone: string;
}

export interface ShowcaseServiceItem {
  id: string;
  titulo: string;
  descricao: string;
  imagemUrl: string;
  badge?: string;
  servicoRelacionado?: string;
  destaqueAcao?: 'green' | 'blue';
  preco?: number;
  ativo?: boolean;
}

export interface SiteHeroMetric {
  label: string;
  value: string;
  sublabel: string;
}

export type PortalServiceCardIcon =
  | 'wrench'
  | 'disc'
  | 'cpu'
  | 'droplets'
  | 'gauge'
  | 'shield'
  | 'truck'
  | 'zap';

export interface PortalServiceCardConfig {
  id: string;
  codigo: string;
  titulo: string;
  specs: string;
  descricao: string;
  icone: PortalServiceCardIcon;
  ativo: boolean;
  preSelecionarAgendamento: boolean;
  servicoRelacionado?: string;
  destaque?: boolean;
}

export interface SiteContentConfig {
  id: string;
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroMetrics: SiteHeroMetric[];
  serviceCards: PortalServiceCardConfig[];
  whatsappOficial: string;
  enderecoBr101: string;
  horarioAtendimento: string;
  showcaseTitle: string;
  showcaseSubtitle: string;
}

export type EmployeeRole =
  | 'Administrador / Chefe'
  | 'Gerente'
  | 'Atendente / Recepção'
  | 'Mecânico'
  | 'Auxiliar';

export type EmployeeStatus = 'Ativo' | 'Inativo';

export interface UserPermissions {
  painel: {
    visualizar: boolean;
  };
  patio: {
    visualizar: boolean;
    abrirOs: boolean;
    editarOs: boolean;
    excluirOs: boolean;
  };
  orcamentos: {
    visualizar: boolean;
    criarEditar: boolean;
    aprovarConverter: boolean;
    excluir: boolean;
  };
  agenda: {
    visualizar: boolean;
    criarEditar: boolean;
    bloquearHorarios: boolean;
    cancelar: boolean;
  };
  clientes: {
    visualizar: boolean;
    cadastrarEditar: boolean;
    excluir: boolean;
  };
  servicos: {
    visualizar: boolean;
    gerenciar: boolean;
  };
  financeiro: {
    contasReceber: boolean;
    contasPagar: boolean;
    compras: boolean;
    relatorios: boolean;
    lucro: boolean;
    formasPagamento: boolean;
    recorrencia: boolean;
  };
  configuracoes: {
    editarOficina: boolean;
    editarVitrine: boolean;
    exportarBackup: boolean;
    gerenciarFuncionarios: boolean;
  };
}

export interface Employee {
  id: string;
  nome: string;
  cargo: EmployeeRole;
  email: string;
  telefone: string;
  senhaProvisoria?: string;
  authLinked?: boolean;
  status: EmployeeStatus;
  permissoes: UserPermissions;
  criadoEm?: string;
}

export interface WorkshopState {
  workshopOpen: boolean;
  settings: WorkshopSettings;
  orders: ServiceOrder[];
  budgets?: Orcamento[];
  slots: AgendaSlot[];
  customers: Customer[];
  services: CatalogService[];
  serviceCategories?: string[];
  transactions: FinancialTransaction[];
  purchases?: PurchaseRecord[];
  paymentMethods?: PaymentMethod[];
  recurringExpenses?: RecurringExpenseRule[];
  employees?: Employee[];
  showcaseTitle?: string;
  showcaseSubtitle?: string;
  highlights?: StructureHighlight[];
  showcaseItems?: ShowcaseServiceItem[];
  siteContent?: SiteContentConfig;
}

export type AdminSection =
  | 'painel'
  | 'patio'
  | 'orcamentos'
  | 'agenda'
  | 'clientes'
  | 'servicos'
  | 'vitrine'
  | 'financeiro'
  | 'configuracoes'
  | 'funcionarios'
  | 'editar-os';

export type AppRoute =
  | { view: 'portal' }
  | { view: 'login' }
  | { view: 'admin'; section: AdminSection; osId?: string };
