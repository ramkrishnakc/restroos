import {
  ALL_BRANCH_ROLES,
  PRIVILEGED_ADMIN_PERMISSIONS,
  RoleKey,
  type PaginationMeta,
  type PermissionCatalogItem,
} from '@restro/shared';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit2,
  KeyRound,
  Lock,
  Plus,
  Search,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant, selectBranches, selectHasPermission } from '../store/selectors';

type OrgTab = 'overview' | 'departments' | 'designations' | 'users' | 'roles' | 'permissions';

interface DeptRow {
  _id: string;
  name: string;
  code: string;
  costCenter: string;
  headName: string;
  status: 'Active' | 'Inactive';
  employeeCount?: number;
  designationCount?: number;
}

interface DesigRow {
  _id: string;
  title: string;
  departmentId?: string;
  departmentName: string;
  level: number;
  status: 'Active' | 'Inactive';
  employeeCount?: number;
}

interface UserRow {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  roleKey: string;
  roleName?: string;
  branchId?: string;
  branchName?: string;
  isActive: boolean;
  lastLoginAt?: string;
  createdAt?: string;
}

interface RoleRow {
  _id: string;
  key: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
  userCount?: number;
  permissionsCount?: number;
}

interface PermissionCatalogRow extends PermissionCatalogItem {
  assignedRoles: Array<{ _id: string; key: string; name: string; isSystem: boolean }>;
  assignedRolesCount: number;
}

interface OrgOverviewData {
  tenant: {
    _id: string;
    name: string;
    slug: string;
    venueType: string;
    status: string;
    currency: string;
    timezone: string;
    subscriptionPlan: string;
    legalName?: string;
  } | null;
  counts: {
    departments: number;
    activeDepartments: number;
    designations: number;
    branches: number;
    openBranches: number;
    users: number;
    activeUsers: number;
    roles: number;
    customRoles: number;
    employees: number;
    permissionsCount: number;
  };
  quotas: {
    maxBranches: number;
    maxUsers: number;
    planName: string;
    subscriptionStatus: string;
  };
  departmentHierarchy: Array<{
    _id: string;
    name: string;
    code: string;
    costCenter: string;
    headName: string;
    status: string;
    employeeCount: number;
    designations: Array<{ _id: string; title: string; level: number; status: string }>;
  }>;
}

function getApiError(err: unknown, fallback: string): string {
  const maybe = err as { response?: { data?: { message?: string | string[] } } };
  const msg = maybe?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export function OrgAccessPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const canWriteHr = useAppSelector((s) => selectHasPermission(s, 'hr:write'));
  const canWriteUsers = useAppSelector((s) => selectHasPermission(s, 'users:write'));
  const canManageRoles = useAppSelector((s) => selectHasPermission(s, 'roles:manage'));

  const [tab, setTab] = useState<OrgTab>('overview');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const [overview, setOverview] = useState<OrgOverviewData | null>(null);
  const [allDepts, setAllDepts] = useState<DeptRow[]>([]);
  const [allRoles, setAllRoles] = useState<RoleRow[]>([]);

  const [depts, setDepts] = useState<DeptRow[]>([]);
  const [desigs, setDesigs] = useState<DesigRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [permCatalogRows, setPermCatalogRows] = useState<PermissionCatalogRow[]>([]);
  const [permModules, setPermModules] = useState<string[]>([]);
  const [catalogMaster, setCatalogMaster] = useState<PermissionCatalogItem[]>([]);
  const [permSummary, setPermSummary] = useState<{ totalPermissions: number; readCount: number; writeCount: number; adminCount: number } | null>(null);

  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [selectedRole, setSelectedRole] = useState<RoleRow | null>(null);

  // Permission Matrix local draft state
  const [matrixRoles, setMatrixRoles] = useState<RoleRow[]>([]);
  const [matrixDrafts, setMatrixDrafts] = useState<Record<string, string[]>>({});
  const [matrixDirtyIds, setMatrixDirtyIds] = useState<Set<string>>(new Set());
  const [matrixModuleFilter, setMatrixModuleFilter] = useState('All');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [matrixSaving, setMatrixSaving] = useState(false);

  // Department Create/Edit modal
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptCostCenter, setDeptCostCenter] = useState('');
  const [deptHeadName, setDeptHeadName] = useState('');
  const [deptStatus, setDeptStatus] = useState<'Active' | 'Inactive'>('Active');

  // Designation Create/Edit modal
  const [desigModalOpen, setDesigModalOpen] = useState(false);
  const [editingDesigId, setEditingDesigId] = useState<string | null>(null);
  const [desigTitle, setDesigTitle] = useState('');
  const [desigDeptId, setDesigDeptId] = useState('');
  const [desigDeptName, setDesigDeptName] = useState('');
  const [desigLevel, setDesigLevel] = useState(2);
  const [desigStatus, setDesigStatus] = useState<'Active' | 'Inactive'>('Active');

  // User Create/Edit modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uRoleKey, setURoleKey] = useState('CASHIER_POS');
  const [uBranchId, setUBranchId] = useState('');
  const [uActive, setUActive] = useState(true);

  // Role Create/Edit modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [rName, setRName] = useState('');
  const [rKey, setRKey] = useState('');
  const [rDesc, setRDesc] = useState('');

  const loadLookups = () => {
    apiClient.get('/organization/departments', { params: { limit: 100 } }).then((res) => {
      setAllDepts(res.data.items ?? []);
    }).catch(() => {});
    apiClient.get('/organization/roles', { params: { limit: 100 } }).then((res) => {
      const items: RoleRow[] = (res.data.items ?? []).filter((r: RoleRow) => r.key !== RoleKey.SUPER_ADMIN);
      setAllRoles(items);
      if (Array.isArray(res.data.permissionCatalog)) {
        setCatalogMaster(res.data.permissionCatalog);
      }
      setMatrixRoles(items);
      const nextDrafts: Record<string, string[]> = {};
      for (const r of items) nextDrafts[r._id] = [...(r.permissions ?? [])];
      setMatrixDrafts(nextDrafts);
      setMatrixDirtyIds(new Set());
    }).catch(() => {});
  };

  const loadData = () => {
    setLoading(true);
    if (tab === 'overview') {
      apiClient
        .get('/organization/overview')
        .then((res) => setOverview(res.data))
        .catch((err) => setBanner({ type: 'error', text: getApiError(err, 'Failed to load organization overview.') }))
        .finally(() => setLoading(false));
    } else if (tab === 'departments') {
      apiClient
        .get('/organization/departments', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy: sortBy || 'name',
            sortOrder,
          },
        })
        .then((res) => {
          setDepts(res.data.items ?? []);
          setMeta(res.data.meta);
        })
        .catch((err) => setBanner({ type: 'error', text: getApiError(err, 'Failed to load departments.') }))
        .finally(() => setLoading(false));
    } else if (tab === 'designations') {
      apiClient
        .get('/organization/designations', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            departmentName: categoryFilter !== 'All' ? categoryFilter : undefined,
            sortBy: sortBy || 'level',
            sortOrder,
          },
        })
        .then((res) => {
          setDesigs(res.data.items ?? []);
          setMeta(res.data.meta);
        })
        .catch((err) => setBanner({ type: 'error', text: getApiError(err, 'Failed to load designations.') }))
        .finally(() => setLoading(false));
    } else if (tab === 'users') {
      apiClient
        .get('/organization/users', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            roleKey: categoryFilter !== 'All' ? categoryFilter : undefined,
            sortBy: sortBy || 'createdAt',
            sortOrder,
          },
        })
        .then((res) => {
          setUsers(res.data.items ?? []);
          setMeta(res.data.meta);
        })
        .catch((err) => setBanner({ type: 'error', text: getApiError(err, 'Failed to load user accounts.') }))
        .finally(() => setLoading(false));
    } else if (tab === 'roles') {
      apiClient
        .get('/organization/roles', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy: sortBy || 'isSystem',
            sortOrder,
          },
        })
        .then((res) => {
          const list: RoleRow[] = (res.data.items ?? []).filter((r: RoleRow) => r.key !== RoleKey.SUPER_ADMIN);
          setRoles(list);
          setMeta(res.data.meta);
          if (Array.isArray(res.data.permissionCatalog)) {
            setCatalogMaster(res.data.permissionCatalog);
          }
          if (selectedRole) {
            const refreshed = list.find((item) => item._id === selectedRole._id) ?? list[0] ?? null;
            setSelectedRole(refreshed);
          } else if (list[0]) {
            setSelectedRole(list[0]);
          }
        })
        .catch((err) => setBanner({ type: 'error', text: getApiError(err, 'Failed to load roles.') }))
        .finally(() => setLoading(false));
    } else if (tab === 'permissions') {
      apiClient
        .get('/organization/permissions', {
          params: {
            page,
            limit: 12,
            search: search || undefined,
            category: categoryFilter !== 'All' ? categoryFilter : undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy: sortBy || 'module',
            sortOrder,
          },
        })
        .then((res) => {
          setPermCatalogRows(res.data.items ?? []);
          setMeta(res.data.meta);
          setPermModules(res.data.modules ?? []);
          setPermSummary(res.data.summary ?? null);
        })
        .catch((err) => setBanner({ type: 'error', text: getApiError(err, 'Failed to load permission catalog.') }))
        .finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadLookups();
  }, [tenant?._id]);

  useEffect(() => {
    loadData();
  }, [tab, page, search, statusFilter, categoryFilter, sortBy, sortOrder, tenant?._id]);

  const switchTab = (next: OrgTab) => {
    setTab(next);
    setPage(1);
    setSearch('');
    setStatusFilter('All');
    setCategoryFilter('All');
    if (next === 'departments') {
      setSortBy('name');
      setSortOrder('asc');
    } else if (next === 'designations') {
      setSortBy('level');
      setSortOrder('desc');
    } else if (next === 'users') {
      setSortBy('createdAt');
      setSortOrder('desc');
    } else if (next === 'roles') {
      setSortBy('isSystem');
      setSortOrder('desc');
    } else if (next === 'permissions') {
      setSortBy('module');
      setSortOrder('asc');
    } else {
      setSortBy('');
    }
  };

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  // Department CRUD
  const openCreateDept = () => {
    setEditingDeptId(null);
    setDeptName('');
    setDeptCode('');
    setDeptCostCenter('');
    setDeptHeadName('');
    setDeptStatus('Active');
    setDeptModalOpen(true);
  };

  const openEditDept = (d: DeptRow) => {
    setEditingDeptId(d._id);
    setDeptName(d.name);
    setDeptCode(d.code);
    setDeptCostCenter(d.costCenter || '');
    setDeptHeadName(d.headName || '');
    setDeptStatus(d.status || 'Active');
    setDeptModalOpen(true);
  };

  const saveDept = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: deptName,
        code: deptCode,
        costCenter: deptCostCenter,
        headName: deptHeadName,
        status: deptStatus,
      };
      if (editingDeptId) {
        await apiClient.patch(`/organization/departments/${editingDeptId}`, payload);
        setBanner({ type: 'success', text: `Department "${deptName}" updated.` });
      } else {
        await apiClient.post('/organization/departments', payload);
        setBanner({ type: 'success', text: `Department "${deptName}" created.` });
      }
      setDeptModalOpen(false);
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save department.') });
    }
  };

  const deleteDept = async (d: DeptRow) => {
    try {
      await apiClient.delete(`/organization/departments/${d._id}`);
      setBanner({ type: 'success', text: `Removed department "${d.name}".` });
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete department.') });
    }
  };

  // Designation CRUD
  const openCreateDesig = () => {
    setEditingDesigId(null);
    setDesigTitle('');
    setDesigDeptId(allDepts[0]?._id ?? '');
    setDesigDeptName(allDepts[0]?.name ?? 'Operations');
    setDesigLevel(2);
    setDesigStatus('Active');
    setDesigModalOpen(true);
  };

  const openEditDesig = (d: DesigRow) => {
    setEditingDesigId(d._id);
    setDesigTitle(d.title);
    const matchedDept = allDepts.find((dp) => dp._id === d.departmentId || dp.name === d.departmentName);
    setDesigDeptId(matchedDept?._id ?? d.departmentId ?? '');
    setDesigDeptName(d.departmentName);
    setDesigLevel(d.level);
    setDesigStatus(d.status || 'Active');
    setDesigModalOpen(true);
  };

  const saveDesig = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        title: desigTitle,
        departmentId: desigDeptId || undefined,
        departmentName: desigDeptName || 'Operations',
        level: desigLevel,
        status: desigStatus,
      };
      if (editingDesigId) {
        await apiClient.patch(`/organization/designations/${editingDesigId}`, payload);
        setBanner({ type: 'success', text: `Designation "${desigTitle}" updated.` });
      } else {
        await apiClient.post('/organization/designations', payload);
        setBanner({ type: 'success', text: `Designation "${desigTitle}" created.` });
      }
      setDesigModalOpen(false);
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save designation.') });
    }
  };

  const deleteDesig = async (d: DesigRow) => {
    try {
      await apiClient.delete(`/organization/designations/${d._id}`);
      setBanner({ type: 'success', text: `Removed designation "${d.title}".` });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete designation.') });
    }
  };

  // User CRUD
  const openCreateUser = () => {
    setEditingUserId(null);
    setUName('');
    setUEmail('');
    setUPhone('');
    setUPassword('');
    const defaultRole =
      allRoles.find(
        (r) =>
          r.key !== RoleKey.SUPER_ADMIN &&
          r.key !== RoleKey.TENANT_OWNER &&
          r.key !== RoleKey.TENANT_ADMIN,
      )?.key ?? 'CASHIER_POS';
    setURoleKey(defaultRole);
    setUBranchId(branches[0]?._id ?? '');
    setUActive(true);
    setUserModalOpen(true);
  };

  const openEditUser = (u: UserRow) => {
    setEditingUserId(u._id);
    setUName(u.name);
    setUEmail(u.email);
    setUPhone(u.phone || '');
    setUPassword('');
    setURoleKey(u.roleKey);
    setUBranchId(u.branchId || (!ALL_BRANCH_ROLES.includes(u.roleKey) ? branches[0]?._id ?? '' : ''));
    setUActive(u.isActive);
    setUserModalOpen(true);
  };

  const saveUser = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editingUserId) {
        await apiClient.patch(`/organization/users/${editingUserId}`, {
          name: uName,
          email: uEmail,
          phone: uPhone,
          roleKey: uRoleKey,
          branchId: uBranchId || '',
          isActive: uActive,
          ...(uPassword.trim().length >= 6 ? { password: uPassword } : {}),
        });
        setBanner({ type: 'success', text: `Updated account for ${uName}.` });
      } else {
        await apiClient.post('/organization/users', {
          name: uName,
          email: uEmail,
          phone: uPhone,
          password: uPassword,
          roleKey: uRoleKey,
          branchId: uBranchId || undefined,
          isActive: uActive,
        });
        setBanner({ type: 'success', text: `Provisioned user account for ${uName}.` });
      }
      setUserModalOpen(false);
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save user account.') });
    }
  };

  const toggleUserActive = async (u: UserRow) => {
    try {
      await apiClient.patch(`/organization/users/${u._id}`, { isActive: !u.isActive });
      setBanner({ type: 'success', text: `${u.name} is now ${!u.isActive ? 'Active' : 'Disabled'}.` });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to toggle user status.') });
    }
  };

  const deleteUser = async (u: UserRow) => {
    try {
      await apiClient.delete(`/organization/users/${u._id}`);
      setBanner({ type: 'success', text: `Deleted user account "${u.name}".` });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete user account.') });
    }
  };

  // RBAC Role CRUD
  const openCreateRole = () => {
    setEditingRoleId(null);
    setRName('');
    setRKey('');
    setRDesc('');
    setRoleModalOpen(true);
  };

  const openEditRole = (r: RoleRow) => {
    setEditingRoleId(r._id);
    setRName(r.name);
    setRKey(r.key);
    setRDesc(r.description || '');
    setRoleModalOpen(true);
  };

  const saveRoleMeta = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editingRoleId) {
        const res = await apiClient.patch(`/organization/roles/${editingRoleId}`, {
          name: rName,
          description: rDesc,
        });
        setSelectedRole(res.data);
        setBanner({ type: 'success', text: `Role "${rName}" updated.` });
      } else {
        const res = await apiClient.post('/organization/roles', {
          name: rName,
          key: rKey || undefined,
          description: rDesc,
          permissions: ['pos:read', 'tables:read'],
        });
        setSelectedRole(res.data);
        setBanner({ type: 'success', text: `Custom role "${rName}" created.` });
      }
      setRoleModalOpen(false);
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save role.') });
    }
  };

  const cloneRole = async (r: RoleRow) => {
    try {
      const res = await apiClient.post(`/organization/roles/${r._id}/clone`, {});
      setSelectedRole(res.data);
      setBanner({ type: 'success', text: `Cloned role "${r.name}" into "${res.data.name}".` });
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to clone role.') });
    }
  };

  const deleteRole = async (r: RoleRow) => {
    try {
      await apiClient.delete(`/organization/roles/${r._id}`);
      if (selectedRole?._id === r._id) setSelectedRole(null);
      setBanner({ type: 'success', text: `Deleted custom role "${r.name}".` });
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete role.') });
    }
  };

  const togglePermission = async (role: RoleRow, perm: string) => {
    try {
      const has = role.permissions.includes(perm);
      const nextPerms = has ? role.permissions.filter((p) => p !== perm) : [...role.permissions, perm];
      const res = await apiClient.patch(`/organization/roles/${role._id}`, { permissions: nextPerms });
      setSelectedRole(res.data);
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to update permission.') });
    }
  };

  const toggleModulePermsForRole = async (role: RoleRow, modulePerms: string[]) => {
    try {
      const allowedModulePerms = role.isSystem
        ? modulePerms
        : modulePerms.filter((p) => !(PRIVILEGED_ADMIN_PERMISSIONS as readonly string[]).includes(p));
      if (allowedModulePerms.length === 0) return;
      const allSelected = allowedModulePerms.every((p) => role.permissions.includes(p));
      const nextPerms = allSelected
        ? role.permissions.filter((p) => !allowedModulePerms.includes(p))
        : Array.from(new Set([...role.permissions, ...allowedModulePerms]));
      const res = await apiClient.patch(`/organization/roles/${role._id}`, { permissions: nextPerms });
      setSelectedRole(res.data);
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to update module permissions.') });
    }
  };

  // Permission Matrix actions
  const toggleMatrixCell = (roleId: string, permKey: string) => {
    setMatrixDrafts((prev) => {
      const current = prev[roleId] ?? [];
      const exists = current.includes(permKey);
      const next = exists ? current.filter((p) => p !== permKey) : [...current, permKey];
      return { ...prev, [roleId]: next };
    });
    setMatrixDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(roleId);
      return next;
    });
  };

  const saveMatrixChanges = async () => {
    if (matrixDirtyIds.size === 0) return;
    setMatrixSaving(true);
    try {
      const updates = Array.from(matrixDirtyIds).map((roleId) => ({
        roleId,
        permissions: matrixDrafts[roleId] ?? [],
      }));
      await apiClient.put('/organization/permissions/matrix', { updates });
      setBanner({ type: 'success', text: `Saved permission matrix changes across ${updates.length} role(s).` });
      loadLookups();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save permission matrix.') });
    } finally {
      setMatrixSaving(false);
    }
  };

  // Group catalogMaster by module
  const catalogByModule = catalogMaster.reduce<Record<string, PermissionCatalogItem[]>>((acc, item) => {
    if (!acc[item.module]) acc[item.module] = [];
    acc[item.module].push(item);
    return acc;
  }, {});

  const filteredMatrixCatalog = catalogMaster.filter((item) => {
    if (matrixModuleFilter !== 'All' && item.module !== matrixModuleFilter) return false;
    if (matrixSearch.trim()) {
      const q = matrixSearch.toLowerCase();
      return item.key.toLowerCase().includes(q) || item.label.toLowerCase().includes(q) || item.module.toLowerCase().includes(q);
    }
    return true;
  });

  const primaryAction = () => {
    if (tab === 'departments' && canWriteHr) {
      return (
        <button type="button" onClick={openCreateDept} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
          <Plus className="w-4 h-4" />
          <span>Add Department</span>
        </button>
      );
    }
    if (tab === 'designations' && canWriteHr) {
      return (
        <button type="button" onClick={openCreateDesig} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
          <Plus className="w-4 h-4" />
          <span>Add Designation</span>
        </button>
      );
    }
    if (tab === 'users' && canWriteUsers) {
      return (
        <button type="button" onClick={openCreateUser} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
          <Plus className="w-4 h-4" />
          <span>Create User</span>
        </button>
      );
    }
    if (tab === 'roles' && canManageRoles) {
      return (
        <button type="button" onClick={openCreateRole} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
          <Plus className="w-4 h-4" />
          <span>Create Role</span>
        </button>
      );
    }
    return undefined;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization, Users, RBAC & Permissions"
        subtitle="Manage organizational hierarchy, departments, designations, staff access accounts, custom RBAC roles, and module permissions."
        actions={primaryAction()}
      />

      {banner && (
        <div
          className={`flex items-center justify-between px-4 py-3 rounded-xl border text-xs font-medium ${
            banner.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {[
          { id: 'overview', label: 'Org Overview' },
          { id: 'departments', label: 'Departments' },
          { id: 'designations', label: 'Designations' },
          { id: 'users', label: 'User Accounts' },
          { id: 'roles', label: 'RBAC Roles' },
          { id: 'permissions', label: 'Permissions & Matrix' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => switchTab(t.id as OrgTab)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === t.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Departments &amp; Grades</span>
                <Building2 className="w-4 h-4 text-accent" />
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">
                {overview?.counts.activeDepartments ?? 0} / {overview?.counts.departments ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500">{overview?.counts.designations ?? 0} designations · {overview?.counts.employees ?? 0} staff</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Licensed User Seats</span>
                <Users className="w-4 h-4 text-accent" />
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">
                {overview?.counts.activeUsers ?? 0} / {overview?.quotas.maxUsers ?? 60}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overview?.counts.users ?? 0} total provisioned · {overview?.quotas.planName ?? 'Growth'}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>RBAC Access Roles</span>
                <Shield className="w-4 h-4 text-accent" />
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">{overview?.counts.roles ?? 0}</div>
              <div className="mt-1 text-xs text-slate-500">{overview?.counts.customRoles ?? 0} custom · {overview?.counts.permissionsCount ?? 44} permissions</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Locations Capacity</span>
                <KeyRound className="w-4 h-4 text-accent" />
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">
                {overview?.counts.openBranches ?? 0} / {overview?.quotas.maxBranches ?? 5}
              </div>
              <div className="mt-1 text-xs text-slate-500">{overview?.counts.branches ?? 0} total branches · {overview?.quotas.subscriptionStatus ?? 'Active'}</div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">Organization Structure &amp; Department Hierarchy</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live mapping across {overview?.tenant?.name || tenant?.name || 'Active Workspace'} ({overview?.tenant?.legalName || 'Registered Entity'}).
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canWriteHr && (
                  <button type="button" onClick={openCreateDept} className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
                    + Department
                  </button>
                )}
                {canWriteUsers && (
                  <button type="button" onClick={openCreateUser} className="btn-accent px-3 py-1.5 text-xs font-medium rounded-lg">
                    + Provision User
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-32 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(overview?.departmentHierarchy ?? []).map((dept) => (
                  <div key={dept._id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-accent">{dept.code}</span>
                          <span className={`text-[11px] font-medium ${dept.status === 'Active' ? 'text-emerald-600' : 'text-slate-400'}`}>{dept.status}</span>
                        </div>
                        <h4 className="text-sm font-semibold mt-0.5">{dept.name}</h4>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Lead: {dept.headName || 'Unassigned'} · Cost Center: {dept.costCenter || 'General'}
                        </div>
                      </div>
                      <span className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md">
                        {dept.employeeCount} staff
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {dept.designations.length === 0 ? (
                        <span className="text-xs text-slate-400">No designations linked yet</span>
                      ) : (
                        dept.designations.map((des) => (
                          <span
                            key={des._id}
                            className="text-[11px] px-2 py-0.5 rounded bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-medium"
                          >
                            {des.title} <span className="font-mono text-slate-400">L{des.level}</span>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <DataTable
          rows={depts}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search departments, codes, heads..."
          filterOptions={['All', 'Active', 'Inactive']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          columns={[
            { key: 'code', label: 'Code', sortable: true, render: (r) => <span className="font-mono text-xs">{r.code}</span> },
            { key: 'name', label: 'Department', sortable: true, render: (r) => <span className="font-medium">{r.name}</span> },
            { key: 'costCenter', label: 'Cost Center', sortable: true, render: (r) => <span className="font-mono text-xs">{r.costCenter || '—'}</span> },
            { key: 'headName', label: 'Department Head', sortable: true, render: (r) => <span>{r.headName || '—'}</span> },
            { key: 'counts', label: 'Headcount / Grades', align: 'right', render: (r) => <span className="font-mono text-xs">{r.employeeCount ?? 0} staff · {r.designationCount ?? 0} roles</span> },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <span className={`text-xs font-medium ${r.status === 'Active' ? 'text-emerald-600' : 'text-slate-400'}`}>
                  {r.status || 'Active'}
                </span>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2">
                  {canWriteHr && (
                    <>
                      <button type="button" onClick={() => openEditDept(r)} className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1">
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button type="button" onClick={() => deleteDept(r)} className="text-xs font-medium text-rose-600 hover:underline inline-flex items-center gap-1">
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'designations' && (
        <DataTable
          rows={desigs}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search designation titles..."
          filterOptions={['All', 'Active', 'Inactive']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          toolbarExtra={
            <select
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="All">All Departments</option>
              {allDepts.map((d) => (
                <option key={d._id} value={d.name}>{d.name}</option>
              ))}
            </select>
          }
          columns={[
            { key: 'title', label: 'Designation Title', sortable: true, render: (r) => <span className="font-medium">{r.title}</span> },
            { key: 'departmentName', label: 'Department', sortable: true, render: (r) => <span>{r.departmentName}</span> },
            { key: 'level', label: 'Grade Level', align: 'right', sortable: true, render: (r) => <span className="font-mono">L{r.level}</span> },
            { key: 'employeeCount', label: 'Assigned Staff', align: 'right', render: (r) => <span className="font-mono text-xs">{r.employeeCount ?? 0}</span> },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <span className={`text-xs font-medium ${r.status === 'Active' ? 'text-emerald-600' : 'text-slate-400'}`}>
                  {r.status || 'Active'}
                </span>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2">
                  {canWriteHr && (
                    <>
                      <button type="button" onClick={() => openEditDesig(r)} className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1">
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button type="button" onClick={() => deleteDesig(r)} className="text-xs font-medium text-rose-600 hover:underline inline-flex items-center gap-1">
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'users' && (
        <DataTable
          rows={users}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search users by name, email, role..."
          filterOptions={['All', 'Active', 'Inactive']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          toolbarExtra={
            <select
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="All">All Roles</option>
              {allRoles.map((r) => (
                <option key={r._id} value={r.key}>{r.name}</option>
              ))}
            </select>
          }
          columns={[
            {
              key: 'name',
              label: 'User',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-slate-500">{r.email}{r.phone ? ` · ${r.phone}` : ''}</div>
                </div>
              ),
            },
            {
              key: 'roleKey',
              label: 'Assigned Role',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.roleName || r.roleKey}</div>
                  <div className="font-mono text-[11px] text-slate-400">{r.roleKey}</div>
                </div>
              ),
            },
            {
              key: 'branchName',
              label: 'Branch Access',
              render: (r) => <span className="text-xs">{r.branchName || 'All Branches'}</span>,
            },
            {
              key: 'isActive',
              label: 'State',
              sortable: true,
              render: (r) => (
                <span className={`text-xs font-medium ${r.isActive ? 'text-emerald-600' : 'text-slate-400'}`}>
                  {r.isActive ? 'Active' : 'Disabled'}
                </span>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) => {
                const isSingleton = r.roleKey === RoleKey.TENANT_OWNER || r.roleKey === RoleKey.TENANT_ADMIN;
                const protectedActive = isSingleton && tenant?.status === 'Active';
                return (
                  <div className="inline-flex items-center gap-2.5">
                    {canWriteUsers && (
                      <>
                        <button type="button" onClick={() => openEditUser(r)} className="text-xs font-medium text-accent hover:underline">
                          Edit
                        </button>
                        {protectedActive ? (
                          <span
                            title="Tenant Owner and Tenant Admin cannot be suspended or removed while the tenant is Active"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400"
                          >
                            <Lock className="w-3 h-3" /> Protected
                          </span>
                        ) : (
                          <>
                            <button type="button" onClick={() => toggleUserActive(r)} className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline">
                              {r.isActive ? 'Suspend' : 'Activate'}
                            </button>
                            <button type="button" onClick={() => deleteUser(r)} className="text-xs font-medium text-rose-600 hover:underline">
                              Delete
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      )}

      {tab === 'roles' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Search roles by name or key..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'System', 'Custom'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => { setStatusFilter(opt); setPage(1); }}
                    className={`px-3 py-1 text-xs font-medium rounded-md ${
                      statusFilter === opt ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={sortBy || 'isSystem'}
                onChange={(e) => { setSortBy(e.target.value); setPage(1); }}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="isSystem">Sort: Type</option>
                <option value="name">Sort: Role Name</option>
                <option value="key">Sort: Role Key</option>
                <option value="permissionsCount">Sort: Permission Count</option>
                <option value="userCount">Sort: Assigned Users</option>
              </select>
              <button
                type="button"
                onClick={() => setSortOrder((p) => (p === 'asc' ? 'desc' : 'asc'))}
                className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-xs inline-flex items-center gap-1"
              >
                {sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
                <span>{sortOrder.toUpperCase()}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {roles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No roles match current filters.</div>
                ) : (
                  roles.map((r) => (
                    <div
                      key={r._id}
                      onClick={() => setSelectedRole(r)}
                      className={`p-4 cursor-pointer transition-colors ${
                        selectedRole?._id === r._id ? 'bg-accent-soft' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-medium text-sm text-slate-900 dark:text-slate-100">{r.name}</div>
                          <div className="text-xs text-slate-500 mt-0.5 font-mono">
                            {r.key} · {r.permissions.length} perms · {r.userCount ?? 0} users
                          </div>
                        </div>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${r.isSystem ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300' : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'}`}>
                          {r.isSystem ? 'System' : 'Custom'}
                        </span>
                      </div>
                      {canManageRoles && (
                        <div className="flex items-center gap-3 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/70">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openEditRole(r); }}
                            className="text-[11px] font-medium text-accent hover:underline inline-flex items-center gap-1"
                          >
                            <Edit2 className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); cloneRole(r); }}
                            className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" /> Clone
                          </button>
                          {!r.isSystem && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); deleteRole(r); }}
                              className="text-[11px] font-medium text-rose-600 hover:underline inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {meta && (
                <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <span>Page {meta.page}/{meta.totalPages} ({meta.total})</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={meta.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="p-1.5 border border-slate-200 dark:border-slate-700 rounded disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={meta.page >= meta.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="p-1.5 border border-slate-200 dark:border-slate-700 rounded disabled:opacity-40"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              {selectedRole ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{selectedRole.name}</h3>
                        <span className="font-mono text-xs text-slate-400">{selectedRole.key}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{selectedRole.description || 'Configure module permissions assigned to this role.'}</p>
                    </div>
                    <div className="text-xs font-mono text-slate-500">
                      {selectedRole.permissions.length} / {catalogMaster.length || 44} active
                    </div>
                  </div>

                  <div className="space-y-5">
                    {Object.entries(catalogByModule).map(([moduleName, perms]) => {
                      const modKeys = perms.map((p) => p.key);
                      const allChecked = modKeys.every((k) => selectedRole.permissions.includes(k));
                      return (
                        <div key={moduleName} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{moduleName}</span>
                            {canManageRoles && (
                              <button
                                type="button"
                                onClick={() => toggleModulePermsForRole(selectedRole, modKeys)}
                                className="text-[11px] font-medium text-accent hover:underline"
                              >
                                {allChecked ? 'Clear Module' : 'Select All'}
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {perms.map((perm) => {
                              const checked = selectedRole.permissions.includes(perm.key);
                              const isPrivileged = (PRIVILEGED_ADMIN_PERMISSIONS as readonly string[]).includes(perm.key);
                              const lockedForCustom = !selectedRole.isSystem && isPrivileged;
                              return (
                                <label
                                  key={perm.key}
                                  className={`flex items-start gap-2.5 p-2.5 border rounded-lg text-xs transition-colors ${
                                    lockedForCustom
                                      ? 'opacity-50 cursor-not-allowed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                                      : checked
                                        ? 'cursor-pointer border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20'
                                        : 'cursor-pointer border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={!canManageRoles || lockedForCustom}
                                    checked={checked}
                                    onChange={() => togglePermission(selectedRole, perm.key)}
                                    className="mt-0.5 rounded border-slate-300"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-900 dark:text-slate-100">{perm.label}</div>
                                    <div className="font-mono text-[10px] text-slate-500">
                                      {perm.key} · {lockedForCustom ? 'Reserved for Owner / Admin' : perm.scope}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-500">Select a role to inspect and configure its granular permissions.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'permissions' && (
        <div className="space-y-6">
          {permSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="text-xs text-slate-500">Total Capabilities</div>
                <div className="text-xl font-semibold font-mono mt-1">{permSummary.totalPermissions}</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="text-xs text-slate-500">Read Scopes</div>
                <div className="text-xl font-semibold font-mono mt-1">{permSummary.readCount}</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="text-xs text-slate-500">Write Scopes</div>
                <div className="text-xl font-semibold font-mono mt-1">{permSummary.writeCount}</div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="text-xs text-slate-500">Admin / Sensitive</div>
                <div className="text-xl font-semibold font-mono mt-1">{permSummary.adminCount}</div>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Interactive Role × Permission Matrix</h3>
                <p className="text-xs text-slate-500">Compare and toggle permissions side-by-side across all workspace roles.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  placeholder="Filter matrix..."
                  className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <select
                  value={matrixModuleFilter}
                  onChange={(e) => setMatrixModuleFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="All">All Modules</option>
                  {permModules.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                {canManageRoles && (
                  <button
                    type="button"
                    disabled={matrixDirtyIds.size === 0 || matrixSaving}
                    onClick={saveMatrixChanges}
                    className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{matrixSaving ? 'Saving...' : `Save Matrix (${matrixDirtyIds.size})`}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 z-10">
                  <tr>
                    <th className="py-2.5 px-4 font-medium text-slate-500 min-w-[240px]">Permission</th>
                    {matrixRoles.map((r) => (
                      <th key={r._id} className="py-2.5 px-3 font-medium text-center text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <div>{r.name}</div>
                        <div className="font-mono text-[10px] text-slate-400">{r.key}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredMatrixCatalog.map((perm) => (
                    <tr key={perm.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{perm.label}</div>
                        <div className="font-mono text-[10px] text-slate-400">{perm.key} · {perm.module}</div>
                      </td>
                      {matrixRoles.map((role) => {
                        const checked = (matrixDrafts[role._id] ?? []).includes(perm.key);
                        const isPrivileged = (PRIVILEGED_ADMIN_PERMISSIONS as readonly string[]).includes(perm.key);
                        const lockedForCustom = !role.isSystem && isPrivileged;
                        return (
                          <td key={`${perm.key}-${role._id}`} className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={!canManageRoles || lockedForCustom}
                              title={lockedForCustom ? 'Reserved for Owner / Admin roles' : undefined}
                              checked={checked}
                              onChange={() => toggleMatrixCell(role._id, perm.key)}
                              className="rounded border-slate-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <DataTable
            rows={permCatalogRows}
            rowKey={(r) => r.key}
            loading={loading}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPage(1); }}
            searchPlaceholder="Search permission keys, labels, descriptions..."
            filterOptions={['All', 'read', 'write', 'admin']}
            activeFilter={statusFilter}
            onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            toolbarExtra={
              <select
                value={categoryFilter}
                onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Modules</option>
                {permModules.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            }
            columns={[
              {
                key: 'key',
                label: 'Permission Key',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="font-mono text-xs font-semibold">{r.key}</div>
                    <div className="text-[11px] text-slate-500">{r.label}</div>
                  </div>
                ),
              },
              { key: 'module', label: 'Module', sortable: true, render: (r) => <span className="text-xs font-medium">{r.module}</span> },
              {
                key: 'scope',
                label: 'Scope',
                sortable: true,
                render: (r) => (
                  <span className={`font-mono text-[11px] uppercase font-semibold ${r.scope === 'admin' ? 'text-amber-600' : r.scope === 'write' ? 'text-blue-600' : 'text-slate-500'}`}>
                    {r.scope}
                  </span>
                ),
              },
              { key: 'label', label: 'Description', sortable: true, render: (r) => <span className="text-xs text-slate-500">{r.description}</span> },
              {
                key: 'assignedRolesCount',
                label: 'Assigned Roles',
                align: 'right',
                sortable: true,
                render: (r) => (
                  <div className="text-right">
                    <div className="font-mono text-xs font-semibold">{r.assignedRolesCount} roles</div>
                    <div className="text-[10px] text-slate-400 truncate max-w-[180px]">
                      {r.assignedRoles.map((ar) => ar.name).join(', ') || 'Unassigned'}
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* Department Modal */}
      <Modal isOpen={deptModalOpen} onClose={() => setDeptModalOpen(false)} title={editingDeptId ? 'Edit Department' : 'Add Department'}>
        <form onSubmit={saveDept} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Department Name</label>
            <input type="text" required value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="Pastry & Bakery" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Code</label>
              <input type="text" value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="DEP-PAS" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Cost Center</label>
              <input type="text" value={deptCostCenter} onChange={(e) => setDeptCostCenter(e.target.value)} placeholder="CC-104" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Department Lead</label>
              <input type="text" value={deptHeadName} onChange={(e) => setDeptHeadName(e.target.value)} placeholder="Chef Elena" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select value={deptStatus} onChange={(e) => setDeptStatus(e.target.value as 'Active' | 'Inactive')} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDeptModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Department</button>
          </div>
        </form>
      </Modal>

      {/* Designation Modal */}
      <Modal isOpen={desigModalOpen} onClose={() => setDesigModalOpen(false)} title={editingDesigId ? 'Edit Designation' : 'Add Designation'}>
        <form onSubmit={saveDesig} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Designation Title</label>
            <input type="text" required value={desigTitle} onChange={(e) => setDesigTitle(e.target.value)} placeholder="Head Sommelier" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <select
                value={desigDeptId}
                onChange={(e) => {
                  const id = e.target.value;
                  setDesigDeptId(id);
                  const found = allDepts.find((d) => d._id === id);
                  if (found) setDesigDeptName(found.name);
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Select department...</option>
                {allDepts.map((d) => (
                  <option key={d._id} value={d._id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Grade Level (1-10)</label>
              <input type="number" min={1} max={10} value={desigLevel} onChange={(e) => setDesigLevel(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Status</label>
            <select value={desigStatus} onChange={(e) => setDesigStatus(e.target.value as 'Active' | 'Inactive')} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDesigModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Designation</button>
          </div>
        </form>
      </Modal>

      {/* User Modal */}
      <Modal isOpen={userModalOpen} onClose={() => setUserModalOpen(false)} title={editingUserId ? 'Edit User Account' : 'Create User Account'}>
        <form onSubmit={saveUser} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input type="text" required value={uName} onChange={(e) => setUName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input type="email" required value={uEmail} onChange={(e) => setUEmail(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">{editingUserId ? 'Reset Password (optional)' : 'Password (min 6 chars)'}</label>
              <input type="password" required={!editingUserId} minLength={6} value={uPassword} onChange={(e) => setUPassword(e.target.value)} placeholder={editingUserId ? 'Leave blank to keep current' : ''} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input type="text" value={uPhone} onChange={(e) => setUPhone(e.target.value)} placeholder="+977-980..." className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Assigned Role</label>
              <select
                value={uRoleKey}
                disabled={Boolean(editingUserId && (uRoleKey === RoleKey.TENANT_OWNER || uRoleKey === RoleKey.TENANT_ADMIN))}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  setURoleKey(nextRole);
                  if (!ALL_BRANCH_ROLES.includes(nextRole) && !uBranchId && branches[0]?._id) {
                    setUBranchId(branches[0]._id);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-60"
              >
                {allRoles
                  .filter((r) => {
                    if (r.key === RoleKey.SUPER_ADMIN) return false;
                    if (!editingUserId && (r.key === RoleKey.TENANT_OWNER || r.key === RoleKey.TENANT_ADMIN)) {
                      return false;
                    }
                    return true;
                  })
                  .map((r) => (
                    <option key={r._id} value={r.key}>
                      {r.name} ({r.key})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Primary Branch {!ALL_BRANCH_ROLES.includes(uRoleKey) && <span className="text-rose-500">*</span>}
              </label>
              <select
                value={uBranchId}
                required={!ALL_BRANCH_ROLES.includes(uRoleKey)}
                onChange={(e) => setUBranchId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {ALL_BRANCH_ROLES.includes(uRoleKey) && <option value="">All Branches</option>}
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          </div>
          {!(editingUserId && (uRoleKey === RoleKey.TENANT_OWNER || uRoleKey === RoleKey.TENANT_ADMIN) && tenant?.status === 'Active') && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={uActive} onChange={(e) => setUActive(e.target.checked)} className="rounded" />
              <span>Account Active (can sign in to workspace)</span>
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUserModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save User</button>
          </div>
        </form>
      </Modal>

      {/* Role Modal */}
      <Modal isOpen={roleModalOpen} onClose={() => setRoleModalOpen(false)} title={editingRoleId ? 'Edit Role Details' : 'Create Custom RBAC Role'}>
        <form onSubmit={saveRoleMeta} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Role Name</label>
            <input type="text" required value={rName} onChange={(e) => setRName(e.target.value)} placeholder="Sommelier & Cellar Lead" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          {!editingRoleId && (
            <div>
              <label className="block text-xs font-medium mb-1">Role Key (optional, auto-generated if empty)</label>
              <input type="text" value={rKey} onChange={(e) => setRKey(e.target.value.toUpperCase())} placeholder="SOMMELIER_LEAD" className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea rows={2} value={rDesc} onChange={(e) => setRDesc(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRoleModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Role</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
