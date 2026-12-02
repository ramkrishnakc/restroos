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
  IntegrationConfig,
  IntegrationConfigSchema,
  InventoryItem,
  InventoryItemSchema,
  KitchenTicket,
  KitchenTicketSchema,
  LeaveRequest,
  LeaveRequestSchema,
  MarketingCampaign,
  MarketingCampaignSchema,
  MenuItem,
  MenuItemSchema,
  PaymentRecord,
  PaymentRecordSchema,
  PayrollRun,
  PayrollRunSchema,
  PosOrder,
  PosOrderSchema,
  ProductionBatch,
  ProductionBatchSchema,
  PurchaseOrder,
  PurchaseOrderSchema,
  ReconciliationRecord,
  ReconciliationRecordSchema,
  Reservation,
  ReservationSchema,
  Role,
  RoleSchema,
  StoredFile,
  StoredFileSchema,
  SubscriptionRecord,
  SubscriptionRecordSchema,
  Supplier,
  SupplierSchema,
  SystemLog,
  SystemLogSchema,
  Tenant,
  TenantSchema,
  User,
  UserSchema,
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
