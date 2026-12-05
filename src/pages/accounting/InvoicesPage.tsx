import type { PaginationMeta } from '@restro/shared';
import { Plus, Printer, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { apiClient } from '../../services/api';
import { useAppSelector } from '../../store';
import { selectActiveTenant, selectAuthUser } from '../../store/selectors';
import { useCurrency } from '../../utils/currency';
import { AccountingNav } from './AccountingNav';

interface InvoiceLineItem {
  description: string;
  accountCode: string;
  qty: number;
  unitPrice: number;
  taxRate: number;
  lineTotal?: number;
}

interface InvoicePaymentItem {
  paymentDate?: string;
  amount: number;
  method: string;
  referenceNumber?: string;
  recordedBy?: string;
}

interface InvoiceRow {
  _id: string;
  invoiceNumber: string;
  invoiceDirection: 'Receivable' | 'Payable';
  counterpartyName: string;
  counterpartyTaxId: string;
  counterpartyEmail?: string;
  issueDate: string;
  dueDate: string;
  subtotal?: number;
  taxAmount?: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: string;
  sourceReference: string;
  notes?: string;
  lines?: InvoiceLineItem[];
  payments?: InvoicePaymentItem[];
}

interface InvoiceLineForm {
  description: string;
  accountCode: string;
  qty: number;
  unitPrice: number;
  taxRate: number;
}

interface CoaOption {
  _id: string;
  code: string;
  name: string;
  accountType: string;
}

export function InvoicesPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const user = useAppSelector(selectAuthUser);
  const { format, symbol } = useCurrency();
  const canWrite =
    user?.permissions?.includes('accounting:write') ||
    user?.permissions?.includes('platform:manage');

  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [accounts, setAccounts] = useState<CoaOption[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState<'All' | 'Receivable' | 'Payable'>('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [errorMsg, setErrorMsg] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [viewTarget, setViewTarget] = useState<InvoiceRow | null>(null);
  const [invoiceDirection, setInvoiceDirection] = useState<'Receivable' | 'Payable'>('Receivable');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [counterpartyTaxId, setCounterpartyTaxId] = useState('');
  const [counterpartyEmail, setCounterpartyEmail] = useState('');
  const [issueDate, setIssueDate] = useState('2026-12-05');
  const [dueDate, setDueDate] = useState('2026-12-20');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<InvoiceLineForm[]>([
    { description: 'Corporate Banquet Catering Service', accountCode: '4100', qty: 1, unitPrice: 2500, taxRate: 13 },
  ]);

  const [payTarget, setPayTarget] = useState<InvoiceRow | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');

  const loadData = () => {
    setLoading(true);
    Promise.all([
      apiClient.get('/finance/accounting/invoices', {
        params: {
          page,
          limit: 12,
          search: search || undefined,
          direction: direction !== 'All' ? direction : undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          sortBy,
          sortOrder,
        },
      }),
      apiClient.get('/finance/accounting/coa', { params: { limit: 200 } }),
    ])
      .then(([invRes, coaRes]) => {
        setRows(invRes.data.items ?? []);
        setMeta(invRes.data.meta);
        setAccounts(coaRes.data.items ?? []);
      })
      .catch((err) =>
        setErrorMsg(err?.response?.data?.message || 'Unable to load accounting invoices.')
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, search, direction, statusFilter, sortBy, sortOrder, tenant?._id]);

  const linePreview = lines.reduce(
    (acc, l) => {
      const sub = Number(l.qty || 0) * Number(l.unitPrice || 0);
      const tax = (sub * Number(l.taxRate || 0)) / 100;
      acc.subtotal += sub;
      acc.tax += tax;
      acc.total += sub + tax;
      return acc;
    },
    { subtotal: 0, tax: 0, total: 0 }
  );

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiClient.post('/finance/accounting/invoices', {
        invoiceDirection,
        counterpartyName,
        counterpartyTaxId,
        counterpartyEmail,
        issueDate,
        dueDate,
        notes,
        lines,
      });
      setCreateOpen(false);
      setCounterpartyName('');
      setNotes('');
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to create invoice.');
    }
  };

  const handleSettle = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/finance/accounting/invoices/${payTarget._id}/payment`, {
        amount: payAmount,
        paymentMethod: payMethod,
        referenceNumber: payRef,
      });
      setPayTarget(null);
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to record payment.');
    }
  };

  const handleVoid = async (id: string) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/finance/accounting/invoices/${id}/void`);
      loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to void invoice.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Receivable & Payable Invoices"
        subtitle="Issue B2B/catering AR invoices, log supplier AP bills, post GL entries, and settle partial or full payments."
        actions={
          canWrite ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setCreateOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Create Invoice</span>
            </button>
          ) : undefined
        }
      />

      <AccountingNav />

      {errorMsg && !createOpen && !payTarget && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(['All', 'Receivable', 'Payable'] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => {
              setDirection(d);
              setPage(1);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg ${
              direction === d
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {d === 'All' ? 'All Invoices' : d === 'Receivable' ? 'Accounts Receivable (AR)' : 'Accounts Payable (AP)'}
          </button>
        ))}
      </div>

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search invoice #, client/vendor, or source..."
        filterOptions={['All', 'Issued', 'Partially Paid', 'Overdue', 'Paid', 'Voided']}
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
            key: 'invoiceNumber',
            label: 'Invoice #',
            sortable: true,
            render: (r) => (
              <div>
                <div className="font-mono font-semibold">{r.invoiceNumber}</div>
                <div className="text-[11px] text-slate-500">
                  {r.invoiceDirection} {r.sourceReference ? `· ${r.sourceReference}` : ''}
                </div>
              </div>
            ),
          },
          {
            key: 'counterpartyName',
            label: 'Counterparty',
            sortable: true,
            render: (r) => (
              <div>
                <div className="font-medium">{r.counterpartyName}</div>
                {r.counterpartyTaxId && (
                  <div className="text-[11px] text-slate-500 font-mono">PAN/VAT {r.counterpartyTaxId}</div>
                )}
              </div>
            ),
          },
          {
            key: 'dueDate',
            label: 'Issued / Due',
            sortable: true,
            render: (r) => (
              <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                {r.issueDate} / {r.dueDate}
              </span>
            ),
          },
          {
            key: 'totalAmount',
            label: 'Total',
            align: 'right',
            sortable: true,
            render: (r) => <span className="font-mono tabular-nums">{format(r.totalAmount)}</span>,
          },
          {
            key: 'balanceDue',
            label: 'Balance Due',
            align: 'right',
            sortable: true,
            render: (r) => (
              <span className="font-mono tabular-nums font-semibold">
                {format(r.balanceDue)}
              </span>
            ),
          },
          {
            key: 'status',
            label: 'Status',
            sortable: true,
            render: (r) => (
              <span
                className={`text-xs font-medium ${
                  r.status === 'Paid'
                    ? 'text-emerald-600'
                    : r.status === 'Overdue' || r.status === 'Voided'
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
            label: 'Actions',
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
                {canWrite && r.status !== 'Paid' && r.status !== 'Voided' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('');
                        setPayTarget(r);
                        setPayAmount(Number(r.balanceDue.toFixed(2)));
                        setPayRef('');
                      }}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      Pay
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVoid(r._id)}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Void
                    </button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Accounting Invoice" maxWidthClass="max-w-3xl">
        <form onSubmit={handleCreate} className="space-y-4">
          {errorMsg && (
            <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Direction</label>
              <select
                value={invoiceDirection}
                onChange={(e) => {
                  const dir = e.target.value as 'Receivable' | 'Payable';
                  setInvoiceDirection(dir);
                  setLines((prev) =>
                    prev.map((l) => ({ ...l, accountCode: dir === 'Receivable' ? '4100' : '5000' }))
                  );
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Receivable">Receivable (Customer AR)</option>
                <option value="Payable">Payable (Vendor AP)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Issue Date</label>
              <input
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Due Date</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Counterparty Name</label>
              <input
                type="text"
                required
                value={counterpartyName}
                onChange={(e) => setCounterpartyName(e.target.value)}
                placeholder="Organization or Vendor name"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Counterparty Email</label>
              <input
                type="email"
                value={counterpartyEmail}
                onChange={(e) => setCounterpartyEmail(e.target.value)}
                placeholder="ap@client.com"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">PAN / Tax ID</label>
              <input
                type="text"
                value={counterpartyTaxId}
                onChange={(e) => setCounterpartyTaxId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Invoice Notes / Payment Terms</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Net 15 settlement via bank transfer"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Invoice Lines</span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    {
                      description: '',
                      accountCode: invoiceDirection === 'Receivable' ? '4000' : '5000',
                      qty: 1,
                      unitPrice: 0,
                      taxRate: 13,
                    },
                  ])
                }
                className="text-xs text-accent hover:underline font-medium"
              >
                + Add Line
              </button>
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  required
                  placeholder="Line description"
                  value={line.description}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))
                  }
                  className="col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <select
                  value={line.accountCode}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, accountCode: e.target.value } : x)))
                  }
                  className="col-span-3 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {accounts.length === 0 ? (
                    <option value={line.accountCode}>{line.accountCode}</option>
                  ) : (
                    accounts.map((acc) => (
                      <option key={acc._id} value={acc.code}>
                        {acc.code} · {acc.name}
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="number"
                  min={1}
                  value={line.qty}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))
                  }
                  className="col-span-1 px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="number"
                  step="0.01"
                  value={line.unitPrice}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, unitPrice: Number(e.target.value) } : x)))
                  }
                  className="col-span-2 px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="number"
                  step="0.5"
                  value={line.taxRate}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, taxRate: Number(e.target.value) } : x)))
                  }
                  className="col-span-1 px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <button
                  type="button"
                  disabled={lines.length === 1}
                  onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                  className="col-span-1 p-1.5 text-slate-400 hover:text-red-500 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums">
            <span className="text-slate-500">
              Subtotal {format(linePreview.subtotal)} · Tax {format(linePreview.tax)}
            </span>
            <span className="font-semibold text-sm">Total {format(linePreview.total)}</span>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Issue &amp; Post to GL
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Settle ${payTarget?.invoiceNumber ?? ''}`}
      >
        <form onSubmit={handleSettle} className="space-y-4">
          {errorMsg && (
            <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {payTarget?.counterpartyName} · Outstanding balance{' '}
            <span className="font-mono font-semibold">{format(payTarget?.balanceDue ?? 0)}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Payment Amount ({symbol})</label>
              <input
                type="number"
                step="0.01"
                min={0.01}
                max={payTarget?.balanceDue}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="QR Payment">QR Payment</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Mobile Banking">Mobile Banking</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reference / Bank UTR</label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Optional wire or receipt ref"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayTarget(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Confirm Settlement
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title={`Invoice Detail · ${viewTarget?.invoiceNumber ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        {viewTarget && (
          <div className="space-y-4 text-xs">
            <div className="flex items-start justify-between gap-4 p-3 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {viewTarget.counterpartyName}
                </div>
                <div className="text-slate-500">
                  {viewTarget.invoiceDirection} · PAN/VAT: {viewTarget.counterpartyTaxId || 'N/A'}
                  {viewTarget.counterpartyEmail ? ` · ${viewTarget.counterpartyEmail}` : ''}
                </div>
              </div>
              <div className="text-right font-mono">
                <div>Issued: {viewTarget.issueDate}</div>
                <div>Due: {viewTarget.dueDate}</div>
                <div className="font-semibold">{viewTarget.status}</div>
              </div>
            </div>

            {viewTarget.lines && viewTarget.lines.length > 0 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2 px-3">Description</th>
                      <th className="py-2 px-3">GL</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Unit Price</th>
                      <th className="py-2 px-3 text-right">Tax %</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {viewTarget.lines.map((l, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3">{l.description}</td>
                        <td className="py-2 px-3 font-mono">{l.accountCode}</td>
                        <td className="py-2 px-3 text-right font-mono">{l.qty}</td>
                        <td className="py-2 px-3 text-right font-mono">{format(l.unitPrice)}</td>
                        <td className="py-2 px-3 text-right font-mono">{l.taxRate}%</td>
                        <td className="py-2 px-3 text-right font-mono font-medium">
                          {format(
                            l.lineTotal ??
                              l.qty * l.unitPrice * (1 + Number(l.taxRate || 0) / 100)
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 p-3 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 font-mono">
              <div>
                Subtotal {format(viewTarget.subtotal ?? viewTarget.totalAmount)} · Tax{' '}
                {format(viewTarget.taxAmount ?? 0)}
              </div>
              <div className="text-right">
                Total {format(viewTarget.totalAmount)} · Paid {format(viewTarget.paidAmount)} · Due{' '}
                <span className="font-bold">{format(viewTarget.balanceDue)}</span>
              </div>
            </div>

            {viewTarget.payments && viewTarget.payments.length > 0 && (
              <div className="space-y-1">
                <div className="font-semibold">Settlement History</div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {viewTarget.payments.map((p, idx) => (
                    <div key={idx} className="px-3 py-1.5 flex justify-between font-mono">
                      <span>
                        {p.paymentDate || '—'} · {p.method}{' '}
                        {p.referenceNumber ? `(${p.referenceNumber})` : ''}
                      </span>
                      <span className="font-semibold text-emerald-600">{format(p.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {viewTarget.notes && (
              <div className="text-slate-600 dark:text-slate-300">Notes: {viewTarget.notes}</div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Invoice</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
