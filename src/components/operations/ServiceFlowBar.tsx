import {
  ArrowRight,
  ChefHat,
  ClipboardList,
  CreditCard,
  Receipt,
  ShoppingCart,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { isFeatureHidden } from '../../config/hiddenFeatures';
import { apiClient } from '../../services/api';
import { useAppSelector } from '../../store';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectIsSuperAdmin,
  selectTenantFeatureMatrix,
} from '../../store/selectors';

export type ServiceFlowStage = 'pos' | 'tables' | 'kitchen' | 'orders' | 'payments' | 'bills';

interface ServiceFlowBarProps {
  currentStage: ServiceFlowStage;
  refreshTrigger?: number | string;
}

interface FlowCounts {
  activeOrders: number;
  unpaidOrders: number;
  kitchenQueue: number;
  occupiedTables: number;
}

export function ServiceFlowBar({ currentStage, refreshTrigger }: ServiceFlowBarProps) {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const user = useAppSelector(selectAuthUser);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const featureMatrix = useAppSelector(selectTenantFeatureMatrix);

  const [counts, setCounts] = useState<FlowCounts>({
    activeOrders: 0,
    unpaidOrders: 0,
    kitchenQueue: 0,
    occupiedTables: 0,
  });

  const perms = new Set(user?.permissions ?? []);
  const hasPlatform = isSuperAdmin || perms.has('platform:manage');
  const canPos = (hasPlatform || perms.has('pos:read')) && featureMatrix.pos !== false;
  const canTables = (hasPlatform || perms.has('tables:read')) && featureMatrix.tables !== false;
  const canKitchen = (hasPlatform || perms.has('kitchen:read')) && featureMatrix.kitchen !== false;
  const canFinance = (hasPlatform || perms.has('finance:read')) && featureMatrix.finance !== false;

  useEffect(() => {
    let cancelled = false;
    const loadCounts = async () => {
      try {
        const requests: Array<Promise<unknown>> = [];
        if (canPos) {
          requests.push(
            apiClient.get('/operations/orders/summary', { params: { branchId: branchId || undefined } }),
            apiClient.get('/operations/orders', {
              params: { page: 1, limit: 1, paymentStatus: 'Unpaid', branchId: branchId || undefined },
            }),
          );
        } else {
          requests.push(Promise.resolve(null), Promise.resolve(null));
        }

        if (canKitchen) {
          requests.push(
            apiClient.get('/operations/kitchen-tickets', {
              params: { page: 1, limit: 1, status: 'Queued', branchId: branchId || undefined },
            }),
            apiClient.get('/operations/kitchen-tickets', {
              params: { page: 1, limit: 1, status: 'Preparing', branchId: branchId || undefined },
            }),
          );
        } else {
          requests.push(Promise.resolve(null), Promise.resolve(null));
        }

        if (canTables) {
          requests.push(
            apiClient.get('/operations/tables/overview', { params: { branchId: branchId || undefined } }),
          );
        } else {
          requests.push(Promise.resolve(null));
        }

        const [sumRes, unpaidRes, kQueuedRes, kPrepRes, tblRes] = (await Promise.allSettled(
          requests,
        )) as Array<PromiseSettledResult<{ data?: Record<string, unknown> } | null>>;

        if (cancelled) return;

        const sumData = sumRes.status === 'fulfilled' ? sumRes.value?.data : undefined;
        const unpaidMeta =
          unpaidRes.status === 'fulfilled'
            ? (unpaidRes.value?.data?.meta as { total?: number } | undefined)
            : undefined;
        const kQueuedMeta =
          kQueuedRes.status === 'fulfilled'
            ? (kQueuedRes.value?.data?.meta as { total?: number } | undefined)
            : undefined;
        const kPrepMeta =
          kPrepRes.status === 'fulfilled'
            ? (kPrepRes.value?.data?.meta as { total?: number } | undefined)
            : undefined;
        const tblSummary =
          tblRes.status === 'fulfilled'
            ? (tblRes.value?.data?.summary as { occupiedCount?: number } | undefined)
            : undefined;

        setCounts({
          activeOrders: Number(sumData?.activeOrders ?? 0),
          unpaidOrders: Number(unpaidMeta?.total ?? 0),
          kitchenQueue: Number(kQueuedMeta?.total ?? 0) + Number(kPrepMeta?.total ?? 0),
          occupiedTables: Number(tblSummary?.occupiedCount ?? 0),
        });
      } catch {
        // non-blocking flow counts
      }
    };
    void loadCounts();
    return () => {
      cancelled = true;
    };
  }, [tenant?._id, branchId, canPos, canKitchen, canTables, refreshTrigger]);

  const steps = [
    {
      id: 'pos' as const,
      step: '1',
      title: 'Take Order',
      subtitle: 'POS Terminal',
      to: '/pos',
      icon: ShoppingCart,
      visible: canPos,
      metric: counts.occupiedTables > 0 ? `${counts.occupiedTables} seated` : 'New order',
    },
    {
      id: 'tables' as const,
      step: '2',
      title: 'Tables',
      subtitle: 'Floor Seating',
      to: '/tables',
      icon: UtensilsCrossed,
      visible: canTables,
      metric: counts.occupiedTables > 0 ? `${counts.occupiedTables} occupied` : 'Floor map',
    },
    {
      id: 'kitchen' as const,
      step: '3',
      title: 'Kitchen',
      subtitle: 'Prep & Ready',
      to: '/kitchen',
      icon: ChefHat,
      visible: canKitchen,
      metric: counts.kitchenQueue > 0 ? `${counts.kitchenQueue} cooking` : 'Queue clear',
    },
    {
      id: 'orders' as const,
      step: '4',
      title: 'Orders',
      subtitle: 'Track & Serve',
      to: '/orders',
      icon: ClipboardList,
      visible: canPos,
      metric: counts.activeOrders > 0 ? `${counts.activeOrders} active` : 'All orders',
    },
    {
      id: 'payments' as const,
      step: '5',
      title: 'Payments',
      subtitle: 'Collect & QR',
      to: canFinance ? '/finance' : '/orders?paymentStatus=Unpaid',
      icon: CreditCard,
      visible: canFinance || canPos,
      metric: counts.unpaidOrders > 0 ? `${counts.unpaidOrders} unpaid` : 'All settled',
      attention: counts.unpaidOrders > 0,
    },
    {
      id: 'bills' as const,
      step: '6',
      title: 'Bills',
      subtitle: 'Print & Split',
      to: '/bills',
      icon: Receipt,
      visible: canPos,
      metric: 'Tax receipts',
    },
  ].filter((s) => s.visible && !isFeatureHidden(s.to));

  if (steps.length === 0) return null;

  return (
    <nav
      aria-label="Service workflow navigation"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5"
    >
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {steps.map((s, idx) => {
          const Icon = s.icon;
          const isCurrent = currentStage === s.id;
          return (
            <div key={s.id} className="flex items-center gap-1.5 shrink-0">
              <Link
                to={s.to}
                aria-current={isCurrent ? 'page' : undefined}
                className={`group flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors whitespace-nowrap shrink-0 ${
                  isCurrent
                    ? 'border-accent bg-accent-soft text-slate-900 dark:text-slate-100'
                    : 'border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-semibold shrink-0 ${
                    isCurrent
                      ? 'btn-accent'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <span className="leading-tight">
                  <span className="block text-xs font-semibold">
                    {s.step}. {s.title}
                  </span>
                  <span
                    className={`block text-[11px] tabular-nums ${
                      s.attention && !isCurrent
                        ? 'text-amber-600 dark:text-amber-400 font-medium'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {s.subtitle} · {s.metric}
                  </span>
                </span>
              </Link>
              {idx < steps.length - 1 && (
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700 shrink-0" />
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
