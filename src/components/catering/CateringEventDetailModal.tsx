import {
  Calendar,
  ChefHat,
  DollarSign,
  Edit3,
  Package,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiClient } from '../../services/api';
import { useCurrency } from '../../utils/currency';
import { Modal } from '../ui/Modal';

interface EventDetailResponse {
  event: {
    _id: string;
    eventNumber: string;
    eventName: string;
    clientName: string;
    clientContact: string;
    eventDate: string;
    eventStartTime: string;
    eventEndTime: string;
    venueAddress: string;
    guestCount: number;
    packageName: string;
    menuName: string;
    serviceStyle: string;
    coordinatorName: string;
    totalValue: number;
    depositPaid: number;
    status: string;
    notes: string;
    costs: Array<{
      category: 'Food & Ingredients' | 'Beverage' | 'Labor' | 'Equipment' | 'Logistics' | 'Other';
      description: string;
      budgetedAmount: number;
      actualAmount: number;
    }>;
    equipmentAllocations: Array<{
      equipmentId: string;
      itemName: string;
      qty: number;
      status: 'Reserved' | 'Dispatched' | 'Returned';
      rentalFee: number;
    }>;
    staffAssignments: Array<{
      employeeId?: string;
      staffName: string;
      role: string;
      shiftStart: string;
      shiftEnd: string;
      payRate: number;
      status: 'Scheduled' | 'Confirmed' | 'Checked In';
    }>;
    productionTasks: Array<{
      taskCode: string;
      dishOrPrepName: string;
      department: string;
      targetQty: number;
      unit: string;
      dueTime: string;
      assignedChef: string;
      status: 'Pending' | 'In Prep' | 'Ready' | 'Packed';
    }>;
    logistics: {
      dispatchVehicle: string;
      driverName: string;
      loadTime: string;
      departureTime: string;
      setupTime: string;
      teardownTime: string;
      routeNotes: string;
      dispatchStatus: 'Pending' | 'Loading' | 'En Route' | 'On Site' | 'Returned';
    };
  };
  financials: {
    totalValue: number;
    depositPaid: number;
    balanceDue: number;
    budgetedCost: number;
    actualCost: number;
    projectedProfit: number;
    marginPct: number;
  };
  contract?: { contractNumber: string; status: string } | null;
  equipmentCatalog: Array<{
    _id: string;
    itemCode: string;
    name: string;
    totalQty: number;
    allocatedQty: number;
    unitRentalRate: number;
  }>;
  employees: Array<{ _id: string; fullName: string; designationTitle: string }>;
}

type DetailTab = 'overview' | 'costs' | 'equipment' | 'staff' | 'production' | 'logistics';

function extractErr(err: unknown, fallback: string) {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback
  );
}

export function CateringEventDetailModal({
  eventId,
  onClose,
  onUpdated,
  canWrite,
  initialTab = 'overview',
}: {
  eventId: string | null;
  onClose: () => void;
  onUpdated: () => void;
  canWrite: boolean;
  initialTab?: DetailTab;
}) {
  const { format, symbol } = useCurrency();
  const [data, setData] = useState<EventDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<DetailTab>(initialTab);
  const [errorMsg, setErrorMsg] = useState('');
  const [editingOverview, setEditingOverview] = useState(false);

  // Overview edit form
  const [ovEventName, setOvEventName] = useState('');
  const [ovClientName, setOvClientName] = useState('');
  const [ovContact, setOvContact] = useState('');
  const [ovDate, setOvDate] = useState('');
  const [ovStart, setOvStart] = useState('18:00');
  const [ovEnd, setOvEnd] = useState('22:00');
  const [ovVenue, setOvVenue] = useState('');
  const [ovGuests, setOvGuests] = useState(50);
  const [ovPackage, setOvPackage] = useState('');
  const [ovMenu, setOvMenu] = useState('');
  const [ovStyle, setOvStyle] = useState('Plated');
  const [ovCoord, setOvCoord] = useState('');
  const [ovValue, setOvValue] = useState(0);
  const [ovDeposit, setOvDeposit] = useState(0);
  const [ovNotes, setOvNotes] = useState('');

  // Cost form
  const [costCat, setCostCat] = useState<
    'Food & Ingredients' | 'Beverage' | 'Labor' | 'Equipment' | 'Logistics' | 'Other'
  >('Food & Ingredients');
  const [costDesc, setCostDesc] = useState('');
  const [costBudget, setCostBudget] = useState(0);
  const [costActual, setCostActual] = useState(0);
  const [editingCostIdx, setEditingCostIdx] = useState<number | null>(null);
  const [editCostActual, setEditCostActual] = useState(0);
  const [editCostBudget, setEditCostBudget] = useState(0);

  // Equipment form
  const [eqId, setEqId] = useState('');
  const [eqQty, setEqQty] = useState(2);

  // Staff form
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('Banquet Server');
  const [shiftStart, setShiftStart] = useState('16:00');
  const [shiftEnd, setShiftEnd] = useState('23:00');
  const [payRate, setPayRate] = useState(140);

  // Production form
  const [prepDish, setPrepDish] = useState('');
  const [prepDept, setPrepDept] = useState('Banquet Kitchen');
  const [prepQty, setPrepQty] = useState(50);
  const [prepUnit, setPrepUnit] = useState('portions');
  const [prepChef, setPrepChef] = useState('Marcus Chen');

  // Logistics form
  const [logVehicle, setLogVehicle] = useState('');
  const [logDriver, setLogDriver] = useState('');
  const [logLoad, setLogLoad] = useState('');
  const [logDep, setLogDep] = useState('');
  const [logSetup, setLogSetup] = useState('');
  const [logTeardown, setLogTeardown] = useState('');
  const [logNotes, setLogNotes] = useState('');
  const [logStatus, setLogStatus] = useState<
    'Pending' | 'Loading' | 'En Route' | 'On Site' | 'Returned'
  >('Pending');

  const hydrateForms = (d: EventDetailResponse) => {
    const e = d.event;
    setOvEventName(e.eventName || '');
    setOvClientName(e.clientName || '');
    setOvContact(e.clientContact || '');
    setOvDate(e.eventDate || '');
    setOvStart(e.eventStartTime || '18:00');
    setOvEnd(e.eventEndTime || '22:00');
    setOvVenue(e.venueAddress || '');
    setOvGuests(e.guestCount || 50);
    setOvPackage(e.packageName || '');
    setOvMenu(e.menuName || '');
    setOvStyle(e.serviceStyle || 'Plated');
    setOvCoord(e.coordinatorName || '');
    setOvValue(e.totalValue || 0);
    setOvDeposit(e.depositPaid || 0);
    setOvNotes(e.notes || '');

    if (!eqId && d.equipmentCatalog.length > 0) {
      setEqId(d.equipmentCatalog[0]!._id);
    }
    const l = e.logistics;
    if (l) {
      setLogVehicle(l.dispatchVehicle || '');
      setLogDriver(l.driverName || '');
      setLogLoad(l.loadTime || '');
      setLogDep(l.departureTime || '');
      setLogSetup(l.setupTime || '');
      setLogTeardown(l.teardownTime || '');
      setLogNotes(l.routeNotes || '');
      setLogStatus(l.dispatchStatus || 'Pending');
    }
  };

  const loadDetail = () => {
    if (!eventId) return;
    setLoading(true);
    setErrorMsg('');
    apiClient
      .get(`/operations/catering/events/${eventId}`)
      .then((res) => {
        const d: EventDetailResponse = res.data;
        setData(d);
        hydrateForms(d);
      })
      .catch((err) => setErrorMsg(extractErr(err, 'Unable to load event details.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (eventId) {
      setTab(initialTab);
      setEditingOverview(false);
      setEditingCostIdx(null);
      loadDetail();
    } else {
      setData(null);
    }
  }, [eventId, initialTab]);

  const updateEventStatus = async (status: string) => {
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/events/${eventId}`, { status });
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to update event status.'));
    }
  };

  const saveOverview = async (e: FormEvent) => {
    e.preventDefault();
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/events/${eventId}`, {
        eventName: ovEventName,
        clientName: ovClientName,
        clientContact: ovContact,
        eventDate: ovDate,
        eventStartTime: ovStart,
        eventEndTime: ovEnd,
        venueAddress: ovVenue,
        guestCount: ovGuests,
        packageName: ovPackage,
        menuName: ovMenu,
        serviceStyle: ovStyle,
        coordinatorName: ovCoord,
        totalValue: ovValue,
        depositPaid: ovDeposit,
        notes: ovNotes,
      });
      setEditingOverview(false);
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to save event overview changes.'));
    }
  };

  const addCost = async (e: FormEvent) => {
    e.preventDefault();
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${eventId}/costs`, {
        category: costCat,
        description: costDesc,
        budgetedAmount: costBudget,
        actualAmount: costActual,
      });
      setCostDesc('');
      setCostBudget(0);
      setCostActual(0);
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to add cost item.'));
    }
  };

  const saveCostEdit = async (idx: number) => {
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/events/${eventId}/costs/${idx}`, {
        budgetedAmount: editCostBudget,
        actualAmount: editCostActual,
      });
      setEditingCostIdx(null);
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to update cost item.'));
    }
  };

  const deleteCost = async (idx: number) => {
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.delete(`/operations/catering/events/${eventId}/costs/${idx}`);
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to remove cost item.'));
    }
  };

  const handleEquipAction = async (
    equipmentId: string,
    qty: number,
    action: 'Reserve' | 'Dispatch' | 'Return'
  ) => {
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${eventId}/equipment`, {
        equipmentId,
        qty,
        action,
      });
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to update equipment allocation.'));
    }
  };

  const handleSelectEmployee = (empId: string) => {
    setSelectedEmployeeId(empId);
    const emp = data?.employees.find((e) => e._id === empId);
    if (emp) {
      setStaffName(emp.fullName);
      if (emp.designationTitle) setStaffRole(emp.designationTitle);
    }
  };

  const addStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${eventId}/staff`, {
        employeeId: selectedEmployeeId || undefined,
        staffName,
        role: staffRole,
        shiftStart,
        shiftEnd,
        payRate,
      });
      setSelectedEmployeeId('');
      setStaffName('');
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to assign staff member.'));
    }
  };

  const updateStaffStatus = async (
    idx: number,
    status: 'Scheduled' | 'Confirmed' | 'Checked In'
  ) => {
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/events/${eventId}/staff/${idx}`, { status });
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to update staff shift status.'));
    }
  };

  const deleteStaff = async (idx: number) => {
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.delete(`/operations/catering/events/${eventId}/staff/${idx}`);
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to remove staff assignment.'));
    }
  };

  const addPrepTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${eventId}/production`, {
        dishOrPrepName: prepDish,
        department: prepDept,
        targetQty: prepQty,
        unit: prepUnit,
        assignedChef: prepChef,
      });
      setPrepDish('');
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to add kitchen production task.'));
    }
  };

  const advancePrepTask = async (
    taskCode: string,
    dishOrPrepName: string,
    targetQty: number,
    nextStatus: 'Pending' | 'In Prep' | 'Ready' | 'Packed'
  ) => {
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${eventId}/production`, {
        taskCode,
        dishOrPrepName,
        targetQty,
        status: nextStatus,
      });
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to update production task status.'));
    }
  };

  const deletePrepTask = async (taskCode: string) => {
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.delete(`/operations/catering/events/${eventId}/production/${taskCode}`);
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to remove production task.'));
    }
  };

  const saveLogistics = async (e: FormEvent) => {
    e.preventDefault();
    if (!eventId) return;
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/events/${eventId}/logistics`, {
        dispatchVehicle: logVehicle,
        driverName: logDriver,
        loadTime: logLoad,
        departureTime: logDep,
        setupTime: logSetup,
        teardownTime: logTeardown,
        routeNotes: logNotes,
        dispatchStatus: logStatus,
      });
      loadDetail();
      onUpdated();
    } catch (err) {
      setErrorMsg(extractErr(err, 'Failed to save logistics dispatch schedule.'));
    }
  };

  const ev = data?.event;
  const fin = data?.financials;

  return (
    <Modal
      isOpen={Boolean(eventId)}
      onClose={onClose}
      title={ev ? `${ev.eventNumber} · ${ev.eventName}` : 'Catering Event Details'}
      maxWidthClass="max-w-5xl"
    >
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400">
          Loading catering event workspace...
        </div>
      ) : ev && fin ? (
        <div className="space-y-4 text-xs">
          {errorMsg && (
            <div className="p-2.5 text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-2.5">
            {(
              [
                ['overview', 'Overview', Calendar],
                ['costs', `Costs (${ev.costs.length})`, DollarSign],
                ['equipment', `Equipments (${ev.equipmentAllocations.length})`, Package],
                ['staff', `Staffs (${ev.staffAssignments.length})`, Users],
                ['production', `Production (${ev.productionTasks.length})`, ChefHat],
                ['logistics', 'Logistics', Truck],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg ${
                  tab === k
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="text-[11px] text-slate-500">Contract Value</div>
                  <div className="mt-1 text-base font-semibold font-mono">
                    {format(fin.totalValue)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Paid {format(fin.depositPaid)}
                  </div>
                </div>
                <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="text-[11px] text-slate-500">Balance Due</div>
                  <div className="mt-1 text-base font-semibold font-mono text-amber-600">
                    {format(fin.balanceDue)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Contract: {data.contract?.contractNumber ?? 'None'}
                  </div>
                </div>
                <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="text-[11px] text-slate-500">Budget vs Actual Cost</div>
                  <div className="mt-1 text-base font-semibold font-mono">
                    {format(fin.actualCost)} / {format(fin.budgetedCost)}
                  </div>
                  <div className="text-[11px] text-slate-500">Across {ev.costs.length} items</div>
                </div>
                <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="text-[11px] text-slate-500">Event Gross Margin</div>
                  <div className="mt-1 text-base font-semibold font-mono text-emerald-600">
                    {fin.marginPct}%
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Profit {format(fin.projectedProfit)}
                  </div>
                </div>
              </div>

              {!editingOverview ? (
                <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-sm">Event Execution Specification</div>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => setEditingOverview(true)}
                        className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Event Details</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="text-slate-500">Client:</span>{' '}
                      <span className="font-medium">{ev.clientName}</span> (
                      {ev.clientContact || 'No contact'})
                    </div>
                    <div>
                      <span className="text-slate-500">Schedule:</span>{' '}
                      <span className="font-mono font-medium">
                        {ev.eventDate} · {ev.eventStartTime} – {ev.eventEndTime}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Venue:</span>{' '}
                      <span className="font-medium">{ev.venueAddress || 'TBD'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Package &amp; Menu:</span>{' '}
                      <span className="font-medium">
                        {ev.packageName} {ev.menuName ? `· ${ev.menuName}` : ''} ({ev.guestCount}{' '}
                        guests · {ev.serviceStyle})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Coordinator:</span>{' '}
                      <span className="font-medium">{ev.coordinatorName || 'Assigned'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">Stage:</span>
                      {canWrite ? (
                        <select
                          value={ev.status}
                          onChange={(e) => updateEventStatus(e.target.value)}
                          className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md font-medium"
                        >
                          <option value="Proposal">Proposal</option>
                          <option value="Confirmed">Confirmed</option>
                          <option value="In Production">In Production</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      ) : (
                        <span className="font-semibold">{ev.status}</span>
                      )}
                    </div>
                  </div>
                  {ev.notes && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                      Notes: {ev.notes}
                    </div>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={saveOverview}
                  className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Event Name</label>
                      <input
                        type="text"
                        required
                        value={ovEventName}
                        onChange={(e) => setOvEventName(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Client Name</label>
                      <input
                        type="text"
                        required
                        value={ovClientName}
                        onChange={(e) => setOvClientName(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Client Contact</label>
                      <input
                        type="text"
                        value={ovContact}
                        onChange={(e) => setOvContact(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Date</label>
                      <input
                        type="date"
                        value={ovDate}
                        onChange={(e) => setOvDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Start / End</label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={ovStart}
                          onChange={(e) => setOvStart(e.target.value)}
                          className="w-1/2 px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                        />
                        <input
                          type="text"
                          value={ovEnd}
                          onChange={(e) => setOvEnd(e.target.value)}
                          className="w-1/2 px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Guests</label>
                      <input
                        type="number"
                        min={1}
                        value={ovGuests}
                        onChange={(e) => setOvGuests(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Coordinator</label>
                      <input
                        type="text"
                        value={ovCoord}
                        onChange={(e) => setOvCoord(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Venue Address</label>
                      <input
                        type="text"
                        value={ovVenue}
                        onChange={(e) => setOvVenue(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Package</label>
                      <input
                        type="text"
                        value={ovPackage}
                        onChange={(e) => setOvPackage(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Menu / Style
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={ovMenu}
                          onChange={(e) => setOvMenu(e.target.value)}
                          placeholder="Menu name"
                          className="w-2/3 px-2 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                        />
                        <select
                          value={ovStyle}
                          onChange={(e) => setOvStyle(e.target.value)}
                          className="w-1/3 px-1.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                        >
                          <option value="Plated">Plated</option>
                          <option value="Buffet">Buffet</option>
                          <option value="Cocktail & Canapés">Cocktail</option>
                          <option value="Family Style">Family</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Contract Value ({symbol})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={ovValue}
                        onChange={(e) => setOvValue(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Deposit Paid ({symbol})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={ovDeposit}
                        onChange={(e) => setOvDeposit(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Notes</label>
                      <input
                        type="text"
                        value={ovNotes}
                        onChange={(e) => setOvNotes(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingOverview(false)}
                      className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button type="submit" className="btn-accent px-3.5 py-1.5 rounded-lg font-medium">
                      Save Changes
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === 'costs' && (
            <div className="space-y-4">
              {canWrite && (
                <form
                  onSubmit={addCost}
                  className="grid grid-cols-1 sm:grid-cols-5 gap-2 p-3 border border-slate-200 dark:border-slate-800 rounded-xl"
                >
                  <select
                    value={costCat}
                    onChange={(e) => setCostCat(e.target.value as typeof costCat)}
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="Food & Ingredients">Food &amp; Ingredients</option>
                    <option value="Beverage">Beverage</option>
                    <option value="Labor">Labor</option>
                    <option value="Equipment">Equipment</option>
                    <option value="Logistics">Logistics</option>
                    <option value="Other">Other</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={costDesc}
                    onChange={(e) => setCostDesc(e.target.value)}
                    placeholder="Expense description"
                    className="sm:col-span-2 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={costBudget}
                    onChange={(e) => setCostBudget(Number(e.target.value))}
                    placeholder={`Budget (${symbol})`}
                    className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      value={costActual}
                      onChange={(e) => setCostActual(Number(e.target.value))}
                      placeholder="Actual"
                      className="w-full px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                    <button type="submit" className="btn-accent px-3 py-1.5 rounded-lg font-medium shrink-0">
                      Add
                    </button>
                  </div>
                </form>
              )}
              <table className="w-full text-left border-collapse border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Description</th>
                    <th className="py-2 px-3 text-right">Budget</th>
                    <th className="py-2 px-3 text-right">Actual</th>
                    {canWrite && <th className="py-2 px-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ev.costs.map((c, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-medium">{c.category}</td>
                      <td className="py-2 px-3">{c.description}</td>
                      <td className="py-2 px-3 text-right font-mono">
                        {editingCostIdx === idx ? (
                          <input
                            type="number"
                            step="0.01"
                            value={editCostBudget}
                            onChange={(e) => setEditCostBudget(Number(e.target.value))}
                            className="w-24 px-2 py-1 text-right bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                          />
                        ) : (
                          format(c.budgetedAmount)
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">
                        {editingCostIdx === idx ? (
                          <input
                            type="number"
                            step="0.01"
                            value={editCostActual}
                            onChange={(e) => setEditCostActual(Number(e.target.value))}
                            className="w-24 px-2 py-1 text-right bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded"
                          />
                        ) : (
                          format(c.actualAmount)
                        )}
                      </td>
                      {canWrite && (
                        <td className="py-2 px-3 text-right space-x-2">
                          {editingCostIdx === idx ? (
                            <>
                              <button
                                type="button"
                                onClick={() => saveCostEdit(idx)}
                                className="text-emerald-600 hover:underline font-medium"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCostIdx(null)}
                                className="text-slate-500 hover:underline"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCostIdx(idx);
                                  setEditCostBudget(c.budgetedAmount);
                                  setEditCostActual(c.actualAmount);
                                }}
                                className="text-accent hover:underline font-medium"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCost(idx)}
                                className="text-red-600 hover:underline"
                                title="Delete cost item"
                              >
                                <Trash2 className="w-3.5 h-3.5 inline" />
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'equipment' && (
            <div className="space-y-4">
              {canWrite && (
                <div className="flex flex-wrap items-center gap-2 p-3 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <select
                    value={eqId}
                    onChange={(e) => setEqId(e.target.value)}
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {data.equipmentCatalog.map((eq) => (
                      <option key={eq._id} value={eq._id}>
                        {eq.name} (Avail {eq.totalQty - eq.allocatedQty}/{eq.totalQty} ·{' '}
                        {format(eq.unitRentalRate)}/unit)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={eqQty}
                    onChange={(e) => setEqQty(Number(e.target.value))}
                    className="w-20 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => handleEquipAction(eqId, eqQty, 'Reserve')}
                    className="btn-accent px-3.5 py-1.5 rounded-lg font-medium"
                  >
                    Allocate Gear
                  </button>
                </div>
              )}
              <table className="w-full text-left border-collapse border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                    <th className="py-2 px-3">Equipment Item</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Rental Fee</th>
                    <th className="py-2 px-3">Status</th>
                    {canWrite && <th className="py-2 px-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ev.equipmentAllocations.map((a, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-medium">{a.itemName}</td>
                      <td className="py-2 px-3 text-right font-mono">{a.qty}</td>
                      <td className="py-2 px-3 text-right font-mono">{format(a.rentalFee)}</td>
                      <td className="py-2 px-3">{a.status}</td>
                      {canWrite && (
                        <td className="py-2 px-3 text-right space-x-2">
                          {a.status === 'Reserved' && (
                            <button
                              type="button"
                              onClick={() => handleEquipAction(a.equipmentId, a.qty, 'Dispatch')}
                              className="text-accent hover:underline font-medium"
                            >
                              Dispatch
                            </button>
                          )}
                          {a.status !== 'Returned' && (
                            <button
                              type="button"
                              onClick={() => handleEquipAction(a.equipmentId, a.qty, 'Return')}
                              className="text-emerald-600 hover:underline font-medium"
                            >
                              Mark Returned
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'staff' && (
            <div className="space-y-4">
              {canWrite && (
                <form
                  onSubmit={addStaff}
                  className="grid grid-cols-1 sm:grid-cols-6 gap-2 p-3 border border-slate-200 dark:border-slate-800 rounded-xl"
                >
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => handleSelectEmployee(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="">-- Roster Employee --</option>
                    {data.employees.map((e) => (
                      <option key={e._id} value={e._id}>
                        {e.fullName} ({e.designationTitle})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => {
                      setSelectedEmployeeId('');
                      setStaffName(e.target.value);
                    }}
                    placeholder="Staff name"
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="text"
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value)}
                    placeholder="Role"
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="text"
                    value={`${shiftStart}-${shiftEnd}`}
                    onChange={(e) => {
                      const [a, b] = e.target.value.split('-');
                      if (a) setShiftStart(a);
                      if (b) setShiftEnd(b);
                    }}
                    placeholder="16:00-23:00"
                    className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="number"
                    value={payRate}
                    onChange={(e) => setPayRate(Number(e.target.value))}
                    placeholder="Pay"
                    className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <button type="submit" className="btn-accent px-3 py-1.5 rounded-lg font-medium">
                    Assign
                  </button>
                </form>
              )}
              <table className="w-full text-left border-collapse border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                    <th className="py-2 px-3">Staff Member</th>
                    <th className="py-2 px-3">Role</th>
                    <th className="py-2 px-3">Shift</th>
                    <th className="py-2 px-3 text-right">Pay Rate</th>
                    <th className="py-2 px-3 text-right">Status</th>
                    {canWrite && <th className="py-2 px-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ev.staffAssignments.map((st, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-medium">{st.staffName}</td>
                      <td className="py-2 px-3">{st.role}</td>
                      <td className="py-2 px-3 font-mono">
                        {st.shiftStart} – {st.shiftEnd}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{format(st.payRate)}</td>
                      <td className="py-2 px-3 text-right">
                        {canWrite ? (
                          <select
                            value={st.status}
                            onChange={(e) =>
                              updateStaffStatus(
                                idx,
                                e.target.value as 'Scheduled' | 'Confirmed' | 'Checked In'
                              )
                            }
                            className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                          >
                            <option value="Scheduled">Scheduled</option>
                            <option value="Confirmed">Confirmed</option>
                            <option value="Checked In">Checked In</option>
                          </select>
                        ) : (
                          st.status
                        )}
                      </td>
                      {canWrite && (
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => deleteStaff(idx)}
                            className="text-red-600 hover:underline"
                            title="Remove staff"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'production' && (
            <div className="space-y-4">
              {canWrite && (
                <form
                  onSubmit={addPrepTask}
                  className="grid grid-cols-1 sm:grid-cols-6 gap-2 p-3 border border-slate-200 dark:border-slate-800 rounded-xl"
                >
                  <input
                    type="text"
                    required
                    value={prepDish}
                    onChange={(e) => setPrepDish(e.target.value)}
                    placeholder="Banquet prep task or dish"
                    className="sm:col-span-2 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="text"
                    value={prepDept}
                    onChange={(e) => setPrepDept(e.target.value)}
                    placeholder="Station"
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      value={prepQty}
                      onChange={(e) => setPrepQty(Number(e.target.value))}
                      className="w-1/2 px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                    <input
                      type="text"
                      value={prepUnit}
                      onChange={(e) => setPrepUnit(e.target.value)}
                      placeholder="unit"
                      className="w-1/2 px-2 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                  <input
                    type="text"
                    value={prepChef}
                    onChange={(e) => setPrepChef(e.target.value)}
                    placeholder="Chef"
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <button type="submit" className="btn-accent px-3 py-1.5 rounded-lg font-medium">
                    Add Task
                  </button>
                </form>
              )}
              <table className="w-full text-left border-collapse border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                    <th className="py-2 px-3">Code</th>
                    <th className="py-2 px-3">Prep Task</th>
                    <th className="py-2 px-3">Station &amp; Chef</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Status</th>
                    {canWrite && <th className="py-2 px-3 text-right">Remove</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ev.productionTasks.map((t) => (
                    <tr key={t.taskCode}>
                      <td className="py-2 px-3 font-mono font-semibold">{t.taskCode}</td>
                      <td className="py-2 px-3 font-medium">{t.dishOrPrepName}</td>
                      <td className="py-2 px-3 text-slate-500">
                        {t.department} · {t.assignedChef}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {t.targetQty} {t.unit}
                      </td>
                      <td className="py-2 px-3 text-right">
                        {canWrite ? (
                          <select
                            value={t.status}
                            onChange={(e) =>
                              advancePrepTask(
                                t.taskCode,
                                t.dishOrPrepName,
                                t.targetQty,
                                e.target.value as 'Pending' | 'In Prep' | 'Ready' | 'Packed'
                              )
                            }
                            className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                          >
                            <option value="Pending">Pending</option>
                            <option value="In Prep">In Prep</option>
                            <option value="Ready">Ready</option>
                            <option value="Packed">Packed</option>
                          </select>
                        ) : (
                          <span>{t.status}</span>
                        )}
                      </td>
                      {canWrite && (
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => deletePrepTask(t.taskCode)}
                            className="text-red-600 hover:underline"
                            title="Delete task"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'logistics' && (
            <form
              onSubmit={saveLogistics}
              className="space-y-3 p-4 border border-slate-200 dark:border-slate-800 rounded-xl"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Dispatch Vehicle
                  </label>
                  <input
                    type="text"
                    value={logVehicle}
                    onChange={(e) => setLogVehicle(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Lead Driver
                  </label>
                  <input
                    type="text"
                    value={logDriver}
                    onChange={(e) => setLogDriver(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Dispatch Status
                  </label>
                  <select
                    value={logStatus}
                    onChange={(e) => setLogStatus(e.target.value as typeof logStatus)}
                    className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Loading">Loading</option>
                    <option value="En Route">En Route</option>
                    <option value="On Site">On Site</option>
                    <option value="Returned">Returned</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Load Time
                  </label>
                  <input
                    type="text"
                    value={logLoad}
                    onChange={(e) => setLogLoad(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Departure
                  </label>
                  <input
                    type="text"
                    value={logDep}
                    onChange={(e) => setLogDep(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Venue Setup
                  </label>
                  <input
                    type="text"
                    value={logSetup}
                    onChange={(e) => setLogSetup(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Teardown
                  </label>
                  <input
                    type="text"
                    value={logTeardown}
                    onChange={(e) => setLogTeardown(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Dock &amp; Route Notes
                </label>
                <input
                  type="text"
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              {canWrite && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="btn-accent px-4 py-1.5 text-xs font-medium rounded-lg"
                  >
                    Save Logistics Schedule
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
