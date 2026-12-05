import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '../../components/ui/PageHeader';
import { apiClient } from '../../services/api';
import { useAppSelector } from '../../store';
import { selectActiveTenant } from '../../store/selectors';
import { useCurrency } from '../../utils/currency';
import { AccountingNav } from './AccountingNav';

interface AccountItem {
  _id: string;
  code: string;
  name: string;
  accountType: string;
  balance: number;
}

interface LedgerLine {
  id: string;
  entryNumber: string;
  entryDate: string;
  periodCode: string;
  referenceType: string;
  referenceNumber: string;
  memo: string;
  accountCode: string;
  accountName: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export function AccountingLedgersPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const { format } = useCurrency();
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [lines, setLines] = useState<LedgerLine[]>([]);
  const [totals, setTotals] = useState({ totalDebit: 0, totalCredit: 0, netMovement: 0 });
  const [selectedAccount, setSelectedAccount] = useState('All');
  const [periodCode, setPeriodCode] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadLedger = () => {
    setLoading(true);
    apiClient
      .get('/finance/accounting/ledgers', {
        params: {
          accountCode: selectedAccount !== 'All' ? selectedAccount : undefined,
          periodCode: periodCode || undefined,
          search: search || undefined,
        },
      })
      .then((res) => {
        setAccounts(res.data.accounts ?? []);
        setLines(res.data.items ?? []);
        setTotals(res.data.totals ?? { totalDebit: 0, totalCredit: 0, netMovement: 0 });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadLedger();
  }, [selectedAccount, periodCode, search, tenant?._id]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting General Ledgers"
        subtitle="Inspect chronological debit/credit postings and running balances per GL account."
        actions={
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Ledger</span>
          </button>
        }
      />

      <AccountingNav />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">GL Account</label>
          <select
            value={selectedAccount}
            onChange={(e) => setSelectedAccount(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <option value="All">All Ledger Accounts</option>
            {accounts.map((acc) => (
              <option key={acc._id} value={acc.code}>
                {acc.code} · {acc.name} ({acc.accountType})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Fiscal Period</label>
          <input
            type="text"
            value={periodCode}
            onChange={(e) => setPeriodCode(e.target.value)}
            placeholder="e.g. 2026-12"
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">
            Search Entry #, Reference, or Memo
          </label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter posted journal lines..."
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Total Debits</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums">{format(totals.totalDebit)}</div>
        </div>
        <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Total Credits</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums">{format(totals.totalCredit)}</div>
        </div>
        <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Net Period Movement</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums">{format(totals.netMovement)}</div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 font-medium">Date</th>
                <th className="py-2.5 px-4 font-medium">Entry # / Ref</th>
                <th className="py-2.5 px-4 font-medium">Account</th>
                <th className="py-2.5 px-4 font-medium">Memo &amp; Line Detail</th>
                <th className="py-2.5 px-4 font-medium text-right">Debit</th>
                <th className="py-2.5 px-4 font-medium text-right">Credit</th>
                <th className="py-2.5 px-4 font-medium text-right">Running Bal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading ledger lines...
                  </td>
                </tr>
              ) : lines.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No posted ledger entries match the current filter.
                  </td>
                </tr>
              ) : (
                lines.map((line) => (
                  <tr key={line.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {line.entryDate}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-medium">{line.entryNumber}</div>
                      <div className="text-[11px] text-slate-500">
                        {line.referenceType} {line.referenceNumber ? `· ${line.referenceNumber}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono font-semibold">{line.accountCode}</span>{' '}
                      <span className="text-slate-600 dark:text-slate-300">{line.accountName}</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-slate-800 dark:text-slate-200">{line.memo}</div>
                      {line.description && (
                        <div className="text-[11px] text-slate-500">{line.description}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {line.debit > 0 ? format(line.debit) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {line.credit > 0 ? format(line.credit) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {format(line.runningBalance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
