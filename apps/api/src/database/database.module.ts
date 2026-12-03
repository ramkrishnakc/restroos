import { Global, Module, OnModuleDestroy } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import fs from 'node:fs';
import path from 'node:path';
import {
  AppNotification,
  AppNotificationSchema,
  AuditLog,
  AuditLogSchema,
  Branch,
  BranchSchema,
  CateringEvent,
  CateringEventSchema,
  Customer,
  CustomerSchema,
  DeliveryJob,
  DeliveryJobSchema,
  Department,
  DepartmentSchema,
  Designation,
  DesignationSchema,
  DiningTable,
  DiningTableSchema,
  Employee,
  EmployeeSchema,
  FinancialAccount,
  FinancialAccountSchema,
  HrBenefit,
  HrBenefitSchema,
  HrGoal,
  HrGoalSchema,
  HrPerformanceReview,
  HrPerformanceReviewSchema,
  HrPolicy,
  HrPolicySchema,
  IntegrationConfig,
  IntegrationConfigSchema,
  InventoryBatch,
  InventoryBatchSchema,
  InventoryItem,
  InventoryItemSchema,
  InventoryLedgerEntry,
  InventoryLedgerEntrySchema,
  KitchenRoutingRule,
  KitchenRoutingRuleSchema,
  KitchenStation,
  KitchenStationSchema,
  KitchenTicket,
  KitchenTicketSchema,
  LeaveBalance,
  LeaveBalanceSchema,
  LeaveHoliday,
  LeaveHolidaySchema,
  LeavePolicy,
  LeavePolicySchema,
  LeaveRequest,
  LeaveRequestSchema,
  LeaveType,
  LeaveTypeSchema,
  MarketingCampaign,
  MarketingCampaignSchema,
  MenuCategory,
  MenuCategorySchema,
  MenuDefinition,
  MenuDefinitionSchema,
  MenuItem,
  MenuItemSchema,
  ModifierGroup,
  ModifierGroupSchema,
  PaymentRecord,
  PaymentRecordSchema,
  PayrollBatchRun,
  PayrollBatchRunSchema,
  PayrollPayment,
  PayrollPaymentSchema,
  PayrollPeriod,
  PayrollPeriodSchema,
  PayrollRun,
  PayrollRunSchema,
  PosOrder,
  PosOrderSchema,
  PriceList,
  PriceListSchema,
  ProductionBatch,
  ProductionBatchSchema,
  ProductionPlan,
  ProductionPlanSchema,
  ProductionRecipe,
  ProductionRecipeSchema,
  PurchaseOrder,
  PurchaseOrderSchema,
  ReconciliationRecord,
  ReconciliationRecordSchema,
  Reservation,
  ReservationSchema,
  RetailBrand,
  RetailBrandSchema,
  RetailBundle,
  RetailBundleSchema,
  RetailLayoutZone,
  RetailLayoutZoneSchema,
  RetailReturn,
  RetailReturnSchema,
  RetailSerial,
  RetailSerialSchema,
  RetailServiceTicket,
  RetailServiceTicketSchema,
  RetailSetting,
  RetailSettingSchema,
  RetailWarranty,
  RetailWarrantySchema,
  Role,
  RoleSchema,
  SalaryStructure,
  SalaryStructureSchema,
  StockAdjustment,
  StockAdjustmentSchema,
  StockCount,
  StockCountSchema,
  StockIssue,
  StockIssueSchema,
  StockReceipt,
  StockReceiptSchema,
  StockReservation,
  StockReservationSchema,
  StockTransfer,
  StockTransferSchema,
  StoredFile,
  StoredFileSchema,
  SubscriptionRecord,
  SubscriptionRecordSchema,
  Supplier,
  SupplierSchema,
  SystemLog,
  SystemLogSchema,
  TaxCategory,
  TaxCategorySchema,
  Tenant,
  TenantSchema,
  UnitOfMeasurement,
  UnitOfMeasurementSchema,
  User,
  UserSchema,
  Warehouse,
  WarehouseSchema,
} from './schemas.ts';

let memoryServerInstance: MongoMemoryServer | null = null;
let resolvedUriCache: string | null = null;

export async function resolveMongoUri(): Promise<string> {
  if (resolvedUriCache) return resolvedUriCache;
  const envUri = process.env.MONGODB_URI?.trim();
  if (envUri) {
    resolvedUriCache = envUri;
    return envUri;
  }

  const dbPath = path.resolve(process.cwd(), '.mongo-data');
  try {
    fs.mkdirSync(dbPath, { recursive: true });
    memoryServerInstance = await MongoMemoryServer.create({
      instance: {
        dbPath,
        storageEngine: 'wiredTiger',
      },
    });
  } catch {
    memoryServerInstance = await MongoMemoryServer.create();
  }

  resolvedUriCache = memoryServerInstance.getUri('restroos');
  return resolvedUriCache;
}

export async function stopEmbeddedMongo(): Promise<void> {
  if (memoryServerInstance) {
    await memoryServerInstance.stop();
    memoryServerInstance = null;
    resolvedUriCache = null;
  }
}

const FEATURE_MODELS = MongooseModule.forFeature([
  { name: Tenant.name, schema: TenantSchema },
  { name: Branch.name, schema: BranchSchema },
  { name: Department.name, schema: DepartmentSchema },
  { name: Designation.name, schema: DesignationSchema },
  { name: Role.name, schema: RoleSchema },
  { name: User.name, schema: UserSchema },
  { name: Employee.name, schema: EmployeeSchema },
  { name: PayrollRun.name, schema: PayrollRunSchema },
  { name: LeaveRequest.name, schema: LeaveRequestSchema },
  { name: MenuItem.name, schema: MenuItemSchema },
  { name: DiningTable.name, schema: DiningTableSchema },
  { name: Reservation.name, schema: ReservationSchema },
  { name: PosOrder.name, schema: PosOrderSchema },
  { name: KitchenTicket.name, schema: KitchenTicketSchema },
  { name: CateringEvent.name, schema: CateringEventSchema },
  { name: ProductionBatch.name, schema: ProductionBatchSchema },
  { name: DeliveryJob.name, schema: DeliveryJobSchema },
  { name: InventoryItem.name, schema: InventoryItemSchema },
  { name: Supplier.name, schema: SupplierSchema },
  { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
  { name: Customer.name, schema: CustomerSchema },
  { name: MarketingCampaign.name, schema: MarketingCampaignSchema },
  { name: PaymentRecord.name, schema: PaymentRecordSchema },
  { name: FinancialAccount.name, schema: FinancialAccountSchema },
  { name: ReconciliationRecord.name, schema: ReconciliationRecordSchema },
  { name: SubscriptionRecord.name, schema: SubscriptionRecordSchema },
  { name: IntegrationConfig.name, schema: IntegrationConfigSchema },
  { name: StoredFile.name, schema: StoredFileSchema },
  { name: AppNotification.name, schema: AppNotificationSchema },
  { name: SystemLog.name, schema: SystemLogSchema },
  { name: AuditLog.name, schema: AuditLogSchema },
  { name: MenuCategory.name, schema: MenuCategorySchema },
  { name: MenuDefinition.name, schema: MenuDefinitionSchema },
  { name: ModifierGroup.name, schema: ModifierGroupSchema },
  { name: PriceList.name, schema: PriceListSchema },
  { name: TaxCategory.name, schema: TaxCategorySchema },
  { name: UnitOfMeasurement.name, schema: UnitOfMeasurementSchema },
  { name: KitchenStation.name, schema: KitchenStationSchema },
  { name: KitchenRoutingRule.name, schema: KitchenRoutingRuleSchema },
  { name: Warehouse.name, schema: WarehouseSchema },
  { name: InventoryBatch.name, schema: InventoryBatchSchema },
  { name: InventoryLedgerEntry.name, schema: InventoryLedgerEntrySchema },
  { name: StockAdjustment.name, schema: StockAdjustmentSchema },
  { name: StockCount.name, schema: StockCountSchema },
  { name: StockIssue.name, schema: StockIssueSchema },
  { name: StockReceipt.name, schema: StockReceiptSchema },
  { name: StockReservation.name, schema: StockReservationSchema },
  { name: StockTransfer.name, schema: StockTransferSchema },
  { name: RetailBrand.name, schema: RetailBrandSchema },
  { name: RetailBundle.name, schema: RetailBundleSchema },
  { name: RetailLayoutZone.name, schema: RetailLayoutZoneSchema },
  { name: RetailSerial.name, schema: RetailSerialSchema },
  { name: RetailReturn.name, schema: RetailReturnSchema },
  { name: RetailServiceTicket.name, schema: RetailServiceTicketSchema },
  { name: RetailWarranty.name, schema: RetailWarrantySchema },
  { name: RetailSetting.name, schema: RetailSettingSchema },
  { name: ProductionRecipe.name, schema: ProductionRecipeSchema },
  { name: ProductionPlan.name, schema: ProductionPlanSchema },
  { name: LeaveType.name, schema: LeaveTypeSchema },
  { name: LeavePolicy.name, schema: LeavePolicySchema },
  { name: LeaveBalance.name, schema: LeaveBalanceSchema },
  { name: LeaveHoliday.name, schema: LeaveHolidaySchema },
  { name: SalaryStructure.name, schema: SalaryStructureSchema },
  { name: PayrollPeriod.name, schema: PayrollPeriodSchema },
  { name: PayrollBatchRun.name, schema: PayrollBatchRunSchema },
  { name: PayrollPayment.name, schema: PayrollPaymentSchema },
  { name: HrBenefit.name, schema: HrBenefitSchema },
  { name: HrGoal.name, schema: HrGoalSchema },
  { name: HrPerformanceReview.name, schema: HrPerformanceReviewSchema },
  { name: HrPolicy.name, schema: HrPolicySchema },
]);

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      useFactory: async () => {
        const uri = await resolveMongoUri();
        return {
          uri,
        };
      },
    }),
    FEATURE_MODELS,
  ],
  exports: [MongooseModule],
})
export class DatabaseModule implements OnModuleDestroy {
  async onModuleDestroy(): Promise<void> {
    await stopEmbeddedMongo();
  }
}
