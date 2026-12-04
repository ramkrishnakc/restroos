import type { PaginationMeta } from '@restro/shared';
import {
  Award,
  BookMarked,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  FileCheck2,
  HeartHandshake,
  LayoutDashboard,
  Plus,
  Search,
  Star,
  Target,
  Trash2,
  UserCheck,
  UserCircle2,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/ui/DataTable';
import { ImageUploadField } from '../components/ui/ImageUploadField';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectBranches,
  selectHasPermission,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';
import { DEFAULT_AVATAR } from '../types';

type HrTab =
  'dashboard' | 'employees' | 'profile' | 'benefits' | 'goals' | 'performance' | 'policies';

interface EmployeeRecord {
  _id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string;
  branchId?: string;
  branchName: string;
  departmentName: string;
  designationTitle: string;
  employmentType: string;
  baseMonthlySalary: number;
  shiftPattern: string;
  status: string;
  avatarUrl?: string;
  dateOfBirth?: string;
  gender?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  bankName?: string;
  bankAccountLast4?: string;
  taxIdPan?: string;
  managerName?: string;
  salaryStructureId?: string;
  salaryStructureName?: string;
  bioNotes?: string;
  hiredAt?: string;
}

interface HrBenefitRow {
  _id: string;
  name: string;
  code: string;
  category: string;
  provider?: string;
  employerContribution: number;
  employeeContribution: number;
  frequency: string;
  eligibility?: string;
  description?: string;
  enrolledEmployeeIds: string[];
  isActive: boolean;
}

interface HrGoalRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  employeeCode?: string;
  departmentName?: string;
  title: string;
  category: string;
  metricTarget?: string;
  currentValue: number;
  targetValue: number;
  unit: string;
  progressPct: number;
  dueDate: string;
  weightPct: number;
  status: string;
  notes?: string;
}

interface HrReviewRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  employeeCode?: string;
  departmentName?: string;
  reviewerName: string;
  reviewPeriod: string;
  reviewType: string;
  rating: number;
  kpiScore: number;
  strengths?: string;
  improvements?: string;
  goalsSummary?: string;
  recommendation: string;
  status: string;
  reviewedAt?: string;
}

interface HrPolicyRow {
  _id: string;
  title: string;
  policyCode: string;
  category: string;
  version: string;
  effectiveDate: string;
  mandatoryAck: boolean;
  summary?: string;
  content?: string;
  acknowledgedByEmployeeIds: string[];
  status: string;
}

interface HrDashboardData {
  summary: {
    totalEmployees: number;
    activeCount: number;
    onLeaveCount: number;
    fullTimeCount: number;
    partTimeCount: number;
    totalMonthlyPayroll: number;
    activeBenefitsCount: number;
    totalBenefitEnrollments: number;
    activeGoalsCount: number;
    avgGoalProgress: number;
    reviewsCount: number;
    avgRating: number;
    activePoliciesCount: number;
    policyCompliancePct: number;
  };
  departmentBreakdown: Array<{ department: string; headcount: number; monthlyPayroll: number }>;
  recentHires: EmployeeRecord[];
  goalsHighlights: HrGoalRow[];
  recentReviews: HrReviewRow[];
}

interface Employee360Profile {
  employee: EmployeeRecord;
  salaryStructure: {
    name: string;
    code: string;
    basicPercent: number;
    hraPercent: number;
    providentFundPercent: number;
    taxRatePercent: number;
  } | null;
  benefits: HrBenefitRow[];
  goals: HrGoalRow[];
  reviews: HrReviewRow[];
  leaveBalances: Array<{
    _id: string;
    leaveTypeName: string;
    leaveTypeCode: string;
    allocatedDays: number;
    usedDays: number;
    remainingDays: number;
  }>;
  leaveRequests: Array<{
    _id: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    daysCount: number;
    status: string;
  }>;
  payslips: Array<{
    _id: string;
    periodLabel: string;
    netPay: number;
    status: string;
    paymentReference?: string;
  }>;
  policiesStatus: Array<{
    _id: string;
    title: string;
    policyCode: string;
    category: string;
    acknowledged: boolean;
  }>;
}

const TABS: Array<{ id: HrTab; label: string; icon: ReactNode }> = [
  { id: 'dashboard', label: 'HR Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'employees', label: 'Employee Pages', icon: <Users className="w-4 h-4" /> },
  { id: 'profile', label: 'Employee Profile', icon: <UserCircle2 className="w-4 h-4" /> },
  { id: 'benefits', label: 'Benefits', icon: <HeartHandshake className="w-4 h-4" /> },
  { id: 'goals', label: 'Goals', icon: <Target className="w-4 h-4" /> },
  { id: 'performance', label: 'Performance', icon: <Award className="w-4 h-4" /> },
  { id: 'policies', label: 'Policies', icon: <BookMarked className="w-4 h-4" /> },
];

export function HrManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const canWrite = useAppSelector(s => selectHasPermission(s, 'hr:write'));
  const { format: formatMoney, symbol: currencySymbol } = useCurrency();

  const initialTab = (searchParams.get('tab') as HrTab) || 'dashboard';
  const initialEmpId = searchParams.get('employeeId') || '';

  const [activeTab, setActiveTab] = useState<HrTab>(
    TABS.some(t => t.id === initialTab) ? initialTab : 'dashboard'
  );
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Data stores
  const [dashboard, setDashboard] = useState<HrDashboardData | null>(null);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [empSearch, setEmpSearch] = useState('');
  const [empStatusFilter, setEmpStatusFilter] = useState('All');
  const [empSort, setEmpSort] = useState('fullName:asc');
  const [empPage, setEmpPage] = useState(1);
  const [salaryStructures, setSalaryStructures] = useState<Array<{ _id: string; name: string }>>(
    []
  );

  // Employee 360 Profile
  const [selectedEmpId, setSelectedEmpId] = useState(initialEmpId);
  const [profile360, setProfile360] = useState<Employee360Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Benefits
  const [benefits, setBenefits] = useState<HrBenefitRow[]>([]);
  const [benefitsMeta, setBenefitsMeta] = useState<PaginationMeta>();
  const [benefitsLoading, setBenefitsLoading] = useState(false);
  const [benefitsPage, setBenefitsPage] = useState(1);
  const [benefitsSearch, setBenefitsSearch] = useState('');
  const [benefitsCatFilter, setBenefitsCatFilter] = useState('All');
  const [benefitsStatusFilter, setBenefitsStatusFilter] = useState('All');
  const [benefitsSort, setBenefitsSort] = useState('name:asc');
  const [benefitModalOpen, setBenefitModalOpen] = useState(false);
  const [editingBenefit, setEditingBenefit] = useState<HrBenefitRow | null>(null);
  const [benName, setBenName] = useState('');
  const [benCode, setBenCode] = useState('');
  const [benCategory, setBenCategory] = useState('Health & Medical');
  const [benProvider, setBenProvider] = useState('');
  const [benEmployer, setBenEmployer] = useState(1500);
  const [benEmployee, setBenEmployee] = useState(400);
  const [benFrequency, setBenFrequency] = useState('Monthly');
  const [benEligibility, setBenEligibility] = useState('All Full-Time Staff');
  const [benDesc, setBenDesc] = useState('');

  const [enrollBenefit, setEnrollBenefit] = useState<HrBenefitRow | null>(null);
  const [enrollEmpIds, setEnrollEmpIds] = useState<string[]>([]);

  // Goals
  const [goals, setGoals] = useState<HrGoalRow[]>([]);
  const [goalsMeta, setGoalsMeta] = useState<PaginationMeta>();
  const [goalsLoading, setGoalsLoading] = useState(false);
  const [goalsPage, setGoalsPage] = useState(1);
  const [goalsSearch, setGoalsSearch] = useState('');
  const [goalsStatus, setGoalsStatus] = useState('All');
  const [goalsSortBy, setGoalsSortBy] = useState('dueDate');
  const [goalsSortOrder, setGoalsSortOrder] = useState<'asc' | 'desc'>('asc');
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [gEmpId, setGEmpId] = useState('');
  const [gTitle, setGTitle] = useState('');
  const [gCategory, setGCategory] = useState('Service Quality');
  const [gMetric, setGMetric] = useState('');
  const [gCurrent, setGCurrent] = useState(0);
  const [gTarget, setGTarget] = useState(100);
  const [gUnit, setGUnit] = useState('%');
  const [gDueDate, setGDueDate] = useState('2026-12-31');
  const [gWeight, setGWeight] = useState(25);
  const [gNotes, setGNotes] = useState('');

  // Performance Reviews
  const [reviews, setReviews] = useState<HrReviewRow[]>([]);
  const [reviewsMeta, setReviewsMeta] = useState<PaginationMeta>();
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsPage, setReviewsPage] = useState(1);
  const [reviewsSearch, setReviewsSearch] = useState('');
  const [reviewsStatus, setReviewsStatus] = useState('All');
  const [reviewsSortBy, setReviewsSortBy] = useState('reviewedAt');
  const [reviewsSortOrder, setReviewsSortOrder] = useState<'asc' | 'desc'>('desc');
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewDetail, setReviewDetail] = useState<HrReviewRow | null>(null);
  const [rEmpId, setREmpId] = useState('');
  const [rPeriod, setRPeriod] = useState('Q4 2026');
  const [rType, setRType] = useState('Quarterly');
  const [rRating, setRRating] = useState(4.5);
  const [rKpiScore, setRKpiScore] = useState(88);
  const [rRecommendation, setRRecommendation] = useState('Retain');
  const [rStrengths, setRStrengths] = useState('');
  const [rImprovements, setRImprovements] = useState('');
  const [rGoalsSummary, setRGoalsSummary] = useState('');

  // Policies
  const [policies, setPolicies] = useState<HrPolicyRow[]>([]);
  const [policiesMeta, setPoliciesMeta] = useState<PaginationMeta>();
  const [policiesLoading, setPoliciesLoading] = useState(false);
  const [policiesPage, setPoliciesPage] = useState(1);
  const [policiesSearch, setPoliciesSearch] = useState('');
  const [policiesCatFilter, setPoliciesCatFilter] = useState('All');
  const [policiesStatusFilter, setPoliciesStatusFilter] = useState('All');
  const [policiesSort, setPoliciesSort] = useState('createdAt:desc');
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<HrPolicyRow | null>(null);
  const [viewPolicy, setViewPolicy] = useState<HrPolicyRow | null>(null);
  const [ackEmpId, setAckEmpId] = useState('');
  const [pTitle, setPTitle] = useState('');
  const [pCode, setPCode] = useState('');
  const [pCategory, setPCategory] = useState('Code of Conduct');
  const [pVersion, setPVersion] = useState('1.0');
  const [pEffective, setPEffective] = useState('2026-01-01');
  const [pMandatory, setPMandatory] = useState(true);
  const [pSummary, setPSummary] = useState('');
  const [pContent, setPContent] = useState('');

  // Employee Onboard / Edit Modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeRecord | null>(null);
  const [eName, setEName] = useState('');
  const [eEmail, setEEmail] = useState('');
  const [ePhone, setEPhone] = useState('');
  const [eAvatar, setEAvatar] = useState('');
  const [eBranchId, setEBranchId] = useState('');
  const [eDept, setEDept] = useState('Front of House Service');
  const [eDesig, setEDesig] = useState('Server');
  const [eType, setEType] = useState('Full-Time');
  const [eSalary, setESalary] = useState(28000);
  const [eShift, setEShift] = useState('Day (09:00 - 17:00)');
  const [eStatus, setEStatus] = useState('Active');
  const [eDob, setEDob] = useState('');
  const [eGender, setEGender] = useState('');
  const [eAddress, setEAddress] = useState('');
  const [eEmergName, setEEmergName] = useState('');
  const [eEmergPhone, setEEmergPhone] = useState('');
  const [eBankName, setEBankName] = useState('');
  const [eBankLast4, setEBankLast4] = useState('');
  const [ePan, setEPan] = useState('');
  const [eManager, setEManager] = useState('');
  const [eStructId, setEStructId] = useState('');
  const [eBio, setEBio] = useState('');

  const loadBase = async () => {
    const [dRes, eRes, sRes] = await Promise.all([
      apiClient.get('/organization/hr/dashboard'),
      apiClient.get('/organization/employees', {
        params: { limit: 100, branchId: activeBranchId || undefined },
      }),
      apiClient.get('/organization/payroll/salary-structures', { params: { limit: 100 } }),
    ]);
    setDashboard(dRes.data);
    const empItems: EmployeeRecord[] = eRes.data?.items ?? [];
    setEmployees(empItems);
    setSalaryStructures(sRes.data?.items ?? []);
    if (empItems.length > 0) {
      if (!selectedEmpId) setSelectedEmpId(empItems[0]!._id);
      if (!gEmpId) setGEmpId(empItems[0]!._id);
      if (!rEmpId) setREmpId(empItems[0]!._id);
      if (!ackEmpId) setAckEmpId(empItems[0]!._id);
    }
  };

  const loadProfile360 = async (empId: string) => {
    if (!empId) return;
    setProfileLoading(true);
    try {
      const res = await apiClient.get(`/organization/hr/employees/${empId}/profile`);
      setProfile360(res.data);
    } finally {
      setProfileLoading(false);
    }
  };

  const loadBenefits = async () => {
    const [sortBy, sortOrder] = benefitsSort.split(':');
    setBenefitsLoading(true);
    try {
      const res = await apiClient.get('/organization/hr/benefits', {
        params: {
          page: benefitsPage,
          limit: 9,
          search: benefitsSearch || undefined,
          category: benefitsCatFilter !== 'All' ? benefitsCatFilter : undefined,
          status: benefitsStatusFilter !== 'All' ? benefitsStatusFilter : undefined,
          sortBy,
          sortOrder,
        },
      });
      setBenefits(res.data?.items ?? []);
      setBenefitsMeta(res.data?.meta);
    } finally {
      setBenefitsLoading(false);
    }
  };

  const loadGoals = async () => {
    setGoalsLoading(true);
    try {
      const res = await apiClient.get('/organization/hr/goals', {
        params: {
          page: goalsPage,
          limit: 10,
          status: goalsStatus !== 'All' ? goalsStatus : undefined,
          search: goalsSearch || undefined,
          sortBy: goalsSortBy,
          sortOrder: goalsSortOrder,
        },
      });
      setGoals(res.data?.items ?? []);
      setGoalsMeta(res.data?.meta);
    } finally {
      setGoalsLoading(false);
    }
  };

  const loadReviews = async () => {
    setReviewsLoading(true);
    try {
      const res = await apiClient.get('/organization/hr/reviews', {
        params: {
          page: reviewsPage,
          limit: 10,
          status: reviewsStatus !== 'All' ? reviewsStatus : undefined,
          search: reviewsSearch || undefined,
          sortBy: reviewsSortBy,
          sortOrder: reviewsSortOrder,
        },
      });
      setReviews(res.data?.items ?? []);
      setReviewsMeta(res.data?.meta);
    } finally {
      setReviewsLoading(false);
    }
  };

  const loadPolicies = async () => {
    const [sortBy, sortOrder] = policiesSort.split(':');
    setPoliciesLoading(true);
    try {
      const res = await apiClient.get('/organization/hr/policies', {
        params: {
          page: policiesPage,
          limit: 8,
          search: policiesSearch || undefined,
          category: policiesCatFilter !== 'All' ? policiesCatFilter : undefined,
          status: policiesStatusFilter !== 'All' ? policiesStatusFilter : undefined,
          sortBy,
          sortOrder,
        },
      });
      setPolicies(res.data?.items ?? []);
      setPoliciesMeta(res.data?.meta);
    } finally {
      setPoliciesLoading(false);
    }
  };

  useEffect(() => {
    void loadBase();
  }, [tenant?._id, activeBranchId]);

  useEffect(() => {
    if (activeTab === 'profile' && selectedEmpId) void loadProfile360(selectedEmpId);
  }, [activeTab, selectedEmpId, tenant?._id]);

  useEffect(() => {
    if (activeTab === 'benefits') void loadBenefits();
  }, [
    activeTab,
    benefitsPage,
    benefitsSearch,
    benefitsCatFilter,
    benefitsStatusFilter,
    benefitsSort,
    tenant?._id,
  ]);

  useEffect(() => {
    if (activeTab === 'policies') void loadPolicies();
  }, [
    activeTab,
    policiesPage,
    policiesSearch,
    policiesCatFilter,
    policiesStatusFilter,
    policiesSort,
    tenant?._id,
  ]);

  useEffect(() => {
    if (activeTab === 'goals') void loadGoals();
  }, [activeTab, goalsPage, goalsStatus, goalsSearch, goalsSortBy, goalsSortOrder, tenant?._id]);

  useEffect(() => {
    if (activeTab === 'performance') void loadReviews();
  }, [
    activeTab,
    reviewsPage,
    reviewsStatus,
    reviewsSearch,
    reviewsSortBy,
    reviewsSortOrder,
    tenant?._id,
  ]);

  const switchTab = (tab: HrTab, empId?: string) => {
    setActiveTab(tab);
    if (empId) setSelectedEmpId(empId);
    const nextParams: Record<string, string> = { tab };
    if (empId || (tab === 'profile' && selectedEmpId))
      nextParams.employeeId = empId || selectedEmpId;
    setSearchParams(nextParams, { replace: true });
  };

  const openEmpModal = (emp?: EmployeeRecord) => {
    if (emp) {
      setEditingEmp(emp);
      setEName(emp.fullName);
      setEEmail(emp.email);
      setEPhone(emp.phone || '');
      setEAvatar(emp.avatarUrl || '');
      setEBranchId(emp.branchId || branches[0]?._id || '');
      setEDept(emp.departmentName);
      setEDesig(emp.designationTitle);
      setEType(emp.employmentType || 'Full-Time');
      setESalary(emp.baseMonthlySalary);
      setEShift(emp.shiftPattern || 'Day (09:00 - 17:00)');
      setEStatus(emp.status || 'Active');
      setEDob(emp.dateOfBirth || '');
      setEGender(emp.gender || '');
      setEAddress(emp.address || '');
      setEEmergName(emp.emergencyContactName || '');
      setEEmergPhone(emp.emergencyContactPhone || '');
      setEBankName(emp.bankName || '');
      setEBankLast4(emp.bankAccountLast4 || '');
      setEPan(emp.taxIdPan || '');
      setEManager(emp.managerName || '');
      setEStructId(emp.salaryStructureId || '');
      setEBio(emp.bioNotes || '');
    } else {
      setEditingEmp(null);
      setEName('');
      setEEmail('');
      setEPhone('');
      setEAvatar('');
      setEBranchId(activeBranchId || branches[0]?._id || '');
      setEDept('Front of House Service');
      setEDesig('Server');
      setEType('Full-Time');
      setESalary(28000);
      setEShift('Day (09:00 - 17:00)');
      setEStatus('Active');
      setEDob('');
      setEGender('');
      setEAddress('');
      setEEmergName('');
      setEEmergPhone('');
      setEBankName('');
      setEBankLast4('');
      setEPan('');
      setEManager('');
      setEStructId(salaryStructures[0]?._id || '');
      setEBio('');
    }
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    setErrorMsg('');
    const payload = {
      fullName: eName,
      email: eEmail,
      phone: ePhone,
      avatarUrl: eAvatar,
      branchId: eBranchId,
      departmentName: eDept,
      designationTitle: eDesig,
      employmentType: eType,
      baseMonthlySalary: eSalary,
      shiftPattern: eShift,
      status: eStatus,
      dateOfBirth: eDob,
      gender: eGender,
      address: eAddress,
      emergencyContactName: eEmergName,
      emergencyContactPhone: eEmergPhone,
      bankName: eBankName,
      bankAccountLast4: eBankLast4,
      taxIdPan: ePan,
      managerName: eManager,
      salaryStructureId: eStructId,
      bioNotes: eBio,
    };
    try {
      if (editingEmp) {
        await apiClient.patch(`/organization/employees/${editingEmp._id}`, payload);
        setFeedback(`Updated profile for ${eName}.`);
      } else {
        await apiClient.post('/organization/employees', payload);
        setFeedback(`Onboarded ${eName}.`);
      }
      setEmpModalOpen(false);
      await loadBase();
      if (activeTab === 'profile' && editingEmp?._id === selectedEmpId) {
        await loadProfile360(selectedEmpId);
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to save employee record.');
    }
  };

  const openBenefitModal = (b?: HrBenefitRow) => {
    if (b) {
      setEditingBenefit(b);
      setBenName(b.name);
      setBenCode(b.code);
      setBenCategory(b.category);
      setBenProvider(b.provider || '');
      setBenEmployer(b.employerContribution);
      setBenEmployee(b.employeeContribution);
      setBenFrequency(b.frequency);
      setBenEligibility(b.eligibility || 'All Full-Time Staff');
      setBenDesc(b.description || '');
    } else {
      setEditingBenefit(null);
      setBenName('');
      setBenCode('');
      setBenCategory('Health & Medical');
      setBenProvider('');
      setBenEmployer(1500);
      setBenEmployee(400);
      setBenFrequency('Monthly');
      setBenEligibility('All Full-Time Staff');
      setBenDesc('');
    }
    setBenefitModalOpen(true);
  };

  const handleSaveBenefit = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    const payload = {
      name: benName,
      code: benCode,
      category: benCategory,
      provider: benProvider,
      employerContribution: benEmployer,
      employeeContribution: benEmployee,
      frequency: benFrequency,
      eligibility: benEligibility,
      description: benDesc,
    };
    if (editingBenefit) {
      await apiClient.patch(`/organization/hr/benefits/${editingBenefit._id}`, payload);
      setFeedback(`Updated benefit plan ${benName}.`);
    } else {
      await apiClient.post('/organization/hr/benefits', payload);
      setFeedback(`Created benefit plan ${benName}.`);
    }
    setBenefitModalOpen(false);
    await Promise.all([loadBenefits(), loadBase()]);
  };

  const handleSaveEnrollment = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    if (!enrollBenefit) return;
    await apiClient.patch(`/organization/hr/benefits/${enrollBenefit._id}/enrollment`, {
      enrolledEmployeeIds: enrollEmpIds,
    });
    setFeedback(`Updated enrollment for ${enrollBenefit.name} (${enrollEmpIds.length} staff).`);
    setEnrollBenefit(null);
    await Promise.all([loadBenefits(), loadBase()]);
  };

  const handleCreateGoal = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    await apiClient.post('/organization/hr/goals', {
      employeeId: gEmpId,
      title: gTitle,
      category: gCategory,
      metricTarget: gMetric,
      currentValue: gCurrent,
      targetValue: gTarget,
      unit: gUnit,
      dueDate: gDueDate,
      weightPct: gWeight,
      notes: gNotes,
    });
    setGoalModalOpen(false);
    setGTitle('');
    setGMetric('');
    setGNotes('');
    setFeedback('Goal / OKR assigned.');
    await Promise.all([loadGoals(), loadBase()]);
  };

  const handleBumpGoal = async (g: HrGoalRow, nextPct: number) => {
    await apiClient.patch(`/organization/hr/goals/${g._id}`, {
      progressPct: Math.min(100, nextPct),
      status: nextPct >= 100 ? 'Completed' : 'On Track',
    });
    await Promise.all([loadGoals(), loadBase()]);
  };

  const handleDeleteGoal = async (id: string) => {
    await apiClient.delete(`/organization/hr/goals/${id}`);
    await Promise.all([loadGoals(), loadBase()]);
  };

  const handleCreateReview = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    await apiClient.post('/organization/hr/reviews', {
      employeeId: rEmpId,
      reviewPeriod: rPeriod,
      reviewType: rType,
      rating: rRating,
      kpiScore: rKpiScore,
      recommendation: rRecommendation,
      strengths: rStrengths,
      improvements: rImprovements,
      goalsSummary: rGoalsSummary,
    });
    setReviewModalOpen(false);
    setRStrengths('');
    setRImprovements('');
    setRGoalsSummary('');
    setFeedback('Performance review logged.');
    await Promise.all([loadReviews(), loadBase()]);
  };

  const handleAckReview = async (id: string) => {
    await apiClient.patch(`/organization/hr/reviews/${id}`, { status: 'Acknowledged' });
    setFeedback('Review marked as Acknowledged.');
    await loadReviews();
  };

  const openPolicyModal = (p?: HrPolicyRow) => {
    if (p) {
      setEditingPolicy(p);
      setPTitle(p.title);
      setPCode(p.policyCode);
      setPCategory(p.category);
      setPVersion(p.version);
      setPEffective(p.effectiveDate);
      setPMandatory(p.mandatoryAck);
      setPSummary(p.summary || '');
      setPContent(p.content || '');
    } else {
      setEditingPolicy(null);
      setPTitle('');
      setPCode('');
      setPCategory('Code of Conduct');
      setPVersion('1.0');
      setPEffective(new Date().toISOString().slice(0, 10));
      setPMandatory(true);
      setPSummary('');
      setPContent('');
    }
    setPolicyModalOpen(true);
  };

  const handleSavePolicy = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    const payload = {
      title: pTitle,
      policyCode: pCode,
      category: pCategory,
      version: pVersion,
      effectiveDate: pEffective,
      mandatoryAck: pMandatory,
      summary: pSummary,
      content: pContent,
    };
    if (editingPolicy) {
      await apiClient.patch(`/organization/hr/policies/${editingPolicy._id}`, payload);
      setFeedback(`Updated policy ${pTitle}.`);
    } else {
      await apiClient.post('/organization/hr/policies', payload);
      setFeedback(`Published policy ${pTitle}.`);
    }
    setPolicyModalOpen(false);
    await Promise.all([loadPolicies(), loadBase()]);
  };

  const handleAcknowledgePolicy = async (policyId: string, employeeId: string) => {
    const res = await apiClient.post(`/organization/hr/policies/${policyId}/acknowledge`, {
      employeeId,
    });
    setFeedback('Policy acknowledgment recorded.');
    if (viewPolicy?._id === policyId && res.data) {
      setViewPolicy(res.data);
    }
    await Promise.all([loadPolicies(), loadBase()]);
    if (activeTab === 'profile' && selectedEmpId) {
      await loadProfile360(selectedEmpId);
    }
  };

  const getValueForSortField = (emp: EmployeeRecord, field: string) => {
    const val = (emp as unknown as Record<string, unknown>)[field];
    if (typeof val === 'string') return val.toLowerCase();
    if (typeof val === 'number') return String(val);
    return '';
  };

  const filteredEmployees = useMemo(() => {
    const filtered = employees.filter(emp => {
      if (empStatusFilter !== 'All' && emp.status !== empStatusFilter) return false;
      if (empSearch) {
        const q = empSearch.toLowerCase();
        return (
          emp.fullName.toLowerCase().includes(q) ||
          emp.employeeCode.toLowerCase().includes(q) ||
          emp.departmentName.toLowerCase().includes(q) ||
          emp.designationTitle.toLowerCase().includes(q)
        );
      }
      return true;
    });
    const [field, dir] = empSort.split(':');
    const mul = dir === 'desc' ? -1 : 1;
    return [...filtered].sort((a, b) => {
      if (field === 'baseMonthlySalary') return (a.baseMonthlySalary - b.baseMonthlySalary) * mul;
      return getValueForSortField(a, field).localeCompare(getValueForSortField(b, field)) * mul;
    });
  }, [employees, empStatusFilter, empSearch, empSort]);

  const EMP_PAGE_SIZE = 9;
  const empTotalPages = Math.max(1, Math.ceil(filteredEmployees.length / EMP_PAGE_SIZE));
  const safeEmpPage = Math.min(empPage, empTotalPages);
  const pagedEmployees = filteredEmployees.slice(
    (safeEmpPage - 1) * EMP_PAGE_SIZE,
    safeEmpPage * EMP_PAGE_SIZE
  );

  const handleGoalsSort = (field: string) => {
    if (goalsSortBy === field) {
      setGoalsSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setGoalsSortBy(field);
      setGoalsSortOrder(field === 'dueDate' ? 'asc' : 'desc');
    }
    setGoalsPage(1);
  };

  const handleReviewsSort = (field: string) => {
    if (reviewsSortBy === field) {
      setReviewsSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setReviewsSortBy(field);
      setReviewsSortOrder(field === 'employeeName' ? 'asc' : 'desc');
    }
    setReviewsPage(1);
  };

  const statusPill = (status: string) => {
    const styles: Record<string, string> = {
      Active:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
      Completed:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
      Acknowledged:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
      'On Track':
        'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
      Submitted:
        'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
      'On Leave':
        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
      'At Risk':
        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
      Draft:
        'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
    return (
      <span
        className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md border ${styles[status] || styles.Draft}`}
      >
        {status}
      </span>
    );
  };

  // Benefits Content Rendering
  let benefitsContent: React.ReactNode;
  if (benefitsLoading) {
    benefitsContent = (
      <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        Loading benefit plans...
      </div>
    );
  } else if (benefits.length === 0) {
    benefitsContent = (
      <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        No HR policies match your filters.
      </div>
    );
  } else {
    benefitsContent = (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {benefits.map(b => (
          <div
            key={b._id}
            className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-[11px] text-slate-400">
                  {b.code} · {b.category}
                </div>
                <h3 className="text-sm font-semibold">{b.name}</h3>
                <div className="text-xs text-slate-500">
                  {b.provider || 'Internal Plan'} · {b.eligibility}
                </div>
              </div>
              <span className="px-2 py-0.5 text-[11px] font-mono bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 rounded">
                {b.enrolledEmployeeIds?.length ?? 0} enrolled
              </span>
            </div>
            {b.description && <p className="text-xs text-slate-500">{b.description}</p>}
            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg">
              <div>
                <span className="text-slate-400 block text-[10px]">Employer Share</span>
                <span className="font-mono font-semibold">
                  {formatMoney(b.employerContribution)}/{b.frequency}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Employee Share</span>
                <span className="font-mono font-semibold">
                  {formatMoney(b.employeeContribution)}/{b.frequency}
                </span>
              </div>
            </div>
            {canWrite && (
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setEnrollBenefit(b);
                    setEnrollEmpIds(b.enrolledEmployeeIds || []);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-accent-soft text-accent rounded-lg"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Manage Enrollment</span>
                </button>
                <button
                  type="button"
                  onClick={() => openBenefitModal(b)}
                  className="text-xs text-slate-500 hover:underline"
                >
                  Edit
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  // Policies Content Rendering
  let policiesContent: React.ReactNode;
  if (policiesLoading) {
    policiesContent = (
      <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        Loading HR policies...
      </div>
    );
  } else if (policies.length === 0) {
    policiesContent = (
      <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        No HR policies match your filters.
      </div>
    );
  } else {
    policiesContent = (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {policies.map(p => {
          const ackCount = p.acknowledgedByEmployeeIds?.length ?? 0;
          let pct = 0;
          if (employees.length > 0) {
            pct = Math.min(100, Math.round((ackCount / employees.length) * 100));
          }
          return (
            <div
              key={p._id}
              className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {p.policyCode} · v{p.version} · {p.category}
                  </div>
                  <h3 className="text-sm font-semibold">{p.title}</h3>
                  <div className="text-[11px] text-slate-500">
                    Effective {p.effectiveDate} {p.mandatoryAck ? '· Mandatory Sign-Off' : ''}
                  </div>
                </div>
                {statusPill(p.status)}
              </div>
              {p.summary && <p className="text-xs text-slate-500">{p.summary}</p>}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-500">Employee Acknowledgment</span>
                  <span className="font-mono font-semibold">
                    {ackCount} / {employees.length} ({pct}%)
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setViewPolicy(p)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-accent-soft text-accent rounded-lg"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Read & Acknowledge</span>
                </button>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => openPolicyModal(p)}
                    className="text-xs text-slate-500 hover:underline"
                  >
                    Edit Policy
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR Management"
        subtitle="Manage people operations, 360° employee profiles, benefits, goals/OKRs, performance reviews, and HR compliance policies."
        actions={
          canWrite ? (
            <button
              type="button"
              onClick={() => openEmpModal()}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Onboard Employee</span>
            </button>
          ) : undefined
        }
      />

      {feedback && (
        <div className="px-4 py-2.5 text-xs font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 text-xs font-medium bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-lg flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => switchTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
              activeTab === t.id
                ? 'bg-accent-soft text-accent'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: HR DASHBOARD */}
      {activeTab === 'dashboard' && dashboard && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Active Workforce</span>
                <Users className="w-4 h-4 text-sky-500" />
              </div>
              <div className="text-2xl font-bold font-mono">
                {dashboard.summary.activeCount} / {dashboard.summary.totalEmployees}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {dashboard.summary.onLeaveCount} on leave · {dashboard.summary.fullTimeCount}{' '}
                full-time
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Monthly Salary Base</span>
                <Building2 className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-bold font-mono">
                {formatMoney(dashboard.summary.totalMonthlyPayroll)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {dashboard.summary.activeBenefitsCount} benefit plans (
                {dashboard.summary.totalBenefitEnrollments} enrollments)
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Goals & OKRs</span>
                <Target className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-2xl font-bold font-mono">
                {dashboard.summary.avgGoalProgress}%
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {dashboard.summary.activeGoalsCount} active objectives
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Performance & Policies</span>
                <Award className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold font-mono">
                {dashboard.summary.avgRating} / 5.0
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {dashboard.summary.policyCompliancePct}% policy acknowledgment (
                {dashboard.summary.activePoliciesCount} policies)
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
              <h3 className="text-sm font-semibold">Department Headcount & Cost</h3>
              <div className="space-y-2.5">
                {dashboard.departmentBreakdown.map(d => (
                  <div
                    key={d.department}
                    className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200/70 dark:border-slate-800"
                  >
                    <div>
                      <div className="text-xs font-medium">{d.department}</div>
                      <div className="text-[11px] text-slate-500">{d.headcount} employee(s)</div>
                    </div>
                    <div className="text-xs font-mono font-semibold">
                      {formatMoney(d.monthlyPayroll)}/mo
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Key Employee Goals</h3>
                <button
                  type="button"
                  onClick={() => switchTab('goals')}
                  className="text-xs text-accent hover:underline"
                >
                  Manage
                </button>
              </div>
              <div className="space-y-2.5">
                {dashboard.goalsHighlights.map(g => (
                  <div
                    key={g._id}
                    className="p-2.5 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200/70 dark:border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium truncate">{g.title}</span>
                      <span className="font-mono text-[11px] font-semibold">{g.progressPct}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${g.progressPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {g.employeeName} · Due {g.dueDate}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Team Directory Snapshot</h3>
                <button
                  type="button"
                  onClick={() => switchTab('employees')}
                  className="text-xs text-accent hover:underline"
                >
                  All staff
                </button>
              </div>
              <div className="space-y-2">
                {dashboard.recentHires.map(emp => (
                  <div
                    key={emp._id}
                    className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-950"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={emp.avatarUrl || DEFAULT_AVATAR}
                        alt={emp.fullName}
                        className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{emp.fullName}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {emp.designationTitle} · {emp.departmentName}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchTab('profile', emp._id)}
                      className="text-[11px] text-accent font-medium hover:underline shrink-0"
                    >
                      Profile
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EMPLOYEE PAGES */}
      {activeTab === 'employees' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={empSearch}
                  onChange={e => {
                    setEmpSearch(e.target.value);
                    setEmpPage(1);
                  }}
                  placeholder="Search name, code, designation, department..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Active', 'On Leave'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setEmpStatusFilter(st);
                      setEmpPage(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      empStatusFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            <select
              value={empSort}
              onChange={e => {
                setEmpSort(e.target.value);
                setEmpPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="fullName:asc">Sort: Name (A–Z)</option>
              <option value="fullName:desc">Sort: Name (Z–A)</option>
              <option value="employeeCode:asc">Sort: Employee Code</option>
              <option value="departmentName:asc">Sort: Department</option>
              <option value="baseMonthlySalary:desc">Sort: Highest Salary</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pagedEmployees.map(emp => (
              <div
                key={emp._id}
                className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={emp.avatarUrl || DEFAULT_AVATAR}
                      alt={emp.fullName}
                      className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] text-slate-400">{emp.employeeCode}</div>
                      <h3 className="text-sm font-semibold truncate">{emp.fullName}</h3>
                      <div className="text-xs text-slate-500 truncate">{emp.designationTitle}</div>
                    </div>
                  </div>
                  {statusPill(emp.status)}
                </div>
                <div className="text-xs bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Department</span>
                    <span className="font-medium truncate ml-2">{emp.departmentName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Branch</span>
                    <span className="truncate ml-2">{emp.branchName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Salary Structure</span>
                    <span className="truncate ml-2">{emp.salaryStructureName || 'Standard'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Monthly Base</span>
                    <span className="font-mono font-semibold">
                      {formatMoney(emp.baseMonthlySalary)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => switchTab('profile', emp._id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-accent-soft text-accent rounded-lg hover:opacity-90"
                  >
                    <UserCircle2 className="w-3.5 h-3.5" />
                    <span>360° Profile</span>
                  </button>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => openEmpModal(emp)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {filteredEmployees.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No employees match your current search or filter.
            </div>
          )}

          <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
            <span className="tabular-nums">
              Showing page{' '}
              <strong className="text-slate-900 dark:text-slate-100">{safeEmpPage}</strong> of{' '}
              <strong className="text-slate-900 dark:text-slate-100">{empTotalPages}</strong> ·{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {filteredEmployees.length}
              </strong>{' '}
              staff
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeEmpPage <= 1}
                onClick={() => setEmpPage(p => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={safeEmpPage >= empTotalPages}
                onClick={() => setEmpPage(p => Math.min(empTotalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EMPLOYEE 360 PROFILE */}
      {activeTab === 'profile' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="flex items-center gap-3">
              <label htmlFor="select-emp-profile" className="text-xs font-medium text-slate-500">
                Select Employee:
              </label>
              <select
                id="select-emp-profile"
                value={selectedEmpId}
                onChange={e => switchTab('profile', e.target.value)}
                className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {employees.map(emp => (
                  <option key={emp._id} value={emp._id}>
                    {emp.fullName} ({emp.employeeCode} · {emp.designationTitle})
                  </option>
                ))}
              </select>
            </div>
            {canWrite && profile360 && (
              <button
                type="button"
                onClick={() => openEmpModal(profile360.employee)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile & Photo</span>
              </button>
            )}
          </div>

          {profileLoading || !profile360 ? (
            <div className="p-10 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              Loading employee 360° profile...
            </div>
          ) : (
            <div className="space-y-6">
              {/* Identity Banner */}
              <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <img
                    src={profile360.employee.avatarUrl || DEFAULT_AVATAR}
                    alt={profile360.employee.fullName}
                    className="w-16 h-16 rounded-full object-cover border-2 border-slate-200 dark:border-slate-700"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-bold">{profile360.employee.fullName}</h2>
                      {statusPill(profile360.employee.status)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {profile360.employee.designationTitle} · {profile360.employee.departmentName}{' '}
                      · {profile360.employee.branchName}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      {profile360.employee.employeeCode} · {profile360.employee.email}{' '}
                      {profile360.employee.phone ? `· ${profile360.employee.phone}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-left md:text-right">
                  <div className="text-xs text-slate-400">Monthly Base Salary</div>
                  <div className="text-xl font-bold font-mono">
                    {formatMoney(profile360.employee.baseMonthlySalary)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {profile360.employee.salaryStructureName || 'Standard Template'} ·{' '}
                    {profile360.employee.shiftPattern}
                  </div>
                </div>
              </div>

              {/* Personal, Emergency & Bank Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 text-xs">
                  <h3 className="text-sm font-semibold mb-2">Personal & Emergency Information</h3>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400">Reporting Manager</span>
                    <span>{profile360.employee.managerName || 'Operations Director'}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400">Employment Type</span>
                    <span>{profile360.employee.employmentType}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400">Date of Birth / Gender</span>
                    <span>
                      {profile360.employee.dateOfBirth || '—'}{' '}
                      {profile360.employee.gender ? `· ${profile360.employee.gender}` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400">Address</span>
                    <span>{profile360.employee.address || '—'}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-400">Emergency Contact</span>
                    <span>
                      {profile360.employee.emergencyContactName || '—'}{' '}
                      {profile360.employee.emergencyContactPhone
                        ? `(${profile360.employee.emergencyContactPhone})`
                        : ''}
                    </span>
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 text-xs">
                  <h3 className="text-sm font-semibold mb-2">Bank, Tax & Compensation Rules</h3>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400">Bank Account</span>
                    <span>
                      {profile360.employee.bankName || 'On File'}{' '}
                      {profile360.employee.bankAccountLast4
                        ? `****${profile360.employee.bankAccountLast4}`
                        : ''}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400">PAN / Tax ID</span>
                    <span className="font-mono">{profile360.employee.taxIdPan || '—'}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400">Salary Structure</span>
                    <span>
                      {profile360.salaryStructure
                        ? `${profile360.salaryStructure.name} (${profile360.salaryStructure.code})`
                        : profile360.employee.salaryStructureName || 'Standard'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400">Enrolled Benefits</span>
                    <span>{profile360.benefits.length} plan(s)</span>
                  </div>
                  {profile360.employee.bioNotes && (
                    <div className="pt-1 text-slate-500">{profile360.employee.bioNotes}</div>
                  )}
                </div>
              </div>

              {/* Leave Balances, Payslips, Benefits, Policies */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                  <h3 className="text-sm font-semibold">Leave Balances & Recent Payslips</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {profile360.leaveBalances.map(lb => (
                      <div
                        key={lb._id}
                        className="p-2.5 bg-slate-50 dark:bg-slate-950 rounded-lg text-xs"
                      >
                        <div className="font-medium">{lb.leaveTypeName}</div>
                        <div className="font-mono font-bold text-sm mt-0.5">
                          {lb.remainingDays}d left
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {lb.usedDays} used / {lb.allocatedDays} total
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    <div className="text-xs font-medium text-slate-500">Recent Payslips</div>
                    {profile360.payslips.map(ps => (
                      <div key={ps._id} className="flex items-center justify-between text-xs py-1">
                        <span>{ps.periodLabel}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">{formatMoney(ps.netPay)}</span>
                          {statusPill(ps.status)}
                        </div>
                      </div>
                    ))}
                    {profile360.payslips.length === 0 && (
                      <div className="text-xs text-slate-400">No payslips yet.</div>
                    )}
                  </div>
                </div>

                <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                  <h3 className="text-sm font-semibold">Goals, Reviews & Policy Compliance</h3>
                  <div className="space-y-2">
                    {profile360.goals.map(g => (
                      <div
                        key={g._id}
                        className="p-2 bg-slate-50 dark:bg-slate-950 rounded-lg text-xs flex justify-between items-center"
                      >
                        <span className="truncate">{g.title}</span>
                        <span className="font-mono font-semibold ml-2">{g.progressPct}%</span>
                      </div>
                    ))}
                    {profile360.reviews.slice(0, 2).map(rv => (
                      <div
                        key={rv._id}
                        className="p-2 bg-slate-50 dark:bg-slate-950 rounded-lg text-xs flex justify-between items-center"
                      >
                        <span>
                          {rv.reviewPeriod} ({rv.reviewType})
                        </span>
                        <span className="font-mono font-semibold">
                          {rv.rating}/5 · KPI {rv.kpiScore}%
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    <div className="text-xs font-medium text-slate-500">Active HR Policies</div>
                    {profile360.policiesStatus.map(pol => (
                      <div key={pol._id} className="flex items-center justify-between text-xs py-1">
                        <span className="truncate">
                          {pol.title} ({pol.policyCode})
                        </span>
                        {pol.acknowledged ? (
                          <span className="text-emerald-600 font-medium inline-flex items-center gap-1 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Signed
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleAcknowledgePolicy(pol._id, profile360.employee._id)
                            }
                            className="text-accent hover:underline font-medium shrink-0"
                          >
                            Acknowledge
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BENEFITS */}
      {activeTab === 'benefits' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={benefitsSearch}
                  onChange={e => {
                    setBenefitsSearch(e.target.value);
                    setBenefitsPage(1);
                  }}
                  placeholder="Search plan, code, or provider..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <select
                value={benefitsCatFilter}
                onChange={e => {
                  setBenefitsCatFilter(e.target.value);
                  setBenefitsPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Categories</option>
                <option value="Health & Medical">Health & Medical</option>
                <option value="Meal & Hospitality">Meal & Hospitality</option>
                <option value="Retirement & PF">Retirement & PF</option>
                <option value="Transport & Housing">Transport & Housing</option>
                <option value="Insurance">Insurance</option>
                <option value="Wellness">Wellness</option>
              </select>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Active', 'Inactive'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setBenefitsStatusFilter(st);
                      setBenefitsPage(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      benefitsStatusFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={benefitsSort}
                onChange={e => {
                  setBenefitsSort(e.target.value);
                  setBenefitsPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Sort: Name (A–Z)</option>
                <option value="name:desc">Sort: Name (Z–A)</option>
                <option value="employerContribution:desc">Sort: Employer Share (High)</option>
                <option value="createdAt:desc">Sort: Newest</option>
              </select>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() => openBenefitModal()}
                className="btn-accent inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Benefit Plan</span>
              </button>
            )}
          </div>
          {benefitsContent}
          {benefitsMeta && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page{' '}
                <strong className="text-slate-900 dark:text-slate-100">{benefitsMeta.page}</strong>{' '}
                of{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {benefitsMeta.totalPages}
                </strong>{' '}
                ·{' '}
                <strong className="text-slate-900 dark:text-slate-100">{benefitsMeta.total}</strong>{' '}
                total plans
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={benefitsMeta.page <= 1}
                  onClick={() => setBenefitsPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={benefitsMeta.page >= benefitsMeta.totalPages}
                  onClick={() => setBenefitsPage(p => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: GOALS */}
      {activeTab === 'goals' && (
        <div className="space-y-4">
          <DataTable
            rows={goals}
            rowKey={r => r._id}
            loading={goalsLoading}
            search={goalsSearch}
            onSearchChange={v => {
              setGoalsSearch(v);
              setGoalsPage(1);
            }}
            searchPlaceholder="Search goal title, employee, or category..."
            filterOptions={['All', 'On Track', 'At Risk', 'Completed']}
            activeFilter={goalsStatus}
            onFilterChange={v => {
              setGoalsStatus(v);
              setGoalsPage(1);
            }}
            sortBy={goalsSortBy}
            sortOrder={goalsSortOrder}
            onSortChange={handleGoalsSort}
            meta={goalsMeta}
            onPageChange={setGoalsPage}
            toolbarExtra={
              canWrite ? (
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(true)}
                  className="btn-accent inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Assign Goal / OKR</span>
                </button>
              ) : undefined
            }
            columns={[
              {
                key: 'title',
                label: 'Objective / Key Result',
                sortable: true,
                render: g => (
                  <div>
                    <div className="text-xs font-semibold">{g.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {g.category} · Weight {g.weightPct}%
                    </div>
                  </div>
                ),
              },
              {
                key: 'employeeName',
                label: 'Owner',
                sortable: true,
                render: g => (
                  <div>
                    <div className="text-xs font-medium">{g.employeeName}</div>
                    <div className="text-[11px] text-slate-500">{g.departmentName}</div>
                  </div>
                ),
              },
              {
                key: 'progressPct',
                label: 'Progress',
                sortable: true,
                render: g => (
                  <div className="w-36 space-y-1">
                    <div className="flex justify-between text-[11px] font-mono">
                      <span>{g.progressPct}%</span>
                      <span className="text-slate-400">
                        {g.currentValue}/{g.targetValue}
                        {g.unit}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${g.progressPct}%` }}
                      />
                    </div>
                  </div>
                ),
              },
              {
                key: 'dueDate',
                label: 'Due Date',
                sortable: true,
                render: g => <span className="font-mono text-xs">{g.dueDate}</span>,
              },
              { key: 'status', label: 'Status', sortable: true, render: g => statusPill(g.status) },
              {
                key: 'actions',
                label: 'Actions',
                align: 'right',
                render: g =>
                  canWrite ? (
                    <div className="inline-flex items-center gap-1.5">
                      {g.progressPct < 100 && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleBumpGoal(g, g.progressPct + 10)}
                            className="px-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50"
                          >
                            +10%
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBumpGoal(g, 100)}
                            className="px-2 py-1 text-[11px] bg-emerald-600 text-white rounded"
                          >
                            Complete
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteGoal(g._id)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label="Delete goal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : null,
              },
            ]}
          />
        </div>
      )}

      {/* TAB 6: PERFORMANCE REVIEWS */}
      {activeTab === 'performance' && (
        <div className="space-y-4">
          <DataTable
            rows={reviews}
            rowKey={r => r._id}
            loading={reviewsLoading}
            search={reviewsSearch}
            onSearchChange={v => {
              setReviewsSearch(v);
              setReviewsPage(1);
            }}
            searchPlaceholder="Search employee, period, or reviewer..."
            filterOptions={['All', 'Draft', 'Submitted', 'Acknowledged']}
            activeFilter={reviewsStatus}
            onFilterChange={v => {
              setReviewsStatus(v);
              setReviewsPage(1);
            }}
            sortBy={reviewsSortBy}
            sortOrder={reviewsSortOrder}
            onSortChange={handleReviewsSort}
            meta={reviewsMeta}
            onPageChange={setReviewsPage}
            toolbarExtra={
              canWrite ? (
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(true)}
                  className="btn-accent inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Performance Review</span>
                </button>
              ) : undefined
            }
            columns={[
              {
                key: 'employeeName',
                label: 'Employee',
                sortable: true,
                render: r => (
                  <div>
                    <div className="text-xs font-medium">{r.employeeName}</div>
                    <div className="text-[11px] text-slate-500">
                      {r.departmentName} · Reviewer: {r.reviewerName}
                    </div>
                  </div>
                ),
              },
              {
                key: 'reviewPeriod',
                label: 'Cycle',
                sortable: true,
                render: r => (
                  <div>
                    <div className="text-xs font-medium">{r.reviewPeriod}</div>
                    <div className="text-[11px] text-slate-500">{r.reviewType}</div>
                  </div>
                ),
              },
              {
                key: 'rating',
                label: 'Rating & KPI',
                sortable: true,
                render: r => (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-600">
                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                      {r.rating}/5
                    </span>
                    <span className="text-slate-400">· KPI {r.kpiScore}%</span>
                  </div>
                ),
              },
              {
                key: 'recommendation',
                label: 'Recommendation',
                sortable: true,
                render: r => <span className="text-xs font-medium">{r.recommendation}</span>,
              },
              { key: 'status', label: 'Status', sortable: true, render: r => statusPill(r.status) },
              {
                key: 'actions',
                label: 'Actions',
                align: 'right',
                render: r => (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReviewDetail(r)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Read</span>
                    </button>
                    {canWrite && r.status !== 'Acknowledged' && (
                      <button
                        type="button"
                        onClick={() => handleAckReview(r._id)}
                        className="px-2 py-1 text-[11px] bg-emerald-600 text-white rounded"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* TAB 7: POLICIES */}
      {activeTab === 'policies' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={policiesSearch}
                  onChange={e => {
                    setPoliciesSearch(e.target.value);
                    setPoliciesPage(1);
                  }}
                  placeholder="Search policy title, code, or summary..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <select
                value={policiesCatFilter}
                onChange={e => {
                  setPoliciesCatFilter(e.target.value);
                  setPoliciesPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Categories</option>
                <option value="Code of Conduct">Code of Conduct</option>
                <option value="Food Safety & Hygiene">Food Safety & Hygiene</option>
                <option value="Attendance & Leave">Attendance & Leave</option>
                <option value="Compensation & Tips">Compensation & Tips</option>
                <option value="Uniform & Grooming">Uniform & Grooming</option>
                <option value="Data Privacy">Data Privacy</option>
              </select>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Active', 'Draft', 'Archived'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setPoliciesStatusFilter(st);
                      setPoliciesPage(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      policiesStatusFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={policiesSort}
                onChange={e => {
                  setPoliciesSort(e.target.value);
                  setPoliciesPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="createdAt:desc">Sort: Newest</option>
                <option value="effectiveDate:desc">Sort: Effective Date</option>
                <option value="title:asc">Sort: Title (A–Z)</option>
                <option value="policyCode:asc">Sort: Code</option>
              </select>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() => openPolicyModal()}
                className="btn-accent inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Publish Policy</span>
              </button>
            )}
          </div>
          {policiesContent}
          {policiesMeta && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page{' '}
                <strong className="text-slate-900 dark:text-slate-100">{policiesMeta.page}</strong>{' '}
                of{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {policiesMeta.totalPages}
                </strong>{' '}
                ·{' '}
                <strong className="text-slate-900 dark:text-slate-100">{policiesMeta.total}</strong>{' '}
                total policies
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={policiesMeta.page <= 1}
                  onClick={() => setPoliciesPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={policiesMeta.page >= policiesMeta.totalPages}
                  onClick={() => setPoliciesPage(p => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL: EMPLOYEE CREATE / EDIT */}
      <Modal
        isOpen={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmp ? `Edit Profile — ${editingEmp.fullName}` : 'Onboard Employee'}
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleSaveEmployee} className="space-y-4">
          <ImageUploadField
            label="Employee Portrait Photo"
            value={eAvatar}
            onChange={setEAvatar}
            endpoint={
              editingEmp?._id
                ? `/organization/upload-image/${editingEmp?._id}`
                : '/organization/upload-image'
            }
            fallbackImage={DEFAULT_AVATAR}
            compact
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="eName" className="block text-xs font-medium mb-1">
                Full Name
              </label>
              <input
                type="text"
                id="eName"
                required
                value={eName}
                onChange={e => setEName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eEmail" className="block text-xs font-medium mb-1">
                Work Email
              </label>
              <input
                type="email"
                id="eEmail"
                required
                value={eEmail}
                onChange={e => setEEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ePhone" className="block text-xs font-medium mb-1">
                Phone
              </label>
              <input
                type="text"
                id="ePhone"
                value={ePhone}
                onChange={e => setEPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="eBranch" className="block text-xs font-medium mb-1">
                Branch
              </label>
              <select
                id="eBranch"
                value={eBranchId}
                onChange={e => setEBranchId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {branches.map(b => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="eDept" className="block text-xs font-medium mb-1">
                Department
              </label>
              <input
                type="text"
                id="eDept"
                value={eDept}
                onChange={e => setEDept(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eDesig" className="block text-xs font-medium mb-1">
                Designation
              </label>
              <input
                type="text"
                id="eDesig"
                value={eDesig}
                onChange={e => setEDesig(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Monthly Salary ({currencySymbol})
              </label>
              <input
                type="number"
                min={500}
                value={eSalary}
                onChange={e => setESalary(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eStructId" className="block text-xs font-medium mb-1">
                Salary Structure
              </label>
              <select
                id="eStructId"
                value={eStructId}
                onChange={e => setEStructId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Default Structure</option>
                {salaryStructures.map(s => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="eType" className="block text-xs font-medium mb-1">
                Employment Type
              </label>
              <select
                id="eType"
                value={eType}
                onChange={e => setEType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Full-Time">Full-Time</option>
                <option value="Part-Time">Part-Time</option>
                <option value="Contract">Contract</option>
              </select>
            </div>
            <div>
              <label htmlFor="eStatus" className="block text-xs font-medium mb-1">
                Status
              </label>
              <select
                id="eStatus"
                value={eStatus}
                onChange={e => setEStatus(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Active">Active</option>
                <option value="On Leave">On Leave</option>
                <option value="Terminated">Terminated</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="eBankName" className="block text-xs font-medium mb-1">
                Bank Name
              </label>
              <input
                type="text"
                id="eBankName"
                value={eBankName}
                onChange={e => setEBankName(e.target.value)}
                placeholder="e.g., Nabil Bank"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eBankLast4" className="block text-xs font-medium mb-1">
                Account Last 4 Digits
              </label>
              <input
                type="text"
                id="eBankLast4"
                maxLength={8}
                value={eBankLast4}
                onChange={e => setEBankLast4(e.target.value)}
                placeholder="4821"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ePan" className="block text-xs font-medium mb-1">
                Tax ID / PAN
              </label>
              <input
                type="text"
                id="ePan"
                value={ePan}
                onChange={e => setEPan(e.target.value)}
                placeholder="PAN-10482910"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="eEmergName" className="block text-xs font-medium mb-1">
                Emergency Contact Name
              </label>
              <input
                type="text"
                id="eEmergName"
                value={eEmergName}
                onChange={e => setEEmergName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eEmergPhone" className="block text-xs font-medium mb-1">
                Emergency Phone
              </label>
              <input
                type="text"
                id="eEmergPhone"
                value={eEmergPhone}
                onChange={e => setEEmergPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eManager" className="block text-xs font-medium mb-1">
                Manager Name
              </label>
              <input
                type="text"
                id="eManager"
                value={eManager}
                onChange={e => setEManager(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="eDob" className="block text-xs font-medium mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                id="eDob"
                value={eDob}
                onChange={e => setEDob(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eShift" className="block text-xs font-medium mb-1">
                Shift Pattern
              </label>
              <input
                type="text"
                id="eShift"
                value={eShift}
                onChange={e => setEShift(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="eAddress" className="block text-xs font-medium mb-1">
                Address
              </label>
              <input
                type="text"
                id="eAddress"
                value={eAddress}
                onChange={e => setEAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label htmlFor="eBio" className="block text-xs font-medium mb-1">
              HR Bio & Certifications
            </label>
            <textarea
              id="eBio"
              rows={2}
              value={eBio}
              onChange={e => setEBio(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEmpModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingEmp ? 'Save Profile' : 'Create Employee'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: BENEFIT PLAN */}
      <Modal
        isOpen={benefitModalOpen}
        onClose={() => setBenefitModalOpen(false)}
        title={editingBenefit ? 'Edit Benefit Plan' : 'New Benefit Plan'}
      >
        <form onSubmit={handleSaveBenefit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="benName" className="block text-xs font-medium mb-1">
                Plan Name
              </label>
              <input
                type="text"
                id="benName"
                required
                value={benName}
                onChange={e => setBenName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="benCode" className="block text-xs font-medium mb-1">
                Code
              </label>
              <input
                type="text"
                id="benCode"
                value={benCode}
                onChange={e => setBenCode(e.target.value)}
                placeholder="BEN-MED"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="benCategory" className="block text-xs font-medium mb-1">
                Category
              </label>
              <select
                id="benCategory"
                value={benCategory}
                onChange={e => setBenCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Health & Medical">Health & Medical</option>
                <option value="Meal & Hospitality">Meal & Hospitality</option>
                <option value="Retirement & PF">Retirement & PF</option>
                <option value="Transport & Housing">Transport & Housing</option>
                <option value="Insurance">Insurance</option>
                <option value="Wellness">Wellness</option>
              </select>
            </div>
            <div>
              <label htmlFor="benProvider" className="block text-xs font-medium mb-1">
                Provider
              </label>
              <input
                type="text"
                id="benProvider"
                value={benProvider}
                onChange={e => setBenProvider(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="benEmployer" className="block text-xs font-medium mb-1">
                Employer ({currencySymbol})
              </label>
              <input
                type="number"
                min={0}
                id="benEmployer"
                value={benEmployer}
                onChange={e => setBenEmployer(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="benEmployee" className="block text-xs font-medium mb-1">
                Employee ({currencySymbol})
              </label>
              <input
                type="number"
                min={0}
                id="benEmployee"
                value={benEmployee}
                onChange={e => setBenEmployee(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="benFrequency" className="block text-xs font-medium mb-1">
                Frequency
              </label>
              <select
                id="benFrequency"
                value={benFrequency}
                onChange={e => setBenFrequency(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Monthly">Monthly</option>
                <option value="Annual">Annual</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="benEligibility" className="block text-xs font-medium mb-1">
              Eligibility
            </label>
            <input
              type="text"
              id="benEligibility"
              value={benEligibility}
              onChange={e => setBenEligibility(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="benDesc" className="block text-xs font-medium mb-1">
              Description
            </label>
            <textarea
              id="benDesc"
              rows={2}
              value={benDesc}
              onChange={e => setBenDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBenefitModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Plan
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: BENEFIT ENROLLMENT */}
      <Modal
        isOpen={Boolean(enrollBenefit)}
        onClose={() => setEnrollBenefit(null)}
        title={enrollBenefit ? `Enrollment — ${enrollBenefit.name}` : 'Enrollment'}
      >
        {enrollBenefit && (
          <form onSubmit={handleSaveEnrollment} className="space-y-4">
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {employees.map(emp => (
                <label
                  htmlFor={`enroll-${emp._id}`}
                  key={emp._id}
                  className="flex items-center justify-between p-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-950 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <input
                      id={`enroll-${emp._id}`}
                      type="checkbox"
                      checked={enrollEmpIds.includes(emp._id)}
                      onChange={e =>
                        setEnrollEmpIds(prev =>
                          e.target.checked ? [...prev, emp._id] : prev.filter(id => id !== emp._id)
                        )
                      }
                    />
                    <span className="font-medium">{emp.fullName}</span>
                  </div>
                  <span className="text-slate-400">{emp.departmentName}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEnrollBenefit(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
                Save ({enrollEmpIds.length})
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL: ASSIGN GOAL */}
      <Modal
        isOpen={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title="Assign Employee Goal / OKR"
      >
        <form onSubmit={handleCreateGoal} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="gEmpId" className="block text-xs font-medium mb-1">
                Employee
              </label>
              <select
                id="gEmpId"
                value={gEmpId}
                onChange={e => setGEmpId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {employees.map(emp => (
                  <option key={emp._id} value={emp._id}>
                    {emp.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="gCategory" className="block text-xs font-medium mb-1">
                Category
              </label>
              <select
                id="gCategory"
                value={gCategory}
                onChange={e => setGCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Service Quality">Service Quality</option>
                <option value="Culinary & Kitchen">Culinary & Kitchen</option>
                <option value="Cost & Waste">Cost & Waste</option>
                <option value="Revenue & Upsell">Revenue & Upsell</option>
                <option value="Leadership">Leadership</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="gTitle" className="block text-xs font-medium mb-1">
              Goal Title
            </label>
            <input
              id="gTitle"
              type="text"
              required
              value={gTitle}
              onChange={e => setGTitle(e.target.value)}
              placeholder="Reduce ticket turnaround under 12 mins"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="gCurrent" className="block text-xs font-medium mb-1">
                Current Value
              </label>
              <input
                id="gCurrent"
                type="number"
                min={0}
                value={gCurrent}
                onChange={e => setGCurrent(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="gTarget" className="block text-xs font-medium mb-1">
                Target Value
              </label>
              <input
                id="gTarget"
                type="number"
                min={1}
                value={gTarget}
                onChange={e => setGTarget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="gUnit" className="block text-xs font-medium mb-1">
                Unit
              </label>
              <input
                id="gUnit"
                type="text"
                value={gUnit}
                onChange={e => setGUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="gDueDate" className="block text-xs font-medium mb-1">
                Due Date
              </label>
              <input
                id="gDueDate"
                type="date"
                value={gDueDate}
                onChange={e => setGDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="gWeight" className="block text-xs font-medium mb-1">
                Weight (%)
              </label>
              <input
                id="gWeight"
                type="number"
                min={5}
                max={100}
                value={gWeight}
                onChange={e => setGWeight(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGoalModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Goal
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: LOG PERFORMANCE REVIEW */}
      <Modal
        isOpen={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        title="Log Performance Review"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateReview} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="rEmpId" className="block text-xs font-medium mb-1">
                Employee
              </label>
              <select
                id="rEmpId"
                value={rEmpId}
                onChange={e => setREmpId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {employees.map(emp => (
                  <option key={emp._id} value={emp._id}>
                    {emp.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rPeriod" className="block text-xs font-medium mb-1">
                Review Period
              </label>
              <input
                id="rPeriod"
                type="text"
                value={rPeriod}
                onChange={e => setRPeriod(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reviewType" className="block text-xs font-medium mb-1">
                Type
              </label>
              <select
                id="reviewType"
                value={rType}
                onChange={e => setRType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Quarterly">Quarterly</option>
                <option value="Annual">Annual</option>
                <option value="Probation">Probation</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="rRating" className="block text-xs font-medium mb-1">
                Rating (1–5)
              </label>
              <input
                id="rRating"
                type="number"
                min={1}
                max={5}
                step={0.1}
                value={rRating}
                onChange={e => setRRating(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="rKpiScore" className="block text-xs font-medium mb-1">
                KPI Score (%)
              </label>
              <input
                id="rKpiScore"
                type="number"
                min={0}
                max={100}
                value={rKpiScore}
                onChange={e => setRKpiScore(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="reviewRecommendation" className="block text-xs font-medium mb-1">
                Recommendation
              </label>
              <select
                id="reviewRecommendation"
                value={rRecommendation}
                onChange={e => setRRecommendation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Promote">Promote</option>
                <option value="Merit Raise">Merit Raise</option>
                <option value="Retain">Retain</option>
                <option value="Coaching Plan">Coaching Plan</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="reviewStrengths" className="block text-xs font-medium mb-1">
              Key Strengths
            </label>
            <textarea
              id="reviewStrengths"
              rows={2}
              value={rStrengths}
              onChange={e => setRStrengths(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="rImprovements" className="block text-xs font-medium mb-1">
              Areas for Improvement
            </label>
            <textarea
              id="rImprovements"
              rows={2}
              value={rImprovements}
              onChange={e => setRImprovements(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReviewModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Submit Review
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: READ PERFORMANCE REVIEW */}
      <Modal
        isOpen={Boolean(reviewDetail)}
        onClose={() => setReviewDetail(null)}
        title="Performance Review Summary"
      >
        {reviewDetail && (
          <div className="space-y-3 text-xs">
            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-lg flex justify-between items-center">
              <div>
                <div className="font-semibold text-sm">{reviewDetail.employeeName}</div>
                <div className="text-slate-500">
                  {reviewDetail.reviewPeriod} · {reviewDetail.reviewType} · By{' '}
                  {reviewDetail.reviewerName}
                </div>
              </div>
              <div className="text-right font-mono font-bold text-sm">
                {reviewDetail.rating}/5 ({reviewDetail.kpiScore}%)
              </div>
            </div>
            <div>
              <span className="font-semibold block mb-0.5">Strengths</span>
              <p className="text-slate-600 dark:text-slate-400">{reviewDetail.strengths || '—'}</p>
            </div>
            <div>
              <span className="font-semibold block mb-0.5">Growth Areas</span>
              <p className="text-slate-600 dark:text-slate-400">
                {reviewDetail.improvements || '—'}
              </p>
            </div>
            <div>
              <span className="font-semibold block mb-0.5">Recommendation</span>
              <p className="text-slate-600 dark:text-slate-400">{reviewDetail.recommendation}</p>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: POLICY CREATE / EDIT */}
      <Modal
        isOpen={policyModalOpen}
        onClose={() => setPolicyModalOpen(false)}
        title={editingPolicy ? 'Edit HR Policy' : 'Publish HR Policy'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSavePolicy} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="policyTitle" className="block text-xs font-medium mb-1">
                Policy Title
              </label>
              <input
                type="text"
                id="policyTitle"
                required
                value={pTitle}
                onChange={e => setPTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="policyCode" className="block text-xs font-medium mb-1">
                Code
              </label>
              <input
                type="text"
                id="policyCode"
                value={pCode}
                onChange={e => setPCode(e.target.value)}
                placeholder="POL-HYG"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="policyCategory" className="block text-xs font-medium mb-1">
                Category
              </label>
              <select
                id="policyCategory"
                value={pCategory}
                onChange={e => setPCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Code of Conduct">Code of Conduct</option>
                <option value="Food Safety & Hygiene">Food Safety & Hygiene</option>
                <option value="Attendance & Leave">Attendance & Leave</option>
                <option value="Compensation & Tips">Compensation & Tips</option>
                <option value="Uniform & Grooming">Uniform & Grooming</option>
                <option value="Data Privacy">Data Privacy</option>
              </select>
            </div>
            <div>
              <label htmlFor="policyVersion" className="block text-xs font-medium mb-1">
                Version
              </label>
              <input
                id="policyVersion"
                type="text"
                value={pVersion}
                onChange={e => setPVersion(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="policyEffective" className="block text-xs font-medium mb-1">
                Effective Date
              </label>
              <input
                id="policyEffective"
                type="date"
                value={pEffective}
                onChange={e => setPEffective(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label htmlFor="policySummary" className="block text-xs font-medium mb-1">
              Summary
            </label>
            <input
              id="policySummary"
              type="text"
              value={pSummary}
              onChange={e => setPSummary(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="policyContent" className="block text-xs font-medium mb-1">
              Full Policy Guidelines
            </label>
            <textarea
              id="policyContent"
              rows={5}
              value={pContent}
              onChange={e => setPContent(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={pMandatory}
              onChange={e => setPMandatory(e.target.checked)}
            />
            <span>Require mandatory acknowledgment from all active staff</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPolicyModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Policy
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: VIEW & ACKNOWLEDGE POLICY */}
      <Modal
        isOpen={Boolean(viewPolicy)}
        onClose={() => setViewPolicy(null)}
        title={viewPolicy ? `${viewPolicy.title} (${viewPolicy.policyCode})` : 'Policy'}
        maxWidthClass="max-w-2xl"
      >
        {viewPolicy && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2 text-slate-500">
              <span>Version {viewPolicy.version}</span>
              <span>·</span>
              <span>Effective {viewPolicy.effectiveDate}</span>
              <span>·</span>
              <span>{viewPolicy.category}</span>
            </div>
            {viewPolicy.summary && (
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-lg font-medium">
                {viewPolicy.summary}
              </div>
            )}
            <div className="p-4 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg whitespace-pre-wrap leading-relaxed">
              {viewPolicy.content || viewPolicy.summary || 'No detailed guidelines provided.'}
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
              <div className="font-semibold">
                Record Employee Acknowledgment ({viewPolicy.acknowledgedByEmployeeIds?.length ?? 0}{' '}
                signed)
              </div>
              <div className="flex gap-2">
                <select
                  value={ackEmpId}
                  onChange={e => setAckEmpId(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {employees.map(emp => (
                    <option key={emp._id} value={emp._id}>
                      {emp.fullName}{' '}
                      {viewPolicy.acknowledgedByEmployeeIds?.includes(emp._id) ? '✓ Signed' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleAcknowledgePolicy(viewPolicy._id, ackEmpId)}
                  className="btn-accent px-3 py-1.5 text-xs font-medium rounded-lg shrink-0"
                >
                  Mark Signed
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
