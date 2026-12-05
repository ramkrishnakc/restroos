import type { PaginationMeta } from '@restro/shared';
import { CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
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

interface BankAccountOption {
  _id: string;
  code: string;
  name: string;
  balance: number;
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

  const isPlatform = user?.permissions?.includes('platform:manage');
  const hasReconciliationManage =
    user?.permissions?.includes('reconciliation:manage') || isPlatform;
  const hasAccountingRead =
    user?.permissions?.includes('accounting:read') || isPlatform;
  const hasAccountingWrite =
    user?.permissions?.includes('accounting:write') || isPlatform;

  const [tab, setTab] = useState<'shift' | 'bank'>(
    hasReconciliationManage ? 'shift' : 'bank'
  );
  const [rows, setRows] = useState<ReconRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(hasReconciliationManage);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('shiftDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [modalOpen, setModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [shiftDate, setShiftDate] = useState('2026-12-05');
  const [expectedCash, setExpectedCash] = useState(950);
  const [countedCash, setCountedCash] = useState(950);
  const [expectedCard, setExpectedCard] = useState(4200);
  const [settledCard, setSettledCard] = useState(4200);
  const [notes, setNotes] = useState('');

  const [statements, setStatements] = useState<BankStatement[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [selectedStmt, setSelectedStmt] = useState<BankStatement | null>(null);
  const [bankLoading, setBankLoading] = useState(false);
  const [journalDrafts, setJournalDrafts] = useState<Record<string, string>>({});

  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [stmtAccountCode, setStmtAccountCode] = useState('1010');
  const [stmtDate, setStmtDate] = useState('2026-12-05');
  const [stmtClosingBalance, setStmtClosingBalance] = useState(0);
  const [stmtLines, setStmtLines] = useState<
    Array<{
      txDate: string;
      description: string;
      reference: string;
      amount: number;
      type: 'Deposit' | 'Withdrawal';
      matchedJournalNumber: string;
      isCleared: boolean;
    }>
  >([
    {
      txDate: '2026-12-05',
      description: 'Daily Card & QR Batch Settlement',
      reference: 'BNK-DEP-01',
      amount: 1250,
      type: 'Deposit',
      matchedJournalNumber: '',
      isCleared: false,
    },
  ]);

  const loadData = () => {
    if (!hasReconciliationManage) {
      setLoading(false);
      return;
    }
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
      .catch((err) =>
        setErrorMsg(err?.response?.data?.message || 'Unable to load shift reconciliations.')
      )
      .finally(() => setLoading(false));
  };

  const loadStatements = () => {
    if (!hasAccountingRead) return;
    setBankLoading(true);
    apiClient
      .get('/finance/accounting/bank-reconciliations')
      .then((res) => {
        const items: BankStatement[] = res.data.items ?? [];
        const accounts: BankAccountOption[] = res.data.accounts ?? [];
        setStatements(items);
        setBankAccounts(accounts);
        if (accounts.length > 0 && !accounts.some((a) => a.code === stmtAccountCode)) {
          setStmtAccountCode(accounts[0]!.code);
          setStmtClosingBalance(accounts[0]!.balance);
        }
        if (items.length > 0) {
          setSelectedStmt((prev) => items.find((s) => s._id === prev?._id) ?? items[0]!);
        }
      })
      .catch((err) =>
        setErrorMsg(err?.response?.data?.message || 'Unable to load bank statements.')
      )
      .finally(() => setBankLoading(false));
  };

  useEffect(() => {
    loadData();
    loadStatements();
  }, [page, search, statusFilter, sortBy, sortOrder, tenant?._id, hasAccountingRead, hasReconciliationManage]);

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
    setErrorMsg('');
    try {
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
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to record shift closeout.');
    }
  };

  const approveRecon = async (id: string) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/finance/reconciliations/${id}/approve`);
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not approve shift closeout.');
    }
  };

  const toggleBankLine = async (stmtId: string, lineId: string, matchedJournalNumber?: string) => {
    setErrorMsg('');
    try {
      const res = await apiClient.post(
        `/finance/accounting/bank-reconciliations/${stmtId}/toggle-line`,
        { lineId, matchedJournalNumber }
      );
      setSelectedStmt(res.data);
      loadStatements();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to update statement line.');
    }
  };

  const finalizeStatement = async (stmtId: string, postAdjustment: boolean) => {
    setErrorMsg('');
    try {
      const res = await apiClient.post(
        `/finance/accounting/bank-reconciliations/${stmtId}/finalize`,
        { postAdjustment }
      );
      setSelectedStmt(res.data);
      loadStatements();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not finalize bank statement.');
    }
  };

  const handleCreateStatement = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const res = await apiClient.post('/finance/accounting/bank-reconciliations', {
        accountCode: stmtAccountCode,
        statementDate: stmtDate,
        statementPeriod: stmtDate.slice(0, 7),
        closingStatementBalance: stmtClosingBalance,
        lines: stmtLines,
      });
      setBankModalOpen(false);
      setSelectedStmt(res.data);
      loadStatements();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not create bank reconciliation statement.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shift & Bank Reconciliation"
        subtitle="Audit POS cash drawer closeouts and clear commercial bank statement lines against General Ledger balances."
        actions={
          tab === 'shift' && hasReconciliationManage ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setModalOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Submit Closeout</span>
            </button>
          ) : tab === 'bank' && hasAccountingWrite ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                const acc = bankAccounts.find((a) => a.code === stmtAccountCode) ?? bankAccounts[0];
                if (acc) {
                  setStmtAccountCode(acc.code);
                  setStmtClosingBalance(acc.balance);
                }
                setBankModalOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Import Bank Statement</span>
            </button>
          ) : undefined
        }
      />

      {hasAccountingRead && <AccountingNav />}

      {errorMsg && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {errorMsg}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {hasReconciliationManage && (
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
        )}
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

      {tab === 'shift' && hasReconciliationManage ? (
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
                              onClick={() =>
                                toggleBankLine(
                                  selectedStmt._id,
                                  line.lineId,
                                  journalDrafts[line.lineId] ?? line.matchedJournalNumber
                                )
                              }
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
                              {line.type} · {line.reference || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-500">
                            {hasAccountingWrite && selectedStmt.status !== 'Reconciled' ? (
                              <input
                                type="text"
                                placeholder="JE-2026-..."
                                value={journalDrafts[line.lineId] ?? line.matchedJournalNumber ?? ''}
                                onChange={(e) =>
                                  setJournalDrafts((prev) => ({
                                    ...prev,
                                    [line.lineId]: e.target.value,
                                  }))
                                }
                                className="w-28 px-2 py-1 text-[11px] font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                              />
                            ) : (
                              line.matchedJournalNumber || 'Unmatched'
                            )}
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

      <Modal
        isOpen={bankModalOpen}
        onClose={() => setBankModalOpen(false)}
        title="Import Bank Statement for GL Reconciliation"
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleCreateStatement} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">GL Asset Account</label>
              <select
                value={stmtAccountCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setStmtAccountCode(code);
                  const found = bankAccounts.find((a) => a.code === code);
                  if (found) setStmtClosingBalance(found.balance);
                }}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {bankAccounts.map((acc) => (
                  <option key={acc._id} value={acc.code}>
                    {acc.code} · {acc.name} ({format(acc.balance)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Statement Date</label>
              <input
                type="date"
                required
                value={stmtDate}
                onChange={(e) => setStmtDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Closing Bank Balance ({symbol})</label>
              <input
                type="number"
                step="0.01"
                required
                value={stmtClosingBalance}
                onChange={(e) => setStmtClosingBalance(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Statement Transactions</span>
              <button
                type="button"
                onClick={() =>
                  setStmtLines((prev) => [
                    ...prev,
                    {
                      txDate: stmtDate,
                      description: '',
                      reference: '',
                      amount: 0,
                      type: 'Deposit',
                      matchedJournalNumber: '',
                      isCleared: false,
                    },
                  ])
                }
                className="text-xs text-accent hover:underline font-medium"
              >
                + Add Line
              </button>
            </div>
            {stmtLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="date"
                  value={line.txDate}
                  onChange={(e) =>
                    setStmtLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, txDate: e.target.value } : x))
                    )
                  }
                  className="col-span-2 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Description"
                  value={line.description}
                  onChange={(e) =>
                    setStmtLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x))
                    )
                  }
                  className="col-span-4 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <select
                  value={line.type}
                  onChange={(e) =>
                    setStmtLines((p) =>
                      p.map((x, i) =>
                        i === idx
                          ? { ...x, type: e.target.value as 'Deposit' | 'Withdrawal' }
                          : x
                      )
                    )
                  }
                  className="col-span-2 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Deposit">Deposit</option>
                  <option value="Withdrawal">Withdrawal</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={line.amount}
                  onChange={(e) =>
                    setStmtLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) } : x))
                    )
                  }
                  className="col-span-2 px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Ref"
                  value={line.reference}
                  onChange={(e) =>
                    setStmtLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, reference: e.target.value } : x))
                    )
                  }
                  className="col-span-1 px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <button
                  type="button"
                  disabled={stmtLines.length <= 1}
                  onClick={() => setStmtLines((p) => p.filter((_, i) => i !== idx))}
                  className="col-span-1 p-1.5 text-slate-400 hover:text-red-500 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBankModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Statement
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
