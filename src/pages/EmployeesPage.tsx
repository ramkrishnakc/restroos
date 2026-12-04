import type { PaginationMeta } from '@restro/shared';
import { Edit3, Plus, UserCircle2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataTable } from '../components/ui/DataTable';
import { ImageUploadField } from '../components/ui/ImageUploadField';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectBranches,
  selectHasPermission,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';
import { DEFAULT_AVATAR } from '../types';

interface EmployeeRow {
  _id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string;
  branchId?: string;
  branchName: string;
  departmentName: string;
  designationTitle: string;
  employmentType: string;
  baseMonthlySalary: number;
  shiftPattern: string;
  status: string;
  avatarUrl?: string;
  bankName?: string;
  bankAccountLast4?: string;
  taxIdPan?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  salaryStructureId?: string;
  salaryStructureName?: string;
}

export function EmployeesPage() {
  const navigate = useNavigate();
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const canWrite = useAppSelector(s => selectHasPermission(s, 'hr:write'));
  const { format: formatMoney, symbol: currencySymbol } = useCurrency();

  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('fullName');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRow | null>(null);
  const [structures, setStructures] = useState<Array<{ _id: string; name: string }>>([]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [departmentName, setDepartmentName] = useState('Front of House Service');
  const [designationTitle, setDesignationTitle] = useState('Server');
  const [employmentType, setEmploymentType] = useState('Full-Time');
  const [baseMonthlySalary, setBaseMonthlySalary] = useState(28000);
  const [branchId, setBranchId] = useState('');
  const [salaryStructureId, setSalaryStructureId] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountLast4, setBankAccountLast4] = useState('');
  const [taxIdPan, setTaxIdPan] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');

  const loadData = async () => {
    setLoading(true);
    await Promise.all([
      apiClient.get('/organization/employees', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          sortBy,
          sortOrder,
          branchId: activeBranchId || undefined,
        },
      }),
      apiClient.get('/organization/payroll/salary-structures', { params: { limit: 100 } }),
    ])
      .then(([empRes, stRes]) => {
        setRows(empRes.data.items ?? []);
        setMeta(empRes.data.meta);
        setStructures(stRes.data.items ?? []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    void loadData();
  }, [page, search, statusFilter, sortBy, sortOrder, activeBranchId, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const openModal = (emp?: EmployeeRow) => {
    if (emp) {
      setEditing(emp);
      setFullName(emp.fullName);
      setEmail(emp.email);
      setPhone(emp.phone || '');
      setAvatarUrl(emp.avatarUrl || '');
      setDepartmentName(emp.departmentName);
      setDesignationTitle(emp.designationTitle);
      setEmploymentType(emp.employmentType || 'Full-Time');
      setBaseMonthlySalary(emp.baseMonthlySalary);
      setBranchId(emp.branchId || activeBranchId || branches[0]?._id || '');
      setSalaryStructureId(emp.salaryStructureId || '');
      setBankName(emp.bankName || '');
      setBankAccountLast4(emp.bankAccountLast4 || '');
      setTaxIdPan(emp.taxIdPan || '');
      setEmergencyContactName(emp.emergencyContactName || '');
      setEmergencyContactPhone(emp.emergencyContactPhone || '');
    } else {
      setEditing(null);
      setFullName('');
      setEmail('');
      setPhone('');
      setAvatarUrl('');
      setDepartmentName('Front of House Service');
      setDesignationTitle('Server');
      setEmploymentType('Full-Time');
      setBaseMonthlySalary(28000);
      setBranchId(activeBranchId || branches[0]?._id || '');
      setSalaryStructureId(structures[0]?._id || '');
      setBankName('');
      setBankAccountLast4('');
      setTaxIdPan('');
      setEmergencyContactName('');
      setEmergencyContactPhone('');
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const payload = {
      fullName,
      email,
      phone,
      avatarUrl,
      departmentName,
      designationTitle,
      employmentType,
      baseMonthlySalary,
      branchId: branchId || activeBranchId || branches[0]?._id,
      salaryStructureId,
      bankName,
      bankAccountLast4,
      taxIdPan,
      emergencyContactName,
      emergencyContactPhone,
    };
    if (editing) {
      await apiClient.patch(`/organization/employees/${editing._id}`, payload);
    } else {
      await apiClient.post('/organization/employees', payload);
    }
    setModalOpen(false);
    void loadData();
  };

  const toggleActive = async (emp: EmployeeRow) => {
    const next = emp.status === 'Active' ? 'On Leave' : 'Active';
    await apiClient.patch(`/organization/employees/${emp._id}`, { status: next });
    void loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Directory"
        subtitle="Manage kitchen, barista, bakery, floor, and delivery staff across all tenant branches."
        actions={
          canWrite ? (
            <button
              type="button"
              onClick={() => openModal()}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Onboard Employee</span>
            </button>
          ) : undefined
        }
      />

      <DataTable
        rows={rows}
        rowKey={r => r._id}
        loading={loading}
        search={search}
        onSearchChange={v => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search employee name, code, or department..."
        filterOptions={['All', 'Active', 'On Leave']}
        activeFilter={statusFilter}
        onFilterChange={v => {
          setStatusFilter(v);
          setPage(1);
        }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          {
            key: 'employeeCode',
            label: 'ID',
            sortable: true,
            render: r => <span className="font-mono text-xs">{r.employeeCode}</span>,
          },
          {
            key: 'fullName',
            label: 'Employee',
            sortable: true,
            render: r => (
              <div className="flex items-center gap-2.5">
                <img
                  src={r.avatarUrl || DEFAULT_AVATAR}
                  alt={r.fullName}
                  className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.fullName}</div>
                  <div className="text-xs text-slate-500">{r.email}</div>
                </div>
              </div>
            ),
          },
          {
            key: 'departmentName',
            label: 'Department & Role',
            sortable: true,
            render: r => (
              <div>
                <div>{r.designationTitle}</div>
                <div className="text-xs text-slate-500">
                  {r.departmentName} · {r.branchName}
                </div>
              </div>
            ),
          },
          {
            key: 'salaryStructureName',
            label: 'Structure & Shift',
            render: r => (
              <div>
                <div className="text-xs font-medium">{r.salaryStructureName || 'Standard'}</div>
                <div className="text-[11px] text-slate-500">{r.shiftPattern}</div>
              </div>
            ),
          },
          {
            key: 'baseMonthlySalary',
            label: 'Monthly Base',
            sortable: true,
            align: 'right',
            render: r => <span className="font-mono">{formatMoney(r.baseMonthlySalary)}</span>,
          },
          {
            key: 'status',
            label: 'Status',
            sortable: true,
            render: r => <span className="text-xs font-medium">{r.status}</span>,
          },
          {
            key: 'actions',
            label: 'Action',
            align: 'right',
            render: r => (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/hr?tab=profile&employeeId=${r._id}`)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <UserCircle2 className="w-3.5 h-3.5" />
                  <span>360°</span>
                </button>
                {canWrite && (
                  <>
                    <button
                      type="button"
                      onClick={() => openModal(r)}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(r)}
                      className="text-xs font-medium text-slate-500 hover:underline"
                    >
                      {r.status === 'Active' ? 'Set Leave' : 'Activate'}
                    </button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.fullName}` : 'Onboard Employee'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <ImageUploadField
            label="Employee Portrait"
            value={avatarUrl}
            onChange={setAvatarUrl}
            endpoint={
              editing?._id
                ? `/organization/upload-image/${editing?._id}`
                : '/organization/upload-image'
            }
            fallbackImage={DEFAULT_AVATAR}
            compact
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="fullName" className="block text-xs font-medium mb-1">
                Full Name
              </label>
              <input
                type="text"
                id="fullName"
                required
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="workEmail" className="block text-xs font-medium mb-1">
                Work Email
              </label>
              <input
                id="workEmail"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="phone" className="block text-xs font-medium mb-1">
                Phone
              </label>
              <input
                type="text"
                id="phone"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="departmentName" className="block text-xs font-medium mb-1">
                Department
              </label>
              <input
                type="text"
                id="departmentName"
                value={departmentName}
                onChange={e => setDepartmentName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="designationTitle" className="block text-xs font-medium mb-1">
                Designation
              </label>
              <input
                type="text"
                id="designationTitle"
                value={designationTitle}
                onChange={e => setDesignationTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="employmentType" className="block text-xs font-medium mb-1">
                Employment Type
              </label>
              <select
                id="employmentType"
                value={employmentType}
                onChange={e => setEmploymentType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Full-Time">Full-Time</option>
                <option value="Part-Time">Part-Time</option>
                <option value="Contract">Contract</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="assignedBranch" className="block text-xs font-medium mb-1">
                Assigned Branch
              </label>
              <select
                id="assignedBranch"
                value={branchId}
                onChange={e => setBranchId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {branches.map(b => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="salaryStructure" className="block text-xs font-medium mb-1">
                Salary Structure
              </label>
              <select
                id="salaryStructure"
                value={salaryStructureId}
                onChange={e => setSalaryStructureId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Default</option>
                {structures.map(s => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="baseMonthlySalary" className="block text-xs font-medium mb-1">
                Monthly Base Salary ({currencySymbol})
              </label>
              <input
                id="baseMonthlySalary"
                type="number"
                min={500}
                value={baseMonthlySalary}
                onChange={e => setBaseMonthlySalary(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="bankName" className="block text-xs font-medium mb-1">
                Bank Name
              </label>
              <input
                id="bankName"
                type="text"
                value={bankName}
                onChange={e => setBankName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="bankAccountLast4" className="block text-xs font-medium mb-1">
                Account Last 4
              </label>
              <input
                id="bankAccountLast4"
                type="text"
                maxLength={8}
                value={bankAccountLast4}
                onChange={e => setBankAccountLast4(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="taxIdPan" className="block text-xs font-medium mb-1">
                PAN / Tax ID
              </label>
              <input
                id="taxIdPan"
                type="text"
                value={taxIdPan}
                onChange={e => setTaxIdPan(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="emergencyContactName" className="block text-xs font-medium mb-1">
                Emergency Contact
              </label>
              <input
                id="emergencyContactName"
                type="text"
                value={emergencyContactName}
                onChange={e => setEmergencyContactName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="emergencyPhone" className="block text-xs font-medium mb-1">
                Emergency Phone
              </label>
              <input
                id="emergencyPhone"
                type="text"
                value={emergencyContactPhone}
                onChange={e => setEmergencyContactPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Employee
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
