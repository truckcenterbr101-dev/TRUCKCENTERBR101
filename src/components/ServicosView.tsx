import React, { useMemo, useState } from 'react';
import { FULL_ADMIN_PERMISSIONS } from '../services/oficinaService';
import { CatalogService, UserPermissions } from '../types';
import { formatBRL } from '../utils/format';
import { Icon } from './Icon';

interface ServicosViewProps {
  services: CatalogService[];
  categories: string[];
  permissions?: UserPermissions;
  onUpsertService: (service: CatalogService) => Promise<void>;
  onDeleteService: (serviceId: string) => Promise<void>;
  onAddCategory: (category: string) => Promise<void>;
  onToggleServiceOnline: (serviceId: string) => Promise<void>;
}

export const ServicosView: React.FC<ServicosViewProps> = ({
  services,
  categories,
  permissions = FULL_ADMIN_PERMISSIONS,
  onUpsertService,
  onDeleteService,
  onAddCategory,
  onToggleServiceOnline,
}) => {
  const canManage = permissions.servicos.gerenciar;
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [serviceToDelete, setServiceToDelete] = useState<CatalogService | null>(null);

  const filteredServices = useMemo(() => {
    if (categoryFilter === 'ALL') return services;
    return services.filter((s) => s.categoria === categoryFilter);
  }, [services, categoryFilter]);

  // Serviço Modal State
  const [servicoModalOpen, setServicoModalOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [srvNome, setSrvNome] = useState('');
  const [srvCategoria, setSrvCategoria] = useState(categories[0] || '');
  const [srvPreco, setSrvPreco] = useState('0');
  const [srvTempo, setSrvTempo] = useState('60 min');
  const [srvAtivo, setSrvAtivo] = useState(true);

  // Categoria Modal State
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const openServiceModal = (service?: CatalogService) => {
    if (!canManage) return;
    setErrorMsg(null);
    if (service) {
      setEditingServiceId(service.id);
      setSrvNome(service.nome);
      setSrvCategoria(categories.includes(service.categoria) ? service.categoria : categories[0] || '');
      setSrvPreco(String(service.precoSugerido));
      setSrvTempo(service.tempoEstimado);
      setSrvAtivo(service.ativoOnline);
    } else {
      setEditingServiceId(null);
      setSrvNome('');
      setSrvCategoria(categories[0] || '');
      setSrvPreco('0');
      setSrvTempo('60 min');
      setSrvAtivo(true);
    }
    setServicoModalOpen(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!srvNome.trim()) return;
    setErrorMsg(null);
    try {
      await onUpsertService({
        id: editingServiceId || `srv-${Date.now()}`,
        nome: srvNome.trim(),
        categoria: srvCategoria.trim(),
        tempoEstimado: srvTempo.trim() || '60 min',
        precoSugerido: Number(srvPreco.replace(',', '.')) || 0,
        ativoOnline: srvAtivo,
      });
      setServicoModalOpen(false);
      setFeedback(
        editingServiceId
          ? 'Serviço atualizado no catálogo.'
          : 'Serviço adicionado ao catálogo com sucesso.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar serviço no Supabase.');
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setCategoryError('Informe o nome da categoria.');
      return;
    }
    const exists = categories.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      setCategoryError('Esta categoria já está cadastrada.');
      return;
    }
    try {
      await onAddCategory(trimmed);
      setSrvCategoria(trimmed);
      setNewCategoryName('');
      setCategoryError(null);
      setCategoryModalOpen(false);
      setFeedback(`Categoria "${trimmed}" criada com sucesso.`);
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : 'Erro ao criar categoria no Supabase.');
    }
  };

  return (
    <>
      <section aria-label="Catálogo de Serviços" className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg text-[var(--text-primary)]">
              Catálogo de Serviços
            </h1>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Padronize preços, tempos estimados e libere serviços para o portal online.
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
              <button
                type="button"
                onClick={() => {
                  setNewCategoryName('');
                  setCategoryError(null);
                  setCategoryModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-md rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-lg transition-colors shrink-0"
              >
                <Icon name="create_new_folder" className="text-[20px] text-blue-400" />
                <span>Nova Categoria</span>
              </button>
              <button
                type="button"
                onClick={() => openServiceModal()}
                className="inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded-lg bg-[var(--color-green)] text-[#041508] font-medium font-label text-label-lg hover:bg-[var(--color-green-hover)] transition-colors shrink-0"
              >
                <Icon name="add" className="text-[20px]" />
                <span>Novo Serviço</span>
              </button>
            </div>
          )}
        </div>

        {feedback && (
          <div
            role="status"
            className="rounded-lg bg-[#0D2E1A] text-[var(--color-green-bright)] p-gutter-md border border-[var(--color-green)]/40 flex items-center justify-between gap-gutter-sm"
          >
            <div className="flex items-center gap-gutter-sm">
              <Icon name="check_circle" filled className="text-[20px] shrink-0" />
              <p className="font-body text-body-md">{feedback}</p>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="font-label text-label-md underline"
            >
              Fechar
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg bg-[#2E0D0D] text-[#FCA5A5] p-gutter-md border border-[#B91C1C]/40 flex items-center justify-between gap-gutter-sm"
          >
            <div className="flex items-center gap-gutter-sm">
              <Icon name="error" className="text-[20px] shrink-0" />
              <p className="font-body text-body-md">{errorMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="font-label text-label-md underline"
            >
              Fechar
            </button>
          </div>
        )}

        <article className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
          {/* Filtro rápido por categoria */}
          <div
            role="tablist"
            aria-label="Filtrar serviços por categoria"
            className="flex items-center gap-2 overflow-x-auto pb-gutter-md border-b border-[var(--border-color)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === 'ALL'}
              onClick={() => setCategoryFilter('ALL')}
              className={`min-h-[38px] px-4 py-1.5 rounded-md font-label text-label-md whitespace-nowrap shrink-0 transition-colors ${
                categoryFilter === 'ALL'
                  ? 'bg-[var(--color-green)] text-[#041508] font-bold shadow-sm'
                  : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border-color)] hover:text-[var(--text-primary)]'
              }`}
            >
              Todas ({services.length})
            </button>
            {categories.map((cat) => {
              const count = services.filter((s) => s.categoria === cat).length;
              const isActive = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[38px] px-4 py-1.5 rounded-md font-label text-label-md whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'bg-[var(--color-green)] text-[#041508] font-bold shadow-sm'
                      : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border-color)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>

          {/* Tabela Desktop Serviços */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-color)] text-[var(--text-secondary)]">
                  <th className="py-gutter-sm pr-gutter-md font-label text-label-md">
                    Serviço
                  </th>
                  <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                    Categoria
                  </th>
                  <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                    Tempo Estimado
                  </th>
                  <th className="py-gutter-sm px-gutter-md font-label text-label-md text-right">
                    Preço Sugerido
                  </th>
                  <th className="py-gutter-sm px-gutter-md font-label text-label-md">
                    Agendamento Online
                  </th>
                  <th className="py-gutter-sm pl-gutter-md font-label text-label-md text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {filteredServices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-gutter-xl text-center font-body text-body-md text-[var(--text-secondary)]"
                    >
                      Nenhum serviço cadastrado nesta categoria.
                    </td>
                  </tr>
                ) : (
                  filteredServices.map((srv) => (
                    <tr key={srv.id} className="hover:bg-[var(--bg-elevated)]/60 transition-colors">
                      <td className="py-gutter-md pr-gutter-md font-title text-title-md text-[var(--text-primary)]">
                        {srv.nome}
                      </td>
                      <td className="py-gutter-md px-gutter-md font-body text-body-md text-[var(--text-secondary)]">
                        {srv.categoria}
                      </td>
                      <td className="py-gutter-md px-gutter-md font-mono text-mono-md text-[var(--text-secondary)] tabular-nums">
                        {srv.tempoEstimado}
                      </td>
                      <td className="py-gutter-md px-gutter-md text-right font-mono text-mono-md text-[var(--color-green-bright)] tabular-nums">
                        {formatBRL(srv.precoSugerido)}
                      </td>
                      <td className="py-gutter-md px-gutter-md">
                        <span
                          className={`inline-flex px-gutter-sm py-gutter-xs rounded-full font-label text-label-md ${
                            srv.ativoOnline
                              ? 'bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40'
                              : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border-color)]'
                          }`}
                        >
                          {srv.ativoOnline ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="py-gutter-md pl-gutter-md text-right">
                        {canManage ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openServiceModal(srv)}
                              className="bg-transparent border-0 px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-md transition-colors"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await onToggleServiceOnline(srv.id);
                                setFeedback(
                                  `Serviço "${srv.nome}" ${srv.ativoOnline ? 'desativado' : 'ativado'} no portal online.`
                                );
                              }}
                              className={`bg-transparent border-0 px-2 py-1 rounded-md font-label text-label-md transition-colors ${
                                srv.ativoOnline
                                  ? 'text-amber-400/85 hover:text-amber-300 hover:bg-amber-400/10'
                                  : 'text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10'
                              }`}
                            >
                              {srv.ativoOnline ? 'Desativar' : 'Ativar'}
                            </button>
                            <button
                              type="button"
                              aria-label={`Excluir ${srv.nome}`}
                              title="Excluir serviço"
                              onClick={() => setServiceToDelete(srv)}
                              className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 transition-colors inline-flex items-center justify-center"
                            >
                              <Icon name="delete" className="text-[18px]" />
                            </button>
                          </div>
                        ) : (
                          <span className="font-label text-label-sm text-[var(--text-secondary)]">
                            Somente leitura
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Cards Mobile Serviços */}
          <div className="lg:hidden flex flex-col gap-gutter-md">
            {filteredServices.length === 0 ? (
              <p className="py-gutter-lg text-center font-body text-body-md text-[var(--text-secondary)]">
                Nenhum serviço cadastrado nesta categoria.
              </p>
            ) : (
              filteredServices.map((srv) => (
                <article
                  key={srv.id}
                  className="rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] p-gutter-md flex flex-col gap-gutter-sm"
                >
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex flex-col gap-gutter-xs">
                      <h3 className="font-title text-title-md text-[var(--text-primary)]">
                        {srv.nome}
                      </h3>
                      <span className="font-body text-body-md text-[var(--text-secondary)]">
                        {srv.categoria} • {srv.tempoEstimado}
                      </span>
                    </div>
                    <span className="font-mono text-mono-md text-[var(--color-green-bright)] tabular-nums shrink-0">
                      {formatBRL(srv.precoSugerido)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between pt-gutter-xs border-t border-[var(--border-color)] gap-gutter-sm">
                    <span
                      className={`inline-flex px-gutter-sm py-gutter-xs rounded-full font-label text-label-md ${
                        srv.ativoOnline
                          ? 'bg-[#0D2E1A] text-[var(--color-green-bright)] border border-[var(--color-green)]/40'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-color)]'
                      }`}
                    >
                      Online: {srv.ativoOnline ? 'Ativo' : 'Inativo'}
                    </span>
                    {canManage && (
                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => openServiceModal(srv)}
                          className="bg-transparent border-0 px-2.5 py-1.5 rounded-md text-slate-200 hover:text-white hover:bg-white/10 font-label text-label-md transition-colors"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onToggleServiceOnline(srv.id);
                            setFeedback(
                              `Serviço "${srv.nome}" ${srv.ativoOnline ? 'desativado' : 'ativado'} no portal online.`
                            );
                          }}
                          className={`bg-transparent border-0 px-2.5 py-1.5 rounded-md font-label text-label-md transition-colors ${
                            srv.ativoOnline
                              ? 'text-amber-400/85 hover:text-amber-300 hover:bg-amber-400/10'
                              : 'text-[#18B818]/90 hover:text-[#18B818] hover:bg-[#18B818]/10'
                          }`}
                        >
                          {srv.ativoOnline ? 'Desativar' : 'Ativar'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Excluir ${srv.nome}`}
                          onClick={() => setServiceToDelete(srv)}
                          className="bg-transparent border-0 px-2.5 py-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 font-label text-label-md transition-colors"
                        >
                          Excluir
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </article>
      </section>

      {/* Modal: Novo / Editar Serviço */}
      {servicoModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="servico-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-gutter-md flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setServicoModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] max-h-[90vh] overflow-y-auto p-gutter-xl shadow-xl flex flex-col gap-gutter-lg my-auto">
            <header className="flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-[var(--border-color)]">
              <h2
                id="servico-modal-title"
                className="font-headline text-headline-md text-[var(--text-primary)]"
              >
                {editingServiceId ? 'Editar Serviço' : 'Novo Serviço'}
              </h2>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setServicoModalOpen(false)}
                className="w-[44px] h-[44px] rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <form onSubmit={handleSaveService} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  Nome do Serviço
                </span>
                <input
                  type="text"
                  required
                  value={srvNome}
                  onChange={(e) => setSrvNome(e.target.value)}
                  placeholder="Ex.: Troca de Óleo Diesel e Filtros"
                  className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                />
              </label>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[var(--text-primary)]">Categoria</span>
                <div className="flex items-center gap-gutter-sm">
                  <select
                    value={srvCategoria}
                    onChange={(e) => setSrvCategoria(e.target.value)}
                    className="flex-1 min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    title="Criar nova categoria"
                    aria-label="Criar nova categoria"
                    onClick={() => {
                      setNewCategoryName('');
                      setCategoryError(null);
                      setCategoryModalOpen(true);
                    }}
                    className="w-[44px] h-[44px] rounded-md bg-[var(--color-blue)] text-white flex items-center justify-center hover:bg-[var(--color-blue-hover)] transition-colors shrink-0"
                  >
                    <Icon name="add" className="text-[20px]" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Preço Sugerido (R$)
                  </span>
                  <input
                    type="number"
                    step="10"
                    value={srvPreco}
                    onChange={(e) => setSrvPreco(e.target.value)}
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-[var(--text-primary)]">
                    Tempo Estimado
                  </span>
                  <input
                    type="text"
                    value={srvTempo}
                    onChange={(e) => setSrvTempo(e.target.value)}
                    placeholder="60 min"
                    className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-mono text-mono-md focus:border-[var(--color-green)] focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex items-center justify-between gap-gutter-md p-gutter-md rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] cursor-pointer">
                <span className="font-body text-body-md text-[var(--text-primary)]">
                  Disponível para agendamento online pelo cliente
                </span>
                <input
                  type="checkbox"
                  checked={srvAtivo}
                  onChange={(e) => setSrvAtivo(e.target.checked)}
                  className="w-5 h-5 rounded accent-[var(--color-green)]"
                />
              </label>

              <button
                type="submit"
                className="min-h-[48px] px-gutter-xl py-gutter-md rounded-lg bg-[var(--color-green)] text-[#041508] font-medium font-label text-label-lg hover:bg-[var(--color-green-hover)] transition-colors"
              >
                Salvar Serviço
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nova Categoria de Serviço */}
      {categoryModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="categoria-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-gutter-md flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCategoryModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] max-h-[90vh] overflow-y-auto p-gutter-xl shadow-xl flex flex-col gap-gutter-lg my-auto">
            <header className="flex items-center justify-between gap-gutter-md pb-gutter-md border-b border-[var(--border-color)]">
              <div className="flex items-center gap-gutter-sm">
                <Icon name="create_new_folder" className="text-[22px] text-[var(--color-blue-bright)]" />
                <h2
                  id="categoria-modal-title"
                  className="font-headline text-headline-md text-[var(--text-primary)]"
                >
                  Nova Categoria de Serviço
                </h2>
              </div>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setCategoryModalOpen(false)}
                className="w-[44px] h-[44px] rounded-lg bg-transparent border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/5 hover:border-white/20 transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <form onSubmit={handleSaveCategory} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-[var(--text-primary)]">
                  Nome da Categoria
                </span>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newCategoryName}
                  onChange={(e) => {
                    setNewCategoryName(e.target.value);
                    setCategoryError(null);
                  }}
                  placeholder="Ex.: Injeção Eletrônica, Transmissão, Ar-Condicionado..."
                  className="w-full min-h-[44px] px-gutter-md py-gutter-sm rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[var(--color-green)] focus:outline-none"
                />
              </label>

              {categoryError && (
                <p role="alert" className="font-body text-body-md text-[#FCA5A5]">
                  {categoryError}
                </p>
              )}

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-[var(--text-secondary)]">
                  Categorias já disponíveis ({categories.length})
                </span>
                <p className="font-body text-body-md text-[var(--text-secondary)]">
                  {categories.join(' · ')}
                </p>
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(false)}
                  className="min-h-[44px] px-gutter-lg py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-gutter-xl py-gutter-sm rounded-lg bg-[var(--color-green)] text-[#041508] font-medium font-label text-label-lg hover:bg-[var(--color-green-hover)] transition-colors"
                >
                  Salvar Categoria
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Exclusão do Serviço */}
      {serviceToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-service-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-gutter-md flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setServiceToDelete(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] p-gutter-xl shadow-xl flex flex-col gap-gutter-lg my-auto">
            <header className="flex items-center gap-gutter-sm pb-gutter-md border-b border-[var(--border-color)]">
              <Icon name="warning" className="text-[22px] text-[#FCA5A5]" />
              <h2
                id="delete-service-modal-title"
                className="font-headline text-headline-md text-[var(--text-primary)]"
              >
                Excluir Serviço
              </h2>
            </header>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Tem certeza que deseja excluir <strong className="text-[var(--text-primary)]">{serviceToDelete.nome}</strong> do catálogo de serviços?
            </p>
            <footer className="pt-gutter-md border-t border-[var(--border-color)] flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setServiceToDelete(null)}
                className="min-h-[44px] px-gutter-lg py-gutter-sm rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targetName = serviceToDelete.nome;
                  setErrorMsg(null);
                  try {
                    await onDeleteService(serviceToDelete.id);
                    setServiceToDelete(null);
                    setFeedback(`Serviço "${targetName}" excluído do catálogo.`);
                  } catch (err) {
                    setServiceToDelete(null);
                    setErrorMsg(
                      err instanceof Error ? err.message : 'Erro ao excluir serviço no Supabase.'
                    );
                  }
                }}
                className="min-h-[44px] px-gutter-xl py-gutter-sm rounded-lg bg-[#B91C1C] text-white font-medium font-label text-label-lg hover:bg-[#991B1B] transition-colors"
              >
                Confirmar Exclusão
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
};
