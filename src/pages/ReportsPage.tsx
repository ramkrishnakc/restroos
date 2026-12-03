import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectAuthToken } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface ReportResponse {
  reportType: string;
  generatedAt: string;
  summary: Record<string, number | string>;
  rows: Array<Record<string, unknown>>;
}

export function ReportsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const token = useAppSelector(selectAuthToken);
  const { format: formatMoney } = useCurrency();
  const [reportType, setReportType] = useState<'sales_summary' | 'inventory_valuation' | 'payments_settlement'>('sales_summary');
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiClient
      .get('/governance/reports', { params: { type: reportType, branchId: branchId || undefined } })
      .then((res) => setReport(res.data))
      .finally(() => setLoading(false));
  }, [reportType, branchId, tenant?._id]);

  const handleDownloadCsv = async () => {
    const res = await apiClient.get('/governance/reports/export', {
      params: { type: reportType, branchId: branchId || undefined },
      responseType: 'blob',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    const url = URL.createObjectURL(res.data as Blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `restroos-${reportType}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const columns = report?.rows?.[0] ? Object.keys(report.rows[0]) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports Generation & Export"
        subtitle="Real-time MongoDB operational reports across sales, inventory valuation, and payment settlements."
        actions={
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
          >
            <Download className="w-4 h-4" />
            <span>Download CSV Report</span>
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {[
          { id: 'sales_summary', label: 'Sales Summary' },
          { id: 'inventory_valuation', label: 'Inventory Valuation' },
          { id: 'payments_settlement', label: 'Payments Settlement' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setReportType(t.id as typeof reportType)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
              reportType === t.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {report && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {Object.entries(report.summary).map(([key, val]) => (
            <div key={key} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500 capitalize">{key.replace(/([A-Z])/g, ' $1')}</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {typeof val === 'number' && !key.toLowerCase().includes('count') ? formatMoney(val) : String(val)}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-medium text-slate-500">
                {columns.map((c) => (
                  <th key={c} className="py-3 px-4 capitalize whitespace-nowrap">
                    {c.replace(/([A-Z])/g, ' $1')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={Math.max(1, columns.length)} className="py-8 px-4 text-center text-xs text-slate-500">Aggregating report...</td></tr>
              ) : (report?.rows ?? []).length === 0 ? (
                <tr><td colSpan={1} className="py-10 px-4 text-center text-xs text-slate-500">No report rows available for current branch.</td></tr>
              ) : (
                report?.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    {columns.map((c) => (
                      <td key={c} className="py-3 px-4 text-xs font-mono tabular-nums">
                        {String(row[c] ?? '—')}
                      </td>
                    ))}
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
