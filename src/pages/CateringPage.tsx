import type { PaginationMeta } from '@restro/shared';
import {
  Briefcase,
  Calendar,
  ChefHat,
  ClipboardList,
  DollarSign,
  Edit3,
  Eye,
  FileSignature,
  FileText,
  Layers,
  Package,
  Plus,
  Trash2,
  Truck,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CateringEventDetailModal } from '../components/catering/CateringEventDetailModal';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectAuthUser } from '../store/selectors';
import { useCurrency } from '../utils/currency';

type CateringTab =
  | 'dashboard'
  | 'events'
  | 'inquiries'
  | 'quotes'
  | 'contracts'
  | 'packages'
  | 'menus'
  | 'equipment'
  | 'costs'
  | 'staff'
  | 'production'
  | 'logistics';

interface CateringEventRow {
  _id: string;
  eventNumber: string;
  eventName: string;
  clientName: string;
  eventDate: string;
  venueAddress: string;
  guestCount: number;
  packageName: string;
  menuName?: string;
  totalValue: number;
  depositPaid: number;
  status: string;
}

interface InquiryItem {
  _id: string;
  inquiryNumber: string;
  clientName: string;
  organization: string;
  contactEmail?: string;
  contactPhone?: string;
  eventType: string;
  eventDate: string;
  venuePreference?: string;
  estimatedGuests: number;
  estimatedBudget: number;
  dietaryNotes?: string;
  notes?: string;
  status: string;
}

interface QuoteLineItem {
  category: string;
  description: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

interface QuoteItem {
  _id: string;
  quoteNumber: string;
  clientName: string;
  contactEmail?: string;
  eventName: string;
  eventDate: string;
  venueAddress?: string;
  guestCount: number;
  packageName: string;
  menuName?: string;
  lineItems?: QuoteLineItem[];
  taxRate?: number;
  totalQuoteValue: number;
  projectedMarginPct: number;
  notes?: string;
  status: string;
}

interface ContractItem {
  _id: string;
  contractNumber: string;
  eventId: string;
  eventName: string;
  clientName: string;
  eventDate: string;
  contractValue: number;
  depositRequired: number;
  depositPaid: number;
  termsSummary?: string;
  signedByClient: string;
  status: string;
}

interface PackageItem {
  _id: string;
  packageCode: string;
  name: string;
  tier: string;
  pricePerGuest: number;
  costPerGuest: number;
  minGuests: number;
  serviceStyle: string;
  includedCourses: string[];
  description?: string;
  isActive?: boolean;
}

interface MenuCourseItem {
  name: string;
  course: string;
  dietaryTag?: string;
  allergens?: string;
}

interface MenuCatalogItem {
  _id: string;
  menuCode: string;
  name: string;
  cuisineStyle: string;
  courseType: string;
  pricePerGuest: number;
  foodCostPerGuest: number;
  items: MenuCourseItem[];
  isActive?: boolean;
}

interface EquipmentCatalogItem {
  _id: string;
  itemCode: string;
  name: string;
  category: string;
  totalQty: number;
  allocatedQty: number;
  unitRentalRate: number;
  replacementCost?: number;
  condition: string;
  notes?: string;
}

interface ModulesPayload {
  summary: {
    activeEvents: number;
    budgetedCost: number;
    actualCost: number;
    costVariance: number;
    staffCount: number;
    checkedInStaff: number;
    totalStaffPayroll: number;
    prodTotal: number;
    prodPacked: number;
    logisticsTotal: number;
    logisticsEnRouteOrOnSite: number;
    equipmentAllocatedUnits: number;
    equipmentTotalUnits: number;
    packagesActive: number;
    menusActive: number;
    contractsSigned: number;
    openInquiries: number;
    activeQuotes: number;
  };
  costs: Array<{
    eventId: string;
    eventNumber: string;
    eventName: string;
    eventDate: string;
    index: number;
    category: string;
    description: string;
    budgetedAmount: number;
    actualAmount: number;
  }>;
  staff: Array<{
    eventId: string;
    eventNumber: string;
    eventName: string;
    eventDate: string;
    index: number;
    staffName: string;
    role: string;
    shiftStart: string;
    shiftEnd: string;
    payRate: number;
    status: 'Scheduled' | 'Confirmed' | 'Checked In';
  }>;
  production: Array<{
    eventId: string;
    eventNumber: string;
    eventName: string;
    eventDate: string;
    taskCode: string;
    dishOrPrepName: string;
    department: string;
    targetQty: number;
    unit: string;
    dueTime: string;
    assignedChef: string;
    status: 'Pending' | 'In Prep' | 'Ready' | 'Packed';
  }>;
  logistics: Array<{
    eventId: string;
    eventNumber: string;
    eventName: string;
    clientName: string;
    eventDate: string;
    venueAddress: string;
    guestCount: number;
    eventStatus: string;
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
  }>;
  equipmentAllocations: Array<{
    eventId: string;
    eventNumber: string;
    eventName: string;
    eventDate: string;
    equipmentId: string;
    itemName: string;
    qty: number;
    status: string;
    rentalFee: number;
  }>;
  employees: Array<{ _id: string; fullName: string; designationTitle: string }>;
}

interface DashboardPayload {
  summary: {
    totalEvents: number;
    upcomingEventsCount: number;
    pipelineValue: number;
    depositsCollected: number;
    balanceOutstanding: number;
    grossMarginPct: number;
    openInquiries: number;
    activeQuotes: number;
    signedContracts: number;
    equipmentUtilizationPct: number;
    allocatedEquipUnits: number;
    totalEquipUnits: number;
    openPrepTasks: number;
    staffShiftsCount: number;
    packagesCount?: number;
    menusCount?: number;
  };
  upcomingEvents: CateringEventRow[];
  recentInquiries: InquiryItem[];
  pendingContracts: ContractItem[];
}

function getErrMsg(err: unknown, fallback: string) {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback
  );
}

export function CateringPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const user = useAppSelector(selectAuthUser);
  const { format, symbol } = useCurrency();
  const canWrite =
    user?.permissions?.includes('catering:write') ||
    user?.permissions?.includes('platform:manage');

  const [tab, setTab] = useState<CateringTab>('dashboard');
  const [errorMsg, setErrorMsg] = useState('');

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [modules, setModules] = useState<ModulesPayload | null>(null);
  const [events, setEvents] = useState<CateringEventRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [menus, setMenus] = useState<MenuCatalogItem[]>([]);
  const [equipment, setEquipment] = useState<EquipmentCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('eventDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [detailEventId, setDetailEventId] = useState<string | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<
    'overview' | 'costs' | 'equipment' | 'staff' | 'production' | 'logistics'
  >('overview');

  // Modals
  const [eventModal, setEventModal] = useState(false);
  const [inquiryModal, setInquiryModal] = useState(false);
  const [editingInquiry, setEditingInquiry] = useState<InquiryItem | null>(null);
  const [quoteModal, setQuoteModal] = useState(false);
  const [editingQuote, setEditingQuote] = useState<QuoteItem | null>(null);
  const [contractModal, setContractModal] = useState(false);
  const [signContract, setSignContract] = useState<ContractItem | null>(null);
  const [pkgModal, setPkgModal] = useState(false);
  const [editingPkg, setEditingPkg] = useState<PackageItem | null>(null);
  const [menuModal, setMenuModal] = useState(false);
  const [editingMenu, setEditingMenu] = useState<MenuCatalogItem | null>(null);
  const [eqModal, setEqModal] = useState(false);
  const [editingEq, setEditingEq] = useState<EquipmentCatalogItem | null>(null);

  // Event Form
  const [evName, setEvName] = useState('');
  const [evClient, setEvClient] = useState('');
  const [evContact, setEvContact] = useState('');
  const [evDate, setEvDate] = useState('2026-12-26');
  const [evVenue, setEvVenue] = useState('');
  const [evGuests, setEvGuests] = useState(80);
  const [evPkg, setEvPkg] = useState('Signature Heritage Banquet');
  const [evMenu, setEvMenu] = useState('');
  const [evStyle, setEvStyle] = useState('Plated');
  const [evValue, setEvValue] = useState(6400);
  const [evDeposit, setEvDeposit] = useState(1500);

  // Inquiry Form
  const [inqClient, setInqClient] = useState('');
  const [inqOrg, setInqOrg] = useState('');
  const [inqEmail, setInqEmail] = useState('');
  const [inqPhone, setInqPhone] = useState('');
  const [inqType, setInqType] = useState('Corporate Gala');
  const [inqDate, setInqDate] = useState('2027-01-18');
  const [inqVenue, setInqVenue] = useState('');
  const [inqGuests, setInqGuests] = useState(100);
  const [inqBudget, setInqBudget] = useState(6500);
  const [inqDietary, setInqDietary] = useState('');

  // Quote Form
  const [qtClient, setQtClient] = useState('');
  const [qtEmail, setQtEmail] = useState('');
  const [qtEvent, setQtEvent] = useState('');
  const [qtDate, setQtDate] = useState('2027-01-12');
  const [qtGuests, setQtGuests] = useState(100);
  const [qtPkgName, setQtPkgName] = useState('Signature Heritage Banquet');
  const [qtMenuName, setQtMenuName] = useState('');
  const [qtUnitPrice, setQtUnitPrice] = useState(58);
  const [qtUnitCost, setQtUnitCost] = useState(21);
  const [qtTaxRate, setQtTaxRate] = useState(13);

  // Contract Form
  const [ctrEventName, setCtrEventName] = useState('');
  const [ctrClient, setCtrClient] = useState('');
  const [ctrDate, setCtrDate] = useState('2027-01-18');
  const [ctrValue, setCtrValue] = useState(6500);
  const [ctrDepositReq, setCtrDepositReq] = useState(1950);
  const [ctrTerms, setCtrTerms] = useState(
    '30% deposit due upon signing; balance 48h prior to event.'
  );
  const [signName, setSignName] = useState('');
  const [signDeposit, setSignDeposit] = useState(0);
  const [signStatus, setSignStatus] = useState<
    'Draft' | 'Sent for Signature' | 'Signed' | 'Completed' | 'Cancelled'
  >('Signed');

  // Package Form
  const [pkgName, setPkgName] = useState('');
  const [pkgTier, setPkgTier] = useState('Signature');
  const [pkgStyle, setPkgStyle] = useState('Plated');
  const [pkgPrice, setPkgPrice] = useState(62);
  const [pkgCost, setPkgCost] = useState(22);
  const [pkgMinGuests, setPkgMinGuests] = useState(25);
  const [pkgCourses, setPkgCourses] = useState('Welcome Canapes, Main Banquet, Signature Dessert');
  const [pkgDesc, setPkgDesc] = useState('');

  // Menu Form
  const [mnName, setMnName] = useState('');
  const [mnCuisine, setMnCuisine] = useState('Contemporary Fusion');
  const [mnCourseType, setMnCourseType] = useState('3-Course Banquet');
  const [mnPrice, setMnPrice] = useState(65);
  const [mnCost, setMnCost] = useState(22);
  const [mnItems, setMnItems] = useState<MenuCourseItem[]>([
    { name: 'Herb-Crusted Tenderloin', course: 'Main', dietaryTag: 'GF' },
    { name: 'Artisan Tartlet', course: 'Dessert', dietaryTag: 'Veg' },
  ]);

  // Equipment Form
  const [eqName, setEqName] = useState('');
  const [eqCat, setEqCat] = useState('Chafing & Heating');
  const [eqTotal, setEqTotal] = useState(12);
  const [eqRate, setEqRate] = useState(20);
  const [eqReplCost, setEqReplCost] = useState(100);
  const [eqCondition, setEqCondition] = useState<'Excellent' | 'Good' | 'Maintenance'>('Excellent');
  const [eqNotes, setEqNotes] = useState('');

  // Cross-event quick operational forms
  const [modEventId, setModEventId] = useState('');
  const [costCat, setCostCat] = useState('Food & Ingredients');
  const [costDesc, setCostDesc] = useState('');
  const [costBudget, setCostBudget] = useState(500);
  const [costActual, setCostActual] = useState(0);

  const [staffEmpId, setStaffEmpId] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('Banquet Server');
  const [staffStart, setStaffStart] = useState('16:00');
  const [staffEnd, setStaffEnd] = useState('23:00');
  const [staffPay, setStaffPay] = useState(145);

  const [prepDish, setPrepDish] = useState('');
  const [prepDept, setPrepDept] = useState('Banquet Kitchen');
  const [prepQty, setPrepQty] = useState(60);
  const [prepUnit, setPrepUnit] = useState('portions');
  const [prepChef, setPrepChef] = useState('Marcus Chen');

  const openEventWorkspace = (
    id: string,
    targetTab: 'overview' | 'costs' | 'equipment' | 'staff' | 'production' | 'logistics' = 'overview'
  ) => {
    setDetailInitialTab(targetTab);
    setDetailEventId(id);
  };

  const loadAll = () => {
    setLoading(true);
    setErrorMsg('');
    Promise.all([
      apiClient.get('/operations/catering/dashboard', { params: { branchId: branchId || undefined } }),
      apiClient.get('/operations/catering/modules', { params: { branchId: branchId || undefined } }),
      apiClient.get('/operations/catering/events', {
        params: {
          page,
          limit: 12,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          sortBy,
          sortOrder,
          branchId: branchId || undefined,
        },
      }),
      apiClient.get('/operations/catering/inquiries'),
      apiClient.get('/operations/catering/quotes'),
      apiClient.get('/operations/catering/contracts'),
      apiClient.get('/operations/catering/packages'),
      apiClient.get('/operations/catering/menus'),
      apiClient.get('/operations/catering/equipment'),
    ])
      .then(([dRes, modRes, eRes, iRes, qRes, cRes, pRes, mRes, eqRes]) => {
        setDashboard(dRes.data);
        setModules(modRes.data);
        const evList: CateringEventRow[] = eRes.data.items ?? [];
        setEvents(evList);
        if (!modEventId && evList.length > 0) {
          setModEventId(evList[0]!._id);
        }
        setMeta(eRes.data.meta);
        setInquiries(iRes.data.items ?? []);
        setQuotes(qRes.data.items ?? []);
        setContracts(cRes.data.items ?? []);
        setPackages(pRes.data.items ?? []);
        setMenus(mRes.data.items ?? []);
        setEquipment(eqRes.data.items ?? []);
      })
      .catch((err) => setErrorMsg(getErrMsg(err, 'Failed to load catering operations data.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, [page, search, statusFilter, sortBy, sortOrder, branchId, tenant?._id]);

  // --- Event Actions ---
  const createEvent = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiClient.post('/operations/catering/events', {
        branchId: branchId || undefined,
        eventName: evName,
        clientName: evClient,
        clientContact: evContact,
        eventDate: evDate,
        venueAddress: evVenue,
        guestCount: evGuests,
        packageName: evPkg,
        menuName: evMenu,
        serviceStyle: evStyle,
        totalValue: evValue,
        depositPaid: evDeposit,
      });
      setEventModal(false);
      setEvName('');
      setEvClient('');
      setEvContact('');
      setEvVenue('');
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to book catering event.'));
    }
  };

  // --- Inquiry Actions ---
  const openInquiryForm = (iq?: InquiryItem) => {
    if (iq) {
      setEditingInquiry(iq);
      setInqClient(iq.clientName);
      setInqOrg(iq.organization || '');
      setInqEmail(iq.contactEmail || '');
      setInqPhone(iq.contactPhone || '');
      setInqType(iq.eventType);
      setInqDate(iq.eventDate);
      setInqVenue(iq.venuePreference || '');
      setInqGuests(iq.estimatedGuests);
      setInqBudget(iq.estimatedBudget);
      setInqDietary(iq.dietaryNotes || '');
    } else {
      setEditingInquiry(null);
      setInqClient('');
      setInqOrg('');
      setInqEmail('');
      setInqPhone('');
      setInqType('Corporate Gala');
      setInqDate('2027-01-18');
      setInqVenue('');
      setInqGuests(100);
      setInqBudget(6500);
      setInqDietary('');
    }
    setInquiryModal(true);
  };

  const saveInquiry = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const payload = {
        clientName: inqClient,
        organization: inqOrg,
        contactEmail: inqEmail,
        contactPhone: inqPhone,
        eventType: inqType,
        eventDate: inqDate,
        venuePreference: inqVenue,
        estimatedGuests: inqGuests,
        estimatedBudget: inqBudget,
        dietaryNotes: inqDietary,
      };
      if (editingInquiry) {
        await apiClient.patch(`/operations/catering/inquiries/${editingInquiry._id}`, payload);
      } else {
        await apiClient.post('/operations/catering/inquiries', payload);
      }
      setInquiryModal(false);
      setEditingInquiry(null);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to save inquiry.'));
    }
  };

  const updateInquiryStatus = async (id: string, status: string) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/inquiries/${id}`, { status });
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to update inquiry status.'));
    }
  };

  const convertInquiryToQuote = async (id: string) => {
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/inquiries/${id}/convert-quote`, {});
      setTab('quotes');
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to convert inquiry to quote.'));
    }
  };

  // --- Quote Actions ---
  const openQuoteForm = (q?: QuoteItem) => {
    if (q) {
      setEditingQuote(q);
      setQtClient(q.clientName);
      setQtEmail(q.contactEmail || '');
      setQtEvent(q.eventName);
      setQtDate(q.eventDate);
      setQtGuests(q.guestCount);
      setQtPkgName(q.packageName || 'Signature Heritage Banquet');
      setQtMenuName(q.menuName || '');
      const firstLine = q.lineItems?.[0];
      setQtUnitPrice(
        firstLine ? firstLine.unitPrice : Math.round(q.totalQuoteValue / Math.max(1, q.guestCount))
      );
      setQtUnitCost(firstLine ? firstLine.unitCost : 21);
      setQtTaxRate(q.taxRate ?? 13);
    } else {
      setEditingQuote(null);
      setQtClient('');
      setQtEmail('');
      setQtEvent('');
      setQtDate('2027-01-12');
      setQtGuests(100);
      setQtPkgName(packages[0]?.name || 'Signature Heritage Banquet');
      setQtMenuName(menus[0]?.name || '');
      setQtUnitPrice(packages[0]?.pricePerGuest || 58);
      setQtUnitCost(packages[0]?.costPerGuest || 21);
      setQtTaxRate(13);
    }
    setQuoteModal(true);
  };

  const saveQuote = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const payload = {
        clientName: qtClient,
        contactEmail: qtEmail,
        eventName: qtEvent,
        eventDate: qtDate,
        guestCount: qtGuests,
        packageName: qtPkgName,
        menuName: qtMenuName,
        taxRate: qtTaxRate,
        lineItems: [
          {
            category: 'Package & Menu',
            description: `${qtPkgName} (${qtGuests} guests)`,
            qty: qtGuests,
            unitPrice: qtUnitPrice,
            unitCost: qtUnitCost,
          },
        ],
      };
      if (editingQuote) {
        await apiClient.patch(`/operations/catering/quotes/${editingQuote._id}`, payload);
      } else {
        await apiClient.post('/operations/catering/quotes', payload);
      }
      setQuoteModal(false);
      setEditingQuote(null);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to save quote.'));
    }
  };

  const updateQuoteStatus = async (id: string, status: string) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/quotes/${id}`, { status });
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to update quote status.'));
    }
  };

  const convertQuoteToEvent = async (id: string) => {
    setErrorMsg('');
    try {
      const res = await apiClient.post(`/operations/catering/quotes/${id}/convert-event`);
      loadAll();
      if (res.data?.event?._id) {
        setTab('events');
        openEventWorkspace(res.data.event._id, 'overview');
      }
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to convert quote to event.'));
    }
  };

  // --- Contract Actions ---
  const createContract = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiClient.post('/operations/catering/contracts', {
        eventName: ctrEventName,
        clientName: ctrClient,
        eventDate: ctrDate,
        contractValue: ctrValue,
        depositRequired: ctrDepositReq,
        termsSummary: ctrTerms,
      });
      setContractModal(false);
      setCtrEventName('');
      setCtrClient('');
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to create contract.'));
    }
  };

  const submitContractSign = async (e: FormEvent) => {
    e.preventDefault();
    if (!signContract) return;
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/contracts/${signContract._id}`, {
        signedByClient: signName,
        depositPaid: signDeposit,
        status: signStatus,
      });
      setSignContract(null);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to update contract.'));
    }
  };

  // --- Package Actions ---
  const openPkgForm = (p?: PackageItem) => {
    if (p) {
      setEditingPkg(p);
      setPkgName(p.name);
      setPkgTier(p.tier);
      setPkgStyle(p.serviceStyle || 'Plated');
      setPkgPrice(p.pricePerGuest);
      setPkgCost(p.costPerGuest);
      setPkgMinGuests(p.minGuests);
      setPkgCourses((p.includedCourses || []).join(', '));
      setPkgDesc(p.description || '');
    } else {
      setEditingPkg(null);
      setPkgName('');
      setPkgTier('Signature');
      setPkgStyle('Plated');
      setPkgPrice(62);
      setPkgCost(22);
      setPkgMinGuests(25);
      setPkgCourses('Welcome Canapes, Main Banquet, Signature Dessert');
      setPkgDesc('');
    }
    setPkgModal(true);
  };

  const savePackage = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const payload = {
        name: pkgName,
        tier: pkgTier,
        serviceStyle: pkgStyle,
        pricePerGuest: pkgPrice,
        costPerGuest: pkgCost,
        minGuests: pkgMinGuests,
        includedCourses: pkgCourses
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
        description: pkgDesc,
      };
      if (editingPkg) {
        await apiClient.patch(`/operations/catering/packages/${editingPkg._id}`, payload);
      } else {
        await apiClient.post('/operations/catering/packages', payload);
      }
      setPkgModal(false);
      setEditingPkg(null);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to save catering package.'));
    }
  };

  const togglePkgActive = async (p: PackageItem) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/packages/${p._id}`, {
        isActive: p.isActive === false,
      });
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to toggle package availability.'));
    }
  };

  // --- Menu Actions ---
  const openMenuForm = (m?: MenuCatalogItem) => {
    if (m) {
      setEditingMenu(m);
      setMnName(m.name);
      setMnCuisine(m.cuisineStyle);
      setMnCourseType(m.courseType);
      setMnPrice(m.pricePerGuest);
      setMnCost(m.foodCostPerGuest);
      setMnItems(
        m.items?.length
          ? m.items.map((it) => ({
              name: it.name,
              course: it.course,
              dietaryTag: it.dietaryTag || '',
              allergens: it.allergens || '',
            }))
          : [{ name: '', course: 'Main', dietaryTag: '' }]
      );
    } else {
      setEditingMenu(null);
      setMnName('');
      setMnCuisine('Contemporary Fusion');
      setMnCourseType('3-Course Banquet');
      setMnPrice(65);
      setMnCost(22);
      setMnItems([
        { name: 'Artisanal Starter', course: 'Starter', dietaryTag: 'Veg' },
        { name: 'Herb-Crusted Main', course: 'Main', dietaryTag: 'GF' },
      ]);
    }
    setMenuModal(true);
  };

  const saveMenu = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const payload = {
        name: mnName,
        cuisineStyle: mnCuisine,
        courseType: mnCourseType,
        pricePerGuest: mnPrice,
        foodCostPerGuest: mnCost,
        items: mnItems.filter((it) => it.name.trim()),
      };
      if (editingMenu) {
        await apiClient.patch(`/operations/catering/menus/${editingMenu._id}`, payload);
      } else {
        await apiClient.post('/operations/catering/menus', payload);
      }
      setMenuModal(false);
      setEditingMenu(null);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to save catering menu.'));
    }
  };

  const toggleMenuActive = async (m: MenuCatalogItem) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/menus/${m._id}`, {
        isActive: m.isActive === false,
      });
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to toggle menu status.'));
    }
  };

  // --- Equipment Actions ---
  const openEqForm = (eq?: EquipmentCatalogItem) => {
    if (eq) {
      setEditingEq(eq);
      setEqName(eq.name);
      setEqCat(eq.category);
      setEqTotal(eq.totalQty);
      setEqRate(eq.unitRentalRate);
      setEqReplCost(eq.replacementCost ?? 100);
      setEqCondition((eq.condition as typeof eqCondition) || 'Excellent');
      setEqNotes(eq.notes || '');
    } else {
      setEditingEq(null);
      setEqName('');
      setEqCat('Chafing & Heating');
      setEqTotal(12);
      setEqRate(20);
      setEqReplCost(100);
      setEqCondition('Excellent');
      setEqNotes('');
    }
    setEqModal(true);
  };

  const saveEquipment = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const payload = {
        name: eqName,
        category: eqCat,
        totalQty: eqTotal,
        unitRentalRate: eqRate,
        replacementCost: eqReplCost,
        condition: eqCondition,
        notes: eqNotes,
      };
      if (editingEq) {
        await apiClient.patch(`/operations/catering/equipment/${editingEq._id}`, payload);
      } else {
        await apiClient.post('/operations/catering/equipment', payload);
      }
      setEqModal(false);
      setEditingEq(null);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to save catering equipment item.'));
    }
  };

  // --- Cross-Event Module Quick Actions ---
  const addModuleCost = async (e: FormEvent) => {
    e.preventDefault();
    if (!modEventId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${modEventId}/costs`, {
        category: costCat,
        description: costDesc,
        budgetedAmount: costBudget,
        actualAmount: costActual,
      });
      setCostDesc('');
      setCostBudget(0);
      setCostActual(0);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to log event expense.'));
    }
  };

  const deleteModuleCost = async (eventId: string, idx: number) => {
    setErrorMsg('');
    try {
      await apiClient.delete(`/operations/catering/events/${eventId}/costs/${idx}`);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to delete expense item.'));
    }
  };

  const addModuleStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!modEventId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${modEventId}/staff`, {
        employeeId: staffEmpId || undefined,
        staffName,
        role: staffRole,
        shiftStart: staffStart,
        shiftEnd: staffEnd,
        payRate: staffPay,
      });
      setStaffEmpId('');
      setStaffName('');
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to assign event staff.'));
    }
  };

  const updateModuleStaffStatus = async (
    eventId: string,
    idx: number,
    status: 'Scheduled' | 'Confirmed' | 'Checked In'
  ) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/events/${eventId}/staff/${idx}`, { status });
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to update staff status.'));
    }
  };

  const deleteModuleStaff = async (eventId: string, idx: number) => {
    setErrorMsg('');
    try {
      await apiClient.delete(`/operations/catering/events/${eventId}/staff/${idx}`);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to remove staff assignment.'));
    }
  };

  const addModulePrep = async (e: FormEvent) => {
    e.preventDefault();
    if (!modEventId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${modEventId}/production`, {
        dishOrPrepName: prepDish,
        department: prepDept,
        targetQty: prepQty,
        unit: prepUnit,
        assignedChef: prepChef,
      });
      setPrepDish('');
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to add production task.'));
    }
  };

  const updateModulePrepStatus = async (
    eventId: string,
    taskCode: string,
    dishOrPrepName: string,
    targetQty: number,
    status: 'Pending' | 'In Prep' | 'Ready' | 'Packed'
  ) => {
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/catering/events/${eventId}/production`, {
        taskCode,
        dishOrPrepName,
        targetQty,
        status,
      });
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to update production stage.'));
    }
  };

  const deleteModulePrep = async (eventId: string, taskCode: string) => {
    setErrorMsg('');
    try {
      await apiClient.delete(`/operations/catering/events/${eventId}/production/${taskCode}`);
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to remove production task.'));
    }
  };

  const updateModuleDispatchStatus = async (
    eventId: string,
    dispatchStatus: 'Pending' | 'Loading' | 'En Route' | 'On Site' | 'Returned'
  ) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/catering/events/${eventId}/logistics`, {
        dispatchStatus,
      });
      loadAll();
    } catch (err) {
      setErrorMsg(getErrMsg(err, 'Failed to update dispatch status.'));
    }
  };

  const s = dashboard?.summary;
  const ms = modules?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catering & Banquet Operations"
        subtitle="End-to-end catering modules: dashboard, inquiries, quotes, contracts, packages, menus, event execution, costs, equipment, staff, production, and logistics."
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openInquiryForm()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Inquiry</span>
              </button>
              <button
                type="button"
                onClick={() => openQuoteForm()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>New Quote</span>
              </button>
              <button
                type="button"
                onClick={() => setEventModal(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Book Event</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {errorMsg && (
        <div className="p-3 text-xs text-red-700 bg-red-50 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-900 rounded-xl flex items-center justify-between">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-xs font-medium underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            ['dashboard', 'Dashboard'],
            ['events', `Events (${events.length})`],
            ['inquiries', `Inquiries (${inquiries.length})`],
            ['quotes', `Quotes (${quotes.length})`],
            ['contracts', `Contracts (${contracts.length})`],
            ['packages', `Packages (${packages.length})`],
            ['menus', `Menus (${menus.length})`],
            ['equipment', `Equipments (${equipment.length})`],
            ['costs', `Costs (${modules?.costs.length ?? 0})`],
            ['staff', `Staffs (${modules?.staff.length ?? 0})`],
            ['production', `Production (${modules?.production.length ?? 0})`],
            ['logistics', `Logistics (${modules?.logistics.length ?? 0})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
              tab === k
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* DASHBOARD & CATERING MODULES HUB */}
      {tab === 'dashboard' && s && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">
                Event Pipeline Value
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">
                {format(s.pipelineValue)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {s.upcomingEventsCount} upcoming · {format(s.depositsCollected)} deposits collected
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">
                Gross Banquet Margin
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-600">
                {s.grossMarginPct}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Balance due {format(s.balanceOutstanding)}
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">
                Sales Funnel
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">
                {s.openInquiries} / {s.activeQuotes} / {s.signedContracts}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Open Inquiries / Quotes / Signed Contracts
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">
                Ops &amp; Equipment
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">
                {s.equipmentUtilizationPct}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {s.openPrepTasks} prep tasks · {s.staffShiftsCount} staff shifts
              </div>
            </div>
          </div>

          {/* Catering Modules Launcher */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold">Catering Modules Overview</h2>
              </div>
              <span className="text-[11px] text-slate-500">
                Click any module to open its dedicated workspace
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
              {[
                {
                  id: 'inquiries' as CateringTab,
                  title: 'Inquiries',
                  stat: `${s.openInquiries} open`,
                  icon: ClipboardList,
                },
                {
                  id: 'quotes' as CateringTab,
                  title: 'Quotes',
                  stat: `${s.activeQuotes} active`,
                  icon: FileText,
                },
                {
                  id: 'contracts' as CateringTab,
                  title: 'Contracts',
                  stat: `${s.signedContracts} signed`,
                  icon: FileSignature,
                },
                {
                  id: 'packages' as CateringTab,
                  title: 'Packages',
                  stat: `${ms?.packagesActive ?? packages.length} active`,
                  icon: Briefcase,
                },
                {
                  id: 'menus' as CateringTab,
                  title: 'Catering Menus',
                  stat: `${ms?.menusActive ?? menus.length} menus`,
                  icon: UtensilsCrossed,
                },
                {
                  id: 'equipment' as CateringTab,
                  title: 'Equipments',
                  stat: `${s.allocatedEquipUnits}/${s.totalEquipUnits} allocated`,
                  icon: Package,
                },
                {
                  id: 'costs' as CateringTab,
                  title: 'Catering Costs',
                  stat: `${format(ms?.actualCost ?? 0)} actual`,
                  icon: DollarSign,
                },
                {
                  id: 'staff' as CateringTab,
                  title: 'Catering Staffs',
                  stat: `${ms?.checkedInStaff ?? 0}/${ms?.staffCount ?? s.staffShiftsCount} checked in`,
                  icon: Users,
                },
                {
                  id: 'production' as CateringTab,
                  title: 'Kitchen Production',
                  stat: `${ms?.prodPacked ?? 0}/${ms?.prodTotal ?? 0} packed`,
                  icon: ChefHat,
                },
                {
                  id: 'logistics' as CateringTab,
                  title: 'Dispatch & Logistics',
                  stat: `${ms?.logisticsEnRouteOrOnSite ?? 0} active dispatches`,
                  icon: Truck,
                },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTab(m.id)}
                  className="p-3 text-left border border-slate-200 dark:border-slate-800 rounded-xl hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
                >
                  <div className="flex items-center justify-between text-slate-500">
                    <m.icon className="w-4 h-4" />
                    <span className="text-[11px] font-mono">{m.stat}</span>
                  </div>
                  <div className="mt-2 font-semibold text-slate-900 dark:text-slate-100">
                    {m.title}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Upcoming Catering Events</h2>
                <button
                  type="button"
                  onClick={() => setTab('events')}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  All events
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(dashboard?.upcomingEvents ?? []).map((ev) => (
                  <div
                    key={ev._id}
                    className="px-4 py-2.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-medium">
                        {ev.eventName} · <span className="font-mono">{ev.eventDate}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ev.clientName} · {ev.guestCount} guests · {format(ev.totalValue)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEventWorkspace(ev._id, 'overview')}
                      className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Open Workspace</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Recent Inquiries &amp; Contracts</h2>
                <button
                  type="button"
                  onClick={() => setTab('inquiries')}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Manage pipeline
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(dashboard?.recentInquiries ?? []).map((iq) => (
                  <div
                    key={iq._id}
                    className="px-4 py-2.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-medium">
                        {iq.clientName} {iq.organization ? `(${iq.organization})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {iq.eventType} · {iq.eventDate} · {iq.estimatedGuests} guests · {iq.status}
                      </div>
                    </div>
                    {canWrite && iq.status !== 'Converted' && iq.status !== 'Quoted' && (
                      <button
                        type="button"
                        onClick={() => convertInquiryToQuote(iq._id)}
                        className="text-accent hover:underline font-medium shrink-0"
                      >
                        Create Quote
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EVENTS LIST */}
      {tab === 'events' && (
        <DataTable
          rows={events}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search event #, event name, client, or package..."
          filterOptions={['All', 'Proposal', 'Confirmed', 'In Production', 'Completed', 'Cancelled']}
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
              key: 'eventName',
              label: 'Event & Client',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    <span className="font-mono text-xs text-slate-500 mr-1.5">{r.eventNumber}</span>
                    {r.eventName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {r.clientName} · {r.packageName}
                  </div>
                </div>
              ),
            },
            {
              key: 'eventDate',
              label: 'Date',
              sortable: true,
              render: (r) => <span className="font-mono text-xs">{r.eventDate}</span>,
            },
            {
              key: 'guestCount',
              label: 'Guests',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono">{r.guestCount}</span>,
            },
            {
              key: 'totalValue',
              label: 'Contract',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono font-semibold">{format(r.totalValue)}</span>,
            },
            {
              key: 'depositPaid',
              label: 'Balance Due',
              align: 'right',
              render: (r) => (
                <span className="font-mono text-xs">
                  {format(Math.max(0, r.totalValue - r.depositPaid))}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => <span className="text-xs font-medium">{r.status}</span>,
            },
            {
              key: 'actions',
              label: 'Workspace',
              align: 'right',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => openEventWorkspace(r._id, 'overview')}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Open Event Details
                </button>
              ),
            },
          ]}
        />
      )}

      {/* INQUIRIES */}
      {tab === 'inquiries' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 font-medium">Inquiry #</th>
                <th className="py-2.5 px-4 font-medium">Client / Organization</th>
                <th className="py-2.5 px-4 font-medium">Event &amp; Date</th>
                <th className="py-2.5 px-4 font-medium text-right">Guests</th>
                <th className="py-2.5 px-4 font-medium text-right">Est. Budget</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                {canWrite && <th className="py-2.5 px-4 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {inquiries.map((iq) => (
                <tr key={iq._id}>
                  <td className="py-2.5 px-4 font-mono font-semibold">{iq.inquiryNumber}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium">{iq.clientName}</div>
                    <div className="text-[11px] text-slate-500">
                      {iq.organization} {iq.contactEmail ? `· ${iq.contactEmail}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-4">
                    <div>{iq.eventType}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {iq.eventDate} {iq.venuePreference ? `· ${iq.venuePreference}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono">{iq.estimatedGuests}</td>
                  <td className="py-2.5 px-4 text-right font-mono">
                    {format(iq.estimatedBudget)}
                  </td>
                  <td className="py-2.5 px-4">
                    {canWrite ? (
                      <select
                        value={iq.status}
                        onChange={(e) => updateInquiryStatus(iq._id, e.target.value)}
                        className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-xs font-medium"
                      >
                        <option value="New">New</option>
                        <option value="Qualified">Qualified</option>
                        <option value="Quoted">Quoted</option>
                        <option value="Converted">Converted</option>
                        <option value="Archived">Archived</option>
                      </select>
                    ) : (
                      <span className="font-medium">{iq.status}</span>
                    )}
                  </td>
                  {canWrite && (
                    <td className="py-2.5 px-4 text-right space-x-3">
                      <button
                        type="button"
                        onClick={() => openInquiryForm(iq)}
                        className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
                      >
                        Edit
                      </button>
                      {iq.status !== 'Quoted' && iq.status !== 'Converted' && (
                        <button
                          type="button"
                          onClick={() => convertInquiryToQuote(iq._id)}
                          className="text-accent hover:underline font-medium"
                        >
                          Convert to Quote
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

      {/* QUOTES */}
      {tab === 'quotes' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => openQuoteForm()}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Catering Quote</span>
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Quote #</th>
                  <th className="py-2.5 px-4 font-medium">Event &amp; Client</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium text-right">Guests</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Quote</th>
                  <th className="py-2.5 px-4 font-medium text-right">Margin</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  {canWrite && <th className="py-2.5 px-4 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {quotes.map((q) => (
                  <tr key={q._id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{q.quoteNumber}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{q.eventName}</div>
                      <div className="text-[11px] text-slate-500">
                        {q.clientName} · {q.packageName}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono">{q.eventDate}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{q.guestCount}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">
                      {format(q.totalQuoteValue)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-emerald-600">
                      {q.projectedMarginPct}%
                    </td>
                    <td className="py-2.5 px-4">
                      {canWrite && q.status !== 'Converted' ? (
                        <select
                          value={q.status}
                          onChange={(e) => updateQuoteStatus(q._id, e.target.value)}
                          className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-xs font-medium"
                        >
                          <option value="Draft">Draft</option>
                          <option value="Sent">Sent</option>
                          <option value="Accepted">Accepted</option>
                          <option value="Declined">Declined</option>
                        </select>
                      ) : (
                        <span className="font-medium">{q.status}</span>
                      )}
                    </td>
                    {canWrite && (
                      <td className="py-2.5 px-4 text-right space-x-3">
                        {q.status !== 'Converted' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openQuoteForm(q)}
                              className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => convertQuoteToEvent(q._id)}
                              className="text-accent hover:underline font-medium"
                            >
                              Convert to Event &amp; Contract
                            </button>
                          </>
                        ) : (
                          <span className="text-emerald-600 font-medium">Converted</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CONTRACTS */}
      {tab === 'contracts' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setContractModal(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Catering Contract</span>
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Contract #</th>
                  <th className="py-2.5 px-4 font-medium">Event &amp; Client</th>
                  <th className="py-2.5 px-4 font-medium text-right">Value</th>
                  <th className="py-2.5 px-4 font-medium text-right">Deposit Paid / Req</th>
                  <th className="py-2.5 px-4 font-medium">Signed By</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  {canWrite && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {contracts.map((c) => (
                  <tr key={c._id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{c.contractNumber}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{c.eventName}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.clientName} · {c.eventDate}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">
                      {format(c.contractValue)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {format(c.depositPaid)} / {format(c.depositRequired)}
                    </td>
                    <td className="py-2.5 px-4">{c.signedByClient || 'Awaiting signature'}</td>
                    <td className="py-2.5 px-4 font-medium">{c.status}</td>
                    {canWrite && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSignContract(c);
                            setSignName(c.signedByClient || c.clientName);
                            setSignDeposit(c.depositPaid || c.depositRequired);
                            setSignStatus(
                              (c.status as typeof signStatus) === 'Draft' ? 'Signed' : (c.status as typeof signStatus)
                            );
                          }}
                          className="text-accent hover:underline font-medium"
                        >
                          Sign / Update Contract
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PACKAGES */}
      {tab === 'packages' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => openPkgForm()}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Catering Package</span>
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {packages.map((p) => {
              const marginPct =
                p.pricePerGuest > 0
                  ? Math.round(((p.pricePerGuest - p.costPerGuest) / p.pricePerGuest) * 100)
                  : 0;
              return (
                <div
                  key={p._id}
                  className={`p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 text-xs ${
                    p.isActive === false ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-slate-500">
                      {p.packageCode} · {p.tier}
                    </span>
                    <span className="font-mono font-semibold text-base">
                      {format(p.pricePerGuest)}/guest
                    </span>
                  </div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {p.name}
                  </div>
                  <div className="text-slate-500">
                    {p.serviceStyle} · Min {p.minGuests} guests · Cost {format(p.costPerGuest)} (
                    {marginPct}% margin)
                  </div>
                  <div className="pt-1 text-slate-600 dark:text-slate-300">
                    {p.includedCourses.join(' · ')}
                  </div>
                  {canWrite && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => togglePkgActive(p)}
                        className="text-slate-500 hover:underline font-medium"
                      >
                        {p.isActive === false ? 'Activate' : 'Deactivate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openPkgForm(p)}
                        className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit Package</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CATERING MENUS */}
      {tab === 'menus' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => openMenuForm()}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Catering Menu</span>
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold">Catering Banquet Menus</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {menus.map((m) => (
                <div
                  key={m._id}
                  className={`p-4 text-xs space-y-1.5 ${m.isActive === false ? 'opacity-60' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-sm">
                      <span className="font-mono text-xs text-slate-500 mr-2">{m.menuCode}</span>
                      {m.name}
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono font-semibold">
                        {format(m.pricePerGuest)}/guest (Food cost {format(m.foodCostPerGuest)})
                      </span>
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => toggleMenuActive(m)}
                            className="text-slate-500 hover:underline font-medium"
                          >
                            {m.isActive === false ? 'Activate' : 'Disable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openMenuForm(m)}
                            className="text-accent hover:underline font-medium"
                          >
                            Edit Menu
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="text-slate-500">
                    {m.cuisineStyle} · {m.courseType}
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">
                    {m.items
                      .map(
                        (it) =>
                          `${it.course}: ${it.name}${it.dietaryTag ? ` (${it.dietaryTag})` : ''}`
                      )
                      .join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EQUIPMENTS */}
      {tab === 'equipment' && (
        <div className="space-y-6">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => openEqForm()}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Catering Equipment</span>
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Code</th>
                  <th className="py-2.5 px-4 font-medium">Equipment Item</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium text-right">Available / Total</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rental Rate</th>
                  <th className="py-2.5 px-4 font-medium text-right">Condition</th>
                  {canWrite && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {equipment.map((eq) => (
                  <tr key={eq._id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{eq.itemCode}</td>
                    <td className="py-2.5 px-4 font-medium">{eq.name}</td>
                    <td className="py-2.5 px-4 text-slate-500">{eq.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">
                      {eq.totalQty - eq.allocatedQty} / {eq.totalQty}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">{format(eq.unitRentalRate)}</td>
                    <td className="py-2.5 px-4 text-right">{eq.condition}</td>
                    {canWrite && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEqForm(eq)}
                          className="text-accent hover:underline font-medium"
                        >
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {modules && modules.equipmentAllocations.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
                Active Event Gear Allocations
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                    <th className="py-2 px-4">Event</th>
                    <th className="py-2 px-4">Equipment</th>
                    <th className="py-2 px-4 text-right">Qty</th>
                    <th className="py-2 px-4 text-right">Rental Fee</th>
                    <th className="py-2 px-4">Status</th>
                    <th className="py-2 px-4 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {modules.equipmentAllocations.map((a, i) => (
                    <tr key={`${a.eventId}-${a.equipmentId}-${i}`}>
                      <td className="py-2 px-4">
                        <span className="font-mono text-slate-500 mr-1.5">{a.eventNumber}</span>
                        {a.eventName}
                      </td>
                      <td className="py-2 px-4 font-medium">{a.itemName}</td>
                      <td className="py-2 px-4 text-right font-mono">{a.qty}</td>
                      <td className="py-2 px-4 text-right font-mono">{format(a.rentalFee)}</td>
                      <td className="py-2 px-4">{a.status}</td>
                      <td className="py-2 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEventWorkspace(a.eventId, 'equipment')}
                          className="text-accent hover:underline font-medium"
                        >
                          Open Gear Tab
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CATERING COSTS */}
      {tab === 'costs' && modules && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase text-slate-500">Total Budgeted Costs</div>
              <div className="mt-1 text-xl font-semibold font-mono">
                {format(modules.summary.budgetedCost)}
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase text-slate-500">Actual Recorded Costs</div>
              <div className="mt-1 text-xl font-semibold font-mono">
                {format(modules.summary.actualCost)}
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase text-slate-500">Budget Variance</div>
              <div
                className={`mt-1 text-xl font-semibold font-mono ${
                  modules.summary.costVariance >= 0 ? 'text-emerald-600' : 'text-red-600'
                }`}
              >
                {format(modules.summary.costVariance)}
              </div>
            </div>
          </div>

          {canWrite && events.length > 0 && (
            <form
              onSubmit={addModuleCost}
              className="grid grid-cols-1 sm:grid-cols-6 gap-2 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            >
              <select
                value={modEventId}
                onChange={(e) => setModEventId(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {events.map((ev) => (
                  <option key={ev._id} value={ev._id}>
                    {ev.eventNumber} · {ev.eventName}
                  </option>
                ))}
              </select>
              <select
                value={costCat}
                onChange={(e) => setCostCat(e.target.value)}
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
                  Log
                </button>
              </div>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-4">Event</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Budget</th>
                  <th className="py-2.5 px-4 text-right">Actual</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {modules.costs.map((c) => (
                  <tr key={`${c.eventId}-${c.index}`}>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{c.eventName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {c.eventNumber} · {c.eventDate}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-medium">{c.category}</td>
                    <td className="py-2.5 px-4">{c.description}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{format(c.budgetedAmount)}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">
                      {format(c.actualAmount)}
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openEventWorkspace(c.eventId, 'costs')}
                        className="text-accent hover:underline font-medium"
                      >
                        Edit in Event
                      </button>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => deleteModuleCost(c.eventId, c.index)}
                          className="text-red-600 hover:underline"
                          title="Delete cost item"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CATERING STAFFS */}
      {tab === 'staff' && modules && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase text-slate-500">Assigned Shifts</div>
              <div className="mt-1 text-xl font-semibold font-mono">{modules.summary.staffCount}</div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase text-slate-500">Checked In On-Site</div>
              <div className="mt-1 text-xl font-semibold font-mono text-emerald-600">
                {modules.summary.checkedInStaff}
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase text-slate-500">Committed Event Payroll</div>
              <div className="mt-1 text-xl font-semibold font-mono">
                {format(modules.summary.totalStaffPayroll)}
              </div>
            </div>
          </div>

          {canWrite && events.length > 0 && (
            <form
              onSubmit={addModuleStaff}
              className="grid grid-cols-1 sm:grid-cols-6 gap-2 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            >
              <select
                value={modEventId}
                onChange={(e) => setModEventId(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {events.map((ev) => (
                  <option key={ev._id} value={ev._id}>
                    {ev.eventNumber} · {ev.eventName}
                  </option>
                ))}
              </select>
              <select
                value={staffEmpId}
                onChange={(e) => {
                  setStaffEmpId(e.target.value);
                  const found = modules.employees.find((emp) => emp._id === e.target.value);
                  if (found) {
                    setStaffName(found.fullName);
                    if (found.designationTitle) setStaffRole(found.designationTitle);
                  }
                }}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">-- Roster Employee --</option>
                {modules.employees.map((emp) => (
                  <option key={emp._id} value={emp._id}>
                    {emp.fullName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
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
                value={`${staffStart}-${staffEnd}`}
                onChange={(e) => {
                  const [a, b] = e.target.value.split('-');
                  if (a) setStaffStart(a);
                  if (b) setStaffEnd(b);
                }}
                placeholder="16:00-23:00"
                className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <div className="flex gap-1.5">
                <input
                  type="number"
                  value={staffPay}
                  onChange={(e) => setStaffPay(Number(e.target.value))}
                  placeholder="Pay"
                  className="w-full px-2 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <button type="submit" className="btn-accent px-3 py-1.5 rounded-lg font-medium shrink-0">
                  Assign
                </button>
              </div>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-4">Staff Member</th>
                  <th className="py-2.5 px-4">Event</th>
                  <th className="py-2.5 px-4">Role &amp; Shift</th>
                  <th className="py-2.5 px-4 text-right">Pay Rate</th>
                  <th className="py-2.5 px-4">Status</th>
                  {canWrite && <th className="py-2.5 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {modules.staff.map((st) => (
                  <tr key={`${st.eventId}-${st.index}`}>
                    <td className="py-2.5 px-4 font-medium">{st.staffName}</td>
                    <td className="py-2.5 px-4">
                      <div>{st.eventName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{st.eventDate}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div>{st.role}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {st.shiftStart} – {st.shiftEnd}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">{format(st.payRate)}</td>
                    <td className="py-2.5 px-4">
                      {canWrite ? (
                        <select
                          value={st.status}
                          onChange={(e) =>
                            updateModuleStaffStatus(
                              st.eventId,
                              st.index,
                              e.target.value as 'Scheduled' | 'Confirmed' | 'Checked In'
                            )
                          }
                          className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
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
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => deleteModuleStaff(st.eventId, st.index)}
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
        </div>
      )}

      {/* CATERING PRODUCTION */}
      {tab === 'production' && modules && (
        <div className="space-y-4">
          {canWrite && events.length > 0 && (
            <form
              onSubmit={addModulePrep}
              className="grid grid-cols-1 sm:grid-cols-6 gap-2 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            >
              <select
                value={modEventId}
                onChange={(e) => setModEventId(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {events.map((ev) => (
                  <option key={ev._id} value={ev._id}>
                    {ev.eventNumber} · {ev.eventName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={prepDish}
                onChange={(e) => setPrepDish(e.target.value)}
                placeholder="Banquet dish / prep task"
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
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={prepChef}
                  onChange={(e) => setPrepChef(e.target.value)}
                  placeholder="Chef"
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <button type="submit" className="btn-accent px-3 py-1.5 rounded-lg font-medium shrink-0">
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Event</th>
                  <th className="py-2.5 px-4">Prep Task</th>
                  <th className="py-2.5 px-4">Station &amp; Chef</th>
                  <th className="py-2.5 px-4 text-right">Target Qty</th>
                  <th className="py-2.5 px-4">Stage</th>
                  {canWrite && <th className="py-2.5 px-4 text-right">Remove</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {modules.production.map((t) => (
                  <tr key={`${t.eventId}-${t.taskCode}`}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{t.taskCode}</td>
                    <td className="py-2.5 px-4">
                      <div>{t.eventName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{t.eventDate}</div>
                    </td>
                    <td className="py-2.5 px-4 font-medium">{t.dishOrPrepName}</td>
                    <td className="py-2.5 px-4 text-slate-500">
                      {t.department} · {t.assignedChef}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {t.targetQty} {t.unit}
                    </td>
                    <td className="py-2.5 px-4">
                      {canWrite ? (
                        <select
                          value={t.status}
                          onChange={(e) =>
                            updateModulePrepStatus(
                              t.eventId,
                              t.taskCode,
                              t.dishOrPrepName,
                              t.targetQty,
                              e.target.value as 'Pending' | 'In Prep' | 'Ready' | 'Packed'
                            )
                          }
                          className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                        >
                          <option value="Pending">Pending</option>
                          <option value="In Prep">In Prep</option>
                          <option value="Ready">Ready</option>
                          <option value="Packed">Packed</option>
                        </select>
                      ) : (
                        t.status
                      )}
                    </td>
                    {canWrite && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => deleteModulePrep(t.eventId, t.taskCode)}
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
        </div>
      )}

      {/* CATERING LOGISTICS */}
      {tab === 'logistics' && modules && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2.5 px-4">Event &amp; Venue</th>
                <th className="py-2.5 px-4">Vehicle &amp; Driver</th>
                <th className="py-2.5 px-4">Load / Setup / Teardown</th>
                <th className="py-2.5 px-4">Dispatch Status</th>
                <th className="py-2.5 px-4 text-right">Schedule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {modules.logistics.map((row) => (
                <tr key={row.eventId}>
                  <td className="py-2.5 px-4">
                    <div className="font-medium">
                      <span className="font-mono text-slate-500 mr-1.5">{row.eventNumber}</span>
                      {row.eventName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {row.eventDate} · {row.venueAddress} ({row.guestCount} guests)
                    </div>
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium">
                      {row.logistics.dispatchVehicle || 'Unassigned Vehicle'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Driver: {row.logistics.driverName || 'TBD'}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px]">
                    Load {row.logistics.loadTime || '—'} · Setup {row.logistics.setupTime || '—'} ·
                    Tear {row.logistics.teardownTime || '—'}
                  </td>
                  <td className="py-2.5 px-4">
                    {canWrite ? (
                      <select
                        value={row.logistics.dispatchStatus || 'Pending'}
                        onChange={(e) =>
                          updateModuleDispatchStatus(
                            row.eventId,
                            e.target.value as
                              | 'Pending'
                              | 'Loading'
                              | 'En Route'
                              | 'On Site'
                              | 'Returned'
                          )
                        }
                        className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Loading">Loading</option>
                        <option value="En Route">En Route</option>
                        <option value="On Site">On Site</option>
                        <option value="Returned">Returned</option>
                      </select>
                    ) : (
                      row.logistics.dispatchStatus
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEventWorkspace(row.eventId, 'logistics')}
                      className="text-accent hover:underline font-medium"
                    >
                      Edit Dispatch Plan
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CateringEventDetailModal
        eventId={detailEventId}
        initialTab={detailInitialTab}
        onClose={() => setDetailEventId(null)}
        onUpdated={loadAll}
        canWrite={Boolean(canWrite)}
      />

      {/* MODALS */}
      <Modal isOpen={eventModal} onClose={() => setEventModal(false)} title="Book Catering Event">
        <form onSubmit={createEvent} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Name</label>
              <input
                type="text"
                required
                value={evName}
                onChange={(e) => setEvName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Client Name</label>
              <input
                type="text"
                required
                value={evClient}
                onChange={(e) => setEvClient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Client Contact</label>
              <input
                type="text"
                value={evContact}
                onChange={(e) => setEvContact(e.target.value)}
                placeholder="Email or phone"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Venue Address</label>
              <input
                type="text"
                value={evVenue}
                onChange={(e) => setEvVenue(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Date</label>
              <input
                type="date"
                value={evDate}
                onChange={(e) => setEvDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Guest Count</label>
              <input
                type="number"
                min={10}
                value={evGuests}
                onChange={(e) => setEvGuests(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Service Style</label>
              <select
                value={evStyle}
                onChange={(e) => setEvStyle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Plated">Plated</option>
                <option value="Buffet">Buffet</option>
                <option value="Cocktail & Canapés">Cocktail &amp; Canapés</option>
                <option value="Family Style">Family Style</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Package</label>
              <input
                type="text"
                value={evPkg}
                onChange={(e) => setEvPkg(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Banquet Menu</label>
              <input
                type="text"
                value={evMenu}
                onChange={(e) => setEvMenu(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Total Value ({symbol})</label>
              <input
                type="number"
                value={evValue}
                onChange={(e) => setEvValue(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Deposit Paid ({symbol})</label>
              <input
                type="number"
                value={evDeposit}
                onChange={(e) => setEvDeposit(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEventModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Event
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={inquiryModal}
        onClose={() => setInquiryModal(false)}
        title={editingInquiry ? `Edit Inquiry · ${editingInquiry.inquiryNumber}` : 'Log Catering Inquiry'}
      >
        <form onSubmit={saveInquiry} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Client Contact</label>
              <input
                type="text"
                required
                value={inqClient}
                onChange={(e) => setInqClient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Organization</label>
              <input
                type="text"
                value={inqOrg}
                onChange={(e) => setInqOrg(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Contact Email</label>
              <input
                type="email"
                value={inqEmail}
                onChange={(e) => setInqEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Contact Phone</label>
              <input
                type="text"
                value={inqPhone}
                onChange={(e) => setInqPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Type</label>
              <input
                type="text"
                value={inqType}
                onChange={(e) => setInqType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Date</label>
              <input
                type="date"
                value={inqDate}
                onChange={(e) => setInqDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Estimated Guests</label>
              <input
                type="number"
                value={inqGuests}
                onChange={(e) => setInqGuests(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Budget ({symbol})</label>
              <input
                type="number"
                value={inqBudget}
                onChange={(e) => setInqBudget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Venue Preference</label>
              <input
                type="text"
                value={inqVenue}
                onChange={(e) => setInqVenue(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Dietary &amp; Service Notes</label>
            <input
              type="text"
              value={inqDietary}
              onChange={(e) => setInqDietary(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setInquiryModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingInquiry ? 'Save Inquiry' : 'Log Inquiry'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={quoteModal}
        onClose={() => setQuoteModal(false)}
        title={editingQuote ? `Edit Quote · ${editingQuote.quoteNumber}` : 'Create Catering Quote'}
      >
        <form onSubmit={saveQuote} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Client Name</label>
              <input
                type="text"
                required
                value={qtClient}
                onChange={(e) => setQtClient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Client Email</label>
              <input
                type="email"
                value={qtEmail}
                onChange={(e) => setQtEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Name</label>
              <input
                type="text"
                required
                value={qtEvent}
                onChange={(e) => setQtEvent(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Event Date</label>
              <input
                type="date"
                value={qtDate}
                onChange={(e) => setQtDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Package</label>
              <input
                type="text"
                value={qtPkgName}
                onChange={(e) => setQtPkgName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Banquet Menu</label>
              <input
                type="text"
                value={qtMenuName}
                onChange={(e) => setQtMenuName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Guests</label>
              <input
                type="number"
                min={10}
                value={qtGuests}
                onChange={(e) => setQtGuests(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Price/Guest</label>
              <input
                type="number"
                value={qtUnitPrice}
                onChange={(e) => setQtUnitPrice(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Cost/Guest</label>
              <input
                type="number"
                value={qtUnitCost}
                onChange={(e) => setQtUnitCost(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tax %</label>
              <input
                type="number"
                step="0.1"
                value={qtTaxRate}
                onChange={(e) => setQtTaxRate(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs flex justify-between">
            <span>Estimated Quote Total (incl. tax):</span>
            <span className="font-mono font-semibold">
              {format(qtGuests * qtUnitPrice * (1 + qtTaxRate / 100))}
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuoteModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingQuote ? 'Update Quote' : 'Generate Quote'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={contractModal}
        onClose={() => setContractModal(false)}
        title="Create Catering Contract"
      >
        <form onSubmit={createContract} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Name</label>
              <input
                type="text"
                required
                value={ctrEventName}
                onChange={(e) => setCtrEventName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Client Name</label>
              <input
                type="text"
                required
                value={ctrClient}
                onChange={(e) => setCtrClient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Date</label>
              <input
                type="date"
                value={ctrDate}
                onChange={(e) => setCtrDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Contract Value ({symbol})</label>
              <input
                type="number"
                value={ctrValue}
                onChange={(e) => setCtrValue(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Deposit Required ({symbol})</label>
              <input
                type="number"
                value={ctrDepositReq}
                onChange={(e) => setCtrDepositReq(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Terms Summary</label>
            <input
              type="text"
              value={ctrTerms}
              onChange={(e) => setCtrTerms(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setContractModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Contract
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(signContract)}
        onClose={() => setSignContract(null)}
        title={`Contract Sign-Off · ${signContract?.contractNumber ?? ''}`}
      >
        <form onSubmit={submitContractSign} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Signed By Client Representative</label>
            <input
              type="text"
              required
              value={signName}
              onChange={(e) => setSignName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Deposit Received ({symbol})</label>
              <input
                type="number"
                step="0.01"
                value={signDeposit}
                onChange={(e) => setSignDeposit(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Contract Status</label>
              <select
                value={signStatus}
                onChange={(e) => setSignStatus(e.target.value as typeof signStatus)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Draft">Draft</option>
                <option value="Sent for Signature">Sent for Signature</option>
                <option value="Signed">Signed</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSignContract(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Update Contract
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={pkgModal}
        onClose={() => setPkgModal(false)}
        title={editingPkg ? `Edit Package · ${editingPkg.packageCode}` : 'Create Catering Package'}
      >
        <form onSubmit={savePackage} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Package Name</label>
              <input
                type="text"
                required
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tier</label>
              <select
                value={pkgTier}
                onChange={(e) => setPkgTier(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Essential">Essential</option>
                <option value="Signature">Signature</option>
                <option value="Executive">Executive</option>
                <option value="Royal">Royal</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Style</label>
              <select
                value={pkgStyle}
                onChange={(e) => setPkgStyle(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Plated">Plated</option>
                <option value="Buffet">Buffet</option>
                <option value="Cocktail & Canapés">Cocktail</option>
                <option value="Family Style">Family</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Min Guests</label>
              <input
                type="number"
                min={5}
                value={pkgMinGuests}
                onChange={(e) => setPkgMinGuests(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Price ({symbol})</label>
              <input
                type="number"
                value={pkgPrice}
                onChange={(e) => setPkgPrice(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Cost ({symbol})</label>
              <input
                type="number"
                value={pkgCost}
                onChange={(e) => setPkgCost(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              Included Courses (comma-separated)
            </label>
            <input
              type="text"
              value={pkgCourses}
              onChange={(e) => setPkgCourses(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input
              type="text"
              value={pkgDesc}
              onChange={(e) => setPkgDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPkgModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Package
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={menuModal}
        onClose={() => setMenuModal(false)}
        title={editingMenu ? `Edit Menu · ${editingMenu.menuCode}` : 'Create Catering Menu'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={saveMenu} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Menu Name</label>
              <input
                type="text"
                required
                value={mnName}
                onChange={(e) => setMnName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Cuisine Style</label>
              <input
                type="text"
                value={mnCuisine}
                onChange={(e) => setMnCuisine(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Course Format</label>
              <input
                type="text"
                value={mnCourseType}
                onChange={(e) => setMnCourseType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Price / Guest ({symbol})</label>
              <input
                type="number"
                value={mnPrice}
                onChange={(e) => setMnPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Food Cost / Guest ({symbol})</label>
              <input
                type="number"
                value={mnCost}
                onChange={(e) => setMnCost(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium">Course Items</label>
              <button
                type="button"
                onClick={() =>
                  setMnItems((prev) => [...prev, { name: '', course: 'Main', dietaryTag: '' }])
                }
                className="text-xs text-accent hover:underline font-medium"
              >
                + Add Dish
              </button>
            </div>
            {mnItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={it.course}
                  onChange={(e) =>
                    setMnItems((prev) =>
                      prev.map((row, rIdx) =>
                        rIdx === idx ? { ...row, course: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Course"
                  className="col-span-3 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="text"
                  value={it.name}
                  onChange={(e) =>
                    setMnItems((prev) =>
                      prev.map((row, rIdx) =>
                        rIdx === idx ? { ...row, name: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Dish name"
                  className="col-span-5 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="text"
                  value={it.dietaryTag || ''}
                  onChange={(e) =>
                    setMnItems((prev) =>
                      prev.map((row, rIdx) =>
                        rIdx === idx ? { ...row, dietaryTag: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Dietary (Veg/GF)"
                  className="col-span-3 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setMnItems((prev) => prev.filter((_, rIdx) => rIdx !== idx))}
                  className="col-span-1 text-red-600 text-center"
                >
                  <Trash2 className="w-3.5 h-3.5 inline" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMenuModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Menu
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={eqModal}
        onClose={() => setEqModal(false)}
        title={editingEq ? `Edit Equipment · ${editingEq.itemCode}` : 'Add Catering Equipment'}
      >
        <form onSubmit={saveEquipment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Equipment Name</label>
              <input
                type="text"
                required
                value={eqName}
                onChange={(e) => setEqName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={eqCat}
                onChange={(e) => setEqCat(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Chafing & Heating">Chafing &amp; Heating</option>
                <option value="Tableware & Glass">Tableware &amp; Glass</option>
                <option value="Linen & Decor">Linen &amp; Decor</option>
                <option value="Bar & Beverage">Bar &amp; Beverage</option>
                <option value="Transport & Warmers">Transport &amp; Warmers</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Total Stock</label>
              <input
                type="number"
                min={1}
                value={eqTotal}
                onChange={(e) => setEqTotal(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Rental ({symbol})</label>
              <input
                type="number"
                value={eqRate}
                onChange={(e) => setEqRate(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Replace ({symbol})</label>
              <input
                type="number"
                value={eqReplCost}
                onChange={(e) => setEqReplCost(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Condition</label>
              <select
                value={eqCondition}
                onChange={(e) => setEqCondition(e.target.value as typeof eqCondition)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Excellent">Excellent</option>
                <option value="Good">Good</option>
                <option value="Maintenance">Maintenance</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Storage &amp; Maintenance Notes</label>
            <input
              type="text"
              value={eqNotes}
              onChange={(e) => setEqNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEqModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Equipment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
