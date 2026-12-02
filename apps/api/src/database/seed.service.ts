import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { ALL_PERMISSIONS, RoleKey, VenueType } from '@restro/shared';
import { Model } from 'mongoose';
import { hashPassword } from '../common/security.ts';
import {
  AppNotification,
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
  IntegrationConfig,
  InventoryItem,
  KitchenTicket,
  LeaveRequest,
  MarketingCampaign,
  MenuItem,
  PaymentRecord,
  PayrollRun,
  PosOrder,
  ProductionBatch,
  PurchaseOrder,
  ReconciliationRecord,
  Reservation,
  Role,
  SubscriptionRecord,
  Supplier,
  SystemLog,
  Tenant,
  User,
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
    @Inject(getModelToken(ProductionBatch.name)) private readonly batchModel: Model<ProductionBatch>,
    @Inject(getModelToken(DeliveryJob.name)) private readonly deliveryModel: Model<DeliveryJob>,
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(Supplier.name)) private readonly supplierModel: Model<Supplier>,
    @Inject(getModelToken(PurchaseOrder.name)) private readonly poModel: Model<PurchaseOrder>,
    @Inject(getModelToken(Customer.name)) private readonly customerModel: Model<Customer>,
    @Inject(getModelToken(MarketingCampaign.name)) private readonly campaignModel: Model<MarketingCampaign>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(FinancialAccount.name)) private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(ReconciliationRecord.name)) private readonly reconModel: Model<ReconciliationRecord>,
    @Inject(getModelToken(SubscriptionRecord.name)) private readonly subModel: Model<SubscriptionRecord>,
    @Inject(getModelToken(IntegrationConfig.name)) private readonly intModel: Model<IntegrationConfig>,
    @Inject(getModelToken(AppNotification.name)) private readonly notifModel: Model<AppNotification>,
    @Inject(getModelToken(SystemLog.name)) private readonly logModel: Model<SystemLog>,
    @Inject(getModelToken(AuditLog.name)) private readonly auditModel: Model<AuditLog>,
  ) {}

  async onModuleInit(): Promise<void> {
    const existing = await this.tenantModel.countDocuments().exec();
    if (existing > 0) return;

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const isClaimedInitially = Boolean(envPasscode);

    const tenant1 = await this.tenantModel.create({
      name: 'Saffron & Hearth Hospitality',
      slug: 'saffron-hearth',
      venueType: VenueType.RESTAURANT,
      currency: 'USD',
      timezone: 'America/Los_Angeles',
      taxRate: 8.5,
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
        key: RoleKey.SUPER_ADMIN,
        name: 'Platform Super Admin',
        description: 'Full multi-tenant platform control, billing, security, and cross-branch governance.',
        permissions: [...ALL_PERMISSIONS],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.TENANT_OWNER,
        name: 'Hospitality Owner',
        description: 'Complete tenant operations, finance, theme, payroll, and branch management.',
        permissions: ALL_PERMISSIONS.filter((p) => p !== 'platform:manage'),
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.GENERAL_MANAGER,
        name: 'General Manager',
        description: 'Branch operations, staff scheduling, inventory, reservations, and reconciliation.',
        permissions: [
          'pos:read', 'pos:write', 'kitchen:read', 'kitchen:write', 'tables:read', 'tables:write',
          'reservations:read', 'reservations:write', 'catering:read', 'catering:write',
          'production:read', 'production:write', 'online_orders:read', 'online_orders:write',
          'delivery:read', 'delivery:write', 'inventory:read', 'inventory:write',
          'procurement:read', 'procurement:write', 'hr:read', 'finance:read',
          'reconciliation:manage', 'customers:read', 'customers:write', 'marketing:read',
          'files:read', 'files:write', 'reports:read',
        ],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.CHEF_KITCHEN,
        name: 'Executive Chef / KDS Lead',
        description: 'Kitchen display queue, bakery production batches, and ingredient inventory.',
        permissions: ['kitchen:read', 'kitchen:write', 'production:read', 'production:write', 'inventory:read', 'inventory:write', 'procurement:read'],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.CASHIER_POS,
        name: 'Cashier & POS Specialist',
        description: 'Front-of-house POS terminal, tables, payments, and customer loyalty.',
        permissions: ['pos:read', 'pos:write', 'tables:read', 'tables:write', 'reservations:read', 'customers:read', 'customers:write', 'finance:read'],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.HR_PAYROLL,
        name: 'HR & Payroll Director',
        description: 'Employees, departments, designations, leave approvals, and payroll runs.',
        permissions: ['hr:read', 'hr:write', 'payroll:read', 'payroll:write', 'users:read', 'reports:read'],
        isSystem: true,
      },
      {
        tenantId: tenant1._id,
        key: RoleKey.DELIVERY_LEAD,
        name: 'Online & Delivery Dispatcher',
        description: 'Online aggregator orders, rider dispatch, and delivery tracking.',
        permissions: ['online_orders:read', 'online_orders:write', 'delivery:read', 'delivery:write', 'pos:read'],
        isSystem: true,
      },
    ];
    await this.roleModel.create(roleSeeds);
    await this.roleModel.create(
      roleSeeds.map((r) => ({ ...r, tenantId: tenant2._id })),
    );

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
        roleKey: RoleKey.SUPER_ADMIN,
        phone: '+1 (415) 555-0101',
        avatarUrl: '/src/assets/images/restro_hospitality_avatar_1796012072121.jpg',
        isActive: true,
        isOwner: true,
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
      },
    ]);

    const depts = await this.deptModel.create([
      { tenantId: tenant1._id, name: 'Culinary & Hot Line', code: 'DEP-CUL', costCenter: 'CC-101', headName: 'Marcus Chen' },
      { tenantId: tenant1._id, name: 'Bakery & Pastry Lab', code: 'DEP-BAK', costCenter: 'CC-102', headName: 'Claire Moreau' },
      { tenantId: tenant1._id, name: 'Barista & Craft Bar', code: 'DEP-BAR', costCenter: 'CC-103', headName: 'Julian Ross' },
      { tenantId: tenant1._id, name: 'Front of House Service', code: 'DEP-FOH', costCenter: 'CC-104', headName: 'Elena Vance' },
      { tenantId: tenant1._id, name: 'Catering & Events', code: 'DEP-CAT', costCenter: 'CC-105', headName: 'Sienna Brooks' },
      { tenantId: tenant1._id, name: 'Dispatch & Delivery', code: 'DEP-DLV', costCenter: 'CC-106', headName: 'Devon Ortiz' },
    ]);

    await this.desigModel.create([
      { tenantId: tenant1._id, title: 'Executive Chef', departmentId: depts[0]._id, departmentName: 'Culinary & Hot Line', level: 5 },
      { tenantId: tenant1._id, title: 'Master Artisan Baker', departmentId: depts[1]._id, departmentName: 'Bakery & Pastry Lab', level: 4 },
      { tenantId: tenant1._id, title: 'Head Mixologist & Barista', departmentId: depts[2]._id, departmentName: 'Barista & Craft Bar', level: 4 },
      { tenantId: tenant1._id, title: 'Floor General Manager', departmentId: depts[3]._id, departmentName: 'Front of House Service', level: 5 },
      { tenantId: tenant1._id, title: 'POS Lead & Cashier', departmentId: depts[3]._id, departmentName: 'Front of House Service', level: 2 },
      { tenantId: tenant1._id, title: 'Fleet Courier Captain', departmentId: depts[5]._id, departmentName: 'Dispatch & Delivery', level: 3 },
    ]);

    await this.empModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id, branchName: t1b1.name,
        employeeCode: 'EMP-1001', fullName: 'Elena Vance', email: 'owner@saffronhearth.com',
        phone: '+1 (415) 555-0101', departmentName: 'Front of House Service', designationTitle: 'Floor General Manager',
        employmentType: 'Full-Time', baseMonthlySalary: 7400, shiftPattern: 'Day (09:00 - 18:00)', status: 'Active',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id, branchName: t1b1.name,
        employeeCode: 'EMP-1002', fullName: 'Marcus Chen', email: 'chef@saffronhearth.com',
        phone: '+1 (415) 555-0142', departmentName: 'Culinary & Hot Line', designationTitle: 'Executive Chef',
        employmentType: 'Full-Time', baseMonthlySalary: 6800, shiftPattern: 'Split Prep (10:00 - 20:00)', status: 'Active',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id, branchName: t1b2.name,
        employeeCode: 'EMP-1003', fullName: 'Claire Moreau', email: 'claire@saffronhearth.com',
        phone: '+1 (415) 555-0164', departmentName: 'Bakery & Pastry Lab', designationTitle: 'Master Artisan Baker',
        employmentType: 'Full-Time', baseMonthlySalary: 5600, shiftPattern: 'Early Bake (04:30 - 13:00)', status: 'Active',
      },
      {
        tenantId: tenant1._id, branchId: t1b3._id, branchName: t1b3.name,
        employeeCode: 'EMP-1004', fullName: 'Julian Ross', email: 'julian@saffronhearth.com',
        phone: '+1 (415) 555-0177', departmentName: 'Barista & Craft Bar', designationTitle: 'Head Mixologist & Barista',
        employmentType: 'Full-Time', baseMonthlySalary: 5100, shiftPattern: 'Evening (15:00 - 23:30)', status: 'Active',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id, branchName: t1b1.name,
        employeeCode: 'EMP-1005', fullName: 'Hannah Kim', email: 'hannah@saffronhearth.com',
        phone: '+1 (415) 555-0192', departmentName: 'Front of House Service', designationTitle: 'POS Lead & Cashier',
        employmentType: 'Full-Time', baseMonthlySalary: 3800, shiftPattern: 'Evening (14:00 - 22:00)', status: 'Active',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id, branchName: t1b1.name,
        employeeCode: 'EMP-1006', fullName: 'Devon Ortiz', email: 'devon@saffronhearth.com',
        phone: '+1 (415) 555-0133', departmentName: 'Dispatch & Delivery', designationTitle: 'Fleet Courier Captain',
        employmentType: 'Part-Time', baseMonthlySalary: 2900, shiftPattern: 'Dinner Rush (17:00 - 22:30)', status: 'Active',
      },
    ]);

    await this.payrollModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id, periodLabel: 'Nov 2026 — Cycle 2',
        employeeName: 'Elena Vance', employeeCode: 'EMP-1001', departmentName: 'Front of House Service',
        basePay: 3700, overtimeAndTips: 450, deductions: 620, netPay: 3530, status: 'Paid', paidAt: new Date(),
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id, periodLabel: 'Nov 2026 — Cycle 2',
        employeeName: 'Marcus Chen', employeeCode: 'EMP-1002', departmentName: 'Culinary & Hot Line',
        basePay: 3400, overtimeAndTips: 380, deductions: 540, netPay: 3240, status: 'Paid', paidAt: new Date(),
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id, periodLabel: 'Nov 2026 — Cycle 2',
        employeeName: 'Claire Moreau', employeeCode: 'EMP-1003', departmentName: 'Bakery & Pastry Lab',
        basePay: 2800, overtimeAndTips: 210, deductions: 410, netPay: 2600, status: 'Pending',
      },
    ]);

    await this.leaveModel.create([
      {
        tenantId: tenant1._id, branchId: t1b2._id, employeeName: 'Claire Moreau',
        leaveType: 'Annual Leave', startDate: '2026-12-10', endDate: '2026-12-12', daysCount: 3,
        reason: 'Family winter travel', status: 'Pending',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id, employeeName: 'Hannah Kim',
        leaveType: 'Sick Leave', startDate: '2026-11-24', endDate: '2026-11-24', daysCount: 1,
        reason: 'Medical appointment', status: 'Approved', reviewedBy: 'Elena Vance',
      },
    ]);

    const menuItemsT1 = await this.menuModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id,
        name: 'Wood-Fired Herb Ribeye', sku: 'MNU-101', category: 'Bistro Grill',
        itemType: 'menu', kitchenStation: 'Grill', price: 38.0, cost: 13.2, stockQty: 42,
        imageUrl: '/src/assets/images/restro_woodfired_bistro_1796012070925.jpg',
        description: 'Chargrilled prime ribeye with roasted heirloom carrots and rosemary jus.',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id,
        name: 'Velvet Microfoam Flat White', sku: 'MNU-102', category: 'Barista & Espresso',
        itemType: 'menu', kitchenStation: 'Barista', price: 5.75, cost: 1.15, stockQty: 250,
        imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
        description: 'Double ristretto single-origin Ethiopian blend with textured organic milk.',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id,
        name: 'Cultured Butter Croissant', sku: 'MNU-103', category: 'Artisan Bakery',
        itemType: 'menu', kitchenStation: 'Bakery', price: 5.25, cost: 1.05, stockQty: 84,
        imageUrl: '/src/assets/images/restro_pastry_bakery_1796012071410.jpg',
        description: '27-layer laminated French-butter pastry baked every morning at 5am.',
      },
      {
        tenantId: tenant1._id, branchId: t1b3._id,
        name: 'Smoked Blood Orange Old Fashioned', sku: 'MNU-104', category: 'Craft Cocktails',
        itemType: 'menu', kitchenStation: 'Bar', price: 17.5, cost: 4.1, stockQty: 95,
        imageUrl: '/src/assets/images/restro_craft_cocktail_1796012071561.jpg',
        description: 'Small-batch bourbon, charred blood orange reduction, aromatic bitters, smoked oak.',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id,
        name: 'Truffle Wild Mushroom Tartine', sku: 'MNU-105', category: 'Bistro Grill',
        itemType: 'menu', kitchenStation: 'Hot Line', price: 21.0, cost: 6.4, stockQty: 60,
        imageUrl: '/src/assets/images/restro_pastry_bakery_1796012071410.jpg',
        description: 'Country sourdough toast, roasted chanterelles, whipped ricotta, black truffle.',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id,
        name: 'Saffron Hearth Single-Origin Beans (340g)', sku: 'RTL-201', category: 'Retail Coffee',
        itemType: 'retail', kitchenStation: 'Barista', price: 22.0, cost: 8.5, stockQty: 48,
        imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
        description: 'Whole bean medium roast with notes of caramel, cocoa nib, and bergamot.',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id,
        name: 'Heritage Sourdough Boule Loaf', sku: 'RTL-202', category: 'Retail Bakery',
        itemType: 'retail', kitchenStation: 'Bakery', price: 11.5, cost: 2.8, stockQty: 30,
        imageUrl: '/src/assets/images/restro_pastry_bakery_1796012071410.jpg',
        description: '36-hour cold fermented organic stone-milled country boule.',
      },
      {
        tenantId: tenant1._id, branchId: t1b3._id,
        name: 'House Smoked Old Fashioned Mixer (500ml)', sku: 'RTL-203', category: 'Retail Bar',
        itemType: 'retail', kitchenStation: 'Bar', price: 24.0, cost: 6.2, stockQty: 26,
        imageUrl: '/src/assets/images/restro_craft_cocktail_1796012071561.jpg',
        description: 'Bottled blood orange & demerara cocktail syrup with charred oak infusion.',
      },
    ]);

    await this.menuModel.create([
      {
        tenantId: tenant2._id, branchId: t2b1._id,
        name: 'Single-Origin Cortado', sku: 'NB-101', category: 'Barista & Espresso',
        itemType: 'menu', kitchenStation: 'Barista', price: 5.0, cost: 0.9, stockQty: 300,
        imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
        description: 'Equal parts espresso and steamed whole milk.',
      },
      {
        tenantId: tenant2._id, branchId: t2b2._id,
        name: 'Noir Roast Espresso Tin (250g)', sku: 'NB-RTL-01', category: 'Retail Coffee',
        itemType: 'retail', kitchenStation: 'Barista', price: 19.5, cost: 7.0, stockQty: 75,
        imageUrl: '/src/assets/images/restro_artisan_espresso_1796012070568.jpg',
        description: 'Nitrogen-sealed dark chocolate espresso roast.',
      },
    ]);

    await this.tableModel.create([
      { tenantId: tenant1._id, branchId: t1b1._id, tableNumber: 'T-01', zone: 'Main Dining', seats: 2, shape: 'round', status: 'Occupied', currentOrderNumber: 'ORD-2601', currentBillTotal: 81.91 },
      { tenantId: tenant1._id, branchId: t1b1._id, tableNumber: 'T-02', zone: 'Main Dining', seats: 4, shape: 'square', status: 'Available' },
      { tenantId: tenant1._id, branchId: t1b1._id, tableNumber: 'T-03', zone: 'Main Dining', seats: 4, shape: 'square', status: 'Reserved' },
      { tenantId: tenant1._id, branchId: t1b1._id, tableNumber: 'T-04', zone: 'Main Dining', seats: 6, shape: 'rect', status: 'Occupied', currentOrderNumber: 'ORD-2602', currentBillTotal: 112.40 },
      { tenantId: tenant1._id, branchId: t1b1._id, tableNumber: 'B-01', zone: 'Bar Counter', seats: 2, shape: 'round', status: 'Occupied', currentOrderNumber: 'ORD-2603', currentBillTotal: 38.00 },
      { tenantId: tenant1._id, branchId: t1b1._id, tableNumber: 'P-01', zone: 'Garden Patio', seats: 4, shape: 'round', status: 'Cleaning' },
      { tenantId: tenant1._id, branchId: t1b1._id, tableNumber: 'VIP-1', zone: 'Private Lounge', seats: 8, shape: 'rect', status: 'Available' },
      { tenantId: tenant1._id, branchId: t1b2._id, tableNumber: 'C-01', zone: 'Cafe Counter', seats: 2, shape: 'round', status: 'Available' },
      { tenantId: tenant1._id, branchId: t1b3._id, tableNumber: 'SKY-1', zone: 'Rooftop Deck', seats: 4, shape: 'square', status: 'Reserved' },
    ]);

    await this.resModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id,
        guestName: 'Victoria Sterling', guestPhone: '+1 (415) 391-8820', guestEmail: 'v.sterling@meridian.io',
        partySize: 4, reservationTime: '2026-11-30 19:30', tableNumber: 'T-03',
        notes: 'Anniversary dinner, window seating preferred', status: 'Confirmed',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id,
        guestName: 'Arthur Pendelton', guestPhone: '+1 (415) 704-1940', guestEmail: 'arthur@crestline.co',
        partySize: 6, reservationTime: '2026-11-30 20:15', tableNumber: 'VIP-1',
        notes: 'One gluten-free guest, wine pairing menu', status: 'Confirmed',
      },
      {
        tenantId: tenant1._id, branchId: t1b3._id,
        guestName: 'Maya Lin', guestPhone: '+1 (415) 622-0412', guestEmail: 'maya@atelierstudio.com',
        partySize: 4, reservationTime: '2026-11-29 21:00', tableNumber: 'SKY-1',
        notes: 'Cocktail tasting flight', status: 'Seated',
      },
    ]);

    await this.orderModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id,
        orderNumber: 'ORD-2601', channel: 'POS', serviceType: 'Dine-In', tableNumber: 'T-01',
        customerName: 'Daniel Mercer',
        items: [
          { menuItemId: String(menuItemsT1[0]._id), name: menuItemsT1[0].name, sku: menuItemsT1[0].sku, qty: 1, unitPrice: 38.0, kitchenStation: 'Grill' },
          { menuItemId: String(menuItemsT1[3]._id), name: menuItemsT1[3].name, sku: menuItemsT1[3].sku, qty: 2, unitPrice: 17.5, kitchenStation: 'Bar' },
        ],
        subtotal: 73.0, discountAmount: 0, taxAmount: 6.21, tipAmount: 10.0, totalAmount: 89.21,
        paymentMethod: 'Card', status: 'Completed', kitchenStatus: 'Preparing', cashierName: 'Hannah Kim',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id,
        orderNumber: 'ORD-2602', channel: 'Online Direct', serviceType: 'Delivery', tableNumber: '',
        customerName: 'Sophia Alvarez',
        items: [
          { menuItemId: String(menuItemsT1[4]._id), name: menuItemsT1[4].name, sku: menuItemsT1[4].sku, qty: 2, unitPrice: 21.0, kitchenStation: 'Hot Line' },
          { menuItemId: String(menuItemsT1[2]._id), name: menuItemsT1[2].name, sku: menuItemsT1[2].sku, qty: 4, unitPrice: 5.25, kitchenStation: 'Bakery' },
        ],
        subtotal: 63.0, discountAmount: 5.0, taxAmount: 4.93, tipAmount: 8.0, totalAmount: 70.93,
        paymentMethod: 'Digital Wallet', status: 'Completed', kitchenStatus: 'Queued', cashierName: 'Online Portal',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id,
        orderNumber: 'ORD-2603', channel: 'UberEats', serviceType: 'Takeout', tableNumber: '',
        customerName: 'Noah Lindqvist',
        items: [
          { menuItemId: String(menuItemsT1[1]._id), name: menuItemsT1[1].name, sku: menuItemsT1[1].sku, qty: 2, unitPrice: 5.75, kitchenStation: 'Barista' },
          { menuItemId: String(menuItemsT1[5]._id), name: menuItemsT1[5].name, sku: menuItemsT1[5].sku, qty: 1, unitPrice: 22.0, kitchenStation: 'Barista' },
        ],
        subtotal: 33.5, discountAmount: 0, taxAmount: 2.85, tipAmount: 4.0, totalAmount: 40.35,
        paymentMethod: 'Card', status: 'Completed', kitchenStatus: 'Ready', cashierName: 'Aggregator Sync',
      },
    ]);

    await this.ticketModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id, orderNumber: 'ORD-2601',
        station: 'Grill', serviceType: 'Dine-In', tableNumber: 'T-01',
        items: [{ name: 'Wood-Fired Herb Ribeye', qty: 1, notes: 'Medium-Rare' }],
        priority: 'Rush', status: 'Preparing',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id, orderNumber: 'ORD-2602',
        station: 'Hot Line', serviceType: 'Delivery', tableNumber: '',
        items: [{ name: 'Truffle Wild Mushroom Tartine', qty: 2, notes: 'Box separately' }],
        priority: 'Normal', status: 'Queued',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id, orderNumber: 'ORD-2603',
        station: 'Barista', serviceType: 'Takeout', tableNumber: '',
        items: [{ name: 'Velvet Microfoam Flat White', qty: 2, notes: 'Oat milk on one' }],
        priority: 'Normal', status: 'Ready',
      },
    ]);

    await this.cateringModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id,
        eventName: 'Fintech Summit Executive Gala', clientName: 'Apex Ventures', clientContact: 'events@apexvc.com',
        eventDate: '2026-12-14', venueAddress: 'SF Ferry Building Grand Hall', guestCount: 140,
        packageName: 'Grand Bistro & Craft Bar Pairing', totalValue: 16800, depositPaid: 6500, status: 'Confirmed',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id,
        eventName: 'Design Studio Morning Showcase', clientName: 'Kinetix Lab', clientContact: 'ops@kinetix.design',
        eventDate: '2026-12-06', venueAddress: '320 2nd St Loft, SF', guestCount: 45,
        packageName: 'Artisan Pastry & Pour-Over Bar', totalValue: 2250, depositPaid: 2250, status: 'In Production',
      },
    ]);

    await this.batchModel.create([
      {
        tenantId: tenant1._id, branchId: t1b2._id, batchCode: 'BCH-1129-A',
        productName: 'Country Sourdough Boule', department: 'Bakery & Pastry Lab',
        plannedQty: 80, producedQty: 78, wasteQty: 2, unit: 'loaves', leadChef: 'Claire Moreau', status: 'Completed',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id, batchCode: 'BCH-1129-B',
        productName: 'Cultured Butter Croissant', department: 'Bakery & Pastry Lab',
        plannedQty: 120, producedQty: 84, wasteQty: 1, unit: 'pcs', leadChef: 'Claire Moreau', status: 'In Progress',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id, batchCode: 'BCH-1130-A',
        productName: '24-Hr Veal & Rosemary Jus', department: 'Culinary & Hot Line',
        plannedQty: 25, producedQty: 0, wasteQty: 0, unit: 'liters', leadChef: 'Marcus Chen', status: 'Planned',
      },
    ]);

    await this.deliveryModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id, orderNumber: 'ORD-2602',
        customerName: 'Sophia Alvarez', deliveryAddress: '940 Howard St Apt 11B, SF',
        provider: 'RestroOS Fleet', riderName: 'Devon Ortiz', etaMinutes: 14, deliveryFee: 5.5, status: 'Out for Delivery',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id, orderNumber: 'ORD-2603',
        customerName: 'Noah Lindqvist', deliveryAddress: '201 Spear St Suite 400, SF',
        provider: 'UberDirect', riderName: 'Courier #482', etaMinutes: 8, deliveryFee: 4.0, status: 'Pending Pickup',
      },
    ]);

    const invItems = await this.invModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id, name: 'Prime Grass-Fed Ribeye', sku: 'INV-PRO-01',
        category: 'Proteins', unit: 'kg', currentStock: 28, reorderLevel: 15, unitCost: 34.5, supplierName: 'Golden Gate Meats', status: 'In Stock',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id, name: 'Organic Stone-Milled Bread Flour', sku: 'INV-BAK-02',
        category: 'Dry Goods', unit: 'kg', currentStock: 18, reorderLevel: 25, unitCost: 3.1, supplierName: 'Central Milling Co.', status: 'Low Stock',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id, name: 'Ethiopian Yirgacheffe Green Bean', sku: 'INV-COF-03',
        category: 'Coffee & Tea', unit: 'kg', currentStock: 45, reorderLevel: 20, unitCost: 16.0, supplierName: 'Pacific Origins Roasters', status: 'In Stock',
      },
      {
        tenantId: tenant1._id, branchId: t1b3._id, name: 'Small-Batch Kentucky Bourbon', sku: 'INV-SPR-04',
        category: 'Spirits & Wine', unit: 'btl', currentStock: 6, reorderLevel: 10, unitCost: 38.0, supplierName: 'Bay Craft Spirits', status: 'Low Stock',
      },
      {
        tenantId: tenant1._id, branchId: t1b1._id, name: 'Cultured Normandy Butter', sku: 'INV-DRY-05',
        category: 'Dairy', unit: 'kg', currentStock: 34, reorderLevel: 15, unitCost: 12.4, supplierName: 'Marin Creamery', status: 'In Stock',
      },
    ]);

    await this.supplierModel.create([
      { tenantId: tenant1._id, name: 'Golden Gate Meats', contactPerson: 'Victor Morales', email: 'orders@ggmeats.com', phone: '+1 (415) 330-2100', category: 'Proteins', paymentTerms: 'Net 15' },
      { tenantId: tenant1._id, name: 'Central Milling Co.', contactPerson: 'Laura Jensen', email: 'supply@centralmilling.com', phone: '+1 (707) 555-8120', category: 'Bakery & Dry Goods', paymentTerms: 'Net 30' },
      { tenantId: tenant1._id, name: 'Pacific Origins Roasters', contactPerson: 'Kenji Sato', email: 'trade@pacificorigins.co', phone: '+1 (510) 442-7700', category: 'Coffee & Tea', paymentTerms: 'Net 15' },
      { tenantId: tenant1._id, name: 'Bay Craft Spirits', contactPerson: 'Rachel Thorne', email: 'accounts@baycraft.io', phone: '+1 (415) 609-9940', category: 'Spirits & Wine', paymentTerms: 'COD' },
    ]);

    await this.poModel.create([
      {
        tenantId: tenant1._id, branchId: t1b2._id, poNumber: 'PO-2026-081',
        supplierName: 'Central Milling Co.',
        lines: [{ inventoryItemId: String(invItems[1]._id), itemName: 'Organic Stone-Milled Bread Flour', qty: 100, unitCost: 3.1 }],
        totalAmount: 310.0, expectedDate: '2026-12-01', status: 'Ordered',
      },
      {
        tenantId: tenant1._id, branchId: t1b3._id, poNumber: 'PO-2026-082',
        supplierName: 'Bay Craft Spirits',
        lines: [{ inventoryItemId: String(invItems[3]._id), itemName: 'Small-Batch Kentucky Bourbon', qty: 12, unitCost: 38.0 }],
        totalAmount: 456.0, expectedDate: '2026-12-02', status: 'Ordered',
      },
    ]);

    await this.customerModel.create([
      { tenantId: tenant1._id, name: 'Daniel Mercer', email: 'd.mercer@gmail.com', phone: '+1 (415) 555-8811', tier: 'VIP', loyaltyPoints: 2450, visitsCount: 28, lifetimeSpend: 3420, dietaryPreferences: 'No shellfish' },
      { tenantId: tenant1._id, name: 'Sophia Alvarez', email: 'sophia.alvarez@studio.co', phone: '+1 (415) 555-3940', tier: 'Gold', loyaltyPoints: 1180, visitsCount: 14, lifetimeSpend: 1390, dietaryPreferences: 'Vegetarian friendly' },
      { tenantId: tenant1._id, name: 'Noah Lindqvist', email: 'noah@nordictech.io', phone: '+1 (415) 555-6421', tier: 'Silver', loyaltyPoints: 520, visitsCount: 7, lifetimeSpend: 485, dietaryPreferences: 'Oat milk preference' },
    ]);

    await this.campaignModel.create([
      {
        tenantId: tenant1._id, name: 'Winter Tasting Menu 15% Off', promoCode: 'WINTER15',
        discountType: 'Percentage', discountValue: 15, targetSegment: 'VIP & Gold', channel: 'Email & SMS',
        redemptions: 42, revenueAttributed: 4860, status: 'Active',
      },
      {
        tenantId: tenant1._id, name: 'Morning Bakery & Flat White Bundle', promoCode: 'MORNING5',
        discountType: 'Fixed', discountValue: 5, targetSegment: 'All Guests', channel: 'QR & Social',
        redemptions: 118, revenueAttributed: 3120, status: 'Active',
      },
    ]);

    await this.paymentModel.create([
      { tenantId: tenant1._id, branchId: t1b1._id, referenceNumber: 'PAY-90411', orderNumber: 'ORD-2601', amount: 89.21, tipAmount: 10.0, method: 'Card', gateway: 'Stripe Terminal', status: 'Captured' },
      { tenantId: tenant1._id, branchId: t1b1._id, referenceNumber: 'PAY-90412', orderNumber: 'ORD-2602', amount: 70.93, tipAmount: 8.0, method: 'Digital Wallet', gateway: 'Apple Pay Web', status: 'Captured' },
      { tenantId: tenant1._id, branchId: t1b2._id, referenceNumber: 'PAY-90413', orderNumber: 'ORD-2603', amount: 40.35, tipAmount: 4.0, method: 'Card', gateway: 'UberEats Settlement', status: 'Captured' },
    ]);

    await this.accountModel.create([
      { tenantId: tenant1._id, code: '1010', name: 'Operating Checking — Mercury', accountType: 'Asset', balance: 148920.5 },
      { tenantId: tenant1._id, code: '1020', name: 'POS Cash Drawer Float', accountType: 'Asset', balance: 3600.0 },
      { tenantId: tenant1._id, code: '2010', name: 'Supplier Accounts Payable', accountType: 'Liability', balance: 766.0 },
      { tenantId: tenant1._id, code: '4000', name: 'Food & Beverage Sales Revenue', accountType: 'Revenue', balance: 84250.0 },
      { tenantId: tenant1._id, code: '4100', name: 'Retail & Catering Revenue', accountType: 'Revenue', balance: 19050.0 },
      { tenantId: tenant1._id, code: '5000', name: 'Cost of Goods Sold (COGS)', accountType: 'Expense', balance: 28410.0 },
      { tenantId: tenant1._id, code: '5200', name: 'Hospitality Payroll Expense', accountType: 'Expense', balance: 31800.0 },
    ]);

    await this.reconModel.create([
      {
        tenantId: tenant1._id, branchId: t1b1._id, shiftDate: '2026-11-28', branchName: t1b1.name,
        expectedCash: 1240.0, countedCash: 1238.5, expectedCard: 6840.25, settledCard: 6840.25,
        variance: -1.5, notes: 'Minor coin rounding difference on Bar Register 2', status: 'Reconciled', reconciledBy: 'Elena Vance',
      },
      {
        tenantId: tenant1._id, branchId: t1b2._id, shiftDate: '2026-11-29', branchName: t1b2.name,
        expectedCash: 685.0, countedCash: 685.0, expectedCard: 3190.4, settledCard: 3190.4,
        variance: 0, notes: 'Balanced shift closeout', status: 'Pending Review', reconciledBy: '',
      },
    ]);

    await this.subModel.create([
      {
        tenantId: tenant1._id, planName: 'Enterprise Hospitality', billingCycle: 'Annual',
        monthlyPrice: 349, maxBranches: 15, maxUsers: 250, status: 'Active', renewalDate: '2027-06-01',
      },
      {
        tenantId: tenant2._id, planName: 'Growth Multi-Branch', billingCycle: 'Monthly',
        monthlyPrice: 179, maxBranches: 5, maxUsers: 60, status: 'Active', renewalDate: '2026-12-28',
      },
    ]);

    await this.intModel.create([
      { tenantId: tenant1._id, providerKey: 'stripe_terminal', displayName: 'Stripe Terminal & Payments', category: 'Payments', webhookUrl: 'https://api.stripe.com/v1/webhooks', accountIdentifier: 'acct_1RestroSH01', isEnabled: true, syncStatus: 'Connected', lastSyncedAt: new Date() },
      { tenantId: tenant1._id, providerKey: 'ubereats', displayName: 'UberEats Direct Kitchen Feed', category: 'Online Delivery', webhookUrl: 'https://api.uber.com/v2/eats/webhook', accountIdentifier: 'store_sf_418', isEnabled: true, syncStatus: 'Connected', lastSyncedAt: new Date() },
      { tenantId: tenant1._id, providerKey: 'doordash', displayName: 'DoorDash Drive & Marketplace', category: 'Online Delivery', webhookUrl: 'https://openapi.doordash.com/drive', accountIdentifier: 'dd_merchant_991', isEnabled: false, syncStatus: 'Standby' },
      { tenantId: tenant1._id, providerKey: 'quickbooks', displayName: 'QuickBooks Online Ledger Sync', category: 'Accounting', webhookUrl: 'https://quickbooks.api.intuit.com/v3', accountIdentifier: 'qb_realm_8820', isEnabled: true, syncStatus: 'Connected', lastSyncedAt: new Date() },
      { tenantId: tenant1._id, providerKey: 'twilio_sms', displayName: 'Twilio Reservation SMS Alerts', category: 'Messaging', webhookUrl: 'https://api.twilio.com/2010-04-01', accountIdentifier: 'AC_restro_sms', isEnabled: true, syncStatus: 'Connected', lastSyncedAt: new Date() },
    ]);

    await this.notifModel.create([
      { tenantId: tenant1._id, title: 'Low Stock Alert: Bread Flour', message: 'Harbor Bakery Organic Bread Flour (18 kg) is below reorder level (25 kg).', severity: 'warning', module: 'Inventory' },
      { tenantId: tenant1._id, title: 'Low Stock Alert: Kentucky Bourbon', message: 'Skyline Craft Bar Bourbon (6 btl) is below reorder threshold (10 btl).', severity: 'critical', module: 'Inventory' },
      { tenantId: tenant1._id, title: 'New Catering Deposit Received', message: 'Kinetix Lab paid $2,250.00 deposit for Design Studio Morning Showcase.', severity: 'success', module: 'Catering' },
      { tenantId: tenant1._id, title: 'Pending Leave Request', message: 'Claire Moreau requested 3 days Annual Leave (Dec 10 – Dec 12).', severity: 'info', module: 'HR & Leave' },
    ]);

    await this.auditModel.create([
      { tenantId: tenant1._id, actorName: 'Elena Vance', actorRole: 'Platform Super Admin', action: 'RECONCILE', resource: 'Reconciliation', resourceId: '2026-11-28', summary: 'Closed Downtown Flagship shift with -$1.50 variance' },
      { tenantId: tenant1._id, actorName: 'Marcus Chen', actorRole: 'Executive Chef', action: 'CREATE', resource: 'PurchaseOrder', resourceId: 'PO-2026-081', summary: 'Ordered 100kg Bread Flour from Central Milling Co.' },
    ]);

    await this.logModel.create([
      { tenantId: tenant1._id, level: 'INFO', module: 'Bootstrap', message: 'RestroOS multi-tenant hospitality dataset initialized in MongoDB', latencyMs: 14, route: 'system:init' },
      { tenantId: tenant1._id, level: 'INFO', module: 'Integrations', message: 'Stripe Terminal webhook heartbeat verified', latencyMs: 42, route: '/api/platform/integrations' },
    ]);
  }
}
