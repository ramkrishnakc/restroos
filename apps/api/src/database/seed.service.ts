import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import {
  ALL_PERMISSIONS,
  DEFAULT_TENANT_FEATURES,
  ROLE_DEFAULT_PERMISSIONS,
  RoleKey,
  SUBSCRIPTION_PLANS,
  VenueType,
} from '@restro/shared';
import { Model, Types } from 'mongoose';
import { hashPassword, verifyPassword } from '../common/security.ts';
import {
  AppNotification,
  AttendanceCorrection,
  AttendanceDevice,
  AttendanceEvent,
  AttendanceOvertime,
  AttendanceRecord,
  AttendanceSchedule,
  AttendanceShift,
  AuditLog,
  Branch,
  CateringEvent,
  Customer,
  DeliveryJob,
  Department,
  Designation,
  DiningTable,
  Employee,
  FinancialAccount,
  HrBenefit,
  HrGoal,
  HrPerformanceReview,
  HrPolicy,
  IntegrationConfig,
  InventoryBatch,
  InventoryItem,
  InventoryLedgerEntry,
  KitchenRoutingRule,
  KitchenStation,
  KitchenTicket,
  LeaveBalance,
  LeaveHoliday,
  LeavePolicy,
  LeaveRequest,
  LeaveType,
  MarketingCampaign,
  MenuCategory,
  MenuDefinition,
  MenuItem,
  ModifierGroup,
  PaymentRecord,
  PayrollBatchRun,
  PayrollPayment,
  PayrollPeriod,
  PayrollRun,
  PlatformBroadcast,
  PlatformGlobalSettings,
  PosOrder,
  PriceList,
  ProcurementSettings,
  ProductionBatch,
  ProductionPlan,
  ProductionRecipe,
  PurchaseOrder,
  PurchaseRequisition,
  PurchaseReturn,
  ReconciliationRecord,
  Reservation,
  RetailBrand,
  RetailBundle,
  RetailLayoutZone,
  RetailReturn,
  RetailSerial,
  RetailServiceTicket,
  RetailSetting,
  RetailWarranty,
  Role,
  SalaryStructure,
  StockAdjustment,
  StockCount,
  StockIssue,
  StockReceipt,
  StockReservation,
  StockTransfer,
  SubscriptionPlan,
  SubscriptionRecord,
  Supplier,
  SupplierCatalogItem,
  SupplierInvoice,
  SystemLog,
  TableSettings,
  TaxCategory,
  Tenant,
  TenantSupportTicket,
  UnitOfMeasurement,
  User,
  Warehouse,
  FiscalPeriod,
  JournalEntry,
  AccountingInvoice,
  BankReconciliationStatement,
  TaxFiling,
  DeliveryDriver,
  DeliveryPartner,
  CateringInquiry,
  CateringPackage,
  CateringMenu,
  CateringQuote,
  CateringContract,
  CateringEquipment,
} from './schemas.ts';

@Injectable()
export class SeedService implements OnModuleInit {
  constructor(
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(Department.name)) private readonly deptModel: Model<Department>,
    @Inject(getModelToken(Designation.name)) private readonly desigModel: Model<Designation>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(PayrollRun.name)) private readonly payrollModel: Model<PayrollRun>,
    @Inject(getModelToken(LeaveRequest.name)) private readonly leaveModel: Model<LeaveRequest>,
    @Inject(getModelToken(MenuItem.name)) private readonly menuModel: Model<MenuItem>,
    @Inject(getModelToken(DiningTable.name)) private readonly tableModel: Model<DiningTable>,
    @Inject(getModelToken(Reservation.name)) private readonly resModel: Model<Reservation>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(KitchenTicket.name)) private readonly ticketModel: Model<KitchenTicket>,
    @Inject(getModelToken(CateringEvent.name)) private readonly cateringModel: Model<CateringEvent>,
    @Inject(getModelToken(ProductionBatch.name))
    private readonly batchModel: Model<ProductionBatch>,
    @Inject(getModelToken(DeliveryJob.name)) private readonly deliveryModel: Model<DeliveryJob>,
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(Supplier.name)) private readonly supplierModel: Model<Supplier>,
    @Inject(getModelToken(PurchaseOrder.name)) private readonly poModel: Model<PurchaseOrder>,
    @Inject(getModelToken(Customer.name)) private readonly customerModel: Model<Customer>,
    @Inject(getModelToken(MarketingCampaign.name))
    private readonly campaignModel: Model<MarketingCampaign>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(ReconciliationRecord.name))
    private readonly reconModel: Model<ReconciliationRecord>,
    @Inject(getModelToken(SubscriptionRecord.name))
    private readonly subModel: Model<SubscriptionRecord>,
    @Inject(getModelToken(IntegrationConfig.name))
    private readonly intModel: Model<IntegrationConfig>,
    @Inject(getModelToken(AppNotification.name))
    private readonly notifModel: Model<AppNotification>,
    @Inject(getModelToken(SystemLog.name)) private readonly logModel: Model<SystemLog>,
    @Inject(getModelToken(AuditLog.name)) private readonly auditModel: Model<AuditLog>,
    @Inject(getModelToken(MenuCategory.name))
    private readonly menuCategoryModel: Model<MenuCategory>,
    @Inject(getModelToken(MenuDefinition.name))
    private readonly menuDefModel: Model<MenuDefinition>,
    @Inject(getModelToken(ModifierGroup.name))
    private readonly modifierGroupModel: Model<ModifierGroup>,
    @Inject(getModelToken(PriceList.name)) private readonly priceListModel: Model<PriceList>,
    @Inject(getModelToken(TaxCategory.name)) private readonly taxCategoryModel: Model<TaxCategory>,
    @Inject(getModelToken(UnitOfMeasurement.name))
    private readonly uomModel: Model<UnitOfMeasurement>,
    @Inject(getModelToken(KitchenStation.name))
    private readonly kitchenStationModel: Model<KitchenStation>,
    @Inject(getModelToken(KitchenRoutingRule.name))
    private readonly routingRuleModel: Model<KitchenRoutingRule>,
    @Inject(getModelToken(Warehouse.name)) private readonly warehouseModel: Model<Warehouse>,
    @Inject(getModelToken(InventoryBatch.name))
    private readonly invBatchModel: Model<InventoryBatch>,
    @Inject(getModelToken(InventoryLedgerEntry.name))
    private readonly ledgerModel: Model<InventoryLedgerEntry>,
    @Inject(getModelToken(StockAdjustment.name))
    private readonly stockAdjModel: Model<StockAdjustment>,
    @Inject(getModelToken(StockCount.name)) private readonly stockCountModel: Model<StockCount>,
    @Inject(getModelToken(StockIssue.name)) private readonly stockIssueModel: Model<StockIssue>,
    @Inject(getModelToken(StockReceipt.name))
    private readonly stockReceiptModel: Model<StockReceipt>,
    @Inject(getModelToken(StockReservation.name))
    private readonly stockResModel: Model<StockReservation>,
    @Inject(getModelToken(StockTransfer.name))
    private readonly stockTransferModel: Model<StockTransfer>,
    @Inject(getModelToken(RetailBrand.name)) private readonly retailBrandModel: Model<RetailBrand>,
    @Inject(getModelToken(RetailBundle.name))
    private readonly retailBundleModel: Model<RetailBundle>,
    @Inject(getModelToken(RetailLayoutZone.name))
    private readonly retailLayoutModel: Model<RetailLayoutZone>,
    @Inject(getModelToken(RetailSerial.name))
    private readonly retailSerialModel: Model<RetailSerial>,
    @Inject(getModelToken(RetailReturn.name))
    private readonly retailReturnModel: Model<RetailReturn>,
    @Inject(getModelToken(RetailServiceTicket.name))
    private readonly retailServiceModel: Model<RetailServiceTicket>,
    @Inject(getModelToken(RetailWarranty.name))
    private readonly retailWarrantyModel: Model<RetailWarranty>,
    @Inject(getModelToken(RetailSetting.name))
    private readonly retailSettingModel: Model<RetailSetting>,
    @Inject(getModelToken(ProductionRecipe.name))
    private readonly recipeModel: Model<ProductionRecipe>,
    @Inject(getModelToken(ProductionPlan.name)) private readonly planModel: Model<ProductionPlan>,
    @Inject(getModelToken(LeaveType.name)) private readonly leaveTypeModel: Model<LeaveType>,
    @Inject(getModelToken(LeavePolicy.name)) private readonly leavePolicyModel: Model<LeavePolicy>,
    @Inject(getModelToken(LeaveBalance.name))
    private readonly leaveBalanceModel: Model<LeaveBalance>,
    @Inject(getModelToken(LeaveHoliday.name))
    private readonly leaveHolidayModel: Model<LeaveHoliday>,
    @Inject(getModelToken(SalaryStructure.name))
    private readonly salaryStructureModel: Model<SalaryStructure>,
    @Inject(getModelToken(PayrollPeriod.name))
    private readonly payrollPeriodModel: Model<PayrollPeriod>,
    @Inject(getModelToken(PayrollBatchRun.name))
    private readonly payrollBatchRunModel: Model<PayrollBatchRun>,
    @Inject(getModelToken(PayrollPayment.name))
    private readonly payrollPaymentModel: Model<PayrollPayment>,
    @Inject(getModelToken(HrBenefit.name)) private readonly hrBenefitModel: Model<HrBenefit>,
    @Inject(getModelToken(HrGoal.name)) private readonly hrGoalModel: Model<HrGoal>,
    @Inject(getModelToken(HrPerformanceReview.name))
    private readonly hrReviewModel: Model<HrPerformanceReview>,
    @Inject(getModelToken(HrPolicy.name)) private readonly hrPolicyModel: Model<HrPolicy>,
    @Inject(getModelToken(TableSettings.name))
    private readonly tableSettingsModel: Model<TableSettings>,
    @Inject(getModelToken(AttendanceShift.name))
    private readonly attShiftModel: Model<AttendanceShift>,
    @Inject(getModelToken(AttendanceSchedule.name))
    private readonly attScheduleModel: Model<AttendanceSchedule>,
    @Inject(getModelToken(AttendanceDevice.name))
    private readonly attDeviceModel: Model<AttendanceDevice>,
    @Inject(getModelToken(AttendanceEvent.name))
    private readonly attEventModel: Model<AttendanceEvent>,
    @Inject(getModelToken(AttendanceRecord.name))
    private readonly attRecordModel: Model<AttendanceRecord>,
    @Inject(getModelToken(AttendanceCorrection.name))
    private readonly attCorrectionModel: Model<AttendanceCorrection>,
    @Inject(getModelToken(AttendanceOvertime.name))
    private readonly attOvertimeModel: Model<AttendanceOvertime>,
    @Inject(getModelToken(ProcurementSettings.name))
    private readonly procSettingsModel: Model<ProcurementSettings>,
    @Inject(getModelToken(PurchaseRequisition.name))
    private readonly prModel: Model<PurchaseRequisition>,
    @Inject(getModelToken(SupplierCatalogItem.name))
    private readonly supCatalogModel: Model<SupplierCatalogItem>,
    @Inject(getModelToken(SupplierInvoice.name))
    private readonly supInvoiceModel: Model<SupplierInvoice>,
    @Inject(getModelToken(PurchaseReturn.name))
    private readonly purchaseReturnModel: Model<PurchaseReturn>,
    @Inject(getModelToken(TenantSupportTicket.name))
    private readonly supportTicketModel: Model<TenantSupportTicket>,
    @Inject(getModelToken(SubscriptionPlan.name))
    private readonly subscriptionPlanModel: Model<SubscriptionPlan>,
    @Inject(getModelToken(PlatformBroadcast.name))
    private readonly broadcastModel: Model<PlatformBroadcast>,
    @Inject(getModelToken(PlatformGlobalSettings.name))
    private readonly globalSettingsModel: Model<PlatformGlobalSettings>,
    @Inject(getModelToken(FiscalPeriod.name))
    private readonly fiscalPeriodModel: Model<FiscalPeriod>,
    @Inject(getModelToken(JournalEntry.name))
    private readonly journalModel: Model<JournalEntry>,
    @Inject(getModelToken(AccountingInvoice.name))
    private readonly accInvoiceModel: Model<AccountingInvoice>,
    @Inject(getModelToken(BankReconciliationStatement.name))
    private readonly bankReconModel: Model<BankReconciliationStatement>,
    @Inject(getModelToken(TaxFiling.name))
    private readonly taxFilingModel: Model<TaxFiling>,
    @Inject(getModelToken(DeliveryDriver.name))
    private readonly driverModel: Model<DeliveryDriver>,
    @Inject(getModelToken(DeliveryPartner.name))
    private readonly partnerModel: Model<DeliveryPartner>,
    @Inject(getModelToken(CateringInquiry.name))
    private readonly catInquiryModel: Model<CateringInquiry>,
    @Inject(getModelToken(CateringPackage.name))
    private readonly catPackageModel: Model<CateringPackage>,
    @Inject(getModelToken(CateringMenu.name))
    private readonly catMenuModel: Model<CateringMenu>,
    @Inject(getModelToken(CateringQuote.name))
    private readonly catQuoteModel: Model<CateringQuote>,
    @Inject(getModelToken(CateringContract.name))
    private readonly catContractModel: Model<CateringContract>,
    @Inject(getModelToken(CateringEquipment.name))
    private readonly catEquipmentModel: Model<CateringEquipment>
  ) {}

  async onModuleInit(): Promise<void> {
    const existing = await this.tenantModel.countDocuments().exec();
    if (existing === 0) {
      await this.seedCoreData();
    }
    await this.seedExtendedModulesIfEmpty();
    await this.ensurePlatformBootstrapAndMigration();
  }

  private async seedCoreData(): Promise<void> {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const isClaimedInitially = Boolean(envPasscode);

    const tenant1 = await this.tenantModel.create({
      name: 'Saffron & Hearth Hospitality',
      slug: 'saffron-hearth',
      venueType: VenueType.RESTAURANT,
      currency: 'NPR',
      currencySymbol: 'Rs.',
      timezone: 'Asia/Kathmandu',
      taxRate: 13,
      status: 'Active',
      subscriptionPlan: 'Enterprise Hospitality',
      isClaimed: isClaimedInitially,
      themeConfig: {
        presetName: 'atelier-emerald',
        accentPrimary: '#059669',
        accentHover: '#047857',
        mode: 'light',
        density: 'comfortable',
        brandTagline: 'Bistro, Artisan Bakery & Craft Bar Group',
      },
    });

    const tenant2 = await this.tenantModel.create({
      name: 'Noir Bean & Cloud Kitchens',
      slug: 'noir-bean-kitchens',
      venueType: VenueType.COFFEE_SHOP,
      currency: 'USD',
      currencySymbol: '$',
      timezone: 'America/New_York',
      taxRate: 8.875,
      status: 'Active',
      subscriptionPlan: 'Growth Multi-Branch',
      isClaimed: true,
      themeConfig: {
        presetName: 'brass-amber',
        accentPrimary: '#B45309',
        accentHover: '#92400E',
        mode: 'light',
        density: 'comfortable',
        brandTagline: 'Specialty Espresso Bar & Ghost Kitchens',
      },
    });

    const [t1b1, t1b2, t1b3] = await this.branchModel.create([
      {
        tenantId: tenant1._id,
        name: 'Downtown Flagship Bistro',
        code: 'SH-DTW',
        address: '418 Mercer St, San Francisco, CA',
        phone: '+1 (415) 890-3310',
        managerName: 'Elena Vance',
        seatingCapacity: 92,
        isFlagship: true,
        status: 'Open',
      },
      {
        tenantId: tenant1._id,
        name: 'Harbor Bakery & Roastery',
        code: 'SH-HBR',
        address: '104 Embarcadero Pier, San Francisco, CA',
        phone: '+1 (415) 890-4420',
        managerName: 'Marcus Chen',
        seatingCapacity: 48,
        isFlagship: false,
        status: 'Open',
      },
      {
        tenantId: tenant1._id,
        name: 'Skyline Craft Bar & Grill',
        code: 'SH-SKY',
        address: '780 Mission Rooftop, San Francisco, CA',
        phone: '+1 (415) 890-5590',
        managerName: 'Sienna Brooks',
        seatingCapacity: 110,
        isFlagship: false,
        status: 'Open',
      },
    ]);

    const [t2b1, t2b2] = await this.branchModel.create([
      {
        tenantId: tenant2._id,
        name: 'SoHo Espresso Lab',
        code: 'NB-SOH',
        address: '82 Crosby St, New York, NY',
        phone: '+1 (212) 401-1180',
        managerName: 'Liam Gallagher',
        seatingCapacity: 32,
        isFlagship: true,
        status: 'Open',
      },
      {
        tenantId: tenant2._id,
        name: 'Midtown Cloud Kitchen Hub',
        code: 'NB-CLD',
        address: '311 W 37th St Unit 4, New York, NY',
        phone: '+1 (212) 401-2240',
        managerName: 'Nadia Patel',
        seatingCapacity: 0,
        isFlagship: false,
        status: 'Open',
      },
    ]);

    const roleSeeds = [
      {
        tenantId: tenant1._id,
        key: RoleKey.TENANT_OWNER,
        name: 'Hospitality Owner',
        description: 'Complete tenant operations, finance, theme, payroll, and branch management.',
        permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.TENANT_OWNER]],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.TENANT_ADMIN,
        name: 'Tenant Administrator',
        description: 'Manages tenant settings, branches, users, roles, and operational configurations.',
        permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.TENANT_ADMIN]],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.GENERAL_MANAGER,
        name: 'General Manager',
        description:
          'Branch operations, staff scheduling, inventory, reservations, and reconciliation.',
        permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.GENERAL_MANAGER]],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.CHEF_KITCHEN,
        name: 'Executive Chef / KDS Lead',
        description: 'Kitchen display queue, bakery production batches, catering, procurement, and inventory.',
        permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.CHEF_KITCHEN]],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.CASHIER_POS,
        name: 'Cashier & POS Specialist',
        description: 'Front-of-house POS terminal, retail, tables, payments, and customer loyalty.',
        permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.CASHIER_POS]],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.HR_PAYROLL,
        name: 'HR & Payroll Director',
        description: 'Employees, departments, leave approvals, finance, and payroll runs.',
        permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.HR_PAYROLL]],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.DELIVERY_LEAD,
        name: 'Online & Delivery Dispatcher',
        description: 'Online aggregator orders, rider dispatch, and delivery tracking.',
        permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.DELIVERY_LEAD]],
        isSystem: true,
      },
    ];
    await this.roleModel.create(roleSeeds);
    await this.roleModel.create(roleSeeds.map(r => ({ ...r, tenantId: tenant2._id })));

    const placeholderHash = envPasscode
      ? hashPassword(envPasscode)
      : hashPassword('restro-unclaimed-initial-placeholder');

    await this.userModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        name: 'Elena Vance',
        email: 'owner@saffronhearth.com',
        passwordHash: placeholderHash,
        roleKey: RoleKey.TENANT_OWNER,
        phone: '+1 (415) 555-0101',
        avatarUrl: '/src/assets/images/avatar.jpg',
        isActive: true,
        isOwner: true,
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        name: 'Aria Sterling',
        email: 'admin@saffronhearth.com',
        passwordHash: placeholderHash,
        roleKey: RoleKey.TENANT_ADMIN,
        phone: '+1 (415) 555-0105',
        isActive: true,
        isOwner: false,
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        name: 'Marcus Chen',
        email: 'chef@saffronhearth.com',
        passwordHash: placeholderHash,
        roleKey: RoleKey.CHEF_KITCHEN,
        phone: '+1 (415) 555-0142',
        isActive: true,
      },
      {
        tenantId: tenant2._id,
        branchId: t2b1._id,
        name: 'Liam Gallagher',
        email: 'liam@noirbean.com',
        passwordHash: placeholderHash,
        roleKey: RoleKey.TENANT_OWNER,
        phone: '+1 (212) 555-0188',
        isActive: true,
        isOwner: true,
      },
      {
        tenantId: tenant2._id,
        branchId: t2b1._id,
        name: 'Nadia Patel',
        email: 'admin@noirbean.com',
        passwordHash: placeholderHash,
        roleKey: RoleKey.TENANT_ADMIN,
        phone: '+1 (212) 555-0190',
        isActive: true,
        isOwner: false,
      },
    ]);

    const depts = await this.deptModel.create([
      {
        tenantId: tenant1._id,
        name: 'Culinary & Hot Line',
        code: 'DEP-CUL',
        costCenter: 'CC-101',
        headName: 'Marcus Chen',
      },
      {
        tenantId: tenant1._id,
        name: 'Bakery & Pastry Lab',
        code: 'DEP-BAK',
        costCenter: 'CC-102',
        headName: 'Claire Moreau',
      },
      {
        tenantId: tenant1._id,
        name: 'Barista & Craft Bar',
        code: 'DEP-BAR',
        costCenter: 'CC-103',
        headName: 'Julian Ross',
      },
      {
        tenantId: tenant1._id,
        name: 'Front of House Service',
        code: 'DEP-FOH',
        costCenter: 'CC-104',
        headName: 'Elena Vance',
      },
      {
        tenantId: tenant1._id,
        name: 'Catering & Events',
        code: 'DEP-CAT',
        costCenter: 'CC-105',
        headName: 'Sienna Brooks',
      },
      {
        tenantId: tenant1._id,
        name: 'Dispatch & Delivery',
        code: 'DEP-DLV',
        costCenter: 'CC-106',
        headName: 'Devon Ortiz',
      },
    ]);

    await this.desigModel.create([
      {
        tenantId: tenant1._id,
        title: 'Executive Chef',
        departmentId: depts[0]._id,
        departmentName: 'Culinary & Hot Line',
        level: 5,
      },
      {
        tenantId: tenant1._id,
        title: 'Master Artisan Baker',
        departmentId: depts[1]._id,
        departmentName: 'Bakery & Pastry Lab',
        level: 4,
      },
      {
        tenantId: tenant1._id,
        title: 'Head Mixologist & Barista',
        departmentId: depts[2]._id,
        departmentName: 'Barista & Craft Bar',
        level: 4,
      },
      {
        tenantId: tenant1._id,
        title: 'Floor General Manager',
        departmentId: depts[3]._id,
        departmentName: 'Front of House Service',
        level: 5,
      },
      {
        tenantId: tenant1._id,
        title: 'POS Lead & Cashier',
        departmentId: depts[3]._id,
        departmentName: 'Front of House Service',
        level: 2,
      },
      {
        tenantId: tenant1._id,
        title: 'Fleet Courier Captain',
        departmentId: depts[5]._id,
        departmentName: 'Dispatch & Delivery',
        level: 3,
      },
    ]);

    await this.empModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        branchName: t1b1.name,
        employeeCode: 'EMP-1001',
        fullName: 'Elena Vance',
        email: 'owner@saffronhearth.com',
        phone: '+1 (415) 555-0101',
        departmentName: 'Front of House Service',
        designationTitle: 'Floor General Manager',
        employmentType: 'Full-Time',
        baseMonthlySalary: 7400,
        shiftPattern: 'Day (09:00 - 18:00)',
        status: 'Active',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        branchName: t1b1.name,
        employeeCode: 'EMP-1002',
        fullName: 'Marcus Chen',
        email: 'chef@saffronhearth.com',
        phone: '+1 (415) 555-0142',
        departmentName: 'Culinary & Hot Line',
        designationTitle: 'Executive Chef',
        employmentType: 'Full-Time',
        baseMonthlySalary: 6800,
        shiftPattern: 'Split Prep (10:00 - 20:00)',
        status: 'Active',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        branchName: t1b2.name,
        employeeCode: 'EMP-1003',
        fullName: 'Claire Moreau',
        email: 'claire@saffronhearth.com',
        phone: '+1 (415) 555-0164',
        departmentName: 'Bakery & Pastry Lab',
        designationTitle: 'Master Artisan Baker',
        employmentType: 'Full-Time',
        baseMonthlySalary: 5600,
        shiftPattern: 'Early Bake (04:30 - 13:00)',
        status: 'Active',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b3._id,
        branchName: t1b3.name,
        employeeCode: 'EMP-1004',
        fullName: 'Julian Ross',
        email: 'julian@saffronhearth.com',
        phone: '+1 (415) 555-0177',
        departmentName: 'Barista & Craft Bar',
        designationTitle: 'Head Mixologist & Barista',
        employmentType: 'Full-Time',
        baseMonthlySalary: 5100,
        shiftPattern: 'Evening (15:00 - 23:30)',
        status: 'Active',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        branchName: t1b1.name,
        employeeCode: 'EMP-1005',
        fullName: 'Hannah Kim',
        email: 'hannah@saffronhearth.com',
        phone: '+1 (415) 555-0192',
        departmentName: 'Front of House Service',
        designationTitle: 'POS Lead & Cashier',
        employmentType: 'Full-Time',
        baseMonthlySalary: 3800,
        shiftPattern: 'Evening (14:00 - 22:00)',
        status: 'Active',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        branchName: t1b1.name,
        employeeCode: 'EMP-1006',
        fullName: 'Devon Ortiz',
        email: 'devon@saffronhearth.com',
        phone: '+1 (415) 555-0133',
        departmentName: 'Dispatch & Delivery',
        designationTitle: 'Fleet Courier Captain',
        employmentType: 'Part-Time',
        baseMonthlySalary: 2900,
        shiftPattern: 'Dinner Rush (17:00 - 22:30)',
        status: 'Active',
      },
    ]);

    await this.payrollModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        periodLabel: 'Nov 2026 — Cycle 2',
        employeeName: 'Elena Vance',
        employeeCode: 'EMP-1001',
        departmentName: 'Front of House Service',
        basePay: 3700,
        overtimeAndTips: 450,
        deductions: 620,
        netPay: 3530,
        status: 'Paid',
        paidAt: new Date(),
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        periodLabel: 'Nov 2026 — Cycle 2',
        employeeName: 'Marcus Chen',
        employeeCode: 'EMP-1002',
        departmentName: 'Culinary & Hot Line',
        basePay: 3400,
        overtimeAndTips: 380,
        deductions: 540,
        netPay: 3240,
        status: 'Paid',
        paidAt: new Date(),
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        periodLabel: 'Nov 2026 — Cycle 2',
        employeeName: 'Claire Moreau',
        employeeCode: 'EMP-1003',
        departmentName: 'Bakery & Pastry Lab',
        basePay: 2800,
        overtimeAndTips: 210,
        deductions: 410,
        netPay: 2600,
        status: 'Pending',
      },
    ]);

    await this.leaveModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        employeeName: 'Claire Moreau',
        leaveType: 'Annual Leave',
        startDate: '2026-12-10',
        endDate: '2026-12-12',
        daysCount: 3,
        reason: 'Family winter travel',
        status: 'Pending',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        employeeName: 'Hannah Kim',
        leaveType: 'Sick Leave',
        startDate: '2026-11-24',
        endDate: '2026-11-24',
        daysCount: 1,
        reason: 'Medical appointment',
        status: 'Approved',
        reviewedBy: 'Elena Vance',
      },
    ]);

    const menuItemsT1 = await this.menuModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        name: 'Wood-Fired Herb Ribeye',
        sku: 'MNU-101',
        category: 'Bistro Grill',
        itemType: 'menu',
        kitchenStation: 'Grill',
        price: 38.0,
        cost: 13.2,
        stockQty: 42,
        imageUrl: '/src/assets/images/restro_woodfired_bistro_1796012070925.jpg',
        description: 'Chargrilled prime ribeye with roasted heirloom carrots and rosemary jus.',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        name: 'Velvet Microfoam Flat White',
        sku: 'MNU-102',
        category: 'Barista & Espresso',
        itemType: 'menu',
        kitchenStation: 'Barista',
        price: 5.75,
        cost: 1.15,
        stockQty: 250,
        imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
        description: 'Double ristretto single-origin Ethiopian blend with textured organic milk.',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        name: 'Cultured Butter Croissant',
        sku: 'MNU-103',
        category: 'Artisan Bakery',
        itemType: 'menu',
        kitchenStation: 'Bakery',
        price: 5.25,
        cost: 1.05,
        stockQty: 84,
        imageUrl: '/src/assets/images/restro_pastry_bakery_1796012071410.jpg',
        description: '27-layer laminated French-butter pastry baked every morning at 5am.',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b3._id,
        name: 'Smoked Blood Orange Old Fashioned',
        sku: 'MNU-104',
        category: 'Craft Cocktails',
        itemType: 'menu',
        kitchenStation: 'Bar',
        price: 17.5,
        cost: 4.1,
        stockQty: 95,
        imageUrl: '/src/assets/images/restro_craft_cocktail_1796012071561.jpg',
        description:
          'Small-batch bourbon, charred blood orange reduction, aromatic bitters, smoked oak.',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        name: 'Truffle Wild Mushroom Tartine',
        sku: 'MNU-105',
        category: 'Bistro Grill',
        itemType: 'menu',
        kitchenStation: 'Hot Line',
        price: 21.0,
        cost: 6.4,
        stockQty: 60,
        imageUrl: '/src/assets/images/restro_pastry_bakery_1796012071410.jpg',
        description:
          'Country sourdough toast, roasted chanterelles, whipped ricotta, black truffle.',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        name: 'Saffron Hearth Single-Origin Beans (340g)',
        sku: 'RTL-201',
        category: 'Retail Coffee',
        itemType: 'retail',
        kitchenStation: 'Barista',
        price: 22.0,
        cost: 8.5,
        stockQty: 48,
        imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
        description: 'Whole bean medium roast with notes of caramel, cocoa nib, and bergamot.',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        name: 'Heritage Sourdough Boule Loaf',
        sku: 'RTL-202',
        category: 'Retail Bakery',
        itemType: 'retail',
        kitchenStation: 'Bakery',
        price: 11.5,
        cost: 2.8,
        stockQty: 30,
        imageUrl: '/src/assets/images/restro_pastry_bakery_1796012071410.jpg',
        description: '36-hour cold fermented organic stone-milled country boule.',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b3._id,
        name: 'House Smoked Old Fashioned Mixer (500ml)',
        sku: 'RTL-203',
        category: 'Retail Bar',
        itemType: 'retail',
        kitchenStation: 'Bar',
        price: 24.0,
        cost: 6.2,
        stockQty: 26,
        imageUrl: '/src/assets/images/restro_craft_cocktail_1796012071561.jpg',
        description: 'Bottled blood orange & demerara cocktail syrup with charred oak infusion.',
      },
    ]);

    await this.menuModel.create([
      {
        tenantId: tenant2._id,
        branchId: t2b1._id,
        name: 'Single-Origin Cortado',
        sku: 'NB-101',
        category: 'Barista & Espresso',
        itemType: 'menu',
        kitchenStation: 'Barista',
        price: 5.0,
        cost: 0.9,
        stockQty: 300,
        imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
        description: 'Equal parts espresso and steamed whole milk.',
      },
      {
        tenantId: tenant2._id,
        branchId: t2b2._id,
        name: 'Noir Roast Espresso Tin (250g)',
        sku: 'NB-RTL-01',
        category: 'Retail Coffee',
        itemType: 'retail',
        kitchenStation: 'Barista',
        price: 19.5,
        cost: 7.0,
        stockQty: 75,
        imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
        description: 'Nitrogen-sealed dark chocolate espresso roast.',
      },
    ]);

    await this.tableModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        tableNumber: 'T-01',
        zone: 'Main Dining',
        seats: 2,
        shape: 'round',
        status: 'Occupied',
        currentOrderNumber: 'ORD-2601',
        currentBillTotal: 81.91,
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        tableNumber: 'T-02',
        zone: 'Main Dining',
        seats: 4,
        shape: 'square',
        status: 'Available',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        tableNumber: 'T-03',
        zone: 'Main Dining',
        seats: 4,
        shape: 'square',
        status: 'Reserved',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        tableNumber: 'T-04',
        zone: 'Main Dining',
        seats: 6,
        shape: 'rect',
        status: 'Occupied',
        currentOrderNumber: 'ORD-2602',
        currentBillTotal: 112.4,
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        tableNumber: 'B-01',
        zone: 'Bar Counter',
        seats: 2,
        shape: 'round',
        status: 'Occupied',
        currentOrderNumber: 'ORD-2603',
        currentBillTotal: 38.0,
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        tableNumber: 'P-01',
        zone: 'Garden Patio',
        seats: 4,
        shape: 'round',
        status: 'Cleaning',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        tableNumber: 'VIP-1',
        zone: 'Private Lounge',
        seats: 8,
        shape: 'rect',
        status: 'Available',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        tableNumber: 'C-01',
        zone: 'Cafe Counter',
        seats: 2,
        shape: 'round',
        status: 'Available',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b3._id,
        tableNumber: 'SKY-1',
        zone: 'Rooftop Deck',
        seats: 4,
        shape: 'square',
        status: 'Reserved',
      },
    ]);

    await this.resModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        guestName: 'Victoria Sterling',
        guestPhone: '+1 (415) 391-8820',
        guestEmail: 'v.sterling@meridian.io',
        partySize: 4,
        reservationTime: '2026-11-30 19:30',
        tableNumber: 'T-03',
        notes: 'Anniversary dinner, window seating preferred',
        status: 'Confirmed',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        guestName: 'Arthur Pendelton',
        guestPhone: '+1 (415) 704-1940',
        guestEmail: 'arthur@crestline.co',
        partySize: 6,
        reservationTime: '2026-11-30 20:15',
        tableNumber: 'VIP-1',
        notes: 'One gluten-free guest, wine pairing menu',
        status: 'Confirmed',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b3._id,
        guestName: 'Maya Lin',
        guestPhone: '+1 (415) 622-0412',
        guestEmail: 'maya@atelierstudio.com',
        partySize: 4,
        reservationTime: '2026-11-29 21:00',
        tableNumber: 'SKY-1',
        notes: 'Cocktail tasting flight',
        status: 'Seated',
      },
    ]);

    await this.orderModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        orderNumber: 'ORD-2601',
        channel: 'POS',
        serviceType: 'Dine-In',
        tableNumber: 'T-01',
        customerName: 'Daniel Mercer',
        items: [
          {
            menuItemId: String(menuItemsT1[0]._id),
            name: menuItemsT1[0].name,
            sku: menuItemsT1[0].sku,
            qty: 1,
            unitPrice: 38.0,
            kitchenStation: 'Grill',
          },
          {
            menuItemId: String(menuItemsT1[3]._id),
            name: menuItemsT1[3].name,
            sku: menuItemsT1[3].sku,
            qty: 2,
            unitPrice: 17.5,
            kitchenStation: 'Bar',
          },
        ],
        subtotal: 73.0,
        discountAmount: 0,
        taxAmount: 6.21,
        tipAmount: 10.0,
        totalAmount: 89.21,
        paymentMethod: 'Card',
        status: 'Completed',
        kitchenStatus: 'Preparing',
        cashierName: 'Hannah Kim',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        orderNumber: 'ORD-2602',
        channel: 'Online Direct',
        serviceType: 'Delivery',
        tableNumber: '',
        customerName: 'Sophia Alvarez',
        items: [
          {
            menuItemId: String(menuItemsT1[4]._id),
            name: menuItemsT1[4].name,
            sku: menuItemsT1[4].sku,
            qty: 2,
            unitPrice: 21.0,
            kitchenStation: 'Hot Line',
          },
          {
            menuItemId: String(menuItemsT1[2]._id),
            name: menuItemsT1[2].name,
            sku: menuItemsT1[2].sku,
            qty: 4,
            unitPrice: 5.25,
            kitchenStation: 'Bakery',
          },
        ],
        subtotal: 63.0,
        discountAmount: 5.0,
        taxAmount: 4.93,
        tipAmount: 8.0,
        totalAmount: 70.93,
        paymentMethod: 'Digital Wallet',
        status: 'Completed',
        kitchenStatus: 'Queued',
        cashierName: 'Online Portal',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        orderNumber: 'ORD-2603',
        channel: 'UberEats',
        serviceType: 'Takeout',
        tableNumber: '',
        customerName: 'Noah Lindqvist',
        items: [
          {
            menuItemId: String(menuItemsT1[1]._id),
            name: menuItemsT1[1].name,
            sku: menuItemsT1[1].sku,
            qty: 2,
            unitPrice: 5.75,
            kitchenStation: 'Barista',
          },
          {
            menuItemId: String(menuItemsT1[5]._id),
            name: menuItemsT1[5].name,
            sku: menuItemsT1[5].sku,
            qty: 1,
            unitPrice: 22.0,
            kitchenStation: 'Barista',
          },
        ],
        subtotal: 33.5,
        discountAmount: 0,
        taxAmount: 2.85,
        tipAmount: 4.0,
        totalAmount: 40.35,
        paymentMethod: 'Card',
        status: 'Completed',
        kitchenStatus: 'Ready',
        cashierName: 'Aggregator Sync',
      },
    ]);

    await this.ticketModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        orderNumber: 'ORD-2601',
        station: 'Grill',
        serviceType: 'Dine-In',
        tableNumber: 'T-01',
        items: [{ name: 'Wood-Fired Herb Ribeye', qty: 1, notes: 'Medium-Rare' }],
        priority: 'Rush',
        status: 'Preparing',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        orderNumber: 'ORD-2602',
        station: 'Hot Line',
        serviceType: 'Delivery',
        tableNumber: '',
        items: [{ name: 'Truffle Wild Mushroom Tartine', qty: 2, notes: 'Box separately' }],
        priority: 'Normal',
        status: 'Queued',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        orderNumber: 'ORD-2603',
        station: 'Barista',
        serviceType: 'Takeout',
        tableNumber: '',
        items: [{ name: 'Velvet Microfoam Flat White', qty: 2, notes: 'Oat milk on one' }],
        priority: 'Normal',
        status: 'Ready',
      },
    ]);

    await this.cateringModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        eventName: 'Fintech Summit Executive Gala',
        clientName: 'Apex Ventures',
        clientContact: 'events@apexvc.com',
        eventDate: '2026-12-14',
        venueAddress: 'SF Ferry Building Grand Hall',
        guestCount: 140,
        packageName: 'Grand Bistro & Craft Bar Pairing',
        totalValue: 16800,
        depositPaid: 6500,
        status: 'Confirmed',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        eventName: 'Design Studio Morning Showcase',
        clientName: 'Kinetix Lab',
        clientContact: 'ops@kinetix.design',
        eventDate: '2026-12-06',
        venueAddress: '320 2nd St Loft, SF',
        guestCount: 45,
        packageName: 'Artisan Pastry & Pour-Over Bar',
        totalValue: 2250,
        depositPaid: 2250,
        status: 'In Production',
      },
    ]);

    await this.batchModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        batchCode: 'BCH-1129-A',
        productName: 'Country Sourdough Boule',
        department: 'Bakery & Pastry Lab',
        plannedQty: 80,
        producedQty: 78,
        wasteQty: 2,
        unit: 'loaves',
        leadChef: 'Claire Moreau',
        status: 'Completed',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        batchCode: 'BCH-1129-B',
        productName: 'Cultured Butter Croissant',
        department: 'Bakery & Pastry Lab',
        plannedQty: 120,
        producedQty: 84,
        wasteQty: 1,
        unit: 'pcs',
        leadChef: 'Claire Moreau',
        status: 'In Progress',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        batchCode: 'BCH-1130-A',
        productName: '24-Hr Veal & Rosemary Jus',
        department: 'Culinary & Hot Line',
        plannedQty: 25,
        producedQty: 0,
        wasteQty: 0,
        unit: 'liters',
        leadChef: 'Marcus Chen',
        status: 'Planned',
      },
    ]);

    await this.deliveryModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        orderNumber: 'ORD-2602',
        customerName: 'Sophia Alvarez',
        deliveryAddress: '940 Howard St Apt 11B, SF',
        provider: 'RestroOS Fleet',
        riderName: 'Devon Ortiz',
        etaMinutes: 14,
        deliveryFee: 5.5,
        status: 'Out for Delivery',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        orderNumber: 'ORD-2603',
        customerName: 'Noah Lindqvist',
        deliveryAddress: '201 Spear St Suite 400, SF',
        provider: 'UberDirect',
        riderName: 'Courier #482',
        etaMinutes: 8,
        deliveryFee: 4.0,
        status: 'Pending Pickup',
      },
    ]);

    const invItems = await this.invModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        name: 'Prime Grass-Fed Ribeye',
        sku: 'INV-PRO-01',
        category: 'Proteins',
        unit: 'kg',
        currentStock: 28,
        reorderLevel: 15,
        unitCost: 34.5,
        supplierName: 'Golden Gate Meats',
        status: 'In Stock',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        name: 'Organic Stone-Milled Bread Flour',
        sku: 'INV-BAK-02',
        category: 'Dry Goods',
        unit: 'kg',
        currentStock: 18,
        reorderLevel: 25,
        unitCost: 3.1,
        supplierName: 'Central Milling Co.',
        status: 'Low Stock',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        name: 'Ethiopian Yirgacheffe Green Bean',
        sku: 'INV-COF-03',
        category: 'Coffee & Tea',
        unit: 'kg',
        currentStock: 45,
        reorderLevel: 20,
        unitCost: 16.0,
        supplierName: 'Pacific Origins Roasters',
        status: 'In Stock',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b3._id,
        name: 'Small-Batch Kentucky Bourbon',
        sku: 'INV-SPR-04',
        category: 'Spirits & Wine',
        unit: 'btl',
        currentStock: 6,
        reorderLevel: 10,
        unitCost: 38.0,
        supplierName: 'Bay Craft Spirits',
        status: 'Low Stock',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        name: 'Cultured Normandy Butter',
        sku: 'INV-DRY-05',
        category: 'Dairy',
        unit: 'kg',
        currentStock: 34,
        reorderLevel: 15,
        unitCost: 12.4,
        supplierName: 'Marin Creamery',
        status: 'In Stock',
      },
    ]);

    await this.supplierModel.create([
      {
        tenantId: tenant1._id,
        name: 'Golden Gate Meats',
        contactPerson: 'Victor Morales',
        email: 'orders@ggmeats.com',
        phone: '+1 (415) 330-2100',
        category: 'Proteins',
        paymentTerms: 'Net 15',
      },
      {
        tenantId: tenant1._id,
        name: 'Central Milling Co.',
        contactPerson: 'Laura Jensen',
        email: 'supply@centralmilling.com',
        phone: '+1 (707) 555-8120',
        category: 'Bakery & Dry Goods',
        paymentTerms: 'Net 30',
      },
      {
        tenantId: tenant1._id,
        name: 'Pacific Origins Roasters',
        contactPerson: 'Kenji Sato',
        email: 'trade@pacificorigins.co',
        phone: '+1 (510) 442-7700',
        category: 'Coffee & Tea',
        paymentTerms: 'Net 15',
      },
      {
        tenantId: tenant1._id,
        name: 'Bay Craft Spirits',
        contactPerson: 'Rachel Thorne',
        email: 'accounts@baycraft.io',
        phone: '+1 (415) 609-9940',
        category: 'Spirits & Wine',
        paymentTerms: 'COD',
      },
    ]);

    await this.poModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        poNumber: 'PO-2026-081',
        supplierName: 'Central Milling Co.',
        lines: [
          {
            inventoryItemId: String(invItems[1]._id),
            itemName: 'Organic Stone-Milled Bread Flour',
            qty: 100,
            unitCost: 3.1,
          },
        ],
        totalAmount: 310.0,
        expectedDate: '2026-12-01',
        status: 'Ordered',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b3._id,
        poNumber: 'PO-2026-082',
        supplierName: 'Bay Craft Spirits',
        lines: [
          {
            inventoryItemId: String(invItems[3]._id),
            itemName: 'Small-Batch Kentucky Bourbon',
            qty: 12,
            unitCost: 38.0,
          },
        ],
        totalAmount: 456.0,
        expectedDate: '2026-12-02',
        status: 'Ordered',
      },
    ]);

    await this.customerModel.create([
      {
        tenantId: tenant1._id,
        name: 'Daniel Mercer',
        email: 'd.mercer@gmail.com',
        phone: '+1 (415) 555-8811',
        tier: 'VIP',
        loyaltyPoints: 2450,
        visitsCount: 28,
        lifetimeSpend: 3420,
        dietaryPreferences: 'No shellfish',
      },
      {
        tenantId: tenant1._id,
        name: 'Sophia Alvarez',
        email: 'sophia.alvarez@studio.co',
        phone: '+1 (415) 555-3940',
        tier: 'Gold',
        loyaltyPoints: 1180,
        visitsCount: 14,
        lifetimeSpend: 1390,
        dietaryPreferences: 'Vegetarian friendly',
      },
      {
        tenantId: tenant1._id,
        name: 'Noah Lindqvist',
        email: 'noah@nordictech.io',
        phone: '+1 (415) 555-6421',
        tier: 'Silver',
        loyaltyPoints: 520,
        visitsCount: 7,
        lifetimeSpend: 485,
        dietaryPreferences: 'Oat milk preference',
      },
    ]);

    await this.campaignModel.create([
      {
        tenantId: tenant1._id,
        name: 'Winter Tasting Menu 15% Off',
        promoCode: 'WINTER15',
        discountType: 'Percentage',
        discountValue: 15,
        targetSegment: 'VIP & Gold',
        channel: 'Email & SMS',
        redemptions: 42,
        revenueAttributed: 4860,
        status: 'Active',
      },
      {
        tenantId: tenant1._id,
        name: 'Morning Bakery & Flat White Bundle',
        promoCode: 'MORNING5',
        discountType: 'Fixed',
        discountValue: 5,
        targetSegment: 'All Guests',
        channel: 'QR & Social',
        redemptions: 118,
        revenueAttributed: 3120,
        status: 'Active',
      },
    ]);

    await this.paymentModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        referenceNumber: 'PAY-90411',
        orderNumber: 'ORD-2601',
        amount: 89.21,
        tipAmount: 10.0,
        method: 'Card',
        gateway: 'Stripe Terminal',
        status: 'Captured',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        referenceNumber: 'PAY-90412',
        orderNumber: 'ORD-2602',
        amount: 70.93,
        tipAmount: 8.0,
        method: 'Digital Wallet',
        gateway: 'Apple Pay Web',
        status: 'Captured',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        referenceNumber: 'PAY-90413',
        orderNumber: 'ORD-2603',
        amount: 40.35,
        tipAmount: 4.0,
        method: 'Card',
        gateway: 'UberEats Settlement',
        status: 'Captured',
      },
    ]);

    await this.accountModel.create([
      {
        tenantId: tenant1._id,
        code: '1010',
        name: 'Operating Checking — Mercury',
        accountType: 'Asset',
        balance: 148920.5,
      },
      {
        tenantId: tenant1._id,
        code: '1020',
        name: 'POS Cash Drawer Float',
        accountType: 'Asset',
        balance: 3600.0,
      },
      {
        tenantId: tenant1._id,
        code: '2010',
        name: 'Supplier Accounts Payable',
        accountType: 'Liability',
        balance: 766.0,
      },
      {
        tenantId: tenant1._id,
        code: '4000',
        name: 'Food & Beverage Sales Revenue',
        accountType: 'Revenue',
        balance: 84250.0,
      },
      {
        tenantId: tenant1._id,
        code: '4100',
        name: 'Retail & Catering Revenue',
        accountType: 'Revenue',
        balance: 19050.0,
      },
      {
        tenantId: tenant1._id,
        code: '5000',
        name: 'Cost of Goods Sold (COGS)',
        accountType: 'Expense',
        balance: 28410.0,
      },
      {
        tenantId: tenant1._id,
        code: '5200',
        name: 'Hospitality Payroll Expense',
        accountType: 'Expense',
        balance: 31800.0,
      },
    ]);

    await this.reconModel.create([
      {
        tenantId: tenant1._id,
        branchId: t1b1._id,
        shiftDate: '2026-11-28',
        branchName: t1b1.name,
        expectedCash: 1240.0,
        countedCash: 1238.5,
        expectedCard: 6840.25,
        settledCard: 6840.25,
        variance: -1.5,
        notes: 'Minor coin rounding difference on Bar Register 2',
        status: 'Reconciled',
        reconciledBy: 'Elena Vance',
      },
      {
        tenantId: tenant1._id,
        branchId: t1b2._id,
        shiftDate: '2026-11-29',
        branchName: t1b2.name,
        expectedCash: 685.0,
        countedCash: 685.0,
        expectedCard: 3190.4,
        settledCard: 3190.4,
        variance: 0,
        notes: 'Balanced shift closeout',
        status: 'Pending Review',
        reconciledBy: '',
      },
    ]);

    await this.subModel.create([
      {
        tenantId: tenant1._id,
        planName: 'Enterprise Hospitality',
        billingCycle: 'Annual',
        monthlyPrice: 349,
        maxBranches: 15,
        maxUsers: 250,
        status: 'Active',
        renewalDate: '2027-06-01',
      },
      {
        tenantId: tenant2._id,
        planName: 'Growth Multi-Branch',
        billingCycle: 'Monthly',
        monthlyPrice: 179,
        maxBranches: 5,
        maxUsers: 60,
        status: 'Active',
        renewalDate: '2026-12-28',
      },
    ]);

    await this.intModel.create([
      {
        tenantId: tenant1._id,
        providerKey: 'stripe_terminal',
        displayName: 'Stripe Terminal & Payments',
        category: 'Payments',
        webhookUrl: 'https://api.stripe.com/v1/webhooks',
        accountIdentifier: 'acct_1RestroSH01',
        isEnabled: true,
        syncStatus: 'Connected',
        lastSyncedAt: new Date(),
      },
      {
        tenantId: tenant1._id,
        providerKey: 'ubereats',
        displayName: 'UberEats Direct Kitchen Feed',
        category: 'Online Delivery',
        webhookUrl: 'https://api.uber.com/v2/eats/webhook',
        accountIdentifier: 'store_sf_418',
        isEnabled: true,
        syncStatus: 'Connected',
        lastSyncedAt: new Date(),
      },
      {
        tenantId: tenant1._id,
        providerKey: 'doordash',
        displayName: 'DoorDash Drive & Marketplace',
        category: 'Online Delivery',
        webhookUrl: 'https://openapi.doordash.com/drive',
        accountIdentifier: 'dd_merchant_991',
        isEnabled: false,
        syncStatus: 'Standby',
      },
      {
        tenantId: tenant1._id,
        providerKey: 'quickbooks',
        displayName: 'QuickBooks Online Ledger Sync',
        category: 'Accounting',
        webhookUrl: 'https://quickbooks.api.intuit.com/v3',
        accountIdentifier: 'qb_realm_8820',
        isEnabled: true,
        syncStatus: 'Connected',
        lastSyncedAt: new Date(),
      },
      {
        tenantId: tenant1._id,
        providerKey: 'twilio_sms',
        displayName: 'Twilio Reservation SMS Alerts',
        category: 'Messaging',
        webhookUrl: 'https://api.twilio.com/2010-04-01',
        accountIdentifier: 'AC_restro_sms',
        isEnabled: true,
        syncStatus: 'Connected',
        lastSyncedAt: new Date(),
      },
    ]);

    await this.notifModel.create([
      {
        tenantId: tenant1._id,
        title: 'Low Stock Alert: Bread Flour',
        message: 'Harbor Bakery Organic Bread Flour (18 kg) is below reorder level (25 kg).',
        severity: 'warning',
        module: 'Inventory',
      },
      {
        tenantId: tenant1._id,
        title: 'Low Stock Alert: Kentucky Bourbon',
        message: 'Skyline Craft Bar Bourbon (6 btl) is below reorder threshold (10 btl).',
        severity: 'critical',
        module: 'Inventory',
      },
      {
        tenantId: tenant1._id,
        title: 'New Catering Deposit Received',
        message: 'Kinetix Lab paid $2,250.00 deposit for Design Studio Morning Showcase.',
        severity: 'success',
        module: 'Catering',
      },
      {
        tenantId: tenant1._id,
        title: 'Pending Leave Request',
        message: 'Claire Moreau requested 3 days Annual Leave (Dec 10 – Dec 12).',
        severity: 'info',
        module: 'HR & Leave',
      },
    ]);

    await this.auditModel.create([
      {
        tenantId: tenant1._id,
        actorName: 'Elena Vance',
        actorRole: 'Platform Super Admin',
        action: 'RECONCILE',
        resource: 'Reconciliation',
        resourceId: '2026-11-28',
        summary: 'Closed Downtown Flagship shift with -$1.50 variance',
      },
      {
        tenantId: tenant1._id,
        actorName: 'Marcus Chen',
        actorRole: 'Executive Chef',
        action: 'CREATE',
        resource: 'PurchaseOrder',
        resourceId: 'PO-2026-081',
        summary: 'Ordered 100kg Bread Flour from Central Milling Co.',
      },
    ]);

    await this.logModel.create([
      {
        tenantId: tenant1._id,
        level: 'INFO',
        module: 'Bootstrap',
        message: 'RestroOS multi-tenant hospitality dataset initialized in MongoDB',
        latencyMs: 14,
        route: 'system:init',
      },
      {
        tenantId: tenant1._id,
        level: 'INFO',
        module: 'Integrations',
        message: 'Stripe Terminal webhook heartbeat verified',
        latencyMs: 42,
        route: '/api/platform/integrations',
      },
    ]);
  }

  private async seedExtendedModulesIfEmpty(): Promise<void> {
    const tenants = await this.tenantModel.find().exec();
    if (tenants.length === 0) return;
    const tenant1 = tenants.find(t => t.slug === 'saffron-hearth') ?? tenants[0]!;
    const tenant2 = tenants.find(t => t.slug === 'noir-bean-kitchens');

    // Backfill IRD fields & customizable currency symbol on tenants if missing
    for (const t of tenants) {
      let dirty = false;
      if (!t.currencySymbol || (t.currency === 'USD' && t.currencySymbol === 'Rs.')) {
        if (t.slug === 'saffron-hearth') {
          t.currency = 'NPR';
          t.currencySymbol = 'Rs.';
        } else {
          t.currencySymbol = t.currency === 'NPR' ? 'Rs.' : '$';
        }
        dirty = true;
      }
      if (!t.legalName) {
        t.legalName = `${t.name} Pvt. Ltd.`;
        dirty = true;
      }
      if (!t.panNumber) {
        t.panNumber = t.slug === 'saffron-hearth' ? '604829135' : '609412780';
        dirty = true;
      }
      if (!t.vatNumber) {
        t.vatNumber = t.panNumber;
        dirty = true;
      }
      if (!t.fiscalYear) {
        t.fiscalYear = '2083/84';
        dirty = true;
      }
      if (t.vatRate === undefined) {
        t.vatRate = 13;
        dirty = true;
      }
      if (!t.irdInvoicePrefix) {
        t.irdInvoicePrefix = 'IRD-INV';
        dirty = true;
      }
      if (!t.bankAccountNumber) {
        t.bankName = t.slug === 'saffron-hearth' ? 'Nabil Bank Ltd.' : 'JPMorgan Chase Bank';
        t.bankAccountNumber = t.slug === 'saffron-hearth' ? '01210175004892' : '482019482710';
        t.bankAccountTitle = t.legalName || `${t.name} Pvt. Ltd.`;
        t.qrMerchantCode = t.slug === 'saffron-hearth' ? 'SAFFRON.HEARTH@fonepay' : 'NOIR.BEAN@merchant';
        t.mobileBankingProvider = t.slug === 'saffron-hearth' ? 'Fonepay / eSewa / Mobile Banking' : 'Zelle / Mobile Banking';
        t.mobileBankingNumber = t.slug === 'saffron-hearth' ? '9801122334' : '+1 (212) 555-0188';
        dirty = true;
      }
      if (dirty) await t.save();
    }

    // Backfill orderStatus, paymentStatus & paidAmount on existing PosOrders
    const allOrders = await this.orderModel.find().exec();
    for (const ord of allOrders) {
      let ordDirty = false;
      if (!ord.orderStatus) {
        ord.orderStatus = 'Completed';
        ordDirty = true;
      }
      if (!ord.paymentStatus) {
        ord.paymentStatus = 'Paid';
        ordDirty = true;
      }
      if ((ord.paymentStatus === 'Paid' || ord.status === 'Completed') && (!ord.paidAmount || ord.paidAmount === 0)) {
        ord.paidAmount = ord.totalAmount;
        ordDirty = true;
      }
      if (ordDirty) await ord.save();
    }

    // Backfill IRD invoice metadata on existing PosOrders
    const ordersMissingIrd = await this.orderModel
      .find({ $or: [{ irdInvoiceNumber: { $exists: false } }, { irdInvoiceNumber: '' }] })
      .exec();
    for (let idx = 0; idx < ordersMissingIrd.length; idx++) {
      const ord = ordersMissingIrd[idx]!;
      const taxable = Math.max(0, Number((ord.subtotal - ord.discountAmount).toFixed(2)));
      ord.irdInvoiceNumber = `IRD-2083-${String(101 + idx).padStart(5, '0')}`;
      ord.fiscalYear = '2083/84';
      ord.invoiceType = 'TAX INVOICE';
      ord.irdSyncStatus = 'Synced';
      ord.taxableAmount = taxable;
      ord.nonTaxableAmount = 0;
      ord.vatRate = 13;
      ord.irdVerificationCode = `CBMS-${ord.orderNumber.replace('ORD-', '')}-9A4F`;
      await ord.save();
    }

    const menuItemsT1 = await this.menuModel.find({ tenantId: tenant1._id }).exec();
    const branchesT1 = await this.branchModel.find({ tenantId: tenant1._id }).exec();

    // 1. Units of Measurement
    if ((await this.uomModel.countDocuments().exec()) === 0) {
      await this.uomModel.create([
        {
          tenantId: tenant1._id,
          name: 'Kilogram',
          symbol: 'kg',
          category: 'Weight',
          baseUnitSymbol: 'g',
          conversionFactor: 1000,
        },
        {
          tenantId: tenant1._id,
          name: 'Gram',
          symbol: 'g',
          category: 'Weight',
          baseUnitSymbol: 'g',
          conversionFactor: 1,
        },
        {
          tenantId: tenant1._id,
          name: 'Liter',
          symbol: 'L',
          category: 'Volume',
          baseUnitSymbol: 'ml',
          conversionFactor: 1000,
        },
        {
          tenantId: tenant1._id,
          name: 'Milliliter',
          symbol: 'ml',
          category: 'Volume',
          baseUnitSymbol: 'ml',
          conversionFactor: 1,
        },
        {
          tenantId: tenant1._id,
          name: 'Serving Portion',
          symbol: 'portion',
          category: 'Serving',
          baseUnitSymbol: 'portion',
          conversionFactor: 1,
        },
        {
          tenantId: tenant1._id,
          name: 'Barista Cup',
          symbol: 'cup',
          category: 'Serving',
          baseUnitSymbol: 'cup',
          conversionFactor: 1,
        },
        {
          tenantId: tenant1._id,
          name: 'Piece / Pastry',
          symbol: 'pcs',
          category: 'Count',
          baseUnitSymbol: 'pcs',
          conversionFactor: 1,
        },
        {
          tenantId: tenant1._id,
          name: 'Bottle',
          symbol: 'btl',
          category: 'Count',
          baseUnitSymbol: 'btl',
          conversionFactor: 1,
        },
      ]);
      if (tenant2) {
        await this.uomModel.create([
          {
            tenantId: tenant2._id,
            name: 'Barista Cup',
            symbol: 'cup',
            category: 'Serving',
            baseUnitSymbol: 'cup',
            conversionFactor: 1,
          },
          {
            tenantId: tenant2._id,
            name: 'Kilogram',
            symbol: 'kg',
            category: 'Weight',
            baseUnitSymbol: 'g',
            conversionFactor: 1000,
          },
        ]);
      }
    }

    // 2. Tax Categories (IRD compliant)
    if ((await this.taxCategoryModel.countDocuments().exec()) === 0) {
      const taxes = await this.taxCategoryModel.create([
        {
          tenantId: tenant1._id,
          name: 'Standard VAT (13%)',
          code: 'VAT-13',
          rate: 13,
          taxType: 'VAT',
          isInclusive: false,
          isDefault: true,
          irdTaxCode: 'VAT13',
        },
        {
          tenantId: tenant1._id,
          name: 'Zero-Rated Essential (0%)',
          code: 'ZERO-0',
          rate: 0,
          taxType: 'Exempt',
          isInclusive: false,
          isDefault: false,
          irdTaxCode: 'EXEMPT',
        },
        {
          tenantId: tenant1._id,
          name: 'Bar & Spirits VAT (13%)',
          code: 'BAR-VAT13',
          rate: 13,
          taxType: 'VAT',
          isInclusive: false,
          isDefault: false,
          irdTaxCode: 'VAT13-ALC',
        },
        {
          tenantId: tenant1._id,
          name: 'Banquet Service Charge (10%)',
          code: 'SVC-10',
          rate: 10,
          taxType: 'Service Charge',
          isInclusive: false,
          isDefault: false,
          irdTaxCode: 'SVC10',
        },
      ]);
      for (const item of menuItemsT1) {
        if (!item.taxCategoryId) {
          item.taxCategoryId = String(taxes[0]!._id);
          item.taxCategoryName = taxes[0]!.name;
          item.taxRateOverride = 13;
          await item.save();
        }
      }
    }

    // 3. Menu Categories
    if ((await this.menuCategoryModel.countDocuments().exec()) === 0) {
      await this.menuCategoryModel.create([
        {
          tenantId: tenant1._id,
          name: 'Bistro Grill',
          code: 'CAT-GRL',
          description: 'Wood-fired steaks, mains, and seasonal plates',
          displayOrder: 1,
          kitchenStationDefault: 'Grill',
          catalogScope: 'menu',
        },
        {
          tenantId: tenant1._id,
          name: 'Barista & Espresso',
          code: 'CAT-ESP',
          description: 'Single-origin espresso and signature milk beverages',
          displayOrder: 2,
          kitchenStationDefault: 'Barista',
          catalogScope: 'menu',
        },
        {
          tenantId: tenant1._id,
          name: 'Artisan Bakery',
          code: 'CAT-BAK',
          description: 'Laminated pastries, tarts, and hearth sourdough',
          displayOrder: 3,
          kitchenStationDefault: 'Bakery',
          catalogScope: 'menu',
        },
        {
          tenantId: tenant1._id,
          name: 'Craft Cocktails',
          code: 'CAT-BAR',
          description: 'Smoked classics, infusions, and zero-proof tonics',
          displayOrder: 4,
          kitchenStationDefault: 'Bar',
          catalogScope: 'menu',
        },
        {
          tenantId: tenant1._id,
          name: 'Retail Coffee',
          code: 'CAT-RTC',
          description: 'Whole bean bags and brewing equipment',
          displayOrder: 5,
          kitchenStationDefault: 'Barista',
          catalogScope: 'retail',
        },
        {
          tenantId: tenant1._id,
          name: 'Retail Bakery',
          code: 'CAT-RTB',
          description: 'Packaged loaves and pastry gift boxes',
          displayOrder: 6,
          kitchenStationDefault: 'Bakery',
          catalogScope: 'retail',
        },
        {
          tenantId: tenant1._id,
          name: 'Retail Bar',
          code: 'CAT-RTR',
          description: 'Bottled cocktail mixers and bitters',
          displayOrder: 7,
          kitchenStationDefault: 'Bar',
          catalogScope: 'retail',
        },
      ]);
    }

    // 4. Modifier Groups
    if ((await this.modifierGroupModel.countDocuments().exec()) === 0) {
      const mods = await this.modifierGroupModel.create([
        {
          tenantId: tenant1._id,
          name: 'Steak Doneness & Crust',
          selectionType: 'single',
          required: true,
          minSelect: 1,
          maxSelect: 1,
          options: [
            { name: 'Rare', priceDelta: 0, isDefault: false, isAvailable: true },
            { name: 'Medium-Rare', priceDelta: 0, isDefault: true, isAvailable: true },
            { name: 'Medium', priceDelta: 0, isDefault: false, isAvailable: true },
            { name: 'Medium-Well', priceDelta: 0, isDefault: false, isAvailable: true },
            {
              name: 'Add Black Garlic Butter',
              priceDelta: 3.5,
              isDefault: false,
              isAvailable: true,
            },
          ],
        },
        {
          tenantId: tenant1._id,
          name: 'Milk & Espresso Upgrade',
          selectionType: 'multiple',
          required: false,
          minSelect: 0,
          maxSelect: 3,
          options: [
            {
              name: 'Oat Milk (Barista Edition)',
              priceDelta: 1.0,
              isDefault: false,
              isAvailable: true,
            },
            { name: 'Almond Milk', priceDelta: 1.0, isDefault: false, isAvailable: true },
            { name: 'Extra Ristretto Shot', priceDelta: 1.5, isDefault: false, isAvailable: true },
            {
              name: 'Madagascar Vanilla Syrup',
              priceDelta: 0.75,
              isDefault: false,
              isAvailable: true,
            },
          ],
        },
        {
          tenantId: tenant1._id,
          name: 'Sides & Dietary Add-Ons',
          selectionType: 'multiple',
          required: false,
          minSelect: 0,
          maxSelect: 4,
          options: [
            { name: 'Shaved Black Truffle', priceDelta: 6.0, isDefault: false, isAvailable: true },
            {
              name: 'Gluten-Free Sourdough Swap',
              priceDelta: 2.0,
              isDefault: false,
              isAvailable: true,
            },
            { name: 'Extra Rosemary Jus', priceDelta: 1.5, isDefault: false, isAvailable: true },
          ],
        },
      ]);

      // Attach modifiers to menu items
      for (const item of menuItemsT1) {
        if (item.category === 'Bistro Grill' && item.modifierGroupIds.length === 0) {
          item.modifierGroupIds = [String(mods[0]!._id), String(mods[2]!._id)];
          await item.save();
        } else if (item.category === 'Barista & Espresso' && item.modifierGroupIds.length === 0) {
          item.modifierGroupIds = [String(mods[1]!._id)];
          await item.save();
        }
      }
    }

    // 5. Price Lists
    if ((await this.priceListModel.countDocuments().exec()) === 0) {
      await this.priceListModel.create([
        {
          tenantId: tenant1._id,
          name: 'Standard Dine-In Rate',
          code: 'PL-STD',
          channel: 'POS',
          currency: 'USD',
          adjustmentType: 'percent_discount',
          adjustmentValue: 0,
          itemOverrides: [],
          validFrom: '2026-01-01',
          validTo: '2027-12-31',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Happy Hour Lounge (-20%)',
          code: 'PL-HH20',
          channel: 'Dine-In',
          currency: 'USD',
          adjustmentType: 'percent_discount',
          adjustmentValue: 20,
          itemOverrides: menuItemsT1[3]
            ? [
                {
                  menuItemId: String(menuItemsT1[3]._id),
                  itemName: menuItemsT1[3].name,
                  customPrice: 13.5,
                },
              ]
            : [],
          validFrom: '2026-11-01',
          validTo: '2027-03-31',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Aggregator Delivery (+12%)',
          code: 'PL-AGG12',
          channel: 'UberEats',
          currency: 'USD',
          adjustmentType: 'percent_markup',
          adjustmentValue: 12,
          itemOverrides: [],
          validFrom: '2026-01-01',
          validTo: '2027-12-31',
          isActive: true,
        },
      ]);
    }

    // 6. Menu Definitions (Menus & Menu Builder)
    if ((await this.menuDefModel.countDocuments().exec()) === 0) {
      const grillIds = menuItemsT1
        .filter(m => m.category === 'Bistro Grill')
        .map(m => String(m._id));
      const cafeIds = menuItemsT1
        .filter(m => m.category === 'Barista & Espresso' || m.category === 'Artisan Bakery')
        .map(m => String(m._id));
      const barIds = menuItemsT1
        .filter(m => m.category === 'Craft Cocktails')
        .map(m => String(m._id));
      await this.menuDefModel.create([
        {
          tenantId: tenant1._id,
          name: 'All-Day Flagship Dining Menu',
          code: 'MNU-ALLDAY',
          description: 'Full bistro grill, tartines, barista espresso, and craft bar menu.',
          channel: 'POS',
          branchIds: branchesT1.map(b => String(b._id)),
          activeFrom: '11:00',
          activeTo: '23:00',
          daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
          sections: [
            {
              title: 'Wood-Fired Grill & Mains',
              categoryName: 'Bistro Grill',
              itemIds: grillIds,
              displayOrder: 1,
            },
            {
              title: 'Signature Cocktails',
              categoryName: 'Craft Cocktails',
              itemIds: barIds,
              displayOrder: 2,
            },
            {
              title: 'Espresso & Pastry Finish',
              categoryName: 'Barista & Espresso',
              itemIds: cafeIds,
              displayOrder: 3,
            },
          ],
        },
        {
          tenantId: tenant1._id,
          name: 'Morning Bakery & Roastery Menu',
          code: 'MNU-AM',
          description: 'Early morning laminated pastries and single-origin espresso bar.',
          channel: 'All',
          branchIds: branchesT1.slice(0, 2).map(b => String(b._id)),
          activeFrom: '06:00',
          activeTo: '12:00',
          daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
          sections: [
            {
              title: 'Morning Bakehouse',
              categoryName: 'Artisan Bakery',
              itemIds: cafeIds,
              displayOrder: 1,
            },
          ],
        },
      ]);
    }

    // 7. Kitchen Stations
    if ((await this.kitchenStationModel.countDocuments().exec()) === 0) {
      await this.kitchenStationModel.create([
        {
          tenantId: tenant1._id,
          branchId: branchesT1[0]?._id,
          name: 'Grill',
          code: 'KDS-GRL',
          printerName: 'Epson-TM88-Grill',
          displayColor: '#DC2626',
          slaMinutes: 14,
          maxConcurrentTickets: 12,
          assignedStaff: ['Marcus Chen'],
          autoPrintTicket: true,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[0]?._id,
          name: 'Hot Line',
          code: 'KDS-HOT',
          printerName: 'Epson-TM88-HotLine',
          displayColor: '#D97706',
          slaMinutes: 12,
          maxConcurrentTickets: 16,
          assignedStaff: ['Marcus Chen'],
          autoPrintTicket: true,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[1]?._id,
          name: 'Barista',
          code: 'KDS-ESP',
          printerName: 'Star-TSP100-Espresso',
          displayColor: '#059669',
          slaMinutes: 4,
          maxConcurrentTickets: 20,
          assignedStaff: ['Julian Ross'],
          autoPrintTicket: false,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[1]?._id,
          name: 'Bakery',
          code: 'KDS-BAK',
          printerName: 'Star-TSP100-Bake',
          displayColor: '#B45309',
          slaMinutes: 8,
          maxConcurrentTickets: 15,
          assignedStaff: ['Claire Moreau'],
          autoPrintTicket: false,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[2]?._id,
          name: 'Bar',
          code: 'KDS-BAR',
          printerName: 'Epson-TM88-Bar',
          displayColor: '#1D4ED8',
          slaMinutes: 5,
          maxConcurrentTickets: 18,
          assignedStaff: ['Julian Ross'],
          autoPrintTicket: true,
        },
      ]);
    }

    // 8. Kitchen Routing Rules
    if ((await this.routingRuleModel.countDocuments().exec()) === 0) {
      await this.routingRuleModel.create([
        {
          tenantId: tenant1._id,
          name: 'Bistro Grill to Wood-Fired Grill',
          priority: 10,
          matchType: 'category',
          matchValue: 'Bistro Grill',
          targetStation: 'Grill',
          course: 'Main',
          autoRush: false,
        },
        {
          tenantId: tenant1._id,
          name: 'Espresso & Drinks to Barista',
          priority: 20,
          matchType: 'category',
          matchValue: 'Barista & Espresso',
          targetStation: 'Barista',
          course: 'Beverage',
          autoRush: false,
        },
        {
          tenantId: tenant1._id,
          name: 'Pastries to Bakery Station',
          priority: 30,
          matchType: 'category',
          matchValue: 'Artisan Bakery',
          targetStation: 'Bakery',
          course: 'Starter',
          autoRush: false,
        },
        {
          tenantId: tenant1._id,
          name: 'Cocktails to Craft Bar',
          priority: 40,
          matchType: 'category',
          matchValue: 'Craft Cocktails',
          targetStation: 'Bar',
          course: 'Beverage',
          autoRush: false,
        },
        {
          tenantId: tenant1._id,
          name: 'UberEats Priority Rush Escalation',
          priority: 5,
          matchType: 'channel',
          matchValue: 'UberEats',
          targetStation: 'Hot Line',
          course: 'Main',
          autoRush: true,
        },
      ]);
    }

    // 9. Warehouses
    let warehouses = await this.warehouseModel.find({ tenantId: tenant1._id }).exec();
    if (warehouses.length === 0) {
      warehouses = await this.warehouseModel.create([
        {
          tenantId: tenant1._id,
          branchId: branchesT1[0]?._id,
          branchName: branchesT1[0]?.name || 'Downtown Flagship',
          code: 'WH-CLD-01',
          name: 'Main Walk-In Cooler',
          warehouseType: 'Cold Storage',
          temperatureRange: '1°C – 4°C',
          managerName: 'Marcus Chen',
          capacityUnits: 4500,
          isDefault: true,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[1]?._id,
          branchName: branchesT1[1]?.name || 'Harbor Bakery',
          code: 'WH-DRY-02',
          name: 'Bakery Dry Pantry',
          warehouseType: 'Dry Store',
          temperatureRange: '16°C – 20°C',
          managerName: 'Claire Moreau',
          capacityUnits: 6000,
          isDefault: false,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[2]?._id,
          branchName: branchesT1[2]?.name || 'Skyline Craft Bar',
          code: 'WH-BAR-03',
          name: 'Bar Spirits Vault',
          warehouseType: 'Bar Cellar',
          temperatureRange: '14°C – 18°C',
          managerName: 'Julian Ross',
          capacityUnits: 2000,
          isDefault: false,
        },
      ]);
    }

    const invItems = await this.invModel.find({ tenantId: tenant1._id }).exec();
    for (const inv of invItems) {
      if (!inv.warehouseId && warehouses[0]) {
        const wh =
          inv.category === 'Dry Goods' || inv.category === 'Coffee & Tea'
            ? (warehouses[1] ?? warehouses[0])
            : inv.category === 'Spirits & Wine'
              ? (warehouses[2] ?? warehouses[0])
              : warehouses[0];
        inv.warehouseId = wh._id as Types.ObjectId;
        inv.warehouseName = wh.name;
        await inv.save();
      }
    }

    // 10. Inventory Batches (Batch Expiry)
    if ((await this.invBatchModel.countDocuments().exec()) === 0 && invItems.length > 0) {
      const today = new Date();
      const addDays = (days: number) =>
        new Date(today.getTime() + days * 86400000).toISOString().slice(0, 10);
      await this.invBatchModel.create([
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          inventoryItemId: String(invItems[0]!._id),
          itemName: invItems[0]!.name,
          sku: invItems[0]!.sku,
          batchNumber: 'LOT-RIB-1128',
          quantity: 18,
          remainingQty: 14,
          unit: invItems[0]!.unit,
          unitCost: invItems[0]!.unitCost,
          manufacturedDate: addDays(-4),
          expiryDate: addDays(4),
          supplierName: 'Golden Gate Meats',
          status: 'Expiring Soon',
        },
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          inventoryItemId: String(invItems[4]?._id ?? invItems[0]!._id),
          itemName: invItems[4]?.name ?? invItems[0]!.name,
          sku: invItems[4]?.sku ?? invItems[0]!.sku,
          batchNumber: 'LOT-BUT-1110',
          quantity: 12,
          remainingQty: 5,
          unit: 'kg',
          unitCost: 12.4,
          manufacturedDate: addDays(-25),
          expiryDate: addDays(-2),
          supplierName: 'Marin Creamery',
          status: 'Expired',
        },
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[1]?._id,
          warehouseName: warehouses[1]?.name || 'Bakery Dry Pantry',
          inventoryItemId: String(invItems[1]?._id ?? invItems[0]!._id),
          itemName: invItems[1]?.name ?? invItems[0]!.name,
          sku: invItems[1]?.sku ?? invItems[0]!.sku,
          batchNumber: 'LOT-FLR-1120',
          quantity: 50,
          remainingQty: 18,
          unit: 'kg',
          unitCost: 3.1,
          manufacturedDate: addDays(-15),
          expiryDate: addDays(120),
          supplierName: 'Central Milling Co.',
          status: 'Active',
        },
      ]);
    }

    // 11. Inventory Ledger Entries
    if ((await this.ledgerModel.countDocuments().exec()) === 0 && invItems.length > 0) {
      await this.ledgerModel.create([
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          inventoryItemId: String(invItems[0]!._id),
          itemName: invItems[0]!.name,
          sku: invItems[0]!.sku,
          movementType: 'Receipt',
          referenceNo: 'GRN-2026-041',
          qtyChange: 30,
          balanceAfter: 30,
          unit: invItems[0]!.unit,
          unitCost: invItems[0]!.unitCost,
          totalValue: Number((30 * invItems[0]!.unitCost).toFixed(2)),
          reason: 'Weekly prime meat delivery',
          performedBy: 'Marcus Chen',
        },
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          inventoryItemId: String(invItems[0]!._id),
          itemName: invItems[0]!.name,
          sku: invItems[0]!.sku,
          movementType: 'Issue',
          referenceNo: 'ISS-2026-019',
          qtyChange: -2,
          balanceAfter: 28,
          unit: invItems[0]!.unit,
          unitCost: invItems[0]!.unitCost,
          totalValue: Number((2 * invItems[0]!.unitCost).toFixed(2)),
          reason: 'Dinner service hot line prep',
          performedBy: 'Marcus Chen',
        },
      ]);
    }

    // 12. Stock Adjustments, Counts, Issues, Receipts, Reservations, Transfers
    if ((await this.stockAdjModel.countDocuments().exec()) === 0 && invItems.length > 0) {
      await this.stockAdjModel.create([
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          adjustmentNumber: 'ADJ-2026-011',
          inventoryItemId: String(invItems[0]!._id),
          itemName: invItems[0]!.name,
          sku: invItems[0]!.sku,
          adjustmentType: 'Correction',
          qtyChange: -1,
          unit: invItems[0]!.unit,
          unitCost: invItems[0]!.unitCost,
          reason: 'Trim loss during portioning',
          approvedBy: 'Elena Vance',
          status: 'Completed',
        },
      ]);
    }

    if ((await this.stockCountModel.countDocuments().exec()) === 0 && invItems.length > 0) {
      await this.stockCountModel.create([
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          countNumber: 'CNT-2026-004',
          countDate: new Date().toISOString().slice(0, 10),
          countType: 'Cycle Count',
          countedBy: 'Marcus Chen',
          items: [
            {
              inventoryItemId: String(invItems[0]!._id),
              itemName: invItems[0]!.name,
              sku: invItems[0]!.sku,
              unit: invItems[0]!.unit,
              systemQty: invItems[0]!.currentStock,
              countedQty: invItems[0]!.currentStock,
              variance: 0,
              unitCost: invItems[0]!.unitCost,
            },
          ],
          totalVarianceValue: 0,
          status: 'Posted',
        },
      ]);
    }

    if ((await this.stockIssueModel.countDocuments().exec()) === 0 && invItems.length > 0) {
      await this.stockIssueModel.create([
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          issueNumber: 'ISS-2026-019',
          issuedToDepartment: 'Culinary & Hot Line',
          issuedToPerson: 'Marcus Chen',
          items: [
            {
              inventoryItemId: String(invItems[0]!._id),
              itemName: invItems[0]!.name,
              sku: invItems[0]!.sku,
              qty: 2,
              unit: invItems[0]!.unit,
              unitCost: invItems[0]!.unitCost,
            },
          ],
          totalValue: Number((2 * invItems[0]!.unitCost).toFixed(2)),
          notes: 'Evening grill line mise en place',
          status: 'Issued',
        },
      ]);
    }

    if ((await this.stockReceiptModel.countDocuments().exec()) === 0 && invItems.length > 0) {
      await this.stockReceiptModel.create([
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          receiptNumber: 'GRN-2026-041',
          poNumber: 'PO-2026-080',
          supplierName: 'Golden Gate Meats',
          receivedDate: new Date().toISOString().slice(0, 10),
          items: [
            {
              inventoryItemId: String(invItems[0]!._id),
              itemName: invItems[0]!.name,
              sku: invItems[0]!.sku,
              qty: 30,
              unit: invItems[0]!.unit,
              unitCost: invItems[0]!.unitCost,
              batchNumber: 'LOT-RIB-1128',
              expiryDate: '2026-12-08',
            },
          ],
          totalValue: Number((30 * invItems[0]!.unitCost).toFixed(2)),
          receivedBy: 'Marcus Chen',
          notes: 'Temperature verified at 2.1°C',
          status: 'Received',
        },
      ]);
    }

    if ((await this.stockResModel.countDocuments().exec()) === 0 && invItems.length > 0) {
      await this.stockResModel.create([
        {
          tenantId: tenant1._id,
          warehouseId: warehouses[0]?._id,
          warehouseName: warehouses[0]?.name || 'Main Walk-In Cooler',
          reservationNumber: 'RSV-2026-007',
          inventoryItemId: String(invItems[0]!._id),
          itemName: invItems[0]!.name,
          sku: invItems[0]!.sku,
          reservedQty: 8,
          unit: invItems[0]!.unit,
          purpose: 'Catering Event',
          referenceLabel: 'Fintech Summit Executive Gala',
          neededByDate: '2026-12-14',
          status: 'Active',
        },
      ]);
      invItems[0]!.reservedQty = 8;
      await invItems[0]!.save();
    }

    if (
      (await this.stockTransferModel.countDocuments().exec()) === 0 &&
      warehouses.length >= 2 &&
      invItems.length > 1
    ) {
      await this.stockTransferModel.create([
        {
          tenantId: tenant1._id,
          transferNumber: 'TRF-2026-012',
          fromWarehouseId: String(warehouses[1]!._id),
          fromWarehouseName: warehouses[1]!.name,
          toWarehouseId: String(warehouses[0]!._id),
          toWarehouseName: warehouses[0]!.name,
          items: [
            {
              inventoryItemId: String(invItems[1]!._id),
              itemName: invItems[1]!.name,
              sku: invItems[1]!.sku,
              qty: 10,
              unit: invItems[1]!.unit,
            },
          ],
          requestedBy: 'Claire Moreau',
          notes: 'Bistro sourdough breading restock',
          status: 'In Transit',
        },
      ]);
    }

    // 13. Retail Management Seed Data
    if ((await this.retailBrandModel.countDocuments().exec()) === 0) {
      await this.retailBrandModel.create([
        {
          tenantId: tenant1._id,
          name: 'Himalayan Roast Co.',
          code: 'HRC',
          country: 'Nepal',
          website: 'https://himalayanroast.example.com',
          supportContact: 'support@himalayanroast.example.com',
          description: 'Single-origin specialty Arabica beans and packaged roast merchandise.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'BaristaCraft Hardware',
          code: 'BCH',
          country: 'Italy',
          website: 'https://baristacraft.example.com',
          supportContact: 'warranty@baristacraft.example.com',
          description: 'Precision burr grinders, pour-over kettles, and brewing gear.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Saffron Hearth Artisanal',
          code: 'SHA',
          country: 'Nepal',
          website: 'https://saffronhearth.example.com',
          supportContact: 'concierge@saffronhearth.example.com',
          description: 'House-crafted spice blends, infused syrups, and bakery gift tins.',
          isActive: true,
        },
      ]);
    }

    // Ensure hardware retail items exist with serial tracking & warranty metadata
    let retailItems = await this.menuModel
      .find({ tenantId: tenant1._id, itemType: 'retail' })
      .exec();
    const hasGrinder = retailItems.some(m => m.sku === 'RTL-GRD-900');
    if (!hasGrinder) {
      const createdGear = await this.menuModel.create([
        {
          tenantId: tenant1._id,
          branchId: branchesT1[1]?._id ?? branchesT1[0]?._id,
          name: 'BaristaCraft Conical Burr Grinder',
          sku: 'RTL-GRD-900',
          category: 'Retail Coffee',
          itemType: 'retail',
          kitchenStation: 'Barista',
          price: 185,
          cost: 105,
          stockQty: 14,
          isAvailable: true,
          imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
          description: '64mm stainless steel stepless conical burr espresso grinder.',
          uomCode: 'pcs',
          brandName: 'BaristaCraft Hardware',
          barcode: '8901234560901',
          trackSerials: true,
          warrantyMonths: 24,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[1]?._id ?? branchesT1[0]?._id,
          name: 'Precision Temperature Pour-Over Kettle',
          sku: 'RTL-KTL-420',
          category: 'Retail Coffee',
          itemType: 'retail',
          kitchenStation: 'Barista',
          price: 95,
          cost: 52,
          stockQty: 22,
          isAvailable: true,
          imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
          description: 'Matte black gooseneck kettle with PID digital temperature hold.',
          uomCode: 'pcs',
          brandName: 'BaristaCraft Hardware',
          barcode: '8901234560420',
          trackSerials: true,
          warrantyMonths: 12,
        },
      ]);
      retailItems = [...retailItems, ...createdGear];
    }

    for (const ri of retailItems) {
      let dirty = false;
      if (!ri.brandName) {
        ri.brandName = 'Saffron Hearth Artisanal';
        dirty = true;
      }
      if (!ri.barcode) {
        ri.barcode = `890${String(ri.sku || '100')
          .replace(/[^0-9]/g, '')
          .padEnd(10, '4')
          .slice(0, 10)}`;
        dirty = true;
      }
      if (dirty) await ri.save();
    }

    if ((await this.retailBundleModel.countDocuments().exec()) === 0 && retailItems.length > 0) {
      const first = retailItems[0]!;
      const second = retailItems[1] ?? retailItems[0]!;
      await this.retailBundleModel.create([
        {
          tenantId: tenant1._id,
          name: 'Home Barista Starter Kit',
          sku: 'BND-BARISTA-01',
          bundlePrice: Number(((first.price + second.price) * 0.85).toFixed(2)),
          compareAtPrice: Number((first.price + second.price).toFixed(2)),
          items: [
            { menuItemId: String(first._id), itemName: first.name, sku: first.sku, qty: 1 },
            ...(second._id !== first._id
              ? [{ menuItemId: String(second._id), itemName: second.name, sku: second.sku, qty: 1 }]
              : []),
          ],
          description: 'Curated home brewing bundle with 15% combo savings.',
          imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
          isActive: true,
        },
      ]);
    }

    if ((await this.retailLayoutModel.countDocuments().exec()) === 0) {
      await this.retailLayoutModel.create([
        {
          tenantId: tenant1._id,
          branchId: branchesT1[0]?._id,
          zoneName: 'Front Roastery Wall Bay',
          zoneCode: 'ZN-WALL-A1',
          zoneType: 'Wall Bay',
          aisle: 'Aisle 1',
          shelvesCount: 5,
          capacityUnits: 120,
          assignedCategories: ['Retail Coffee'],
          assignedSkus: retailItems.slice(0, 2).map(r => r.sku),
          notes: 'Eye-level single-origin bags and seasonal blends',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[0]?._id,
          zoneName: 'Brew Gear Demo Island',
          zoneCode: 'ZN-ISL-B1',
          zoneType: 'Island Gondola',
          aisle: 'Center Atrium',
          shelvesCount: 3,
          capacityUnits: 45,
          assignedCategories: ['Retail Coffee'],
          assignedSkus: ['RTL-GRD-900', 'RTL-KTL-420'],
          notes: 'Live grinder & pour-over demonstration counter',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[0]?._id,
          zoneName: 'Checkout Impulse Counter',
          zoneCode: 'ZN-CHK-C1',
          zoneType: 'Checkout Counter',
          aisle: 'POS Counter',
          shelvesCount: 2,
          capacityUnits: 80,
          assignedCategories: ['Artisan Bakery'],
          assignedSkus: [],
          notes: 'Packaged biscotti, gift cards & bottled syrups',
          isActive: true,
        },
      ]);
    }

    if ((await this.retailSerialModel.countDocuments().exec()) === 0) {
      const grinder = retailItems.find(m => m.sku === 'RTL-GRD-900') ?? retailItems[0];
      const kettle = retailItems.find(m => m.sku === 'RTL-KTL-420') ?? retailItems[0];
      if (grinder) {
        await this.retailSerialModel.create([
          {
            tenantId: tenant1._id,
            menuItemId: String(grinder._id),
            itemName: grinder.name,
            sku: grinder.sku,
            serialNumber: 'BCH-GRD-2026-001',
            batchNumber: 'LOT-EQ-09',
            warehouseName: 'Downtown Flagship Floor',
            status: 'Sold',
            orderNumber: 'ORD-10421',
            customerName: 'Aarav Shrestha',
            soldAt: '2026-11-22',
            warrantyMonths: 24,
            warrantyExpiresAt: '2028-11-22',
            notes: 'Registered at POS checkout',
          },
          {
            tenantId: tenant1._id,
            menuItemId: String(grinder._id),
            itemName: grinder.name,
            sku: grinder.sku,
            serialNumber: 'BCH-GRD-2026-002',
            batchNumber: 'LOT-EQ-09',
            warehouseName: 'Downtown Flagship Floor',
            status: 'In Stock',
            warrantyMonths: 24,
            notes: 'Sealed box on Demo Island',
          },
          {
            tenantId: tenant1._id,
            menuItemId: String(grinder._id),
            itemName: grinder.name,
            sku: grinder.sku,
            serialNumber: 'BCH-GRD-2026-003',
            batchNumber: 'LOT-EQ-09',
            warehouseName: 'Harbor Bakery & Roastery',
            status: 'In Service',
            orderNumber: 'ORD-10388',
            customerName: 'Nisha Gurung',
            soldAt: '2026-10-12',
            warrantyMonths: 24,
            warrantyExpiresAt: '2028-10-12',
            notes: 'Routine burr alignment check',
          },
          ...(kettle
            ? [
                {
                  tenantId: tenant1._id,
                  menuItemId: String(kettle._id),
                  itemName: kettle.name,
                  sku: kettle.sku,
                  serialNumber: 'BCH-KTL-2026-014',
                  batchNumber: 'LOT-EQ-11',
                  warehouseName: 'Downtown Flagship Floor',
                  status: 'In Stock' as const,
                  warrantyMonths: 12,
                  notes: 'Ready for retail sale',
                },
              ]
            : []),
        ]);
      }
    }

    if ((await this.retailReturnModel.countDocuments().exec()) === 0 && retailItems[0]) {
      await this.retailReturnModel.create([
        {
          tenantId: tenant1._id,
          returnNumber: 'RMA-2026-104',
          orderNumber: 'ORD-10395',
          customerName: 'Rohan Adhikari',
          items: [
            {
              menuItemId: String(retailItems[0]._id),
              itemName: retailItems[0].name,
              sku: retailItems[0].sku,
              qty: 1,
              unitPrice: retailItems[0].price,
            },
          ],
          returnReason: 'Customer preferred finer grind size',
          condition: 'Unopened',
          resolution: 'Exchange',
          refundAmount: retailItems[0].price,
          restocked: true,
          status: 'Completed',
          processedBy: 'Elena Vance',
        },
      ]);
    }

    if ((await this.retailServiceModel.countDocuments().exec()) === 0) {
      await this.retailServiceModel.create([
        {
          tenantId: tenant1._id,
          ticketNumber: 'SRV-2026-021',
          customerName: 'Nisha Gurung',
          customerPhone: '+977-9841002211',
          itemName: 'BaristaCraft Conical Burr Grinder',
          serialNumber: 'BCH-GRD-2026-003',
          serviceType: 'Calibration & Setup',
          fee: 25,
          assignedTechnician: 'Julian Ross',
          promisedDate: '2026-12-06',
          notes: 'Zero-point burr calibration and cleaning',
          status: 'In Progress',
        },
        {
          tenantId: tenant1._id,
          ticketNumber: 'SRV-2026-022',
          customerName: 'Kiran Thapa',
          customerPhone: '+977-9801122334',
          itemName: 'Precision Temperature Pour-Over Kettle',
          serialNumber: 'BCH-KTL-2026-009',
          serviceType: 'Warranty Inspection',
          fee: 0,
          assignedTechnician: 'Julian Ross',
          promisedDate: '2026-12-08',
          notes: 'Check base power contact sensitivity',
          status: 'Queued',
        },
      ]);
    }

    if ((await this.retailWarrantyModel.countDocuments().exec()) === 0 && retailItems.length > 0) {
      const grinder = retailItems.find(m => m.sku === 'RTL-GRD-900') ?? retailItems[0]!;
      await this.retailWarrantyModel.create([
        {
          tenantId: tenant1._id,
          warrantyNumber: 'WRN-2026-501',
          menuItemId: String(grinder._id),
          itemName: grinder.name,
          serialNumber: 'BCH-GRD-2026-001',
          orderNumber: 'ORD-10421',
          customerName: 'Aarav Shrestha',
          coverageMonths: 24,
          startDate: '2026-11-22',
          endDate: '2028-11-22',
          coverageTerms: '24-month motor & burr housing parts coverage',
          claimCount: 0,
          status: 'Active',
        },
        {
          tenantId: tenant1._id,
          warrantyNumber: 'WRN-2026-498',
          menuItemId: String(grinder._id),
          itemName: grinder.name,
          serialNumber: 'BCH-GRD-2026-003',
          orderNumber: 'ORD-10388',
          customerName: 'Nisha Gurung',
          coverageMonths: 24,
          startDate: '2026-10-12',
          endDate: '2028-10-12',
          coverageTerms: '24-month motor & burr housing parts coverage',
          claimCount: 1,
          lastClaimNotes: 'Burr alignment service logged under SRV-2026-021',
          status: 'Claim Open',
        },
      ]);
    }

    if ((await this.retailSettingModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0) {
      await this.retailSettingModel.create({
        tenantId: tenant1._id,
        storeDisplayName: 'Saffron & Hearth Retail Counter',
        defaultWarrantyMonths: 12,
        returnWindowDays: 14,
        autoGenerateSerials: true,
        requireSerialOnHighValue: true,
        highValueThreshold: 50,
        barcodeFormat: 'EAN-13',
        receiptFooterNote:
          'Thank you for shopping with Saffron & Hearth. Keep IRD bill for warranty & exchanges.',
        allowNegativeRetailStock: false,
        defaultTaxCategoryCode: 'VAT13',
        enableStoreLayoutZones: true,
      });
    }

    // 14. Production Management Recipes & Production Plans Seed Data
    let recipes = await this.recipeModel.find({ tenantId: tenant1._id }).exec();
    if (recipes.length === 0) {
      const flour = invItems.find(i => i.name.toLowerCase().includes('flour')) ?? invItems[0];
      const butter = invItems.find(i => i.name.toLowerCase().includes('butter')) ?? invItems[0];
      const beef = invItems.find(i => i.name.toLowerCase().includes('ribeye')) ?? invItems[0];
      const coffee =
        invItems.find(
          i => i.name.toLowerCase().includes('espresso') || i.category.includes('Coffee')
        ) ?? invItems[0];
      const pastryMenu = menuItemsT1.find(m => m.category === 'Artisan Bakery');

      recipes = await this.recipeModel.create([
        {
          tenantId: tenant1._id,
          recipeCode: 'RCP-CRO-24',
          name: 'Laminated Butter Croissant Batch',
          outputItemId: pastryMenu ? String(pastryMenu._id) : '',
          outputItemName: 'Butter Croissant Batch',
          department: 'Bakery & Pastry Lab',
          yieldQty: 24,
          yieldUnit: 'pcs',
          prepTimeMinutes: 140,
          laborCostPerBatch: 18,
          overheadCostPerBatch: 6,
          ingredients: [
            ...(flour
              ? [
                  {
                    inventoryItemId: String(flour._id),
                    itemName: flour.name,
                    sku: flour.sku,
                    qty: 2.5,
                    unit: flour.unit,
                    unitCost: flour.unitCost,
                  },
                ]
              : []),
            ...(butter
              ? [
                  {
                    inventoryItemId: String(butter._id),
                    itemName: butter.name,
                    sku: butter.sku,
                    qty: 1.4,
                    unit: butter.unit,
                    unitCost: butter.unitCost,
                  },
                ]
              : []),
          ],
          instructions:
            '1. Mix detrempe dough and rest 4h chilled. 2. Lock-in cultured butter slab and execute 3 single folds. 3. Proof at 26°C for 90 min, egg wash, bake 200°C for 17 min.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          recipeCode: 'RCP-SRD-12',
          name: 'Heritage Country Sourdough Loaves',
          outputItemId: '',
          outputItemName: 'Country Sourdough Loaves',
          department: 'Bakery & Pastry Lab',
          yieldQty: 12,
          yieldUnit: 'loaves',
          prepTimeMinutes: 180,
          laborCostPerBatch: 22,
          overheadCostPerBatch: 9,
          ingredients: flour
            ? [
                {
                  inventoryItemId: String(flour._id),
                  itemName: flour.name,
                  sku: flour.sku,
                  qty: 6,
                  unit: flour.unit,
                  unitCost: flour.unitCost,
                },
              ]
            : [],
          instructions:
            '1. Autolyse 60m. 2. Fold levain and sea salt over 4 sets. 3. Cold retard overnight and bake in steam deck oven at 240°C.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          recipeCode: 'RCP-JUS-10',
          name: 'Roasted Marrow & Demi-Glace Base',
          outputItemId: '',
          outputItemName: 'Wood-Fired Steak Jus',
          department: 'Central Hot Prep',
          yieldQty: 10,
          yieldUnit: 'L',
          prepTimeMinutes: 240,
          laborCostPerBatch: 25,
          overheadCostPerBatch: 12,
          ingredients: beef
            ? [
                {
                  inventoryItemId: String(beef._id),
                  itemName: beef.name,
                  sku: beef.sku,
                  qty: 3,
                  unit: beef.unit,
                  unitCost: beef.unitCost,
                },
              ]
            : [],
          instructions:
            'Roast trimmings at 220°C, deglaze with red wine reduction, simmer 4 hours and strain through chinois.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          recipeCode: 'RCP-CLD-15',
          name: 'Single-Origin Cold Brew Concentrate',
          outputItemId: '',
          outputItemName: 'Cold Brew Concentrate Keg',
          department: 'Roastery & Beverage Lab',
          yieldQty: 15,
          yieldUnit: 'L',
          prepTimeMinutes: 40,
          laborCostPerBatch: 10,
          overheadCostPerBatch: 4,
          ingredients: coffee
            ? [
                {
                  inventoryItemId: String(coffee._id),
                  itemName: coffee.name,
                  sku: coffee.sku,
                  qty: 2.2,
                  unit: coffee.unit,
                  unitCost: coffee.unitCost,
                },
              ]
            : [],
          instructions:
            'Coarse grind single-origin beans, steep 18h in filtered chilled water at 4°C, double paper filter.',
          isActive: true,
        },
      ]);
    }

    if ((await this.planModel.countDocuments().exec()) === 0 && recipes.length > 0) {
      const todayStr = new Date().toISOString().slice(0, 10);
      await this.planModel.create([
        {
          tenantId: tenant1._id,
          branchId: branchesT1[1]?._id ?? branchesT1[0]?._id,
          planCode: 'PLN-2026-AM1',
          title: 'Morning Bakehouse & Roastery Production Run',
          planDate: todayStr,
          shift: 'Morning',
          department: 'Bakery & Pastry Lab',
          assignedLead: 'Claire Moreau',
          items: recipes.slice(0, 2).map(r => ({
            recipeId: String(r._id),
            recipeCode: r.recipeCode,
            productName: r.outputItemName,
            targetBatches: 2,
            targetQty: r.yieldQty * 2,
            unit: r.yieldUnit,
          })),
          priority: 'High',
          notes: 'Prioritize flagship brunch croissant delivery by 07:30.',
          status: 'In Execution',
        },
        {
          tenantId: tenant1._id,
          branchId: branchesT1[0]?._id,
          planCode: 'PLN-2026-PM1',
          title: 'Evening Dinner Sauces & Cold Brew Prep',
          planDate: todayStr,
          shift: 'Afternoon',
          department: 'Central Hot Prep',
          assignedLead: 'Marcus Chen',
          items: recipes.slice(2, 4).map(r => ({
            recipeId: String(r._id),
            recipeCode: r.recipeCode,
            productName: r.outputItemName,
            targetBatches: 1,
            targetQty: r.yieldQty,
            unit: r.yieldUnit,
          })),
          priority: 'Normal',
          notes: 'Standard commissary replenishment before 17:00 dinner service.',
          status: 'Scheduled',
        },
      ]);
    }

    // 14. LEAVE MANAGEMENT SEED DATA
    const employeesT1 = await this.empModel.find({ tenantId: tenant1._id }).exec();
    let leaveTypes = await this.leaveTypeModel.find({ tenantId: tenant1._id }).exec();
    if (leaveTypes.length === 0) {
      leaveTypes = await this.leaveTypeModel.create([
        {
          tenantId: tenant1._id,
          name: 'Annual Leave',
          code: 'AL',
          annualAllowanceDays: 18,
          paidLeave: true,
          accrualRatePerMonth: 1.5,
          carryForwardMaxDays: 10,
          requiresDocument: false,
          minNoticeDays: 3,
          colorHex: '#059669',
          description: 'Earned annual vacation leave accrued monthly per Nepal Labor Act.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Sick Leave',
          code: 'SL',
          annualAllowanceDays: 12,
          paidLeave: true,
          accrualRatePerMonth: 1,
          carryForwardMaxDays: 6,
          requiresDocument: true,
          minNoticeDays: 0,
          colorHex: '#D97706',
          description:
            'Medical recovery leave; doctor certificate required for 3+ consecutive days.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Casual & Personal Leave',
          code: 'CL',
          annualAllowanceDays: 6,
          paidLeave: true,
          accrualRatePerMonth: 0.5,
          carryForwardMaxDays: 0,
          requiresDocument: false,
          minNoticeDays: 1,
          colorHex: '#2563EB',
          description: 'Short-notice personal errands and urgent household leave.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Festival & Mourning Leave',
          code: 'FML',
          annualAllowanceDays: 13,
          paidLeave: true,
          accrualRatePerMonth: 0,
          carryForwardMaxDays: 0,
          requiresDocument: false,
          minNoticeDays: 2,
          colorHex: '#7C3AED',
          description: 'Cultural observance and statutory mourning allowance.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Unpaid Leave (LWP)',
          code: 'UL',
          annualAllowanceDays: 30,
          paidLeave: false,
          accrualRatePerMonth: 0,
          carryForwardMaxDays: 0,
          requiresDocument: false,
          minNoticeDays: 5,
          colorHex: '#64748B',
          description: 'Approved leave without pay; prorated automatically during payroll runs.',
          isActive: true,
        },
      ]);
    }

    if ((await this.leavePolicyModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0) {
      await this.leavePolicyModel.create([
        {
          tenantId: tenant1._id,
          name: 'Standard Full-Time Hospitality Policy',
          policyCode: 'LP-FT-2026',
          appliesToEmploymentTypes: 'Full-Time',
          carryForwardEnabled: true,
          maxCarryForwardDays: 10,
          encashmentAllowed: true,
          probationEligibleDays: 90,
          approvalLevels: 1,
          sandwichRuleEnabled: false,
          autoApproveWithinDays: 0,
          notes:
            'Up to 10 days unused Annual Leave may carry forward or be encashed at fiscal year close.',
          isDefault: true,
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Part-Time & Shift Courier Policy',
          policyCode: 'LP-PT-2026',
          appliesToEmploymentTypes: 'Part-Time, Seasonal',
          carryForwardEnabled: false,
          maxCarryForwardDays: 0,
          encashmentAllowed: false,
          probationEligibleDays: 30,
          approvalLevels: 1,
          sandwichRuleEnabled: false,
          autoApproveWithinDays: 0,
          notes: 'Pro-rata sick and casual leave based on scheduled shifts.',
          isDefault: false,
          isActive: true,
        },
      ]);
    }

    if ((await this.leaveHolidayModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0) {
      await this.leaveHolidayModel.create([
        {
          tenantId: tenant1._id,
          name: 'International Workers Day',
          date: '2026-05-01',
          holidayType: 'Public Holiday',
          isPaid: true,
          recurringAnnual: true,
          description: 'Statutory paid holiday across all venues.',
        },
        {
          tenantId: tenant1._id,
          name: 'Dashain Festival Break',
          date: '2026-10-19',
          endDate: '2026-10-22',
          holidayType: 'Festival',
          isPaid: true,
          recurringAnnual: true,
          description: 'Reduced skeleton kitchen shift schedule with holiday double-time.',
        },
        {
          tenantId: tenant1._id,
          name: 'Tihar Deepawali Celebration',
          date: '2026-11-08',
          endDate: '2026-11-10',
          holidayType: 'Festival',
          isPaid: true,
          recurringAnnual: true,
          description: 'Festival of lights hospitality holiday.',
        },
        {
          tenantId: tenant1._id,
          name: 'Christmas Day Brunch Special',
          date: '2026-12-25',
          holidayType: 'Company Off',
          isPaid: true,
          recurringAnnual: true,
          description: 'Rotational holiday credit granted for brunch staff.',
        },
        {
          tenantId: tenant1._id,
          name: 'Year-End Inventory & Deep Clean Day',
          date: '2026-12-31',
          holidayType: 'Optional',
          isPaid: true,
          recurringAnnual: false,
          description: 'Non-service staff optional off after morning stock count.',
        },
      ]);
    }

    // Backfill employee fields + LeaveBalances
    const existingLeaves = await this.leaveModel.find({ tenantId: tenant1._id }).exec();
    for (const lr of existingLeaves) {
      if (!lr.employeeId) {
        const matchedEmp = employeesT1.find(e => e.fullName === lr.employeeName);
        if (matchedEmp) {
          lr.employeeId = String(matchedEmp._id);
          lr.employeeCode = matchedEmp.employeeCode;
          lr.departmentName = matchedEmp.departmentName;
          await lr.save();
        }
      }
    }

    if (
      (await this.leaveBalanceModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      employeesT1.length > 0 &&
      leaveTypes.length > 0
    ) {
      const balanceDocs: Array<Record<string, unknown>> = [];
      for (const emp of employeesT1) {
        for (const lt of leaveTypes.slice(0, 3)) {
          const used = existingLeaves
            .filter(
              r =>
                (r.employeeId === String(emp._id) || r.employeeName === emp.fullName) &&
                r.leaveType === lt.name &&
                r.status === 'Approved'
            )
            .reduce((s, r) => s + r.daysCount, 0);
          const pending = existingLeaves
            .filter(
              r =>
                (r.employeeId === String(emp._id) || r.employeeName === emp.fullName) &&
                r.leaveType === lt.name &&
                r.status === 'Pending'
            )
            .reduce((s, r) => s + r.daysCount, 0);
          const carried = lt.code === 'AL' ? 2 : 0;
          const alloc = lt.annualAllowanceDays;
          balanceDocs.push({
            tenantId: tenant1._id,
            employeeId: String(emp._id),
            employeeName: emp.fullName,
            employeeCode: emp.employeeCode,
            departmentName: emp.departmentName,
            leaveTypeId: String(lt._id),
            leaveTypeName: lt.name,
            leaveTypeCode: lt.code,
            year: 2026,
            allocatedDays: alloc,
            carriedForwardDays: carried,
            usedDays: used,
            pendingDays: pending,
            remainingDays: Math.max(0, alloc + carried - used - pending),
          });
        }
      }
      await this.leaveBalanceModel.create(balanceDocs);
    }

    // 15. PAYROLL MANAGEMENT SEED DATA
    let salaryStructures = await this.salaryStructureModel.find({ tenantId: tenant1._id }).exec();
    if (salaryStructures.length === 0) {
      salaryStructures = await this.salaryStructureModel.create([
        {
          tenantId: tenant1._id,
          name: 'Management & Salaried Tier',
          code: 'SS-MGMT',
          employmentType: 'Full-Time',
          payFrequency: 'Monthly',
          basicPercent: 60,
          hraPercent: 25,
          allowanceFixed: 4500,
          overtimeHourlyRate: 450,
          providentFundPercent: 10,
          socialSecurityPercent: 1,
          taxRatePercent: 8,
          latePenaltyPerDay: 0,
          description: 'Executive chefs, venue managers, and salaried administrative leads.',
          isDefault: false,
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Standard Culinary & FOH Structure',
          code: 'SS-STD',
          employmentType: 'Full-Time',
          payFrequency: 'Monthly',
          basicPercent: 60,
          hraPercent: 20,
          allowanceFixed: 2500,
          overtimeHourlyRate: 300,
          providentFundPercent: 10,
          socialSecurityPercent: 1,
          taxRatePercent: 4,
          latePenaltyPerDay: 250,
          description: 'Standard structure with meal/housing allowance, SSF, and PF contribution.',
          isDefault: true,
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Part-Time & Dispatch Courier Tier',
          code: 'SS-PT',
          employmentType: 'Part-Time',
          payFrequency: 'Bi-Weekly',
          basicPercent: 80,
          hraPercent: 10,
          allowanceFixed: 1000,
          overtimeHourlyRate: 240,
          providentFundPercent: 0,
          socialSecurityPercent: 1,
          taxRatePercent: 1,
          latePenaltyPerDay: 150,
          description: 'Shift-based riders and part-time floor assistants.',
          isDefault: false,
          isActive: true,
        },
      ]);
    }

    // Backfill employee salary structure & extended profile data
    const mgmtStruct = salaryStructures.find(s => s.code === 'SS-MGMT') ?? salaryStructures[0];
    const stdStruct = salaryStructures.find(s => s.code === 'SS-STD') ?? salaryStructures[0];
    const ptStruct = salaryStructures.find(s => s.code === 'SS-PT') ?? stdStruct;

    for (let i = 0; i < employeesT1.length; i++) {
      const emp = employeesT1[i]!;
      let changed = false;
      if (!emp.salaryStructureId && stdStruct) {
        const chosen =
          emp.employmentType === 'Part-Time'
            ? ptStruct
            : emp.baseMonthlySalary >= 6000
              ? mgmtStruct
              : stdStruct;
        if (chosen) {
          emp.salaryStructureId = String(chosen._id);
          emp.salaryStructureName = chosen.name;
          changed = true;
        }
      }
      if (!emp.bankName) {
        emp.bankName = i % 2 === 0 ? 'Nabil Bank Ltd.' : 'Global IME Bank';
        emp.bankAccountLast4 = String(4100 + i * 37);
        emp.taxIdPan = `3049812${10 + i}`;
        emp.managerName = emp.employeeCode === 'EMP-1001' ? 'Board of Directors' : 'Elena Vance';
        emp.emergencyContactName = `Family Contact (${emp.fullName.split(' ')[0]})`;
        emp.emergencyContactPhone = '+977 9801-5520' + String(10 + i);
        emp.address = 'Kathmandu Hospitality District, Ward 3';
        changed = true;
      }
      if (changed) await emp.save();
    }

    let payPeriods = await this.payrollPeriodModel.find({ tenantId: tenant1._id }).exec();
    if (payPeriods.length === 0) {
      payPeriods = await this.payrollPeriodModel.create([
        {
          tenantId: tenant1._id,
          periodCode: 'PP-2026-11B',
          name: 'Nov 2026 — Cycle 2',
          frequency: 'Bi-Weekly',
          startDate: '2026-11-16',
          endDate: '2026-11-30',
          payDate: '2026-12-01',
          workingDays: 13,
          status: 'Closed',
        },
        {
          tenantId: tenant1._id,
          periodCode: 'PP-2026-12A',
          name: 'Dec 2026 — Cycle 1',
          frequency: 'Bi-Weekly',
          startDate: '2026-12-01',
          endDate: '2026-12-15',
          payDate: '2026-12-16',
          workingDays: 13,
          status: 'Open',
        },
        {
          tenantId: tenant1._id,
          periodCode: 'PP-2026-12M',
          name: 'Dec 2026 — Monthly Closing',
          frequency: 'Monthly',
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          payDate: '2027-01-02',
          workingDays: 26,
          status: 'Open',
        },
      ]);
    }

    const novPeriod = payPeriods.find(p => p.periodCode === 'PP-2026-11B') ?? payPeriods[0];
    let batchRuns = await this.payrollBatchRunModel.find({ tenantId: tenant1._id }).exec();
    const existingSlips = await this.payrollModel.find({ tenantId: tenant1._id }).exec();

    if (batchRuns.length === 0 && existingSlips.length > 0) {
      const totalGross = existingSlips.reduce(
        (s, p) => s + (p.grossPay || p.basePay + p.overtimeAndTips),
        0
      );
      const totalDeductions = existingSlips.reduce((s, p) => s + (p.deductions || 0), 0);
      const totalNet = existingSlips.reduce((s, p) => s + p.netPay, 0);
      const paidCount = existingSlips.filter(p => p.status === 'Paid').length;

      const createdRun = await this.payrollBatchRunModel.create({
        tenantId: tenant1._id,
        runNumber: 'PRUN-2026-11B',
        periodId: novPeriod ? String(novPeriod._id) : '',
        periodLabel: 'Nov 2026 — Cycle 2',
        payDate: '2026-12-01',
        departmentFilter: 'All Departments',
        employeeCount: existingSlips.length,
        totalGross: Number(totalGross.toFixed(2)),
        totalDeductions: Number(totalDeductions.toFixed(2)),
        totalNet: Number(totalNet.toFixed(2)),
        paidCount,
        status:
          paidCount === existingSlips.length
            ? 'Completed'
            : paidCount > 0
              ? 'Partially Paid'
              : 'Approved',
        executedBy: 'Elena Vance',
        notes: 'Year-end November second cycle settlement.',
      });
      batchRuns = [createdRun];

      for (const slip of existingSlips) {
        const matchedEmp = employeesT1.find(
          e => e.employeeCode === slip.employeeCode || e.fullName === slip.employeeName
        );
        slip.batchRunId = String(createdRun._id);
        slip.runNumber = createdRun.runNumber;
        slip.periodId = novPeriod ? String(novPeriod._id) : '';
        if (matchedEmp) slip.employeeId = String(matchedEmp._id);
        slip.salaryStructureName =
          matchedEmp?.salaryStructureName || 'Standard Culinary & FOH Structure';
        slip.basicPay = slip.basicPay || Number((slip.basePay * 0.65).toFixed(2));
        slip.allowances = slip.allowances || Number((slip.basePay * 0.35).toFixed(2));
        slip.grossPay = slip.grossPay || Number((slip.basePay + slip.overtimeAndTips).toFixed(2));
        slip.taxDeduction = slip.taxDeduction || Number((slip.deductions * 0.4).toFixed(2));
        slip.pfDeduction = slip.pfDeduction || Number((slip.deductions * 0.6).toFixed(2));
        slip.paymentMethod = slip.paymentMethod || 'Bank Transfer';
        if (slip.status === 'Paid' && !slip.paymentReference) {
          slip.paymentReference = `NEFT-${slip.employeeCode || 'EMP'}-11B`;
          slip.paidBy = 'Elena Vance';
        }
        await slip.save();
      }
    }

    if ((await this.payrollPaymentModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0) {
      const paidSlips = existingSlips.filter(s => s.status === 'Paid');
      if (paidSlips.length > 0) {
        await this.payrollPaymentModel.create(
          paidSlips.map((s, idx) => ({
            tenantId: tenant1._id,
            paymentNumber: `PAYOUT-2026-${String(idx + 1).padStart(4, '0')}`,
            payrollSlipId: String(s._id),
            batchRunId: s.batchRunId || (batchRuns[0] ? String(batchRuns[0]._id) : ''),
            runNumber: s.runNumber || 'PRUN-2026-11B',
            periodLabel: s.periodLabel,
            employeeName: s.employeeName,
            employeeCode: s.employeeCode,
            amount: s.netPay,
            paymentMethod: s.paymentMethod || 'Bank Transfer',
            paymentReference: s.paymentReference || `NEFT-${s.employeeCode}-11B`,
            bankAccountHint: 'Nabil Bank ****4100',
            paidBy: 'Elena Vance',
            paidAt: s.paidAt ?? new Date(),
            status: 'Settled' as const,
          }))
        );
      }
    }

    // 16. HR MANAGEMENT SEED DATA (BENEFITS, GOALS, PERFORMANCE REVIEWS, POLICIES)
    if ((await this.hrBenefitModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0) {
      const allEmpIds = employeesT1.map(e => String(e._id));
      const ftEmpIds = employeesT1
        .filter(e => e.employmentType === 'Full-Time')
        .map(e => String(e._id));
      await this.hrBenefitModel.create([
        {
          tenantId: tenant1._id,
          name: 'Comprehensive Health & Accident Insurance',
          code: 'BEN-MED',
          category: 'Health & Medical',
          provider: 'Himalayan General Insurance',
          employerContribution: 1800,
          employeeContribution: 450,
          frequency: 'Monthly',
          eligibility: 'All Full-Time Staff after 90 days',
          description: 'Hospitalization, OPD consultations, and kitchen accident medical coverage.',
          enrolledEmployeeIds: ftEmpIds,
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Provident Fund & SSF Retirement Match',
          code: 'BEN-PF',
          category: 'Retirement & PF',
          provider: 'Social Security Fund Nepal',
          employerContribution: 2500,
          employeeContribution: 2500,
          frequency: 'Monthly',
          eligibility: 'Permanent & Salaried Staff',
          description: '10% matched retirement contribution deposited monthly.',
          enrolledEmployeeIds: ftEmpIds,
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Complimentary Shift Meals & Barista Allowance',
          code: 'BEN-MEAL',
          category: 'Meal & Hospitality',
          provider: 'In-House Commissary',
          employerContribution: 3200,
          employeeContribution: 0,
          frequency: 'Monthly',
          eligibility: 'All Active Staff',
          description: 'Two hot staff meals and specialty coffee beverages per worked shift.',
          enrolledEmployeeIds: allEmpIds,
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Late-Night Safe Commute Allowance',
          code: 'BEN-TRN',
          category: 'Transport & Housing',
          provider: 'Fleet Stipend',
          employerContribution: 1500,
          employeeContribution: 0,
          frequency: 'Monthly',
          eligibility: 'Evening & Closing Shifts',
          description: 'Safe ride-share reimbursement for shifts ending past 22:00.',
          enrolledEmployeeIds: employeesT1.slice(3).map(e => String(e._id)),
          isActive: true,
        },
      ]);
    }

    if (
      (await this.hrGoalModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      employeesT1.length > 0
    ) {
      await this.hrGoalModel.create([
        {
          tenantId: tenant1._id,
          employeeId: String(employeesT1[0]!._id),
          employeeName: employeesT1[0]!.fullName,
          employeeCode: employeesT1[0]!.employeeCode,
          departmentName: employeesT1[0]!.departmentName,
          title: 'Achieve 96% Guest Satisfaction Score Across Flagship Dining',
          category: 'Service Quality',
          metricTarget: '96% Positive Guest Feedback',
          currentValue: 92,
          targetValue: 96,
          unit: '%',
          progressPct: 88,
          dueDate: '2026-12-31',
          weightPct: 40,
          status: 'On Track',
          notes: 'Weekly table-touch audits and floor coach training underway.',
        },
        {
          tenantId: tenant1._id,
          employeeId: String(employeesT1[1]?._id ?? employeesT1[0]!._id),
          employeeName: employeesT1[1]?.fullName ?? employeesT1[0]!.fullName,
          employeeCode: employeesT1[1]?.employeeCode ?? employeesT1[0]!.employeeCode,
          departmentName: employeesT1[1]?.departmentName ?? 'Culinary & Hot Line',
          title: 'Reduce Hot-Line Food Waste Below 3.0% COGS',
          category: 'Cost & Waste',
          metricTarget: '< 3.0% Food Waste Rate',
          currentValue: 3.4,
          targetValue: 3.0,
          unit: '% waste',
          progressPct: 76,
          dueDate: '2026-12-28',
          weightPct: 35,
          status: 'On Track',
          notes: 'Daily batch yield logs synchronized with Inventory Batch Expiry.',
        },
        {
          tenantId: tenant1._id,
          employeeId: String(employeesT1[2]?._id ?? employeesT1[0]!._id),
          employeeName: employeesT1[2]?.fullName ?? employeesT1[0]!.fullName,
          employeeCode: employeesT1[2]?.employeeCode ?? employeesT1[0]!.employeeCode,
          departmentName: employeesT1[2]?.departmentName ?? 'Bakery & Pastry Lab',
          title: 'Zero Morning Croissant & Sourdough Stockouts Before 11:00',
          category: 'Culinary & Kitchen',
          metricTarget: '30 Consecutive Zero-Stockout Mornings',
          currentValue: 26,
          targetValue: 30,
          unit: 'days',
          progressPct: 87,
          dueDate: '2026-12-20',
          weightPct: 30,
          status: 'On Track',
          notes: 'Production Simulator helps right-size 04:30 bake batches.',
        },
        {
          tenantId: tenant1._id,
          employeeId: String(employeesT1[4]?._id ?? employeesT1[0]!._id),
          employeeName: employeesT1[4]?.fullName ?? employeesT1[0]!.fullName,
          employeeCode: employeesT1[4]?.employeeCode ?? employeesT1[0]!.employeeCode,
          departmentName: employeesT1[4]?.departmentName ?? 'Front of House Service',
          title: 'Enroll 150 Repeat Guests Into Loyalty & Retail Gift Program',
          category: 'Revenue & Upsell',
          metricTarget: '150 Enrolled Loyalty Members',
          currentValue: 94,
          targetValue: 150,
          unit: 'guests',
          progressPct: 63,
          dueDate: '2026-12-31',
          weightPct: 25,
          status: 'At Risk',
          notes: 'Add QR table tent prompt during dinner settlement.',
        },
      ]);
    }

    if (
      (await this.hrReviewModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      employeesT1.length > 0
    ) {
      await this.hrReviewModel.create([
        {
          tenantId: tenant1._id,
          employeeId: String(employeesT1[1]?._id ?? employeesT1[0]!._id),
          employeeName: employeesT1[1]?.fullName ?? 'Marcus Chen',
          employeeCode: employeesT1[1]?.employeeCode ?? 'EMP-1002',
          departmentName: employeesT1[1]?.departmentName ?? 'Culinary & Hot Line',
          reviewerName: 'Elena Vance',
          reviewPeriod: 'Q4 2026',
          reviewType: 'Quarterly',
          rating: 4.8,
          kpiScore: 94,
          strengths:
            'Exceptional pass discipline during peak weekend dinner rushes; mentored two line cooks.',
          improvements:
            'Standardize prep sheet handoff notes for afternoon commissary transitions.',
          goalsSummary: 'On track on COGS waste reduction and menu seasonal engineering.',
          recommendation: 'Merit Raise',
          status: 'Acknowledged',
        },
        {
          tenantId: tenant1._id,
          employeeId: String(employeesT1[2]?._id ?? employeesT1[0]!._id),
          employeeName: employeesT1[2]?.fullName ?? 'Claire Moreau',
          employeeCode: employeesT1[2]?.employeeCode ?? 'EMP-1003',
          departmentName: employeesT1[2]?.departmentName ?? 'Bakery & Pastry Lab',
          reviewerName: 'Elena Vance',
          reviewPeriod: 'Q4 2026',
          reviewType: 'Quarterly',
          rating: 4.6,
          kpiScore: 91,
          strengths: 'Consistent lamination quality across 27-layer viennoiserie batches.',
          improvements: 'Cross-train one apprentice baker for weekend early-morning redundancy.',
          goalsSummary: 'Strong morning stock availability and recipe BOM precision.',
          recommendation: 'Retain',
          status: 'Submitted',
        },
        {
          tenantId: tenant1._id,
          employeeId: String(employeesT1[4]?._id ?? employeesT1[0]!._id),
          employeeName: employeesT1[4]?.fullName ?? 'Hannah Kim',
          employeeCode: employeesT1[4]?.employeeCode ?? 'EMP-1005',
          departmentName: employeesT1[4]?.departmentName ?? 'Front of House Service',
          reviewerName: 'Elena Vance',
          reviewPeriod: 'Q4 2026',
          reviewType: 'Probation',
          rating: 4.3,
          kpiScore: 86,
          strengths: 'Zero POS cash drawer discrepancies and fast IRD billing turnaround.',
          improvements: 'Continue increasing retail bundle upsell mentions at counter checkout.',
          goalsSummary: '63% progress toward Q4 loyalty enrollment goal.',
          recommendation: 'Retain',
          status: 'Submitted',
        },
      ]);
    }

    if ((await this.hrPolicyModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0) {
      const ackSubset = employeesT1.slice(0, 4).map(e => String(e._id));
      await this.hrPolicyModel.create([
        {
          tenantId: tenant1._id,
          title: 'Hospitality Code of Conduct & Guest Courtesy',
          policyCode: 'POL-HR-001',
          category: 'Code of Conduct',
          version: '2.1',
          effectiveDate: '2026-01-01',
          mandatoryAck: true,
          summary:
            'Standards for respectful workplace behavior, guest etiquette, conflict resolution, and zero harassment.',
          content:
            'All RestroOS venue team members uphold mutual respect across kitchen, floor, bar, and dispatch teams. Any guest escalation must be calmly routed to the Shift Manager or General Manager.',
          acknowledgedByEmployeeIds: employeesT1.map(e => String(e._id)),
          status: 'Active',
        },
        {
          tenantId: tenant1._id,
          title: 'HACCP Food Safety, Cold-Chain & Kitchen Hygiene',
          policyCode: 'POL-OPS-004',
          category: 'Food Safety & Hygiene',
          version: '1.4',
          effectiveDate: '2026-03-15',
          mandatoryAck: true,
          summary:
            'Mandatory handwashing intervals, batch FIFO labeling, allergen cross-contact prevention, and chiller logs.',
          content:
            'Walk-in chillers must remain 2°C–4°C. Every prepared commissary batch must carry an expiry tag synchronized with Inventory Batch Tracking.',
          acknowledgedByEmployeeIds: ackSubset,
          status: 'Active',
        },
        {
          tenantId: tenant1._id,
          title: 'Service Charge Distribution, Tips & Fair Scheduling',
          policyCode: 'POL-COMP-002',
          category: 'Compensation & Tips',
          version: '1.2',
          effectiveDate: '2026-07-01',
          mandatoryAck: true,
          summary:
            'Transparent point-based pool distribution of tips and service charges across FOH and culinary support.',
          content:
            'Collected card tips and service charge pools are settled per pay period and itemized transparently on each employee payslip.',
          acknowledgedByEmployeeIds: ackSubset,
          status: 'Active',
        },
        {
          tenantId: tenant1._id,
          title: 'POS Security, IRD Billing & Guest Privacy Policy',
          policyCode: 'POL-SEC-003',
          category: 'Data Privacy',
          version: '1.0',
          effectiveDate: '2026-09-01',
          mandatoryAck: true,
          summary:
            'Protection of guest PAN details, payment references, and mandatory IRD invoice issuance on every completed sale.',
          content:
            'Staff must never share POS credentials or export customer contact lists outside authorized RestroOS workflows.',
          acknowledgedByEmployeeIds: employeesT1.slice(0, 3).map(e => String(e._id)),
          status: 'Active',
        },
      ]);
    }

    // 17. SYNC NEW RBAC PERMISSIONS ON EXISTING ROLES
    const allRoles = await this.roleModel.find().exec();
    for (const r of allRoles) {
      let dirty = false;
      const perms = new Set(r.permissions || []);
      if (r.key === RoleKey.SUPER_ADMIN) {
        for (const p of ALL_PERMISSIONS) {
          if (!perms.has(p)) {
            perms.add(p);
            dirty = true;
          }
        }
      } else if (r.key === RoleKey.TENANT_OWNER || r.key === RoleKey.HR_PAYROLL) {
        if (!perms.has('attendance:read')) {
          perms.add('attendance:read');
          dirty = true;
        }
        if (!perms.has('attendance:write')) {
          perms.add('attendance:write');
          dirty = true;
        }
      } else if (r.key === RoleKey.GENERAL_MANAGER) {
        if (!perms.has('attendance:read')) {
          perms.add('attendance:read');
          dirty = true;
        }
      }
      if (dirty) {
        r.permissions = Array.from(perms);
        await r.save();
      }
    }

    // 18. BACKFILL FLOOR PLAN COORDINATES & TABLE SETTINGS
    const allTablesT1 = await this.tableModel
      .find({ tenantId: tenant1._id })
      .sort({ tableNumber: 1 })
      .exec();
    const layoutCoords: Record<
      string,
      {
        posX: number;
        posY: number;
        width: number;
        height: number;
        floorName: string;
        isVip?: boolean;
        serverName?: string;
      }
    > = {
      'T-01': {
        posX: 48,
        posY: 48,
        width: 108,
        height: 108,
        floorName: 'Ground Floor',
        serverName: 'Hannah Kim',
      },
      'T-02': {
        posX: 200,
        posY: 48,
        width: 112,
        height: 112,
        floorName: 'Ground Floor',
        serverName: 'Hannah Kim',
      },
      'T-03': {
        posX: 356,
        posY: 48,
        width: 112,
        height: 112,
        floorName: 'Ground Floor',
        serverName: 'Elena Vance',
      },
      'T-04': {
        posX: 520,
        posY: 48,
        width: 168,
        height: 112,
        floorName: 'Ground Floor',
        serverName: 'Elena Vance',
      },
      'B-01': {
        posX: 48,
        posY: 216,
        width: 104,
        height: 104,
        floorName: 'Ground Floor',
        serverName: 'Julian Ross',
      },
      'P-01': {
        posX: 210,
        posY: 216,
        width: 112,
        height: 112,
        floorName: 'Garden & Terrace',
        serverName: 'Hannah Kim',
      },
      'VIP-1': {
        posX: 380,
        posY: 210,
        width: 196,
        height: 120,
        floorName: 'Ground Floor',
        isVip: true,
        serverName: 'Elena Vance',
      },
      'C-01': {
        posX: 60,
        posY: 60,
        width: 108,
        height: 108,
        floorName: 'Ground Floor',
        serverName: 'Claire Moreau',
      },
      'SKY-1': {
        posX: 80,
        posY: 80,
        width: 128,
        height: 112,
        floorName: 'Rooftop & Lounge',
        isVip: true,
        serverName: 'Julian Ross',
      },
    };

    for (let idx = 0; idx < allTablesT1.length; idx++) {
      const tbl = allTablesT1[idx]!;
      const preset = layoutCoords[tbl.tableNumber];
      let dirty = false;
      if (!tbl.floorName) {
        tbl.floorName = preset?.floorName ?? 'Ground Floor';
        dirty = true;
      }
      if (tbl.posX === undefined || tbl.posX === 80) {
        tbl.posX = preset?.posX ?? 48 + (idx % 4) * 168;
        dirty = true;
      }
      if (tbl.posY === undefined || tbl.posY === 80) {
        tbl.posY = preset?.posY ?? 48 + Math.floor(idx / 4) * 144;
        dirty = true;
      }
      if (!tbl.width) {
        tbl.width = preset?.width ?? (tbl.shape === 'rect' ? 160 : 112);
        dirty = true;
      }
      if (!tbl.height) {
        tbl.height = preset?.height ?? 108;
        dirty = true;
      }
      if (preset?.isVip && !tbl.isVip) {
        tbl.isVip = true;
        dirty = true;
      }
      if (preset?.serverName && !tbl.serverName) {
        tbl.serverName = preset.serverName;
        dirty = true;
      }
      if (!tbl.maxCapacity) {
        tbl.maxCapacity = tbl.seats + 2;
        dirty = true;
      }
      if (dirty) await tbl.save();
    }

    if ((await this.tableSettingsModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0) {
      await this.tableSettingsModel.create({
        tenantId: tenant1._id,
        defaultTurnMinutes: 90,
        reservationGraceMinutes: 15,
        autoCleaningMinutes: 10,
        gridSnapPx: 16,
        enableOnlineFloorBooking: true,
        allowTableMerge: true,
        autoReserveFromBooking: true,
        defaultMaxPartySize: 20,
        floors: ['Ground Floor', 'Garden & Terrace', 'Rooftop & Lounge'],
        zones: [
          'Main Dining',
          'Bar Counter',
          'Garden Patio',
          'Private Lounge',
          'Cafe Counter',
          'Rooftop Deck',
        ],
      });
    }

    // 19. BACKFILL & ENRICH RESERVATIONS FOR CALENDAR / DETAIL VIEWS
    const todayStr = new Date().toISOString().slice(0, 10);
    const tomorrowDate = new Date();
    tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
    const tomorrowStr = tomorrowDate.toISOString().slice(0, 10);
    const nextDayDate = new Date();
    nextDayDate.setUTCDate(nextDayDate.getUTCDate() + 2);
    const nextDayStr = nextDayDate.toISOString().slice(0, 10);

    const t1Branches = await this.branchModel.find({ tenantId: tenant1._id }).exec();
    const flagshipBranch = t1Branches.find(b => b.isFlagship) ?? t1Branches[0];
    const existingRes = await this.resModel.find({ tenantId: tenant1._id }).exec();
    for (let idx = 0; idx < existingRes.length; idx++) {
      const r = existingRes[idx]!;
      let dirty = false;
      if (!r.reservationCode) {
        r.reservationCode = `RES-${10400 + idx}`;
        dirty = true;
      }
      if (!r.reservationDate) {
        r.reservationDate = r.reservationTime.slice(0, 10);
        dirty = true;
      }
      if (!r.channel) {
        r.channel = idx === 0 ? 'VIP Concierge' : idx === 1 ? 'Website' : 'Google Reserve';
        dirty = true;
      }
      if (!r.occasion && r.notes.toLowerCase().includes('anniversary')) {
        r.occasion = 'Anniversary';
        dirty = true;
      }
      if (!r.depositStatus) {
        r.depositStatus = r.partySize >= 6 ? 'Paid' : 'None';
        r.depositAmount = r.partySize >= 6 ? 1500 : 0;
        dirty = true;
      }
      if (!r.zone && r.tableNumber) {
        const matchedTbl = allTablesT1.find(t => t.tableNumber === r.tableNumber);
        if (matchedTbl) {
          r.zone = matchedTbl.zone;
          r.tableId = String(matchedTbl._id);
          dirty = true;
        }
      }
      if (dirty) await r.save();
    }

    if (existingRes.length <= 3 && flagshipBranch) {
      await this.resModel.create([
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch._id,
          reservationCode: 'RES-10410',
          guestName: 'Rohan Adhikari',
          guestPhone: '+977 9841-228190',
          guestEmail: 'rohan.adhikari@himalayacapital.np',
          partySize: 4,
          reservationDate: todayStr,
          reservationTime: `${todayStr} 19:00`,
          durationMinutes: 90,
          channel: 'Website',
          occasion: 'Business Dinner',
          dietaryNotes: 'No peanuts',
          depositAmount: 1000,
          depositStatus: 'Paid',
          tableNumber: 'T-02',
          zone: 'Main Dining',
          assignedServer: 'Hannah Kim',
          notes: 'Quiet corner table requested',
          status: 'Confirmed',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch._id,
          reservationCode: 'RES-10411',
          guestName: 'Ananya Sharma',
          guestPhone: '+977 9851-093412',
          guestEmail: 'ananya@designatelier.com',
          partySize: 8,
          reservationDate: todayStr,
          reservationTime: `${todayStr} 20:30`,
          durationMinutes: 120,
          channel: 'VIP Concierge',
          occasion: 'Birthday Celebration',
          dietaryNotes: 'Vegan tasting for 2 guests',
          depositAmount: 2500,
          depositStatus: 'Paid',
          tableNumber: 'VIP-1',
          zone: 'Private Lounge',
          assignedServer: 'Elena Vance',
          notes: 'Pre-ordered custom chocolate celebration cake',
          status: 'Confirmed',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch._id,
          reservationCode: 'RES-10412',
          guestName: 'Liam & Chloe Bennett',
          guestPhone: '+1 (415) 890-7741',
          guestEmail: 'chloe.b@pacificstudio.io',
          partySize: 2,
          reservationDate: tomorrowStr,
          reservationTime: `${tomorrowStr} 18:45`,
          durationMinutes: 90,
          channel: 'Google Reserve',
          occasion: 'Date Night',
          dietaryNotes: 'Shellfish allergy',
          depositAmount: 0,
          depositStatus: 'None',
          tableNumber: 'T-01',
          zone: 'Main Dining',
          assignedServer: 'Hannah Kim',
          notes: 'Prefers sommelier pairing recommendations',
          status: 'Confirmed',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch._id,
          reservationCode: 'RES-10413',
          guestName: 'Everest Founders Roundtable',
          guestPhone: '+977 9801-445512',
          guestEmail: 'ops@everestfounders.org',
          partySize: 6,
          reservationDate: nextDayStr,
          reservationTime: `${nextDayStr} 13:00`,
          durationMinutes: 120,
          channel: 'Phone',
          occasion: 'Executive Luncheon',
          dietaryNotes: 'Vegetarian options needed',
          depositAmount: 2000,
          depositStatus: 'Pending',
          tableNumber: 'T-04',
          zone: 'Main Dining',
          assignedServer: 'Elena Vance',
          notes: 'Separate AV-quiet dining section',
          status: 'Pending',
        },
      ]);
    }

    // 20. ATTENDANCE MANAGEMENT SEED DATA
    let attShifts = await this.attShiftModel.find({ tenantId: tenant1._id }).exec();
    if (attShifts.length === 0) {
      attShifts = await this.attShiftModel.create([
        {
          tenantId: tenant1._id,
          name: 'Early Bakery & Prep',
          code: 'SHF-EARLY',
          startTime: '05:00',
          endTime: '13:30',
          breakMinutes: 30,
          graceMinutes: 10,
          minFullDayMinutes: 480,
          overtimeAfterMinutes: 480,
          isNightShift: false,
          colorHex: '#B45309',
          description: 'Morning viennoiserie, sourdough fermentation, and commissary prep.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Standard Day Operations',
          code: 'SHF-DAY',
          startTime: '09:00',
          endTime: '17:30',
          breakMinutes: 30,
          graceMinutes: 15,
          minFullDayMinutes: 480,
          overtimeAfterMinutes: 480,
          isNightShift: false,
          colorHex: '#059669',
          description: 'General management, FOH lunch service, and retail storefront coverage.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Kitchen Split & Dinner Pass',
          code: 'SHF-SPLIT',
          startTime: '11:00',
          endTime: '20:00',
          breakMinutes: 60,
          graceMinutes: 15,
          minFullDayMinutes: 480,
          overtimeAfterMinutes: 480,
          isNightShift: false,
          colorHex: '#1D4ED8',
          description: 'Peak lunch-to-dinner culinary hot line and grill service.',
          isActive: true,
        },
        {
          tenantId: tenant1._id,
          name: 'Evening Bar & Closing',
          code: 'SHF-EVE',
          startTime: '15:00',
          endTime: '23:30',
          breakMinutes: 30,
          graceMinutes: 15,
          minFullDayMinutes: 480,
          overtimeAfterMinutes: 480,
          isNightShift: true,
          colorHex: '#7C3AED',
          description: 'Craft cocktail bar, dinner host stand, and POS settlement closeout.',
          isActive: true,
        },
      ]);
    }

    let attDevices = await this.attDeviceModel.find({ tenantId: tenant1._id }).exec();
    if (attDevices.length === 0 && t1Branches.length > 0) {
      attDevices = await this.attDeviceModel.create([
        {
          tenantId: tenant1._id,
          branchId: t1Branches[0]!._id,
          branchName: t1Branches[0]!.name,
          deviceCode: 'DEV-BIO-01',
          name: 'Flagship Staff Entrance FaceID',
          location: 'Back-of-House Staff Corridor',
          deviceType: 'Face ID Terminal',
          ipAddress: '192.168.10.21',
          firmwareVersion: 'v4.8.2',
          enrolledUsersCount: employeesT1.length,
          status: 'Online',
          lastSyncAt: new Date(),
        },
        {
          tenantId: tenant1._id,
          branchId: (t1Branches[1] ?? t1Branches[0]!)._id,
          branchName: (t1Branches[1] ?? t1Branches[0]!).name,
          deviceCode: 'DEV-FP-02',
          name: 'Harbor Bakery Fingerprint Gate',
          location: 'Commissary Bakehouse Door',
          deviceType: 'Fingerprint Scanner',
          ipAddress: '192.168.20.14',
          firmwareVersion: 'v3.5.0',
          enrolledUsersCount: Math.max(4, employeesT1.length - 1),
          status: 'Online',
          lastSyncAt: new Date(),
        },
        {
          tenantId: tenant1._id,
          branchId: (t1Branches[2] ?? t1Branches[0]!)._id,
          branchName: (t1Branches[2] ?? t1Branches[0]!).name,
          deviceCode: 'DEV-KIOSK-03',
          name: 'Skyline Bar POS Kiosk Clock',
          location: 'Rooftop Bar Terminal 1',
          deviceType: 'POS Kiosk',
          ipAddress: '192.168.30.11',
          firmwareVersion: 'v2.9.4',
          enrolledUsersCount: 5,
          status: 'Online',
          lastSyncAt: new Date(),
        },
        {
          tenantId: tenant1._id,
          branchId: t1Branches[0]!._id,
          branchName: t1Branches[0]!.name,
          deviceCode: 'DEV-GEO-04',
          name: 'Courier Mobile GPS Geofence',
          location: '50m Venue Perimeter',
          deviceType: 'Mobile Geofence',
          ipAddress: 'cloud.restroos.app',
          firmwareVersion: 'iOS/Android v5.1',
          enrolledUsersCount: 3,
          status: 'Maintenance',
          lastSyncAt: new Date(Date.now() - 1000 * 60 * 120),
        },
      ]);
    }

    if (
      (await this.attScheduleModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      employeesT1.length > 0 &&
      attShifts.length > 0
    ) {
      const schedDocs: Array<Record<string, unknown>> = [];
      const dayOffsets = [0, 1, 2];
      for (const offset of dayOffsets) {
        const d = new Date();
        d.setUTCDate(d.getUTCDate() + offset);
        const dateStr = d.toISOString().slice(0, 10);
        employeesT1.forEach((emp, idx) => {
          const shift = attShifts[idx % attShifts.length]!;
          schedDocs.push({
            tenantId: tenant1._id,
            branchId: emp.branchId,
            branchName: emp.branchName || 'Flagship',
            employeeId: String(emp._id),
            employeeName: emp.fullName,
            employeeCode: emp.employeeCode,
            departmentName: emp.departmentName,
            date: dateStr,
            shiftId: String(shift._id),
            shiftName: shift.name,
            shiftCode: shift.code,
            startTime: shift.startTime,
            endTime: shift.endTime,
            status: idx === 5 && offset === 2 ? 'Day Off' : 'Published',
            notes: idx === 2 ? 'Early bake prep coverage' : '',
          });
        });
      }
      await this.attScheduleModel.create(schedDocs);
    }

    let attRecords = await this.attRecordModel.find({ tenantId: tenant1._id }).exec();
    if (attRecords.length === 0 && employeesT1.length > 0 && attShifts.length > 0) {
      const yest = new Date();
      yest.setUTCDate(yest.getUTCDate() - 1);
      const yestStr = yest.toISOString().slice(0, 10);

      const e0 = employeesT1[0]!;
      const e1 = employeesT1[1] ?? e0;
      const e2 = employeesT1[2] ?? e0;
      const e3 = employeesT1[3] ?? e0;
      const e4 = employeesT1[4] ?? e0;
      const e5 = employeesT1[5] ?? e0;

      attRecords = await this.attRecordModel.create([
        {
          tenantId: tenant1._id,
          branchId: e0.branchId,
          branchName: e0.branchName,
          employeeId: String(e0._id),
          employeeName: e0.fullName,
          employeeCode: e0.employeeCode,
          departmentName: e0.departmentName,
          date: todayStr,
          shiftId: String(attShifts[1]?._id || attShifts[0]!._id),
          shiftName: 'Standard Day Operations',
          scheduledStart: '09:00',
          scheduledEnd: '17:30',
          clockInTime: '08:54',
          clockOutTime: '',
          breakMinutes: 30,
          workedMinutes: 360,
          overtimeMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          isLive: true,
          currentState: 'Clocked In',
          source: 'Face ID',
          status: 'Present',
          notes: 'Morning floor inspection completed',
        },
        {
          tenantId: tenant1._id,
          branchId: e1.branchId,
          branchName: e1.branchName,
          employeeId: String(e1._id),
          employeeName: e1.fullName,
          employeeCode: e1.employeeCode,
          departmentName: e1.departmentName,
          date: todayStr,
          shiftId: String(attShifts[2]?._id || attShifts[0]!._id),
          shiftName: 'Kitchen Split & Dinner Pass',
          scheduledStart: '11:00',
          scheduledEnd: '20:00',
          clockInTime: '11:22',
          clockOutTime: '',
          breakMinutes: 30,
          workedMinutes: 250,
          overtimeMinutes: 0,
          lateMinutes: 22,
          earlyLeaveMinutes: 0,
          isLive: true,
          currentState: 'Clocked In',
          source: 'Face ID',
          status: 'Late',
          notes: 'Vendor delivery sign-off at loading bay',
        },
        {
          tenantId: tenant1._id,
          branchId: e2.branchId,
          branchName: e2.branchName,
          employeeId: String(e2._id),
          employeeName: e2.fullName,
          employeeCode: e2.employeeCode,
          departmentName: e2.departmentName,
          date: todayStr,
          shiftId: String(attShifts[0]!._id),
          shiftName: 'Early Bakery & Prep',
          scheduledStart: '05:00',
          scheduledEnd: '13:30',
          clockInTime: '04:55',
          clockOutTime: '14:45',
          breakMinutes: 30,
          workedMinutes: 560,
          overtimeMinutes: 80,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          isLive: false,
          currentState: 'Clocked Out',
          source: 'Fingerprint',
          status: 'Present',
          notes: 'Completed extra catering pastry batch',
        },
        {
          tenantId: tenant1._id,
          branchId: e3.branchId,
          branchName: e3.branchName,
          employeeId: String(e3._id),
          employeeName: e3.fullName,
          employeeCode: e3.employeeCode,
          departmentName: e3.departmentName,
          date: todayStr,
          shiftId: String(attShifts[3]?._id || attShifts[0]!._id),
          shiftName: 'Evening Bar & Closing',
          scheduledStart: '15:00',
          scheduledEnd: '23:30',
          clockInTime: '14:52',
          clockOutTime: '',
          breakMinutes: 30,
          workedMinutes: 180,
          overtimeMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          isLive: true,
          currentState: 'On Break',
          source: 'POS Kiosk',
          status: 'Present',
          notes: 'Mid-shift meal break',
        },
        {
          tenantId: tenant1._id,
          branchId: e4.branchId,
          branchName: e4.branchName,
          employeeId: String(e4._id),
          employeeName: e4.fullName,
          employeeCode: e4.employeeCode,
          departmentName: e4.departmentName,
          date: todayStr,
          shiftId: String(attShifts[3]?._id || attShifts[0]!._id),
          shiftName: 'Evening Bar & Closing',
          scheduledStart: '15:00',
          scheduledEnd: '23:30',
          clockInTime: '',
          clockOutTime: '',
          breakMinutes: 0,
          workedMinutes: 0,
          overtimeMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          isLive: false,
          currentState: 'Clocked Out',
          source: '—',
          status: 'Absent',
          notes: 'Awaiting evening check-in',
        },
        {
          tenantId: tenant1._id,
          branchId: e5.branchId,
          branchName: e5.branchName,
          employeeId: String(e5._id),
          employeeName: e5.fullName,
          employeeCode: e5.employeeCode,
          departmentName: e5.departmentName,
          date: yestStr,
          shiftId: String(attShifts[3]?._id || attShifts[0]!._id),
          shiftName: 'Evening Bar & Closing',
          scheduledStart: '17:00',
          scheduledEnd: '22:30',
          clockInTime: '16:58',
          clockOutTime: '23:45',
          breakMinutes: 30,
          workedMinutes: 377,
          overtimeMinutes: 47,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          isLive: false,
          currentState: 'Clocked Out',
          source: 'Web / GPS',
          status: 'Present',
          notes: 'Late dinner delivery wave coverage',
        },
      ]);
    }

    if (
      (await this.attEventModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      employeesT1.length > 0 &&
      attDevices.length > 0
    ) {
      const e0 = employeesT1[0]!;
      const e1 = employeesT1[1] ?? e0;
      const e2 = employeesT1[2] ?? e0;
      const e3 = employeesT1[3] ?? e0;
      await this.attEventModel.create([
        {
          tenantId: tenant1._id,
          branchId: e0.branchId,
          branchName: e0.branchName,
          employeeId: String(e0._id),
          employeeName: e0.fullName,
          employeeCode: e0.employeeCode,
          departmentName: e0.departmentName,
          deviceId: String(attDevices[0]!._id),
          deviceName: attDevices[0]!.name,
          eventType: 'Check-In',
          verificationMethod: 'Face ID',
          eventDate: todayStr,
          eventTimestamp: new Date(Date.now() - 1000 * 60 * 360),
          locationNote: 'Match confidence 99.4%',
          status: 'Accepted',
        },
        {
          tenantId: tenant1._id,
          branchId: e2.branchId,
          branchName: e2.branchName,
          employeeId: String(e2._id),
          employeeName: e2.fullName,
          employeeCode: e2.employeeCode,
          departmentName: e2.departmentName,
          deviceId: String(attDevices[1]!._id),
          deviceName: attDevices[1]!.name,
          eventType: 'Check-In',
          verificationMethod: 'Fingerprint',
          eventDate: todayStr,
          eventTimestamp: new Date(Date.now() - 1000 * 60 * 540),
          locationNote: 'Bakehouse door scan',
          status: 'Accepted',
        },
        {
          tenantId: tenant1._id,
          branchId: e1.branchId,
          branchName: e1.branchName,
          employeeId: String(e1._id),
          employeeName: e1.fullName,
          employeeCode: e1.employeeCode,
          departmentName: e1.departmentName,
          deviceId: String(attDevices[0]!._id),
          deviceName: attDevices[0]!.name,
          eventType: 'Check-In',
          verificationMethod: 'Face ID',
          eventDate: todayStr,
          eventTimestamp: new Date(Date.now() - 1000 * 60 * 210),
          locationNote: '22 min past scheduled start',
          status: 'Flagged',
        },
        {
          tenantId: tenant1._id,
          branchId: e3.branchId,
          branchName: e3.branchName,
          employeeId: String(e3._id),
          employeeName: e3.fullName,
          employeeCode: e3.employeeCode,
          departmentName: e3.departmentName,
          deviceId: String(attDevices[2]!._id),
          deviceName: attDevices[2]!.name,
          eventType: 'Break-Start',
          verificationMethod: 'PIN',
          eventDate: todayStr,
          eventTimestamp: new Date(Date.now() - 1000 * 60 * 18),
          locationNote: 'Rooftop Bar Terminal 1',
          status: 'Accepted',
        },
        {
          tenantId: tenant1._id,
          branchId: e2.branchId,
          branchName: e2.branchName,
          employeeId: String(e2._id),
          employeeName: e2.fullName,
          employeeCode: e2.employeeCode,
          departmentName: e2.departmentName,
          deviceId: String(attDevices[1]!._id),
          deviceName: attDevices[1]!.name,
          eventType: 'Check-Out',
          verificationMethod: 'Fingerprint',
          eventDate: todayStr,
          eventTimestamp: new Date(Date.now() - 1000 * 60 * 12),
          locationNote: 'Shift complete (+80m OT)',
          status: 'Accepted',
        },
      ]);
    }

    if (
      (await this.attCorrectionModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      employeesT1.length > 0
    ) {
      const e1 = employeesT1[1] ?? employeesT1[0]!;
      const e4 = employeesT1[4] ?? employeesT1[0]!;
      const rec1 = attRecords.find(r => r.employeeId === String(e1._id));
      await this.attCorrectionModel.create([
        {
          tenantId: tenant1._id,
          requestNumber: 'COR-20261',
          employeeId: String(e1._id),
          employeeName: e1.fullName,
          employeeCode: e1.employeeCode,
          departmentName: e1.departmentName,
          attendanceRecordId: rec1 ? String(rec1._id) : '',
          date: todayStr,
          correctionType: 'Time Adjustment',
          originalClockIn: '11:22',
          originalClockOut: '',
          requestedClockIn: '10:58',
          requestedClockOut: '20:00',
          requestedBreakMinutes: 60,
          reason:
            'Arrived on time at 10:58 to receive cold-chain ribeye delivery at loading dock before walking inside to biometric scanner.',
          status: 'Pending',
        },
        {
          tenantId: tenant1._id,
          requestNumber: 'COR-20262',
          employeeId: String(e4._id),
          employeeName: e4.fullName,
          employeeCode: e4.employeeCode,
          departmentName: e4.departmentName,
          attendanceRecordId: '',
          date: '2026-12-01',
          correctionType: 'Missed Clock-Out',
          originalClockIn: '14:02',
          originalClockOut: '',
          requestedClockIn: '14:02',
          requestedClockOut: '22:15',
          requestedBreakMinutes: 30,
          reason: 'POS terminal rebooted during closing batch; verified by Shift Lead.',
          status: 'Approved',
          reviewedBy: 'Elena Vance',
          reviewedAt: new Date(Date.now() - 1000 * 60 * 60 * 12),
          reviewNote: 'Confirmed with IRD Z-report closing timestamp.',
        },
      ]);
    }

    if (
      (await this.attOvertimeModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      employeesT1.length > 0
    ) {
      const e2 = employeesT1[2] ?? employeesT1[0]!;
      const e5 = employeesT1[5] ?? employeesT1[0]!;
      await this.attOvertimeModel.create([
        {
          tenantId: tenant1._id,
          branchId: e2.branchId,
          branchName: e2.branchName,
          overtimeNumber: 'OT-3011',
          employeeId: String(e2._id),
          employeeName: e2.fullName,
          employeeCode: e2.employeeCode,
          departmentName: e2.departmentName,
          date: todayStr,
          hours: 1.5,
          rateMultiplier: 1.5,
          estimatedPay: 71.59,
          source: 'Auto-Detected',
          reason: 'Extended bakehouse shift for Design Studio catering pastry prep.',
          status: 'Pending',
        },
        {
          tenantId: tenant1._id,
          branchId: e5.branchId,
          branchName: e5.branchName,
          overtimeNumber: 'OT-3010',
          employeeId: String(e5._id),
          employeeName: e5.fullName,
          employeeCode: e5.employeeCode,
          departmentName: e5.departmentName,
          date: '2026-12-01',
          hours: 2.0,
          rateMultiplier: 1.5,
          estimatedPay: 49.43,
          source: 'Manual Claim',
          reason: 'Covered rainy evening courier dispatch backlog past 22:30.',
          status: 'Approved',
          approvedBy: 'Elena Vance',
          approvedAt: new Date(Date.now() - 1000 * 60 * 60 * 24),
          reviewNote: 'Approved for Cycle 1 payroll inclusion.',
        },
      ]);
    }

    // 21. PROCUREMENT & VENDOR SUPPLY SEED DATA
    const invItemsT1 = await this.invModel.find({ tenantId: tenant1._id }).exec();
    const whT1 = await this.warehouseModel.find({ tenantId: tenant1._id }).exec();
    const defaultWh = whT1.find(w => w.isDefault) ?? whT1[0];
    let suppliersT1 = await this.supplierModel.find({ tenantId: tenant1._id }).exec();

    const supplierPresets: Record<
      string,
      {
        code: string;
        city: string;
        address: string;
        taxId: string;
        lead: number;
        rating: number;
        onTime: number;
        credit: number;
      }
    > = {
      'Golden Gate Meats': {
        code: 'SUP-001',
        city: 'San Francisco, CA',
        address: '552 8th St Cold Logistics Park',
        taxId: 'TIN-94-88210',
        lead: 1,
        rating: 4.9,
        onTime: 98,
        credit: 40000,
      },
      'Central Milling Co.': {
        code: 'SUP-002',
        city: 'Petaluma, CA',
        address: '1120 Grain Mill Way',
        taxId: 'TIN-77-31904',
        lead: 2,
        rating: 4.8,
        onTime: 96,
        credit: 30000,
      },
      'Pacific Origins Roasters': {
        code: 'SUP-003',
        city: 'Oakland, CA',
        address: '420 Embarcadero West',
        taxId: 'TIN-61-44291',
        lead: 3,
        rating: 4.9,
        onTime: 97,
        credit: 25000,
      },
      'Bay Craft Spirits': {
        code: 'SUP-004',
        city: 'San Francisco, CA',
        address: '910 Alabama St Warehouse B',
        taxId: 'TIN-52-19043',
        lead: 2,
        rating: 4.6,
        onTime: 93,
        credit: 35000,
      },
      'Marin Creamery': {
        code: 'SUP-005',
        city: 'Point Reyes, CA',
        address: '88 Coastal Dairy Rd',
        taxId: 'TIN-83-77412',
        lead: 1,
        rating: 4.9,
        onTime: 99,
        credit: 20000,
      },
    };

    for (let idx = 0; idx < suppliersT1.length; idx++) {
      const s = suppliersT1[idx]!;
      const preset = supplierPresets[s.name];
      let dirty = false;
      if (!s.supplierCode) {
        s.supplierCode = preset?.code ?? `SUP-00${idx + 1}`;
        dirty = true;
      }
      if (!s.city) {
        s.city = preset?.city ?? 'San Francisco, CA';
        dirty = true;
      }
      if (!s.address) {
        s.address = preset?.address ?? 'Commerce Logistics District';
        dirty = true;
      }
      if (!s.taxId) {
        s.taxId = preset?.taxId ?? `TIN-90-100${idx}`;
        dirty = true;
      }
      if (!s.country) {
        s.country = 'USA';
        dirty = true;
      }
      if (!s.leadTimeDays) {
        s.leadTimeDays = preset?.lead ?? 2;
        dirty = true;
      }
      if (!s.rating) {
        s.rating = preset?.rating ?? 4.7;
        dirty = true;
      }
      if (!s.onTimeDeliveryRate) {
        s.onTimeDeliveryRate = preset?.onTime ?? 96;
        dirty = true;
      }
      if (!s.creditLimit) {
        s.creditLimit = preset?.credit ?? 25000;
        dirty = true;
      }
      if (!s.notes) {
        s.notes = 'Preferred hospitality contract vendor with temperature-monitored fleet.';
        dirty = true;
      }
      if (dirty) await s.save();
    }

    if (!suppliersT1.some(s => s.name === 'Marin Creamery')) {
      const mc = await this.supplierModel.create({
        tenantId: tenant1._id,
        supplierCode: 'SUP-005',
        name: 'Marin Creamery',
        contactPerson: 'Sophie Gallagher',
        email: 'orders@marincreamery.com',
        phone: '+1 (415) 663-9100',
        category: 'Dairy',
        paymentTerms: 'Net 15',
        address: '88 Coastal Dairy Rd',
        city: 'Point Reyes, CA',
        country: 'USA',
        taxId: 'TIN-83-77412',
        leadTimeDays: 1,
        rating: 4.9,
        creditLimit: 20000,
        onTimeDeliveryRate: 99,
        notes: 'Morning chilled delivery before 07:00 AM.',
        status: 'Active',
      });
      suppliersT1.push(mc);
    }

    if ((await this.procSettingsModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0) {
      await this.procSettingsModel.create({
        tenantId: tenant1._id,
        autoApproveLimit: 1200,
        requireRequisitionApproval: true,
        requireGrnBeforeInvoice: true,
        threeWayMatchTolerancePct: 2.5,
        defaultPaymentTerms: 'Net 15',
        defaultTaxRatePct: 13,
        defaultWarehouseId: defaultWh ? String(defaultWh._id) : '',
        defaultWarehouseName: defaultWh?.name ?? 'Main Walk-In Cooler',
        enableQcInspection: true,
        workflowStages: [
          {
            stageKey: 'requisition',
            stageName: 'Purchase Requisition',
            ownerRole: 'Kitchen / Department Lead',
            slaHours: 12,
            isRequired: true,
          },
          {
            stageKey: 'approval',
            stageName: 'Budget & Manager Approval',
            ownerRole: 'General Manager',
            slaHours: 24,
            isRequired: true,
          },
          {
            stageKey: 'po',
            stageName: 'Purchase Order Dispatch',
            ownerRole: 'Procurement Desk',
            slaHours: 8,
            isRequired: true,
          },
          {
            stageKey: 'grn',
            stageName: 'Goods Receipt & QC Inspection',
            ownerRole: 'Receiving Clerk / Chef',
            slaHours: 4,
            isRequired: true,
          },
          {
            stageKey: 'invoice',
            stageName: '3-Way Invoice Match & AP Settlement',
            ownerRole: 'Finance / Accountant',
            slaHours: 48,
            isRequired: true,
          },
          {
            stageKey: 'return',
            stageName: 'Purchase Returns & Debit Notes',
            ownerRole: 'Storekeeper / Vendor Desk',
            slaHours: 24,
            isRequired: false,
          },
        ],
      });
    }

    const posT1 = await this.poModel.find({ tenantId: tenant1._id }).exec();
    for (const po of posT1) {
      let dirty = false;
      const matchedSup = suppliersT1.find(s => s.name === po.supplierName);
      if (!po.supplierId && matchedSup) {
        po.supplierId = String(matchedSup._id);
        dirty = true;
      }
      if (!po.warehouseName) {
        po.warehouseName = defaultWh?.name ?? 'Main Walk-In Cooler';
        dirty = true;
      }
      if (!po.paymentTerms) {
        po.paymentTerms = matchedSup?.paymentTerms ?? 'Net 15';
        dirty = true;
      }
      if (!po.subtotal) {
        po.subtotal = po.totalAmount;
        dirty = true;
      }
      for (const l of po.lines) {
        if (!l.unit) {
          l.unit = 'kg';
          dirty = true;
        }
        if (l.receivedQty === undefined) {
          l.receivedQty = po.status === 'Received' ? l.qty : 0;
          dirty = true;
        }
      }
      if (dirty) await po.save();
    }

    if (posT1.length <= 2 && suppliersT1.length > 0 && invItemsT1.length > 0) {
      const ggMeats = suppliersT1.find(s => s.name === 'Golden Gate Meats') ?? suppliersT1[0]!;
      const pacOrigins =
        suppliersT1.find(s => s.name === 'Pacific Origins Roasters') ?? suppliersT1[0]!;
      const marin = suppliersT1.find(s => s.name === 'Marin Creamery') ?? suppliersT1[0]!;
      const ribeye = invItemsT1.find(i => i.sku === 'INV-PRO-01') ?? invItemsT1[0]!;
      const coffee = invItemsT1.find(i => i.sku === 'INV-COF-03') ?? invItemsT1[0]!;
      const butter = invItemsT1.find(i => i.sku === 'INV-DRY-05') ?? invItemsT1[0]!;

      const extraPos = await this.poModel.create([
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          poNumber: 'PO-2026-083',
          supplierId: String(ggMeats._id),
          supplierName: ggMeats.name,
          requisitionNumber: 'PR-2026-101',
          warehouseId: defaultWh?._id,
          warehouseName: defaultWh?.name ?? 'Main Walk-In Cooler',
          paymentTerms: 'Net 15',
          lines: [
            {
              inventoryItemId: String(ribeye._id),
              itemName: ribeye.name,
              sku: ribeye.sku,
              unit: ribeye.unit,
              qty: 40,
              receivedQty: 40,
              unitCost: 34.5,
            },
          ],
          subtotal: 1380,
          taxAmount: 0,
          shippingFee: 0,
          totalAmount: 1380,
          expectedDate: '2026-11-28',
          notes: 'Weekend dinner service dry-aged ribeye replenishment',
          approvedBy: 'Elena Vance',
          approvedAt: new Date(Date.now() - 86400000 * 5),
          status: 'Received',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          poNumber: 'PO-2026-084',
          supplierId: String(pacOrigins._id),
          supplierName: pacOrigins.name,
          warehouseId: defaultWh?._id,
          warehouseName: defaultWh?.name ?? 'Dry Pantry Store',
          paymentTerms: 'Net 15',
          lines: [
            {
              inventoryItemId: String(coffee._id),
              itemName: coffee.name,
              sku: coffee.sku,
              unit: coffee.unit,
              qty: 60,
              receivedQty: 30,
              unitCost: 16.0,
            },
          ],
          subtotal: 960,
          taxAmount: 48,
          shippingFee: 20,
          totalAmount: 1028,
          expectedDate: tomorrowStr,
          notes: 'Split shipment — batch 1 delivered to roastery',
          approvedBy: 'Elena Vance',
          approvedAt: new Date(Date.now() - 86400000 * 2),
          status: 'Partially Received',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          poNumber: 'PO-2026-085',
          supplierId: String(marin._id),
          supplierName: marin.name,
          warehouseId: defaultWh?._id,
          warehouseName: defaultWh?.name ?? 'Main Walk-In Cooler',
          paymentTerms: 'Net 15',
          lines: [
            {
              inventoryItemId: String(butter._id),
              itemName: butter.name,
              sku: butter.sku,
              unit: butter.unit,
              qty: 110,
              receivedQty: 0,
              unitCost: 12.4,
            },
          ],
          subtotal: 1364,
          taxAmount: 0,
          shippingFee: 0,
          totalAmount: 1364,
          expectedDate: nextDayStr,
          notes: 'Requires GM approval (exceeds $1,200 auto-approve limit)',
          status: 'Pending Approval',
        },
      ]);
      posT1.push(...extraPos);
    }

    if (
      (await this.supCatalogModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      suppliersT1.length > 0 &&
      invItemsT1.length > 0
    ) {
      const catDocs: Array<Record<string, unknown>> = [];
      for (const inv of invItemsT1) {
        const sup = suppliersT1.find(s => s.name === inv.supplierName) ?? suppliersT1[0]!;
        catDocs.push({
          tenantId: tenant1._id,
          supplierId: String(sup._id),
          supplierName: sup.name,
          inventoryItemId: String(inv._id),
          inventorySku: inv.sku,
          vendorSku: `VND-${inv.sku.replace('INV-', '')}`,
          itemName: inv.name,
          category: inv.category,
          unit: inv.unit,
          unitPrice: inv.unitCost,
          moq: inv.unit === 'kg' ? 10 : 6,
          leadTimeDays: sup.leadTimeDays || 2,
          lastQuotedDate: todayStr,
          isPreferred: true,
          isActive: true,
          notes: `Contract rate synced with ${sup.name}`,
        });
      }
      const milling = suppliersT1.find(s => s.name === 'Central Milling Co.') ?? suppliersT1[0]!;
      const spirits = suppliersT1.find(s => s.name === 'Bay Craft Spirits') ?? suppliersT1[0]!;
      catDocs.push(
        {
          tenantId: tenant1._id,
          supplierId: String(milling._id),
          supplierName: milling.name,
          inventoryItemId: '',
          inventorySku: '',
          vendorSku: 'CM-RYE-009',
          itemName: 'Organic Dark Rye Pastry Flour (25kg Sack)',
          category: 'Dry Goods',
          unit: 'bag',
          unitPrice: 44.5,
          moq: 4,
          leadTimeDays: 2,
          lastQuotedDate: todayStr,
          isPreferred: false,
          isActive: true,
          notes: 'Seasonal heritage rye blend for sourdough.',
        },
        {
          tenantId: tenant1._id,
          supplierId: String(spirits._id),
          supplierName: spirits.name,
          inventoryItemId: '',
          inventorySku: '',
          vendorSku: 'BCS-VER-14',
          itemName: 'Carpano Antica Formula Vermouth (1L)',
          category: 'Spirits & Wine',
          unit: 'btl',
          unitPrice: 31.0,
          moq: 6,
          leadTimeDays: 2,
          lastQuotedDate: todayStr,
          isPreferred: true,
          isActive: true,
          notes: 'Allocated bar program pricing.',
        }
      );
      await this.supCatalogModel.create(catDocs);
    }

    if (
      (await this.prModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      invItemsT1.length > 0
    ) {
      const ribeye = invItemsT1.find(i => i.sku === 'INV-PRO-01') ?? invItemsT1[0]!;
      const flour = invItemsT1.find(i => i.sku === 'INV-BAK-02') ?? invItemsT1[0]!;
      const bourbon = invItemsT1.find(i => i.sku === 'INV-SPR-04') ?? invItemsT1[0]!;
      const butter = invItemsT1.find(i => i.sku === 'INV-DRY-05') ?? invItemsT1[0]!;

      await this.prModel.create([
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          prNumber: 'PR-2026-101',
          departmentName: 'Culinary & Hot Line',
          requestedBy: 'Marcus Chen',
          neededByDate: '2026-11-28',
          priority: 'High',
          purpose: 'Fintech Summit pre-prep dry-aged ribeye allocation',
          lines: [
            {
              inventoryItemId: String(ribeye._id),
              itemName: ribeye.name,
              sku: ribeye.sku,
              unit: ribeye.unit,
              qty: 40,
              estimatedUnitCost: 34.5,
            },
          ],
          estimatedTotal: 1380,
          status: 'Converted',
          convertedPoNumber: 'PO-2026-083',
          reviewedBy: 'Elena Vance',
          reviewedAt: new Date(Date.now() - 86400000 * 5),
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          prNumber: 'PR-2026-102',
          departmentName: 'Skyline Craft Bar',
          requestedBy: 'Julian Ross',
          neededByDate: tomorrowStr,
          priority: 'Urgent',
          purpose: 'Bourbon par stock dropped below minimum threshold (6 btl left)',
          lines: [
            {
              inventoryItemId: String(bourbon._id),
              itemName: bourbon.name,
              sku: bourbon.sku,
              unit: bourbon.unit,
              qty: 18,
              estimatedUnitCost: 38.0,
            },
          ],
          estimatedTotal: 684,
          status: 'Submitted',
        },
        {
          tenantId: tenant1._id,
          branchId: t1Branches[1]?._id ?? flagshipBranch?._id,
          prNumber: 'PR-2026-103',
          departmentName: 'Bakery & Pastry Lab',
          requestedBy: 'Claire Moreau',
          neededByDate: nextDayStr,
          priority: 'Normal',
          purpose: 'Croissant lamination butter & artisan flour top-up',
          lines: [
            {
              inventoryItemId: String(flour._id),
              itemName: flour.name,
              sku: flour.sku,
              unit: flour.unit,
              qty: 50,
              estimatedUnitCost: 3.1,
            },
            {
              inventoryItemId: String(butter._id),
              itemName: butter.name,
              sku: butter.sku,
              unit: butter.unit,
              qty: 25,
              estimatedUnitCost: 12.4,
            },
          ],
          estimatedTotal: 465,
          status: 'Approved',
          reviewedBy: 'Elena Vance',
          reviewedAt: new Date(Date.now() - 86400000),
          reviewNote: 'Approved for immediate PO dispatch.',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          prNumber: 'PR-2026-104',
          departmentName: 'Catering & Events',
          requestedBy: 'Hannah Kim',
          neededByDate: nextDayStr,
          priority: 'Low',
          purpose: 'Draft buffer stock check for mid-month banquets',
          lines: [
            {
              inventoryItemId: String(ribeye._id),
              itemName: ribeye.name,
              sku: ribeye.sku,
              unit: ribeye.unit,
              qty: 15,
              estimatedUnitCost: 34.5,
            },
          ],
          estimatedTotal: 517.5,
          status: 'Draft',
        },
      ]);
    }

    let receiptsT1 = await this.stockReceiptModel.find({ tenantId: tenant1._id }).exec();
    if (receiptsT1.length === 0 && invItemsT1.length > 0) {
      const ribeye = invItemsT1.find(i => i.sku === 'INV-PRO-01') ?? invItemsT1[0]!;
      const coffee = invItemsT1.find(i => i.sku === 'INV-COF-03') ?? invItemsT1[0]!;
      const po83 = posT1.find(p => p.poNumber === 'PO-2026-083');
      const po84 = posT1.find(p => p.poNumber === 'PO-2026-084');
      receiptsT1 = await this.stockReceiptModel.create([
        {
          tenantId: tenant1._id,
          warehouseId: defaultWh?._id,
          warehouseName: defaultWh?.name ?? 'Main Walk-In Cooler',
          receiptNumber: 'GRN-2026-401',
          poId: po83 ? String(po83._id) : '',
          poNumber: 'PO-2026-083',
          supplierId: po83?.supplierId ?? '',
          supplierName: 'Golden Gate Meats',
          receivedDate: '2026-11-28',
          items: [
            {
              inventoryItemId: String(ribeye._id),
              itemName: ribeye.name,
              sku: ribeye.sku,
              qty: 40,
              rejectedQty: 0,
              unit: ribeye.unit,
              unitCost: 34.5,
              batchNumber: 'LOT-GGM-1128',
              expiryDate: '2026-12-18',
              qcNote: 'Core temp 2.1°C verified on dock',
            },
          ],
          totalValue: 1380,
          receivedBy: 'Marcus Chen',
          qcStatus: 'Passed',
          invoiceLinked: true,
          notes: 'Full quantity accepted in cold storage.',
          status: 'Received',
        },
        {
          tenantId: tenant1._id,
          warehouseId: defaultWh?._id,
          warehouseName: defaultWh?.name ?? 'Main Walk-In Cooler',
          receiptNumber: 'GRN-2026-402',
          poId: po84 ? String(po84._id) : '',
          poNumber: 'PO-2026-084',
          supplierId: po84?.supplierId ?? '',
          supplierName: 'Pacific Origins Roasters',
          receivedDate: todayStr,
          items: [
            {
              inventoryItemId: String(coffee._id),
              itemName: coffee.name,
              sku: coffee.sku,
              qty: 30,
              rejectedQty: 2,
              unit: coffee.unit,
              unitCost: 16.0,
              batchNumber: 'LOT-POR-1201',
              expiryDate: '2027-06-01',
              qcNote: '2 bags torn in transit — flagged for RTV',
            },
          ],
          totalValue: 480,
          receivedBy: 'Claire Moreau',
          qcStatus: 'Partial Hold',
          invoiceLinked: false,
          notes: 'Remaining 30kg expected tomorrow.',
          status: 'Received',
        },
      ]);
    }

    if (
      (await this.supInvoiceModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      suppliersT1.length > 0
    ) {
      const ggMeats = suppliersT1.find(s => s.name === 'Golden Gate Meats') ?? suppliersT1[0]!;
      const milling = suppliersT1.find(s => s.name === 'Central Milling Co.') ?? suppliersT1[0]!;
      const pacOrigins =
        suppliersT1.find(s => s.name === 'Pacific Origins Roasters') ?? suppliersT1[0]!;
      const spirits = suppliersT1.find(s => s.name === 'Bay Craft Spirits') ?? suppliersT1[0]!;
      const po83 = posT1.find(p => p.poNumber === 'PO-2026-083');
      const po81 = posT1.find(p => p.poNumber === 'PO-2026-081');
      const po82 = posT1.find(p => p.poNumber === 'PO-2026-082');
      const po84 = posT1.find(p => p.poNumber === 'PO-2026-084');
      const grn401 = receiptsT1.find(g => g.receiptNumber === 'GRN-2026-401');
      const grn402 = receiptsT1.find(g => g.receiptNumber === 'GRN-2026-402');

      await this.supInvoiceModel.create([
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          invoiceNumber: 'INV-AP-8801',
          vendorInvoiceRef: 'GGM-99412',
          supplierId: String(ggMeats._id),
          supplierName: ggMeats.name,
          poId: po83 ? String(po83._id) : '',
          poNumber: 'PO-2026-083',
          grnId: grn401 ? String(grn401._id) : '',
          grnNumber: 'GRN-2026-401',
          invoiceDate: '2026-11-28',
          dueDate: '2026-12-13',
          lines: [
            { itemName: 'Prime Grass-Fed Ribeye', sku: 'INV-PRO-01', qty: 40, unitCost: 34.5 },
          ],
          subtotal: 1380,
          taxAmount: 0,
          totalAmount: 1380,
          paidAmount: 1380,
          balanceDue: 0,
          matchStatus: 'Matched',
          status: 'Paid',
          paymentMethod: 'ACH / Bank Transfer',
          paidAt: new Date(Date.now() - 86400000 * 2),
          notes: '3-way matched PO-2026-083 & GRN-2026-401.',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          invoiceNumber: 'INV-AP-8802',
          vendorInvoiceRef: 'CM-40182',
          supplierId: String(milling._id),
          supplierName: milling.name,
          poId: po81 ? String(po81._id) : '',
          poNumber: 'PO-2026-081',
          grnId: '',
          grnNumber: '',
          invoiceDate: '2026-11-15',
          dueDate: '2026-11-29',
          lines: [
            {
              itemName: 'Organic Stone-Milled Bread Flour',
              sku: 'INV-BAK-02',
              qty: 100,
              unitCost: 3.1,
            },
          ],
          subtotal: 310,
          taxAmount: 0,
          totalAmount: 310,
          paidAmount: 0,
          balanceDue: 310,
          matchStatus: 'Unmatched',
          status: 'Overdue',
          notes: 'Awaiting GRN confirmation from Harbor Bakery.',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          invoiceNumber: 'INV-AP-8803',
          vendorInvoiceRef: 'BCS-22901',
          supplierId: String(spirits._id),
          supplierName: spirits.name,
          poId: po82 ? String(po82._id) : '',
          poNumber: 'PO-2026-082',
          grnId: '',
          grnNumber: '',
          invoiceDate: '2026-11-30',
          dueDate: nextDayStr,
          lines: [
            {
              itemName: 'Small-Batch Kentucky Bourbon',
              sku: 'INV-SPR-04',
              qty: 12,
              unitCost: 38.0,
            },
          ],
          subtotal: 403.54,
          taxAmount: 52.46,
          totalAmount: 456,
          paidAmount: 200,
          balanceDue: 256,
          matchStatus: 'Matched',
          status: 'Partially Paid',
          paymentMethod: 'Corporate Card',
          notes: 'COD partial deposit paid upon dispatch.',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          invoiceNumber: 'INV-AP-8804',
          vendorInvoiceRef: 'POR-77120',
          supplierId: String(pacOrigins._id),
          supplierName: pacOrigins.name,
          poId: po84 ? String(po84._id) : '',
          poNumber: 'PO-2026-084',
          grnId: grn402 ? String(grn402._id) : '',
          grnNumber: 'GRN-2026-402',
          invoiceDate: todayStr,
          dueDate: '2026-12-16',
          lines: [
            {
              itemName: 'Ethiopian Yirgacheffe Green Bean',
              sku: 'INV-COF-03',
              qty: 30,
              unitCost: 16.0,
            },
          ],
          subtotal: 480,
          taxAmount: 32,
          totalAmount: 512,
          paidAmount: 0,
          balanceDue: 512,
          matchStatus: 'Variance',
          status: 'Pending Approval',
          notes: '2kg transit damage variance pending RTV credit note.',
        },
      ]);
    }

    if (
      (await this.purchaseReturnModel.countDocuments({ tenantId: tenant1._id }).exec()) === 0 &&
      suppliersT1.length > 0 &&
      invItemsT1.length > 0
    ) {
      const pacOrigins =
        suppliersT1.find(s => s.name === 'Pacific Origins Roasters') ?? suppliersT1[0]!;
      const ggMeats = suppliersT1.find(s => s.name === 'Golden Gate Meats') ?? suppliersT1[0]!;
      const coffee = invItemsT1.find(i => i.sku === 'INV-COF-03') ?? invItemsT1[0]!;
      const ribeye = invItemsT1.find(i => i.sku === 'INV-PRO-01') ?? invItemsT1[0]!;

      await this.purchaseReturnModel.create([
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          returnNumber: 'RTV-2026-201',
          supplierId: String(pacOrigins._id),
          supplierName: pacOrigins.name,
          poNumber: 'PO-2026-084',
          grnNumber: 'GRN-2026-402',
          warehouseId: defaultWh?._id,
          warehouseName: defaultWh?.name ?? 'Main Walk-In Cooler',
          returnDate: todayStr,
          reason: 'Transit Packaging Tear / Moisture Exposure',
          lines: [
            {
              inventoryItemId: String(coffee._id),
              itemName: coffee.name,
              sku: coffee.sku,
              unit: coffee.unit,
              qty: 2,
              unitCost: 16.0,
            },
          ],
          totalAmount: 32,
          creditNoteRef: '',
          deductedFromStock: false,
          status: 'Issued',
          notes: 'Rejected during GRN-2026-402 dock QC inspection.',
        },
        {
          tenantId: tenant1._id,
          branchId: flagshipBranch?._id,
          returnNumber: 'RTV-2026-200',
          supplierId: String(ggMeats._id),
          supplierName: ggMeats.name,
          poNumber: 'PO-2026-079',
          grnNumber: 'GRN-2026-394',
          warehouseId: defaultWh?._id,
          warehouseName: defaultWh?.name ?? 'Main Walk-In Cooler',
          returnDate: '2026-11-21',
          reason: 'Vacuum Seal Broken on Arrival',
          lines: [
            {
              inventoryItemId: String(ribeye._id),
              itemName: ribeye.name,
              sku: ribeye.sku,
              unit: ribeye.unit,
              qty: 3,
              unitCost: 34.5,
            },
          ],
          totalAmount: 103.5,
          creditNoteRef: 'CN-GGM-1121',
          deductedFromStock: true,
          status: 'Credited',
          notes: 'Credit applied directly against AP ledger.',
        },
      ]);
    }

    // 14. Enrich Branch 3 (Skyline Craft Bar & Grill) for Saffron & Hearth so branch-scoped roles & branch switching have distinct live data
    const t1b3 = branchesT1.find((b) => b.code === 'SH-SKY') ?? branchesT1[2];
    if (
      t1b3 &&
      (await this.orderModel.countDocuments({ tenantId: tenant1._id, branchId: t1b3._id }).exec()) === 0
    ) {
      const barItem = menuItemsT1.find((m) => m.sku === 'MNU-104') ?? menuItemsT1[0];
      const foodItem = menuItemsT1.find((m) => m.sku === 'MNU-101') ?? menuItemsT1[0];
      if (barItem && foodItem) {
        await this.orderModel.create([
          {
            tenantId: tenant1._id,
            branchId: t1b3._id,
            orderNumber: 'ORD-2604',
            channel: 'Online Direct',
            serviceType: 'Delivery',
            tableNumber: '',
            customerName: 'Maya Lin',
            items: [
              {
                menuItemId: String(foodItem._id),
                name: foodItem.name,
                sku: foodItem.sku,
                qty: 2,
                unitPrice: foodItem.price,
                kitchenStation: foodItem.kitchenStation,
              },
              {
                menuItemId: String(barItem._id),
                name: barItem.name,
                sku: barItem.sku,
                qty: 2,
                unitPrice: barItem.price,
                kitchenStation: barItem.kitchenStation,
              },
            ],
            subtotal: 111.0,
            discountAmount: 0,
            taxAmount: 14.43,
            tipAmount: 12.0,
            totalAmount: 137.43,
            paymentMethod: 'Card',
            status: 'Completed',
            kitchenStatus: 'Preparing',
            cashierName: 'Devon Ortiz',
          },
          {
            tenantId: tenant1._id,
            branchId: t1b3._id,
            orderNumber: 'ORD-2605',
            channel: 'DoorDash',
            serviceType: 'Delivery',
            tableNumber: '',
            customerName: 'Arthur Pendelton',
            items: [
              {
                menuItemId: String(barItem._id),
                name: barItem.name,
                sku: barItem.sku,
                qty: 3,
                unitPrice: barItem.price,
                kitchenStation: barItem.kitchenStation,
              },
            ],
            subtotal: 52.5,
            discountAmount: 0,
            taxAmount: 6.83,
            tipAmount: 6.0,
            totalAmount: 65.33,
            paymentMethod: 'Digital Wallet',
            status: 'Completed',
            kitchenStatus: 'Ready',
            cashierName: 'Aggregator Sync',
          },
        ]);

        await this.ticketModel.create([
          {
            tenantId: tenant1._id,
            branchId: t1b3._id,
            orderNumber: 'ORD-2604',
            station: 'Bar',
            serviceType: 'Delivery',
            tableNumber: '',
            items: [{ name: barItem.name, qty: 2, notes: 'Sealed tamper-proof bottles' }],
            priority: 'Rush',
            status: 'Preparing',
          },
          {
            tenantId: tenant1._id,
            branchId: t1b3._id,
            orderNumber: 'ORD-2605',
            station: 'Grill',
            serviceType: 'Delivery',
            tableNumber: '',
            items: [{ name: foodItem.name, qty: 1, notes: 'Medium-well' }],
            priority: 'Normal',
            status: 'Ready',
          },
        ]);

        await this.deliveryModel.create([
          {
            tenantId: tenant1._id,
            branchId: t1b3._id,
            orderNumber: 'ORD-2604',
            customerName: 'Maya Lin',
            deliveryAddress: '510 Howard St Suite 900, SF',
            provider: 'RestroOS Fleet',
            riderName: 'Devon Ortiz',
            etaMinutes: 11,
            deliveryFee: 6.0,
            status: 'Out for Delivery',
          },
          {
            tenantId: tenant1._id,
            branchId: t1b3._id,
            orderNumber: 'ORD-2605',
            customerName: 'Arthur Pendelton',
            deliveryAddress: '88 Kearny St Penthouse, SF',
            provider: 'DoorDash Drive',
            riderName: 'Courier #512',
            etaMinutes: 19,
            deliveryFee: 5.5,
            status: 'Pending Pickup',
          },
        ]);

        await this.paymentModel.create([
          {
            tenantId: tenant1._id,
            branchId: t1b3._id,
            referenceNumber: 'PAY-90414',
            orderNumber: 'ORD-2604',
            amount: 137.43,
            tipAmount: 12.0,
            method: 'Card',
            gateway: 'Stripe Online',
            status: 'Captured',
          },
          {
            tenantId: tenant1._id,
            branchId: t1b3._id,
            referenceNumber: 'PAY-90415',
            orderNumber: 'ORD-2605',
            amount: 65.33,
            tipAmount: 6.0,
            method: 'Digital Wallet',
            gateway: 'DoorDash Settlement',
            status: 'Captured',
          },
        ]);
      }
    }

    // 15. Enrich Tenant 2 (Noir Bean & Cloud Kitchens) so SUPER_ADMIN switching tenants shows distinct USD operational data
    if (tenant2 && (await this.orderModel.countDocuments({ tenantId: tenant2._id }).exec()) === 0) {
      const branchesT2 = await this.branchModel
        .find({ tenantId: tenant2._id })
        .sort({ isFlagship: -1, createdAt: 1 })
        .exec();
      const t2b1 = branchesT2[0];
      const t2b2 = branchesT2[1] ?? branchesT2[0];

      if (t2b1 && t2b2) {
        let menuT2 = await this.menuModel.find({ tenantId: tenant2._id }).exec();
        if (menuT2.length < 4) {
          const extraMenu = await this.menuModel.create([
            {
              tenantId: tenant2._id,
              branchId: t2b1._id,
              name: 'Ceremonial Matcha Oat Latte',
              sku: 'NB-102',
              category: 'Barista & Espresso',
              itemType: 'menu',
              kitchenStation: 'Barista',
              price: 6.5,
              cost: 1.4,
              stockQty: 180,
              imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
              description: 'Uji ceremonial grade matcha whisked over chilled oat milk.',
            },
            {
              tenantId: tenant2._id,
              branchId: t2b2._id,
              name: 'Truffle Brioche Breakfast Melt',
              sku: 'NB-103',
              category: 'Cloud Kitchen Hot Line',
              itemType: 'menu',
              kitchenStation: 'Hot Line',
              price: 14.5,
              cost: 4.2,
              stockQty: 95,
              imageUrl: '/src/assets/images/restro_pastry_bakery_1796012071410.jpg',
              description: 'Soft-scrambled organic eggs, gruyere, and black truffle aioli.',
            },
            {
              tenantId: tenant2._id,
              branchId: t2b2._id,
              name: 'Nitro Cold Brew Tonic',
              sku: 'NB-104',
              category: 'Barista & Espresso',
              itemType: 'menu',
              kitchenStation: 'Barista',
              price: 6.0,
              cost: 1.1,
              stockQty: 210,
              imageUrl: '/src/assets/images/restro_craft_cocktail_1796012071561.jpg',
              description: 'Velvety nitrogen-infused cold brew over botanical yuzu tonic.',
            },
          ]);
          menuT2 = [...menuT2, ...extraMenu];
        }

        if ((await this.tableModel.countDocuments({ tenantId: tenant2._id }).exec()) === 0) {
          await this.tableModel.create([
            {
              tenantId: tenant2._id,
              branchId: t2b1._id,
              tableNumber: 'SOH-1',
              zone: 'Espresso Bar',
              seats: 2,
              shape: 'round',
              status: 'Occupied',
              currentOrderNumber: 'ORD-NB-101',
              currentBillTotal: 27.22,
            },
            {
              tenantId: tenant2._id,
              branchId: t2b1._id,
              tableNumber: 'SOH-2',
              zone: 'Window Counter',
              seats: 4,
              shape: 'square',
              status: 'Available',
            },
            {
              tenantId: tenant2._id,
              branchId: t2b1._id,
              tableNumber: 'SOH-3',
              zone: 'Lounge',
              seats: 4,
              shape: 'square',
              status: 'Reserved',
            },
          ]);
        }

        const itemA = menuT2[0]!;
        const itemB = menuT2[2] ?? menuT2[0]!;
        const itemC = menuT2[3] ?? menuT2[0]!;

        await this.orderModel.create([
          {
            tenantId: tenant2._id,
            branchId: t2b1._id,
            orderNumber: 'ORD-NB-101',
            channel: 'POS',
            serviceType: 'Dine-In',
            tableNumber: 'SOH-1',
            customerName: 'Chloe Bennett',
            items: [
              {
                menuItemId: String(itemA._id),
                name: itemA.name,
                sku: itemA.sku,
                qty: 2,
                unitPrice: itemA.price,
                kitchenStation: itemA.kitchenStation,
              },
              {
                menuItemId: String(itemB._id),
                name: itemB.name,
                sku: itemB.sku,
                qty: 2,
                unitPrice: itemB.price,
                kitchenStation: itemB.kitchenStation,
              },
            ],
            subtotal: 23.0,
            discountAmount: 0,
            taxAmount: 2.04,
            tipAmount: 3.0,
            totalAmount: 28.04,
            paymentMethod: 'Card',
            status: 'Completed',
            kitchenStatus: 'Served',
            cashierName: 'Liam Gallagher',
          },
          {
            tenantId: tenant2._id,
            branchId: t2b2._id,
            orderNumber: 'ORD-NB-102',
            channel: 'DoorDash',
            serviceType: 'Delivery',
            tableNumber: '',
            customerName: 'Jordan Vance',
            items: [
              {
                menuItemId: String(itemC._id),
                name: itemC.name,
                sku: itemC.sku,
                qty: 3,
                unitPrice: itemC.price,
                kitchenStation: itemC.kitchenStation,
              },
            ],
            subtotal: 43.5,
            discountAmount: 0,
            taxAmount: 3.86,
            tipAmount: 6.0,
            totalAmount: 53.36,
            paymentMethod: 'Digital Wallet',
            status: 'Completed',
            kitchenStatus: 'Preparing',
            cashierName: 'Aggregator Sync',
          },
          {
            tenantId: tenant2._id,
            branchId: t2b2._id,
            orderNumber: 'ORD-NB-103',
            channel: 'UberEats',
            serviceType: 'Delivery',
            tableNumber: '',
            customerName: 'Priya Nair',
            items: [
              {
                menuItemId: String(itemC._id),
                name: itemC.name,
                sku: itemC.sku,
                qty: 2,
                unitPrice: itemC.price,
                kitchenStation: itemC.kitchenStation,
              },
              {
                menuItemId: String(itemB._id),
                name: itemB.name,
                sku: itemB.sku,
                qty: 2,
                unitPrice: itemB.price,
                kitchenStation: itemB.kitchenStation,
              },
            ],
            subtotal: 42.0,
            discountAmount: 0,
            taxAmount: 3.73,
            tipAmount: 5.0,
            totalAmount: 50.73,
            paymentMethod: 'Card',
            status: 'Completed',
            kitchenStatus: 'Queued',
            cashierName: 'Aggregator Sync',
          },
        ]);

        await this.ticketModel.create([
          {
            tenantId: tenant2._id,
            branchId: t2b2._id,
            orderNumber: 'ORD-NB-102',
            station: 'Hot Line',
            serviceType: 'Delivery',
            tableNumber: '',
            items: [{ name: itemC.name, qty: 3, notes: 'Extra truffle aioli packets' }],
            priority: 'Rush',
            status: 'Preparing',
          },
          {
            tenantId: tenant2._id,
            branchId: t2b2._id,
            orderNumber: 'ORD-NB-103',
            station: 'Barista',
            serviceType: 'Delivery',
            tableNumber: '',
            items: [{ name: itemB.name, qty: 2, notes: 'Oat milk chilled' }],
            priority: 'Normal',
            status: 'Queued',
          },
        ]);

        await this.deliveryModel.create([
          {
            tenantId: tenant2._id,
            branchId: t2b2._id,
            orderNumber: 'ORD-NB-102',
            customerName: 'Jordan Vance',
            deliveryAddress: '450 Lexington Ave Floor 18, NY',
            provider: 'DoorDash Drive',
            riderName: 'NYC Courier #14',
            etaMinutes: 9,
            deliveryFee: 4.5,
            status: 'Out for Delivery',
          },
          {
            tenantId: tenant2._id,
            branchId: t2b2._id,
            orderNumber: 'ORD-NB-103',
            customerName: 'Priya Nair',
            deliveryAddress: '112 Mercer St Apt 4C, NY',
            provider: 'UberDirect',
            riderName: 'NYC Courier #27',
            etaMinutes: 15,
            deliveryFee: 4.5,
            status: 'Pending Pickup',
          },
        ]);

        if ((await this.invModel.countDocuments({ tenantId: tenant2._id }).exec()) === 0) {
          await this.invModel.create([
            {
              tenantId: tenant2._id,
              branchId: t2b1._id,
              name: 'Barista Oat Milk (Case/12L)',
              sku: 'NB-INV-01',
              category: 'Dairy & Alt Milk',
              unit: 'case',
              currentStock: 8,
              reorderLevel: 12,
              unitCost: 26.0,
              supplierName: 'Hudson Valley Creamery',
              status: 'Low Stock',
            },
            {
              tenantId: tenant2._id,
              branchId: t2b2._id,
              name: 'Single-Origin Colombia Espresso (kg)',
              sku: 'NB-INV-02',
              category: 'Coffee & Tea',
              unit: 'kg',
              currentStock: 62,
              reorderLevel: 20,
              unitCost: 19.5,
              supplierName: 'Brooklyn Micro Roasters',
              status: 'In Stock',
            },
          ]);
        }

        if ((await this.empModel.countDocuments({ tenantId: tenant2._id }).exec()) === 0) {
          await this.empModel.create([
            {
              tenantId: tenant2._id,
              branchId: t2b1._id,
              branchName: t2b1.name,
              employeeCode: 'NB-101',
              fullName: 'Liam Gallagher',
              email: 'liam@noirbean.com',
              phone: '+1 (212) 555-0188',
              departmentName: 'Executive',
              designationTitle: 'Founder & Owner',
              employmentType: 'Full-Time',
              baseMonthlySalary: 8200,
              shiftPattern: 'Day (08:00 - 17:00)',
              status: 'Active',
            },
            {
              tenantId: tenant2._id,
              branchId: t2b2._id,
              branchName: t2b2.name,
              employeeCode: 'NB-102',
              fullName: 'Nadia Patel',
              email: 'admin@noirbean.com',
              phone: '+1 (212) 555-0190',
              departmentName: 'Cloud Kitchen Operations',
              designationTitle: 'Operations Administrator',
              employmentType: 'Full-Time',
              baseMonthlySalary: 6900,
              shiftPattern: 'Morning (07:00 - 16:00)',
              status: 'Active',
            },
          ]);
        }

        if ((await this.paymentModel.countDocuments({ tenantId: tenant2._id }).exec()) === 0) {
          await this.paymentModel.create([
            {
              tenantId: tenant2._id,
              branchId: t2b1._id,
              referenceNumber: 'PAY-NB-101',
              orderNumber: 'ORD-NB-101',
              amount: 28.04,
              tipAmount: 3.0,
              method: 'Card',
              gateway: 'Square Terminal NYC',
              status: 'Captured',
            },
            {
              tenantId: tenant2._id,
              branchId: t2b2._id,
              referenceNumber: 'PAY-NB-102',
              orderNumber: 'ORD-NB-102',
              amount: 53.36,
              tipAmount: 6.0,
              method: 'Digital Wallet',
              gateway: 'DoorDash Payout',
              status: 'Captured',
            },
            {
              tenantId: tenant2._id,
              branchId: t2b2._id,
              referenceNumber: 'PAY-NB-103',
              orderNumber: 'ORD-NB-103',
              amount: 50.73,
              tipAmount: 5.0,
              method: 'Card',
              gateway: 'UberEats Payout',
              status: 'Captured',
            },
          ]);
        }

        if ((await this.accountModel.countDocuments({ tenantId: tenant2._id }).exec()) === 0) {
          await this.accountModel.create([
            {
              tenantId: tenant2._id,
              code: '1010',
              name: 'Noir Bean Operating Checking (USD)',
              accountType: 'Asset',
              balance: 64200.0,
            },
            {
              tenantId: tenant2._id,
              code: '4000',
              name: 'Espresso & Ghost Kitchen Revenue',
              accountType: 'Revenue',
              balance: 38400.0,
            },
            {
              tenantId: tenant2._id,
              code: '5000',
              name: 'Specialty Coffee & Packaging COGS',
              accountType: 'Expense',
              balance: 11250.0,
            },
          ]);
        }

        if ((await this.reconModel.countDocuments({ tenantId: tenant2._id }).exec()) === 0) {
          await this.reconModel.create([
            {
              tenantId: tenant2._id,
              branchId: t2b1._id,
              shiftDate: todayStr,
              branchName: t2b1.name,
              expectedCash: 420.0,
              countedCash: 420.0,
              expectedCard: 2840.5,
              settledCard: 2840.5,
              variance: 0,
              notes: 'SoHo Espresso Lab balanced closeout',
              status: 'Reconciled',
              reconciledBy: 'Liam Gallagher',
            },
          ]);
        }
      }
    }

    await this.seedAccountingDeliveryCatering();
  }

  private async seedAccountingDeliveryCatering(): Promise<void> {
    const tenants = await this.tenantModel.find().lean().exec();
    for (const tenant of tenants) {
      const branches = await this.branchModel
        .find({ tenantId: tenant._id })
        .sort({ isFlagship: -1, createdAt: 1 })
        .lean()
        .exec();
      const mainBranch = branches[0];

      // 1. Ensure standard Chart of Accounts control accounts exist
      const existingAccounts = await this.accountModel.find({ tenantId: tenant._id }).exec();
      const byCode = new Map(existingAccounts.map((a) => [a.code, a]));

      const requiredAccounts: Array<{
        code: string;
        name: string;
        accountType: 'Asset' | 'Liability' | 'Revenue' | 'Expense' | 'Equity';
        subtype: string;
        normalBalance: 'Debit' | 'Credit';
        balance: number;
        description: string;
      }> = [
        {
          code: '1010',
          name: 'Operating Bank Checking',
          accountType: 'Asset',
          subtype: 'Cash & Bank',
          normalBalance: 'Debit',
          balance: 48200,
          description: 'Primary commercial checking and QR/card settlement account',
        },
        {
          code: '1020',
          name: 'POS Cash Drawer Clearing',
          accountType: 'Asset',
          subtype: 'Cash on Hand',
          normalBalance: 'Debit',
          balance: 4250,
          description: 'Register floats and undeposited cash tills',
        },
        {
          code: '1100',
          name: 'Accounts Receivable',
          accountType: 'Asset',
          subtype: 'Receivables',
          normalBalance: 'Debit',
          balance: 14650,
          description: 'Corporate catering & B2B customer invoices receivable',
        },
        {
          code: '2010',
          name: 'Accounts Payable',
          accountType: 'Liability',
          subtype: 'Payables',
          normalBalance: 'Credit',
          balance: 9420,
          description: 'Supplier & vendor bills payable',
        },
        {
          code: '2200',
          name: 'VAT & Sales Tax Payable',
          accountType: 'Liability',
          subtype: 'Tax Liability',
          normalBalance: 'Credit',
          balance: 3890,
          description: 'IRD output VAT collected net of input tax credits',
        },
        {
          code: '3000',
          name: 'Owner Equity & Retained Earnings',
          accountType: 'Equity',
          subtype: 'Equity',
          normalBalance: 'Credit',
          balance: 52000,
          description: 'Shareholder capital and accumulated hospitality profits',
        },
        {
          code: '4000',
          name: 'Dine-In & POS Sales Revenue',
          accountType: 'Revenue',
          subtype: 'Operating Revenue',
          normalBalance: 'Credit',
          balance: 68400,
          description: 'Core restaurant, bar, and bakery POS revenue',
        },
        {
          code: '4100',
          name: 'Catering & Events Revenue',
          accountType: 'Revenue',
          subtype: 'Event Revenue',
          normalBalance: 'Credit',
          balance: 19500,
          description: 'Banquet packages, off-site catering, and contract deposits',
        },
        {
          code: '5000',
          name: 'Food, Beverage & Packaging COGS',
          accountType: 'Expense',
          subtype: 'Cost of Goods Sold',
          normalBalance: 'Debit',
          balance: 22450,
          description: 'Direct kitchen ingredients, coffee beans, and packaging cost',
        },
        {
          code: '5200',
          name: 'Hospitality Payroll & Benefits Expense',
          accountType: 'Expense',
          subtype: 'Payroll Expense',
          normalBalance: 'Debit',
          balance: 21300,
          description: 'Staff salaries, shift overtime, and service payroll',
        },
        {
          code: '5400',
          name: 'Delivery Commissions & Fleet Expense',
          accountType: 'Expense',
          subtype: 'Operating Expense',
          normalBalance: 'Debit',
          balance: 3420,
          description: 'Third-party aggregator commissions and courier dispatch fees',
        },
      ];

      for (const spec of requiredAccounts) {
        const found = byCode.get(spec.code);
        if (!found) {
          await this.accountModel.create({
            tenantId: tenant._id,
            code: spec.code,
            name: spec.name,
            accountType: spec.accountType,
            subtype: spec.subtype,
            normalBalance: spec.normalBalance,
            balance: spec.balance,
            description: spec.description,
            isSystem: true,
            status: 'Active',
          });
        } else if (!found.normalBalance || found.normalBalance !== spec.normalBalance || !found.subtype) {
          found.subtype = found.subtype || spec.subtype;
          found.normalBalance = spec.normalBalance;
          found.description = found.description || spec.description;
          found.isSystem = true;
          await found.save();
        }
      }

      const existingJournalCount = await this.journalModel.countDocuments({ tenantId: tenant._id }).exec();
      if (existingJournalCount === 0) {
        const allAccs = await this.accountModel.find({ tenantId: tenant._id }).exec();
        const debitSum = allAccs
          .filter((a) => a.accountType === 'Asset' || a.accountType === 'Expense')
          .reduce((s, a) => s + Number(a.balance || 0), 0);
        const nonEquityCreditSum = allAccs
          .filter(
            (a) =>
              (a.accountType === 'Liability' || a.accountType === 'Revenue') &&
              a.code !== '3000',
          )
          .reduce((s, a) => s + Number(a.balance || 0), 0);
        const equityAcc = allAccs.find((a) => a.code === '3000');
        if (equityAcc) {
          equityAcc.balance = Number(Math.max(0, debitSum - nonEquityCreditSum).toFixed(2));
          await equityAcc.save();
        }
      }

      // 2. Fiscal Periods
      if ((await this.fiscalPeriodModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.fiscalPeriodModel.create([
          {
            tenantId: tenant._id,
            code: '2026-10',
            name: 'October 2026',
            startDate: '2026-10-01',
            endDate: '2026-10-31',
            status: 'Locked',
            closedBy: 'Elena Vance',
            closedAt: new Date('2026-11-04T10:00:00Z'),
            notes: 'Audited and locked after IRD VAT filing',
          },
          {
            tenantId: tenant._id,
            code: '2026-11',
            name: 'November 2026',
            startDate: '2026-11-01',
            endDate: '2026-11-30',
            status: 'Soft-Closed',
            closedBy: 'Aria Sterling',
            closedAt: new Date('2026-12-02T09:30:00Z'),
            notes: 'Awaiting final bank statement fee review',
          },
          {
            tenantId: tenant._id,
            code: '2026-12',
            name: 'December 2026',
            startDate: '2026-12-01',
            endDate: '2026-12-31',
            status: 'Open',
            notes: 'Active operating fiscal period',
          },
          {
            tenantId: tenant._id,
            code: '2027-01',
            name: 'January 2027',
            startDate: '2027-01-01',
            endDate: '2027-01-31',
            status: 'Open',
            notes: 'Upcoming Q1 fiscal period',
          },
        ]);
      }

      const periods = await this.fiscalPeriodModel.find({ tenantId: tenant._id }).lean().exec();
      const decPeriod = periods.find((p) => p.code === '2026-12') ?? periods[0];
      const novPeriod = periods.find((p) => p.code === '2026-11') ?? periods[0];
      const accounts = await this.accountModel.find({ tenantId: tenant._id }).lean().exec();
      const accByCode = new Map(accounts.map((a) => [a.code, a]));

      // 3. Seed Journal Entries
      if ((await this.journalModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        const jLine = (code: string, debit: number, credit: number, description: string) => {
          const acc = accByCode.get(code);
          return {
            accountId: acc ? String(acc._id) : '',
            accountCode: code,
            accountName: acc?.name ?? code,
            accountType: acc?.accountType ?? 'Asset',
            debit,
            credit,
            description,
          };
        };

        await this.journalModel.create([
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            entryNumber: 'JRN-2026-101',
            entryDate: '2026-11-28',
            periodId: novPeriod ? String(novPeriod._id) : '',
            periodCode: '2026-11',
            referenceType: 'POS Sale',
            referenceNumber: 'POS-CLOSE-1128',
            memo: 'Consolidated POS & QR settlement revenue summary',
            lines: [
              jLine('1010', 14125, 0, 'Card & QR bank settlement deposits'),
              jLine('4000', 0, 12500, 'Net dine-in & takeaway sales'),
              jLine('2200', 0, 1625, 'Output VAT 13% on taxable sales'),
            ],
            totalDebit: 14125,
            totalCredit: 14125,
            status: 'Posted',
            postedBy: 'Elena Vance',
            postedAt: new Date('2026-11-28T23:15:00Z'),
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            entryNumber: 'JRN-2026-102',
            entryDate: '2026-12-01',
            periodId: decPeriod ? String(decPeriod._id) : '',
            periodCode: '2026-12',
            referenceType: 'Procurement',
            referenceNumber: 'PO-2026-441',
            memo: 'Central pantry wholesale produce & coffee restock',
            lines: [
              jLine('5000', 4200, 0, 'Culinary ingredients & beverage COGS'),
              jLine('2200', 546, 0, 'Input VAT claimable on supplier bill'),
              jLine('2010', 0, 4746, 'Vendor payable Net 15'),
            ],
            totalDebit: 4746,
            totalCredit: 4746,
            status: 'Posted',
            postedBy: 'Aria Sterling',
            postedAt: new Date('2026-12-01T14:20:00Z'),
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            entryNumber: 'JRN-2026-103',
            entryDate: '2026-12-03',
            periodId: decPeriod ? String(decPeriod._id) : '',
            periodCode: '2026-12',
            referenceType: 'Payroll',
            referenceNumber: 'PAY-DEC-01',
            memo: 'Early December kitchen & floor payroll accrual',
            lines: [
              jLine('5200', 8400, 0, 'Gross hospitality payroll'),
              jLine('1010', 0, 8400, 'Direct bank payroll disbursement'),
            ],
            totalDebit: 8400,
            totalCredit: 8400,
            status: 'Posted',
            postedBy: 'Priya Sharma',
            postedAt: new Date('2026-12-03T11:00:00Z'),
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            entryNumber: 'JRN-2026-104',
            entryDate: '2026-12-05',
            periodId: decPeriod ? String(decPeriod._id) : '',
            periodCode: '2026-12',
            referenceType: 'Adjustment',
            referenceNumber: 'ADJ-INV-1205',
            memo: 'Draft spoilage & glassware breakage adjustment for review',
            lines: [
              jLine('5000', 380, 0, 'Beverage & glassware write-off'),
              jLine('1020', 0, 380, 'Petty cash & breakage reserve'),
            ],
            totalDebit: 380,
            totalCredit: 380,
            status: 'Draft',
          },
        ]);
      }

      // 4. Accounting Invoices (AR & AP)
      if ((await this.accInvoiceModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.accInvoiceModel.create([
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            invoiceNumber: 'INV-AR-2026-301',
            invoiceDirection: 'Receivable',
            counterpartyName: 'Himalayan Tech Summit Org',
            counterpartyTaxId: '601948221',
            counterpartyEmail: 'accounts@himalayansummit.org',
            issueDate: '2026-12-01',
            dueDate: '2026-12-16',
            fiscalPeriodCode: '2026-12',
            sourceReference: 'CAT-EVT-101',
            lines: [
              {
                description: 'Executive 180-Guest Gala Catering Deposit & Package',
                accountCode: '4100',
                qty: 180,
                unitPrice: 55,
                taxRate: 13,
                lineSubtotal: 9900,
                lineTax: 1287,
                lineTotal: 11187,
              },
            ],
            subtotal: 9900,
            taxAmount: 1287,
            totalAmount: 11187,
            paidAmount: 4500,
            balanceDue: 6687,
            status: 'Partially Paid',
            irdSynced: true,
            notes: 'Deposit received via corporate bank transfer; balance due 48h pre-event',
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            invoiceNumber: 'INV-AR-2026-302',
            invoiceDirection: 'Receivable',
            counterpartyName: 'Meridian Venture Partners',
            counterpartyTaxId: '604421009',
            counterpartyEmail: 'finance@meridianvp.com',
            issueDate: '2026-11-12',
            dueDate: '2026-11-27',
            fiscalPeriodCode: '2026-11',
            sourceReference: 'CORP-DINNER-88',
            lines: [
              {
                description: 'Private Chef Tasting Menu (42 Executives)',
                accountCode: '4100',
                qty: 42,
                unitPrice: 85,
                taxRate: 13,
                lineSubtotal: 3570,
                lineTax: 464.1,
                lineTotal: 4034.1,
              },
            ],
            subtotal: 3570,
            taxAmount: 464.1,
            totalAmount: 4034.1,
            paidAmount: 0,
            balanceDue: 4034.1,
            status: 'Overdue',
            irdSynced: true,
            notes: 'Follow-up reminder sent to Meridian finance desk',
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            invoiceNumber: 'INV-AP-2026-801',
            invoiceDirection: 'Payable',
            counterpartyName: 'Alpine Organic Farms Co-op',
            counterpartyTaxId: '309112450',
            counterpartyEmail: 'billing@alpineorganic.com',
            issueDate: '2026-12-02',
            dueDate: '2026-12-17',
            fiscalPeriodCode: '2026-12',
            sourceReference: 'PO-2026-441',
            lines: [
              {
                description: 'Heirloom Produce, Herbs & Specialty Dairy',
                accountCode: '5000',
                qty: 1,
                unitPrice: 4200,
                taxRate: 13,
                lineSubtotal: 4200,
                lineTax: 546,
                lineTotal: 4746,
              },
            ],
            subtotal: 4200,
            taxAmount: 546,
            totalAmount: 4746,
            paidAmount: 0,
            balanceDue: 4746,
            status: 'Issued',
            irdSynced: true,
            notes: 'Net 15 wholesale kitchen supply invoice',
          },
        ]);
      }

      // 5. Bank Reconciliation Statements
      if ((await this.bankReconModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.bankReconModel.create([
          {
            tenantId: tenant._id,
            statementNumber: 'BNK-STMT-2026-12A',
            accountId: accByCode.get('1010') ? String(accByCode.get('1010')!._id) : '',
            accountCode: '1010',
            accountName: accByCode.get('1010')?.name ?? 'Operating Bank Checking',
            statementDate: '2026-12-05',
            statementPeriod: '2026-12',
            openingBookBalance: 44100,
            closingStatementBalance: 48200,
            clearedBalance: 47940,
            difference: 260,
            lines: [
              {
                lineId: 'BNK-L1',
                txDate: '2026-12-01',
                description: 'QR & Card Terminal Batch Settlement #409',
                reference: 'SETTLE-409',
                amount: 8240,
                type: 'Deposit',
                matchedJournalNumber: 'JRN-2026-101',
                isCleared: true,
              },
              {
                lineId: 'BNK-L2',
                txDate: '2026-12-02',
                description: 'Himalayan Tech Summit Catering Deposit Wire',
                reference: 'WIRE-HTM-4500',
                amount: 4500,
                type: 'Deposit',
                matchedJournalNumber: 'INV-AR-2026-301',
                isCleared: true,
              },
              {
                lineId: 'BNK-L3',
                txDate: '2026-12-03',
                description: 'Hospitality Payroll Batch ACH',
                reference: 'ACH-PAY-1203',
                amount: 8400,
                type: 'Withdrawal',
                matchedJournalNumber: 'JRN-2026-103',
                isCleared: true,
              },
              {
                lineId: 'BNK-L4',
                txDate: '2026-12-04',
                description: 'Aggregator Payout Adjustment / Gateway Fee',
                reference: 'FEE-GW-260',
                amount: 260,
                type: 'Deposit',
                matchedJournalNumber: '',
                isCleared: false,
              },
            ],
            status: 'In Progress',
          },
        ]);
      }

      // 6. Tax Filings
      if ((await this.taxFilingModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.taxFilingModel.create([
          {
            tenantId: tenant._id,
            filingNumber: 'VAT-2026-10',
            periodCode: '2026-10',
            taxAuthority: 'IRD VAT Return (13%)',
            taxableSales: 54200,
            outputVat: 7046,
            taxablePurchases: 21400,
            inputVat: 2782,
            adjustments: 0,
            netTaxPayable: 4264,
            status: 'Paid',
            filedBy: 'Elena Vance',
            filedAt: new Date('2026-11-18T11:30:00Z'),
            paymentRef: 'IRD-CHALLAN-99401',
            notes: 'October VAT return filed and settled on time',
          },
          {
            tenantId: tenant._id,
            filingNumber: 'VAT-2026-11',
            periodCode: '2026-11',
            taxAuthority: 'IRD VAT Return (13%)',
            taxableSales: 61800,
            outputVat: 8034,
            taxablePurchases: 24500,
            inputVat: 3185,
            adjustments: -120,
            netTaxPayable: 4729,
            status: 'Filed',
            filedBy: 'Aria Sterling',
            filedAt: new Date('2026-12-04T15:10:00Z'),
            notes: 'Submitted to IRD portal; treasury remittance queued',
          },
        ]);
      }

      // 7. Delivery Drivers & Partners + Enrich DeliveryJobs
      if ((await this.partnerModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.partnerModel.create([
          {
            tenantId: tenant._id,
            partnerCode: 'PRT-FLEET',
            name: 'RestroOS Fleet',
            partnerType: 'Internal Fleet',
            commissionPct: 0,
            avgPickupMinutes: 8,
            slaMinutes: 30,
            webhookEndpoint: 'internal://dispatch/fleet',
            supportPhone: '+1 (800) 555-0140',
            status: 'Connected',
            isActive: true,
          },
          {
            tenantId: tenant._id,
            partnerCode: 'PRT-UBER',
            name: 'UberDirect',
            partnerType: 'Aggregator',
            commissionPct: 16,
            avgPickupMinutes: 11,
            slaMinutes: 35,
            webhookEndpoint: 'https://api.uber.com/v1/eats/webhook',
            supportPhone: '+1 (800) 555-0177',
            status: 'Connected',
            isActive: true,
          },
          {
            tenantId: tenant._id,
            partnerCode: 'PRT-DASH',
            name: 'DoorDash Drive',
            partnerType: '3P Courier',
            commissionPct: 14,
            avgPickupMinutes: 13,
            slaMinutes: 38,
            webhookEndpoint: 'https://openapi.doordash.com/drive/v2/hooks',
            supportPhone: '+1 (855) 973-1040',
            status: 'Connected',
            isActive: true,
          },
          {
            tenantId: tenant._id,
            partnerCode: 'PRT-PATHAO',
            name: 'Pathao Food Express',
            partnerType: 'Aggregator',
            commissionPct: 18,
            avgPickupMinutes: 12,
            slaMinutes: 35,
            webhookEndpoint: 'https://api.pathao.com/food/dispatch',
            supportPhone: '+977 01-5970099',
            status: 'Connected',
            isActive: true,
          },
        ]);
      }

      if ((await this.driverModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.driverModel.create([
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            branchName: mainBranch?.name ?? 'Main Branch',
            driverCode: 'DRV-101',
            fullName: 'Rohan Thapa',
            phone: '+977 980-1122334',
            email: 'rohan.rider@restroos.com',
            vehicleType: 'Motorbike',
            vehiclePlate: 'BA-92-PA-4410',
            zone: 'Downtown & Heritage Core',
            status: 'On Delivery',
            activeJobCount: 1,
            completedCount: 142,
            onTimeRate: 97,
            rating: 4.9,
            currentLocationLabel: 'En route via Durbar Marg',
            isActive: true,
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            branchName: mainBranch?.name ?? 'Main Branch',
            driverCode: 'DRV-102',
            fullName: 'Samira Gurung',
            phone: '+977 980-4455667',
            email: 'samira.rider@restroos.com',
            vehicleType: 'E-Bike',
            vehiclePlate: 'EV-04-KT-118',
            zone: 'Midtown & Embassy District',
            status: 'Available',
            activeJobCount: 0,
            completedCount: 118,
            onTimeRate: 98,
            rating: 4.95,
            currentLocationLabel: mainBranch?.name ?? 'Main Dispatch Bay',
            isActive: true,
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            branchName: mainBranch?.name ?? 'Main Branch',
            driverCode: 'DRV-103',
            fullName: 'Kiran Maharjan',
            phone: '+977 984-7788990',
            email: 'kiran.rider@restroos.com',
            vehicleType: 'Scooter',
            vehiclePlate: 'BA-88-PA-7721',
            zone: 'Lakeside & South Ring',
            status: 'Available',
            activeJobCount: 0,
            completedCount: 95,
            onTimeRate: 94,
            rating: 4.8,
            currentLocationLabel: mainBranch?.name ?? 'Main Dispatch Bay',
            isActive: true,
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            branchName: mainBranch?.name ?? 'Main Branch',
            driverCode: 'DRV-104',
            fullName: 'Mateo Alvarez',
            phone: '+1 (212) 555-0164',
            email: 'mateo.driver@restroos.com',
            vehicleType: 'Car',
            vehiclePlate: 'NYC-4092-R',
            zone: 'Catering & Bulk Vans',
            status: 'Break',
            activeJobCount: 0,
            completedCount: 64,
            onTimeRate: 96,
            rating: 4.85,
            currentLocationLabel: 'Staging Lot B',
            isActive: true,
          },
        ]);
      }

      const drivers = await this.driverModel.find({ tenantId: tenant._id }).lean().exec();
      const partners = await this.partnerModel.find({ tenantId: tenant._id }).lean().exec();
      const jobs = await this.deliveryModel.find({ tenantId: tenant._id }).exec();
      if (jobs.length === 0) {
        const d0 = drivers[0];
        const d1 = drivers[1];
        const p0 = partners[0];
        const p1 = partners[1];
        await this.deliveryModel.create([
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            branchName: mainBranch?.name ?? 'Main Branch',
            trackingCode: 'TRK-88201',
            orderNumber: 'ORD-DLV-201',
            customerName: 'Ananya Shrestha',
            customerPhone: '+977 981-3344556',
            pickupAddress: mainBranch?.address || 'Flagship Kitchen Dispatch Bay',
            deliveryAddress: 'Lazimpat Diplomatic Lane 14',
            provider: p0?.name ?? 'RestroOS Fleet',
            partnerId: p0 ? String(p0._id) : '',
            driverId: d0 ? String(d0._id) : '',
            riderName: d0?.fullName ?? 'Rohan Thapa',
            riderPhone: d0?.phone ?? '+977 980-1122334',
            etaMinutes: 12,
            deliveryFee: 5.5,
            orderTotal: 64.5,
            paymentStatus: 'Paid',
            priority: 'Priority',
            assignedAt: new Date(Date.now() - 18 * 60 * 1000),
            pickedUpAt: new Date(Date.now() - 8 * 60 * 1000),
            status: 'Out for Delivery',
            trackingEvents: [
              {
                stage: 'Pending Pickup',
                label: 'Dispatch ticket created from kitchen pass',
                locationNote: mainBranch?.name ?? 'Main Kitchen',
                actor: 'KDS Pass',
                timestamp: new Date(Date.now() - 22 * 60 * 1000),
              },
              {
                stage: 'Assigned',
                label: `Assigned to ${d0?.fullName ?? 'Rohan Thapa'}`,
                locationNote: 'Dispatch Desk',
                actor: 'Devon Ortiz',
                timestamp: new Date(Date.now() - 18 * 60 * 1000),
              },
              {
                stage: 'Out for Delivery',
                label: 'Rider departed kitchen bay',
                locationNote: 'Durbar Marg Corridor',
                actor: d0?.fullName ?? 'Rohan Thapa',
                timestamp: new Date(Date.now() - 8 * 60 * 1000),
              },
            ],
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            branchName: mainBranch?.name ?? 'Main Branch',
            trackingCode: 'TRK-88202',
            orderNumber: 'ORD-DLV-202',
            customerName: 'Daniel Mercer',
            customerPhone: '+1 (212) 555-0133',
            pickupAddress: mainBranch?.address || 'Flagship Kitchen Dispatch Bay',
            deliveryAddress: '780 Parkview Tower Suite 9B',
            provider: p1?.name ?? 'UberDirect',
            partnerId: p1 ? String(p1._id) : '',
            riderName: 'Pending Assignment',
            etaMinutes: 25,
            deliveryFee: 4.5,
            orderTotal: 48.0,
            paymentStatus: 'Paid',
            priority: 'Standard',
            status: 'Pending Pickup',
            trackingEvents: [
              {
                stage: 'Pending Pickup',
                label: 'Order bagged at thermal pass, awaiting courier',
                locationNote: mainBranch?.name ?? 'Main Kitchen',
                actor: 'System Dispatch',
                timestamp: new Date(Date.now() - 6 * 60 * 1000),
              },
            ],
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            branchName: mainBranch?.name ?? 'Main Branch',
            trackingCode: 'TRK-88198',
            orderNumber: 'ORD-DLV-198',
            customerName: 'Nisha Kapoor',
            customerPhone: '+977 985-2211990',
            pickupAddress: mainBranch?.address || 'Flagship Kitchen Dispatch Bay',
            deliveryAddress: 'Jhamsikhel Garden Villa 7',
            provider: p0?.name ?? 'RestroOS Fleet',
            partnerId: p0 ? String(p0._id) : '',
            driverId: d1 ? String(d1._id) : '',
            riderName: d1?.fullName ?? 'Samira Gurung',
            riderPhone: d1?.phone ?? '',
            etaMinutes: 0,
            deliveryFee: 5.0,
            orderTotal: 92.4,
            paymentStatus: 'Paid',
            priority: 'VIP',
            assignedAt: new Date(Date.now() - 75 * 60 * 1000),
            pickedUpAt: new Date(Date.now() - 65 * 60 * 1000),
            deliveredAt: new Date(Date.now() - 42 * 60 * 1000),
            status: 'Delivered',
            proofOfDelivery: {
              recipientName: 'Nisha Kapoor',
              method: 'Handed to Guest + Photo',
              note: 'Delivered warm with extra chutney packs',
              timestamp: new Date(Date.now() - 42 * 60 * 1000),
            },
            trackingEvents: [
              {
                stage: 'Pending Pickup',
                label: 'Ticket queued for thermal packaging',
                locationNote: mainBranch?.name ?? 'Main Kitchen',
                actor: 'System',
                timestamp: new Date(Date.now() - 80 * 60 * 1000),
              },
              {
                stage: 'Delivered',
                label: 'Handed to Nisha Kapoor',
                locationNote: 'Jhamsikhel Garden Villa 7',
                actor: d1?.fullName ?? 'Samira Gurung',
                timestamp: new Date(Date.now() - 42 * 60 * 1000),
              },
            ],
          },
        ]);
      } else {
        for (let idx = 0; idx < jobs.length; idx++) {
          const j = jobs[idx]!;
          let dirty = false;
          if (!j.trackingCode) {
            j.trackingCode = `TRK-${String(88100 + idx)}`;
            dirty = true;
          }
          if (!j.branchName && mainBranch) {
            j.branchName = mainBranch.name;
            dirty = true;
          }
          if (!j.trackingEvents || j.trackingEvents.length === 0) {
            j.trackingEvents = [
              {
                stage: j.status || 'Pending Pickup',
                label: `Job tracked at stage: ${j.status || 'Pending Pickup'}`,
                locationNote: j.deliveryAddress,
                actor: j.riderName || 'Dispatch',
                timestamp: new Date(),
              },
            ];
            dirty = true;
          }
          if (dirty) await j.save();
        }
      }

      // 8. Catering Suite Catalogs & Workflow
      if ((await this.catPackageModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.catPackageModel.create([
          {
            tenantId: tenant._id,
            packageCode: 'PKG-ESS',
            name: 'Essential Executive Luncheon',
            tier: 'Essential',
            pricePerGuest: 38,
            costPerGuest: 14,
            minGuests: 20,
            serviceStyle: 'Buffet',
            includedCourses: ['Artisan Salad', '2 Hot Entrees', 'Hearth Breads', 'Seasonal Tart'],
            includedEquipment: ['Brass Chafing Dishes', 'Bamboo Serving Ware'],
            staffRatioGuestsPerServer: 20,
            description: 'Streamlined boardroom and corporate workshop buffet spread.',
            isActive: true,
          },
          {
            tenantId: tenant._id,
            packageCode: 'PKG-SIG',
            name: 'Signature Heritage Banquet',
            tier: 'Signature',
            pricePerGuest: 58,
            costPerGuest: 21,
            minGuests: 40,
            serviceStyle: 'Plated',
            includedCourses: ['Passed Canapes', 'Appetizer', 'Dual Entree', 'Artisan Dessert', 'Espresso Bar'],
            includedEquipment: ['Copper Chafers', 'Crystal Stemware', 'Ivory Table Linens'],
            staffRatioGuestsPerServer: 14,
            description: 'Full-service plated banquet tailored for galas and milestone celebrations.',
            isActive: true,
          },
          {
            tenantId: tenant._id,
            packageCode: 'PKG-ROY',
            name: 'Royal Chef Tasting & Live Grill',
            tier: 'Royal',
            pricePerGuest: 88,
            costPerGuest: 31,
            minGuests: 50,
            serviceStyle: 'Cocktail & Canapés',
            includedCourses: ['Raw & Tartare Station', 'Wood-Fired Live Carving', '5-Course Tasting', 'Craft Cocktail Bar'],
            includedEquipment: ['Portable Wood-Fire Grill', 'Custom Marble Buffet', 'Riedel Glassware'],
            staffRatioGuestsPerServer: 10,
            description: 'White-glove culinary theatre with live chef stations and sommelier service.',
            isActive: true,
          },
        ]);
      }

      if ((await this.catMenuModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.catMenuModel.create([
          {
            tenantId: tenant._id,
            menuCode: 'CMN-GALA',
            name: 'Autumn Spice & Hearth Gala Menu',
            cuisineStyle: 'Modern Himalayan & Continental',
            courseType: '3-Course Plated Banquet',
            pricePerGuest: 58,
            foodCostPerGuest: 19.5,
            items: [
              { name: 'Roasted Cauliflower & Saffron Veloute', course: 'Starter', dietaryTag: 'GF, Veg', allergens: 'Dairy', portionNote: '180ml' },
              { name: 'Charred Lamb Medallions with Timur Jus', course: 'Main', dietaryTag: 'GF', allergens: 'None', portionNote: '220g' },
              { name: 'Truffle Wild Mushroom Risotto', course: 'Main (Veg)', dietaryTag: 'GF, Veg', allergens: 'Dairy', portionNote: '240g' },
              { name: 'Dark Chocolate Cardamom Marquise', course: 'Dessert', dietaryTag: 'Veg', allergens: 'Dairy, Eggs', portionNote: '120g' },
            ],
            isActive: true,
          },
          {
            tenantId: tenant._id,
            menuCode: 'CMN-BRUNCH',
            name: 'Artisan Bakery & Espresso Cocktail Menu',
            cuisineStyle: 'Patisserie & Bistro',
            courseType: 'Cocktail & Grazing Table',
            pricePerGuest: 42,
            foodCostPerGuest: 14.0,
            items: [
              { name: 'Smoked Salmon Brioche Tartines', course: 'Canape', dietaryTag: 'Pescatarian', allergens: 'Gluten, Fish', portionNote: '2 pcs/guest' },
              { name: 'Pistachio & Rosewater Croissant Bites', course: 'Pastry', dietaryTag: 'Veg', allergens: 'Gluten, Tree Nuts', portionNote: '2 pcs/guest' },
              { name: 'Cold-Brew Tonic & Espresso Martini Flight', course: 'Beverage', dietaryTag: 'Vegan', allergens: 'None', portionNote: '2 pours/guest' },
            ],
            isActive: true,
          },
        ]);
      }

      if ((await this.catEquipmentModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.catEquipmentModel.create([
          {
            tenantId: tenant._id,
            itemCode: 'EQP-CHF-01',
            name: 'Copper Induction Chafing Dish Set (8L)',
            category: 'Chafing & Heating',
            totalQty: 24,
            allocatedQty: 6,
            unitRentalRate: 18,
            replacementCost: 190,
            condition: 'Excellent',
            notes: 'Includes fuel holders and GN 1/1 insert pans',
          },
          {
            tenantId: tenant._id,
            itemCode: 'EQP-GLS-02',
            name: 'Crystal Wine & Champagne Flute Crate (25pc)',
            category: 'Tableware & Glass',
            totalQty: 30,
            allocatedQty: 8,
            unitRentalRate: 22,
            replacementCost: 160,
            condition: 'Excellent',
            notes: 'Padded transport racks',
          },
          {
            tenantId: tenant._id,
            itemCode: 'EQP-CAM-03',
            name: 'Insulated Cambro Hot-Box Carrier',
            category: 'Transport & Warmers',
            totalQty: 14,
            allocatedQty: 3,
            unitRentalRate: 28,
            replacementCost: 340,
            condition: 'Good',
            notes: 'Holds 6 full hotel pans at 72°C for 4+ hours',
          },
          {
            tenantId: tenant._id,
            itemCode: 'EQP-ESP-04',
            name: 'Mobile Dual-Group Espresso Bar Cart',
            category: 'Bar & Beverage',
            totalQty: 4,
            allocatedQty: 1,
            unitRentalRate: 220,
            replacementCost: 4200,
            condition: 'Excellent',
            notes: 'Self-contained water tank + 220V power cord',
          },
        ]);
      }

      if ((await this.catInquiryModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        await this.catInquiryModel.create([
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            inquiryNumber: 'INQ-2026-401',
            clientName: 'Sora Takahashi',
            organization: 'Kyoto Design Collective',
            contactEmail: 'sora@kyotodesign.io',
            contactPhone: '+1 (415) 555-0192',
            eventType: 'Product Launch Reception',
            eventDate: '2026-12-28',
            venuePreference: 'Skyline Atrium Loft',
            estimatedGuests: 120,
            estimatedBudget: 7800,
            dietaryNotes: '25% vegetarian/vegan canapes, nut-free dessert bar',
            assignedCoordinator: 'Elena Vance',
            status: 'Qualified',
            notes: 'Client requested live espresso cart + passed hors d oeuvres',
          },
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            inquiryNumber: 'INQ-2026-402',
            clientName: 'Dr. Kavita Rao',
            organization: 'South Asia Medical Forum',
            contactEmail: 'k.rao@samf.org',
            contactPhone: '+977 980-8899001',
            eventType: 'Annual Awards Dinner',
            eventDate: '2027-01-14',
            venuePreference: 'Grand Heritage Ballroom',
            estimatedGuests: 240,
            estimatedBudget: 15500,
            dietaryNotes: 'Halal & Jain plated alternatives required for 40 guests',
            assignedCoordinator: 'Aria Sterling',
            status: 'New',
            notes: 'Tasting session proposed for Dec 18',
          },
        ]);
      }

      const packages = await this.catPackageModel.find({ tenantId: tenant._id }).lean().exec();
      const catMenus = await this.catMenuModel.find({ tenantId: tenant._id }).lean().exec();
      const equipList = await this.catEquipmentModel.find({ tenantId: tenant._id }).lean().exec();

      if ((await this.catQuoteModel.countDocuments({ tenantId: tenant._id }).exec()) === 0) {
        const sigPkg = packages.find((p) => p.tier === 'Signature') ?? packages[0];
        const galaMenu = catMenus[0];
        await this.catQuoteModel.create([
          {
            tenantId: tenant._id,
            branchId: mainBranch?._id,
            quoteNumber: 'QT-2026-501',
            clientName: 'Sora Takahashi — Kyoto Design Collective',
            contactEmail: 'sora@kyotodesign.io',
            eventName: 'Kyoto Design Winter Launch Gala',
            eventDate: '2026-12-28',
            venueAddress: '450 Skyline Atrium Loft, Floor 12',
            guestCount: 120,
            packageId: sigPkg ? String(sigPkg._id) : '',
            packageName: sigPkg?.name ?? 'Signature Heritage Banquet',
            menuId: galaMenu ? String(galaMenu._id) : '',
            menuName: galaMenu?.name ?? 'Autumn Spice & Hearth Gala Menu',
            lineItems: [
              {
                category: 'Package & Menu',
                description: 'Signature Heritage Banquet (120 guests)',
                qty: 120,
                unitPrice: 58,
                unitCost: 21,
                totalPrice: 6960,
                totalCost: 2520,
              },
              {
                category: 'Equipment & Bar',
                description: 'Mobile Dual-Group Espresso Bar Cart + Barista Setup',
                qty: 1,
                unitPrice: 480,
                unitCost: 140,
                totalPrice: 480,
                totalCost: 140,
              },
              {
                category: 'Service Staff',
                description: '8 Service Captains & Banquet Servers (6 hrs)',
                qty: 8,
                unitPrice: 110,
                unitCost: 75,
                totalPrice: 880,
                totalCost: 600,
              },
            ],
            subtotal: 8320,
            taxRate: 13,
            taxAmount: 1081.6,
            totalQuoteValue: 9401.6,
            estimatedCost: 3260,
            projectedMarginPct: 60.8,
            validUntil: '2026-12-18',
            status: 'Sent',
            notes: 'Includes tasting for 4 executives prior to final lock-in',
          },
        ]);
      }

      // Enrich or seed CateringEvents + link Contract
      const existingEvents = await this.cateringModel.find({ tenantId: tenant._id }).exec();
      if (existingEvents.length === 0) {
        const createdEvt = await this.cateringModel.create({
          tenantId: tenant._id,
          branchId: mainBranch?._id,
          eventNumber: 'EVT-2026-101',
          eventName: 'Himalayan Tech Summit Gala Dinner',
          clientName: 'Himalayan Tech Summit Org',
          clientContact: 'accounts@himalayansummit.org · +977 980-2233445',
          eventDate: '2026-12-19',
          eventStartTime: '18:30',
          eventEndTime: '22:30',
          venueAddress: 'Yak & Yeti Durbar Ballroom, Kathmandu',
          guestCount: 180,
          packageName: 'Signature Heritage Banquet',
          menuName: 'Autumn Spice & Hearth Gala Menu',
          serviceStyle: 'Plated',
          coordinatorName: 'Elena Vance',
          totalValue: 11187,
          depositPaid: 4500,
          status: 'Confirmed',
          costs: [
            { category: 'Food & Ingredients', description: 'Banquet proteins, produce & saffron', budgetedAmount: 3100, actualAmount: 2940 },
            { category: 'Labor', description: '12 banquet servers + 3 plating chefs', budgetedAmount: 1150, actualAmount: 1150 },
            { category: 'Equipment', description: 'Chafing, crystal stemware & Cambros', budgetedAmount: 420, actualAmount: 380 },
            { category: 'Logistics', description: 'Refrigerated box van round-trip', budgetedAmount: 180, actualAmount: 175 },
          ],
          equipmentAllocations: equipList.slice(0, 3).map((eq, idx) => ({
            equipmentId: String(eq._id),
            itemName: eq.name,
            qty: idx === 0 ? 6 : idx === 1 ? 8 : 3,
            status: 'Reserved' as const,
            rentalFee: eq.unitRentalRate * (idx === 0 ? 6 : idx === 1 ? 8 : 3),
          })),
          staffAssignments: [
            { staffName: 'Marcus Chen', role: 'Executive Event Chef', shiftStart: '14:00', shiftEnd: '23:00', payRate: 240, status: 'Confirmed' as const },
            { staffName: 'Sienna Brooks', role: 'Floor Captain', shiftStart: '16:00', shiftEnd: '23:30', payRate: 180, status: 'Confirmed' as const },
            { staffName: 'Arjun Adhikari', role: 'Lead Banquet Server', shiftStart: '16:30', shiftEnd: '23:00', payRate: 120, status: 'Scheduled' as const },
          ],
          productionTasks: [
            { taskCode: 'PREP-101', dishOrPrepName: 'Charred Lamb Medallions (Sous-Vide Prep)', department: 'Hot Line', targetQty: 185, unit: 'portions', dueTime: '2026-12-19 14:30', assignedChef: 'Marcus Chen', status: 'In Prep' as const },
            { taskCode: 'PREP-102', dishOrPrepName: 'Cardamom Chocolate Marquise Plated', department: 'Pastry Lab', targetQty: 190, unit: 'portions', dueTime: '2026-12-19 15:00', assignedChef: 'Pastry Sous', status: 'Ready' as const },
          ],
          logistics: {
            dispatchVehicle: 'RestroOS Chiller Van #1 (BA-14-CHA-902)',
            driverName: 'Mateo Alvarez',
            loadTime: '15:30',
            departureTime: '16:00',
            setupTime: '16:45',
            teardownTime: '22:45',
            routeNotes: 'Use East Service Ramp; notify ballroom steward on arrival',
            dispatchStatus: 'Pending' as const,
          },
          notes: 'Stage AV podium welcome course 15 minutes before keynote wrap.',
        });

        await this.catContractModel.create({
          tenantId: tenant._id,
          contractNumber: 'CTR-2026-101',
          eventId: String(createdEvt._id),
          eventName: createdEvt.eventName,
          clientName: createdEvt.clientName,
          eventDate: createdEvt.eventDate,
          contractValue: createdEvt.totalValue,
          depositRequired: 3500,
          depositPaid: 4500,
          termsSummary: '30% deposit received; balance due 48 hours before Dec 19 service.',
          cancellationPolicy: 'Full refund 14+ days prior; 50% credit 7-13 days prior.',
          signedByClient: 'Ramesh Bhandari (Summit Director)',
          signedAt: new Date('2026-12-01T16:40:00Z'),
          status: 'Signed',
        });
      } else {
        for (let i = 0; i < existingEvents.length; i++) {
          const ev = existingEvents[i]!;
          let dirty = false;
          if (!ev.eventNumber) {
            ev.eventNumber = `EVT-2026-${101 + i}`;
            dirty = true;
          }
          if (!ev.costs || ev.costs.length === 0) {
            ev.costs = [
              {
                category: 'Food & Ingredients',
                description: `${ev.packageName} culinary provisions`,
                budgetedAmount: Math.round(ev.totalValue * 0.32),
                actualAmount: Math.round(ev.totalValue * 0.30),
              },
              {
                category: 'Labor',
                description: 'On-site culinary & banquet floor brigade',
                budgetedAmount: Math.round(ev.totalValue * 0.14),
                actualAmount: Math.round(ev.totalValue * 0.13),
              },
              {
                category: 'Equipment',
                description: 'Chafing, tableware & warmers',
                budgetedAmount: Math.round(ev.totalValue * 0.05),
                actualAmount: Math.round(ev.totalValue * 0.05),
              },
            ];
            dirty = true;
          }
          if (!ev.productionTasks || ev.productionTasks.length === 0) {
            ev.productionTasks = [
              {
                taskCode: `PREP-${201 + i}`,
                dishOrPrepName: `${ev.packageName} — Batch Prep & Garnish`,
                department: 'Banquet Kitchen',
                targetQty: ev.guestCount,
                unit: 'guests',
                dueTime: `${ev.eventDate} 14:00`,
                assignedChef: 'Marcus Chen',
                status: 'Pending',
              },
            ];
            dirty = true;
          }
          if (!ev.staffAssignments || ev.staffAssignments.length === 0) {
            ev.staffAssignments = [
              {
                staffName: 'Marcus Chen',
                role: 'Lead Event Chef',
                shiftStart: '14:00',
                shiftEnd: '22:30',
                payRate: 220,
                status: 'Confirmed',
              },
              {
                staffName: 'Sienna Brooks',
                role: 'Banquet Captain',
                shiftStart: '16:00',
                shiftEnd: '23:00',
                payRate: 165,
                status: 'Scheduled',
              },
            ];
            dirty = true;
          }
          if (!ev.logistics || !ev.logistics.dispatchVehicle) {
            ev.logistics = {
              dispatchVehicle: 'RestroOS Event Van #1',
              driverName: 'Mateo Alvarez',
              loadTime: '15:00',
              departureTime: '15:45',
              setupTime: '16:30',
              teardownTime: '22:30',
              routeNotes: 'Confirm loading dock clearance with venue coordinator',
              dispatchStatus: 'Pending',
            };
            dirty = true;
          }
          if (dirty) await ev.save();
        }

        if ((await this.catContractModel.countDocuments({ tenantId: tenant._id }).exec()) === 0 && existingEvents[0]) {
          const firstEv = existingEvents[0];
          await this.catContractModel.create({
            tenantId: tenant._id,
            contractNumber: 'CTR-2026-101',
            eventId: String(firstEv._id),
            eventName: firstEv.eventName,
            clientName: firstEv.clientName,
            eventDate: firstEv.eventDate,
            contractValue: firstEv.totalValue,
            depositRequired: Math.round(firstEv.totalValue * 0.3),
            depositPaid: firstEv.depositPaid,
            termsSummary: '30% deposit due upon signing; final headcount & balance 48h prior.',
            cancellationPolicy: 'Full refund 14+ days prior; 50% credit 7-13 days prior.',
            signedByClient: firstEv.clientName,
            signedAt: new Date(),
            status: 'Signed',
          });
        }
      }
    }
  }

  private async ensurePlatformBootstrapAndMigration(): Promise<void> {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const fallbackHash = envPasscode
      ? hashPassword(envPasscode)
      : hashPassword('restro-unclaimed-initial-placeholder');

    const saffronTenant = await this.tenantModel.findOne({ slug: 'saffron-hearth' }).lean().exec();
    const isAlreadyBootstrapped = Boolean(envPasscode || saffronTenant?.isClaimed);

    // 1. Global settings singleton
    let globalSettings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).exec();
    if (!globalSettings) {
      globalSettings = await this.globalSettingsModel.create({
        key: 'GLOBAL',
        appName: 'RestroOS',
        supportEmail: 'support@restroos.com',
        maintenanceMode: false,
        maintenanceMessage:
          'Platform is undergoing scheduled maintenance. Please check back shortly.',
        defaultCurrency: 'NPR',
        defaultTimezone: 'Asia/Kathmandu',
        defaultTaxRate: 13,
        isBootstrapped: isAlreadyBootstrapped,
        securityPolicy: {
          minPasswordLength: 8,
          requireUppercaseAndNumber: false,
          enforceTwoFactorForAdmins: false,
          sessionTimeoutMinutes: 480,
          maxFailedLogins: 5,
          allowCustomRoles: true,
        },
        defaultFeatureMatrix: { ...DEFAULT_TENANT_FEATURES },
      });
    } else if (isAlreadyBootstrapped && !globalSettings.isBootstrapped) {
      globalSettings.isBootstrapped = true;
      await globalSettings.save();
    }

    // 2. Global SUPER_ADMIN Role (tenantId unset/null)
    let globalSuperAdminRole = await this.roleModel
      .findOne({
        key: RoleKey.SUPER_ADMIN,
        $or: [{ tenantId: null }, { tenantId: { $exists: false } }],
      })
      .exec();
    if (!globalSuperAdminRole) {
      globalSuperAdminRole = await this.roleModel.create({
        key: RoleKey.SUPER_ADMIN,
        name: 'Platform Super Admin',
        description:
          'Global platform governance, tenant lifecycle, support help desk, broadcasts, security, and cross-tenant administration.',
        permissions: [...ALL_PERMISSIONS],
        isSystem: true,
      });
    } else {
      globalSuperAdminRole.permissions = [...ALL_PERMISSIONS];
      globalSuperAdminRole.isSystem = true;
      await globalSuperAdminRole.save();
    }

    // Remove any legacy tenant-scoped SUPER_ADMIN role records
    await this.roleModel
      .deleteMany({ key: RoleKey.SUPER_ADMIN, tenantId: { $ne: null, $exists: true } })
      .exec();

    // 3. Migrate legacy SUPER_ADMIN bound to a tenant -> demote to TENANT_OWNER, create standalone SUPER_ADMIN
    const legacyTenantSuperAdmin = await this.userModel
      .findOne({ roleKey: RoleKey.SUPER_ADMIN, tenantId: { $ne: null, $exists: true } })
      .lean()
      .exec();
    let carriedHash = fallbackHash;
    if (legacyTenantSuperAdmin) {
      carriedHash = legacyTenantSuperAdmin.passwordHash || fallbackHash;
      await this.userModel.collection.updateOne(
        { _id: legacyTenantSuperAdmin._id },
        { $set: { roleKey: RoleKey.TENANT_OWNER, isOwner: true } }
      );
    }

    const standaloneSuperAdmin = await this.userModel
      .findOne({ roleKey: RoleKey.SUPER_ADMIN })
      .lean()
      .exec();
    if (!standaloneSuperAdmin) {
      await this.userModel.create({
        name: 'Platform Super Admin',
        email: 'superadmin@restroos.com',
        passwordHash: envPasscode ? hashPassword(envPasscode) : carriedHash,
        roleKey: RoleKey.SUPER_ADMIN,
        phone: '+1 (800) 555-0199',
        avatarUrl: '/src/assets/images/avatar.jpg',
        isActive: true,
        isOwner: false,
        isEmailVerified: true,
      });
    }

    // 4. Sync all tenants: featureMatrix, all 7 tenant system roles, single TENANT_OWNER & TENANT_ADMIN + sample staff
    const roleMeta: Record<Exclude<RoleKey, RoleKey.SUPER_ADMIN>, { name: string; description: string }> = {
      [RoleKey.TENANT_OWNER]: {
        name: 'Hospitality Owner',
        description: 'Complete tenant operations, finance, theme, payroll, and all-branch management.',
      },
      [RoleKey.TENANT_ADMIN]: {
        name: 'Tenant Administrator',
        description: 'Manages tenant settings, branches, users, roles, and operational configurations.',
      },
      [RoleKey.GENERAL_MANAGER]: {
        name: 'General Manager',
        description: 'Branch operations, staff scheduling, inventory, reservations, and reconciliation.',
      },
      [RoleKey.CHEF_KITCHEN]: {
        name: 'Executive Chef / KDS Lead',
        description: 'Kitchen display queue, production batches, catering, procurement, and inventory.',
      },
      [RoleKey.CASHIER_POS]: {
        name: 'Cashier & POS Specialist',
        description: 'Front-of-house POS terminal, retail, tables, payments, and customer loyalty.',
      },
      [RoleKey.HR_PAYROLL]: {
        name: 'HR & Payroll Director',
        description: 'Employees, departments, leave approvals, finance, and payroll runs.',
      },
      [RoleKey.DELIVERY_LEAD]: {
        name: 'Online & Delivery Dispatcher',
        description: 'Online aggregator orders, rider dispatch, and delivery tracking.',
      },
    };

    const allTenants = await this.tenantModel.find().exec();
    for (const tenant of allTenants) {
      if (!tenant.featureMatrix || Object.keys(tenant.featureMatrix).length === 0) {
        tenant.featureMatrix = { ...DEFAULT_TENANT_FEATURES };
        await tenant.save();
      }

      const branches = await this.branchModel
        .find({ tenantId: tenant._id })
        .sort({ isFlagship: -1, createdAt: 1 })
        .lean()
        .exec();
      const flagshipBranch = branches[0];

      // Ensure all 7 tenant system roles exist
      for (const rk of Object.keys(roleMeta) as Array<Exclude<RoleKey, RoleKey.SUPER_ADMIN>>) {
        const existingRole = await this.roleModel.findOne({ tenantId: tenant._id, key: rk }).exec();
        const desiredPerms = ROLE_DEFAULT_PERMISSIONS[rk];
        if (!existingRole) {
          await this.roleModel.create({
            tenantId: tenant._id,
            key: rk,
            name: roleMeta[rk].name,
            description: roleMeta[rk].description,
            permissions: [...desiredPerms],
            isSystem: true,
          });
        } else {
          const merged = Array.from(
            new Set([
              ...existingRole.permissions.filter((p) => p !== 'platform:manage'),
              ...desiredPerms,
            ])
          );
          if (merged.length !== existingRole.permissions.length || !existingRole.isSystem) {
            existingRole.permissions = merged;
            existingRole.isSystem = true;
            await existingRole.save();
          }
        }
      }

      const demoRoleUsers: Array<{
        email: string;
        name: string;
        roleKey: RoleKey;
        branchId: Types.ObjectId | undefined;
        password: string;
        isOwner?: boolean;
      }> =
        tenant.slug === 'saffron-hearth'
          ? [
              {
                email: 'owner@saffronhearth.com',
                name: 'Elena Vance',
                roleKey: RoleKey.TENANT_OWNER,
                branchId: flagshipBranch?._id,
                password: envPasscode || 'OwnerPass#2026',
                isOwner: true,
              },
              {
                email: 'admin@saffronhearth.com',
                name: 'Aria Sterling',
                roleKey: RoleKey.TENANT_ADMIN,
                branchId: flagshipBranch?._id,
                password: envPasscode || 'AdminPass#2026',
              },
              {
                email: 'gm@saffronhearth.com',
                name: 'Sienna Brooks',
                roleKey: RoleKey.GENERAL_MANAGER,
                branchId: branches[0]?._id ?? flagshipBranch?._id,
                password: envPasscode || 'ManagerPass#2026',
              },
              {
                email: 'chef@saffronhearth.com',
                name: 'Marcus Chen',
                roleKey: RoleKey.CHEF_KITCHEN,
                branchId: branches[1]?._id ?? flagshipBranch?._id,
                password: envPasscode || 'ChefPass#2026',
              },
              {
                email: 'cashier@saffronhearth.com',
                name: 'Lucas Meyer',
                roleKey: RoleKey.CASHIER_POS,
                branchId: branches[0]?._id ?? flagshipBranch?._id,
                password: envPasscode || 'CashierPass#2026',
              },
              {
                email: 'hr@saffronhearth.com',
                name: 'Priya Sharma',
                roleKey: RoleKey.HR_PAYROLL,
                branchId: branches[1]?._id ?? flagshipBranch?._id,
                password: envPasscode || 'HrPass#2026',
              },
              {
                email: 'delivery@saffronhearth.com',
                name: 'Devon Ortiz',
                roleKey: RoleKey.DELIVERY_LEAD,
                branchId: branches[2]?._id ?? flagshipBranch?._id,
                password: envPasscode || 'DeliveryPass#2026',
              },
            ]
          : tenant.slug === 'noir-bean-kitchens'
            ? [
                {
                  email: 'liam@noirbean.com',
                  name: 'Liam Gallagher',
                  roleKey: RoleKey.TENANT_OWNER,
                  branchId: flagshipBranch?._id,
                  password: envPasscode || 'NoirOwner#2026',
                  isOwner: true,
                },
                {
                  email: 'admin@noirbean.com',
                  name: 'Nadia Patel',
                  roleKey: RoleKey.TENANT_ADMIN,
                  branchId: flagshipBranch?._id,
                  password: envPasscode || 'NoirAdmin#2026',
                },
              ]
            : [];

      for (const spec of demoRoleUsers) {
        const existingUser = await this.userModel.findOne({ email: spec.email }).exec();
        if (!existingUser) {
          await this.userModel.create({
            tenantId: tenant._id,
            branchId: spec.branchId,
            name: spec.name,
            email: spec.email,
            passwordHash: hashPassword(spec.password),
            roleKey: spec.roleKey,
            isActive: true,
            isOwner: Boolean(spec.isOwner),
            isEmailVerified: true,
          });
        } else {
          let dirty = false;
          if (!existingUser.isActive) {
            existingUser.isActive = true;
            dirty = true;
          }
          if (!existingUser.isEmailVerified) {
            existingUser.isEmailVerified = true;
            dirty = true;
          }
          if (spec.isOwner && !existingUser.isOwner) {
            existingUser.isOwner = true;
            dirty = true;
          }
          const holdsPlaceholder =
            !existingUser.passwordHash ||
            verifyPassword('restro-unclaimed-initial-placeholder', existingUser.passwordHash) ||
            (!envPasscode && verifyPassword('SuperAdmin#2026', existingUser.passwordHash));
          if (holdsPlaceholder) {
            existingUser.passwordHash = hashPassword(spec.password);
            dirty = true;
          }
          if (dirty) {
            await existingUser.save();
          }
        }
      }

      // Ensure TENANT_OWNER exists (at least 1) for any custom/newly created tenants
      const ownerUser = await this.userModel
        .findOne({ tenantId: tenant._id, roleKey: RoleKey.TENANT_OWNER })
        .exec();
      if (!ownerUser) {
        const ownerEmail = `owner@${tenant.slug}.restroos.com`;
        const emailExists = await this.userModel.findOne({ email: ownerEmail }).lean().exec();
        await this.userModel.create({
          tenantId: tenant._id,
          branchId: flagshipBranch?._id,
          name: `${tenant.name} Owner`,
          email: emailExists ? `owner.${String(tenant._id).slice(-5)}@restroos.com` : ownerEmail,
          passwordHash: hashPassword(envPasscode || 'OwnerPass#2026'),
          roleKey: RoleKey.TENANT_OWNER,
          isActive: true,
          isOwner: true,
          isEmailVerified: true,
        });
      } else if (!ownerUser.isOwner) {
        ownerUser.isOwner = true;
        await ownerUser.save();
      }

      // Ensure TENANT_ADMIN exists (at least 1) for any custom/newly created tenants
      const adminUser = await this.userModel
        .findOne({ tenantId: tenant._id, roleKey: RoleKey.TENANT_ADMIN })
        .exec();
      if (!adminUser) {
        const adminEmail = `admin@${tenant.slug}.restroos.com`;
        const emailExists = await this.userModel.findOne({ email: adminEmail }).lean().exec();
        await this.userModel.create({
          tenantId: tenant._id,
          branchId: flagshipBranch?._id,
          name: `${tenant.name} Admin`,
          email: emailExists ? `admin.${String(tenant._id).slice(-5)}@restroos.com` : adminEmail,
          passwordHash: hashPassword(envPasscode || 'AdminPass#2026'),
          roleKey: RoleKey.TENANT_ADMIN,
          isActive: true,
          isOwner: false,
          isEmailVerified: true,
        });
      }
    }

    // 4b. Seed database-backed SubscriptionPlan catalog if empty
    if ((await this.subscriptionPlanModel.countDocuments().exec()) === 0) {
      const planFeaturePresets: Record<string, Record<string, boolean>> = {
        'starter-bistro': {
          ...DEFAULT_TENANT_FEATURES,
          catering: false,
          production: false,
          payroll: false,
          procurement: false,
          integrations: false,
        },
        'growth-multi-branch': {
          ...DEFAULT_TENANT_FEATURES,
          production: false,
          payroll: false,
        },
        'enterprise-hospitality': { ...DEFAULT_TENANT_FEATURES },
        'flagship-unlimited': { ...DEFAULT_TENANT_FEATURES },
      };

      await this.subscriptionPlanModel.create(
        SUBSCRIPTION_PLANS.map((plan, idx) => ({
          code: plan.id,
          name: plan.name,
          tagline: plan.tagline,
          monthlyPrice: plan.monthlyPrice,
          annualPrice: plan.annualPrice,
          maxBranches: plan.maxBranches,
          maxUsers: plan.maxUsers,
          features: [...plan.features],
          featureMatrix: planFeaturePresets[plan.id] ?? { ...DEFAULT_TENANT_FEATURES },
          isActive: true,
          sortOrder: idx + 1,
        }))
      );
    }

    // 5. Seed initial Help Desk support tickets if empty (branch-scoped)
    if ((await this.supportTicketModel.countDocuments().exec()) === 0 && allTenants.length > 0) {
      const t1 = allTenants.find((t) => t.slug === 'saffron-hearth') ?? allTenants[0]!;
      const t2 = allTenants.find((t) => t.slug === 'noir-bean-kitchens') ?? allTenants[0]!;
      const [t1Flagship, t2Flagship] = await Promise.all([
        this.branchModel.findOne({ tenantId: t1._id }).sort({ isFlagship: -1, createdAt: 1 }).lean().exec(),
        this.branchModel.findOne({ tenantId: t2._id }).sort({ isFlagship: -1, createdAt: 1 }).lean().exec(),
      ]);
      await this.supportTicketModel.create([
        {
          tenantId: t1._id,
          tenantName: t1.name,
          branchId: t1Flagship?._id,
          branchName: t1Flagship?.name ?? 'Main Branch',
          branchCode: t1Flagship?.code ?? '',
          ticketNumber: 'SUP-2026-101',
          subject: 'IRD CBMS VAT webhook latency spike during dinner rush',
          description:
            'Two IRD invoice sync callbacks took over 4 seconds between 19:30 and 20:15 at Downtown Flagship Bistro.',
          category: 'Technical',
          priority: 'High',
          status: 'In Progress',
          createdByName: 'Aria Sterling',
          createdByEmail: 'admin@saffronhearth.com',
          assignedToName: 'Platform Super Admin',
          comments: [
            {
              authorName: 'Aria Sterling',
              authorRole: 'Tenant Administrator',
              isPlatformStaff: false,
              message: 'Attached invoice prefix batch timestamps for review.',
              createdAt: new Date(Date.now() - 3600 * 1000 * 4),
            },
            {
              authorName: 'Platform Super Admin',
              authorRole: 'Platform Super Admin',
              isPlatformStaff: true,
              message: 'Inspecting CBMS retry queue metrics and increasing connection pool timeout.',
              createdAt: new Date(Date.now() - 3600 * 1000 * 2),
            },
          ],
        },
        {
          tenantId: t2._id,
          tenantName: t2.name,
          branchId: t2Flagship?._id,
          branchName: t2Flagship?.name ?? 'Main Branch',
          branchCode: t2Flagship?.code ?? '',
          ticketNumber: 'SUP-2026-102',
          subject: 'Requesting branch quota increase for Midtown expansion',
          description:
            'We are opening 2 new ghost kitchen hubs next month and need guidance on upgrading from Growth Multi-Branch.',
          category: 'Billing',
          priority: 'Medium',
          status: 'Open',
          createdByName: 'Liam Gallagher',
          createdByEmail: 'liam@noirbean.com',
          assignedToName: 'Platform Support',
        },
      ]);
    } else {
      // Backfill branchId/branchName/branchCode on existing support tickets missing branch metadata
      const orphanTickets = await this.supportTicketModel
        .find({ $or: [{ branchId: { $exists: false } }, { branchId: null }, { branchName: '' }] })
        .exec();
      for (const tk of orphanTickets) {
        const b = tk.branchId
          ? await this.branchModel.findById(tk.branchId).lean().exec()
          : await this.branchModel.findOne({ tenantId: tk.tenantId }).sort({ isFlagship: -1, createdAt: 1 }).lean().exec();
        if (b) {
          tk.branchId = b._id as Types.ObjectId;
          tk.branchName = b.name;
          tk.branchCode = b.code;
          await tk.save();
        }
      }
    }

    // 6. Seed initial platform broadcast if empty
    if ((await this.broadcastModel.countDocuments().exec()) === 0) {
      await this.broadcastModel.create({
        title: 'Scheduled IRD Compliance Sync Window',
        message:
          'Automated fiscal-year VAT reconciliation checks run nightly at 02:00 UTC with zero POS downtime.',
        severity: 'info',
        targetScope: 'ALL_TENANTS',
        targetTenantIds: [],
        isActive: true,
        createdByName: 'Platform Super Admin',
      });
    }

    // 7. Seed platform-level 3rd-party integration if none exist
    if ((await this.intModel.countDocuments({ scope: 'platform' }).exec()) === 0) {
      await this.intModel.create([
        {
          scope: 'platform',
          providerKey: 'stripe_connect_platform',
          displayName: 'Stripe Connect Billing Gateway',
          category: 'Platform Billing',
          webhookUrl: 'https://api.stripe.com/v1/webhooks',
          accountIdentifier: 'acct_restroos_global',
          isEnabled: true,
          syncStatus: 'Connected',
          lastSyncedAt: new Date(),
        },
        {
          scope: 'platform',
          providerKey: 'smtp_relay_global',
          displayName: 'Transactional Email & 2FA Relay',
          category: 'Platform Communications',
          webhookUrl: 'https://mail.restroos.com/hooks/delivery',
          accountIdentifier: 'noreply@restroos.com',
          isEnabled: true,
          syncStatus: 'Connected',
          lastSyncedAt: new Date(),
        },
      ]);
    }
  }
}
