import { AlertCircle, ArrowUpRight, BookOpenCheck, CalendarRange, FileSpreadsheet, Receipt } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import { apiClient } from '../../services/api';
import { useAppSelector } from '../../store';
import { selectActiveTenant } from '../../store/selectors';
import { useCurrency } from '../../utils/currency';
import { AccountingNav } from './AccountingNav';

interface OverviewPayload {
  summary: {
    assets: number;
    liabilities: number;
    equity: number;
    revenue: number;
    expenses: number;
    netIncome: number;
    totalDebits: number;
    totalCredits: number;
    trialBalanceDiff: number;
    openAr: number;
    openAp: number;
    overdueInvoices: number;
    draftJournals: number;
    postedJournals: number;
    estimatedOutputVat: number;
    estimatedInputVat: number;
    estimatedNetVat: number;
  };
  activePeriod?: { code: string; name: string; status: string } | null;
  recentJournals: Array<{
    _id: string;
    entryNumber: string;
    entryDate: string;
    memo: string;
    totalDebit: number;
    status: string;
    periodCode: string;
  }>;
  overdueInvoices: Array<{
    _id: string;
    invoiceNumber: string;
    invoiceDirection: string;
    counterpartyName: string;
    dueDate: string;
    balanceDue: number;
    status: string;
  }>;
}

export function AccountingHubPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const { format } = useCurrency();
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiClient
      .get('/finance/accounting/overview')
      .then((res) => setData(res.data))
      .catch((err) =>
        setError(err?.response?.data?.message || 'Unable to load accounting overview.')
      )
      .finally(() => setLoading(false));
  }, [tenant?._id]);

  const s = data?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting Command"
        subtitle="Double-entry General Ledger, Trial Balance, AR/AP sub-ledgers, fiscal controls, and VAT filings."
        actions={
          <div className="flex items-center gap-2">
            <Link
              to="/accounting/journals"
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              <span>Post Journal</span>
            </Link>
            <Link
              to="/accounting/invoices"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>New Invoice</span>
            </Link>
          </div>
        }
      />

      <AccountingNav />

      {error && (
        <div className="p-4 border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 rounded-xl text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : s ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                Net Operating Income
              </div>
              <div
                className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                  s.netIncome >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'
                }`}
              >
                {format(s.netIncome)}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Rev {format(s.revenue)} · Exp {format(s.expenses)}
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                Assets vs Liabilities
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {format(s.assets)}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Liabilities {format(s.liabilities)} · Equity {format(s.equity)}
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                Open Receivables &amp; Payables
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {format(s.openAr)}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                AP Due {format(s.openAp)} · {s.overdueInvoices} overdue
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                Est. Net VAT Liability
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {format(s.estimatedNetVat)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Active Period:{' '}
                <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                  {data?.activePeriod?.code ?? 'Unassigned'} ({data?.activePeriod?.status ?? 'Open'})
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recent General Ledger Journals
                  </h2>
                  <p className="text-xs text-slate-500">
                    {s.postedJournals} posted · {s.draftJournals} pending draft approval
                  </p>
                </div>
                <Link
                  to="/accounting/journals"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <span>View all</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Entry #</th>
                      <th className="py-2.5 px-4 font-medium">Date / Period</th>
                      <th className="py-2.5 px-4 font-medium">Memo</th>
                      <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                      <th className="py-2.5 px-4 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {(data?.recentJournals ?? []).map((j) => (
                      <tr key={j._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono font-medium">{j.entryNumber}</td>
                        <td className="py-2.5 px-4 text-slate-500 font-mono">
                          {j.entryDate} · {j.periodCode || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 max-w-xs truncate">
                          {j.memo}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-right font-medium">
                          {format(j.totalDebit)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-medium">
                          <span
                            className={
                              j.status === 'Posted'
                                ? 'text-emerald-600'
                                : j.status === 'Reversed'
                                  ? 'text-red-600'
                                  : 'text-amber-600'
                            }
                          >
                            {j.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Trial Balance &amp; Action Queue
                  </h2>
                  <p className="text-xs text-slate-500">Control totals &amp; open invoices</p>
                </div>
                <FileSpreadsheet className="w-4 h-4 text-slate-400" />
              </div>
              <div className="p-4 space-y-4">
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Total Debit Balances</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {format(s.totalDebits)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Total Credit Balances</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {format(s.totalCredits)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      Variance Check
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        Math.abs(s.trialBalanceDiff) < 1
                          ? 'text-emerald-600'
                          : 'text-amber-600'
                      }`}
                    >
                      {format(s.trialBalanceDiff)}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>Overdue / Priority Invoices</span>
                    <Link to="/accounting/invoices" className="text-accent hover:underline">
                      Settle
                    </Link>
                  </div>
                  {(data?.overdueInvoices ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500">No overdue AR/AP invoices.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data?.overdueInvoices.map((inv) => (
                        <div key={inv._id} className="py-2 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {inv.counterpartyName}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {inv.invoiceNumber} · Due {inv.dueDate}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums font-semibold text-red-600">
                            {format(inv.balanceDue)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
                  <Link
                    to="/accounting/ledgers"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>General Ledgers</span>
                  </Link>
                  <Link
                    to="/reconciliation"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>Reconciliation</span>
                  </Link>
                  <Link
                    to="/accounting/periods"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <CalendarRange className="w-3.5 h-3.5" />
                    <span>Fiscal Periods</span>
                  </Link>
                  <Link
                    to="/accounting/taxes"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>VAT Returns</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
