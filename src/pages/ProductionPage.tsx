import type { PaginationMeta } from '@restro/shared';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  FlaskConical,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { DataTable, type DataColumn } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant } from '../store/selectors';
import { useCurrency } from '../utils/currency';

type ProductionTab = 'dashboard' | 'batches' | 'plans' | 'simulator' | 'recipes';

interface ProductionRow {
  _id: string;
  batchCode: string;
  productName: string;
  department: string;
  plannedQty: number;
  producedQty: number;
  wasteQty: number;
  unit: string;
  leadChef: string;
  recipeCode?: string;
  batchCost?: number;
  status: 'Planned' | 'In Progress' | 'Completed' | 'Cancelled';
  createdAt: string;
}

interface RecipeIngredient {
  inventoryItemId: string;
  itemName: string;
  sku: string;
  qty: number;
  unit: string;
  unitCost: number;
}

interface RecipeRow {
  _id: string;
  recipeCode: string;
  name: string;
  outputItemId?: string;
  outputItemName: string;
  department: string;
  yieldQty: number;
  yieldUnit: string;
  prepTimeMinutes: number;
  laborCostPerBatch: number;
  overheadCostPerBatch: number;
  ingredients: RecipeIngredient[];
  instructions?: string;
  isActive: boolean;
}

interface PlanRow {
  _id: string;
  planCode: string;
  title: string;
  planDate: string;
  shift: 'Morning' | 'Afternoon' | 'Night';
  department: string;
  assignedLead: string;
  priority: 'Normal' | 'High';
  status: 'Draft' | 'Scheduled' | 'In Execution' | 'Completed';
  notes?: string;
  items: Array<{ recipeId: string; recipeCode: string; productName: string; targetBatches: number; targetQty: number; unit: string }>;
}

interface InventoryOption {
  _id: string;
  name: string;
  sku: string;
  unit: string;
  unitCost: number;
  currentStock: number;
}

interface DashboardData {
  summary: {
    totalBatches: number;
    plannedCount: number;
    inProgressCount: number;
    completedCount: number;
    totalPlannedQty: number;
    totalProducedQty: number;
    totalWasteQty: number;
    yieldPct: number;
    wastePct: number;
    activeRecipes: number;
    activePlans: number;
  };
  departmentBreakdown: Array<{ department: string; batches: number; plannedQty: number; producedQty: number; wasteQty: number }>;
  recentBatches: ProductionRow[];
  upcomingPlans: PlanRow[];
}

interface SimulationResult {
  feasible: boolean;
  shortagesCount: number;
  totals: {
    materialCost: number;
    laborCost: number;
    overheadCost: number;
    totalProductionCost: number;
    estimatedOutputRevenue: number;
    projectedMarginPct: number;
    estimatedPrepMinutes: number;
  };
  recipeBreakdown: Array<{
    recipeId: string;
    recipeCode: string;
    name: string;
    department: string;
    batchMultiplier: number;
    outputQty: number;
    yieldUnit: string;
    materialCost: number;
    laborCost: number;
    overheadCost: number;
    totalBatchCost: number;
    unitCost: number;
    estimatedSellingPrice: number;
    estimatedRevenue: number;
  }>;
  ingredientRequirements: Array<{
    inventoryItemId: string;
    itemName: string;
    sku: string;
    unit: string;
    requiredQty: number;
    availableStock: number;
    unitCost: number;
    totalCost: number;
    shortageQty: number;
    status: 'Sufficient' | 'Low Margin' | 'Shortage';
  }>;
}

const TABS: Array<{ id: ProductionTab; label: string; icon: ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard', icon: <Activity className="w-3.5 h-3.5" /> },
  { id: 'batches', label: 'Batches', icon: <Play className="w-3.5 h-3.5" /> },
  { id: 'plans', label: 'Production Plans', icon: <CalendarRange className="w-3.5 h-3.5" /> },
  { id: 'simulator', label: 'Production Simulator', icon: <FlaskConical className="w-3.5 h-3.5" /> },
  { id: 'recipes', label: 'Recipes (BOM)', icon: <BookOpen className="w-3.5 h-3.5" /> },
];

export function ProductionPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const { format } = useCurrency();

  const [tab, setTab] = useState<ProductionTab>('dashboard');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [batches, setBatches] = useState<ProductionRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [recipes, setRecipes] = useState<RecipeRow[]>([]);
  const [pagedPlans, setPagedPlans] = useState<PlanRow[]>([]);
  const [plansMeta, setPlansMeta] = useState<PaginationMeta>({ page: 1, limit: 8, total: 0, totalPages: 1 });
  const [plansPage, setPlansPage] = useState(1);
  const [plansSearch, setPlansSearch] = useState('');
  const [plansStatus, setPlansStatus] = useState('All');
  const [plansSortBy, setPlansSortBy] = useState('planDate');
  const [plansSortOrder, setPlansSortOrder] = useState<'asc' | 'desc'>('desc');

  const [pagedRecipes, setPagedRecipes] = useState<RecipeRow[]>([]);
  const [recipesMeta, setRecipesMeta] = useState<PaginationMeta>({ page: 1, limit: 8, total: 0, totalPages: 1 });
  const [recipesPage, setRecipesPage] = useState(1);
  const [recipesSearch, setRecipesSearch] = useState('');
  const [recipesStatus, setRecipesStatus] = useState('All');
  const [recipesSortBy, setRecipesSortBy] = useState('name');
  const [recipesSortOrder, setRecipesSortOrder] = useState<'asc' | 'desc'>('asc');

  const [simReqSearch, setSimReqSearch] = useState('');
  const [simReqStatus, setSimReqStatus] = useState('All');
  const [simReqSortBy, setSimReqSortBy] = useState<'itemName' | 'requiredQty' | 'availableStock' | 'shortageQty' | 'totalCost' | 'status'>('shortageQty');
  const [simReqSortOrder, setSimReqSortOrder] = useState<'asc' | 'desc'>('desc');
  const [simReqPage, setSimReqPage] = useState(1);

  const [inventoryItems, setInventoryItems] = useState<InventoryOption[]>([]);
  const [toast, setToast] = useState('');

  // Batch modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [selectedRecipeForBatch, setSelectedRecipeForBatch] = useState('');
  const [batchForm, setBatchForm] = useState({
    productName: '',
    department: 'Bakery & Pastry Lab',
    plannedQty: 40,
    unit: 'loaves',
    leadChef: '',
    notes: '',
  });

  // Plan modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planTitle, setPlanTitle] = useState('');
  const [planDate, setPlanDate] = useState(new Date().toISOString().slice(0, 10));
  const [planShift, setPlanShift] = useState<'Morning' | 'Afternoon' | 'Night'>('Morning');
  const [planDepartment, setPlanDepartment] = useState('Bakery & Pastry Lab');
  const [planPriority, setPlanPriority] = useState<'Normal' | 'High'>('Normal');
  const [planLines, setPlanLines] = useState<Array<{ recipeId: string; targetBatches: number }>>([]);

  // Recipe modal
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [recipeForm, setRecipeForm] = useState({
    name: '',
    outputItemName: '',
    department: 'Bakery & Pastry Lab',
    yieldQty: 24,
    yieldUnit: 'units',
    prepTimeMinutes: 60,
    laborCostPerBatch: 18,
    overheadCostPerBatch: 6,
    instructions: '',
  });
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredient[]>([]);

  // Simulator state
  const [simScenarios, setSimScenarios] = useState<Array<{ recipeId: string; batchMultiplier: number }>>([]);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  const loadBatchesAndSummary = () => {
    setLoading(true);
    Promise.all([
      apiClient.get('/operations/production/dashboard'),
      apiClient.get('/operations/production', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          sortBy,
          sortOrder,
        },
      }),
      apiClient.get('/operations/production/recipes', { params: { limit: 100 } }),
      apiClient.get('/supply/inventory', { params: { limit: 100 } }),
    ])
      .then(([dashRes, batchRes, rcpRes, invRes]) => {
        setDashboard(dashRes.data);
        setBatches(batchRes.data.items ?? []);
        setMeta(batchRes.data.meta ?? { page: 1, limit: 10, total: 0, totalPages: 1 });
        const loadedRecipes = (rcpRes.data.items ?? []) as RecipeRow[];
        setRecipes(loadedRecipes);
        setInventoryItems(invRes.data.items ?? []);
        if (simScenarios.length === 0 && loadedRecipes.length > 0) {
          setSimScenarios([{ recipeId: loadedRecipes[0]._id, batchMultiplier: 1 }]);
        }
      })
      .finally(() => setLoading(false));
  };

  const loadPlansTab = () => {
    apiClient
      .get('/operations/production/plans', {
        params: {
          page: plansPage,
          limit: 8,
          search: plansSearch || undefined,
          status: plansStatus !== 'All' ? plansStatus : undefined,
          sortBy: plansSortBy,
          sortOrder: plansSortOrder,
        },
      })
      .then((res) => {
        setPagedPlans(res.data.items ?? []);
        setPlansMeta(res.data.meta ?? { page: 1, limit: 8, total: 0, totalPages: 1 });
      });
  };

  const loadRecipesTab = () => {
    apiClient
      .get('/operations/production/recipes', {
        params: {
          page: recipesPage,
          limit: 8,
          search: recipesSearch || undefined,
          status: recipesStatus !== 'All' ? recipesStatus : undefined,
          sortBy: recipesSortBy,
          sortOrder: recipesSortOrder,
        },
      })
      .then((res) => {
        setPagedRecipes(res.data.items ?? []);
        setRecipesMeta(res.data.meta ?? { page: 1, limit: 8, total: 0, totalPages: 1 });
      });
  };

  useEffect(() => {
    loadBatchesAndSummary();
  }, [page, search, statusFilter, sortBy, sortOrder, tenant?._id]);

  useEffect(() => {
    loadPlansTab();
  }, [plansPage, plansSearch, plansStatus, plansSortBy, plansSortOrder, tenant?._id]);

  useEffect(() => {
    loadRecipesTab();
  }, [recipesPage, recipesSearch, recipesStatus, recipesSortBy, recipesSortOrder, tenant?._id]);

  const handleCreateBatch = async (e: FormEvent) => {
    e.preventDefault();
    const rcp = recipes.find((r) => r._id === selectedRecipeForBatch);
    const matCost = rcp
      ? rcp.ingredients.reduce((s, i) => s + i.qty * i.unitCost, 0) + (rcp.laborCostPerBatch || 0) + (rcp.overheadCostPerBatch || 0)
      : 0;
    await apiClient.post('/operations/production', {
      ...batchForm,
      recipeId: rcp?._id,
      recipeCode: rcp?.recipeCode,
      batchCost: Number(matCost.toFixed(2)),
    });
    setBatchModalOpen(false);
    showToast('Production batch queued.');
    loadBatchesAndSummary();
  };

  const updateBatchStatus = async (row: ProductionRow, status: ProductionRow['status']) => {
    await apiClient.patch(`/operations/production/${row._id}`, {
      status,
      producedQty: status === 'Completed' ? Math.max(0, row.plannedQty - 1) : row.producedQty,
      wasteQty: status === 'Completed' ? 1 : row.wasteQty,
    });
    loadBatchesAndSummary();
  };

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim() || planLines.length === 0) return;
    const items = planLines.map((ln) => {
      const rcp = recipes.find((r) => r._id === ln.recipeId)!;
      return {
        recipeId: rcp._id,
        recipeCode: rcp.recipeCode,
        productName: rcp.outputItemName || rcp.name,
        targetBatches: ln.targetBatches,
        targetQty: Math.round(rcp.yieldQty * ln.targetBatches),
        unit: rcp.yieldUnit,
      };
    });
    await apiClient.post('/operations/production/plans', {
      title: planTitle,
      planDate,
      shift: planShift,
      department: planDepartment,
      priority: planPriority,
      items,
    });
    setPlanModalOpen(false);
    setPlanTitle('');
    setPlanLines([]);
    showToast('Production plan scheduled.');
    loadBatchesAndSummary();
    loadPlansTab();
  };

  const handleGenerateBatchesFromPlan = async (planId: string) => {
    const res = await apiClient.post(`/operations/production/plans/${planId}/generate-batches`);
    showToast(`Generated ${res.data.generatedBatches?.length ?? 0} production batch(es) from plan.`);
    loadBatchesAndSummary();
    loadPlansTab();
    setTab('batches');
  };

  const handleCreateRecipe = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/production/recipes', {
      ...recipeForm,
      outputItemName: recipeForm.outputItemName || recipeForm.name,
      ingredients: recipeIngredients,
    });
    setRecipeModalOpen(false);
    setRecipeForm({
      name: '',
      outputItemName: '',
      department: 'Bakery & Pastry Lab',
      yieldQty: 24,
      yieldUnit: 'units',
      prepTimeMinutes: 60,
      laborCostPerBatch: 18,
      overheadCostPerBatch: 6,
      instructions: '',
    });
    setRecipeIngredients([]);
    showToast('BOM recipe saved.');
    loadBatchesAndSummary();
    loadRecipesTab();
  };

  const runSimulation = async () => {
    const valid = simScenarios.filter((s) => s.recipeId);
    if (valid.length === 0) return;
    setSimLoading(true);
    try {
      const res = await apiClient.post('/operations/production/simulate', { scenarios: valid });
      setSimResult(res.data);
      setSimReqPage(1);
    } finally {
      setSimLoading(false);
    }
  };

  const createPlanFromSimulation = async () => {
    if (!simResult || simResult.recipeBreakdown.length === 0) return;
    await apiClient.post('/operations/production/plans', {
      title: `Simulated Run · ${new Date().toISOString().slice(0, 10)}`,
      planDate: new Date().toISOString().slice(0, 10),
      shift: 'Morning',
      department: simResult.recipeBreakdown[0].department,
      priority: 'Normal',
      items: simResult.recipeBreakdown.map((rb) => ({
        recipeId: rb.recipeId,
        recipeCode: rb.recipeCode,
        productName: rb.name,
        targetBatches: rb.batchMultiplier,
        targetQty: Math.round(rb.outputQty),
        unit: rb.yieldUnit,
      })),
    });
    showToast('Converted simulation into a scheduled Production Plan.');
    loadBatchesAndSummary();
    loadPlansTab();
    setTab('plans');
  };

  const simFilteredReqs = useMemo(() => {
    const all = simResult?.ingredientRequirements ?? [];
    const q = simReqSearch.trim().toLowerCase();
    const filtered = all.filter((ing) => {
      if (simReqStatus !== 'All' && ing.status !== simReqStatus) return false;
      if (q && !ing.itemName.toLowerCase().includes(q) && !(ing.sku || '').toLowerCase().includes(q)) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      const av = a[simReqSortBy];
      const bv = b[simReqSortBy];
      const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv));
      return simReqSortOrder === 'asc' ? cmp : -cmp;
    });
  }, [simResult, simReqSearch, simReqStatus, simReqSortBy, simReqSortOrder]);

  const simReqLimit = 8;
  const simReqTotalPages = Math.max(1, Math.ceil(simFilteredReqs.length / simReqLimit));
  const simReqPageSafe = Math.min(simReqPage, simReqTotalPages);
  const simReqRows = simFilteredReqs.slice((simReqPageSafe - 1) * simReqLimit, simReqPageSafe * simReqLimit);

  const batchColumns: DataColumn<ProductionRow>[] = [
    {
      key: 'batchCode',
      label: 'Batch & Recipe',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold">{r.batchCode}</div>
          {r.recipeCode && <div className="text-[11px] font-mono text-slate-500">{r.recipeCode}</div>}
        </div>
      ),
    },
    { key: 'productName', label: 'Product', sortable: true, render: (r) => <span className="font-medium text-xs">{r.productName}</span> },
    { key: 'department', label: 'Department', sortable: true, render: (r) => <span className="text-xs text-slate-500">{r.department}</span> },
    { key: 'plannedQty', label: 'Planned', align: 'right', sortable: true, render: (r) => <span className="tabular-nums text-xs">{r.plannedQty} {r.unit}</span> },
    { key: 'producedQty', label: 'Produced / Waste', align: 'right', sortable: true, render: (r) => <span className="tabular-nums text-xs">{r.producedQty} / {r.wasteQty}</span> },
    { key: 'batchCost', label: 'Batch Cost', align: 'right', render: (r) => <span className="tabular-nums text-xs font-medium">{r.batchCost ? format(r.batchCost) : '-'}</span> },
    { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-slate-100 dark:bg-slate-800">{r.status}</span> },
    {
      key: 'actions',
      label: 'Workflow',
      align: 'right',
      render: (r) => (
        <div className="inline-flex gap-1.5">
          {r.status === 'Planned' && (
            <button type="button" onClick={() => updateBatchStatus(r, 'In Progress')} className="px-2.5 py-1 text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-md">
              Start
            </button>
          )}
          {r.status === 'In Progress' && (
            <button type="button" onClick={() => updateBatchStatus(r, 'Completed')} className="px-2.5 py-1 text-xs font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-md">
              Complete
            </button>
          )}
          {(r.status === 'Planned' || r.status === 'In Progress') && (
            <button type="button" onClick={() => updateBatchStatus(r, 'Cancelled')} className="px-2 py-1 text-xs text-red-600 border border-slate-200 dark:border-slate-700 rounded-md">
              Cancel
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Management"
        subtitle="Central commissary batches, scheduled production plans, ingredient shortage simulator, and BOM recipes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPlanLines(recipes[0] ? [{ recipeId: recipes[0]._id, targetBatches: 1 }] : []);
                setPlanModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span>New Plan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const r = recipes[0];
                setSelectedRecipeForBatch(r?._id || '');
                if (r) {
                  setBatchForm({
                    productName: r.outputItemName || r.name,
                    department: r.department,
                    plannedQty: r.yieldQty,
                    unit: r.yieldUnit,
                    leadChef: '',
                    notes: '',
                  });
                }
                setBatchModalOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Schedule Batch</span>
            </button>
          </div>
        }
      />

      {toast && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              tab === t.id
                ? 'bg-accent text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* 1. DASHBOARD */}
      {tab === 'dashboard' && dashboard && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Batches</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{dashboard.summary.totalBatches}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">In Progress / Planned</div>
              <div className="mt-1 text-2xl font-semibold text-amber-600 tabular-nums">
                {dashboard.summary.inProgressCount} <span className="text-sm text-slate-400">/ {dashboard.summary.plannedCount}</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Yield Efficiency</div>
              <div className="mt-1 text-2xl font-semibold text-emerald-600 tabular-nums">{dashboard.summary.yieldPct}%</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Waste Rate</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{dashboard.summary.wastePct}%</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Active Recipes</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{dashboard.summary.activeRecipes}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Active Plans</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{dashboard.summary.activePlans}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="text-sm font-semibold">Department Output Breakdown</div>
              {dashboard.departmentBreakdown.map((d) => (
                <div key={d.department} className="flex items-center justify-between text-xs py-2 border-b border-slate-100 dark:border-slate-800 last:border-none">
                  <div>
                    <div className="font-medium">{d.department}</div>
                    <div className="text-[11px] text-slate-500">{d.batches} batch(es)</div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-semibold">{d.producedQty} produced / {d.plannedQty} planned</div>
                    <div className="text-[11px] text-slate-500">Waste: {d.wasteQty}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="text-sm font-semibold">Upcoming Production Plans</div>
              {dashboard.upcomingPlans.map((p) => (
                <div key={p._id} className="flex items-center justify-between text-xs py-2 border-b border-slate-100 dark:border-slate-800 last:border-none">
                  <div>
                    <div className="font-medium">{p.title}</div>
                    <div className="text-[11px] text-slate-500">{p.planCode} · {p.planDate} ({p.shift})</div>
                  </div>
                  <span className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded">{p.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. BATCHES */}
      {tab === 'batches' && (
        <DataTable
          columns={batchColumns}
          rows={batches}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(val) => {
            setPage(1);
            setSearch(val);
          }}
          searchPlaceholder="Search batch code, product, lead chef..."
          filterOptions={['All', 'Planned', 'In Progress', 'Completed', 'Cancelled']}
          activeFilter={statusFilter}
          onFilterChange={(val) => {
            setPage(1);
            setStatusFilter(val);
          }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(f) => {
            setSortOrder((prev) => (sortBy === f && prev === 'asc' ? 'desc' : 'asc'));
            setSortBy(f);
            setPage(1);
          }}
          meta={meta}
          onPageChange={setPage}
        />
      )}

      {/* 3. PRODUCTION PLANS */}
      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={plansSearch}
                onChange={(e) => { setPlansSearch(e.target.value); setPlansPage(1); }}
                placeholder="Search plan code, title, department, lead..."
                className="w-64 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <select
                value={plansStatus}
                onChange={(e) => { setPlansStatus(e.target.value); setPlansPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {['All', 'Draft', 'Scheduled', 'In Execution', 'Completed'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <select
                value={`${plansSortBy}:${plansSortOrder}`}
                onChange={(e) => {
                  const [f, o] = e.target.value.split(':');
                  setPlansSortBy(f);
                  setPlansSortOrder(o as 'asc' | 'desc');
                  setPlansPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="planDate:desc">Newest Date</option>
                <option value="planDate:asc">Oldest Date</option>
                <option value="title:asc">Title A–Z</option>
                <option value="priority:desc">Priority High–Low</option>
                <option value="status:asc">Status A–Z</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                setPlanLines(recipes[0] ? [{ recipeId: recipes[0]._id, targetBatches: 1 }] : []);
                setPlanModalOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" /><span>Create Plan</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pagedPlans.map((plan) => (
              <div key={plan._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="font-mono text-xs text-slate-500">{plan.planCode} · {plan.planDate} · {plan.shift}</div>
                    <h3 className="text-sm font-semibold mt-0.5">{plan.title}</h3>
                    <div className="text-xs text-slate-500">{plan.department} · Lead: {plan.assignedLead}</div>
                  </div>
                  <span className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 rounded-md">{plan.status}</span>
                </div>
                <div className="bg-slate-50 dark:bg-slate-950 rounded-lg p-3 space-y-1 text-xs">
                  {plan.items.map((ln, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>{ln.productName} ({ln.targetBatches}× batch)</span>
                      <span className="font-mono font-medium">{ln.targetQty} {ln.unit}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-[11px] text-slate-500">Priority: {plan.priority}</span>
                  <div className="flex gap-2">
                    {plan.status !== 'Completed' && (
                      <button
                        type="button"
                        onClick={() => handleGenerateBatchesFromPlan(plan._id)}
                        className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md"
                      >
                        <Play className="w-3 h-3" /><span>Generate Batches</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {pagedPlans.length === 0 && (
              <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
                No production plans match your filters.
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span>Page {plansMeta.page} of {plansMeta.totalPages} ({plansMeta.total} plans)</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={plansMeta.page <= 1}
                onClick={() => setPlansPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={plansMeta.page >= plansMeta.totalPages}
                onClick={() => setPlansPage((p) => p + 1)}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. PRODUCTION SIMULATOR */}
      {tab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit">
            <div>
              <h3 className="text-sm font-semibold">What-If Scenario Builder</h3>
              <p className="text-xs text-slate-500 mt-0.5">Select recipes and batch multipliers to test ingredient availability, costs, and margin.</p>
            </div>

            <div className="space-y-2.5">
              {simScenarios.map((sc, idx) => (
                <div key={idx} className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                  <select
                    value={sc.recipeId}
                    onChange={(e) =>
                      setSimScenarios((prev) => prev.map((x, i) => (i === idx ? { ...x, recipeId: e.target.value } : x)))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    {recipes.map((r) => (
                      <option key={r._id} value={r._id}>{r.name} ({r.yieldQty} {r.yieldUnit}/batch)</option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] text-slate-500">Batch Multiplier</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.5"
                        min={0.5}
                        value={sc.batchMultiplier}
                        onChange={(e) =>
                          setSimScenarios((prev) => prev.map((x, i) => (i === idx ? { ...x, batchMultiplier: Number(e.target.value) } : x)))
                        }
                        className="w-20 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-right"
                      />
                      {simScenarios.length > 1 && (
                        <button type="button" onClick={() => setSimScenarios((prev) => prev.filter((_, i) => i !== idx))} className="text-red-600 p-1">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => recipes[0] && setSimScenarios((prev) => [...prev, { recipeId: recipes[0]._id, batchMultiplier: 1 }])}
                className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                + Add Recipe Line
              </button>
              <button
                type="button"
                disabled={simLoading || simScenarios.length === 0}
                onClick={runSimulation}
                className="btn-accent flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                <span>{simLoading ? 'Simulating...' : 'Run Simulation'}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-4">
            {!simResult ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
                Add one or more recipes and click <strong>Run Simulation</strong> to inspect live BOM ingredient feasibility and unit costing.
              </div>
            ) : (
              <>
                <div className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${simResult.feasible ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800' : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800'}`}>
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {simResult.feasible ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-red-600" />}
                    <span>
                      {simResult.feasible
                        ? 'Feasible — All raw ingredients available in warehouse inventory.'
                        : `${simResult.shortagesCount} ingredient shortage(s) detected against current available stock.`}
                    </span>
                  </div>
                  <button type="button" onClick={createPlanFromSimulation} className="btn-accent px-3 py-1.5 text-xs font-medium rounded-md">
                    Convert to Production Plan
                  </button>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="text-[11px] text-slate-500">Material + Labor + OH</div>
                    <div className="mt-1 text-base font-semibold tabular-nums">{format(simResult.totals.totalProductionCost)}</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="text-[11px] text-slate-500">Est. Output Value</div>
                    <div className="mt-1 text-base font-semibold text-emerald-600 tabular-nums">{format(simResult.totals.estimatedOutputRevenue)}</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="text-[11px] text-slate-500">Projected Margin</div>
                    <div className="mt-1 text-base font-semibold tabular-nums">{simResult.totals.projectedMarginPct}%</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="text-[11px] text-slate-500">Est. Prep Time</div>
                    <div className="mt-1 text-base font-semibold tabular-nums">{simResult.totals.estimatedPrepMinutes} min</div>
                  </div>
                </div>

                <DataTable
                  rows={simReqRows}
                  rowKey={(ing) => ing.sku || ing.itemName}
                  search={simReqSearch}
                  onSearchChange={(v) => { setSimReqSearch(v); setSimReqPage(1); }}
                  searchPlaceholder="Search required ingredient or SKU..."
                  filterOptions={['All', 'Sufficient', 'Low Margin', 'Shortage']}
                  activeFilter={simReqStatus}
                  onFilterChange={(v) => { setSimReqStatus(v); setSimReqPage(1); }}
                  sortBy={simReqSortBy}
                  sortOrder={simReqSortOrder}
                  onSortChange={(f) => {
                    const field = f as typeof simReqSortBy;
                    setSimReqSortOrder((prev) => (simReqSortBy === field && prev === 'asc' ? 'desc' : 'asc'));
                    setSimReqSortBy(field);
                    setSimReqPage(1);
                  }}
                  meta={{
                    page: simReqPageSafe,
                    limit: simReqLimit,
                    total: simFilteredReqs.length,
                    totalPages: simReqTotalPages,
                  }}
                  onPageChange={setSimReqPage}
                  columns={[
                    {
                      key: 'itemName',
                      label: 'Ingredient',
                      sortable: true,
                      render: (ing) => (
                        <span className="font-medium text-xs">
                          {ing.itemName} <span className="text-[11px] font-mono text-slate-500">({ing.sku})</span>
                        </span>
                      ),
                    },
                    { key: 'requiredQty', label: 'Required', align: 'right', sortable: true, render: (ing) => <span className="tabular-nums text-xs">{ing.requiredQty} {ing.unit}</span> },
                    { key: 'availableStock', label: 'Available', align: 'right', sortable: true, render: (ing) => <span className="tabular-nums text-xs">{ing.availableStock} {ing.unit}</span> },
                    { key: 'shortageQty', label: 'Shortage', align: 'right', sortable: true, render: (ing) => <span className="tabular-nums text-xs text-red-600 font-semibold">{ing.shortageQty > 0 ? `${ing.shortageQty} ${ing.unit}` : '-'}</span> },
                    { key: 'totalCost', label: 'Cost', align: 'right', sortable: true, render: (ing) => <span className="tabular-nums text-xs">{format(ing.totalCost)}</span> },
                    {
                      key: 'status',
                      label: 'Status',
                      align: 'right',
                      sortable: true,
                      render: (ing) => (
                        <span className={`px-2 py-0.5 text-[11px] rounded ${ing.status === 'Shortage' ? 'bg-red-100 text-red-700' : ing.status === 'Low Margin' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                          {ing.status}
                        </span>
                      ),
                    },
                  ]}
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* 5. RECIPES (BOM) */}
      {tab === 'recipes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={recipesSearch}
                onChange={(e) => { setRecipesSearch(e.target.value); setRecipesPage(1); }}
                placeholder="Search recipe name, code, department..."
                className="w-64 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <select
                value={recipesStatus}
                onChange={(e) => { setRecipesStatus(e.target.value); setRecipesPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {['All', 'Active', 'Inactive'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <select
                value={`${recipesSortBy}:${recipesSortOrder}`}
                onChange={(e) => {
                  const [f, o] = e.target.value.split(':');
                  setRecipesSortBy(f);
                  setRecipesSortOrder(o as 'asc' | 'desc');
                  setRecipesPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Name A–Z</option>
                <option value="name:desc">Name Z–A</option>
                <option value="yieldQty:desc">Yield High–Low</option>
                <option value="prepTimeMinutes:asc">Prep Time Shortest</option>
                <option value="createdAt:desc">Newest Added</option>
              </select>
            </div>
            <button type="button" onClick={() => setRecipeModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-3.5 h-3.5" /><span>Create Recipe</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pagedRecipes.map((rcp) => {
              const matCost = rcp.ingredients.reduce((s, i) => s + i.qty * i.unitCost, 0);
              const totalCost = matCost + (rcp.laborCostPerBatch || 0) + (rcp.overheadCostPerBatch || 0);
              const perUnit = rcp.yieldQty > 0 ? totalCost / rcp.yieldQty : 0;
              return (
                <div key={rcp._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <div className="font-mono text-xs text-slate-500">{rcp.recipeCode} · {rcp.department}</div>
                      <h3 className="text-sm font-semibold mt-0.5">{rcp.name}</h3>
                      <div className="text-xs text-slate-500">Yield: {rcp.yieldQty} {rcp.yieldUnit} · {rcp.prepTimeMinutes} min prep</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold tabular-nums">{format(totalCost)} / batch</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">{format(perUnit)} / {rcp.yieldUnit}</div>
                    </div>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-950 rounded-lg p-3 space-y-1 text-xs">
                    {rcp.ingredients.map((ing, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{ing.itemName}</span>
                        <span className="font-mono">{ing.qty} {ing.unit} ({format(ing.qty * ing.unitCost)})</span>
                      </div>
                    ))}
                  </div>
                  {rcp.instructions && <p className="text-xs text-slate-500">{rcp.instructions}</p>}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.delete(`/operations/production/recipes/${rcp._id}`);
                        loadBatchesAndSummary();
                        loadRecipesTab();
                      }}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Delete Recipe
                    </button>
                  </div>
                </div>
              );
            })}
            {pagedRecipes.length === 0 && (
              <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
                No recipes match your search criteria.
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span>Page {recipesMeta.page} of {recipesMeta.totalPages} ({recipesMeta.total} recipes)</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={recipesMeta.page <= 1}
                onClick={() => setRecipesPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={recipesMeta.page >= recipesMeta.totalPages}
                onClick={() => setRecipesPage((p) => p + 1)}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Modal */}
      <Modal isOpen={batchModalOpen} onClose={() => setBatchModalOpen(false)} title="Schedule Production Batch">
        <form onSubmit={handleCreateBatch} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">From Recipe (Optional)</label>
            <select
              value={selectedRecipeForBatch}
              onChange={(e) => {
                setSelectedRecipeForBatch(e.target.value);
                const r = recipes.find((x) => x._id === e.target.value);
                if (r) {
                  setBatchForm((prev) => ({
                    ...prev,
                    productName: r.outputItemName || r.name,
                    department: r.department,
                    plannedQty: r.yieldQty,
                    unit: r.yieldUnit,
                  }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="">Custom Batch</option>
              {recipes.map((r) => (
                <option key={r._id} value={r._id}>{r.name} ({r.recipeCode})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Product Name</label>
              <input type="text" required value={batchForm.productName} onChange={(e) => setBatchForm({ ...batchForm, productName: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input type="text" value={batchForm.department} onChange={(e) => setBatchForm({ ...batchForm, department: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Planned Qty</label>
              <input type="number" min={1} required value={batchForm.plannedQty} onChange={(e) => setBatchForm({ ...batchForm, plannedQty: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit</label>
              <input type="text" required value={batchForm.unit} onChange={(e) => setBatchForm({ ...batchForm, unit: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Lead Chef / Operator</label>
            <input type="text" value={batchForm.leadChef} onChange={(e) => setBatchForm({ ...batchForm, leadChef: e.target.value })} placeholder="Auto-assign current user if empty" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBatchModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Batch</button>
          </div>
        </form>
      </Modal>

      {/* Plan Modal */}
      <Modal isOpen={planModalOpen} onClose={() => setPlanModalOpen(false)} title="Create Production Plan">
        <form onSubmit={handleCreatePlan} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Plan Title</label>
            <input type="text" required value={planTitle} onChange={(e) => setPlanTitle(e.target.value)} placeholder="e.g. Weekend Bakery Prep" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Shift</label>
              <select value={planShift} onChange={(e) => setPlanShift(e.target.value as 'Morning' | 'Afternoon' | 'Night')} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Morning">Morning</option>
                <option value="Afternoon">Afternoon</option>
                <option value="Night">Night</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select value={planPriority} onChange={(e) => setPlanPriority(e.target.value as 'Normal' | 'High')} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Normal">Normal</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Department</label>
            <input type="text" value={planDepartment} onChange={(e) => setPlanDepartment(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-xs font-medium">Plan Recipe Lines</label>
              <button
                type="button"
                onClick={() => recipes[0] && setPlanLines((prev) => [...prev, { recipeId: recipes[0]._id, targetBatches: 1 }])}
                className="text-xs text-accent font-medium"
              >
                + Add Line
              </button>
            </div>
            {planLines.map((ln, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select
                  value={ln.recipeId}
                  onChange={(e) => setPlanLines((prev) => prev.map((x, i) => (i === idx ? { ...x, recipeId: e.target.value } : x)))}
                  className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                >
                  {recipes.map((r) => (
                    <option key={r._id} value={r._id}>{r.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={ln.targetBatches}
                  onChange={(e) => setPlanLines((prev) => prev.map((x, i) => (i === idx ? { ...x, targetBatches: Number(e.target.value) } : x)))}
                  className="w-16 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-right"
                />
                <button type="button" onClick={() => setPlanLines((prev) => prev.filter((_, i) => i !== idx))} className="text-red-600 p-1">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPlanModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Plan</button>
          </div>
        </form>
      </Modal>

      {/* Recipe Modal */}
      <Modal isOpen={recipeModalOpen} onClose={() => setRecipeModalOpen(false)} title="Create BOM Recipe" maxWidthClass="max-w-xl">
        <form onSubmit={handleCreateRecipe} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Recipe Name</label>
              <input type="text" required value={recipeForm.name} onChange={(e) => setRecipeForm({ ...recipeForm, name: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input type="text" value={recipeForm.department} onChange={(e) => setRecipeForm({ ...recipeForm, department: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Batch Yield Qty</label>
              <input type="number" min={1} value={recipeForm.yieldQty} onChange={(e) => setRecipeForm({ ...recipeForm, yieldQty: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Yield Unit</label>
              <input type="text" value={recipeForm.yieldUnit} onChange={(e) => setRecipeForm({ ...recipeForm, yieldUnit: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Labor Cost / Batch</label>
              <input type="number" step="0.01" value={recipeForm.laborCostPerBatch} onChange={(e) => setRecipeForm({ ...recipeForm, laborCostPerBatch: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Overhead Cost / Batch</label>
              <input type="number" step="0.01" value={recipeForm.overheadCostPerBatch} onChange={(e) => setRecipeForm({ ...recipeForm, overheadCostPerBatch: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium">Add Raw Ingredients from Warehouse Inventory</label>
            <select
              defaultValue=""
              onChange={(e) => {
                const inv = inventoryItems.find((x) => x._id === e.target.value);
                if (inv) {
                  setRecipeIngredients((prev) => [
                    ...prev,
                    { inventoryItemId: inv._id, itemName: inv.name, sku: inv.sku, qty: 2, unit: inv.unit, unitCost: inv.unitCost },
                  ]);
                }
                e.target.value = '';
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="">Select inventory ingredient...</option>
              {inventoryItems.map((inv) => (
                <option key={inv._id} value={inv._id}>
                  {inv.name} ({inv.sku}) · {format(inv.unitCost)}/{inv.unit}
                </option>
              ))}
            </select>
            <div className="space-y-1.5">
              {recipeIngredients.map((ing, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs bg-slate-50 dark:bg-slate-950 p-2 rounded">
                  <span className="flex-1 truncate">{ing.itemName}</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0.01}
                    value={ing.qty}
                    onChange={(e) =>
                      setRecipeIngredients((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))
                    }
                    className="w-16 px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-right"
                  />
                  <span className="w-10 text-slate-500">{ing.unit}</span>
                  <button type="button" onClick={() => setRecipeIngredients((prev) => prev.filter((_, i) => i !== idx))} className="text-red-600">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Production Instructions</label>
            <textarea rows={2} value={recipeForm.instructions} onChange={(e) => setRecipeForm({ ...recipeForm, instructions: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRecipeModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Recipe</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
