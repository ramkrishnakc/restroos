import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { apiClient } from '../../services/api';
import { useAppSelector } from '../../store';
import { selectActiveTenant, selectAuthUser } from '../../store/selectors';
import { useCurrency } from '../../utils/currency';
import { AccountingNav } from './AccountingNav';

interface TaxCodeItem {
  _id: string;
  name: string;
  code: string;
  ratePercent: number;
  inclusive: boolean;
  isDefault: boolean;
  isActive: boolean;
}

interface TaxFilingItem {
  _id: string;
  filingNumber: string;
  periodCode: string;
  taxAuthority: string;
  taxableSales: number;
  outputVat: number;
  taxablePurchases: number;
  inputVat: number;
  adjustments: number;
  netTaxPayable: number;
  status: 'Draft' | 'Filed' | 'Paid';
  paymentRef?: string;
}

export function TaxesPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const user = useAppSelector(selectAuthUser);
  const { format } = useCurrency();
  const canManage =
    user?.permissions?.includes('taxes:manage') ||
    user?.permissions?.includes('platform:manage');

  const [taxCodes, setTaxCodes] = useState<TaxCodeItem[]>([]);
  const [filings, setFilings] = useState<TaxFilingItem[]>([]);
  const [liveSummary, setLiveSummary] = useState({
    posTaxableSales: 0,
    posOutputVat: 0,
    arInvoiceOutputVat: 0,
    totalOutputVat: 0,
    totalInputVat: 0,
    estimatedNetPayable: 0,
  });
  const [loading, setLoading] = useState(true);
  const [codeModal, setCodeModal] = useState(false);
  const [filingModal, setFilingModal] = useState(false);

  const [codeName, setCodeName] = useState('');
  const [codeSlug, setCodeSlug] = useState('');
  const [ratePercent, setRatePercent] = useState(13);
  const [inclusive, setInclusive] = useState(false);

  const [periodCode, setPeriodCode] = useState('2026-12');
  const [taxAuthority, setTaxAuthority] = useState('IRD VAT Return (13%)');
  const [adjustments, setAdjustments] = useState(0);

  const loadTaxes = () => {
    setLoading(true);
    apiClient
      .get('/finance/accounting/taxes')
      .then((res) => {
        setTaxCodes(res.data.taxCodes ?? []);
        setFilings(res.data.filings ?? []);
        setLiveSummary(
          res.data.liveSummary ?? {
            posTaxableSales: 0,
            posOutputVat: 0,
            arInvoiceOutputVat: 0,
            totalOutputVat: 0,
            totalInputVat: 0,
            estimatedNetPayable: 0,
          }
        );
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadTaxes();
  }, [tenant?._id]);

  const handleCreateCode = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/finance/accounting/taxes/codes', {
      name: codeName,
      code: codeSlug,
      ratePercent,
      inclusive,
    });
    setCodeModal(false);
    setCodeName('');
    setCodeSlug('');
    loadTaxes();
  };

  const handleCreateFiling = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/finance/accounting/taxes/filings', {
      periodCode,
      taxAuthority,
      adjustments,
    });
    setFilingModal(false);
    loadTaxes();
  };

  const transitionFiling = async (id: string, status: 'Filed' | 'Paid') => {
    await apiClient.patch(`/finance/accounting/taxes/filings/${id}/status`, {
      status,
      paymentRef: status === 'Paid' ? `IRD-CHALLAN-${Date.now().toString().slice(-5)}` : undefined,
    });
    loadTaxes();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Taxes, VAT Codes & Statutory Filings"
        subtitle="Track output VAT across POS & AR sales vs claimable input VAT from supplier procurement, and file tax returns."
        actions={
          canManage ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCodeModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Tax Code</span>
              </button>
              <button
                type="button"
                onClick={() => setFilingModal(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Prepare VAT Return</span>
              </button>
            </div>
          ) : undefined
        }
      />

      <AccountingNav />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Output VAT Collected</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">
            {format(liveSummary.totalOutputVat)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            POS {format(liveSummary.posOutputVat)} · AR {format(liveSummary.arInvoiceOutputVat)}
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Input VAT Credits</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-600">
            {format(liveSummary.totalInputVat)}
          </div>
          <div className="mt-1 text-xs text-slate-500">From supplier bills &amp; AP invoices</div>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Estimated Net Tax Due</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-amber-600">
            {format(liveSummary.estimatedNetPayable)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Output VAT less Input VAT</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">VAT &amp; Tax Return Filings</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Filing #</th>
                  <th className="py-2.5 px-4 font-medium">Period</th>
                  <th className="py-2.5 px-4 font-medium text-right">Output VAT</th>
                  <th className="py-2.5 px-4 font-medium text-right">Input VAT</th>
                  <th className="py-2.5 px-4 font-medium text-right">Net Payable</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                  {canManage && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Loading tax returns...
                    </td>
                  </tr>
                ) : filings.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      No VAT returns filed yet.
                    </td>
                  </tr>
                ) : (
                  filings.map((f) => (
                    <tr key={f._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-semibold">{f.filingNumber}</td>
                      <td className="py-2.5 px-4 font-mono">{f.periodCode}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{format(f.outputVat)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{format(f.inputVat)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {format(f.netTaxPayable)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium">
                        <span
                          className={
                            f.status === 'Paid'
                              ? 'text-emerald-600'
                              : f.status === 'Filed'
                                ? 'text-indigo-600'
                                : 'text-amber-600'
                          }
                        >
                          {f.status}
                        </span>
                      </td>
                      {canManage && (
                        <td className="py-2.5 px-4 text-right">
                          {f.status === 'Draft' ? (
                            <button
                              type="button"
                              onClick={() => transitionFiling(f._id, 'Filed')}
                              className="text-accent hover:underline font-medium"
                            >
                              Mark Filed
                            </button>
                          ) : f.status === 'Filed' ? (
                            <button
                              type="button"
                              onClick={() => transitionFiling(f._id, 'Paid')}
                              className="text-emerald-600 hover:underline font-medium"
                            >
                              Remit &amp; Post GL
                            </button>
                          ) : (
                            <span className="text-[11px] font-mono text-slate-400">
                              {f.paymentRef || 'Settled'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Configured Tax Codes</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {taxCodes.map((tc) => (
              <div key={tc._id} className="px-4 py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{tc.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {tc.code} · {tc.inclusive ? 'Tax-Inclusive' : 'Tax-Exclusive'}
                  </div>
                </div>
                <div className="text-right font-mono font-semibold">
                  {tc.ratePercent}%
                  <div className={`text-[11px] font-sans ${tc.isActive ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {tc.isActive ? 'Active' : 'Inactive'}
                  </div>
                </div>
              </div>
            ))}
            {taxCodes.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-400">No tax codes found.</div>
            )}
          </div>
        </div>
      </div>

      <Modal isOpen={codeModal} onClose={() => setCodeModal(false)} title="Create Tax Code">
        <form onSubmit={handleCreateCode} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Tax Name</label>
              <input
                type="text"
                required
                value={codeName}
                onChange={(e) => setCodeName(e.target.value)}
                placeholder="Standard VAT 13%"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Code</label>
              <input
                type="text"
                required
                value={codeSlug}
                onChange={(e) => setCodeSlug(e.target.value)}
                placeholder="VAT13"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Rate (%)</label>
            <input
              type="number"
              step="0.1"
              value={ratePercent}
              onChange={(e) => setRatePercent(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={inclusive}
              onChange={(e) => setInclusive(e.target.checked)}
            />
            <span>Tax-inclusive pricing</span>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCodeModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Tax Code
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={filingModal} onClose={() => setFilingModal(false)} title="Prepare VAT Return Filing">
        <form onSubmit={handleCreateFiling} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Period Code</label>
              <input
                type="text"
                required
                value={periodCode}
                onChange={(e) => setPeriodCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Adjustments</label>
              <input
                type="number"
                step="0.01"
                value={adjustments}
                onChange={(e) => setAdjustments(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Tax Authority / Regime</label>
            <input
              type="text"
              required
              value={taxAuthority}
              onChange={(e) => setTaxAuthority(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFilingModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Generate Return
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
