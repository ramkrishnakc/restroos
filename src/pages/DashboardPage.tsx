import { RoleKey } from '@restro/shared';
import { ArrowRight, ChefHat, CreditCard, Package, Truck, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { setRolePerspectiveAction } from '../store/actions';
import {
  selectActiveBranch,
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectHasPermission,
  selectRolePerspective,
} from '../store/selectors';

interface DashboardData {
  perspective: string;
  summary: {
    totalRevenue: number;
    orderCount: number;
    avgTicket: number;
    occupiedTables: number;
    totalTables: number;
    activeKdsTickets: number;
    lowStockCount: number;
    pendingPoCount: number;
    activeStaffCount: number;
    pendingLeaveCount: number;
    totalPayrollPending: number;
    activeDeliveries: number;
    upcomingReservations: number;
    branchCount: number;
  };
  channelBreakdown: Array<{ channel: string; amount: number }>;
  paymentSplit: Array<{ method: string; amount: number }>;
  topItems: Array<{ name: string; qty: number; revenue: number }>;
  recentOrders: Array<{ _id: string; orderNumber: string; channel: string; serviceType: string; totalAmount: number; kitchenStatus: string; customerName: string }>;
  kdsQueue: Array<{ _id: string; orderNumber: string; station: string; status: string; priority: string; items: Array<{ name: string; qty: number }> }>;
  lowStockAlerts: Array<{ _id: string; name: string; sku: string; currentStock: number; reorderLevel: number; unit: string }>;
  activeBatches: Array<{ _id: string; batchCode: string; productName: string; plannedQty: number; producedQty: number; unit: string; status: string }>;
  pendingLeaves: Array<{ _id: string; employeeName: string; leaveType: string; startDate: string; daysCount: number; status: string }>;
  activeDeliveryList: Array<{ _id: string; orderNumber: string; customerName: string; riderName: string; etaMinutes: number; status: string }>;
  accountHighlights: Array<{ _id: string; code: string; name: string; accountType: string; balance: number }>;
}

const PERSPECTIVES = [
  { key: RoleKey.SUPER_ADMIN, label: 'Executive & Owner' },
  { key: RoleKey.CASHIER_POS, label: 'Cashier & POS' },
  { key: RoleKey.CHEF_KITCHEN, label: 'Chef & Kitchen' },
  { key: RoleKey.HR_PAYROLL, label: 'HR & Payroll' },
  { key: RoleKey.DELIVERY_LEAD, label: 'Delivery & Online' },
];

export function DashboardPage() {
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectAuthUser);
  const tenant = useAppSelector(selectActiveTenant);
  const activeBranch = useAppSelector(selectActiveBranch);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const perspective = useAppSelector(selectRolePerspective);
  const canSwitchPerspective = useAppSelector(
    (s) => selectHasPermission(s, 'tenant:manage') || selectHasPermission(s, 'reports:read'),
  );

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiClient
      .get('/finance/dashboard', {
        params: {
          branchId: activeBranchId || undefined,
          perspective,
        },
      })
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [activeBranchId, perspective, tenant?._id]);

  const s = data?.summary;
  const maxChannelAmt = Math.max(1, ...(data?.channelBreakdown.map((c) => c.amount) ?? [1]));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${tenant?.name ?? 'RestroOS'} Command Center`}
        subtitle={`${activeBranch ? `${activeBranch.name} (${activeBranch.code})` : 'All Branches Consolidated'} · Signed in as ${user?.name} (${user?.roleName})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canSwitchPerspective && (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {PERSPECTIVES.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => dispatch(setRolePerspectiveAction(p.key))}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      perspective === p.key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        }
      />

      {loading || !s ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {perspective === RoleKey.CHEF_KITCHEN ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricTile label="Active KDS Tickets" value={String(s.activeKdsTickets)} detail="Queued & Preparing across stations" />
              <MetricTile label="Low-Stock Ingredients" value={String(s.lowStockCount)} detail="Items below reorder par" tone={s.lowStockCount > 0 ? 'warn' : 'ok'} />
              <MetricTile label="Production Batches" value={String(data.activeBatches.length)} detail="Bakery & prep runs scheduled" />
              <MetricTile label="Pending Supply POs" value={String(s.pendingPoCount)} detail="Awaiting receiving check-in" />
            </div>
          ) : perspective === RoleKey.HR_PAYROLL ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricTile label="Active Workforce" value={String(s.activeStaffCount)} detail="Assigned across branches" />
              <MetricTile label="Pending Leave Requests" value={String(s.pendingLeaveCount)} detail="Awaiting HR review" tone={s.pendingLeaveCount > 0 ? 'warn' : 'ok'} />
              <MetricTile label="Pending Payroll Batch" value={`$${s.totalPayrollPending.toLocaleString('en-US', { minimumFractionDigits: 2 })}`} detail="Ready for disbursement" />
              <MetricTile label="Active Branches" value={String(s.branchCount)} detail="Operating locations" />
            </div>
          ) : perspective === RoleKey.DELIVERY_LEAD ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricTile label="Active Deliveries" value={String(s.activeDeliveries)} detail="Pending pickup or en route" />
              <MetricTile label="Total Orders" value={String(s.orderCount)} detail="POS, Direct & Aggregators" />
              <MetricTile label="Active KDS Queue" value={String(s.activeKdsTickets)} detail="Orders being prepared" />
              <MetricTile label="Gross Channel Revenue" value={`$${s.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`} detail="Captured across channels" />
            </div>
          ) : perspective === RoleKey.CASHIER_POS ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricTile label="Gross Sales Volume" value={`$${s.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`} detail={`${s.orderCount} completed receipts`} />
              <MetricTile label="Average Ticket Size" value={`$${s.avgTicket.toFixed(2)}`} detail="Per checked-out order" />
              <MetricTile label="Occupied Tables" value={`${s.occupiedTables} / ${s.totalTables}`} detail={`${s.upcomingReservations} upcoming bookings`} />
              <MetricTile label="Kitchen Tickets Active" value={String(s.activeKdsTickets)} detail="In prep or ready to serve" />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricTile label="Total Revenue" value={`$${s.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`} detail={`${s.orderCount} orders · $${s.avgTicket.toFixed(2)} avg`} />
              <MetricTile label="Floor Occupancy" value={`${s.occupiedTables} / ${s.totalTables}`} detail={`${s.upcomingReservations} confirmed reservations`} />
              <MetricTile label="Supply Alerts" value={`${s.lowStockCount} Low Stock`} detail={`${s.pendingPoCount} open purchase orders`} tone={s.lowStockCount > 0 ? 'warn' : 'ok'} />
              <MetricTile label="Workforce & Fleet" value={`${s.activeStaffCount} Staff`} detail={`${s.activeDeliveries} live deliveries · ${s.branchCount} branches`} />
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {perspective === RoleKey.CHEF_KITCHEN
                      ? 'Live Kitchen & Bakery Queue'
                      : perspective === RoleKey.HR_PAYROLL
                        ? 'Pending Leave Approvals'
                        : perspective === RoleKey.DELIVERY_LEAD
                          ? 'Active Delivery Dispatch Board'
                          : 'Channel Revenue Distribution'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Real-time MongoDB aggregation across active branch scope
                  </p>
                </div>
                <Link
                  to={
                    perspective === RoleKey.CHEF_KITCHEN
                      ? '/kitchen'
                      : perspective === RoleKey.HR_PAYROLL
                        ? '/payroll'
                        : perspective === RoleKey.DELIVERY_LEAD
                          ? '/delivery'
                          : '/reports'
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <span>Open Full View</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {perspective === RoleKey.CHEF_KITCHEN ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.kdsQueue.length === 0 ? (
                    <p className="py-6 text-sm text-slate-500">All kitchen tickets are served.</p>
                  ) : (
                    data.kdsQueue.map((ticket) => (
                      <div key={ticket._id} className="py-3 flex items-center justify-between gap-4 text-sm">
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100 font-mono">
                            {ticket.orderNumber} · {ticket.station}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {ticket.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                          </div>
                        </div>
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                          {ticket.priority === 'Rush' ? 'Rush · ' : ''}{ticket.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : perspective === RoleKey.HR_PAYROLL ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.pendingLeaves.length === 0 ? (
                    <p className="py-6 text-sm text-slate-500">No pending leave requests.</p>
                  ) : (
                    data.pendingLeaves.map((leave) => (
                      <div key={leave._id} className="py-3 flex items-center justify-between gap-4 text-sm">
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">{leave.employeeName}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {leave.leaveType} · Starting {leave.startDate} ({leave.daysCount} days)
                          </div>
                        </div>
                        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">{leave.status}</span>
                      </div>
                    ))
                  )}
                </div>
              ) : perspective === RoleKey.DELIVERY_LEAD ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.activeDeliveryList.map((dlv) => (
                    <div key={dlv._id} className="py-3 flex items-center justify-between gap-4 text-sm">
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100 font-mono">
                          {dlv.orderNumber} · {dlv.customerName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Rider: {dlv.riderName} · ETA {dlv.etaMinutes}m
                        </div>
                      </div>
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{dlv.status}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  {data.channelBreakdown.map((ch) => {
                    const widthPct = Math.max(6, Math.round((ch.amount / maxChannelAmt) * 100));
                    return (
                      <div key={ch.channel} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-300">{ch.channel}</span>
                          <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            ${ch.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden">
                          <div
                            className="h-full rounded-md transition-all"
                            style={{ width: `${widthPct}%`, backgroundColor: 'var(--accent-primary)' }}
                          />
                        </div>
                      </div>
                    );
                  })}

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                    <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">Top Performing Items</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {data.topItems.map((item) => (
                        <div key={item.name} className="flex items-center justify-between text-xs py-1.5">
                          <span className="text-slate-700 dark:text-slate-300 truncate pr-2">{item.name}</span>
                          <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                            {item.qty} sold · ${item.revenue.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Operational Quick Actions</h2>
              <div className="grid grid-cols-1 gap-2.5">
                <QuickNavLink to="/pos" icon={<CreditCard className="w-4 h-4" />} title="Launch POS Terminal" subtitle="Ring dine-in, takeout, or retail items" />
                <QuickNavLink to="/kitchen" icon={<ChefHat className="w-4 h-4" />} title="Kitchen Display (KDS)" subtitle={`${s.activeKdsTickets} active tickets`} />
                <QuickNavLink to="/inventory" icon={<Package className="w-4 h-4" />} title="Inventory & Stock" subtitle={`${s.lowStockCount} low-stock alerts`} />
                <QuickNavLink to="/delivery" icon={<Truck className="w-4 h-4" />} title="Delivery Dispatch" subtitle={`${s.activeDeliveries} active dispatches`} />
                <QuickNavLink to="/employees" icon={<Users className="w-4 h-4" />} title="Staff & Payroll" subtitle={`${s.activeStaffCount} active team members`} />
              </div>

              {data.lowStockAlerts.length > 0 && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-medium text-amber-700 dark:text-amber-400">Immediate Reorder Alerts</div>
                  {data.lowStockAlerts.map((inv) => (
                    <div key={inv._id} className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300 truncate pr-2">{inv.name}</span>
                      <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                        {inv.currentStock}/{inv.reorderLevel} {inv.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Recent Order Ledger</h2>
              <Link to="/online-orders" className="text-xs font-medium text-accent hover:underline">
                View All Orders
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Order</th>
                    <th className="py-3 px-4">Guest</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4">Kitchen</th>
                    <th className="py-3 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.recentOrders.map((o) => (
                    <tr key={o._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-medium text-slate-900 dark:text-slate-100">{o.orderNumber}</td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{o.customerName}</td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{o.channel}</td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{o.serviceType}</td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 dark:text-slate-300">{o.kitchenStatus}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        ${o.totalAmount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function MetricTile({
  label,
  value,
  detail,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  detail: string;
  tone?: 'neutral' | 'warn' | 'ok';
}) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div
        className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${
          tone === 'warn'
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {value}
      </div>
      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</div>
    </div>
  );
}

function QuickNavLink({
  to,
  icon,
  title,
  subtitle,
}: {
  to: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between p-3 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{title}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{subtitle}</div>
        </div>
      </div>
      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
    </Link>
  );
}
