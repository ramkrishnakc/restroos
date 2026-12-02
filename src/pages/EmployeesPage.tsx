import type { PaginationMeta } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectBranches } from '../store/selectors';

interface EmployeeRow {
  _id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  branchName: string;
  departmentName: string;
  designationTitle: string;
  employmentType: string;
  baseMonthlySalary: number;
  shiftPattern: string;
  status: string;
}

export function EmployeesPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);

  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('fullName');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [modalOpen, setModalOpen] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [departmentName, setDepartmentName] = useState('Front of House Service');
  const [designationTitle, setDesignationTitle] = useState('Server');
  const [baseMonthlySalary, setBaseMonthlySalary] = useState(3400);
  const [branchId, setBranchId] = useState('');

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/organization/employees', {
        params: { page, limit: 10, search: search || undefined, status: statusFilter !== 'All' ? statusFilter : undefined, sortBy, sortOrder, branchId: activeBranchId || undefined },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, search, statusFilter, sortBy, sortOrder, activeBranchId, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/organization/employees', {
      fullName,
      email,
      departmentName,
      designationTitle,
      baseMonthlySalary,
      branchId: branchId || activeBranchId || branches[0]?._id,
    });
    setModalOpen(false);
    setFullName('');
    setEmail('');
    loadData();
  };

  const toggleActive = async (emp: EmployeeRow) => {
    const next = emp.status === 'Active' ? 'On Leave' : 'Active';
    await apiClient.patch(`/organization/employees/${emp._id}`, { status: next });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Directory"
        subtitle="Manage kitchen, barista, bakery, floor, and delivery staff across all tenant branches."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>Onboard Employee</span>
          </button>
        }
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search employee name, code, or department..."
        filterOptions={['All', 'Active', 'On Leave']}
        activeFilter={statusFilter}
        onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          { key: 'employeeCode', label: 'ID', sortable: true, render: (r) => <span className="font-mono text-xs">{r.employeeCode}</span> },
          { key: 'fullName', label: 'Employee', sortable: true, render: (r) => <div><div className="font-medium text-slate-900 dark:text-slate-100">{r.fullName}</div><div className="text-xs text-slate-500">{r.email}</div></div> },
          { key: 'departmentName', label: 'Department & Role', sortable: true, render: (r) => <div><div>{r.designationTitle}</div><div className="text-xs text-slate-500">{r.departmentName} · {r.branchName}</div></div> },
          { key: 'shiftPattern', label: 'Shift', render: (r) => <span className="text-xs">{r.shiftPattern}</span> },
          { key: 'baseMonthlySalary', label: 'Monthly Base', sortable: true, align: 'right', render: (r) => <span className="font-mono">${r.baseMonthlySalary.toLocaleString()}</span> },
          { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
          {
            key: 'actions',
            label: 'Action',
            align: 'right',
            render: (r) => (
              <button type="button" onClick={() => toggleActive(r)} className="text-xs font-medium text-accent hover:underline">
                {r.status === 'Active' ? 'Set On Leave' : 'Set Active'}
              </button>
            ),
          },
        ]}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Onboard Employee">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Work Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input type="text" value={departmentName} onChange={(e) => setDepartmentName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Designation</label>
              <input type="text" value={designationTitle} onChange={(e) => setDesignationTitle(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Assigned Branch</label>
              <select value={branchId || activeBranchId || branches[0]?._id || ''} onChange={(e) => setBranchId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Monthly Base Salary ($)</label>
              <input type="number" min={500} value={baseMonthlySalary} onChange={(e) => setBaseMonthlySalary(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Employee</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
