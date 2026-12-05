import type { PaginationMeta } from '@restro/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { apiClient } from '../../services/api';
import { useAppSelector } from '../../store';
import { selectActiveTenant, selectAuthUser } from '../../store/selectors';
import { useCurrency } from '../../utils/currency';
import { AccountingNav } from './AccountingNav';

interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description?: string;
}

interface JournalRow {
  _id: string;
  entryNumber: string;
  entryDate: string;
  periodCode: string;
  referenceType: string;
  referenceNumber: string;
  memo: string;
  totalDebit: number;
  totalCredit: number;
  status: 'Draft' | 'Posted' | 'Reversed';
  postedBy: string;
  lines: JournalLine[];
}

interface CoaOption {
  _id: string;
  code: string;
  name: string;
  accountType: string;
}

export function JournalsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const user = useAppSelector(selectAuthUser);
  const { format } = useCurrency();
  const canWrite =
    user?.permissions?.includes('accounting:write') ||
    user?.permissions?.includes('platform:manage');

  const [rows, setRows] = useState<JournalRow[]>([]);
  const [accounts, setAccounts] = useState<CoaOption[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('entryDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [errorMsg, setErrorMsg] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewTarget, setViewTarget] = useState<JournalRow | null>(null);
  const [entryDate, setEntryDate] = useState('2026-12-05');
  const [periodCode, setPeriodCode] = useState('2026-12');
  const [referenceType, setReferenceType] = useState('Manual');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [memo, setMemo] = useState('');
  const [postImmediately, setPostImmediately] = useState(true);
  const [lines, setLines] = useState<Array<{ accountCode: string; debit: number; credit: number; description: string }>>([
    { accountCode: '5000', debit: 250, credit: 0, description: 'Kitchen consumables adjustment' },
    { accountCode: '1010', debit: 0, credit: 250, description: 'Bank settlement' },
  ]);

  const loadData = () => {
    setLoading(true);
    Promise.all([
      apiClient.get('/finance/accounting/journals', {
        params: {
          page,
          limit: 12,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          sortBy,
          sortOrder,
        },
      }),
      apiClient.get('/finance/accounting/coa', { params: { limit: 200 } }),
    ])
      .then(([jRes, coaRes]) => {
        setRows(jRes.data.items ?? []);
        setMeta(jRes.data.meta);
        setAccounts(coaRes.data.items ?? []);
      })
      .catch((err) =>
        setErrorMsg(err?.response?.data?.message || 'Unable to load journal entries.')
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, search, statusFilter, sortBy, sortOrder, tenant?._id]);

  const totals = lines.reduce(
    (acc, l) => {
      acc.debit += Number(l.debit || 0);
      acc.credit += Number(l.credit || 0);
      return acc;
    },
    { debit: 0, credit: 0 }
  );
  const isBalanced = totals.debit > 0 && Math.abs(totals.debit - totals.credit) < 0.01;

  const openCreateModal = () => {
    setEditingId(null);
    setEntryDate('2026-12-05');
    setPeriodCode('2026-12');
    setReferenceType('Manual');
    setReferenceNumber('');
    setMemo('');
    setPostImmediately(true);
    setLines([
      { accountCode: '5000', debit: 250, credit: 0, description: 'Kitchen consumables adjustment' },
      { accountCode: '1010', debit: 0, credit: 250, description: 'Bank settlement' },
    ]);
    setErrorMsg('');
    setModalOpen(true);
  };

  const openEditDraft = (row: JournalRow) => {
    setEditingId(row._id);
    setEntryDate(row.entryDate);
    setPeriodCode(row.periodCode || row.entryDate.slice(0, 7));
    setReferenceType(row.referenceType || 'Manual');
    setReferenceNumber(row.referenceNumber || '');
    setMemo(row.memo || '');
    setPostImmediately(false);
    setLines(
      (row.lines ?? []).map((l) => ({
        accountCode: l.accountCode,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        description: l.description || '',
      }))
    );
    setErrorMsg('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      if (editingId) {
        await apiClient.patch(`/finance/accounting/journals/${editingId}`, {
          entryDate,
          periodCode,
          referenceType,
          referenceNumber,
          memo,
          lines,
        });
        if (postImmediately) {
          await apiClient.post(`/finance/accounting/journals/${editingId}/post`);
        }
      } else {
        await apiClient.post('/finance/accounting/journals', {
          entryDate,
          periodCode,
          referenceType,
          referenceNumber,
          memo,
          status: postImmediately ? 'Posted' : 'Draft',
          lines,
        });
      }
      setModalOpen(false);
      setEditingId(null);
      setMemo('');
      setReferenceNumber('');
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to save journal entry.');
    }
  };

  const postDraft = async (id: string) => {
    setErrorMsg('');
    try {
      await apiClient.post(`/finance/accounting/journals/${id}/post`);
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not post draft journal.');
    }
  };

  const deleteDraft = async (id: string) => {
    setErrorMsg('');
    try {
      await apiClient.delete(`/finance/accounting/journals/${id}`);
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not delete draft journal.');
    }
  };

  const reverseEntry = async (id: string) => {
    setErrorMsg('');
    try {
      await apiClient.post(`/finance/accounting/journals/${id}/reverse`, {
        reason: 'Manual accounting reversal',
      });
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not reverse journal entry.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Double-Entry Journals"
        subtitle="Record balanced general ledger journals, post pending drafts, or create atomic reversing entries."
        actions={
          canWrite ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>New Journal Entry</span>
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

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search entry #, memo, or reference..."
        filterOptions={['All', 'Posted', 'Draft', 'Reversed']}
        activeFilter={statusFilter}
        onFilterChange={(v) => {
          setStatusFilter(v);
          setPage(1);
        }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(f) => {
          if (sortBy === f) setSortOrder((p) => (p === 'asc' ? 'desc' : 'asc'));
          else {
            setSortBy(f);
            setSortOrder('asc');
          }
        }}
        meta={meta}
        onPageChange={setPage}
        columns={[
          {
            key: 'entryNumber',
            label: 'Entry #',
            sortable: true,
            render: (r) => (
              <div>
                <div className="font-mono font-semibold">{r.entryNumber}</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {r.entryDate} · {r.periodCode || '—'}
                </div>
              </div>
            ),
          },
          {
            key: 'memo',
            label: 'Memo & Accounts',
            sortable: true,
            render: (r) => (
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">{r.memo}</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {r.lines.map((l) => `${l.accountCode} (${l.debit > 0 ? `Dr ${l.debit}` : `Cr ${l.credit}`})`).join(' · ')}
                </div>
              </div>
            ),
          },
          {
            key: 'referenceType',
            label: 'Source',
            sortable: true,
            render: (r) => (
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {r.referenceType} {r.referenceNumber ? `· ${r.referenceNumber}` : ''}
              </span>
            ),
          },
          {
            key: 'totalDebit',
            label: 'Amount',
            align: 'right',
            sortable: true,
            render: (r) => (
              <span className="font-mono tabular-nums font-semibold">{format(r.totalDebit)}</span>
            ),
          },
          {
            key: 'status',
            label: 'Status',
            sortable: true,
            render: (r) => (
              <span
                className={`text-xs font-medium ${
                  r.status === 'Posted'
                    ? 'text-emerald-600'
                    : r.status === 'Reversed'
                      ? 'text-red-600'
                      : 'text-amber-600'
                }`}
              >
                {r.status}
              </span>
            ),
          },
          {
            key: 'actions',
            label: 'Action',
            align: 'right',
            render: (r) => (
              <div className="inline-flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setViewTarget(r)}
                  className="text-xs text-slate-600 dark:text-slate-300 hover:underline"
                >
                  View
                </button>
                {canWrite && r.status === 'Draft' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditDraft(r)}
                      className="text-xs text-slate-700 dark:text-slate-200 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => postDraft(r._id)}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      Post
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDraft(r._id)}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </>
                )}
                {canWrite && r.status === 'Posted' && (
                  <button
                    type="button"
                    onClick={() => reverseEntry(r._id)}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Reverse
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingId(null);
        }}
        title={editingId ? 'Edit Draft Journal Entry' : 'Record Double-Entry Journal'}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Entry Date</label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => {
                  setEntryDate(e.target.value);
                  setPeriodCode(e.target.value.slice(0, 7));
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fiscal Period Code</label>
              <input
                type="text"
                required
                value={periodCode}
                onChange={(e) => setPeriodCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reference Type</label>
              <select
                value={referenceType}
                onChange={(e) => setReferenceType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Manual">Manual</option>
                <option value="Adjustment">Adjustment</option>
                <option value="POS Sale">POS Sale</option>
                <option value="Procurement">Procurement</option>
                <option value="Payroll">Payroll</option>
                <option value="Tax">Tax</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Journal Memo</label>
              <input
                type="text"
                required
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="Describe the accounting adjustment or accrual..."
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reference #</label>
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="REF-1205"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Debit &amp; Credit Lines</span>
              <button
                type="button"
                onClick={() =>
                  setLines((p) => [
                    ...p,
                    { accountCode: accounts[0]?.code || '1010', debit: 0, credit: 0, description: '' },
                  ])
                }
                className="text-xs text-accent hover:underline font-medium"
              >
                + Add Line
              </button>
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={line.accountCode}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, accountCode: e.target.value } : x))
                    )
                  }
                  className="col-span-4 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {accounts.map((acc) => (
                    <option key={acc._id} value={acc.code}>
                      {acc.code} · {acc.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Line memo"
                  value={line.description}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x))
                    )
                  }
                  className="col-span-3 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  placeholder="Debit"
                  value={line.debit}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, debit: Number(e.target.value) } : x))
                    )
                  }
                  className="col-span-2 px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  placeholder="Credit"
                  value={line.credit}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, credit: Number(e.target.value) } : x))
                    )
                  }
                  className="col-span-2 px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <button
                  type="button"
                  disabled={lines.length <= 2}
                  onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                  className="col-span-1 p-1.5 text-slate-400 hover:text-red-500 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={postImmediately}
                onChange={(e) => setPostImmediately(e.target.checked)}
              />
              <span>Post immediately to General Ledger</span>
            </label>
            <div className="font-mono tabular-nums">
              Dr {format(totals.debit)} · Cr {format(totals.credit)}{' '}
              <span className={isBalanced ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                {isBalanced ? '(Balanced)' : '(Out of Balance)'}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isBalanced}
              className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {editingId
                ? postImmediately
                  ? 'Save & Post to GL'
                  : 'Save Draft Changes'
                : postImmediately
                  ? 'Post Journal'
                  : 'Save Draft'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title={`Journal Voucher · ${viewTarget?.entryNumber ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        {viewTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-slate-500">Entry Date</div>
                <div className="font-mono font-semibold">{viewTarget.entryDate}</div>
              </div>
              <div>
                <div className="text-slate-500">Fiscal Period</div>
                <div className="font-mono font-semibold">{viewTarget.periodCode || '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">Source Ref</div>
                <div className="font-mono font-semibold">
                  {viewTarget.referenceType} {viewTarget.referenceNumber ? `· ${viewTarget.referenceNumber}` : ''}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Status / Actor</div>
                <div className="font-semibold">
                  {viewTarget.status} · {viewTarget.postedBy || 'System'}
                </div>
              </div>
            </div>
            <div>
              <span className="text-slate-500">Memo: </span>
              <span className="font-medium text-slate-900 dark:text-slate-100">{viewTarget.memo}</span>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 px-3">Account</th>
                    <th className="py-2 px-3">Line Description</th>
                    <th className="py-2 px-3 text-right">Debit</th>
                    <th className="py-2 px-3 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {viewTarget.lines.map((l, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-mono font-medium">
                        {l.accountCode} · {l.accountName}
                      </td>
                      <td className="py-2 px-3 text-slate-500">{l.description || '—'}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {l.debit > 0 ? format(l.debit) : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {l.credit > 0 ? format(l.credit) : '—'}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-950 font-semibold">
                    <td colSpan={2} className="py-2 px-3">Totals</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {format(viewTarget.totalDebit)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {format(viewTarget.totalCredit)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
