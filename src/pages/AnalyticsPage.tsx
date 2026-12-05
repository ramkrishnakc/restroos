import { RoleKey } from '@restro/shared';
import { BarChart3 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectIsPlatformMode,
} from '../store/selectors';

interface AnalyticsPayload {
  perspective: string;
  title: string;
  subtitle: string;
  range: string;
  canSwitchPerspective: boolean;
  availablePerspectives: string[];
  kpis: Array<{ label: string; value: string; helper: string; tone: string }>;
  primaryChart: {
    title: string;
    items: Array<{ label: string; value: number; secondaryValue?: number; suffix?: string }>;
  };
  secondaryChart: {
    title: string;
    items: Array<{ label: string; value: number; secondaryValue?: number; suffix?: string }>;
  };
  table: {
    title: string;
    columns: string[];
    rows: Array<Record<string, string | number>>;
  };
}

const ROLE_LABELS: Record<string, string> = {
  [RoleKey.SUPER_ADMIN]: 'Platform Super Admin',
  [RoleKey.TENANT_OWNER]: 'Hospitality Owner',
  [RoleKey.TENANT_ADMIN]: 'Tenant Admin',
  [RoleKey.GENERAL_MANAGER]: 'General Manager',
  [RoleKey.CHEF_KITCHEN]: 'Executive Chef / KDS',
  [RoleKey.CASHIER_POS]: 'Cashier / POS',
  [RoleKey.HR_PAYROLL]: 'HR & Payroll',
  [RoleKey.DELIVERY_LEAD]: 'Delivery Lead',
};

export function AnalyticsPage() {
  const user = useAppSelector(selectAuthUser);
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const isPlatformMode = useAppSelector(selectIsPlatformMode);

  const [perspective, setPerspective] = useState<string>(user?.roleKey ?? '');
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setPerspective(user?.roleKey ?? '');
  }, [user?.roleKey]);

  useEffect(() => {
    setLoading(true);
    setError('');
    apiClient
      .get('/governance/analytics/role', {
        params: {
          perspective: perspective || undefined,
          branchId: branchId || undefined,
          range,
        },
      })
      .then((res) => setData(res.data))
      .catch((err) =>
        setError(err?.response?.data?.message || 'Unable to load role analytics.')
      )
      .finally(() => setLoading(false));
  }, [perspective, range, branchId, tenant?._id, isPlatformMode]);

  const maxPrimary = Math.max(
    1,
    ...(data?.primaryChart?.items.map((i) => Math.abs(i.value)) ?? [1])
  );
  const totalSecondary = Math.max(
    1,
    ...(data?.secondaryChart?.items.map((i) => Math.abs(i.value)) ?? [0])
  );
  const sumSecondary =
    data?.secondaryChart?.items.reduce((s, i) => s + Math.abs(i.value), 0) || totalSecondary;

  return (
    <div className="space-y-6">
      <PageHeader
        title={data?.title ?? 'Role-Based Analytics'}
        subtitle={
          data?.subtitle ??
          'Live operational and financial intelligence strictly scoped to your role permissions.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data?.canSwitchPerspective && data.availablePerspectives.length > 1 && (
              <select
                value={perspective}
                onChange={(e) => setPerspective(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-medium"
              >
                {data.availablePerspectives.map((rk) => (
                  <option key={rk} value={rk}>
                    View: {ROLE_LABELS[rk] ?? rk}
                  </option>
                ))}
              </select>
            )}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['7d', '30d', '90d'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    range === r
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        }
      />

      {error && (
        <div className="p-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {error}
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
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {data.kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
              >
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                  {kpi.label}
                </div>
                <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {kpi.value}
                </div>
                <div className="mt-1 text-xs text-slate-500">{kpi.helper}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {data.primaryChart.title}
                </h2>
                <BarChart3 className="w-4 h-4 text-slate-400" />
              </div>
              {data.primaryChart.items.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No metrics recorded for this window.
                </div>
              ) : (
                <div className="space-y-3">
                  {data.primaryChart.items.map((item) => {
                    const pct = Math.max(4, Math.min(100, (Math.abs(item.value) / maxPrimary) * 100));
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {item.label}
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                            {item.value.toLocaleString()}
                            {item.secondaryValue !== undefined
                              ? ` · ${item.secondaryValue} ${item.suffix ?? ''}`
                              : ''}
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 dark:bg-indigo-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {data.secondaryChart.title}
                </h2>
                <span className="text-xs font-mono text-slate-500">
                  {ROLE_LABELS[data.perspective] ?? data.perspective}
                </span>
              </div>
              {data.secondaryChart.items.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No breakdown data available.
                </div>
              ) : (
                <div className="space-y-3">
                  {data.secondaryChart.items.map((item) => {
                    const share = sumSecondary > 0 ? (Math.abs(item.value) / sumSecondary) * 100 : 0;
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {item.label}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {item.value.toLocaleString()} ({share.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 dark:bg-emerald-400"
                            style={{ width: `${Math.max(4, Math.min(100, share))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {data.table.title}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                    {data.table.columns.map((col) => (
                      <th key={col} className="py-2.5 px-4 font-medium">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {data.table.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={data.table.columns.length}
                        className="py-8 text-center text-slate-400"
                      >
                        No records in current scope.
                      </td>
                    </tr>
                  ) : (
                    data.table.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        {data.table.columns.map((col) => (
                          <td
                            key={col}
                            className="py-2.5 px-4 text-slate-700 dark:text-slate-300 font-mono tabular-nums"
                          >
                            {String(row[col] ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
