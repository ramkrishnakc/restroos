import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { Request } from 'express';
import { Connection, Model } from 'mongoose';
import { RateLimit } from '../../common/rate-limit.guard.ts';
import { asCleanString } from '../../common/security.ts';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  FinancialAccount,
  PaymentQrSession,
  PaymentRecord,
  PosOrder,
  Tenant,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import {
  generateQrCodeDataUrl,
  resolveAppBaseUrl,
  resolveGatewayName,
} from './billing.helpers.ts';

@Controller('api/public/qr-pay')
export class PublicQrPayController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(PaymentQrSession.name))
    private readonly qrSessionModel: Model<PaymentQrSession>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  @Get(':token')
  @RateLimit({ bucket: 'public-qr-view', limit: 90, windowSeconds: 60 })
  async getQrPaySession(@Param('token') token: string, @Req() req: Request) {
    const cleanToken = asCleanString(token, 120);
    if (!cleanToken) throw new BadRequestException('Invalid payment QR token.');

    const session = await this.qrSessionModel.findOne({ token: cleanToken }).exec();
    if (!session) throw new NotFoundException('Payment QR session not found.');

    if (session.status === 'Active' && session.expiresAt && session.expiresAt.getTime() < Date.now()) {
      session.status = 'Expired';
      await session.save();
    }

    const order = await this.orderModel
      .findById(session.orderId)
      .select({
        orderNumber: 1,
        irdInvoiceNumber: 1,
        tableNumber: 1,
        joinedTableNumbers: 1,
        customerName: 1,
        totalAmount: 1,
        paidAmount: 1,
        paymentStatus: 1,
        isSplitBill: 1,
      })
      .lean()
      .exec();

    const baseUrl = resolveAppBaseUrl(req);
    const payloadUri = baseUrl ? `${baseUrl}/pay-qr/${session.token}` : session.payloadUri;
    const qrDataUrl = await generateQrCodeDataUrl(payloadUri).catch(() => '');

    return {
      token: session.token,
      status: session.status,
      expiresAt: session.expiresAt,
      merchantName: session.merchantName,
      bankName: session.bankName,
      accountNumber: session.accountNumber,
      accountTitle: session.accountTitle,
      qrMerchantCode: session.qrMerchantCode,
      mobileBankingProvider: session.mobileBankingProvider,
      mobileBankingNumber: session.mobileBankingNumber,
      currency: session.currency,
      currencySymbol: session.currencySymbol,
      fixedAmount: session.fixedAmount,
      orderNumber: session.orderNumber,
      irdInvoiceNumber: session.irdInvoiceNumber,
      splitId: session.splitId || '',
      splitLabel: session.splitLabel || '',
      paidMethod: session.paidMethod || '',
      paidReference: session.paidReference || '',
      paidAt: session.paidAt || null,
      tableNumber: order?.tableNumber || '',
      joinedTableNumbers: order?.joinedTableNumbers || [],
      customerName: order?.customerName || '',
      scanUrl: `/pay-qr/${session.token}`,
      payloadUri,
      qrDataUrl,
      locked: true,
    };
  }

  @Post(':token/confirm')
  @RateLimit({ bucket: 'public-qr-confirm', limit: 25, windowSeconds: 60 })
  async confirmQrPayment(
    @Param('token') token: string,
    @Body()
    body: {
      paymentMethod?: string;
      method?: string;
      customerNote?: string;
      referenceNote?: string;
      amount?: unknown;
      fixedAmount?: unknown;
      accountNumber?: unknown;
    }
  ) {
    const cleanToken = asCleanString(token, 120);
    if (!cleanToken) throw new BadRequestException('Invalid payment QR token.');

    const requestedMethod = asCleanString(body?.paymentMethod || body?.method, 40);
    const method: 'QR Payment' | 'Mobile Banking' | 'Bank Transfer' =
      requestedMethod === 'Mobile Banking'
        ? 'Mobile Banking'
        : requestedMethod === 'Bank Transfer'
          ? 'Bank Transfer'
          : 'QR Payment';

    const referenceNote = asCleanString(body?.customerNote || body?.referenceNote, 100);
    const now = new Date();
    const refNumber = `QRP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 899)}`;

    const result = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const opts = sessionOpts(dbSession);

      // Reject any client attempt to alter server-locked amount or destination account before claiming
      const hasAmountOverride = body?.amount !== undefined || body?.fixedAmount !== undefined;
      const hasAccountOverride = body?.accountNumber !== undefined;
      if (hasAmountOverride || hasAccountOverride) {
        const snapshot = await this.qrSessionModel
          .findOne({ token: cleanToken }, undefined, opts)
          .lean()
          .exec();
        if (snapshot) {
          const submittedAmt =
            body?.fixedAmount !== undefined ? Number(body.fixedAmount) : Number(body.amount);
          if (hasAmountOverride && (!Number.isFinite(submittedAmt) || Math.abs(submittedAmt - snapshot.fixedAmount) > 0.009)) {
            throw new BadRequestException(
              'Payment amount is locked by the QR invoice and cannot be edited manually.'
            );
          }
          const submittedAcct = asCleanString(body?.accountNumber, 80);
          if (
            hasAccountOverride &&
            submittedAcct !== snapshot.accountNumber &&
            submittedAcct !== snapshot.mobileBankingNumber &&
            submittedAcct !== snapshot.qrMerchantCode
          ) {
            throw new BadRequestException(
              'Merchant settlement account is locked by the QR invoice and cannot be modified.'
            );
          }
        }
      }

      const claimed = await this.qrSessionModel
        .findOneAndUpdate(
          {
            token: cleanToken,
            status: 'Active',
            expiresAt: { $gt: now },
          },
          {
            $set: {
              status: 'Paid',
              paidMethod: method,
              paidReference: refNumber,
              paidAt: now,
            },
          },
          { ...opts, returnDocument: 'after' }
        )
        .lean()
        .exec();

      if (!claimed) {
        const existing = await this.qrSessionModel
          .findOne({ token: cleanToken }, undefined, opts)
          .lean()
          .exec();
        if (!existing) {
          throw new NotFoundException('Payment QR session not found.');
        }
        if (existing.status === 'Paid') {
          throw new ConflictException('This payment QR code has already been paid.');
        }
        if (existing.status === 'Cancelled') {
          throw new BadRequestException('This payment QR code was cancelled or superseded.');
        }
        await this.qrSessionModel
          .updateOne({ _id: existing._id, status: 'Active' }, { $set: { status: 'Expired' } }, opts)
          .exec();
        throw new BadRequestException('This payment QR code has expired. Generate a fresh QR.');
      }

      const order = await this.orderModel.findById(claimed.orderId, undefined, opts).exec();
      const tenant = await this.tenantModel.findById(claimed.tenantId, undefined, opts).lean().exec();

      if (!order) {
        throw new NotFoundException('Associated order no longer exists.');
      }
      if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Refunded') {
        throw new BadRequestException(`Cannot settle a ${order.orderStatus.toLowerCase()} order.`);
      }

      // Strictly enforce server-locked fixedAmount & settlementAccount from the session
      const settledAmount = claimed.fixedAmount;
      const settlementAccount =
        method === 'Mobile Banking'
          ? claimed.mobileBankingNumber || claimed.accountNumber
          : method === 'QR Payment'
            ? claimed.qrMerchantCode || claimed.accountNumber
            : claimed.accountNumber;

      await this.paymentModel.create(
        [
          {
            tenantId: claimed.tenantId,
            branchId: claimed.branchId,
            referenceNumber: refNumber,
            orderNumber: order.orderNumber,
            amount: settledAmount,
            tipAmount: 0,
            method,
            gateway: resolveGatewayName(method, tenant),
            status: 'Captured',
            splitId: claimed.splitId || '',
            splitLabel: claimed.splitLabel || '',
            settlementAccount,
            qrSessionToken: claimed.token,
            customerNote: referenceNote,
          },
        ],
        opts
      );

      await this.accountModel
        .findOneAndUpdate(
          { tenantId: claimed.tenantId, code: '4000' },
          { $inc: { balance: settledAmount } },
          opts
        )
        .exec();

      if (claimed.splitId && Array.isArray(order.billSplits) && order.billSplits.length > 0) {
        const split = order.billSplits.find((s) => s.splitId === claimed.splitId);
        if (split) {
          split.paidAmount = split.amountDue;
          split.paymentStatus = 'Paid';
          split.paymentMethod = method;
          split.paymentReference = refNumber;
          split.paidAt = now;
          order.markModified('billSplits');
        }
      }

      const nextPaid = Math.min(
        order.totalAmount,
        Number(((order.paidAmount || 0) + settledAmount).toFixed(2))
      );
      order.paidAmount = nextPaid;
      order.paymentReference = refNumber;
      if (nextPaid >= order.totalAmount - 0.01) {
        order.paymentStatus = 'Paid';
        order.paidAmount = order.totalAmount;
        if (!order.isSplitBill) {
          order.paymentMethod = method;
        }
      } else if (nextPaid > 0) {
        order.paymentStatus = 'Partial';
      }

      await order.save(opts);

      return { claimed, order: order.toObject(), settlementAccount };
    });

    await this.governanceService.recordAudit({
      tenantId: String(result.claimed.tenantId),
      actorName: 'QR Scan Checkout',
      actorRole: 'GUEST_TERMINAL',
      action: 'QR_PAYMENT',
      resource: 'PaymentQrSession',
      resourceId: result.claimed.orderNumber,
      summary: `Confirmed ${method} via QR (${result.claimed.token}) for ${result.claimed.orderNumber}${result.claimed.splitLabel ? ` (${result.claimed.splitLabel})` : ''} · Fixed amount ${result.claimed.currencySymbol}${result.claimed.fixedAmount.toFixed(2)} -> Acct ${result.settlementAccount}`,
    });

    return {
      ok: true,
      token: result.claimed.token,
      status: 'Paid',
      expiresAt: result.claimed.expiresAt,
      merchantName: result.claimed.merchantName,
      bankName: result.claimed.bankName,
      accountNumber: result.claimed.accountNumber,
      accountTitle: result.claimed.accountTitle,
      qrMerchantCode: result.claimed.qrMerchantCode,
      mobileBankingProvider: result.claimed.mobileBankingProvider,
      mobileBankingNumber: result.claimed.mobileBankingNumber,
      settlementAccount: result.settlementAccount,
      method,
      paidMethod: method,
      referenceNumber: refNumber,
      paidReference: refNumber,
      fixedAmount: result.claimed.fixedAmount,
      currency: result.claimed.currency,
      currencySymbol: result.claimed.currencySymbol,
      orderNumber: result.order.orderNumber,
      irdInvoiceNumber: result.claimed.irdInvoiceNumber || '',
      splitId: result.claimed.splitId || '',
      splitLabel: result.claimed.splitLabel || '',
      tableNumber: result.order.tableNumber || '',
      joinedTableNumbers: result.order.joinedTableNumbers || [],
      customerName: result.order.customerName || '',
      scanUrl: `/pay-qr/${result.claimed.token}`,
      payloadUri: result.claimed.payloadUri,
      orderPaymentStatus: result.order.paymentStatus,
      paidAt: now,
      locked: true,
    };
  }
}
