import { BadRequestException } from '@nestjs/common';
import {
  SUPPORTED_PAYMENT_METHODS,
  type BillSplitDTO,
  type BillSplitMode,
  type SupportedPaymentMethod,
} from '@restro/shared';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { asCleanString, asPositiveNumber } from '../../common/security.ts';

export interface OrderLineSnapshot {
  menuItemId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  isTaxExempt?: boolean;
}

export interface OrderPricingSnapshot {
  subtotal: number;
  discountAmount: number;
  serviceChargeAmount: number;
  taxableAmount: number;
  nonTaxableAmount: number;
  vatRate: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
  items: OrderLineSnapshot[];
}

export interface RawSplitInput {
  splitId?: string;
  label?: string;
  customerName?: string;
  buyerPan?: string;
  paymentMethod?: string;
  cashTendered?: number;
  paymentReference?: string;
  amountDue?: number;
  amount?: number;
  items?: Array<{
    menuItemId?: string;
    name?: string;
    qty?: number;
    unitPrice?: number;
    isTaxExempt?: boolean;
  }>;
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function normalizePaymentMethod(
  raw: unknown,
  fallback: SupportedPaymentMethod = 'Card'
): SupportedPaymentMethod {
  const clean = asCleanString(raw, 40);
  if ((SUPPORTED_PAYMENT_METHODS as readonly string[]).includes(clean)) {
    return clean as SupportedPaymentMethod;
  }
  if (clean.toLowerCase() === 'qr' || clean.toLowerCase() === 'qr pay') return 'QR Payment';
  if (clean.toLowerCase() === 'bank') return 'Bank Transfer';
  if (clean.toLowerCase() === 'mobile') return 'Mobile Banking';
  return fallback;
}

export function normalizeJoinedTables(
  primaryTable: unknown,
  joinedTables: unknown
): { primaryTableNumber: string; joinedTableNumbers: string[] } {
  const list: string[] = [];
  const seen = new Set<string>();
  const add = (val: unknown) => {
    const clean = asCleanString(val, 24);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    list.push(clean);
  };
  add(primaryTable);
  if (Array.isArray(joinedTables)) {
    for (const t of joinedTables) add(t);
  }
  return {
    primaryTableNumber: list[0] ?? '',
    joinedTableNumbers: list.length > 1 ? list : [],
  };
}

export function resolveGatewayName(
  method: string,
  tenant?: {
    bankName?: string;
    qrMerchantCode?: string;
    mobileBankingProvider?: string;
  } | null
): string {
  switch (method) {
    case 'Cash':
      return 'Branch Cash Drawer';
    case 'QR Payment':
      return `QR Terminal (${tenant?.qrMerchantCode || 'MERCHANT-QR'})`;
    case 'Bank Transfer':
      return `Bank Transfer (${tenant?.bankName || 'Commercial Bank'})`;
    case 'Mobile Banking':
      return `Mobile Banking (${tenant?.mobileBankingProvider || 'Mobile Pay'})`;
    case 'Pay Later':
      return 'Deferred Settlement';
    default:
      return 'Stripe / Card Terminal';
  }
}

export function resolveSettlementAccount(
  method: string,
  tenant?: {
    bankAccountNumber?: string;
    qrMerchantCode?: string;
    mobileBankingNumber?: string;
  } | null
): string {
  switch (method) {
    case 'Cash':
      return 'Branch Cash Drawer';
    case 'QR Payment':
      return tenant?.qrMerchantCode || tenant?.bankAccountNumber || 'MERCHANT-QR';
    case 'Bank Transfer':
      return tenant?.bankAccountNumber || 'BANK-ACCOUNT-PENDING';
    case 'Mobile Banking':
      return tenant?.mobileBankingNumber || tenant?.bankAccountNumber || 'MOBILE-ACCOUNT-PENDING';
    case 'Pay Later':
      return 'Receivable';
    default:
      return tenant?.bankAccountNumber || 'Card Merchant Terminal';
  }
}

export function resolveAppBaseUrl(req?: {
  protocol?: string;
  get?: (name: string) => string | undefined;
}): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid URL
    }
  }
  const origin = req?.get?.('origin')?.trim();
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid origin
    }
  }
  const host = req?.get?.('host')?.trim();
  if (host && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    const forwardedProto = req?.get?.('x-forwarded-proto')?.split(',')[0]?.trim();
    const proto =
      forwardedProto === 'https' || forwardedProto === 'http'
        ? forwardedProto
        : req?.protocol === 'https'
          ? 'https'
          : 'http';
    return `${proto}://${host}`;
  }
  return '';
}

export function generateQrSessionToken(): string {
  return `QR-${crypto.randomBytes(12).toString('hex')}`;
}

export async function generateQrCodeDataUrl(payloadUri: string): Promise<string> {
  return QRCode.toDataURL(payloadUri, {
    width: 300,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0f172a', light: '#ffffff' },
  });
}

export function computeBillSplits(params: {
  pricing: OrderPricingSnapshot;
  splitMode: BillSplitMode;
  count?: number;
  rawSplits?: RawSplitInput[];
}): BillSplitDTO[] {
  const { pricing, splitMode } = params;
  const totalAmount = round2(pricing.totalAmount);
  if (totalAmount <= 0) {
    throw new BadRequestException('Cannot split a bill with zero total amount.');
  }

  if (splitMode === 'equal') {
    const count = Math.max(
      2,
      Math.min(12, Math.floor(params.rawSplits?.length || Number(params.count) || 2))
    );
    const totalCents = Math.round(totalAmount * 100);
    const baseCents = Math.floor(totalCents / count);
    let remainderCents = totalCents - baseCents * count;

    const results: BillSplitDTO[] = [];
    for (let i = 0; i < count; i++) {
      const rawIn = params.rawSplits?.[i];
      const extraCent = remainderCents > 0 ? 1 : 0;
      if (remainderCents > 0) remainderCents -= 1;
      const amountDue = round2((baseCents + extraCent) / 100);
      const ratio = totalAmount > 0 ? amountDue / totalAmount : 1 / count;
      results.push({
        splitId: asCleanString(rawIn?.splitId, 40) || `SPL-${i + 1}`,
        label: asCleanString(rawIn?.label, 40) || `Split ${i + 1} of ${count}`,
        splitMode: 'equal',
        customerName: asCleanString(rawIn?.customerName, 80) || `Guest ${i + 1}`,
        buyerPan: asCleanString(rawIn?.buyerPan, 30),
        items: pricing.items.map((it) => ({
          menuItemId: it.menuItemId,
          name: `${it.name} (1/${count} share)`,
          qty: Number((it.qty / count).toFixed(2)),
          unitPrice: it.unitPrice,
          isTaxExempt: Boolean(it.isTaxExempt),
        })),
        subtotal: round2(pricing.subtotal * ratio),
        serviceChargeAmount: round2(pricing.serviceChargeAmount * ratio),
        taxableAmount: round2(pricing.taxableAmount * ratio),
        nonTaxableAmount: round2(pricing.nonTaxableAmount * ratio),
        taxAmount: round2(pricing.taxAmount * ratio),
        tipAmount: round2(pricing.tipAmount * ratio),
        amountDue,
        paidAmount: 0,
        paymentMethod: normalizePaymentMethod(rawIn?.paymentMethod, 'Pay Later'),
        paymentStatus: 'Pending',
        paymentReference: asCleanString(rawIn?.paymentReference, 80),
        printCount: 0,
      });
    }
    return results;
  }

  const rawSplits = Array.isArray(params.rawSplits) ? params.rawSplits : [];
  if (rawSplits.length < 2 || rawSplits.length > 12) {
    throw new BadRequestException('Provide between 2 and 12 bill splits.');
  }

  if (splitMode === 'custom_amount') {
    const requestedAmounts = rawSplits.map((s) =>
      round2(asPositiveNumber(s.amountDue ?? s.amount, 0))
    );
    if (requestedAmounts.some((a) => a <= 0)) {
      throw new BadRequestException('Every custom bill split must be greater than zero.');
    }
    const sum = round2(requestedAmounts.reduce((acc, a) => acc + a, 0));
    const diff = round2(totalAmount - sum);
    if (Math.abs(diff) > 0.05) {
      throw new BadRequestException(
        `Custom split amounts sum to ${sum.toFixed(2)}, which does not match bill total ${totalAmount.toFixed(2)}.`
      );
    }
    // Reconcile tiny rounding delta <= 0.05 onto the last split so total matches strictly
    requestedAmounts[requestedAmounts.length - 1] = round2(
      requestedAmounts[requestedAmounts.length - 1]! + diff
    );

    return rawSplits.map((rawIn, idx) => {
      const amountDue = requestedAmounts[idx]!;
      const ratio = totalAmount > 0 ? amountDue / totalAmount : 1 / rawSplits.length;
      return {
        splitId: asCleanString(rawIn.splitId, 40) || `SPL-${idx + 1}`,
        label: asCleanString(rawIn.label, 40) || `Split ${idx + 1} of ${rawSplits.length}`,
        splitMode: 'custom_amount',
        customerName: asCleanString(rawIn.customerName, 80) || `Guest ${idx + 1}`,
        buyerPan: asCleanString(rawIn.buyerPan, 30),
        items: [],
        subtotal: round2(pricing.subtotal * ratio),
        serviceChargeAmount: round2(pricing.serviceChargeAmount * ratio),
        taxableAmount: round2(pricing.taxableAmount * ratio),
        nonTaxableAmount: round2(pricing.nonTaxableAmount * ratio),
        taxAmount: round2(pricing.taxAmount * ratio),
        tipAmount: round2(pricing.tipAmount * ratio),
        amountDue,
        paidAmount: 0,
        paymentMethod: normalizePaymentMethod(rawIn.paymentMethod, 'Pay Later'),
        paymentStatus: 'Pending',
        paymentReference: asCleanString(rawIn.paymentReference, 80),
        printCount: 0,
      };
    });
  }

  // splitMode === 'by_items'
  const orderRemainingQty = new Map<string, number>();
  const orderItemByKey = new Map<string, OrderLineSnapshot>();
  const makeKey = (it: { menuItemId?: string; name?: string }) =>
    it.menuItemId && asCleanString(it.menuItemId, 64)
      ? `id:${asCleanString(it.menuItemId, 64)}`
      : `name:${asCleanString(it.name, 120).toLowerCase()}`;

  for (const it of pricing.items) {
    const key = makeKey(it);
    orderRemainingQty.set(key, round2((orderRemainingQty.get(key) ?? 0) + it.qty));
    orderItemByKey.set(key, it);
  }

  const parsedSplitItems = rawSplits.map((rawIn, idx) => {
    const lines = Array.isArray(rawIn.items) ? rawIn.items : [];
    const normalizedLines: Array<{
      menuItemId?: string;
      name: string;
      qty: number;
      unitPrice: number;
      isTaxExempt?: boolean;
    }> = [];

    for (const line of lines) {
      const qty = round2(asPositiveNumber(line.qty, 0));
      if (qty <= 0) continue;
      let key = makeKey(line);
      let ref = orderItemByKey.get(key);
      if (!ref && line.name) {
        key = `name:${asCleanString(line.name, 120).toLowerCase()}`;
        for (const [k, item] of orderItemByKey.entries()) {
          if (item.name.toLowerCase() === asCleanString(line.name, 120).toLowerCase()) {
            key = k;
            ref = item;
            break;
          }
        }
      }
      if (!ref) {
        throw new BadRequestException(
          `Split ${idx + 1} references unknown item "${line.name || line.menuItemId}".`
        );
      }
      const rem = orderRemainingQty.get(key) ?? 0;
      if (qty > rem + 0.001) {
        throw new BadRequestException(
          `Assigned quantity (${qty}) for "${ref.name}" exceeds remaining order quantity (${rem}).`
        );
      }
      orderRemainingQty.set(key, Math.max(0, round2(rem - qty)));
      normalizedLines.push({
        menuItemId: ref.menuItemId,
        name: ref.name,
        qty,
        unitPrice: ref.unitPrice,
        isTaxExempt: Boolean(ref.isTaxExempt),
      });
    }

    if (normalizedLines.length === 0) {
      throw new BadRequestException(`Split ${idx + 1} must contain at least one item.`);
    }

    const itemsSubtotal = round2(
      normalizedLines.reduce((acc, item) => acc + item.qty * item.unitPrice, 0)
    );
    return { rawIn, normalizedLines, itemsSubtotal };
  });

  // Verify all items are assigned
  for (const [key, rem] of orderRemainingQty.entries()) {
    if (rem > 0.01) {
      const ref = orderItemByKey.get(key);
      throw new BadRequestException(
        `${rem} x "${ref?.name || key}" must be assigned to a split before saving.`
      );
    }
  }

  const totalItemsSub = round2(
    parsedSplitItems.reduce((acc, s) => acc + s.itemsSubtotal, 0)
  );
  let allocatedCents = 0;
  const totalOrderCents = Math.round(totalAmount * 100);

  return parsedSplitItems.map((entry, idx) => {
    const isLast = idx === parsedSplitItems.length - 1;
    const ratio =
      totalItemsSub > 0 ? entry.itemsSubtotal / totalItemsSub : 1 / parsedSplitItems.length;
    const amountCents = isLast
      ? Math.max(1, totalOrderCents - allocatedCents)
      : Math.max(1, Math.round(totalOrderCents * ratio));
    allocatedCents += amountCents;
    const amountDue = round2(amountCents / 100);

    return {
      splitId: asCleanString(entry.rawIn.splitId, 40) || `SPL-${idx + 1}`,
      label:
        asCleanString(entry.rawIn.label, 40) ||
        `Split ${idx + 1} of ${parsedSplitItems.length}`,
      splitMode: 'by_items',
      customerName: asCleanString(entry.rawIn.customerName, 80) || `Guest ${idx + 1}`,
      buyerPan: asCleanString(entry.rawIn.buyerPan, 30),
      items: entry.normalizedLines,
      subtotal: entry.itemsSubtotal,
      serviceChargeAmount: round2(pricing.serviceChargeAmount * ratio),
      taxableAmount: round2(pricing.taxableAmount * ratio),
      nonTaxableAmount: round2(pricing.nonTaxableAmount * ratio),
      taxAmount: round2(pricing.taxAmount * ratio),
      tipAmount: round2(pricing.tipAmount * ratio),
      amountDue,
      paidAmount: 0,
      paymentMethod: normalizePaymentMethod(entry.rawIn.paymentMethod, 'Pay Later'),
      paymentStatus: 'Pending',
      paymentReference: asCleanString(entry.rawIn.paymentReference, 80),
      printCount: 0,
    };
  });
}
