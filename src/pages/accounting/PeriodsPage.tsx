import { Lock, Plus, Unlock } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { apiClient } from '../../services/api';
import { useAppSelector } from '../../store';
import { selectActiveTenant, selectAuthUser } from '../../store/selectors';
import { AccountingNav } from './AccountingNav';

interface PeriodItem {
  _id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'Open' | 'Soft-Closed' | 'Locked';
  closedBy?: string;
  notes?: string;
  postedCount?: number;
  draftCount?: number;
  totalVolume?: number;
  journalStats?: { total: number; posted: number; draft: number; volume?: number };
}

export function PeriodsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const user = useAppSelector(selectAuthUser);
  const canManage =
    user?.permissions?.includes('periods:manage') ||
    user?.permissions?.includes('platform:manage');

  const [periods, setPeriods] = useState<PeriodItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [code, setCode] = useState('2027-02');
  const [name, setName] = useState('February 2027');
  const [startDate, setStartDate] = useState('2027-02-01');
  const [endDate, setEndDate] = useState('2027-02-28');
  const [notes, setNotes] = useState('');

  const loadPeriods = () => {
    setLoading(true);
    apiClient
      .get('/finance/accounting/periods')
      .then((res) => setPeriods(res.data.items ?? []))
      .catch((err) =>
        setErrorMsg(err?.response?.data?.message || 'Unable to load fiscal periods.')
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPeriods();
  }, [tenant?._id]);

  const createPeriod = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (startDate > endDate) {
      setErrorMsg('Start date must precede end date.');
      return;
    }
    try {
      await apiClient.post('/finance/accounting/periods', {
        code,
        name,
        startDate,
        endDate,
        notes,
      });
      setModalOpen(false);
      setNotes('');
      loadPeriods();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to create fiscal period.');
    }
  };

  const changeStatus = async (id: string, status: 'Open' | 'Soft-Closed' | 'Locked') => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/finance/accounting/periods/${id}/status`, { status });
      loadPeriods();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not update period status.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fiscal Periods & Closing Controls"
        subtitle="Control Open, Soft-Closed, and Locked accounting windows to safeguard finalized financial statements."
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setModalOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Open New Period</span>
            </button>
          ) : undefined
        }
      />

      <AccountingNav />

      {errorMsg && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {errorMsg}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 font-medium">Period Code</th>
                <th className="py-2.5 px-4 font-medium">Name</th>
                <th className="py-2.5 px-4 font-medium">Date Range</th>
                <th className="py-2.5 px-4 font-medium">Ledger Activity</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                {canManage && <th className="py-2.5 px-4 font-medium text-right">Controls</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Loading fiscal periods...
                  </td>
                </tr>
              ) : periods.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No fiscal periods configured.
                  </td>
                </tr>
              ) : (
                periods.map((p) => {
                  const posted = p.journalStats?.posted ?? p.postedCount ?? 0;
                  const draft = p.journalStats?.draft ?? p.draftCount ?? 0;
                  return (
                  <tr key={p._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold">{p.code}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                      {p.notes && <div className="text-[11px] text-slate-500">{p.notes}</div>}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {p.startDate} to {p.endDate}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 font-mono">
                      {posted} posted · {draft} drafts
                    </td>
                    <td className="py-2.5 px-4 font-medium">
                      <span
                        className={
                          p.status === 'Open'
                            ? 'text-emerald-600'
                            : p.status === 'Soft-Closed'
                              ? 'text-amber-600'
                              : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {p.status}
                        {p.closedBy && p.status !== 'Open' ? ` · ${p.closedBy}` : ''}
                      </span>
                    </td>
                    {canManage && (
                      <td className="py-2.5 px-4 text-right space-x-3">
                        {p.status === 'Open' && (
                          <>
                            <button
                              type="button"
                              onClick={() => changeStatus(p._id, 'Soft-Closed')}
                              className="text-amber-600 hover:underline font-medium"
                            >
                              Soft-Close
                            </button>
                            <button
                              type="button"
                              onClick={() => changeStatus(p._id, 'Locked')}
                              className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:underline font-medium"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Lock</span>
                            </button>
                          </>
                        )}
                        {p.status === 'Soft-Closed' && (
                          <>
                            <button
                              type="button"
                              onClick={() => changeStatus(p._id, 'Open')}
                              className="text-emerald-600 hover:underline font-medium"
                            >
                              Reopen
                            </button>
                            <button
                              type="button"
                              onClick={() => changeStatus(p._id, 'Locked')}
                              className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:underline font-medium"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Lock</span>
                            </button>
                          </>
                        )}
                        {p.status === 'Locked' && (
                          <button
                            type="button"
                            onClick={() => changeStatus(p._id, 'Soft-Closed')}
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-accent hover:underline"
                          >
                            <Unlock className="w-3 h-3" />
                            <span>Unlock to Soft-Closed</span>
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Create Fiscal Period">
        <form onSubmit={createPeriod} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Period Code</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="2027-02"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Period Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="February 2027"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">End Date</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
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
              Create Period
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
