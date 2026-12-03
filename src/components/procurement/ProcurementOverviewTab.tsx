import { ArrowRight, CheckCircle2, ClipboardCheck, FileText, PackageCheck, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiClient } from '../../services/api';
import { useCurrency } from '../../utils/currency';
import { StatusIndicator } from './StatusIndicator';
import type {
  ProcurementDashboardData,
  ProcurementTabKey,
  ProcurementWorkflowData,
  WarehouseRef,
} from './types';

interface DashboardTabProps {
  data: ProcurementDashboardData | null;
  loading: boolean;
  onNavigateTab: (tab: ProcurementTabKey) => void;
  onOpenSupplierProfile: (supplierId: string) => void;
}

export function ProcurementDashboardTab({ data, loading, onNavigateTab, onOpenSupplierProfile }: DashboardTabProps) {
  const { format: formatMoney } = useCurrency();

  if (loading || !data) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        ))}
      </div>
    );
  }

  const { summary, spendByCategory, topVendors, recentActivity, attentionItems } = data;
  const maxCategorySpend = Math.max(1, ...spendByCategory.map((c) => c.spend));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Open PO Commitments</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums font-mono">
            {formatMoney(summary.openPoValue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.openPoCount} active orders · {formatMoney(summary.totalPoSpend)} total spend
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Unpaid Supplier AP</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums font-mono">
            {formatMoney(summary.unpaidApBalance)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.overdueInvoicesCount > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-medium">{summary.overdueInvoicesCount} overdue ({formatMoney(summary.overdueBalance)})</span>
            ) : (
              <span>All {summary.invoiceCount} invoices current</span>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Requisition Pipeline</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums font-mono">
            {summary.pendingPrCount + summary.approvedPrCount}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.pendingPrCount} awaiting approval · {summary.approvedPrCount} ready for PO
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Goods Receipts (GRN)</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums font-mono">
            {formatMoney(summary.grnTotalValue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.grnCount} receipts logged · {summary.qcHoldCount} QC hold
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Vendors &amp; RTV Credits</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums font-mono">
            {summary.activeSuppliersCount} <span className="text-sm font-normal text-slate-400">/ {summary.catalogSkusCount} SKUs</span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.returnsCount} returns · {formatMoney(summary.creditedReturnsValue)} credited
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Spend by Supply Category</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Active &amp; fulfilled purchase order volume</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('pos')}
              className="text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0"
            >
              View POs
            </button>
          </div>
          {spendByCategory.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No purchase order spend recorded yet.</p>
          ) : (
            <div className="space-y-3.5">
              {spendByCategory.map((cat) => {
                const pct = Math.max(8, Math.round((cat.spend / maxCategorySpend) * 100));
                return (
                  <div key={cat.category}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-200">{cat.category}</span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatMoney(cat.spend)} <span className="text-slate-400">({cat.orderCount} POs)</span>
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                      <div className="h-full bg-slate-800 dark:bg-slate-200 rounded-sm transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Procurement Action Queue</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Bottlenecks requiring manager approval, receiving, or AP settlement</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('workflow')}
              className="text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0"
            >
              Open Workflow
            </button>
          </div>
          {attentionItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              All requisitions, purchase orders, and vendor invoices are up to date.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {attentionItems.map((item, idx) => (
                <div key={`${item.kind}-${idx}`} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          item.severity === 'critical' ? 'bg-rose-500' : 'bg-amber-500'
                        }`}
                      />
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{item.title}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 pl-3.5 mt-0.5 truncate">{item.detail}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab(item.tab)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <span>Review</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Vendor Performance Scorecard</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Select a vendor to inspect their profile &amp; ledger</p>
            </div>
            <button type="button" onClick={() => onNavigateTab('suppliers')} className="text-xs font-medium text-accent hover:underline">
              All Vendors
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Vendor</th>
                  <th className="py-2.5 px-4 font-medium text-right">On-Time</th>
                  <th className="py-2.5 px-4 font-medium text-right">PO Spend</th>
                  <th className="py-2.5 px-4 font-medium text-right">Open AP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {topVendors.map((v) => (
                  <tr key={v.supplierName} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4">
                      {v.supplierId ? (
                        <button
                          type="button"
                          onClick={() => onOpenSupplierProfile(v.supplierId)}
                          className="font-medium text-slate-900 dark:text-slate-100 hover:text-accent hover:underline text-left"
                        >
                          {v.supplierName}
                        </button>
                      ) : (
                        <span className="font-medium text-slate-900 dark:text-slate-100">{v.supplierName}</span>
                      )}
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {v.category} · {v.poCount} POs · ★ {v.rating.toFixed(1)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {v.onTimeDeliveryRate}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatMoney(v.totalSpend)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatMoney(v.openBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Supply &amp; AP Activity</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Unified chronological stream across PRs, POs, GRNs, Invoices &amp; Returns</p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentActivity.map((act) => (
              <div key={`${act.docType}-${act.id}`} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{act.docNumber}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">{act.docType}</span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 truncate mt-0.5">{act.party}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">{formatMoney(act.amount)}</div>
                  <div className="mt-0.5 flex justify-end">
                    <StatusIndicator status={act.status} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface WorkflowTabProps {
  workflow: ProcurementWorkflowData | null;
  warehouses: WarehouseRef[];
  canWrite: boolean;
  loading: boolean;
  onRefresh: () => void;
  onNavigateTab: (tab: ProcurementTabKey) => void;
  onApprovePr: (id: string) => Promise<void>;
  onConvertPr: (prId: string) => void;
  onApprovePo: (id: string) => Promise<void>;
  onReceivePo: (poId: string) => void;
  onPayInvoice: (invId: string, balanceDue: number, invoiceNumber: string) => void;
}

export function ProcurementWorkflowTab({
  workflow,
  warehouses,
  canWrite,
  loading,
  onRefresh,
  onNavigateTab,
  onApprovePr,
  onConvertPr,
  onApprovePo,
  onReceivePo,
  onPayInvoice,
}: WorkflowTabProps) {
  const { format: formatMoney, symbol: currencySymbol } = useCurrency();
  const [autoApproveLimit, setAutoApproveLimit] = useState(1200);
  const [requireReqApproval, setRequireReqApproval] = useState(true);
  const [requireGrnBeforeInvoice, setRequireGrnBeforeInvoice] = useState(true);
  const [tolerancePct, setTolerancePct] = useState(2.5);
  const [defaultTerms, setDefaultTerms] = useState('Net 15');
  const [defaultTaxPct, setDefaultTaxPct] = useState(13);
  const [defaultWhId, setDefaultWhId] = useState('');
  const [enableQc, setEnableQc] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (!workflow?.settings) return;
    const s = workflow.settings;
    setAutoApproveLimit(s.autoApproveLimit ?? 1200);
    setRequireReqApproval(Boolean(s.requireRequisitionApproval));
    setRequireGrnBeforeInvoice(Boolean(s.requireGrnBeforeInvoice));
    setTolerancePct(s.threeWayMatchTolerancePct ?? 2.5);
    setDefaultTerms(s.defaultPaymentTerms || 'Net 15');
    setDefaultTaxPct(s.defaultTaxRatePct ?? 13);
    setDefaultWhId(s.defaultWarehouseId || warehouses[0]?._id || '');
    setEnableQc(Boolean(s.enableQcInspection));
  }, [workflow, warehouses]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await apiClient.patch('/supply/procurement/workflow', {
        autoApproveLimit,
        requireRequisitionApproval: requireReqApproval,
        requireGrnBeforeInvoice,
        threeWayMatchTolerancePct: tolerancePct,
        defaultPaymentTerms: defaultTerms,
        defaultTaxRatePct: defaultTaxPct,
        defaultWarehouseId: defaultWhId || undefined,
        enableQcInspection: enableQc,
      });
      setSavedMsg('Procurement policy updated');
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  if (loading || !workflow) {
    return <div className="h-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />;
  }

  const stageIcons = [ClipboardCheck, ShieldCheck, FileText, PackageCheck, CheckCircle2, RotateCcw];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">End-to-End Procure-to-Pay (P2P) Pipeline</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click any stage to open its dedicated ledger or execute pending handoffs below.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3">
          {workflow.stages.map((st, idx) => {
            const Icon = stageIcons[idx % stageIcons.length]!;
            return (
              <button
                key={st.stageKey}
                type="button"
                onClick={() => onNavigateTab(st.tab)}
                className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-950/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                  <Icon className="w-4 h-4" />
                  <span className="font-mono text-[11px] tabular-nums">{st.totalCount} docs</span>
                </div>
                <div className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">{st.title}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(st.value)}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {st.openCount} open · {st.readyCount} ready
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">Live Stage Handoff Queue</h3>
            <div className="space-y-4">
              {workflow.queue.submittedRequisitions.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Requisitions Awaiting Approval ({workflow.queue.submittedRequisitions.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {workflow.queue.submittedRequisitions.map((pr) => (
                      <div key={pr._id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{pr.prNumber}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="text-slate-700 dark:text-slate-300">{pr.departmentName}</span>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                            {pr.requestedBy} · Needed {pr.neededByDate} · {formatMoney(pr.estimatedTotal)}
                          </div>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => onApprovePr(pr._id)}
                            className="btn-accent px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0"
                          >
                            Approve PR
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {workflow.queue.approvedRequisitions.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Approved Requisitions Ready for PO Conversion ({workflow.queue.approvedRequisitions.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {workflow.queue.approvedRequisitions.map((pr) => (
                      <div key={pr._id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{pr.prNumber}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="text-slate-700 dark:text-slate-300">{pr.departmentName}</span>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                            {pr.lines.length} line items · Est. {formatMoney(pr.estimatedTotal)}
                          </div>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => onConvertPr(pr._id)}
                            className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                          >
                            Convert to PO
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {workflow.queue.pendingApprovalPos.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Purchase Orders Awaiting Authorization ({workflow.queue.pendingApprovalPos.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {workflow.queue.pendingApprovalPos.map((po) => (
                      <div key={po._id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{po.poNumber}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="text-slate-700 dark:text-slate-300">{po.supplierName}</span>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatMoney(po.totalAmount)} · Expected {po.expectedDate}
                          </div>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => onApprovePo(po._id)}
                            className="btn-accent px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0"
                          >
                            Approve &amp; Dispatch
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {workflow.queue.awaitingDeliveryPos.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Open POs Awaiting Goods Receipt (GRN) ({workflow.queue.awaitingDeliveryPos.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {workflow.queue.awaitingDeliveryPos.map((po) => (
                      <div key={po._id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{po.poNumber}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="text-slate-700 dark:text-slate-300">{po.supplierName}</span>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                            <StatusIndicator status={po.status} /> · {formatMoney(po.totalAmount)}
                          </div>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => onReceivePo(po._id)}
                            className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                          >
                            Receive GRN
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {workflow.queue.pendingInvoices.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Unsettled Supplier Invoices ({workflow.queue.pendingInvoices.length})
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {workflow.queue.pendingInvoices.map((inv) => (
                      <div key={inv._id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{inv.invoiceNumber}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="text-slate-700 dark:text-slate-300">{inv.supplierName}</span>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                            Due {inv.dueDate} · Balance {formatMoney(inv.balanceDue)} · {inv.matchStatus}
                          </div>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => onPayInvoice(inv._id, inv.balanceDue, inv.invoiceNumber)}
                            className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                          >
                            Pay Balance
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Procurement Policy &amp; Controls</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Approval thresholds, 3-way match tolerance, and defaults</p>
              </div>
              {savedMsg && <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{savedMsg}</span>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Auto-Approve PO Limit ({currencySymbol})
                </label>
                <input
                  type="number"
                  min={0}
                  step="50"
                  disabled={!canWrite}
                  value={autoApproveLimit}
                  onChange={(e) => setAutoApproveLimit(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">3-Way Match Tolerance (%)</label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step="0.5"
                  disabled={!canWrite}
                  value={tolerancePct}
                  onChange={(e) => setTolerancePct(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Default Payment Terms</label>
                <select
                  disabled={!canWrite}
                  value={defaultTerms}
                  onChange={(e) => setDefaultTerms(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="COD">COD</option>
                  <option value="Net 7">Net 7</option>
                  <option value="Net 15">Net 15</option>
                  <option value="Net 30">Net 30</option>
                  <option value="Net 45">Net 45</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Default Tax / VAT (%)</label>
                <input
                  type="number"
                  min={0}
                  max={35}
                  step="0.5"
                  disabled={!canWrite}
                  value={defaultTaxPct}
                  onChange={(e) => setDefaultTaxPct(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Default Receiving Warehouse</label>
              <select
                disabled={!canWrite}
                value={defaultWhId}
                onChange={(e) => setDefaultWhId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {warehouses.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name} ({w.warehouseType})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2.5 pt-1 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={requireReqApproval}
                  onChange={(e) => setRequireReqApproval(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>Require manager approval on submitted Purchase Requisitions</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={requireGrnBeforeInvoice}
                  onChange={(e) => setRequireGrnBeforeInvoice(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>Enforce Goods Receipt (GRN) check before invoice matching</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={enableQc}
                  onChange={(e) => setEnableQc(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>Enable dock QC inspection &amp; rejected quantity logging on GRNs</span>
              </label>
            </div>

            {canWrite && (
              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Policy Rules'}</span>
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
