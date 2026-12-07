import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types, type Model } from 'mongoose';
import {
  DEFAULT_TENANT_FEATURES,
  RoleKey,
  type DashboardPreference,
  type TenantThemeConfig,
} from '@restro/shared';

@Schema({ timestamps: true })
export class Tenant extends Document {
  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  slug!: string;

  @Prop({ type: String, required: true })
  venueType!: string;

  @Prop({ type: String, default: 'NPR' })
  currency!: string;

  @Prop({ type: String, default: 'Rs.' })
  currencySymbol!: string;

  @Prop({ type: String, default: 'Asia/Kathmandu' })
  timezone!: string;

  @Prop({ type: Number, default: 8.5 })
  taxRate!: number;

  @Prop({ type: String, default: 'Active' })
  status!: string;

  @Prop({ type: String, default: 'Enterprise Hospitality' })
  subscriptionPlan!: string;

  @Prop({ type: Boolean, default: true })
  isClaimed!: boolean;

  @Prop({
    type: Object,
    default: {
      presetName: 'atelier-emerald',
      accentPrimary: '#059669',
      accentHover: '#047857',
      mode: 'light',
      density: 'comfortable',
      brandTagline: 'Hospitality Operations Suite',
    },
  })
  themeConfig!: TenantThemeConfig;

  @Prop({ type: String, default: '' })
  legalName!: string;

  @Prop({ type: String, default: '604829135' })
  panNumber!: string;

  @Prop({ type: String, default: '604829135' })
  vatNumber!: string;

  @Prop({ type: String, default: '2083/84' })
  fiscalYear!: string;

  @Prop({ type: Number, default: 13 })
  vatRate!: number;

  @Prop({ type: Number, default: 0 })
  serviceChargeRate!: number;

  @Prop({ type: String, default: 'IRD-INV' })
  irdInvoicePrefix!: string;

  @Prop({ type: Boolean, default: true })
  irdCbmsEnabled!: boolean;

  @Prop({ type: String, default: 'Restro Commercial Bank' })
  bankName!: string;

  @Prop({ type: String, default: '' })
  bankAccountNumber!: string;

  @Prop({ type: String, default: '' })
  bankAccountTitle!: string;

  @Prop({ type: String, default: '' })
  qrMerchantCode!: string;

  @Prop({ type: String, default: 'Fonepay / Mobile Banking' })
  mobileBankingProvider!: string;

  @Prop({ type: String, default: '' })
  mobileBankingNumber!: string;

  @Prop({ type: Object, default: () => ({ ...DEFAULT_TENANT_FEATURES }) })
  featureMatrix!: Record<string, boolean>;
}
export const TenantSchema = SchemaFactory.createForClass(Tenant);

@Schema({ timestamps: true })
export class Branch extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: String, required: true })
  address!: string;

  @Prop({ type: String, default: '' })
  phone!: string;

  @Prop({ type: String, default: '' })
  managerName!: string;

  @Prop({ type: Number, default: 60 })
  seatingCapacity!: number;

  @Prop({ type: Boolean, default: false })
  isFlagship!: boolean;

  @Prop({ type: String, default: 'Open' })
  status!: string;
}
export const BranchSchema = SchemaFactory.createForClass(Branch);

@Schema({ timestamps: true })
export class Department extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: String, default: '' })
  costCenter!: string;

  @Prop({ type: String, default: '' })
  headName!: string;

  @Prop({ type: String, default: 'Active' })
  status!: string;
}
export const DepartmentSchema = SchemaFactory.createForClass(Department);

@Schema({ timestamps: true })
export class Designation extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title!: string;

  @Prop({ type: Types.ObjectId, ref: 'Department' })
  departmentId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: Number, default: 1 })
  level!: number;

  @Prop({ type: String, default: 'Active' })
  status!: string;
}
export const DesignationSchema = SchemaFactory.createForClass(Designation);

@Schema({ timestamps: true })
export class Role extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: false, index: true })
  tenantId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  key!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ type: Boolean, default: false })
  isSystem!: boolean;
}
export const RoleSchema = SchemaFactory.createForClass(Role);
RoleSchema.index({ tenantId: 1, key: 1 }, { unique: true });

@Schema({ timestamps: true })
export class User extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: false, index: true })
  tenantId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Employee' })
  employeeId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ type: String, required: true })
  passwordHash!: string;

  @Prop({ type: String, required: true })
  roleKey!: string;

  @Prop({ type: String, default: '' })
  phone!: string;

  @Prop({ type: String, default: '/src/assets/images/avatar.jpg' })
  avatarUrl!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: Boolean, default: false })
  isOwner!: boolean;

  @Prop({ type: Date })
  lastLoginAt?: Date;

  @Prop({ type: String, default: '' })
  refreshToken!: string;

  @Prop({ type: String, default: '' })
  resetPasswordToken!: string;

  @Prop({ type: Date })
  resetPasswordExpires?: Date;

  @Prop({ type: String, default: '' })
  twoFactorCode!: string;

  @Prop({ type: Date })
  twoFactorExpires?: Date;

  @Prop({ type: Boolean, default: false })
  isTwoFactorEnabled!: boolean;

  @Prop({ type: Boolean, default: false })
  isEmailVerified!: boolean;

  @Prop({ type: String, default: '' })
  emailVerificationToken!: string;

  @Prop({ type: Date })
  emailVerificationExpires?: Date;

  @Prop({ type: Object, default: {} })
  dashboardConfigs!: Record<string, DashboardPreference>;
}
export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.index(
  { roleKey: 1 },
  { unique: true, partialFilterExpression: { roleKey: RoleKey.SUPER_ADMIN } }
);

const SUPER_ADMIN_IMMUTABLE_FIELDS = new Set([
  'tenantId',
  'branchId',
  'employeeId',
  'name',
  'email',
  'roleKey',
  'phone',
  'avatarUrl',
  'isActive',
  'isOwner',
]);

UserSchema.pre('save', function () {
  if (!this.isNew && this.roleKey === RoleKey.SUPER_ADMIN) {
    for (const field of SUPER_ADMIN_IMMUTABLE_FIELDS) {
      if (this.isModified(field)) {
        throw new Error(
          `SUPER_ADMIN user record cannot be modified (${field}). Only password reset is permitted.`
        );
      }
    }
  }
});

UserSchema.pre('deleteOne', async function () {
  const filter = this.getFilter();
  const target = await this.model.findOne(filter).select('roleKey').lean().exec();
  if (target?.roleKey === RoleKey.SUPER_ADMIN) {
    throw new Error('SUPER_ADMIN account cannot be deleted from the database.');
  }
});

UserSchema.pre('findOneAndDelete', async function () {
  const filter = this.getFilter();
  const target = await this.model.findOne(filter).select('roleKey').lean().exec();
  if (target?.roleKey === RoleKey.SUPER_ADMIN) {
    throw new Error('SUPER_ADMIN account cannot be deleted from the database.');
  }
});

UserSchema.pre('deleteMany', async function () {
  const filter = this.getFilter();
  const count = await this.model
    .countDocuments({ ...filter, roleKey: RoleKey.SUPER_ADMIN })
    .exec();
  if (count > 0) {
    throw new Error('SUPER_ADMIN account cannot be deleted from the database.');
  }
});

async function guardSuperAdminUpdate(queryCtx: {
  getFilter: () => Record<string, unknown>;
  getUpdate: () => Record<string, unknown> | null;
  model: Model<User>;
}) {
  const filter = queryCtx.getFilter();
  const target = await queryCtx.model.findOne(filter).select('roleKey').lean().exec();
  if (!target || target.roleKey !== RoleKey.SUPER_ADMIN) return;
  const upd = queryCtx.getUpdate() ?? {};
  const setObj = (upd.$set as Record<string, unknown> | undefined) ?? upd;
  const unsetObj = (upd.$unset as Record<string, unknown> | undefined) ?? {};
  for (const field of SUPER_ADMIN_IMMUTABLE_FIELDS) {
    if (field in setObj || field in unsetObj) {
      throw new Error(
        `SUPER_ADMIN user record cannot be modified (${field}). Only password reset is permitted.`
      );
    }
  }
}

UserSchema.pre('findOneAndUpdate', async function () {
  await guardSuperAdminUpdate(this as unknown as Parameters<typeof guardSuperAdminUpdate>[0]);
});

UserSchema.pre('updateOne', async function () {
  await guardSuperAdminUpdate(this as unknown as Parameters<typeof guardSuperAdminUpdate>[0]);
});

@Schema({ timestamps: true })
export class Employee extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', index: true })
  branchId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', unique: true, sparse: true })
  userId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true, trim: true })
  employeeCode!: string;

  @Prop({ type: String, required: true, trim: true })
  fullName!: string;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ type: String, default: '' })
  phone!: string;

  @Prop({ type: String, default: 'Culinary' })
  departmentName!: string;

  @Prop({ type: String, default: 'Line Cook' })
  designationTitle!: string;

  @Prop({ type: String, default: 'Full-Time' })
  employmentType!: string;

  @Prop({ type: Number, default: 2800 })
  baseMonthlySalary!: number;

  @Prop({ type: String, default: 'Morning (07:00 - 15:00)' })
  shiftPattern!: string;

  @Prop({ type: String, default: 'Active' })
  status!: string;

  @Prop({ type: Date, default: () => new Date() })
  hiredAt!: Date;

  @Prop({ type: String, default: '/src/assets/images/avatar.jpg' })
  avatarUrl!: string;

  @Prop({ type: String, default: '' })
  dateOfBirth!: string;

  @Prop({ type: String, default: '' })
  gender!: string;

  @Prop({ type: String, default: '' })
  address!: string;

  @Prop({ type: String, default: '' })
  emergencyContactName!: string;

  @Prop({ type: String, default: '' })
  emergencyContactPhone!: string;

  @Prop({ type: String, default: '' })
  bankName!: string;

  @Prop({ type: String, default: '' })
  bankAccountLast4!: string;

  @Prop({ type: String, default: '' })
  taxIdPan!: string;

  @Prop({ type: String, default: '' })
  managerName!: string;

  @Prop({ type: String, default: '' })
  salaryStructureId!: string;

  @Prop({ type: String, default: '' })
  salaryStructureName!: string;

  @Prop({ type: String, default: '' })
  bioNotes!: string;
}
export const EmployeeSchema = SchemaFactory.createForClass(Employee);

@Schema({ timestamps: true })
export class PayrollRun extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  periodLabel!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: Number, required: true })
  basePay!: number;

  @Prop({ type: Number, default: 0 })
  overtimeAndTips!: number;

  @Prop({ type: Number, default: 0 })
  deductions!: number;

  @Prop({ type: Number, required: true })
  netPay!: number;

  @Prop({ type: String, default: 'Pending' })
  status!: string;

  @Prop({ type: Date })
  paidAt?: Date;

  @Prop({ type: String, default: '' })
  batchRunId!: string;

  @Prop({ type: String, default: '' })
  runNumber!: string;

  @Prop({ type: String, default: '' })
  periodId!: string;

  @Prop({ type: String, default: '' })
  employeeId!: string;

  @Prop({ type: String, default: '' })
  salaryStructureName!: string;

  @Prop({ type: Number, default: 0 })
  basicPay!: number;

  @Prop({ type: Number, default: 0 })
  allowances!: number;

  @Prop({ type: Number, default: 0 })
  taxDeduction!: number;

  @Prop({ type: Number, default: 0 })
  pfDeduction!: number;

  @Prop({ type: Number, default: 0 })
  otherDeductions!: number;

  @Prop({ type: Number, default: 0 })
  grossPay!: number;

  @Prop({ type: String, default: 'Bank Transfer' })
  paymentMethod!: string;

  @Prop({ type: String, default: '' })
  paymentReference!: string;

  @Prop({ type: String, default: '' })
  paidBy!: string;

  @Prop({ type: Number, default: 22 })
  workingDays!: number;

  @Prop({ type: Number, default: 0 })
  unpaidLeaveDays!: number;
}
export const PayrollRunSchema = SchemaFactory.createForClass(PayrollRun);

@Schema({ timestamps: true })
export class LeaveRequest extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, required: true })
  leaveType!: string;

  @Prop({ type: String, required: true })
  startDate!: string;

  @Prop({ type: String, required: true })
  endDate!: string;

  @Prop({ type: Number, required: true })
  daysCount!: number;

  @Prop({ type: String, default: '' })
  reason!: string;

  @Prop({ type: String, default: 'Pending' })
  status!: string;

  @Prop({ type: String, default: '' })
  reviewedBy!: string;

  @Prop({ type: String, default: '' })
  employeeId!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, default: '' })
  leaveTypeId!: string;

  @Prop({ type: Boolean, default: false })
  isHalfDay!: boolean;

  @Prop({ type: String, default: '' })
  halfDaySession!: 'First Half' | 'Second Half' | '';

  @Prop({ type: String, default: '' })
  reviewNotes!: string;

  @Prop({ type: Date })
  reviewedAt?: Date;
}
export const LeaveRequestSchema = SchemaFactory.createForClass(LeaveRequest);

@Schema({ timestamps: true })
export class MenuItem extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  sku!: string;

  @Prop({ type: String, required: true })
  category!: string;

  @Prop({ type: String, default: 'menu' })
  itemType!: 'menu' | 'retail';

  @Prop({ type: String, default: 'Hot Line' })
  kitchenStation!: string;

  @Prop({ type: Number, required: true })
  price!: number;

  @Prop({ type: Number, default: 0 })
  cost!: number;

  @Prop({ type: Number, default: 100 })
  stockQty!: number;

  @Prop({ type: Boolean, default: true })
  isAvailable!: boolean;

  @Prop({ type: String, default: '' })
  imageUrl!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: String, default: 'portion' })
  uomCode!: string;

  @Prop({ type: String, default: '' })
  taxCategoryId!: string;

  @Prop({ type: String, default: 'Standard VAT (13%)' })
  taxCategoryName!: string;

  @Prop({ type: Number, default: 13 })
  taxRateOverride!: number;

  @Prop({ type: Boolean, default: false })
  isTaxExempt!: boolean;

  @Prop({ type: [String], default: [] })
  modifierGroupIds!: string[];

  @Prop({ type: Number, default: 12 })
  prepTimeMinutes!: number;

  @Prop({ type: [String], default: [] })
  allergens!: string[];

  @Prop({ type: [String], default: [] })
  dietaryTags!: string[];

  @Prop({ type: Number, default: 0 })
  calories!: number;

  @Prop({ type: [String], default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] })
  availableDays!: string[];

  @Prop({ type: String, default: '06:00' })
  availableFrom!: string;

  @Prop({ type: String, default: '23:30' })
  availableTo!: string;

  @Prop({ type: [String], default: [] })
  unavailableBranchIds!: string[];

  @Prop({ type: String, default: '' })
  brandName!: string;

  @Prop({ type: String, default: '' })
  barcode!: string;

  @Prop({ type: Boolean, default: false })
  trackSerials!: boolean;

  @Prop({ type: Number, default: 0 })
  warrantyMonths!: number;
}
export const MenuItemSchema = SchemaFactory.createForClass(MenuItem);

@Schema({ timestamps: true })
export class DiningTable extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true })
  branchId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  tableNumber!: string;

  @Prop({ type: String, default: 'Ground Floor' })
  floorName!: string;

  @Prop({ type: String, default: 'Main Dining' })
  zone!: string;

  @Prop({ type: Number, default: 4 })
  seats!: number;

  @Prop({ type: Number, default: 1 })
  minCapacity!: number;

  @Prop({ type: Number, default: 6 })
  maxCapacity!: number;

  @Prop({ type: String, default: 'square' })
  shape!: 'round' | 'square' | 'rect';

  @Prop({ type: Number, default: 80 })
  posX!: number;

  @Prop({ type: Number, default: 80 })
  posY!: number;

  @Prop({ type: Number, default: 112 })
  width!: number;

  @Prop({ type: Number, default: 96 })
  height!: number;

  @Prop({ type: Number, default: 0 })
  rotation!: number;

  @Prop({ type: Boolean, default: false })
  isVip!: boolean;

  @Prop({ type: Boolean, default: true })
  isAccessible!: boolean;

  @Prop({ type: Boolean, default: true })
  isCombinable!: boolean;

  @Prop({ type: String, default: '' })
  combinedWith!: string;

  @Prop({ type: Number, default: 0 })
  minSpend!: number;

  @Prop({ type: String, default: '' })
  serverName!: string;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: Date })
  occupiedSince?: Date;

  @Prop({ type: String, default: 'Available' })
  status!: 'Available' | 'Occupied' | 'Reserved' | 'Cleaning';

  @Prop({ type: String, default: '' })
  currentOrderNumber!: string;

  @Prop({ type: Number, default: 0 })
  currentBillTotal!: number;
}
export const DiningTableSchema = SchemaFactory.createForClass(DiningTable);

@Schema({ timestamps: true })
export class TableSettings extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: Number, default: 90 })
  defaultTurnMinutes!: number;

  @Prop({ type: Number, default: 15 })
  reservationGraceMinutes!: number;

  @Prop({ type: Number, default: 10 })
  autoCleaningMinutes!: number;

  @Prop({ type: Number, default: 16 })
  gridSnapPx!: number;

  @Prop({ type: Boolean, default: true })
  enableOnlineFloorBooking!: boolean;

  @Prop({ type: Boolean, default: true })
  allowTableMerge!: boolean;

  @Prop({ type: Boolean, default: true })
  autoReserveFromBooking!: boolean;

  @Prop({ type: Number, default: 20 })
  defaultMaxPartySize!: number;

  @Prop({ type: [String], default: ['Ground Floor', 'Garden & Terrace', 'Rooftop & Lounge'] })
  floors!: string[];

  @Prop({
    type: [String],
    default: [
      'Main Dining',
      'Bar Counter',
      'Garden Patio',
      'Private Lounge',
      'Cafe Counter',
      'Rooftop Deck',
    ],
  })
  zones!: string[];
}
export const TableSettingsSchema = SchemaFactory.createForClass(TableSettings);

@Schema({ timestamps: true })
export class Reservation extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true })
  branchId!: Types.ObjectId;

  @Prop({ type: String, default: '' })
  reservationCode!: string;

  @Prop({ type: String, required: true })
  guestName!: string;

  @Prop({ type: String, default: '' })
  guestPhone!: string;

  @Prop({ type: String, default: '' })
  guestEmail!: string;

  @Prop({ type: Number, required: true })
  partySize!: number;

  @Prop({ type: String, default: '' })
  reservationDate!: string;

  @Prop({ type: String, required: true })
  reservationTime!: string;

  @Prop({ type: Number, default: 90 })
  durationMinutes!: number;

  @Prop({ type: String, default: 'Phone' })
  channel!: 'Walk-in' | 'Phone' | 'Website' | 'Google Reserve' | 'VIP Concierge';

  @Prop({ type: String, default: '' })
  occasion!: string;

  @Prop({ type: String, default: '' })
  dietaryNotes!: string;

  @Prop({ type: Number, default: 0 })
  depositAmount!: number;

  @Prop({ type: String, default: 'None' })
  depositStatus!: 'None' | 'Pending' | 'Paid' | 'Refunded';

  @Prop({ type: String, default: '' })
  tableId!: string;

  @Prop({ type: String, default: '' })
  tableNumber!: string;

  @Prop({ type: String, default: '' })
  zone!: string;

  @Prop({ type: String, default: '' })
  assignedServer!: string;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Confirmed' })
  status!: string;

  @Prop({ type: Date })
  checkedInAt?: Date;

  @Prop({ type: Date })
  completedAt?: Date;

  @Prop({ type: String, default: '' })
  cancelledReason!: string;
}
export const ReservationSchema = SchemaFactory.createForClass(Reservation);

@Schema({ timestamps: true })
export class PosOrder extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true })
  branchId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  orderNumber!: string;

  @Prop({ type: String, default: 'POS' })
  channel!: string;

  @Prop({ type: String, default: 'Dine-In' })
  serviceType!: string;

  @Prop({ type: String, default: '' })
  tableNumber!: string;

  @Prop({ type: String, default: 'Walk-In Guest' })
  customerName!: string;

  @Prop({
    type: [
      {
        menuItemId: String,
        name: String,
        sku: String,
        qty: Number,
        unitPrice: Number,
        kitchenStation: String,
        notes: String,
        taxRate: Number,
        isTaxExempt: Boolean,
        modifiers: [{ groupName: String, optionName: String, priceDelta: Number }],
      },
    ],
    default: [],
  })
  items!: Array<{
    menuItemId: string;
    name: string;
    sku: string;
    qty: number;
    unitPrice: number;
    kitchenStation?: string;
    notes?: string;
    taxRate?: number;
    isTaxExempt?: boolean;
    modifiers?: Array<{ groupName: string; optionName: string; priceDelta: number }>;
  }>;

  @Prop({ type: Number, required: true })
  subtotal!: number;

  @Prop({ type: Number, default: 0 })
  discountAmount!: number;

  @Prop({ type: Number, default: 0 })
  serviceChargeAmount!: number;

  @Prop({ type: Number, default: 0 })
  taxableAmount!: number;

  @Prop({ type: Number, default: 0 })
  nonTaxableAmount!: number;

  @Prop({ type: Number, default: 13 })
  vatRate!: number;

  @Prop({ type: Number, default: 0 })
  taxAmount!: number;

  @Prop({ type: Number, default: 0 })
  tipAmount!: number;

  @Prop({ type: Number, required: true })
  totalAmount!: number;

  @Prop({ type: String, default: 'Card' })
  paymentMethod!: string;

  @Prop({ type: String, default: 'Completed' })
  status!: string;

  @Prop({ type: String, default: 'Queued' })
  kitchenStatus!: string;

  @Prop({ type: Boolean, default: false })
  isSyncedFromOffline!: boolean;

  @Prop({ type: String, default: '' })
  offlineClientId!: string;

  @Prop({ type: String, default: '' })
  cashierName!: string;

  @Prop({ type: String, default: '' })
  irdInvoiceNumber!: string;

  @Prop({ type: String, default: '2083/84' })
  fiscalYear!: string;

  @Prop({ type: String, default: '' })
  buyerPan!: string;

  @Prop({ type: String, default: '' })
  buyerAddress!: string;

  @Prop({ type: String, default: '' })
  companyName!: string;

  @Prop({ type: String, default: '' })
  companyNumber!: string;

  @Prop({ type: String, default: '' })
  companyAddress!: string;

  @Prop({ type: String, default: '' })
  companyDetailAddress!: string;

  @Prop({ type: String, default: '' })
  companyPanVat!: string;

  @Prop({ type: String, default: '' })
  companyContactPerson!: string;

  @Prop({ type: String, default: '' })
  companyContactPhone!: string;

  @Prop({ type: String, default: 'TAX INVOICE' })
  invoiceType!: 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE';

  @Prop({ type: String, default: 'Synced' })
  irdSyncStatus!: 'Synced' | 'Pending' | 'Offline';

  @Prop({ type: String, default: '' })
  irdVerificationCode!: string;

  @Prop({ type: Number, default: 0 })
  printCount!: number;

  @Prop({ type: Date })
  lastPrintedAt?: Date;

  @Prop({ type: String, default: 'Completed' })
  orderStatus!:
    | 'Pending'
    | 'Confirmed'
    | 'Preparing'
    | 'Ready'
    | 'Served'
    | 'Completed'
    | 'Cancelled'
    | 'Refunded';

  @Prop({ type: String, default: 'Paid' })
  paymentStatus!: 'Paid' | 'Pending' | 'Refunded' | 'Partial';

  @Prop({ type: String, default: '' })
  orderNotes!: string;

  @Prop({ type: String, default: '' })
  cancelledReason!: string;

  @Prop({ type: [String], default: [] })
  joinedTableNumbers!: string[];

  @Prop({ type: Boolean, default: false })
  isSplitBill!: boolean;

  @Prop({ type: Number, default: 0 })
  paidAmount!: number;

  @Prop({ type: Number, default: 0 })
  cashTendered!: number;

  @Prop({ type: Number, default: 0 })
  changeDue!: number;

  @Prop({ type: String, default: '' })
  paymentReference!: string;

  @Prop({
    type: [
      {
        splitId: String,
        label: String,
        splitMode: String,
        customerName: String,
        buyerPan: String,
        items: [
          {
            menuItemId: String,
            name: String,
            qty: Number,
            unitPrice: Number,
            isTaxExempt: Boolean,
          },
        ],
        subtotal: Number,
        serviceChargeAmount: Number,
        taxableAmount: Number,
        nonTaxableAmount: Number,
        taxAmount: Number,
        tipAmount: Number,
        amountDue: Number,
        paidAmount: Number,
        paymentMethod: String,
        paymentStatus: String,
        paymentReference: String,
        qrSessionToken: String,
        paidAt: Date,
        printCount: Number,
      },
    ],
    default: [],
  })
  billSplits!: Array<{
    splitId: string;
    label: string;
    splitMode: 'equal' | 'by_items' | 'custom_amount';
    customerName: string;
    buyerPan?: string;
    items: Array<{
      menuItemId?: string;
      name: string;
      qty: number;
      unitPrice: number;
      isTaxExempt?: boolean;
    }>;
    subtotal: number;
    serviceChargeAmount: number;
    taxableAmount: number;
    nonTaxableAmount: number;
    taxAmount: number;
    tipAmount: number;
    amountDue: number;
    paidAmount: number;
    paymentMethod: string;
    paymentStatus: 'Pending' | 'Paid' | 'Refunded';
    paymentReference?: string;
    qrSessionToken?: string;
    paidAt?: Date;
    printCount?: number;
  }>;
}
export const PosOrderSchema = SchemaFactory.createForClass(PosOrder);

@Schema({ timestamps: true })
export class KitchenTicket extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true })
  branchId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  orderNumber!: string;

  @Prop({ type: String, default: 'Hot Line' })
  station!: string;

  @Prop({ type: String, default: 'Dine-In' })
  serviceType!: string;

  @Prop({ type: String, default: '' })
  tableNumber!: string;

  @Prop({
    type: [{ name: String, qty: Number, notes: String, modifiers: [String], completed: Boolean }],
    default: [],
  })
  items!: Array<{
    name: string;
    qty: number;
    notes?: string;
    modifiers?: string[];
    completed?: boolean;
  }>;

  @Prop({ type: String, default: 'Normal' })
  priority!: 'Normal' | 'Rush';

  @Prop({ type: String, default: 'Queued' })
  status!: 'Queued' | 'Preparing' | 'Ready' | 'Served';

  @Prop({ type: String, default: 'Main' })
  course!: string;

  @Prop({ type: Number, default: 12 })
  targetPrepMinutes!: number;

  @Prop({ type: Date })
  startedAt?: Date;

  @Prop({ type: Date })
  readyAt?: Date;

  @Prop({ type: Date })
  servedAt?: Date;

  @Prop({ type: Number, default: 0 })
  prepDurationSec!: number;

  @Prop({ type: String, default: '' })
  assignedChef!: string;

  @Prop({ type: String, default: '' })
  routingRuleName!: string;
}
export const KitchenTicketSchema = SchemaFactory.createForClass(KitchenTicket);

@Schema({ timestamps: true })
export class CateringEvent extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  eventNumber!: string;

  @Prop({ type: String, required: true })
  eventName!: string;

  @Prop({ type: String, required: true })
  clientName!: string;

  @Prop({ type: String, default: '' })
  clientContact!: string;

  @Prop({ type: String, required: true })
  eventDate!: string;

  @Prop({ type: String, default: '18:00' })
  eventStartTime!: string;

  @Prop({ type: String, default: '23:00' })
  eventEndTime!: string;

  @Prop({ type: String, default: '' })
  venueAddress!: string;

  @Prop({ type: Number, required: true })
  guestCount!: number;

  @Prop({ type: String, default: 'Signature Banquet' })
  packageName!: string;

  @Prop({ type: String, default: '' })
  menuName!: string;

  @Prop({ type: String, default: 'Plated' })
  serviceStyle!: string;

  @Prop({ type: String, default: '' })
  coordinatorName!: string;

  @Prop({ type: String, default: '' })
  quoteId!: string;

  @Prop({ type: String, default: '' })
  contractId!: string;

  @Prop({ type: Number, required: true })
  totalValue!: number;

  @Prop({ type: Number, default: 0 })
  depositPaid!: number;

  @Prop({ type: String, default: 'Proposal' })
  status!: string;

  @Prop({
    type: [
      {
        category: String,
        description: String,
        budgetedAmount: Number,
        actualAmount: Number,
      },
    ],
    default: [],
  })
  costs!: Array<{
    category: 'Food & Ingredients' | 'Beverage' | 'Labor' | 'Equipment' | 'Logistics' | 'Other';
    description: string;
    budgetedAmount: number;
    actualAmount: number;
  }>;

  @Prop({
    type: [
      {
        equipmentId: String,
        itemName: String,
        qty: Number,
        status: String,
        rentalFee: Number,
      },
    ],
    default: [],
  })
  equipmentAllocations!: Array<{
    equipmentId: string;
    itemName: string;
    qty: number;
    status: 'Reserved' | 'Dispatched' | 'Returned';
    rentalFee: number;
  }>;

  @Prop({
    type: [
      {
        employeeId: String,
        staffName: String,
        role: String,
        shiftStart: String,
        shiftEnd: String,
        payRate: Number,
        status: String,
      },
    ],
    default: [],
  })
  staffAssignments!: Array<{
    employeeId?: string;
    staffName: string;
    role: string;
    shiftStart: string;
    shiftEnd: string;
    payRate: number;
    status: 'Scheduled' | 'Confirmed' | 'Checked In';
  }>;

  @Prop({
    type: [
      {
        taskCode: String,
        dishOrPrepName: String,
        department: String,
        targetQty: Number,
        unit: String,
        dueTime: String,
        assignedChef: String,
        status: String,
      },
    ],
    default: [],
  })
  productionTasks!: Array<{
    taskCode: string;
    dishOrPrepName: string;
    department: string;
    targetQty: number;
    unit: string;
    dueTime: string;
    assignedChef: string;
    status: 'Pending' | 'In Prep' | 'Ready' | 'Packed';
  }>;

  @Prop({
    type: Object,
    default: {
      dispatchVehicle: '',
      driverName: '',
      loadTime: '',
      departureTime: '',
      setupTime: '',
      teardownTime: '',
      routeNotes: '',
      dispatchStatus: 'Pending',
    },
  })
  logistics!: {
    dispatchVehicle: string;
    driverName: string;
    loadTime: string;
    departureTime: string;
    setupTime: string;
    teardownTime: string;
    routeNotes: string;
    dispatchStatus: 'Pending' | 'Loading' | 'En Route' | 'On Site' | 'Returned';
  };

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const CateringEventSchema = SchemaFactory.createForClass(CateringEvent);

@Schema({ timestamps: true })
export class ProductionBatch extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  batchCode!: string;

  @Prop({ type: String, required: true })
  productName!: string;

  @Prop({ type: String, default: 'Bakery & Pastry' })
  department!: string;

  @Prop({ type: Number, required: true })
  plannedQty!: number;

  @Prop({ type: Number, default: 0 })
  producedQty!: number;

  @Prop({ type: Number, default: 0 })
  wasteQty!: number;

  @Prop({ type: String, default: 'units' })
  unit!: string;

  @Prop({ type: String, default: '' })
  leadChef!: string;

  @Prop({ type: String, default: 'Planned' })
  status!: 'Planned' | 'In Progress' | 'Completed' | 'Cancelled';

  @Prop({ type: String, default: '' })
  recipeId!: string;

  @Prop({ type: String, default: '' })
  recipeCode!: string;

  @Prop({ type: String, default: '' })
  planId!: string;

  @Prop({ type: Number, default: 0 })
  batchCost!: number;

  @Prop({ type: Date })
  startedAt?: Date;

  @Prop({ type: Date })
  completedAt?: Date;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const ProductionBatchSchema = SchemaFactory.createForClass(ProductionBatch);

@Schema({ timestamps: true })
export class DeliveryJob extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, default: '' })
  trackingCode!: string;

  @Prop({ type: String, required: true })
  orderNumber!: string;

  @Prop({ type: String, required: true })
  customerName!: string;

  @Prop({ type: String, default: '' })
  customerPhone!: string;

  @Prop({ type: String, default: 'Flagship Kitchen' })
  pickupAddress!: string;

  @Prop({ type: String, required: true })
  deliveryAddress!: string;

  @Prop({ type: String, default: 'RestroOS Fleet' })
  provider!: string;

  @Prop({ type: String, default: '' })
  partnerId!: string;

  @Prop({ type: String, default: '' })
  driverId!: string;

  @Prop({ type: String, default: 'Unassigned' })
  riderName!: string;

  @Prop({ type: String, default: '' })
  riderPhone!: string;

  @Prop({ type: Number, default: 25 })
  etaMinutes!: number;

  @Prop({ type: Number, default: 4.5 })
  deliveryFee!: number;

  @Prop({ type: Number, default: 0 })
  orderTotal!: number;

  @Prop({ type: String, default: 'Paid' })
  paymentStatus!: string;

  @Prop({ type: String, default: 'Standard' })
  priority!: 'Standard' | 'Priority' | 'VIP';

  @Prop({ type: Date })
  assignedAt?: Date;

  @Prop({ type: Date })
  pickedUpAt?: Date;

  @Prop({ type: Date })
  deliveredAt?: Date;

  @Prop({
    type: [{ stage: String, label: String, locationNote: String, actor: String, timestamp: Date }],
    default: [],
  })
  trackingEvents!: Array<{
    stage: string;
    label: string;
    locationNote: string;
    actor: string;
    timestamp: Date;
  }>;

  @Prop({
    type: Object,
    default: { recipientName: '', method: '', note: '', timestamp: null },
  })
  proofOfDelivery!: {
    recipientName: string;
    method: string;
    note: string;
    timestamp?: Date | null;
  };

  @Prop({ type: String, default: '' })
  failureReason!: string;

  @Prop({ type: String, default: 'Pending Pickup' })
  status!: 'Pending Pickup' | 'Assigned' | 'Picked Up' | 'Out for Delivery' | 'Delivered' | 'Failed' | 'Cancelled';
}
export const DeliveryJobSchema = SchemaFactory.createForClass(DeliveryJob);

@Schema({ timestamps: true })
export class InventoryItem extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', index: true })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  sku!: string;

  @Prop({ type: String, required: true })
  category!: string;

  @Prop({ type: String, required: true })
  unit!: string;

  @Prop({ type: Number, required: true })
  currentStock!: number;

  @Prop({ type: Number, required: true })
  reorderLevel!: number;

  @Prop({ type: Number, required: true })
  unitCost!: number;

  @Prop({ type: String, default: '' })
  supplierName!: string;

  @Prop({ type: String, default: 'In Stock' })
  status!: string;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: 'Main Walk-In & Pantry' })
  warehouseName!: string;

  @Prop({ type: Number, default: 0 })
  reservedQty!: number;

  @Prop({ type: Boolean, default: true })
  trackBatches!: boolean;

  @Prop({ type: Date })
  lastCountedAt?: Date;
}
export const InventoryItemSchema = SchemaFactory.createForClass(InventoryItem);

@Schema({ timestamps: true })
export class Supplier extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, default: '' })
  supplierCode!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  contactPerson!: string;

  @Prop({ type: String, default: '' })
  email!: string;

  @Prop({ type: String, default: '' })
  phone!: string;

  @Prop({ type: String, default: 'General Produce' })
  category!: string;

  @Prop({ type: String, default: 'Net 15' })
  paymentTerms!: string;

  @Prop({ type: String, default: '' })
  address!: string;

  @Prop({ type: String, default: '' })
  city!: string;

  @Prop({ type: String, default: '' })
  country!: string;

  @Prop({ type: String, default: '' })
  taxId!: string;

  @Prop({ type: String, default: '' })
  website!: string;

  @Prop({ type: Number, default: 2 })
  leadTimeDays!: number;

  @Prop({ type: Number, default: 4.8 })
  rating!: number;

  @Prop({ type: Number, default: 25000 })
  creditLimit!: number;

  @Prop({ type: Number, default: 96 })
  onTimeDeliveryRate!: number;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Active' })
  status!: string;
}
export const SupplierSchema = SchemaFactory.createForClass(Supplier);

@Schema({ timestamps: true })
export class PurchaseOrder extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  poNumber!: string;

  @Prop({ type: String, default: '' })
  supplierId!: string;

  @Prop({ type: String, required: true })
  supplierName!: string;

  @Prop({ type: String, default: '' })
  requisitionId!: string;

  @Prop({ type: String, default: '' })
  requisitionNumber!: string;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: 'Main Walk-In Cooler' })
  warehouseName!: string;

  @Prop({ type: String, default: 'Net 15' })
  paymentTerms!: string;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        sku: String,
        unit: String,
        qty: Number,
        receivedQty: Number,
        unitCost: Number,
      },
    ],
    default: [],
  })
  lines!: Array<{
    inventoryItemId?: string;
    itemName: string;
    sku?: string;
    unit?: string;
    qty: number;
    receivedQty?: number;
    unitCost: number;
  }>;

  @Prop({ type: Number, default: 0 })
  subtotal!: number;

  @Prop({ type: Number, default: 0 })
  taxAmount!: number;

  @Prop({ type: Number, default: 0 })
  shippingFee!: number;

  @Prop({ type: Number, required: true })
  totalAmount!: number;

  @Prop({ type: String, default: '' })
  expectedDate!: string;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: '' })
  approvedBy!: string;

  @Prop({ type: Date })
  approvedAt?: Date;

  @Prop({ type: String, default: 'Ordered' })
  status!:
    | 'Draft'
    | 'Pending Approval'
    | 'Ordered'
    | 'Partially Received'
    | 'Received'
    | 'Cancelled';
}
export const PurchaseOrderSchema = SchemaFactory.createForClass(PurchaseOrder);

@Schema({ timestamps: true })
export class Customer extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  email!: string;

  @Prop({ type: String, default: '' })
  phone!: string;

  @Prop({ type: String, default: 'Regular' })
  tier!: 'Regular' | 'Silver' | 'Gold' | 'VIP';

  @Prop({ type: Number, default: 0 })
  loyaltyPoints!: number;

  @Prop({ type: Number, default: 0 })
  visitsCount!: number;

  @Prop({ type: Number, default: 0 })
  lifetimeSpend!: number;

  @Prop({ type: String, default: '' })
  dietaryPreferences!: string;
}
export const CustomerSchema = SchemaFactory.createForClass(Customer);

@Schema({ timestamps: true })
export class MarketingCampaign extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, required: true, uppercase: true, trim: true })
  promoCode!: string;

  @Prop({ type: String, default: 'Percentage' })
  discountType!: 'Percentage' | 'Fixed';

  @Prop({ type: Number, required: true })
  discountValue!: number;

  @Prop({ type: String, default: 'All Guests' })
  targetSegment!: string;

  @Prop({ type: String, default: 'Email & SMS' })
  channel!: string;

  @Prop({ type: Number, default: 0 })
  redemptions!: number;

  @Prop({ type: Number, default: 0 })
  revenueAttributed!: number;

  @Prop({ type: String, default: 'Active' })
  status!: 'Active' | 'Paused' | 'Ended';
}
export const MarketingCampaignSchema = SchemaFactory.createForClass(MarketingCampaign);

@Schema({ timestamps: true })
export class PaymentRecord extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  referenceNumber!: string;

  @Prop({ type: String, default: '' })
  orderNumber!: string;

  @Prop({ type: Number, required: true })
  amount!: number;

  @Prop({ type: Number, default: 0 })
  tipAmount!: number;

  @Prop({ type: String, required: true })
  method!: string;

  @Prop({ type: String, default: 'Stripe Terminal' })
  gateway!: string;

  @Prop({ type: String, default: 'Captured' })
  status!: 'Captured' | 'Pending' | 'Refunded';

  @Prop({ type: String, default: '' })
  splitId!: string;

  @Prop({ type: String, default: '' })
  splitLabel!: string;

  @Prop({ type: String, default: '' })
  settlementAccount!: string;

  @Prop({ type: String, default: '' })
  qrSessionToken!: string;

  @Prop({ type: Number, default: 0 })
  cashTendered!: number;

  @Prop({ type: Number, default: 0 })
  changeDue!: number;

  @Prop({ type: String, default: '' })
  customerNote!: string;
}
export const PaymentRecordSchema = SchemaFactory.createForClass(PaymentRecord);

@Schema({ timestamps: true })
export class FinancialAccount extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  code!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, required: true })
  accountType!: 'Asset' | 'Liability' | 'Revenue' | 'Expense' | 'Equity';

  @Prop({ type: String, default: '' })
  subtype!: string;

  @Prop({ type: String, default: '' })
  parentCode!: string;

  @Prop({ type: String, default: 'Debit' })
  normalBalance!: 'Debit' | 'Credit';

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: false })
  isSystem!: boolean;

  @Prop({ type: Number, default: 0 })
  balance!: number;

  @Prop({ type: String, default: 'Active' })
  status!: string;
}
export const FinancialAccountSchema = SchemaFactory.createForClass(FinancialAccount);

@Schema({ timestamps: true })
export class ReconciliationRecord extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  shiftDate!: string;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: Number, required: true })
  expectedCash!: number;

  @Prop({ type: Number, required: true })
  countedCash!: number;

  @Prop({ type: Number, required: true })
  expectedCard!: number;

  @Prop({ type: Number, required: true })
  settledCard!: number;

  @Prop({ type: Number, required: true })
  variance!: number;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Pending Review' })
  status!: 'Pending Review' | 'Reconciled' | 'Flagged';

  @Prop({ type: String, default: '' })
  reconciledBy!: string;
}
export const ReconciliationRecordSchema = SchemaFactory.createForClass(ReconciliationRecord);

@Schema({ timestamps: true })
export class SubscriptionRecord extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  planName!: string;

  @Prop({ type: String, required: true })
  billingCycle!: 'Monthly' | 'Annual';

  @Prop({ type: Number, required: true })
  monthlyPrice!: number;

  @Prop({ type: Number, default: 10 })
  maxBranches!: number;

  @Prop({ type: Number, default: 150 })
  maxUsers!: number;

  @Prop({ type: String, default: 'Active' })
  status!: string;

  @Prop({ type: String, default: '2026-12-29' })
  renewalDate!: string;

  @Prop({ type: String, default: '' })
  billingEmail!: string;

  @Prop({ type: String, default: '4242' })
  paymentMethodLast4!: string;

  @Prop({ type: Boolean, default: true })
  autoRenew!: boolean;

  @Prop({ type: String, default: '' })
  trialEndsAt!: string;

  @Prop({ type: String, default: '' })
  lastBilledAt!: string;

  @Prop({ type: [String], default: [] })
  features!: string[];

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const SubscriptionRecordSchema = SchemaFactory.createForClass(SubscriptionRecord);

@Schema({ timestamps: true })
export class SubscriptionPlan extends Document {
  @Prop({ type: String, required: true, unique: true, trim: true })
  code!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  tagline!: string;

  @Prop({ type: Number, required: true })
  monthlyPrice!: number;

  @Prop({ type: Number, required: true })
  annualPrice!: number;

  @Prop({ type: Number, default: 1 })
  maxBranches!: number;

  @Prop({ type: Number, default: 15 })
  maxUsers!: number;

  @Prop({ type: [String], default: [] })
  features!: string[];

  @Prop({ type: Object, default: () => ({ ...DEFAULT_TENANT_FEATURES }) })
  featureMatrix!: Record<string, boolean>;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: Number, default: 0 })
  sortOrder!: number;
}
export const SubscriptionPlanSchema = SchemaFactory.createForClass(SubscriptionPlan);

@Schema({ timestamps: true })
export class IntegrationConfig extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: false, index: true })
  tenantId?: Types.ObjectId;

  @Prop({ type: String, default: 'tenant' })
  scope!: 'platform' | 'tenant';

  @Prop({ type: String, required: true })
  providerKey!: string;

  @Prop({ type: String, required: true })
  displayName!: string;

  @Prop({ type: String, required: true })
  category!: string;

  @Prop({ type: String, default: '' })
  webhookUrl!: string;

  @Prop({ type: String, default: '' })
  accountIdentifier!: string;

  @Prop({ type: Boolean, default: false })
  isEnabled!: boolean;

  @Prop({ type: String, default: 'Disconnected' })
  syncStatus!: string;

  @Prop({ type: Date })
  lastSyncedAt?: Date;
}
export const IntegrationConfigSchema = SchemaFactory.createForClass(IntegrationConfig);

@Schema({ timestamps: true })
export class StoredFile extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', index: true })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true })
  originalName!: string;

  @Prop({ type: String, required: true })
  storedName!: string;

  @Prop({ type: String, required: true })
  mimeType!: string;

  @Prop({ type: Number, required: true })
  sizeBytes!: number;

  @Prop({ type: String, default: 'local' })
  storageProvider!: 'local' | 'cloud';

  @Prop({ type: String, default: 'General' })
  folder!: string;

  @Prop({ type: String, default: '' })
  uploadedBy!: string;

  @Prop({ type: String, default: '' })
  uploadedByUserId!: string;

  @Prop({ type: String, default: 'ALL_TENANT' })
  visibilityScope!: 'ALL_TENANT' | 'ROLE_AND_USER' | 'ADMINS_ONLY';

  @Prop({ type: [String], default: [] })
  allowedRoleKeys!: string[];

  @Prop({ type: [String], default: [] })
  allowedUserIds!: string[];

  @Prop({ type: [String], default: [] })
  allowedPermissions!: string[];

  @Prop({ type: String, required: true })
  publicUrl!: string;
}
export const StoredFileSchema = SchemaFactory.createForClass(StoredFile);
StoredFileSchema.index({ tenantId: 1, storedName: 1 });

@Schema({ timestamps: true })
export class AppNotification extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, required: true })
  message!: string;

  @Prop({ type: String, default: 'info' })
  severity!: 'info' | 'warning' | 'critical' | 'success';

  @Prop({ type: String, default: 'System' })
  module!: string;

  @Prop({ type: Boolean, default: false })
  isRead!: boolean;
}
export const AppNotificationSchema = SchemaFactory.createForClass(AppNotification);

@Schema({ timestamps: true })
export class SystemLog extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', index: true })
  tenantId?: Types.ObjectId;

  @Prop({ type: String, default: 'INFO' })
  level!: 'INFO' | 'WARN' | 'ERROR';

  @Prop({ type: String, required: true })
  module!: string;

  @Prop({ type: String, required: true })
  message!: string;

  @Prop({ type: Number, default: 0 })
  latencyMs!: number;

  @Prop({ type: String, default: '' })
  route!: string;
}
export const SystemLogSchema = SchemaFactory.createForClass(SystemLog);

@Schema({ timestamps: true })
export class AuditLog extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, default: '' })
  actorName!: string;

  @Prop({ type: String, default: '' })
  actorRole!: string;

  @Prop({ type: String, required: true })
  action!: string;

  @Prop({ type: String, required: true })
  resource!: string;

  @Prop({ type: String, default: '' })
  resourceId!: string;

  @Prop({ type: String, default: '' })
  summary!: string;
}
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);

// --- MENU MANAGEMENT SCHEMAS ---

@Schema({ timestamps: true })
export class MenuCategory extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  code!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Number, default: 1 })
  displayOrder!: number;

  @Prop({ type: String, default: 'Hot Line' })
  kitchenStationDefault!: string;

  @Prop({ type: String, default: 'menu' })
  catalogScope!: 'menu' | 'retail' | 'both';

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const MenuCategorySchema = SchemaFactory.createForClass(MenuCategory);

@Schema({ timestamps: true })
export class MenuDefinition extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  code!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: String, default: 'All' })
  channel!: string;

  @Prop({ type: [String], default: [] })
  branchIds!: string[];

  @Prop({ type: String, default: '' })
  priceListId!: string;

  @Prop({ type: String, default: '06:00' })
  activeFrom!: string;

  @Prop({ type: String, default: '23:30' })
  activeTo!: string;

  @Prop({ type: [String], default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] })
  daysOfWeek!: string[];

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({
    type: [{ title: String, categoryName: String, itemIds: [String], displayOrder: Number }],
    default: [],
  })
  sections!: Array<{
    title: string;
    categoryName: string;
    itemIds: string[];
    displayOrder: number;
  }>;
}
export const MenuDefinitionSchema = SchemaFactory.createForClass(MenuDefinition);

@Schema({ timestamps: true })
export class ModifierGroup extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: 'single' })
  selectionType!: 'single' | 'multiple';

  @Prop({ type: Boolean, default: false })
  required!: boolean;

  @Prop({ type: Number, default: 0 })
  minSelect!: number;

  @Prop({ type: Number, default: 1 })
  maxSelect!: number;

  @Prop({
    type: [
      { name: String, priceDelta: Number, isDefault: Boolean, isAvailable: Boolean, sku: String },
    ],
    default: [],
  })
  options!: Array<{
    name: string;
    priceDelta: number;
    isDefault: boolean;
    isAvailable: boolean;
    sku?: string;
  }>;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const ModifierGroupSchema = SchemaFactory.createForClass(ModifierGroup);

@Schema({ timestamps: true })
export class PriceList extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  code!: string;

  @Prop({ type: String, default: 'POS' })
  channel!: string;

  @Prop({ type: String, default: 'USD' })
  currency!: string;

  @Prop({ type: String, default: 'percent_discount' })
  adjustmentType!: 'fixed_override' | 'percent_markup' | 'percent_discount';

  @Prop({ type: Number, default: 0 })
  adjustmentValue!: number;

  @Prop({
    type: [{ menuItemId: String, itemName: String, customPrice: Number }],
    default: [],
  })
  itemOverrides!: Array<{ menuItemId: string; itemName: string; customPrice: number }>;

  @Prop({ type: String, default: '' })
  validFrom!: string;

  @Prop({ type: String, default: '' })
  validTo!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const PriceListSchema = SchemaFactory.createForClass(PriceList);

@Schema({ timestamps: true })
export class TaxCategory extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: Number, required: true })
  rate!: number;

  @Prop({ type: String, default: 'VAT' })
  taxType!: 'VAT' | 'Sales Tax' | 'Service Charge' | 'Excise' | 'Exempt';

  @Prop({ type: Boolean, default: false })
  isInclusive!: boolean;

  @Prop({ type: Boolean, default: false })
  isDefault!: boolean;

  @Prop({ type: String, default: 'VAT13' })
  irdTaxCode!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const TaxCategorySchema = SchemaFactory.createForClass(TaxCategory);

@Schema({ timestamps: true })
export class UnitOfMeasurement extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  symbol!: string;

  @Prop({ type: String, default: 'Serving' })
  category!: 'Weight' | 'Volume' | 'Count' | 'Serving';

  @Prop({ type: String, default: 'pcs' })
  baseUnitSymbol!: string;

  @Prop({ type: Number, default: 1 })
  conversionFactor!: number;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const UnitOfMeasurementSchema = SchemaFactory.createForClass(UnitOfMeasurement);

// --- KITCHEN MANAGEMENT SCHEMAS ---

@Schema({ timestamps: true })
export class KitchenStation extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  code!: string;

  @Prop({ type: String, default: 'KDS-Main' })
  printerName!: string;

  @Prop({ type: String, default: '#059669' })
  displayColor!: string;

  @Prop({ type: Number, default: 12 })
  slaMinutes!: number;

  @Prop({ type: Number, default: 15 })
  maxConcurrentTickets!: number;

  @Prop({ type: [String], default: [] })
  assignedStaff!: string[];

  @Prop({ type: Boolean, default: true })
  autoPrintTicket!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const KitchenStationSchema = SchemaFactory.createForClass(KitchenStation);

@Schema({ timestamps: true })
export class KitchenRoutingRule extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: Number, default: 10 })
  priority!: number;

  @Prop({ type: String, default: 'category' })
  matchType!: 'category' | 'channel' | 'serviceType' | 'item_sku';

  @Prop({ type: String, required: true })
  matchValue!: string;

  @Prop({ type: String, required: true })
  targetStation!: string;

  @Prop({ type: String, default: 'Main' })
  course!: 'Starter' | 'Main' | 'Dessert' | 'Beverage';

  @Prop({ type: Boolean, default: false })
  autoRush!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const KitchenRoutingRuleSchema = SchemaFactory.createForClass(KitchenRoutingRule);

// --- INVENTORY MANAGEMENT SCHEMAS ---

@Schema({ timestamps: true })
export class Warehouse extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: 'Dry Store' })
  warehouseType!:
    | 'Cold Storage'
    | 'Dry Store'
    | 'Freezer'
    | 'Bar Cellar'
    | 'Commissary'
    | 'Branch Store';

  @Prop({ type: String, default: 'Ambient (18°C)' })
  temperatureRange!: string;

  @Prop({ type: String, default: '' })
  managerName!: string;

  @Prop({ type: Number, default: 5000 })
  capacityUnits!: number;

  @Prop({ type: Boolean, default: false })
  isDefault!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const WarehouseSchema = SchemaFactory.createForClass(Warehouse);

@Schema({ timestamps: true })
export class InventoryBatch extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  warehouseName!: string;

  @Prop({ type: String, required: true })
  inventoryItemId!: string;

  @Prop({ type: String, required: true })
  itemName!: string;

  @Prop({ type: String, default: '' })
  sku!: string;

  @Prop({ type: String, required: true })
  batchNumber!: string;

  @Prop({ type: Number, required: true })
  quantity!: number;

  @Prop({ type: Number, required: true })
  remainingQty!: number;

  @Prop({ type: String, default: 'kg' })
  unit!: string;

  @Prop({ type: Number, default: 0 })
  unitCost!: number;

  @Prop({ type: String, default: '' })
  manufacturedDate!: string;

  @Prop({ type: String, required: true })
  expiryDate!: string;

  @Prop({ type: String, default: '' })
  supplierName!: string;

  @Prop({ type: String, default: 'Active' })
  status!: 'Active' | 'Expiring Soon' | 'Expired' | 'Depleted';
}
export const InventoryBatchSchema = SchemaFactory.createForClass(InventoryBatch);

@Schema({ timestamps: true })
export class InventoryLedgerEntry extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  warehouseName!: string;

  @Prop({ type: String, required: true })
  inventoryItemId!: string;

  @Prop({ type: String, required: true })
  itemName!: string;

  @Prop({ type: String, default: '' })
  sku!: string;

  @Prop({ type: String, required: true })
  movementType!:
    | 'Receipt'
    | 'Issue'
    | 'Adjustment'
    | 'Count Variance'
    | 'Transfer In'
    | 'Transfer Out'
    | 'Reservation'
    | 'Release'
    | 'Batch Waste';

  @Prop({ type: String, default: '' })
  referenceNo!: string;

  @Prop({ type: Number, required: true })
  qtyChange!: number;

  @Prop({ type: Number, required: true })
  balanceAfter!: number;

  @Prop({ type: String, default: 'kg' })
  unit!: string;

  @Prop({ type: Number, default: 0 })
  unitCost!: number;

  @Prop({ type: Number, default: 0 })
  totalValue!: number;

  @Prop({ type: String, default: '' })
  reason!: string;

  @Prop({ type: String, default: '' })
  performedBy!: string;
}
export const InventoryLedgerEntrySchema = SchemaFactory.createForClass(InventoryLedgerEntry);

@Schema({ timestamps: true })
export class StockAdjustment extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  warehouseName!: string;

  @Prop({ type: String, required: true })
  adjustmentNumber!: string;

  @Prop({ type: String, required: true })
  inventoryItemId!: string;

  @Prop({ type: String, required: true })
  itemName!: string;

  @Prop({ type: String, default: '' })
  sku!: string;

  @Prop({ type: String, default: 'Correction' })
  adjustmentType!: 'Damage' | 'Spoilage' | 'Shrinkage' | 'Correction' | 'Found Stock';

  @Prop({ type: Number, required: true })
  qtyChange!: number;

  @Prop({ type: String, default: 'kg' })
  unit!: string;

  @Prop({ type: Number, default: 0 })
  unitCost!: number;

  @Prop({ type: String, default: '' })
  reason!: string;

  @Prop({ type: String, default: '' })
  approvedBy!: string;

  @Prop({ type: String, default: 'Completed' })
  status!: string;
}
export const StockAdjustmentSchema = SchemaFactory.createForClass(StockAdjustment);

@Schema({ timestamps: true })
export class StockCount extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  warehouseName!: string;

  @Prop({ type: String, required: true })
  countNumber!: string;

  @Prop({ type: String, required: true })
  countDate!: string;

  @Prop({ type: String, default: 'Cycle Count' })
  countType!: 'Cycle Count' | 'Full Physical' | 'Spot Check';

  @Prop({ type: String, default: '' })
  countedBy!: string;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        sku: String,
        unit: String,
        systemQty: Number,
        countedQty: Number,
        variance: Number,
        unitCost: Number,
      },
    ],
    default: [],
  })
  items!: Array<{
    inventoryItemId: string;
    itemName: string;
    sku: string;
    unit: string;
    systemQty: number;
    countedQty: number;
    variance: number;
    unitCost: number;
  }>;

  @Prop({ type: Number, default: 0 })
  totalVarianceValue!: number;

  @Prop({ type: String, default: 'Draft' })
  status!: 'Draft' | 'Posted';
}
export const StockCountSchema = SchemaFactory.createForClass(StockCount);

@Schema({ timestamps: true })
export class StockIssue extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  warehouseName!: string;

  @Prop({ type: String, required: true })
  issueNumber!: string;

  @Prop({ type: String, required: true })
  issuedToDepartment!: string;

  @Prop({ type: String, default: '' })
  issuedToPerson!: string;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        sku: String,
        qty: Number,
        unit: String,
        unitCost: Number,
      },
    ],
    default: [],
  })
  items!: Array<{
    inventoryItemId: string;
    itemName: string;
    sku: string;
    qty: number;
    unit: string;
    unitCost: number;
  }>;

  @Prop({ type: Number, default: 0 })
  totalValue!: number;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Issued' })
  status!: string;
}
export const StockIssueSchema = SchemaFactory.createForClass(StockIssue);

@Schema({ timestamps: true })
export class StockReceipt extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  warehouseName!: string;

  @Prop({ type: String, required: true })
  receiptNumber!: string;

  @Prop({ type: String, default: '' })
  poId!: string;

  @Prop({ type: String, default: '' })
  poNumber!: string;

  @Prop({ type: String, default: '' })
  supplierId!: string;

  @Prop({ type: String, required: true })
  supplierName!: string;

  @Prop({ type: String, required: true })
  receivedDate!: string;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        sku: String,
        qty: Number,
        rejectedQty: Number,
        unit: String,
        unitCost: Number,
        batchNumber: String,
        expiryDate: String,
        qcNote: String,
      },
    ],
    default: [],
  })
  items!: Array<{
    inventoryItemId: string;
    itemName: string;
    sku: string;
    qty: number;
    rejectedQty?: number;
    unit: string;
    unitCost: number;
    batchNumber?: string;
    expiryDate?: string;
    qcNote?: string;
  }>;

  @Prop({ type: Number, default: 0 })
  totalValue!: number;

  @Prop({ type: String, default: '' })
  receivedBy!: string;

  @Prop({ type: String, default: 'Passed' })
  qcStatus!: 'Passed' | 'Partial Hold' | 'Failed';

  @Prop({ type: Boolean, default: false })
  invoiceLinked!: boolean;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Received' })
  status!: string;
}
export const StockReceiptSchema = SchemaFactory.createForClass(StockReceipt);

@Schema({ timestamps: true })
export class StockReservation extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  warehouseName!: string;

  @Prop({ type: String, required: true })
  reservationNumber!: string;

  @Prop({ type: String, required: true })
  inventoryItemId!: string;

  @Prop({ type: String, required: true })
  itemName!: string;

  @Prop({ type: String, default: '' })
  sku!: string;

  @Prop({ type: Number, required: true })
  reservedQty!: number;

  @Prop({ type: String, default: 'kg' })
  unit!: string;

  @Prop({ type: String, default: 'Catering Event' })
  purpose!: 'Catering Event' | 'Production Batch' | 'VIP Banquet' | 'Order Hold';

  @Prop({ type: String, default: '' })
  referenceLabel!: string;

  @Prop({ type: String, default: '' })
  neededByDate!: string;

  @Prop({ type: String, default: 'Active' })
  status!: 'Active' | 'Fulfilled' | 'Released';
}
export const StockReservationSchema = SchemaFactory.createForClass(StockReservation);

@Schema({ timestamps: true })
export class StockTransfer extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  transferNumber!: string;

  @Prop({ type: String, required: true })
  fromWarehouseId!: string;

  @Prop({ type: String, required: true })
  fromWarehouseName!: string;

  @Prop({ type: String, required: true })
  toWarehouseId!: string;

  @Prop({ type: String, required: true })
  toWarehouseName!: string;

  @Prop({
    type: [{ inventoryItemId: String, itemName: String, sku: String, qty: Number, unit: String }],
    default: [],
  })
  items!: Array<{
    inventoryItemId: string;
    itemName: string;
    sku: string;
    qty: number;
    unit: string;
  }>;

  @Prop({ type: String, default: '' })
  requestedBy!: string;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Requested' })
  status!: 'Requested' | 'In Transit' | 'Completed' | 'Cancelled';
}
export const StockTransferSchema = SchemaFactory.createForClass(StockTransfer);

// --- RETAIL MANAGEMENT SCHEMAS ---

@Schema({ timestamps: true })
export class RetailBrand extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  code!: string;

  @Prop({ type: String, default: '' })
  country!: string;

  @Prop({ type: String, default: '' })
  website!: string;

  @Prop({ type: String, default: '' })
  supportContact!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const RetailBrandSchema = SchemaFactory.createForClass(RetailBrand);

@Schema({ timestamps: true })
export class RetailBundle extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  sku!: string;

  @Prop({ type: Number, required: true })
  bundlePrice!: number;

  @Prop({ type: Number, default: 0 })
  compareAtPrice!: number;

  @Prop({
    type: [{ menuItemId: String, itemName: String, sku: String, qty: Number }],
    default: [],
  })
  items!: Array<{ menuItemId: string; itemName: string; sku: string; qty: number }>;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: String, default: '' })
  imageUrl!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const RetailBundleSchema = SchemaFactory.createForClass(RetailBundle);

@Schema({ timestamps: true })
export class RetailLayoutZone extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  zoneName!: string;

  @Prop({ type: String, default: '' })
  zoneCode!: string;

  @Prop({ type: String, default: 'Wall Bay' })
  zoneType!:
    | 'Wall Bay'
    | 'Island Gondola'
    | 'Checkout Counter'
    | 'Chiller Display'
    | 'Service Desk';

  @Prop({ type: String, default: 'Aisle 1' })
  aisle!: string;

  @Prop({ type: Number, default: 4 })
  shelvesCount!: number;

  @Prop({ type: Number, default: 80 })
  capacityUnits!: number;

  @Prop({ type: [String], default: [] })
  assignedCategories!: string[];

  @Prop({ type: [String], default: [] })
  assignedSkus!: string[];

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const RetailLayoutZoneSchema = SchemaFactory.createForClass(RetailLayoutZone);

@Schema({ timestamps: true })
export class RetailSerial extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, default: '' })
  menuItemId!: string;

  @Prop({ type: String, required: true })
  itemName!: string;

  @Prop({ type: String, default: '' })
  sku!: string;

  @Prop({ type: String, required: true, trim: true })
  serialNumber!: string;

  @Prop({ type: String, default: '' })
  batchNumber!: string;

  @Prop({ type: String, default: 'Main Retail Floor' })
  warehouseName!: string;

  @Prop({ type: String, default: 'In Stock' })
  status!: 'In Stock' | 'Reserved' | 'Sold' | 'Returned' | 'In Service' | 'Defective';

  @Prop({ type: String, default: '' })
  orderNumber!: string;

  @Prop({ type: String, default: '' })
  customerName!: string;

  @Prop({ type: String, default: '' })
  soldAt!: string;

  @Prop({ type: Number, default: 12 })
  warrantyMonths!: number;

  @Prop({ type: String, default: '' })
  warrantyExpiresAt!: string;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const RetailSerialSchema = SchemaFactory.createForClass(RetailSerial);

@Schema({ timestamps: true })
export class RetailReturn extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  returnNumber!: string;

  @Prop({ type: String, default: '' })
  orderNumber!: string;

  @Prop({ type: String, required: true })
  customerName!: string;

  @Prop({
    type: [
      {
        menuItemId: String,
        itemName: String,
        sku: String,
        serialNumber: String,
        qty: Number,
        unitPrice: Number,
      },
    ],
    default: [],
  })
  items!: Array<{
    menuItemId: string;
    itemName: string;
    sku: string;
    serialNumber?: string;
    qty: number;
    unitPrice: number;
  }>;

  @Prop({ type: String, default: 'Customer Return' })
  returnReason!: string;

  @Prop({ type: String, default: 'Opened' })
  condition!: 'Unopened' | 'Opened' | 'Defective';

  @Prop({ type: String, default: 'Refund' })
  resolution!: 'Refund' | 'Exchange' | 'Store Credit';

  @Prop({ type: Number, default: 0 })
  refundAmount!: number;

  @Prop({ type: Boolean, default: false })
  restocked!: boolean;

  @Prop({ type: String, default: 'Requested' })
  status!: 'Requested' | 'Approved' | 'Completed' | 'Rejected';

  @Prop({ type: String, default: '' })
  processedBy!: string;
}
export const RetailReturnSchema = SchemaFactory.createForClass(RetailReturn);

@Schema({ timestamps: true })
export class RetailServiceTicket extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  ticketNumber!: string;

  @Prop({ type: String, required: true })
  customerName!: string;

  @Prop({ type: String, default: '' })
  customerPhone!: string;

  @Prop({ type: String, required: true })
  itemName!: string;

  @Prop({ type: String, default: '' })
  serialNumber!: string;

  @Prop({ type: String, default: 'Calibration & Setup' })
  serviceType!:
    | 'Calibration & Setup'
    | 'Repair'
    | 'Gift Wrapping'
    | 'Custom Grinding'
    | 'Engraving'
    | 'Warranty Inspection';

  @Prop({ type: Number, default: 0 })
  fee!: number;

  @Prop({ type: String, default: '' })
  assignedTechnician!: string;

  @Prop({ type: String, default: '' })
  promisedDate!: string;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Queued' })
  status!: 'Queued' | 'In Progress' | 'Ready' | 'Completed';
}
export const RetailServiceTicketSchema = SchemaFactory.createForClass(RetailServiceTicket);

@Schema({ timestamps: true })
export class RetailWarranty extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  warrantyNumber!: string;

  @Prop({ type: String, default: '' })
  menuItemId!: string;

  @Prop({ type: String, required: true })
  itemName!: string;

  @Prop({ type: String, default: '' })
  serialNumber!: string;

  @Prop({ type: String, default: '' })
  orderNumber!: string;

  @Prop({ type: String, required: true })
  customerName!: string;

  @Prop({ type: Number, default: 12 })
  coverageMonths!: number;

  @Prop({ type: String, required: true })
  startDate!: string;

  @Prop({ type: String, required: true })
  endDate!: string;

  @Prop({ type: String, default: 'Standard Manufacturer & Store Parts Coverage' })
  coverageTerms!: string;

  @Prop({ type: Number, default: 0 })
  claimCount!: number;

  @Prop({ type: String, default: '' })
  lastClaimNotes!: string;

  @Prop({ type: String, default: 'Active' })
  status!: 'Active' | 'Claim Open' | 'Replaced' | 'Expired';
}
export const RetailWarrantySchema = SchemaFactory.createForClass(RetailWarranty);

@Schema({ timestamps: true })
export class RetailSetting extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, unique: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, default: 'Storefront & Merchandise Counter' })
  storeDisplayName!: string;

  @Prop({ type: Number, default: 12 })
  defaultWarrantyMonths!: number;

  @Prop({ type: Number, default: 14 })
  returnWindowDays!: number;

  @Prop({ type: Boolean, default: true })
  autoGenerateSerials!: boolean;

  @Prop({ type: Boolean, default: true })
  requireSerialOnHighValue!: boolean;

  @Prop({ type: Number, default: 2500 })
  highValueThreshold!: number;

  @Prop({ type: String, default: 'EAN-13' })
  barcodeFormat!: 'EAN-13' | 'UPC-A' | 'CODE-128' | 'QR';

  @Prop({
    type: String,
    default: 'Thank you for shopping with us. Keep receipt for warranty & returns.',
  })
  receiptFooterNote!: string;

  @Prop({ type: Boolean, default: false })
  allowNegativeRetailStock!: boolean;

  @Prop({ type: String, default: 'VAT13' })
  defaultTaxCategoryCode!: string;

  @Prop({ type: Boolean, default: true })
  enableStoreLayoutZones!: boolean;
}
export const RetailSettingSchema = SchemaFactory.createForClass(RetailSetting);

// --- PRODUCTION MANAGEMENT SCHEMAS ---

@Schema({ timestamps: true })
export class ProductionRecipe extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  recipeCode!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  outputItemId!: string;

  @Prop({ type: String, required: true })
  outputItemName!: string;

  @Prop({ type: String, default: 'Bakery & Pastry Lab' })
  department!: string;

  @Prop({ type: Number, default: 20 })
  yieldQty!: number;

  @Prop({ type: String, default: 'units' })
  yieldUnit!: string;

  @Prop({ type: Number, default: 45 })
  prepTimeMinutes!: number;

  @Prop({ type: Number, default: 15 })
  laborCostPerBatch!: number;

  @Prop({ type: Number, default: 8 })
  overheadCostPerBatch!: number;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        sku: String,
        qty: Number,
        unit: String,
        unitCost: Number,
      },
    ],
    default: [],
  })
  ingredients!: Array<{
    inventoryItemId: string;
    itemName: string;
    sku: string;
    qty: number;
    unit: string;
    unitCost: number;
  }>;

  @Prop({ type: String, default: '' })
  instructions!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const ProductionRecipeSchema = SchemaFactory.createForClass(ProductionRecipe);

@Schema({ timestamps: true })
export class ProductionPlan extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  planCode!: string;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, required: true })
  planDate!: string;

  @Prop({ type: String, default: 'Morning' })
  shift!: 'Morning' | 'Afternoon' | 'Night';

  @Prop({ type: String, default: 'Bakery & Pastry Lab' })
  department!: string;

  @Prop({ type: String, default: '' })
  assignedLead!: string;

  @Prop({
    type: [
      {
        recipeId: String,
        recipeCode: String,
        productName: String,
        targetBatches: Number,
        targetQty: Number,
        unit: String,
      },
    ],
    default: [],
  })
  items!: Array<{
    recipeId: string;
    recipeCode: string;
    productName: string;
    targetBatches: number;
    targetQty: number;
    unit: string;
  }>;

  @Prop({ type: String, default: 'Normal' })
  priority!: 'Normal' | 'High';

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Scheduled' })
  status!: 'Draft' | 'Scheduled' | 'In Execution' | 'Completed';
}
export const ProductionPlanSchema = SchemaFactory.createForClass(ProductionPlan);

// ==========================================
// LEAVE MANAGEMENT SCHEMAS
// ==========================================

@Schema({ timestamps: true })
export class LeaveType extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: Number, default: 12 })
  annualAllowanceDays!: number;

  @Prop({ type: Boolean, default: true })
  paidLeave!: boolean;

  @Prop({ type: Number, default: 1 })
  accrualRatePerMonth!: number;

  @Prop({ type: Number, default: 5 })
  carryForwardMaxDays!: number;

  @Prop({ type: Boolean, default: false })
  requiresDocument!: boolean;

  @Prop({ type: Number, default: 1 })
  minNoticeDays!: number;

  @Prop({ type: String, default: '#059669' })
  colorHex!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const LeaveTypeSchema = SchemaFactory.createForClass(LeaveType);

@Schema({ timestamps: true })
export class LeavePolicy extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  policyCode!: string;

  @Prop({ type: String, default: 'Full-Time' })
  appliesToEmploymentTypes!: string;

  @Prop({ type: Boolean, default: true })
  carryForwardEnabled!: boolean;

  @Prop({ type: Number, default: 10 })
  maxCarryForwardDays!: number;

  @Prop({ type: Boolean, default: true })
  encashmentAllowed!: boolean;

  @Prop({ type: Number, default: 90 })
  probationEligibleDays!: number;

  @Prop({ type: Number, default: 1 })
  approvalLevels!: number;

  @Prop({ type: Boolean, default: false })
  sandwichRuleEnabled!: boolean;

  @Prop({ type: Number, default: 0 })
  autoApproveWithinDays!: number;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: Boolean, default: false })
  isDefault!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const LeavePolicySchema = SchemaFactory.createForClass(LeavePolicy);

@Schema({ timestamps: true })
export class LeaveBalance extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  employeeId!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, required: true })
  leaveTypeId!: string;

  @Prop({ type: String, required: true })
  leaveTypeName!: string;

  @Prop({ type: String, default: '' })
  leaveTypeCode!: string;

  @Prop({ type: Number, default: 2026 })
  year!: number;

  @Prop({ type: Number, default: 12 })
  allocatedDays!: number;

  @Prop({ type: Number, default: 0 })
  carriedForwardDays!: number;

  @Prop({ type: Number, default: 0 })
  usedDays!: number;

  @Prop({ type: Number, default: 0 })
  pendingDays!: number;

  @Prop({ type: Number, default: 12 })
  remainingDays!: number;
}
export const LeaveBalanceSchema = SchemaFactory.createForClass(LeaveBalance);

@Schema({ timestamps: true })
export class LeaveHoliday extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true })
  date!: string;

  @Prop({ type: String, default: '' })
  endDate!: string;

  @Prop({ type: String, default: 'Public Holiday' })
  holidayType!: 'Public Holiday' | 'Festival' | 'Company Off' | 'Optional';

  @Prop({ type: Boolean, default: true })
  isPaid!: boolean;

  @Prop({ type: Boolean, default: true })
  recurringAnnual!: boolean;

  @Prop({ type: [String], default: [] })
  applicableBranchIds!: string[];

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const LeaveHolidaySchema = SchemaFactory.createForClass(LeaveHoliday);

// ==========================================
// PAYROLL MANAGEMENT SCHEMAS
// ==========================================

@Schema({ timestamps: true })
export class SalaryStructure extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: String, default: 'Full-Time' })
  employmentType!: string;

  @Prop({ type: String, default: 'Monthly' })
  payFrequency!: 'Monthly' | 'Bi-Weekly' | 'Weekly';

  @Prop({ type: Number, default: 60 })
  basicPercent!: number;

  @Prop({ type: Number, default: 25 })
  hraPercent!: number;

  @Prop({ type: Number, default: 2500 })
  allowanceFixed!: number;

  @Prop({ type: Number, default: 350 })
  overtimeHourlyRate!: number;

  @Prop({ type: Number, default: 10 })
  providentFundPercent!: number;

  @Prop({ type: Number, default: 1 })
  socialSecurityPercent!: number;

  @Prop({ type: Number, default: 5 })
  taxRatePercent!: number;

  @Prop({ type: Number, default: 0 })
  latePenaltyPerDay!: number;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: false })
  isDefault!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const SalaryStructureSchema = SchemaFactory.createForClass(SalaryStructure);

@Schema({ timestamps: true })
export class PayrollPeriod extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  periodCode!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: 'Monthly' })
  frequency!: 'Monthly' | 'Bi-Weekly' | 'Weekly';

  @Prop({ type: String, required: true })
  startDate!: string;

  @Prop({ type: String, required: true })
  endDate!: string;

  @Prop({ type: String, required: true })
  payDate!: string;

  @Prop({ type: Number, default: 26 })
  workingDays!: number;

  @Prop({ type: String, default: 'Open' })
  status!: 'Open' | 'Processing' | 'Closed';
}
export const PayrollPeriodSchema = SchemaFactory.createForClass(PayrollPeriod);

@Schema({ timestamps: true })
export class PayrollBatchRun extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  runNumber!: string;

  @Prop({ type: String, default: '' })
  periodId!: string;

  @Prop({ type: String, required: true })
  periodLabel!: string;

  @Prop({ type: String, default: '' })
  payDate!: string;

  @Prop({ type: String, default: 'All Departments' })
  departmentFilter!: string;

  @Prop({ type: Number, default: 0 })
  employeeCount!: number;

  @Prop({ type: Number, default: 0 })
  totalGross!: number;

  @Prop({ type: Number, default: 0 })
  totalDeductions!: number;

  @Prop({ type: Number, default: 0 })
  totalNet!: number;

  @Prop({ type: Number, default: 0 })
  paidCount!: number;

  @Prop({ type: String, default: 'Draft' })
  status!: 'Draft' | 'Approved' | 'Partially Paid' | 'Completed' | 'Voided';

  @Prop({ type: String, default: '' })
  executedBy!: string;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const PayrollBatchRunSchema = SchemaFactory.createForClass(PayrollBatchRun);

@Schema({ timestamps: true })
export class PayrollPayment extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  paymentNumber!: string;

  @Prop({ type: String, required: true })
  payrollSlipId!: string;

  @Prop({ type: String, default: '' })
  batchRunId!: string;

  @Prop({ type: String, default: '' })
  runNumber!: string;

  @Prop({ type: String, required: true })
  periodLabel!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: Number, required: true })
  amount!: number;

  @Prop({ type: String, default: 'Bank Transfer' })
  paymentMethod!: string;

  @Prop({ type: String, default: '' })
  paymentReference!: string;

  @Prop({ type: String, default: '' })
  bankAccountHint!: string;

  @Prop({ type: String, default: '' })
  paidBy!: string;

  @Prop({ type: Date, default: () => new Date() })
  paidAt!: Date;

  @Prop({ type: String, default: 'Settled' })
  status!: 'Settled' | 'Reversed';
}
export const PayrollPaymentSchema = SchemaFactory.createForClass(PayrollPayment);

// ==========================================
// HR MANAGEMENT SCHEMAS
// ==========================================

@Schema({ timestamps: true })
export class HrBenefit extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: String, default: 'Health & Medical' })
  category!:
    | 'Health & Medical'
    | 'Retirement & PF'
    | 'Meal & Hospitality'
    | 'Wellness'
    | 'Transport & Housing'
    | 'Insurance';

  @Prop({ type: String, default: '' })
  provider!: string;

  @Prop({ type: Number, default: 0 })
  employerContribution!: number;

  @Prop({ type: Number, default: 0 })
  employeeContribution!: number;

  @Prop({ type: String, default: 'Monthly' })
  frequency!: 'Monthly' | 'Annual' | 'Per Shift';

  @Prop({ type: String, default: 'All Full-Time Staff' })
  eligibility!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: [String], default: [] })
  enrolledEmployeeIds!: string[];

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const HrBenefitSchema = SchemaFactory.createForClass(HrBenefit);

@Schema({ timestamps: true })
export class HrGoal extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  employeeId!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, required: true, trim: true })
  title!: string;

  @Prop({ type: String, default: 'Service Quality' })
  category!:
    | 'Revenue & Upsell'
    | 'Service Quality'
    | 'Culinary & Kitchen'
    | 'Cost & Waste'
    | 'Leadership';

  @Prop({ type: String, default: '' })
  metricTarget!: string;

  @Prop({ type: Number, default: 0 })
  currentValue!: number;

  @Prop({ type: Number, default: 100 })
  targetValue!: number;

  @Prop({ type: String, default: '%' })
  unit!: string;

  @Prop({ type: Number, default: 0 })
  progressPct!: number;

  @Prop({ type: String, default: '' })
  dueDate!: string;

  @Prop({ type: Number, default: 25 })
  weightPct!: number;

  @Prop({ type: String, default: 'On Track' })
  status!: 'Not Started' | 'On Track' | 'At Risk' | 'Completed';

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const HrGoalSchema = SchemaFactory.createForClass(HrGoal);

@Schema({ timestamps: true })
export class HrPerformanceReview extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  employeeId!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, default: '' })
  reviewerName!: string;

  @Prop({ type: String, required: true })
  reviewPeriod!: string;

  @Prop({ type: String, default: 'Quarterly' })
  reviewType!: 'Quarterly' | 'Annual' | 'Probation' | '360 Review';

  @Prop({ type: Number, default: 4.2 })
  rating!: number;

  @Prop({ type: Number, default: 85 })
  kpiScore!: number;

  @Prop({ type: String, default: '' })
  strengths!: string;

  @Prop({ type: String, default: '' })
  improvements!: string;

  @Prop({ type: String, default: '' })
  goalsSummary!: string;

  @Prop({ type: String, default: 'Retain' })
  recommendation!: 'Promote' | 'Merit Raise' | 'Retain' | 'Coaching Plan';

  @Prop({ type: String, default: 'Submitted' })
  status!: 'Draft' | 'Submitted' | 'Acknowledged';

  @Prop({ type: Date, default: () => new Date() })
  reviewedAt!: Date;
}
export const HrPerformanceReviewSchema = SchemaFactory.createForClass(HrPerformanceReview);

@Schema({ timestamps: true })
export class HrPolicy extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title!: string;

  @Prop({ type: String, required: true, trim: true })
  policyCode!: string;

  @Prop({ type: String, default: 'Code of Conduct' })
  category!:
    | 'Code of Conduct'
    | 'Food Safety & Hygiene'
    | 'Attendance & Leave'
    | 'Compensation & Tips'
    | 'Data Privacy'
    | 'Uniform & Grooming';

  @Prop({ type: String, default: '1.0' })
  version!: string;

  @Prop({ type: String, default: '' })
  effectiveDate!: string;

  @Prop({ type: Boolean, default: true })
  mandatoryAck!: boolean;

  @Prop({ type: String, default: '' })
  summary!: string;

  @Prop({ type: String, default: '' })
  content!: string;

  @Prop({ type: [String], default: [] })
  acknowledgedByEmployeeIds!: string[];

  @Prop({ type: String, default: 'Active' })
  status!: 'Active' | 'Draft' | 'Archived';
}
export const HrPolicySchema = SchemaFactory.createForClass(HrPolicy);

// ==========================================
// ATTENDANCE MANAGEMENT SCHEMAS
// ==========================================

@Schema({ timestamps: true })
export class AttendanceShift extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: String, required: true })
  startTime!: string;

  @Prop({ type: String, required: true })
  endTime!: string;

  @Prop({ type: Number, default: 30 })
  breakMinutes!: number;

  @Prop({ type: Number, default: 15 })
  graceMinutes!: number;

  @Prop({ type: Number, default: 480 })
  minFullDayMinutes!: number;

  @Prop({ type: Number, default: 480 })
  overtimeAfterMinutes!: number;

  @Prop({ type: Boolean, default: false })
  isNightShift!: boolean;

  @Prop({ type: String, default: '#059669' })
  colorHex!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const AttendanceShiftSchema = SchemaFactory.createForClass(AttendanceShift);

@Schema({ timestamps: true })
export class AttendanceSchedule extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true, index: true })
  employeeId!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, required: true })
  date!: string;

  @Prop({ type: String, required: true })
  shiftId!: string;

  @Prop({ type: String, required: true })
  shiftName!: string;

  @Prop({ type: String, default: '' })
  shiftCode!: string;

  @Prop({ type: String, default: '09:00' })
  startTime!: string;

  @Prop({ type: String, default: '17:00' })
  endTime!: string;

  @Prop({ type: String, default: 'Published' })
  status!: 'Draft' | 'Published' | 'Day Off' | 'Swapped';

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const AttendanceScheduleSchema = SchemaFactory.createForClass(AttendanceSchedule);

@Schema({ timestamps: true })
export class AttendanceDevice extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true, trim: true })
  deviceCode!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: 'Staff Entrance' })
  location!: string;

  @Prop({ type: String, default: 'Face ID Terminal' })
  deviceType!:
    | 'Face ID Terminal'
    | 'Fingerprint Scanner'
    | 'RFID Badge Reader'
    | 'POS Kiosk'
    | 'Mobile Geofence';

  @Prop({ type: String, default: '192.168.10.20' })
  ipAddress!: string;

  @Prop({ type: String, default: 'v4.2.1' })
  firmwareVersion!: string;

  @Prop({ type: Number, default: 12 })
  enrolledUsersCount!: number;

  @Prop({ type: String, default: 'Online' })
  status!: 'Online' | 'Offline' | 'Maintenance';

  @Prop({ type: Date, default: () => new Date() })
  lastSyncAt!: Date;
}
export const AttendanceDeviceSchema = SchemaFactory.createForClass(AttendanceDevice);

@Schema({ timestamps: true })
export class AttendanceEvent extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true, index: true })
  employeeId!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, default: '' })
  deviceId!: string;

  @Prop({ type: String, default: 'Web POS Terminal' })
  deviceName!: string;

  @Prop({ type: String, required: true })
  eventType!: 'Check-In' | 'Break-Start' | 'Break-End' | 'Check-Out';

  @Prop({ type: String, default: 'Face ID' })
  verificationMethod!: 'Face ID' | 'Fingerprint' | 'RFID Badge' | 'PIN' | 'Web / GPS';

  @Prop({ type: String, required: true })
  eventDate!: string;

  @Prop({ type: Date, default: () => new Date() })
  eventTimestamp!: Date;

  @Prop({ type: String, default: 'Verified on-premise' })
  locationNote!: string;

  @Prop({ type: String, default: 'Accepted' })
  status!: 'Accepted' | 'Flagged' | 'Duplicate';

  @Prop({ type: String, default: '' })
  rawNote!: string;
}
export const AttendanceEventSchema = SchemaFactory.createForClass(AttendanceEvent);

@Schema({ timestamps: true })
export class AttendanceRecord extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true, index: true })
  employeeId!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, required: true, index: true })
  date!: string;

  @Prop({ type: String, default: '' })
  shiftId!: string;

  @Prop({ type: String, default: 'Day Shift' })
  shiftName!: string;

  @Prop({ type: String, default: '09:00' })
  scheduledStart!: string;

  @Prop({ type: String, default: '17:00' })
  scheduledEnd!: string;

  @Prop({ type: String, default: '' })
  clockInTime!: string;

  @Prop({ type: String, default: '' })
  clockOutTime!: string;

  @Prop({ type: Number, default: 0 })
  breakMinutes!: number;

  @Prop({ type: Number, default: 0 })
  workedMinutes!: number;

  @Prop({ type: Number, default: 0 })
  overtimeMinutes!: number;

  @Prop({ type: Number, default: 0 })
  lateMinutes!: number;

  @Prop({ type: Number, default: 0 })
  earlyLeaveMinutes!: number;

  @Prop({ type: Boolean, default: false })
  isLive!: boolean;

  @Prop({ type: String, default: 'Clocked Out' })
  currentState!: 'Clocked In' | 'On Break' | 'Clocked Out' | 'Absent' | 'On Leave';

  @Prop({ type: String, default: 'Biometric' })
  source!: string;

  @Prop({ type: String, default: 'Present' })
  status!: 'Present' | 'Late' | 'Half-Day' | 'Absent' | 'On Leave';

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const AttendanceRecordSchema = SchemaFactory.createForClass(AttendanceRecord);

@Schema({ timestamps: true })
export class AttendanceCorrection extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  requestNumber!: string;

  @Prop({ type: String, required: true })
  employeeId!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, default: '' })
  attendanceRecordId!: string;

  @Prop({ type: String, required: true })
  date!: string;

  @Prop({ type: String, default: 'Time Adjustment' })
  correctionType!:
    | 'Missed Clock-In'
    | 'Missed Clock-Out'
    | 'Time Adjustment'
    | 'Break Correction'
    | 'Shift Override';

  @Prop({ type: String, default: '' })
  originalClockIn!: string;

  @Prop({ type: String, default: '' })
  originalClockOut!: string;

  @Prop({ type: String, default: '' })
  requestedClockIn!: string;

  @Prop({ type: String, default: '' })
  requestedClockOut!: string;

  @Prop({ type: Number, default: 30 })
  requestedBreakMinutes!: number;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: String, default: 'Pending' })
  status!: 'Pending' | 'Approved' | 'Rejected';

  @Prop({ type: String, default: '' })
  reviewedBy!: string;

  @Prop({ type: Date })
  reviewedAt?: Date;

  @Prop({ type: String, default: '' })
  reviewNote!: string;
}
export const AttendanceCorrectionSchema = SchemaFactory.createForClass(AttendanceCorrection);

@Schema({ timestamps: true })
export class AttendanceOvertime extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true })
  overtimeNumber!: string;

  @Prop({ type: String, required: true })
  employeeId!: string;

  @Prop({ type: String, required: true })
  employeeName!: string;

  @Prop({ type: String, default: '' })
  employeeCode!: string;

  @Prop({ type: String, default: '' })
  departmentName!: string;

  @Prop({ type: String, required: true })
  date!: string;

  @Prop({ type: Number, required: true })
  hours!: number;

  @Prop({ type: Number, default: 1.5 })
  rateMultiplier!: number;

  @Prop({ type: Number, default: 0 })
  estimatedPay!: number;

  @Prop({ type: String, default: 'Auto-Detected' })
  source!: 'Auto-Detected' | 'Manual Claim';

  @Prop({ type: String, default: '' })
  reason!: string;

  @Prop({ type: String, default: 'Pending' })
  status!: 'Pending' | 'Approved' | 'Rejected' | 'Paid';

  @Prop({ type: String, default: '' })
  approvedBy!: string;

  @Prop({ type: Date })
  approvedAt?: Date;

  @Prop({ type: String, default: '' })
  reviewNote!: string;
}
export const AttendanceOvertimeSchema = SchemaFactory.createForClass(AttendanceOvertime);

// =========================================================================
// PROCUREMENT & VENDOR SUPPLY MANAGEMENT SCHEMAS
// =========================================================================

@Schema({ timestamps: true })
export class ProcurementSettings extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Number, default: 1000 })
  autoApproveLimit!: number;

  @Prop({ type: Boolean, default: true })
  requireRequisitionApproval!: boolean;

  @Prop({ type: Boolean, default: true })
  requireGrnBeforeInvoice!: boolean;

  @Prop({ type: Number, default: 2.5 })
  threeWayMatchTolerancePct!: number;

  @Prop({ type: String, default: 'Net 15' })
  defaultPaymentTerms!: string;

  @Prop({ type: Number, default: 13 })
  defaultTaxRatePct!: number;

  @Prop({ type: String, default: '' })
  defaultWarehouseId!: string;

  @Prop({ type: String, default: 'Main Walk-In Cooler' })
  defaultWarehouseName!: string;

  @Prop({ type: Boolean, default: true })
  enableQcInspection!: boolean;

  @Prop({
    type: [
      {
        stageKey: String,
        stageName: String,
        ownerRole: String,
        slaHours: Number,
        isRequired: Boolean,
      },
    ],
    default: [],
  })
  workflowStages!: Array<{
    stageKey: string;
    stageName: string;
    ownerRole: string;
    slaHours: number;
    isRequired: boolean;
  }>;
}
export const ProcurementSettingsSchema = SchemaFactory.createForClass(ProcurementSettings);

@Schema({ timestamps: true })
export class PurchaseRequisition extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  prNumber!: string;

  @Prop({ type: String, default: 'Culinary & Hot Line' })
  departmentName!: string;

  @Prop({ type: String, required: true })
  requestedBy!: string;

  @Prop({ type: String, required: true })
  neededByDate!: string;

  @Prop({ type: String, default: 'Normal' })
  priority!: 'Low' | 'Normal' | 'High' | 'Urgent';

  @Prop({ type: String, default: '' })
  purpose!: string;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        sku: String,
        unit: String,
        qty: Number,
        estimatedUnitCost: Number,
      },
    ],
    default: [],
  })
  lines!: Array<{
    inventoryItemId?: string;
    itemName: string;
    sku?: string;
    unit?: string;
    qty: number;
    estimatedUnitCost: number;
  }>;

  @Prop({ type: Number, default: 0 })
  estimatedTotal!: number;

  @Prop({ type: String, default: 'Draft' })
  status!: 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Converted';

  @Prop({ type: String, default: '' })
  convertedPoId!: string;

  @Prop({ type: String, default: '' })
  convertedPoNumber!: string;

  @Prop({ type: String, default: '' })
  reviewedBy!: string;

  @Prop({ type: Date })
  reviewedAt?: Date;

  @Prop({ type: String, default: '' })
  reviewNote!: string;
}
export const PurchaseRequisitionSchema = SchemaFactory.createForClass(PurchaseRequisition);

@Schema({ timestamps: true })
export class SupplierCatalogItem extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  supplierId!: string;

  @Prop({ type: String, required: true })
  supplierName!: string;

  @Prop({ type: String, default: '' })
  inventoryItemId!: string;

  @Prop({ type: String, default: '' })
  inventorySku!: string;

  @Prop({ type: String, required: true })
  vendorSku!: string;

  @Prop({ type: String, required: true })
  itemName!: string;

  @Prop({ type: String, default: 'General Produce' })
  category!: string;

  @Prop({ type: String, default: 'kg' })
  unit!: string;

  @Prop({ type: Number, required: true })
  unitPrice!: number;

  @Prop({ type: Number, default: 1 })
  moq!: number;

  @Prop({ type: Number, default: 2 })
  leadTimeDays!: number;

  @Prop({ type: String, default: '' })
  lastQuotedDate!: string;

  @Prop({ type: Boolean, default: true })
  isPreferred!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const SupplierCatalogItemSchema = SchemaFactory.createForClass(SupplierCatalogItem);

@Schema({ timestamps: true })
export class SupplierInvoice extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  invoiceNumber!: string;

  @Prop({ type: String, default: '' })
  vendorInvoiceRef!: string;

  @Prop({ type: String, default: '' })
  supplierId!: string;

  @Prop({ type: String, required: true })
  supplierName!: string;

  @Prop({ type: String, default: '' })
  poId!: string;

  @Prop({ type: String, default: '' })
  poNumber!: string;

  @Prop({ type: String, default: '' })
  grnId!: string;

  @Prop({ type: String, default: '' })
  grnNumber!: string;

  @Prop({ type: String, required: true })
  invoiceDate!: string;

  @Prop({ type: String, required: true })
  dueDate!: string;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        sku: String,
        qty: Number,
        unitCost: Number,
      },
    ],
    default: [],
  })
  lines!: Array<{
    inventoryItemId?: string;
    itemName: string;
    sku?: string;
    qty: number;
    unitCost: number;
  }>;

  @Prop({ type: Number, default: 0 })
  subtotal!: number;

  @Prop({ type: Number, default: 0 })
  taxAmount!: number;

  @Prop({ type: Number, required: true })
  totalAmount!: number;

  @Prop({ type: Number, default: 0 })
  paidAmount!: number;

  @Prop({ type: Number, default: 0 })
  balanceDue!: number;

  @Prop({ type: String, default: 'Unmatched' })
  matchStatus!: 'Matched' | 'Variance' | 'Unmatched';

  @Prop({ type: String, default: 'Pending Approval' })
  status!:
    | 'Draft'
    | 'Pending Approval'
    | 'Approved'
    | 'Partially Paid'
    | 'Paid'
    | 'Overdue'
    | 'Disputed';

  @Prop({ type: String, default: '' })
  paymentMethod!: string;

  @Prop({ type: Date })
  paidAt?: Date;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const SupplierInvoiceSchema = SchemaFactory.createForClass(SupplierInvoice);

@Schema({ timestamps: true })
export class PurchaseReturn extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  returnNumber!: string;

  @Prop({ type: String, default: '' })
  supplierId!: string;

  @Prop({ type: String, required: true })
  supplierName!: string;

  @Prop({ type: String, default: '' })
  poNumber!: string;

  @Prop({ type: String, default: '' })
  grnNumber!: string;

  @Prop({ type: Types.ObjectId, ref: 'Warehouse' })
  warehouseId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  warehouseName!: string;

  @Prop({ type: String, required: true })
  returnDate!: string;

  @Prop({ type: String, default: 'Damaged / Defective' })
  reason!: string;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        sku: String,
        unit: String,
        qty: Number,
        unitCost: Number,
      },
    ],
    default: [],
  })
  lines!: Array<{
    inventoryItemId?: string;
    itemName: string;
    sku?: string;
    unit?: string;
    qty: number;
    unitCost: number;
  }>;

  @Prop({ type: Number, default: 0 })
  totalAmount!: number;

  @Prop({ type: String, default: '' })
  creditNoteRef!: string;

  @Prop({ type: Boolean, default: true })
  deductedFromStock!: boolean;

  @Prop({ type: String, default: 'Draft' })
  status!: 'Draft' | 'Issued' | 'Shipped' | 'Credited' | 'Cancelled';

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const PurchaseReturnSchema = SchemaFactory.createForClass(PurchaseReturn);

// =========================================================================
// PLATFORM GOVERNANCE: HELP DESK, BROADCASTS & GLOBAL SETTINGS
// =========================================================================

@Schema({ timestamps: true })
export class TenantSupportTicket extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, default: '' })
  tenantName!: string;

  @Prop({ type: Types.ObjectId, ref: 'Branch', index: true })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, default: '' })
  branchCode!: string;

  @Prop({ type: String, required: true })
  ticketNumber!: string;

  @Prop({ type: String, required: true, trim: true })
  subject!: string;

  @Prop({ type: String, required: true })
  description!: string;

  @Prop({ type: String, default: 'Technical' })
  category!:
    | 'Billing'
    | 'Technical'
    | 'Access & Roles'
    | 'Integrations'
    | 'Security'
    | 'Feature Request'
    | 'Account'
    | 'Operations'
    | 'Other';

  @Prop({ type: String, default: 'Medium' })
  priority!: 'Low' | 'Medium' | 'High' | 'Urgent';

  @Prop({ type: String, default: 'Open' })
  status!: 'Open' | 'In Progress' | 'Waiting on Tenant' | 'Resolved' | 'Closed';

  @Prop({ type: String, default: '' })
  createdByUserId!: string;

  @Prop({ type: String, default: '' })
  createdByName!: string;

  @Prop({ type: String, default: '' })
  createdByEmail!: string;

  @Prop({ type: String, default: 'Platform Support' })
  assignedToName!: string;

  @Prop({ type: String, default: '' })
  resolutionSummary!: string;

  @Prop({
    type: [
      {
        authorName: String,
        authorRole: String,
        isPlatformStaff: Boolean,
        message: String,
        createdAt: Date,
      },
    ],
    default: [],
  })
  comments!: Array<{
    authorName: string;
    authorRole: string;
    isPlatformStaff: boolean;
    message: string;
    createdAt: Date;
  }>;
}
export const TenantSupportTicketSchema = SchemaFactory.createForClass(TenantSupportTicket);
TenantSupportTicketSchema.index({ tenantId: 1, branchId: 1 });

@Schema({ timestamps: true })
export class PlatformBroadcast extends Document {
  @Prop({ type: String, required: true, trim: true })
  title!: string;

  @Prop({ type: String, required: true })
  message!: string;

  @Prop({ type: String, default: 'info' })
  severity!: 'info' | 'warning' | 'critical' | 'success';

  @Prop({ type: String, default: 'ALL_TENANTS' })
  targetScope!: 'ALL_TENANTS' | 'SPECIFIC_TENANTS';

  @Prop({ type: [String], default: [] })
  targetTenantIds!: string[];

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: Date })
  expiresAt?: Date;

  @Prop({ type: String, default: 'Platform Super Admin' })
  createdByName!: string;
}
export const PlatformBroadcastSchema = SchemaFactory.createForClass(PlatformBroadcast);

@Schema({ timestamps: true })
export class PlatformGlobalSettings extends Document {
  @Prop({ type: String, unique: true, default: 'GLOBAL' })
  key!: string;

  @Prop({ type: String, default: 'RestroOS' })
  appName!: string;

  @Prop({ type: String, default: 'support@restroos.com' })
  supportEmail!: string;

  @Prop({ type: Boolean, default: false })
  maintenanceMode!: boolean;

  @Prop({ type: String, default: 'Platform is undergoing scheduled maintenance. Please check back shortly.' })
  maintenanceMessage!: string;

  @Prop({ type: String, default: 'NPR' })
  defaultCurrency!: string;

  @Prop({ type: String, default: 'Asia/Kathmandu' })
  defaultTimezone!: string;

  @Prop({ type: Number, default: 13 })
  defaultTaxRate!: number;

  @Prop({ type: Boolean, default: false })
  isBootstrapped!: boolean;

  @Prop({
    type: Object,
    default: {
      minPasswordLength: 8,
      requireUppercaseAndNumber: false,
      enforceTwoFactorForAdmins: false,
      sessionTimeoutMinutes: 480,
      maxFailedLogins: 5,
      allowCustomRoles: true,
    },
  })
  securityPolicy!: {
    minPasswordLength: number;
    requireUppercaseAndNumber: boolean;
    enforceTwoFactorForAdmins: boolean;
    sessionTimeoutMinutes: number;
    maxFailedLogins: number;
    allowCustomRoles: boolean;
  };

  @Prop({ type: Object, default: () => ({ ...DEFAULT_TENANT_FEATURES }) })
  defaultFeatureMatrix!: Record<string, boolean>;
}
export const PlatformGlobalSettingsSchema = SchemaFactory.createForClass(PlatformGlobalSettings);

@Schema({ timestamps: true })
export class PaymentQrSession extends Document {
  @Prop({ type: String, required: true, unique: true, index: true })
  token!: string;

  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true })
  branchId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'PosOrder', required: true, index: true })
  orderId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  orderNumber!: string;

  @Prop({ type: String, default: '' })
  irdInvoiceNumber!: string;

  @Prop({ type: String, default: '' })
  splitId!: string;

  @Prop({ type: String, default: '' })
  splitLabel!: string;

  @Prop({ type: String, required: true })
  merchantName!: string;

  @Prop({ type: String, default: '' })
  bankName!: string;

  @Prop({ type: String, required: true })
  accountNumber!: string;

  @Prop({ type: String, default: '' })
  accountTitle!: string;

  @Prop({ type: String, default: '' })
  qrMerchantCode!: string;

  @Prop({ type: String, default: '' })
  mobileBankingProvider!: string;

  @Prop({ type: String, default: '' })
  mobileBankingNumber!: string;

  @Prop({ type: String, default: 'NPR' })
  currency!: string;

  @Prop({ type: String, default: 'Rs.' })
  currencySymbol!: string;

  @Prop({ type: Number, required: true })
  fixedAmount!: number;

  @Prop({ type: String, default: '' })
  payloadUri!: string;

  @Prop({ type: String, default: 'Active' })
  status!: 'Active' | 'Paid' | 'Expired' | 'Cancelled';

  @Prop({ type: String, default: '' })
  paidMethod!: string;

  @Prop({ type: String, default: '' })
  paidReference!: string;

  @Prop({ type: Date })
  paidAt?: Date;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;
}
export const PaymentQrSessionSchema = SchemaFactory.createForClass(PaymentQrSession);

// =========================================================================
// ACCOUNTING SUITE SCHEMAS (PERIODS, JOURNALS, INVOICES, RECONCILIATION, TAX)
// =========================================================================

@Schema({ timestamps: true })
export class FiscalPeriod extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  code!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '2083/84' })
  fiscalYear!: string;

  @Prop({ type: String, required: true })
  startDate!: string;

  @Prop({ type: String, required: true })
  endDate!: string;

  @Prop({ type: String, default: 'Open' })
  status!: 'Open' | 'Soft-Closed' | 'Locked';

  @Prop({ type: String, default: '' })
  closedBy!: string;

  @Prop({ type: Date })
  closedAt?: Date;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const FiscalPeriodSchema = SchemaFactory.createForClass(FiscalPeriod);
FiscalPeriodSchema.index({ tenantId: 1, code: 1 }, { unique: true });

@Schema({ timestamps: true })
export class JournalEntry extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  entryNumber!: string;

  @Prop({ type: String, required: true })
  entryDate!: string;

  @Prop({ type: String, default: '' })
  periodId!: string;

  @Prop({ type: String, default: '' })
  periodCode!: string;

  @Prop({ type: String, default: 'Manual' })
  referenceType!:
    | 'Manual'
    | 'POS Sale'
    | 'Invoice'
    | 'Payroll'
    | 'Procurement'
    | 'Tax'
    | 'Reconciliation'
    | 'Adjustment';

  @Prop({ type: String, default: '' })
  referenceNumber!: string;

  @Prop({ type: String, required: true })
  memo!: string;

  @Prop({
    type: [
      {
        accountId: String,
        accountCode: String,
        accountName: String,
        accountType: String,
        debit: Number,
        credit: Number,
        description: String,
      },
    ],
    default: [],
  })
  lines!: Array<{
    accountId?: string;
    accountCode: string;
    accountName: string;
    accountType?: string;
    debit: number;
    credit: number;
    description?: string;
  }>;

  @Prop({ type: Number, required: true })
  totalDebit!: number;

  @Prop({ type: Number, required: true })
  totalCredit!: number;

  @Prop({ type: String, default: 'Posted' })
  status!: 'Draft' | 'Posted' | 'Reversed';

  @Prop({ type: String, default: '' })
  postedBy!: string;

  @Prop({ type: Date })
  postedAt?: Date;

  @Prop({ type: String, default: '' })
  reversedBy!: string;

  @Prop({ type: Date })
  reversedAt?: Date;

  @Prop({ type: String, default: '' })
  reversalOfEntryId!: string;
}
export const JournalEntrySchema = SchemaFactory.createForClass(JournalEntry);

@Schema({ timestamps: true })
export class AccountingInvoice extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  invoiceNumber!: string;

  @Prop({ type: String, default: 'Receivable' })
  invoiceDirection!: 'Receivable' | 'Payable';

  @Prop({ type: String, required: true })
  counterpartyName!: string;

  @Prop({ type: String, default: '' })
  counterpartyTaxId!: string;

  @Prop({ type: String, default: '' })
  counterpartyEmail!: string;

  @Prop({ type: String, required: true })
  issueDate!: string;

  @Prop({ type: String, required: true })
  dueDate!: string;

  @Prop({ type: String, default: '' })
  fiscalPeriodCode!: string;

  @Prop({ type: String, default: '' })
  sourceReference!: string;

  @Prop({
    type: [
      {
        description: String,
        accountCode: String,
        qty: Number,
        unitPrice: Number,
        taxRate: Number,
        lineSubtotal: Number,
        lineTax: Number,
        lineTotal: Number,
      },
    ],
    default: [],
  })
  lines!: Array<{
    description: string;
    accountCode: string;
    qty: number;
    unitPrice: number;
    taxRate: number;
    lineSubtotal: number;
    lineTax: number;
    lineTotal: number;
  }>;

  @Prop({ type: Number, default: 0 })
  subtotal!: number;

  @Prop({ type: Number, default: 0 })
  taxAmount!: number;

  @Prop({ type: Number, required: true })
  totalAmount!: number;

  @Prop({ type: Number, default: 0 })
  paidAmount!: number;

  @Prop({ type: Number, default: 0 })
  balanceDue!: number;

  @Prop({ type: String, default: 'Issued' })
  status!: 'Draft' | 'Issued' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Voided';

  @Prop({ type: Boolean, default: false })
  irdSynced!: boolean;

  @Prop({ type: String, default: '' })
  journalEntryId!: string;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const AccountingInvoiceSchema = SchemaFactory.createForClass(AccountingInvoice);

@Schema({ timestamps: true })
export class BankReconciliationStatement extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  statementNumber!: string;

  @Prop({ type: String, default: '' })
  accountId!: string;

  @Prop({ type: String, required: true })
  accountCode!: string;

  @Prop({ type: String, required: true })
  accountName!: string;

  @Prop({ type: String, required: true })
  statementDate!: string;

  @Prop({ type: String, default: '' })
  statementPeriod!: string;

  @Prop({ type: Number, default: 0 })
  openingBookBalance!: number;

  @Prop({ type: Number, default: 0 })
  closingStatementBalance!: number;

  @Prop({ type: Number, default: 0 })
  clearedBalance!: number;

  @Prop({ type: Number, default: 0 })
  difference!: number;

  @Prop({
    type: [
      {
        lineId: { type: String },
        txDate: { type: String },
        description: { type: String },
        reference: { type: String },
        amount: { type: Number },
        type: { type: String },
        matchedJournalNumber: { type: String },
        isCleared: { type: Boolean },
      },
    ],
    default: [],
  })
  lines!: Array<{
    lineId: string;
    txDate: string;
    description: string;
    reference: string;
    amount: number;
    type: 'Deposit' | 'Withdrawal';
    matchedJournalNumber?: string;
    isCleared: boolean;
  }>;

  @Prop({ type: String, default: 'In Progress' })
  status!: 'In Progress' | 'Reconciled';

  @Prop({ type: String, default: '' })
  reconciledBy!: string;

  @Prop({ type: Date })
  reconciledAt?: Date;
}
export const BankReconciliationStatementSchema =
  SchemaFactory.createForClass(BankReconciliationStatement);

@Schema({ timestamps: true })
export class TaxFiling extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  filingNumber!: string;

  @Prop({ type: String, required: true })
  periodCode!: string;

  @Prop({ type: String, default: 'IRD VAT Return' })
  taxAuthority!: string;

  @Prop({ type: Number, default: 0 })
  taxableSales!: number;

  @Prop({ type: Number, default: 0 })
  outputVat!: number;

  @Prop({ type: Number, default: 0 })
  taxablePurchases!: number;

  @Prop({ type: Number, default: 0 })
  inputVat!: number;

  @Prop({ type: Number, default: 0 })
  adjustments!: number;

  @Prop({ type: Number, default: 0 })
  netTaxPayable!: number;

  @Prop({ type: String, default: 'Draft' })
  status!: 'Draft' | 'Filed' | 'Paid';

  @Prop({ type: String, default: '' })
  filedBy!: string;

  @Prop({ type: Date })
  filedAt?: Date;

  @Prop({ type: String, default: '' })
  paymentRef!: string;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const TaxFilingSchema = SchemaFactory.createForClass(TaxFiling);

// =========================================================================
// DELIVERY FLEET & PARTNER SCHEMAS
// =========================================================================

@Schema({ timestamps: true })
export class DeliveryDriver extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  branchName!: string;

  @Prop({ type: String, required: true })
  driverCode!: string;

  @Prop({ type: String, required: true })
  fullName!: string;

  @Prop({ type: String, default: '' })
  phone!: string;

  @Prop({ type: String, default: '' })
  email!: string;

  @Prop({ type: String, default: 'Motorbike' })
  vehicleType!: 'Motorbike' | 'Scooter' | 'E-Bike' | 'Car' | 'Van';

  @Prop({ type: String, default: '' })
  vehiclePlate!: string;

  @Prop({ type: String, default: 'Central Zone' })
  zone!: string;

  @Prop({ type: String, default: 'Available' })
  status!: 'Available' | 'On Delivery' | 'Break' | 'Offline';

  @Prop({ type: Number, default: 0 })
  activeJobCount!: number;

  @Prop({ type: Number, default: 0 })
  completedCount!: number;

  @Prop({ type: Number, default: 96 })
  onTimeRate!: number;

  @Prop({ type: Number, default: 4.9 })
  rating!: number;

  @Prop({ type: String, default: 'Main Branch Stand' })
  currentLocationLabel!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const DeliveryDriverSchema = SchemaFactory.createForClass(DeliveryDriver);

@Schema({ timestamps: true })
export class DeliveryPartner extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  partnerCode!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, default: 'Aggregator' })
  partnerType!: 'Internal Fleet' | 'Aggregator' | '3P Courier';

  @Prop({ type: Number, default: 18 })
  commissionPct!: number;

  @Prop({ type: Number, default: 12 })
  avgPickupMinutes!: number;

  @Prop({ type: Number, default: 35 })
  slaMinutes!: number;

  @Prop({ type: String, default: '' })
  webhookEndpoint!: string;

  @Prop({ type: String, default: '' })
  supportPhone!: string;

  @Prop({ type: String, default: 'Connected' })
  status!: 'Connected' | 'Paused' | 'Maintenance';

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const DeliveryPartnerSchema = SchemaFactory.createForClass(DeliveryPartner);

// =========================================================================
// CATERING SUITE SCHEMAS
// =========================================================================

@Schema({ timestamps: true })
export class CateringInquiry extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  inquiryNumber!: string;

  @Prop({ type: String, required: true })
  clientName!: string;

  @Prop({ type: String, default: '' })
  organization!: string;

  @Prop({ type: String, default: '' })
  contactEmail!: string;

  @Prop({ type: String, default: '' })
  contactPhone!: string;

  @Prop({ type: String, default: 'Corporate Gala' })
  eventType!: string;

  @Prop({ type: String, required: true })
  eventDate!: string;

  @Prop({ type: String, default: '' })
  venuePreference!: string;

  @Prop({ type: Number, default: 50 })
  estimatedGuests!: number;

  @Prop({ type: Number, default: 3000 })
  estimatedBudget!: number;

  @Prop({ type: String, default: '' })
  dietaryNotes!: string;

  @Prop({ type: String, default: 'Elena Vance' })
  assignedCoordinator!: string;

  @Prop({ type: String, default: 'New' })
  status!: 'New' | 'Qualified' | 'Quoted' | 'Converted' | 'Archived';

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const CateringInquirySchema = SchemaFactory.createForClass(CateringInquiry);

@Schema({ timestamps: true })
export class CateringPackage extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  packageCode!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, default: 'Signature' })
  tier!: 'Essential' | 'Signature' | 'Executive' | 'Royal';

  @Prop({ type: Number, required: true })
  pricePerGuest!: number;

  @Prop({ type: Number, default: 0 })
  costPerGuest!: number;

  @Prop({ type: Number, default: 25 })
  minGuests!: number;

  @Prop({ type: String, default: 'Plated' })
  serviceStyle!: 'Buffet' | 'Plated' | 'Cocktail & Canapés' | 'Family Style';

  @Prop({ type: [String], default: [] })
  includedCourses!: string[];

  @Prop({ type: [String], default: [] })
  includedEquipment!: string[];

  @Prop({ type: Number, default: 15 })
  staffRatioGuestsPerServer!: number;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const CateringPackageSchema = SchemaFactory.createForClass(CateringPackage);

@Schema({ timestamps: true })
export class CateringMenu extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  menuCode!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, default: 'Contemporary Fusion' })
  cuisineStyle!: string;

  @Prop({ type: String, default: 'Banquet Dinner' })
  courseType!: string;

  @Prop({ type: Number, default: 65 })
  pricePerGuest!: number;

  @Prop({ type: Number, default: 24 })
  foodCostPerGuest!: number;

  @Prop({
    type: [{ name: String, course: String, dietaryTag: String, allergens: String, portionNote: String }],
    default: [],
  })
  items!: Array<{
    name: string;
    course: string;
    dietaryTag?: string;
    allergens?: string;
    portionNote?: string;
  }>;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;
}
export const CateringMenuSchema = SchemaFactory.createForClass(CateringMenu);

@Schema({ timestamps: true })
export class CateringQuote extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  quoteNumber!: string;

  @Prop({ type: String, default: '' })
  inquiryId!: string;

  @Prop({ type: String, required: true })
  clientName!: string;

  @Prop({ type: String, default: '' })
  contactEmail!: string;

  @Prop({ type: String, required: true })
  eventName!: string;

  @Prop({ type: String, required: true })
  eventDate!: string;

  @Prop({ type: String, default: '' })
  venueAddress!: string;

  @Prop({ type: Number, default: 50 })
  guestCount!: number;

  @Prop({ type: String, default: '' })
  packageId!: string;

  @Prop({ type: String, default: 'Signature Banquet' })
  packageName!: string;

  @Prop({ type: String, default: '' })
  menuId!: string;

  @Prop({ type: String, default: '' })
  menuName!: string;

  @Prop({
    type: [
      {
        category: String,
        description: String,
        qty: Number,
        unitPrice: Number,
        unitCost: Number,
        totalPrice: Number,
        totalCost: Number,
      },
    ],
    default: [],
  })
  lineItems!: Array<{
    category: string;
    description: string;
    qty: number;
    unitPrice: number;
    unitCost: number;
    totalPrice: number;
    totalCost: number;
  }>;

  @Prop({ type: Number, default: 0 })
  subtotal!: number;

  @Prop({ type: Number, default: 13 })
  taxRate!: number;

  @Prop({ type: Number, default: 0 })
  taxAmount!: number;

  @Prop({ type: Number, required: true })
  totalQuoteValue!: number;

  @Prop({ type: Number, default: 0 })
  estimatedCost!: number;

  @Prop({ type: Number, default: 0 })
  projectedMarginPct!: number;

  @Prop({ type: String, default: '' })
  validUntil!: string;

  @Prop({ type: String, default: 'Draft' })
  status!: 'Draft' | 'Sent' | 'Accepted' | 'Declined' | 'Converted';

  @Prop({ type: String, default: '' })
  convertedEventId!: string;

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const CateringQuoteSchema = SchemaFactory.createForClass(CateringQuote);

@Schema({ timestamps: true })
export class CateringContract extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  contractNumber!: string;

  @Prop({ type: String, default: '' })
  eventId!: string;

  @Prop({ type: String, default: '' })
  quoteId!: string;

  @Prop({ type: String, required: true })
  eventName!: string;

  @Prop({ type: String, required: true })
  clientName!: string;

  @Prop({ type: String, required: true })
  eventDate!: string;

  @Prop({ type: Number, required: true })
  contractValue!: number;

  @Prop({ type: Number, default: 0 })
  depositRequired!: number;

  @Prop({ type: Number, default: 0 })
  depositPaid!: number;

  @Prop({ type: String, default: '30% deposit due upon signing; balance 48h prior to event.' })
  termsSummary!: string;

  @Prop({ type: String, default: 'Full refund 14+ days prior; 50% credit 7-13 days prior.' })
  cancellationPolicy!: string;

  @Prop({ type: String, default: '' })
  signedByClient!: string;

  @Prop({ type: Date })
  signedAt?: Date;

  @Prop({ type: String, default: 'Draft' })
  status!: 'Draft' | 'Sent for Signature' | 'Signed' | 'Completed' | 'Cancelled';
}
export const CateringContractSchema = SchemaFactory.createForClass(CateringContract);

@Schema({ timestamps: true })
export class CateringEquipment extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  itemCode!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, default: 'Chafing & Heating' })
  category!: 'Chafing & Heating' | 'Tableware & Glass' | 'Linen & Decor' | 'Bar & Beverage' | 'Transport & Warmers';

  @Prop({ type: Number, default: 20 })
  totalQty!: number;

  @Prop({ type: Number, default: 0 })
  allocatedQty!: number;

  @Prop({ type: Number, default: 12 })
  unitRentalRate!: number;

  @Prop({ type: Number, default: 85 })
  replacementCost!: number;

  @Prop({ type: String, default: 'Excellent' })
  condition!: 'Excellent' | 'Good' | 'Maintenance';

  @Prop({ type: String, default: '' })
  notes!: string;
}
export const CateringEquipmentSchema = SchemaFactory.createForClass(CateringEquipment);

