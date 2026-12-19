import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  countEnabledPermissions,
  EMPLOYEE_ROLES,
  FULL_ADMIN_PERMISSIONS,
  getDefaultPermissionsForRole,
  normalizePermissions,
  PERMISSION_TOPICS,
  PermissionTopicDescriptor,
} from '../services/oficinaService';
import {
  Employee,
  EmployeeRole,
  EmployeeStatus,
  UserPermissions,
} from '../types';
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_PLACEHOLDER,
} from '../utils/formatters';
import { Icon } from './Icon';

interface FuncionariosViewProps {
  employees: Employee[];
  currentEmployeeId?: string | null;
  onUpsertEmployee: (
    payload: Omit<Employee, 'id' | 'permissoes' | 'criadoEm'> & {
      id?: string;
      permissoes?: UserPermissions;
      criadoEm?: string;
    }
  ) => Promise<Employee>;
  onUpdateEmployeePermissions: (
    employeeId: string,
    permissoes: UserPermissions
  ) => Promise<void>;
  onDeleteEmployee: (employeeId: string) => Promise<void>;
}

const ROLE_BADGE_CLASSES: Record<EmployeeRole, string> = {
  'Administrador / Chefe': 'bg-[#0E2B52] text-[#93C5FD] border-[#1A73E8]/45',
  Gerente: 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/40',
  'Atendente / Recepção': 'bg-[#132A3E] text-[#CBD5E1] border-[#264766]',
  Mecânico: 'bg-[#3A280A] text-[#FBBF24] border-[#F59E0B]/40',
  Auxiliar: 'bg-[#06111A] text-[var(--text-secondary)] border-[#1D3549]',
};

function clonePermissions(perms: UserPermissions): UserPermissions {
  return {
    painel: { ...perms.painel },
    patio: { ...perms.patio },
    orcamentos: { ...perms.orcamentos },
    agenda: { ...perms.agenda },
    clientes: { ...perms.clientes },
    servicos: { ...perms.servicos },
    financeiro: { ...perms.financeiro },
    configuracoes: { ...perms.configuracoes },
  };
}

interface TopicPermissionCardProps {
  topic: PermissionTopicDescriptor;
  permissions: UserPermissions;
  locked: boolean;
  onToggleTopicAll: (sectionKey: keyof UserPermissions, checked: boolean) => void;
  onToggleItem: (sectionKey: keyof UserPermissions, itemKey: string, checked: boolean) => void;
}

const TopicPermissionCard: React.FC<TopicPermissionCardProps> = ({
  topic,
  permissions,
  locked,
  onToggleTopicAll,
  onToggleItem,
}) => {
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const sectionObj = permissions[topic.sectionKey] as Record<string, boolean>;
  const checkedCount = topic.items.filter((item) => Boolean(sectionObj[item.key])).length;
  const allChecked = checkedCount === topic.items.length;
  const partiallyChecked = checkedCount > 0 && !allChecked;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = partiallyChecked;
    }
  }, [partiallyChecked]);

  return (
    <div className="rounded-lg bg-[#06111A] border border-[#1D3549] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1D3549]">
        <div className="flex items-center gap-2 min-w-0">
          <Icon name={topic.icon} className="text-[19px] text-[#93C5FD] shrink-0" />
          <span className="font-title text-title-sm text-[#F4F7F9] truncate">{topic.title}</span>
        </div>

        <label
          className={`inline-flex items-center gap-1.5 font-label text-label-sm shrink-0 ${
            locked ? 'text-[var(--text-secondary)] cursor-not-allowed' : 'text-[#93C5FD] cursor-pointer'
          }`}
        >
          <input
            ref={selectAllRef}
            type="checkbox"
            checked={allChecked}
            disabled={locked}
            onChange={(e) => onToggleTopicAll(topic.sectionKey, e.target.checked)}
            className="w-4 h-4 rounded accent-[#18B818] cursor-pointer disabled:cursor-not-allowed"
          />
          <span>Marcar todos</span>
        </label>
      </div>

      <div className="flex flex-col gap-2">
        {topic.items.map((item) => {
          const isChecked = Boolean(sectionObj[item.key]);
          return (
            <label
              key={item.key}
              className={`flex items-start gap-2.5 py-0.5 font-body text-label-md transition-colors ${
                locked
                  ? 'text-[#CBD5E1] cursor-not-allowed'
                  : 'text-[#E2E8F0] hover:text-white cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                checked={isChecked}
                disabled={locked}
                onChange={(e) => onToggleItem(topic.sectionKey, item.key, e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded accent-[#18B818] shrink-0 cursor-pointer disabled:cursor-not-allowed"
              />
              <span className="leading-snug">{item.label}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
};

export const FuncionariosView: React.FC<FuncionariosViewProps> = ({
  employees,
  currentEmployeeId,
  onUpsertEmployee,
  onUpdateEmployeePermissions,
  onDeleteEmployee,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | EmployeeRole>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EmployeeStatus>('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modal Cadastro / Edição
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [nome, setNome] = useState('');
  const [cargo, setCargo] = useState<EmployeeRole>('Atendente / Recepção');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [senhaProvisoria, setSenhaProvisoria] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<EmployeeStatus>('Ativo');
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Modal de Permissões
  const [permTarget, setPermTarget] = useState<Employee | null>(null);
  const [draftPerms, setDraftPerms] = useState<UserPermissions>(FULL_ADMIN_PERMISSIONS);
  const [savingPerms, setSavingPerms] = useState(false);

  // Modal Confirmação Exclusão
  const [employeeToDelete, setEmployeeToDelete] = useState<Employee | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (roleFilter !== 'ALL' && emp.cargo !== roleFilter) return false;
      if (statusFilter !== 'ALL' && emp.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${emp.nome} ${emp.cargo} ${emp.email} ${emp.telefone}`.toLowerCase();
      return hay.includes(q);
    });
  }, [employees, searchQuery, roleFilter, statusFilter]);

  const activeCount = useMemo(
    () => employees.filter((e) => e.status === 'Ativo').length,
    [employees]
  );

  const openCreateModal = () => {
    setEditingEmployee(null);
    setNome('');
    setCargo('Atendente / Recepção');
    setEmail('');
    setTelefone('');
    setSenhaProvisoria('');
    setShowPassword(false);
    setStatus('Ativo');
    setFormError(null);
    setFormModalOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setNome(emp.nome);
    setCargo(emp.cargo);
    setEmail(emp.email);
    setTelefone(emp.telefone);
    setSenhaProvisoria('');
    setShowPassword(false);
    setStatus(emp.status);
    setFormError(null);
    setFormModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingForm) return;
    setFormError(null);
    if (telefone.trim() && !isValidPhoneBR(telefone)) {
      setFormError(PHONE_ERROR_MESSAGE);
      return;
    }
    setSavingForm(true);
    try {
      const nextPermissoes =
        cargo === 'Administrador / Chefe'
          ? clonePermissions(FULL_ADMIN_PERMISSIONS)
          : editingEmployee
            ? normalizePermissions(editingEmployee.permissoes, cargo)
            : getDefaultPermissionsForRole(cargo);

      const saved = await onUpsertEmployee({
        id: editingEmployee?.id,
        nome,
        cargo,
        email,
        telefone: telefone.trim() ? formatPhoneBR(telefone) : '',
        senhaProvisoria: senhaProvisoria.trim() || undefined,
        status,
        permissoes: nextPermissoes,
      });
      setFormModalOpen(false);
      setEditingEmployee(null);
      setFeedback(
        editingEmployee
          ? `Dados de "${saved.nome}" atualizados com sucesso.`
          : `Funcionário "${saved.nome}" cadastrado com perfil ${saved.cargo}.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar funcionário.');
    } finally {
      setSavingForm(false);
    }
  };

  const openPermissionsModal = (emp: Employee) => {
    setPermTarget(emp);
    setDraftPerms(
      clonePermissions(
        emp.cargo === 'Administrador / Chefe'
          ? FULL_ADMIN_PERMISSIONS
          : normalizePermissions(emp.permissoes, emp.cargo)
      )
    );
  };

  const handleToggleTopicAll = (sectionKey: keyof UserPermissions, checked: boolean) => {
    const topic = PERMISSION_TOPICS.find((t) => t.sectionKey === sectionKey);
    if (!topic) return;
    setDraftPerms((prev) => {
      const updatedGroup = { ...(prev[sectionKey] as Record<string, boolean>) };
      topic.items.forEach((item) => {
        updatedGroup[item.key] = checked;
      });
      return {
        ...prev,
        [sectionKey]: updatedGroup,
      };
    });
  };

  const handleTogglePermissionItem = (
    sectionKey: keyof UserPermissions,
    itemKey: string,
    checked: boolean
  ) => {
    setDraftPerms((prev) => ({
      ...prev,
      [sectionKey]: {
        ...(prev[sectionKey] as Record<string, boolean>),
        [itemKey]: checked,
      },
    }));
  };

  const handleSavePermissions = async () => {
    if (!permTarget || savingPerms) return;
    setSavingPerms(true);
    try {
      await onUpdateEmployeePermissions(permTarget.id, draftPerms);
      setFeedback(`Permissões de "${permTarget.nome}" salvas com sucesso.`);
      setPermTarget(null);
    } finally {
      setSavingPerms(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!employeeToDelete || deleting) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const targetName = employeeToDelete.nome;
      await onDeleteEmployee(employeeToDelete.id);
      setEmployeeToDelete(null);
      setFeedback(`Funcionário "${targetName}" removido da equipe.`);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Não foi possível excluir este funcionário.');
    } finally {
      setDeleting(false);
    }
  };

  const isTargetMasterAdmin = permTarget?.cargo === 'Administrador / Chefe';
  const permTargetCounts = countEnabledPermissions(draftPerms);

  return (
    <>
      <div className="flex flex-col gap-5 w-full">
        {/* Cabeçalho */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg text-[#F4F7F9]">Funcionários</h1>
            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Gerencie a equipe e defina o que cada colaborador pode acessar no sistema.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#0052CC] hover:bg-[#1A73E8] text-white font-medium font-label text-label-lg transition-colors shrink-0 self-start sm:self-auto"
          >
            <Icon name="person_add" className="text-[20px]" />
            <span>+ Novo funcionário</span>
          </button>
        </header>

        {/* Barra de Filtros */}
        <section
          aria-label="Filtros de funcionários"
          className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <label className="md:col-span-6 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">
              Buscar colaborador
            </span>
            <div className="relative flex items-center">
              <Icon
                name="search"
                className="text-[18px] text-[var(--text-secondary)] absolute left-3 pointer-events-none"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nome, cargo, e-mail ou telefone..."
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
              />
            </div>
          </label>

          <label className="md:col-span-3 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">Cargo</span>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | EmployeeRole)}
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
            >
              <option value="ALL">Todos os cargos</option>
              {EMPLOYEE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label className="md:col-span-3 flex flex-col gap-1">
            <span className="font-label text-label-sm text-[var(--text-secondary)]">Status</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | EmployeeStatus)}
              className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
            >
              <option value="ALL">Todos ({employees.length})</option>
              <option value="Ativo">Ativos ({activeCount})</option>
              <option value="Inativo">Inativos ({employees.length - activeCount})</option>
            </select>
          </label>
        </section>

        {feedback && (
          <div
            role="status"
            className="rounded-lg bg-[#0D2E1A] text-[#2CE62C] px-4 py-3 border border-[#18B818]/40 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <Icon name="check_circle" filled className="text-[20px] shrink-0" />
              <p className="font-body text-body-md">{feedback}</p>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="font-label text-label-md underline shrink-0"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Listagem */}
        <section
          aria-label="Lista de funcionários"
          className="rounded-lg bg-[#0D1E2D] border border-[#1D3549] overflow-hidden"
        >
          {filteredEmployees.length === 0 ? (
            <div className="p-10 text-center flex flex-col items-center gap-2">
              <Icon name="badge" className="text-[36px] text-[var(--text-secondary)]" />
              <p className="font-body text-body-md text-[var(--text-secondary)]">
                Nenhum funcionário encontrado com os filtros atuais.
              </p>
            </div>
          ) : (
            <>
              {/* Tabela Desktop */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1D3549] text-[var(--text-secondary)] bg-[#0A1926]">
                      <th className="py-3 px-4 font-label text-label-sm">Nome</th>
                      <th className="py-3 px-4 font-label text-label-sm">Cargo</th>
                      <th className="py-3 px-4 font-label text-label-sm">Login / E-mail</th>
                      <th className="py-3 px-4 font-label text-label-sm">Status</th>
                      <th className="py-3 px-4 font-label text-label-sm text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1D3549]">
                    {filteredEmployees.map((emp) => {
                      const isCurrentSession = emp.id === currentEmployeeId;
                      const permSummary = countEnabledPermissions(
                        normalizePermissions(emp.permissoes, emp.cargo)
                      );
                      return (
                        <tr key={emp.id} className="hover:bg-[#102537]/70 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-title text-title-sm text-[#F4F7F9]">
                                  {emp.nome}
                                </span>
                                {isCurrentSession && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#0052CC]/25 text-[#93C5FD] border border-[#0052CC]/40 font-label text-[11px]">
                                    Sessão atual
                                  </span>
                                )}
                              </div>
                              <span className="font-body text-label-sm text-[var(--text-secondary)]">
                                {emp.telefone || 'Sem telefone'} · {permSummary.enabled}/
                                {permSummary.total} permissões
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full border font-label text-label-sm whitespace-nowrap ${ROLE_BADGE_CLASSES[emp.cargo]}`}
                            >
                              {emp.cargo}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-label-md text-slate-200">
                            {emp.email}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-label-sm whitespace-nowrap ${
                                emp.status === 'Ativo'
                                  ? 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/40'
                                  : 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/35'
                              }`}
                            >
                              {emp.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openPermissionsModal(emp)}
                                title="Permissões"
                                aria-label={`Permissões de ${emp.nome}`}
                                className="bg-transparent border-0 p-1.5 rounded-md text-amber-400/80 hover:text-amber-300 hover:bg-amber-400/10 transition-colors inline-flex items-center justify-center"
                              >
                                <Icon name="lock" className="text-[18px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(emp)}
                                title="Editar funcionário"
                                aria-label={`Editar ${emp.nome}`}
                                className="bg-transparent border-0 p-1.5 rounded-md text-blue-400/80 hover:text-blue-300 hover:bg-blue-400/10 transition-colors inline-flex items-center justify-center"
                              >
                                <Icon name="edit" className="text-[18px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setEmployeeToDelete(emp);
                                }}
                                title="Excluir funcionário"
                                aria-label={`Excluir ${emp.nome}`}
                                className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 transition-colors inline-flex items-center justify-center"
                              >
                                <Icon name="delete" className="text-[18px]" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Cards Mobile */}
              <div className="lg:hidden divide-y divide-[#1D3549]">
                {filteredEmployees.map((emp) => {
                  const isCurrentSession = emp.id === currentEmployeeId;
                  const permSummary = countEnabledPermissions(
                    normalizePermissions(emp.permissoes, emp.cargo)
                  );
                  return (
                    <article key={emp.id} className="p-4 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="font-title text-title-sm text-[#F4F7F9] truncate">
                              {emp.nome}
                            </h2>
                            {isCurrentSession && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#0052CC]/25 text-[#93C5FD] border border-[#0052CC]/40 font-label text-[11px]">
                                Sessão atual
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-label-sm text-slate-300 break-all">
                            {emp.email}
                          </span>
                          <span className="font-body text-label-sm text-[var(--text-secondary)]">
                            {emp.telefone || 'Sem telefone'} · {permSummary.enabled}/
                            {permSummary.total} permissões
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full border font-label text-[11px] shrink-0 ${
                            emp.status === 'Ativo'
                              ? 'bg-[#0D2E1A] text-[#2CE62C] border-[#18B818]/40'
                              : 'bg-[#3D1216] text-[#FCA5A5] border-[#F87171]/35'
                          }`}
                        >
                          {emp.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1D3549]">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full border font-label text-[11px] ${ROLE_BADGE_CLASSES[emp.cargo]}`}
                        >
                          {emp.cargo}
                        </span>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openPermissionsModal(emp)}
                            title="Permissões"
                            aria-label={`Permissões de ${emp.nome}`}
                            className="bg-transparent border-0 p-1.5 rounded-md text-amber-400/80 hover:text-amber-300 hover:bg-amber-400/10 transition-colors inline-flex items-center justify-center"
                          >
                            <Icon name="lock" className="text-[18px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(emp)}
                            title="Editar funcionário"
                            aria-label={`Editar ${emp.nome}`}
                            className="bg-transparent border-0 p-1.5 rounded-md text-blue-400/80 hover:text-blue-300 hover:bg-blue-400/10 transition-colors inline-flex items-center justify-center"
                          >
                            <Icon name="edit" className="text-[18px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setEmployeeToDelete(emp);
                            }}
                            title="Excluir funcionário"
                            aria-label={`Excluir ${emp.nome}`}
                            className="bg-transparent border-0 p-1.5 rounded-md text-red-400/80 hover:text-red-300 hover:bg-red-500/10 transition-colors inline-flex items-center justify-center"
                          >
                            <Icon name="delete" className="text-[18px]" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Modal: Novo / Editar Funcionário */}
      {formModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="funcionario-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFormModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-2xl max-h-[92vh] overflow-y-auto flex flex-col my-auto">
            <header className="bg-[#112639] px-5 py-4 border-b border-[#1D3549] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-[#0052CC] text-white flex items-center justify-center shrink-0">
                  <Icon name="badge" className="text-[22px]" />
                </div>
                <div className="flex flex-col">
                  <h2
                    id="funcionario-modal-title"
                    className="font-headline text-headline-md text-[#F4F7F9]"
                  >
                    {editingEmployee ? 'Editar Funcionário' : 'Novo Funcionário'}
                  </h2>
                  <span className="font-label text-label-sm text-[#93C5FD]">
                    Cadastro de equipe e credenciais de acesso
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Fechar janela"
                onClick={() => setFormModalOpen(false)}
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <form onSubmit={handleSaveEmployee} className="p-5 flex flex-col gap-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-md bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/40 p-3 flex items-center gap-2"
                >
                  <Icon name="error" className="text-[18px] shrink-0" />
                  <p className="font-body text-label-md">{formError}</p>
                </div>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[#F4F7F9]">Nome completo</span>
                <input
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: João Carlos Silva"
                  className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Cargo</span>
                  <select
                    value={cargo}
                    onChange={(e) => setCargo(e.target.value as EmployeeRole)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  >
                    {EMPLOYEE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">Status</span>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as EmployeeStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  >
                    <option value="Ativo">Ativo</option>
                    <option value="Inativo">Inativo</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">E-mail / Login</span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="colaborador@truckcenterbr101.com.br"
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-[#F4F7F9]">
                    Telefone / WhatsApp
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={15}
                    value={telefone}
                    onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                    placeholder={PHONE_PLACEHOLDER}
                    className="w-full min-h-[42px] px-3 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-body text-body-md focus:border-[#0052CC] focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-[#F4F7F9]">
                  {editingEmployee ? 'Nova senha provisória (opcional)' : 'Senha provisória'}
                </span>
                <div className="relative flex items-center">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required={!editingEmployee}
                    value={senhaProvisoria}
                    onChange={(e) => setSenhaProvisoria(e.target.value)}
                    placeholder={
                      editingEmployee
                        ? 'Deixe em branco para manter a senha atual'
                        : 'Digite uma senha provisória de acesso'
                    }
                    className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-md bg-[#06111A] border border-[#1D3549] text-[#F4F7F9] placeholder:text-[var(--text-secondary)]/70 font-mono text-label-md focus:border-[#0052CC] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 bg-transparent border-0 p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors inline-flex items-center justify-center"
                  >
                    <Icon
                      name={showPassword ? 'visibility_off' : 'visibility'}
                      className="text-[18px]"
                    />
                  </button>
                </div>
                <span className="font-body text-label-sm text-[var(--text-secondary)]">
                  Fluxo de acesso local preparado para integração futura com Supabase Auth.
                </span>
              </label>

              {!editingEmployee && cargo !== 'Administrador / Chefe' && (
                <div className="rounded-md bg-[#06111A] border border-[#1D3549] px-3 py-2.5 flex items-center gap-2 text-[var(--text-secondary)]">
                  <Icon name="info" className="text-[18px] text-[#93C5FD] shrink-0" />
                  <p className="font-body text-label-sm">
                    As permissões iniciais seguirão o perfil padrão de{' '}
                    <strong className="text-[#F4F7F9]">{cargo}</strong>. Você pode personalizá-las no botão de cadeado após salvar.
                  </p>
                </div>
              )}

              <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#18B818] hover:bg-[#1FD01F] text-[#041508] font-medium font-label text-label-lg inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Icon name="save" className="text-[18px]" />
                  <span>{savingForm ? 'Salvando...' : 'Salvar Funcionário'}</span>
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Permissões por Tópicos e Subtópicos */}
      {permTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="permissoes-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto flex items-start justify-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPermTarget(null);
          }}
        >
          <div className="w-full max-w-4xl rounded-lg bg-[#0D1E2D] border border-[#1D3549] shadow-2xl max-h-[92vh] overflow-y-auto flex flex-col my-auto">
            <header className="bg-[#112639] px-5 py-4 border-b border-[#1D3549] flex items-center justify-between gap-3 sticky top-0 z-10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-md bg-[#0E2B52] border border-[#1A73E8]/40 text-[#93C5FD] flex items-center justify-center shrink-0">
                  <Icon name="lock" className="text-[20px]" />
                </div>
                <div className="flex flex-col min-w-0">
                  <h2
                    id="permissoes-modal-title"
                    className="font-headline text-headline-md text-[#F4F7F9] truncate"
                  >
                    Permissões — {permTarget.nome}
                  </h2>
                  <span className="font-label text-label-sm text-[#93C5FD]">
                    {permTarget.cargo} · {permTargetCounts.enabled} de {permTargetCounts.total} acessos liberados
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Fechar janela de permissões"
                onClick={() => setPermTarget(null)}
                className="w-10 h-10 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 flex items-center justify-center transition-colors shrink-0"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </header>

            <div className="p-5 flex flex-col gap-4">
              {isTargetMasterAdmin && (
                <div className="rounded-lg bg-[#0E2B52]/60 border border-[#1A73E8]/40 px-4 py-3 flex items-center gap-2.5 text-[#93C5FD]">
                  <Icon name="admin_panel_settings" className="text-[20px] shrink-0" />
                  <p className="font-body text-label-md">
                    O perfil <strong>Administrador / Chefe</strong> mantém acesso total bloqueado contra remoção acidental para preservar a administração da oficina.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {PERMISSION_TOPICS.map((topic) => (
                  <TopicPermissionCard
                    key={topic.sectionKey}
                    topic={topic}
                    permissions={draftPerms}
                    locked={isTargetMasterAdmin}
                    onToggleTopicAll={handleToggleTopicAll}
                    onToggleItem={handleTogglePermissionItem}
                  />
                ))}
              </div>
            </div>

            <footer className="px-5 py-4 border-t border-[#1D3549] bg-[#0D1E2D] sticky bottom-0 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPermTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingPerms || isTargetMasterAdmin}
                onClick={handleSavePermissions}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#18B818] hover:bg-[#1FD01F] text-[#041508] font-medium font-label text-label-lg inline-flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                <Icon name="save" className="text-[18px]" />
                <span>{savingPerms ? 'Salvando...' : 'Salvar Permissões'}</span>
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Exclusão */}
      {employeeToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-employee-modal-title"
          className="fixed inset-0 z-50 bg-[#040B12]/80 backdrop-blur-sm p-4 flex items-center justify-center overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEmployeeToDelete(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-[#0D1E2D] text-[#F4F7F9] border border-[#1D3549] shadow-xl p-5 flex flex-col gap-4 my-auto">
            <header className="flex items-center gap-2.5 pb-3 border-b border-[#1D3549]">
              <Icon name="warning" className="text-[22px] text-[#FCA5A5]" />
              <h2
                id="delete-employee-modal-title"
                className="font-headline text-headline-md text-[#F4F7F9]"
              >
                Excluir Funcionário
              </h2>
            </header>

            <p className="font-body text-body-md text-[var(--text-secondary)]">
              Deseja remover <strong className="text-[#F4F7F9]">{employeeToDelete.nome}</strong> (
              {employeeToDelete.cargo}) da lista de colaboradores? Essa ação revoga o acesso desta conta ao sistema.
            </p>

            {deleteError && (
              <div
                role="alert"
                className="rounded-md bg-[#3D1216] text-[#FCA5A5] border border-[#F87171]/40 p-3 flex items-center gap-2"
              >
                <Icon name="error" className="text-[18px] shrink-0" />
                <p className="font-body text-label-md">{deleteError}</p>
              </div>
            )}

            <footer className="pt-3 border-t border-[#1D3549] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setEmployeeToDelete(null);
                }}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-transparent border border-white/10 text-slate-200 hover:bg-white/5 hover:border-white/20 font-label text-label-md transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium font-label text-label-lg transition-colors disabled:opacity-60"
              >
                {deleting ? 'Excluindo...' : 'Confirmar Exclusão'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
};
