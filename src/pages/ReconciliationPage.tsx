import type { PaginationMeta } from '@restro/shared';
import { CheckSquare, Plus, Square } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectBranches,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';
import { AccountingNav } from './accounting/AccountingNav';

interface ReconRow {
  _id: string;
  shiftDate: string;
  branchName: string;
  expectedCash: number;
  countedCash: number;
  expectedCard: number;
  settledCard: number;
  variance: number;
  notes: string;
  status: string;
  reconciledBy: string;
}

interface BankStatement {
  _id: string;
  statementNumber: string;
  accountCode: string;
  accountName: string;
  statementDate: string;
  statementPeriod: string;
  openingBookBalance: number;
  closingStatementBalance: number;
  clearedBalance: number;
  difference: number;
  status: 'In Progress' | 'Reconciled';
  lines: Array<{
    lineId: string;
    txDate: string;
    description: string;
    reference: string;
    amount: number;
    type: 'Deposit' | 'Withdrawal';
    matchedJournalNumber?: string;
    isCleared: boolean;
  }>;
}

export function ReconciliationPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const user = useAppSelector(selectAuthUser);
  const { format, formatSigned, symbol } = useCurrency();

  const hasAccountingRead =
    user?.permissions?.includes('accounting:read') ||
    user?.permissions?.includes('platform:manage');
  const hasAccountingWrite =
    user?.permissions?.includes('accounting:write') ||
    user?.permissions?.includes('platform:manage');

  const [tab, setTab] = useState<'shift' | 'bank'>('shift');
  const [rows, setRows] = useState<ReconRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('shiftDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [modalOpen, setModalOpen] = useState(false);

  const [shiftDate, setShiftDate] = useState('2026-12-05');
  const [expectedCash, setExpectedCash] = useState(950);
  const [countedCash, setCountedCash] = useState(950);
  const [expectedCard, setExpectedCard] = useState(4200);
  const [settledCard, setSettledCard] = useState(4200);
  const [notes, setNotes] = useState('');

  const [statements, setStatements] = useState<BankStatement[]>([]);
  const [selectedStmt, setSelectedStmt] = useState<BankStatement | null>(null);
  const [bankLoading, setBankLoading] = useState(false);

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/finance/reconciliations', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  const loadStatements = () => {
    if (!hasAccountingRead) return;
    setBankLoading(true);
    apiClient
      .get('/finance/accounting/bank-reconciliations')
      .then((res) => {
        const items: BankStatement[] = res.data.items ?? [];
        setStatements(items);
        if (items.length > 0) {
          setSelectedStmt((prev) => items.find((s) => s._id === prev?._id) ?? items[0]!);
        }
      })
      .finally(() => setBankLoading(false));
  };

  useEffect(() => {
    loadData();
    loadStatements();
  }, [page, search, statusFilter, sortBy, sortOrder, tenant?._id, hasAccountingRead]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/finance/reconciliations', {
      branchId: activeBranchId || branches[0]?._id,
      shiftDate,
      expectedCash,
      countedCash,
      expectedCard,
      settledCard,
      notes,
    });
    setModalOpen(false);
    setNotes('');
    loadData();
  };

  const approveRecon = async (id: string) => {
    await apiClient.patch(`/finance/reconciliations/${id}/approve`);
    loadData();
  };

  const toggleBankLine = async (stmtId: string, lineId: string) => {
    const res = await apiClient.post(
      `/finance/accounting/bank-reconciliations/${stmtId}/toggle-line`,
      { lineId }
    );
    setSelectedStmt(res.data);
    loadStatements();
  };

  const finalizeStatement = async (stmtId: string, createAdjustment: boolean) => {
    const res = await apiClient.post(
      `/finance/accounting/bank-reconciliations/${stmtId}/finalize`,
      { createAdjustment }
    );
    setSelectedStmt(res.data);
    loadStatements();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shift & Bank Reconciliation"
        subtitle="Audit POS cash drawer closeouts and clear commercial bank statement lines against General Ledger balances."
        actions={
          tab === 'shift' ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Submit Closeout</span>
            </button>
          ) : undefined
        }
      />

      {hasAccountingRead && <AccountingNav />}

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('shift')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
            tab === 'shift'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Shift Cash &amp; Card Closeouts
        </button>
        {hasAccountingRead && (
          <button
            type="button"
            onClick={() => setTab('bank')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
              tab === 'bank'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Bank &amp; GL Statement Reconciliation
          </button>
        )}
      </div>

      {tab === 'shift' ? (
        <DataTable
          rows={rows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search branch or shift date..."
          filterOptions={['All', 'Pending Review', 'Reconciled', 'Flagged']}
          activeFilter={statusFilter}
          onFilterChange={(v) => {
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
              key: 'shiftDate',
              label: 'Shift Date',
              sortable: true,
              render: (r) => <span className="font-mono text-xs font-semibold">{r.shiftDate}</span>,
            },
            {
              key: 'branchName',
              label: 'Branch',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.branchName}</div>
                  <div className="text-xs text-slate-500">{r.notes || 'Standard shift closeout'}</div>
                </div>
              ),
            },
            {
              key: 'expectedCash',
              label: 'Cash (Exp / Count)',
              align: 'right',
              sortable: true,
              render: (r) => (
                <span className="font-mono text-xs">
                  {format(r.expectedCash)} / {format(r.countedCash)}
                </span>
              ),
            },
            {
              key: 'expectedCard',
              label: 'Card (Exp / Settled)',
              align: 'right',
              sortable: true,
              render: (r) => (
                <span className="font-mono text-xs">
                  {format(r.expectedCard)} / {format(r.settledCard)}
                </span>
              ),
            },
            {
              key: 'variance',
              label: 'Variance',
              align: 'right',
              sortable: true,
              render: (r) => (
                <span
                  className={`font-mono font-semibold ${
                    Math.abs(r.variance) > 25
                      ? 'text-red-600'
                      : r.variance === 0
                        ? 'text-emerald-600'
                        : 'text-amber-600'
                  }`}
                >
                  {formatSigned(r.variance)}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => <span className="text-xs font-medium">{r.status}</span>,
            },
            {
              key: 'actions',
              label: 'Sign-off',
              align: 'right',
              render: (r) =>
                r.status !== 'Reconciled' ? (
                  <button
                    type="button"
                    onClick={() => approveRecon(r._id)}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Approve Closeout
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">By {r.reconciledBy}</span>
                ),
            },
          ]}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold">Bank Statements</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {bankLoading ? (
                <div className="p-6 text-xs text-slate-400">Loading statements...</div>
              ) : statements.length === 0 ? (
                <div className="p-6 text-xs text-slate-400">No bank statements found.</div>
              ) : (
                statements.map((st) => (
                  <button
                    key={st._id}
                    type="button"
                    onClick={() => setSelectedStmt(st)}
                    className={`w-full text-left px-4 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                      selectedStmt?._id === st._id ? 'bg-slate-50 dark:bg-slate-800/70' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between font-medium">
                      <span className="font-mono">{st.statementNumber}</span>
                      <span
                        className={
                          st.status === 'Reconciled' ? 'text-emerald-600' : 'text-amber-600'
                        }
                      >
                        {st.status}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-500">
                      {st.accountCode} · {st.accountName}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500">
                      Closing {format(st.closingStatementBalance)} · Diff {formatSigned(st.difference)}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {selectedStmt ? (
              <>
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold font-mono">
                      {selectedStmt.statementNumber} · {selectedStmt.accountName}
                    </h2>
                    <p className="text-xs text-slate-500 font-mono">
                      Opening {format(selectedStmt.openingBookBalance)} · Cleared{' '}
                      {format(selectedStmt.clearedBalance)} · Statement{' '}
                      {format(selectedStmt.closingStatementBalance)} · Diff{' '}
                      <span
                        className={
                          Math.abs(selectedStmt.difference) < 0.01
                            ? 'text-emerald-600 font-semibold'
                            : 'text-amber-600 font-semibold'
                        }
                      >
                        {formatSigned(selectedStmt.difference)}
                      </span>
                    </p>
                  </div>
                  {hasAccountingWrite && selectedStmt.status !== 'Reconciled' && (
                    <div className="flex items-center gap-2">
                      {Math.abs(selectedStmt.difference) >= 0.01 && (
                        <button
                          type="button"
                          onClick={() => finalizeStatement(selectedStmt._id, true)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Post Adjustment &amp; Finalize
                        </button>
                      )}
                      {Math.abs(selectedStmt.difference) < 0.01 && (
                        <button
                          type="button"
                          onClick={() => finalizeStatement(selectedStmt._id, false)}
                          className="btn-accent px-3 py-1.5 text-xs font-medium rounded-lg"
                        >
                          Finalize Reconciliation
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-4 font-medium">Clear</th>
                        <th className="py-2.5 px-4 font-medium">Date</th>
                        <th className="py-2.5 px-4 font-medium">Description &amp; Ref</th>
                        <th className="py-2.5 px-4 font-medium">GL Match</th>
                        <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {selectedStmt.lines.map((line) => (
                        <tr key={line.lineId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4">
                            <button
                              type="button"
                              disabled={!hasAccountingWrite || selectedStmt.status === 'Reconciled'}
                              onClick={() => toggleBankLine(selectedStmt._id, line.lineId)}
                              className="text-slate-600 dark:text-slate-300 disabled:opacity-50"
                            >
                              {line.isCleared ? (
                                <CheckSquare className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-4 font-mono">{line.txDate}</td>
                          <td className="py-2.5 px-4">
                            <div className="font-medium">{line.description}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {line.type} · {line.reference}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-500">
                            {line.matchedJournalNumber || 'Unmatched'}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                              line.type === 'Deposit' ? 'text-emerald-600' : 'text-red-600'
                            }`}
                          >
                            {line.type === 'Deposit' ? '+' : '-'}
                            {format(line.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">
                Select a bank reconciliation statement to inspect and clear lines.
              </div>
            )}
          </div>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Submit Shift Reconciliation">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Shift Date</label>
            <input
              type="date"
              value={shiftDate}
              onChange={(e) => setShiftDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Expected Cash ({symbol})</label>
              <input
                type="number"
                step="0.01"
                value={expectedCash}
                onChange={(e) => setExpectedCash(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Counted Drawer Cash ({symbol})</label>
              <input
                type="number"
                step="0.01"
                value={countedCash}
                onChange={(e) => setCountedCash(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Expected Card ({symbol})</label>
              <input
                type="number"
                step="0.01"
                value={expectedCard}
                onChange={(e) => setExpectedCard(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Settled Batch Card ({symbol})</label>
              <input
                type="number"
                step="0.01"
                value={settledCard}
                onChange={(e) => setSettledCard(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Variance Note</label>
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
              Record Closeout
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
