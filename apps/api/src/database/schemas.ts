import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import type { TenantThemeConfig } from '@restro/shared';

@Schema({ timestamps: true })
export class Tenant extends Document {
  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  slug!: string;

  @Prop({ type: String, required: true })
  venueType!: string;

  @Prop({ type: String, default: 'USD' })
  currency!: string;

  @Prop({ type: String, default: 'America/Los_Angeles' })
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
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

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

@Schema({ timestamps: true })
export class User extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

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

  @Prop({ type: String, default: '/src/assets/images/restro_hospitality_avatar_1796012072121.jpg' })
  avatarUrl!: string;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: Boolean, default: false })
  isOwner!: boolean;

  @Prop({ type: Date })
  lastLoginAt?: Date;
}
export const UserSchema = SchemaFactory.createForClass(User);

@Schema({ timestamps: true })
export class Employee extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', index: true })
  branchId?: Types.ObjectId;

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

  @Prop({ type: String, default: 'Main Dining' })
  zone!: string;

  @Prop({ type: Number, default: 4 })
  seats!: number;

  @Prop({ type: String, default: 'square' })
  shape!: 'round' | 'square' | 'rect';

  @Prop({ type: String, default: 'Available' })
  status!: 'Available' | 'Occupied' | 'Reserved' | 'Cleaning';

  @Prop({ type: String, default: '' })
  currentOrderNumber!: string;

  @Prop({ type: Number, default: 0 })
  currentBillTotal!: number;
}
export const DiningTableSchema = SchemaFactory.createForClass(DiningTable);

@Schema({ timestamps: true })
export class Reservation extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true })
  branchId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  guestName!: string;

  @Prop({ type: String, default: '' })
  guestPhone!: string;

  @Prop({ type: String, default: '' })
  guestEmail!: string;

  @Prop({ type: Number, required: true })
  partySize!: number;

  @Prop({ type: String, required: true })
  reservationTime!: string;

  @Prop({ type: String, default: '' })
  tableNumber!: string;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: String, default: 'Confirmed' })
  status!: string;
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
  }>;

  @Prop({ type: Number, required: true })
  subtotal!: number;

  @Prop({ type: Number, default: 0 })
  discountAmount!: number;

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
    type: [{ name: String, qty: Number, notes: String }],
    default: [],
  })
  items!: Array<{ name: string; qty: number; notes?: string }>;

  @Prop({ type: String, default: 'Normal' })
  priority!: 'Normal' | 'Rush';

  @Prop({ type: String, default: 'Queued' })
  status!: 'Queued' | 'Preparing' | 'Ready' | 'Served';
}
export const KitchenTicketSchema = SchemaFactory.createForClass(KitchenTicket);

@Schema({ timestamps: true })
export class CateringEvent extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  eventName!: string;

  @Prop({ type: String, required: true })
  clientName!: string;

  @Prop({ type: String, default: '' })
  clientContact!: string;

  @Prop({ type: String, required: true })
  eventDate!: string;

  @Prop({ type: String, default: '' })
  venueAddress!: string;

  @Prop({ type: Number, required: true })
  guestCount!: number;

  @Prop({ type: String, default: 'Signature Banquet' })
  packageName!: string;

  @Prop({ type: Number, required: true })
  totalValue!: number;

  @Prop({ type: Number, default: 0 })
  depositPaid!: number;

  @Prop({ type: String, default: 'Proposal' })
  status!: string;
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
  status!: 'Planned' | 'In Progress' | 'Completed';
}
export const ProductionBatchSchema = SchemaFactory.createForClass(ProductionBatch);

@Schema({ timestamps: true })
export class DeliveryJob extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Branch' })
  branchId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  orderNumber!: string;

  @Prop({ type: String, required: true })
  customerName!: string;

  @Prop({ type: String, required: true })
  deliveryAddress!: string;

  @Prop({ type: String, default: 'RestroOS Fleet' })
  provider!: string;

  @Prop({ type: String, default: 'Unassigned' })
  riderName!: string;

  @Prop({ type: Number, default: 25 })
  etaMinutes!: number;

  @Prop({ type: Number, default: 4.5 })
  deliveryFee!: number;

  @Prop({ type: String, default: 'Pending Pickup' })
  status!: 'Pending Pickup' | 'Out for Delivery' | 'Delivered' | 'Cancelled';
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
}
export const InventoryItemSchema = SchemaFactory.createForClass(InventoryItem);

@Schema({ timestamps: true })
export class Supplier extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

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

  @Prop({ type: String, required: true })
  supplierName!: string;

  @Prop({
    type: [
      {
        inventoryItemId: String,
        itemName: String,
        qty: Number,
        unitCost: Number,
      },
    ],
    default: [],
  })
  lines!: Array<{
    inventoryItemId?: string;
    itemName: string;
    qty: number;
    unitCost: number;
  }>;

  @Prop({ type: Number, required: true })
  totalAmount!: number;

  @Prop({ type: String, default: '' })
  expectedDate!: string;

  @Prop({ type: String, default: 'Ordered' })
  status!: 'Draft' | 'Ordered' | 'Received' | 'Cancelled';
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
}
export const SubscriptionRecordSchema = SchemaFactory.createForClass(SubscriptionRecord);

@Schema({ timestamps: true })
export class IntegrationConfig extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenantId!: Types.ObjectId;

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

  @Prop({ type: String, required: true })
  publicUrl!: string;
}
export const StoredFileSchema = SchemaFactory.createForClass(StoredFile);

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
