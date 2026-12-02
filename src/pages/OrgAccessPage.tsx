import type { PaginationMeta } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant, selectBranches } from '../store/selectors';

interface DeptRow { _id: string; name: string; code: string; costCenter: string; headName: string; }
interface DesigRow { _id: string; title: string; departmentName: string; level: number; }
interface UserRow { _id: string; name: string; email: string; roleKey: string; isActive: boolean; }
interface RoleRow { _id: string; key: string; name: string; description: string; permissions: string[]; isSystem: boolean; }

export function OrgAccessPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const [tab, setTab] = useState<'departments' | 'designations' | 'users' | 'roles'>('departments');

  const [depts, setDepts] = useState<DeptRow[]>([]);
  const [desigs, setDesigs] = useState<DesigRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [availablePerms, setAvailablePerms] = useState<string[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [field1, setField1] = useState('');
  const [field2, setField2] = useState('');
  const [field3, setField3] = useState('');
  const [field4, setField4] = useState('');
  const [selectedRole, setSelectedRole] = useState<RoleRow | null>(null);

  const loadData = () => {
    setLoading(true);
    if (tab === 'departments') {
      apiClient.get('/organization/departments', { params: { page, limit: 10, search: search || undefined } }).then((res) => {
        setDepts(res.data.items ?? []);
        setMeta(res.data.meta);
      }).finally(() => setLoading(false));
    } else if (tab === 'designations') {
      apiClient.get('/organization/designations', { params: { page, limit: 10, search: search || undefined } }).then((res) => {
        setDesigs(res.data.items ?? []);
        setMeta(res.data.meta);
      }).finally(() => setLoading(false));
    } else if (tab === 'users') {
      apiClient.get('/organization/users', { params: { page, limit: 10, search: search || undefined } }).then((res) => {
        setUsers(res.data.items ?? []);
        setMeta(res.data.meta);
      }).finally(() => setLoading(false));
    } else {
      apiClient.get('/organization/roles').then((res) => {
        const list = res.data.items ?? [];
        setRoles(list);
        setAvailablePerms(res.data.availablePermissions ?? []);
        if (!selectedRole && list[0]) setSelectedRole(list[0]);
      }).finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadData();
  }, [tab, page, search, tenant?._id]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (tab === 'departments') {
      await apiClient.post('/organization/departments', { name: field1, code: field2, headName: field3, costCenter: field4 });
    } else if (tab === 'designations') {
      await apiClient.post('/organization/designations', { title: field1, departmentName: field2 || 'Operations', level: Number(field3) || 2 });
    } else if (tab === 'users') {
      await apiClient.post('/organization/users', {
        name: field1,
        email: field2,
        password: field3,
        roleKey: field4 || 'CASHIER_POS',
        branchId: branches[0]?._id,
      });
    } else if (tab === 'roles') {
      await apiClient.post('/organization/roles', {
        name: field1,
        description: field2,
        permissions: ['pos:read', 'tables:read'],
      });
    }
    setModalOpen(false);
    setField1('');
    setField2('');
    setField3('');
    setField4('');
    loadData();
  };

  const togglePermission = async (role: RoleRow, perm: string) => {
    const has = role.permissions.includes(perm);
    const nextPerms = has ? role.permissions.filter((p) => p !== perm) : [...role.permissions, perm];
    const res = await apiClient.patch(`/organization/roles/${role._id}`, { permissions: nextPerms });
    setSelectedRole(res.data);
    loadData();
  };

  const toggleUserActive = async (u: UserRow) => {
    await apiClient.patch(`/organization/users/${u._id}`, { isActive: !u.isActive });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization, Users & RBAC Access"
        subtitle="Configure departments, designations, staff login accounts, and granular role-based permissions."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>
              {tab === 'departments' ? 'Add Department' : tab === 'designations' ? 'Add Designation' : tab === 'users' ? 'Create User' : 'Create Role'}
            </span>
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {[
          { id: 'departments', label: 'Departments' },
          { id: 'designations', label: 'Designations' },
          { id: 'users', label: 'User Accounts' },
          { id: 'roles', label: 'Roles & Permissions' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => { setTab(t.id as typeof tab); setPage(1); setSearch(''); }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === t.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'departments' && (
        <DataTable
          rows={depts}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          meta={meta}
          onPageChange={setPage}
          columns={[
            { key: 'code', label: 'Code', render: (r) => <span className="font-mono text-xs">{r.code}</span> },
            { key: 'name', label: 'Department', render: (r) => <span className="font-medium">{r.name}</span> },
            { key: 'costCenter', label: 'Cost Center', render: (r) => <span className="font-mono text-xs">{r.costCenter || '—'}</span> },
            { key: 'headName', label: 'Lead', render: (r) => <span>{r.headName || '—'}</span> },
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
          meta={meta}
          onPageChange={setPage}
          columns={[
            { key: 'title', label: 'Designation Title', render: (r) => <span className="font-medium">{r.title}</span> },
            { key: 'departmentName', label: 'Department', render: (r) => <span>{r.departmentName}</span> },
            { key: 'level', label: 'Grade Level', align: 'right', render: (r) => <span className="font-mono">L{r.level}</span> },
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
          meta={meta}
          onPageChange={setPage}
          columns={[
            { key: 'name', label: 'User', render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.email}</div></div> },
            { key: 'roleKey', label: 'Assigned Role', render: (r) => <span className="font-mono text-xs">{r.roleKey}</span> },
            { key: 'isActive', label: 'State', render: (r) => <span className={`text-xs font-medium ${r.isActive ? 'text-emerald-600' : 'text-slate-400'}`}>{r.isActive ? 'Active' : 'Disabled'}</span> },
            {
              key: 'actions',
              label: 'Access',
              align: 'right',
              render: (r) => (
                <button type="button" onClick={() => toggleUserActive(r)} className="text-xs font-medium text-accent hover:underline">
                  {r.isActive ? 'Suspend' : 'Reactivate'}
                </button>
              ),
            },
          ]}
        />
      )}

      {tab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
            {roles.map((r) => (
              <button
                key={r._id}
                type="button"
                onClick={() => setSelectedRole(r)}
                className={`w-full text-left p-4 transition-colors ${
                  selectedRole?._id === r._id ? 'bg-accent-soft' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="font-medium text-sm text-slate-900 dark:text-slate-100">{r.name}</div>
                <div className="text-xs text-slate-500 mt-0.5">{r.permissions.length} permissions · {r.key}</div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            {selectedRole ? (
              <>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{selectedRole.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{selectedRole.description}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-2">
                  {availablePerms.map((perm) => {
                    const checked = selectedRole.permissions.includes(perm);
                    return (
                      <label
                        key={perm}
                        className="flex items-center gap-2 p-2.5 border border-slate-200 dark:border-slate-800 rounded-lg text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermission(selectedRole, perm)}
                          className="rounded border-slate-300"
                        />
                        <span className="font-mono text-[11px]">{perm}</span>
                      </label>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">Select a role to configure permissions.</p>
            )}
          </div>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={tab === 'departments' ? 'Add Department' : tab === 'designations' ? 'Add Designation' : tab === 'users' ? 'Create User Login' : 'Create Custom Role'}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {tab === 'departments' && (
            <>
              <div><label className="block text-xs font-medium mb-1">Department Name</label><input type="text" required value={field1} onChange={(e) => setField1(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs font-medium mb-1">Code</label><input type="text" value={field2} onChange={(e) => setField2(e.target.value)} placeholder="DEP-SOM" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
                <div><label className="block text-xs font-medium mb-1">Head Name</label><input type="text" value={field3} onChange={(e) => setField3(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
              </div>
            </>
          )}
          {tab === 'designations' && (
            <>
              <div><label className="block text-xs font-medium mb-1">Designation Title</label><input type="text" required value={field1} onChange={(e) => setField1(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs font-medium mb-1">Department</label><input type="text" value={field2} onChange={(e) => setField2(e.target.value)} placeholder="Culinary & Hot Line" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
                <div><label className="block text-xs font-medium mb-1">Grade Level (1-10)</label><input type="number" min={1} max={10} value={field3} onChange={(e) => setField3(e.target.value)} placeholder="3" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
              </div>
            </>
          )}
          {tab === 'users' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs font-medium mb-1">Full Name</label><input type="text" required value={field1} onChange={(e) => setField1(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
                <div><label className="block text-xs font-medium mb-1">Email</label><input type="email" required value={field2} onChange={(e) => setField2(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs font-medium mb-1">Password (min 6 chars)</label><input type="password" required minLength={6} value={field3} onChange={(e) => setField3(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
                <div>
                  <label className="block text-xs font-medium mb-1">Role</label>
                  <select value={field4 || 'CASHIER_POS'} onChange={(e) => setField4(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                    <option value="TENANT_OWNER">Hospitality Owner</option>
                    <option value="GENERAL_MANAGER">General Manager</option>
                    <option value="CHEF_KITCHEN">Executive Chef / KDS</option>
                    <option value="CASHIER_POS">Cashier & POS</option>
                    <option value="HR_PAYROLL">HR & Payroll</option>
                    <option value="DELIVERY_LEAD">Delivery Dispatcher</option>
                  </select>
                </div>
              </div>
            </>
          )}
          {tab === 'roles' && (
            <>
              <div><label className="block text-xs font-medium mb-1">Role Name</label><input type="text" required value={field1} onChange={(e) => setField1(e.target.value)} placeholder="Sommelier & Cellar Lead" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
              <div><label className="block text-xs font-medium mb-1">Description</label><input type="text" value={field2} onChange={(e) => setField2(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
