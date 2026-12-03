import type { PaginationMeta } from '@restro/shared';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DataTable, type DataColumn } from '../components/ui/DataTable';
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
  meta?: PaginationMeta;
}

export function ReportsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const token = useAppSelector(selectAuthToken);
  const { format: formatMoney } = useCurrency();

  const [reportType, setReportType] = useState<'sales_summary' | 'inventory_valuation' | 'payments_settlement'>('sales_summary');
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [knownCols, setKnownCols] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    setLoading(true);
    apiClient
      .get('/governance/reports', {
        params: {
          type: reportType,
          branchId: branchId || undefined,
          page,
          limit: 12,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          sortBy: sortBy || undefined,
          sortOrder,
        },
      })
      .then((res) => {
        setReport(res.data);
        if (res.data?.rows?.[0]) {
          setKnownCols(Object.keys(res.data.rows[0]));
        }
      })
      .finally(() => setLoading(false));
  }, [reportType, branchId, tenant?._id, page, search, statusFilter, sortBy, sortOrder]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const handleDownloadCsv = async () => {
    const res = await apiClient.get('/governance/reports/export', {
      params: {
        type: reportType,
        branchId: branchId || undefined,
        search: search || undefined,
        status: statusFilter !== 'All' ? statusFilter : undefined,
        sortBy: sortBy || undefined,
        sortOrder,
      },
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

  const colKeys = report?.rows?.[0] ? Object.keys(report.rows[0]) : knownCols;
  const columns: Array<DataColumn<Record<string, unknown>>> = colKeys.map((c) => {
    const isNumeric = ['subtotal', 'taxAmount', 'tipAmount', 'totalAmount', 'amount', 'tip', 'unitCost', 'valuation', 'currentStock'].includes(c);
    return {
      key: c,
      label: c.replace(/([A-Z])/g, ' $1').replace(/^./, (ch) => ch.toUpperCase()),
      sortable: true,
      align: isNumeric ? 'right' : 'left',
      render: (row) => <span className="text-xs font-mono tabular-nums">{String(row[c] ?? '—')}</span>,
    };
  });

  const statusFilters =
    reportType === 'inventory_valuation'
      ? ['All', 'In Stock', 'Low Stock', 'Out of Stock']
      : reportType === 'payments_settlement'
        ? ['All', 'Captured', 'Pending', 'Refunded']
        : ['All', 'Completed', 'Pending', 'Preparing', 'Cancelled', 'Refunded'];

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
            onClick={() => {
              setReportType(t.id as typeof reportType);
              setPage(1);
              setSearch('');
              setStatusFilter('All');
              setSortBy('');
              setKnownCols([]);
            }}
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

      <DataTable
        rows={report?.rows ?? []}
        rowKey={(r) => String(r.orderNumber ?? r.sku ?? r.reference ?? JSON.stringify(r))}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search report rows..."
        filterOptions={statusFilters}
        activeFilter={statusFilter}
        onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={report?.meta}
        onPageChange={setPage}
        columns={columns.length > 0 ? columns : [{ key: 'empty', label: 'Report Data', render: () => '—' }]}
        emptyTitle="No matching report rows"
        emptySubtitle="Adjust filters or switch report type."
      />
    </div>
  );
}
