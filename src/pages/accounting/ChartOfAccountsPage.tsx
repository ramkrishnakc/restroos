import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { apiClient } from '../../services/api';
import { useAppSelector } from '../../store';
import { selectActiveTenant, selectAuthUser } from '../../store/selectors';
import { useCurrency } from '../../utils/currency';
import { AccountingNav } from './AccountingNav';

interface CoaAccount {
  _id: string;
  code: string;
  name: string;
  accountType: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
  subtype?: string;
  normalBalance?: 'Debit' | 'Credit';
  description?: string;
  balance: number;
  status: string;
  isSystem?: boolean;
}

export function ChartOfAccountsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const user = useAppSelector(selectAuthUser);
  const { format, symbol } = useCurrency();
  const canWrite =
    user?.permissions?.includes('accounting:write') ||
    user?.permissions?.includes('platform:manage');

  const [accounts, setAccounts] = useState<CoaAccount[]>([]);
  const [trialBalance, setTrialBalance] = useState({ totalDebits: 0, totalCredits: 0, difference: 0 });
  const [typeFilter, setTypeFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CoaAccount | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense'>('Asset');
  const [subtype, setSubtype] = useState('');
  const [description, setDescription] = useState('');
  const [balance, setBalance] = useState(0);

  const loadCoa = () => {
    setLoading(true);
    apiClient
      .get('/finance/accounting/coa', {
        params: {
          accountType: typeFilter !== 'All' ? typeFilter : undefined,
          search: search || undefined,
        },
      })
      .then((res) => {
        setAccounts(res.data.items ?? []);
        setTrialBalance(res.data.trialBalance ?? { totalDebits: 0, totalCredits: 0, difference: 0 });
      })
      .catch((err) =>
        setErrorMsg(err?.response?.data?.message || 'Unable to load Chart of Accounts.')
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCoa();
  }, [typeFilter, search, tenant?._id]);

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setName('');
    setAccountType('Expense');
    setSubtype('');
    setDescription('');
    setBalance(0);
    setErrorMsg('');
    setModalOpen(true);
  };

  const openEdit = (acc: CoaAccount) => {
    setEditing(acc);
    setCode(acc.code);
    setName(acc.name);
    setAccountType(acc.accountType);
    setSubtype(acc.subtype ?? '');
    setDescription(acc.description ?? '');
    setBalance(acc.balance);
    setErrorMsg('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      if (editing) {
        await apiClient.patch(`/finance/accounting/coa/${editing._id}`, {
          name,
          subtype,
          description,
        });
      } else {
        await apiClient.post('/finance/accounting/coa', {
          code,
          name,
          accountType,
          subtype,
          description,
          balance,
        });
      }
      setModalOpen(false);
      loadCoa();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to save GL account.');
    }
  };

  const toggleStatus = async (acc: CoaAccount) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/finance/accounting/coa/${acc._id}`, {
        status: acc.status === 'Active' ? 'Inactive' : 'Active',
      });
      loadCoa();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not update account status.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chart of Accounts"
        subtitle="Manage Assets, Liabilities, Equity, Revenue, and Expense GL accounts with live trial balance parity."
        actions={
          canWrite ? (
            <button
              type="button"
              onClick={openCreate}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Add GL Account</span>
            </button>
          ) : undefined
        }
      />

      <AccountingNav />

      {errorMsg && !modalOpen && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-1">
          {['All', 'Asset', 'Liability', 'Equity', 'Revenue', 'Expense'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                typeFilter === t
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code or account..."
            className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            Dr {format(trialBalance.totalDebits)} · Cr {format(trialBalance.totalCredits)}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 font-medium">Code</th>
                <th className="py-2.5 px-4 font-medium">Account Name</th>
                <th className="py-2.5 px-4 font-medium">Class &amp; Subtype</th>
                <th className="py-2.5 px-4 font-medium">Normal</th>
                <th className="py-2.5 px-4 font-medium text-right">Balance</th>
                <th className="py-2.5 px-4 font-medium text-right">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading Chart of Accounts...
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No accounts match your filter.
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => (
                  <tr key={acc._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold">{acc.code}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{acc.name}</div>
                      {acc.description && (
                        <div className="text-[11px] text-slate-500">{acc.description}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {acc.accountType}
                      {acc.subtype ? ` · ${acc.subtype}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500">{acc.normalBalance || 'Debit'}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {format(acc.balance)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <span
                        className={
                          acc.status === 'Active' ? 'text-emerald-600 font-medium' : 'text-slate-400'
                        }
                      >
                        {acc.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-3">
                      <Link
                        to={`/accounting/ledgers?accountCode=${encodeURIComponent(acc.code)}`}
                        className="text-slate-600 dark:text-slate-300 hover:underline"
                      >
                        Ledger
                      </Link>
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(acc)}
                            className="text-accent hover:underline font-medium"
                          >
                            Edit
                          </button>
                          {!acc.isSystem && (
                            <button
                              type="button"
                              onClick={() => toggleStatus(acc)}
                              className="text-slate-500 hover:underline"
                            >
                              {acc.status === 'Active' ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Account ${editing.code}` : 'New Chart of Accounts Entry'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Account Code</label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="5500"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Account Type</label>
              <select
                disabled={Boolean(editing)}
                value={accountType}
                onChange={(e) =>
                  setAccountType(e.target.value as CoaAccount['accountType'])
                }
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-60"
              >
                <option value="Asset">Asset</option>
                <option value="Liability">Liability</option>
                <option value="Equity">Equity</option>
                <option value="Revenue">Revenue</option>
                <option value="Expense">Expense</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Account Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Equipment Maintenance & Kitchen Repairs"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Subtype</label>
              <input
                type="text"
                value={subtype}
                onChange={(e) => setSubtype(e.target.value)}
                placeholder="Operating Expense"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            {!editing && (
              <div>
                <label className="block text-xs font-medium mb-1">Opening Balance ({symbol})</label>
                <input
                  type="number"
                  step="0.01"
                  value={balance}
                  onChange={(e) => setBalance(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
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
              {editing ? 'Save Changes' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
