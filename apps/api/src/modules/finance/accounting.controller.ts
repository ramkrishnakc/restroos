import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import {
  AuthGuard,
  type AuthenticatedContext,
  CurrentUser,
  RequireAnyPermissions,
  RequirePermissions,
} from '../../common/auth.guard.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  parsePaginationAndSort,
} from '../../common/security.ts';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  AccountingInvoice,
  BankReconciliationStatement,
  FinancialAccount,
  FiscalPeriod,
  JournalEntry,
  PaymentRecord,
  PosOrder,
  PurchaseOrder,
  ReconciliationRecord,
  SupplierInvoice,
  TaxCategory,
  TaxFiling,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

function defaultNormalBalance(accountType: string): 'Debit' | 'Credit' {
  return accountType === 'Asset' || accountType === 'Expense' ? 'Debit' : 'Credit';
}

function balanceDeltaForLine(
  accountType: string,
  _normalBalance: string | undefined,
  debit: number,
  credit: number
): number {
  const nb = defaultNormalBalance(accountType);
  return nb === 'Debit' ? debit - credit : credit - debit;
}

@Controller('api/finance/accounting')
@UseGuards(AuthGuard)
export class AccountingController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(FiscalPeriod.name))
    private readonly periodModel: Model<FiscalPeriod>,
    @Inject(getModelToken(JournalEntry.name))
    private readonly journalModel: Model<JournalEntry>,
    @Inject(getModelToken(AccountingInvoice.name))
    private readonly invoiceModel: Model<AccountingInvoice>,
    @Inject(getModelToken(BankReconciliationStatement.name))
    private readonly bankReconModel: Model<BankReconciliationStatement>,
    @Inject(getModelToken(ReconciliationRecord.name))
    private readonly shiftReconModel: Model<ReconciliationRecord>,
    @Inject(getModelToken(TaxCategory.name))
    private readonly taxCategoryModel: Model<TaxCategory>,
    @Inject(getModelToken(TaxFiling.name))
    private readonly taxFilingModel: Model<TaxFiling>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(PurchaseOrder.name)) private readonly poModel: Model<PurchaseOrder>,
    @Inject(getModelToken(SupplierInvoice.name))
    private readonly supInvoiceModel: Model<SupplierInvoice>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private requireTenantId(auth: AuthenticatedContext): Types.ObjectId {
    if (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId)) {
      throw new BadRequestException('Select a tenant workspace first.');
    }
    return new Types.ObjectId(auth.activeTenantId);
  }

  private async ensurePeriodOpen(
    tenantId: Types.ObjectId,
    entryDate: string,
    sOpts: Record<string, unknown>
  ): Promise<{ periodId: string; periodCode: string }> {
    const matching = await this.periodModel
      .findOne(
        {
          tenantId,
          startDate: { $lte: entryDate },
          endDate: { $gte: entryDate },
        },
        null,
        sOpts
      )
      .exec();

    if (matching) {
      if (matching.status !== 'Open') {
        throw new BadRequestException(
          `Fiscal period "${matching.name}" (${matching.code}) is ${matching.status}. Reopen it before posting entries in ${entryDate}.`
        );
      }
      return { periodId: String(matching._id), periodCode: matching.code };
    }
    return { periodId: '', periodCode: entryDate.slice(0, 7) };
  }

  private async postJournalLinesToAccounts(
    tenantId: Types.ObjectId,
    lines: Array<{
      accountId?: string;
      accountCode: string;
      accountName: string;
      accountType?: string;
      debit: number;
      credit: number;
      description?: string;
    }>,
    sOpts: Record<string, unknown>
  ) {
    for (const line of lines) {
      const account = await this.accountModel
        .findOne({ tenantId, code: line.accountCode }, null, sOpts)
        .exec();
      if (!account) {
        throw new BadRequestException(`GL account code "${line.accountCode}" was not found.`);
      }
      line.accountId = String(account._id);
      line.accountName = account.name;
      line.accountType = account.accountType;
      const delta = balanceDeltaForLine(
        account.accountType,
        account.normalBalance,
        line.debit,
        line.credit
      );
      account.balance = Number(((account.balance || 0) + delta).toFixed(2));
      await account.save(sOpts);
    }
  }

  // =========================================================================
  // ACCOUNTING OVERVIEW & TRIAL BALANCE
  // =========================================================================

  @Get('overview')
  @RequirePermissions('accounting:read')
  async getOverview(@CurrentUser() auth: AuthenticatedContext) {
    const tenantId = this.requireTenantId(auth);
    const [accounts, periods, journals, invoices, bankRecons, shiftRecons, taxFilings, orders] =
      await Promise.all([
        this.accountModel.find({ tenantId }).sort({ code: 1 }).lean().exec(),
        this.periodModel.find({ tenantId }).sort({ startDate: -1 }).lean().exec(),
        this.journalModel.find({ tenantId }).sort({ entryDate: -1, createdAt: -1 }).limit(12).lean().exec(),
        this.invoiceModel.find({ tenantId }).sort({ issueDate: -1 }).lean().exec(),
        this.bankReconModel.find({ tenantId }).sort({ statementDate: -1 }).limit(10).lean().exec(),
        this.shiftReconModel.find({ tenantId }).sort({ shiftDate: -1 }).limit(10).lean().exec(),
        this.taxFilingModel.find({ tenantId }).sort({ periodCode: -1 }).limit(8).lean().exec(),
        this.orderModel.find({ tenantId, orderStatus: { $nin: ['Cancelled', 'Refunded'] } }).lean().exec(),
      ]);

    const totalsByType = { Asset: 0, Liability: 0, Equity: 0, Revenue: 0, Expense: 0 };
    for (const acc of accounts) {
      if (acc.accountType in totalsByType) {
        totalsByType[acc.accountType as keyof typeof totalsByType] += Number(acc.balance || 0);
      }
    }
    const netIncome = Number((totalsByType.Revenue - totalsByType.Expense).toFixed(2));
    const arOutstanding = Number(
      invoices
        .filter((i) => i.invoiceDirection === 'Receivable' && i.status !== 'Voided')
        .reduce((s, i) => s + Number(i.balanceDue || 0), 0)
        .toFixed(2)
    );
    const apOutstanding = Number(
      invoices
        .filter((i) => i.invoiceDirection === 'Payable' && i.status !== 'Voided')
        .reduce((s, i) => s + Number(i.balanceDue || 0), 0)
        .toFixed(2)
    );
    const outputVatFromPos = Number(
      orders.reduce((s, o) => s + Number(o.taxAmount || 0), 0).toFixed(2)
    );
    const outputVatFromInvoices = Number(
      invoices
        .filter((i) => i.invoiceDirection === 'Receivable' && i.status !== 'Voided')
        .reduce((s, i) => s + Number(i.taxAmount || 0), 0)
        .toFixed(2)
    );
    const inputVatFromInvoices = Number(
      invoices
        .filter((i) => i.invoiceDirection === 'Payable' && i.status !== 'Voided')
        .reduce((s, i) => s + Number(i.taxAmount || 0), 0)
        .toFixed(2)
    );
    const openAr = arOutstanding;
    const openAp = apOutstanding;
    const estimatedOutputVat = Number((outputVatFromPos + outputVatFromInvoices).toFixed(2));
    const estimatedInputVat = inputVatFromInvoices;
    const estimatedNetVat = Number((estimatedOutputVat - estimatedInputVat).toFixed(2));

    let totalDebits = 0;
    let totalCredits = 0;
    for (const acc of accounts) {
      const nb = defaultNormalBalance(acc.accountType);
      const bal = Number(acc.balance || 0);
      if (nb === 'Debit') {
        if (bal >= 0) totalDebits += bal;
        else totalCredits += Math.abs(bal);
      } else {
        if (bal >= 0) totalCredits += bal;
        else totalDebits += Math.abs(bal);
      }
    }
    totalDebits = Number(totalDebits.toFixed(2));
    totalCredits = Number(totalCredits.toFixed(2));
    const trialBalanceDiff = Number((totalDebits - totalCredits).toFixed(2));
    const todayStr = new Date().toISOString().slice(0, 10);
    const overdueList = invoices.filter(
      (i) =>
        i.status !== 'Paid' &&
        i.status !== 'Voided' &&
        i.balanceDue > 0 &&
        (i.status === 'Overdue' || i.dueDate < todayStr)
    );

    const openPeriod = periods.find((p) => p.status === 'Open') ?? periods[0] ?? null;

    return {
      summary: {
        assets: Number(totalsByType.Asset.toFixed(2)),
        liabilities: Number(totalsByType.Liability.toFixed(2)),
        equity: Number(totalsByType.Equity.toFixed(2)),
        revenue: Number(totalsByType.Revenue.toFixed(2)),
        expenses: Number(totalsByType.Expense.toFixed(2)),
        netIncome,
        totalDebits,
        totalCredits,
        trialBalanceDiff,
        isTrialBalanced: Math.abs(trialBalanceDiff) < 0.01,
        openAr,
        openAp,
        overdueInvoices: overdueList.length,
        draftJournals: journals.filter((j) => j.status === 'Draft').length,
        postedJournals: journals.filter((j) => j.status === 'Posted').length,
        estimatedOutputVat,
        estimatedInputVat,
        estimatedNetVat,
        totalAssets: Number(totalsByType.Asset.toFixed(2)),
        totalLiabilities: Number(totalsByType.Liability.toFixed(2)),
        totalEquity: Number(totalsByType.Equity.toFixed(2)),
        totalRevenue: Number(totalsByType.Revenue.toFixed(2)),
        totalExpenses: Number(totalsByType.Expense.toFixed(2)),
        arOutstanding,
        apOutstanding,
        netVatEstimate: estimatedNetVat,
        accountCount: accounts.length,
        postedJournalsCount: journals.filter((j) => j.status === 'Posted').length,
        openPeriodsCount: periods.filter((p) => p.status === 'Open').length,
        unreconciledStatementsCount: bankRecons.filter((b) => b.status !== 'Reconciled').length,
        flaggedShiftReconsCount: shiftRecons.filter((r) => r.status === 'Flagged').length,
      },
      activePeriod: openPeriod,
      recentJournals: journals.slice(0, 8),
      overdueInvoices: invoices
        .filter((i) => i.status !== 'Paid' && i.status !== 'Voided' && i.balanceDue > 0)
        .slice(0, 6),
      recentTaxFilings: taxFilings.slice(0, 4),
      accountTypeBreakdown: Object.entries(totalsByType).map(([type, balance]) => ({
        type,
        balance: Number(balance.toFixed(2)),
      })),
    };
  }

  // =========================================================================
  // CHART OF ACCOUNTS
  // =========================================================================

  @Get('coa')
  @RequirePermissions('accounting:read')
  async listChartOfAccounts(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['code', 'name', 'accountType', 'subtype', 'balance', 'status'],
      'code',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId };
    const accountType =
      asCleanString(query.accountType, 30) ||
      asCleanString(query.category, 30) ||
      asCleanString(query.status, 30);
    if (accountType && accountType !== 'All') filter.accountType = accountType;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ code: rx }, { name: rx }, { subtype: rx }, { description: rx }];
    }
    const [items, total, allAccounts] = await Promise.all([
      this.accountModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.accountModel.countDocuments(filter).exec(),
      this.accountModel.find({ tenantId }).lean().exec(),
    ]);

    let debitTotal = 0;
    let creditTotal = 0;
    for (const acc of allAccounts) {
      const nb = defaultNormalBalance(acc.accountType);
      const bal = Number(acc.balance || 0);
      if (nb === 'Debit') {
        if (bal >= 0) debitTotal += bal;
        else creditTotal += Math.abs(bal);
      } else {
        if (bal >= 0) creditTotal += bal;
        else debitTotal += Math.abs(bal);
      }
    }

    const totalDebits = Number(debitTotal.toFixed(2));
    const totalCredits = Number(creditTotal.toFixed(2));
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      trialBalance: {
        totalDebits,
        totalCredits,
        difference: Number((totalDebits - totalCredits).toFixed(2)),
        debitTotal: totalDebits,
        creditTotal: totalCredits,
      },
    };
  }

  @Post('coa')
  @RequirePermissions('accounting:write')
  async createAccount(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const code = asCleanString(body?.code, 20);
    const name = asCleanString(body?.name, 100);
    if (!code || !name) throw new BadRequestException('Account code and name are required.');
    const allowed = ['Asset', 'Liability', 'Revenue', 'Expense', 'Equity'] as const;
    const rawType = String(body?.accountType ?? 'Asset');
    const accountType = (allowed as readonly string[]).includes(rawType)
      ? (rawType as (typeof allowed)[number])
      : 'Asset';

    const dup = await this.accountModel.findOne({ tenantId, code }).lean().exec();
    if (dup) throw new BadRequestException(`Account code ${code} already exists.`);

    const normalBalance =
      body?.normalBalance === 'Debit' || body?.normalBalance === 'Credit'
        ? body.normalBalance
        : defaultNormalBalance(accountType);

    const created = await this.accountModel.create({
      tenantId,
      code,
      name,
      accountType,
      subtype: asCleanString(body?.subtype, 60) || accountType,
      parentCode: asCleanString(body?.parentCode, 20),
      normalBalance,
      description: asCleanString(body?.description, 200),
      balance: Number(body?.balance) || 0,
      status: 'Active',
      isSystem: false,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'ChartOfAccounts',
      resourceId: code,
      summary: `Created GL account ${code} · ${name} (${accountType})`,
    });
    return created;
  }

  @Patch('coa/:id')
  @RequirePermissions('accounting:write')
  async updateAccount(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid account id');
    const tenantId = this.requireTenantId(auth);
    const setFields: Record<string, unknown> = {};
    if (body.name !== undefined) setFields.name = asCleanString(body.name, 100);
    if (body.subtype !== undefined) setFields.subtype = asCleanString(body.subtype, 60);
    if (body.parentCode !== undefined) setFields.parentCode = asCleanString(body.parentCode, 20);
    if (body.description !== undefined) setFields.description = asCleanString(body.description, 200);
    if (body.status === 'Active' || body.status === 'Inactive') setFields.status = body.status;

    const updated = await this.accountModel
      .findOneAndUpdate({ _id: new Types.ObjectId(id), tenantId }, { $set: setFields }, { returnDocument: 'after' })
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Account not found.');
    return updated;
  }

  // =========================================================================
  // ACCOUNTING LEDGERS (GENERAL LEDGER & RUNNING ACCOUNT BALANCES)
  // =========================================================================

  @Get('ledgers')
  @RequirePermissions('accounting:read')
  async getAccountLedgers(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const accountCode = asCleanString(query.accountCode, 20);
    const periodCode = asCleanString(query.periodCode, 30);
    const fromDate = asCleanString(query.fromDate, 20);
    const toDate = asCleanString(query.toDate, 20);
    const search = asCleanString(query.search, 100).toLowerCase();

    const [accounts, postedJournals] = await Promise.all([
      this.accountModel.find({ tenantId }).sort({ code: 1 }).lean().exec(),
      this.journalModel
        .find({
          tenantId,
          status: 'Posted',
          ...(periodCode && periodCode !== 'All' ? { periodCode } : {}),
          ...(fromDate || toDate
            ? {
                entryDate: {
                  ...(fromDate ? { $gte: fromDate } : {}),
                  ...(toDate ? { $lte: toDate } : {}),
                },
              }
            : {}),
        })
        .sort({ entryDate: 1, createdAt: 1 })
        .lean()
        .exec(),
    ]);

    const selectedAccount = accountCode
      ? accounts.find((a) => a.code === accountCode) ?? null
      : null;

    const ledgerRows: Array<{
      journalId: string;
      id: string;
      entryNumber: string;
      entryDate: string;
      periodCode: string;
      accountCode: string;
      accountName: string;
      referenceType: string;
      referenceNumber: string;
      memo: string;
      description: string;
      lineDescription: string;
      debit: number;
      credit: number;
      runningBalance: number;
    }> = [];

    const runningMap = new Map<string, number>();
    let totalDebit = 0;
    let totalCredit = 0;
    let rowIdx = 0;

    for (const je of postedJournals) {
      for (const line of je.lines) {
        if (accountCode && line.accountCode !== accountCode) continue;
        if (search) {
          const hay = `${je.entryNumber} ${je.memo} ${je.referenceNumber} ${line.accountCode} ${line.accountName} ${line.description || ''}`.toLowerCase();
          if (!hay.includes(search)) continue;
        }
        const acc = accounts.find((a) => a.code === line.accountCode);
        const accType = acc?.accountType || line.accountType || 'Asset';
        const delta = balanceDeltaForLine(accType, acc?.normalBalance, line.debit, line.credit);
        const prev = runningMap.get(line.accountCode) ?? 0;
        const next = Number((prev + delta).toFixed(2));
        runningMap.set(line.accountCode, next);

        totalDebit += Number(line.debit || 0);
        totalCredit += Number(line.credit || 0);
        rowIdx += 1;

        ledgerRows.push({
          id: `${String(je._id)}-${rowIdx}`,
          journalId: String(je._id),
          entryNumber: je.entryNumber,
          entryDate: je.entryDate,
          periodCode: je.periodCode,
          accountCode: line.accountCode,
          accountName: line.accountName,
          referenceType: je.referenceType,
          referenceNumber: je.referenceNumber,
          memo: je.memo,
          description: line.description || '',
          lineDescription: line.description || '',
          debit: Number(line.debit || 0),
          credit: Number(line.credit || 0),
          runningBalance: next,
        });
      }
    }

    const orderedRows = ledgerRows.reverse();
    const netMovement = Number((totalDebit - totalCredit).toFixed(2));
    return {
      accounts,
      selectedAccount,
      summary: {
        entryCount: orderedRows.length,
        totalDebit: Number(totalDebit.toFixed(2)),
        totalCredit: Number(totalCredit.toFixed(2)),
        endingBalance: selectedAccount
          ? Number(selectedAccount.balance || 0)
          : netMovement,
      },
      totals: {
        totalDebit: Number(totalDebit.toFixed(2)),
        totalCredit: Number(totalCredit.toFixed(2)),
        netMovement,
      },
      items: orderedRows,
      rows: orderedRows,
    };
  }

  // =========================================================================
  // JOURNALS (DOUBLE-ENTRY WITH BALANCED VALIDATION & PERIOD LOCKING)
  // =========================================================================

  @Get('journals')
  @RequirePermissions('accounting:read')
  async listJournals(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['entryDate', 'entryNumber', 'referenceType', 'totalDebit', 'status', 'createdAt'],
      'entryDate',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const periodCode = asCleanString(query.periodCode, 30);
    if (periodCode && periodCode !== 'All') filter.periodCode = periodCode;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ entryNumber: rx }, { memo: rx }, { referenceNumber: rx }, { referenceType: rx }];
    }
    const [items, total] = await Promise.all([
      this.journalModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.journalModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('journals')
  @RequirePermissions('accounting:write')
  async createJournal(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const memo = asCleanString(body?.memo, 240);
    if (!memo) throw new BadRequestException('Journal memo is required.');
    const entryDate = asCleanString(body?.entryDate, 20) || new Date().toISOString().slice(0, 10);
    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    if (rawLines.length < 2) {
      throw new BadRequestException('A double-entry journal requires at least two lines.');
    }

    const parsedLines = rawLines.map((raw) => {
      const l = raw as Record<string, unknown>;
      const debit = Math.max(0, Number(l.debit) || 0);
      const credit = Math.max(0, Number(l.credit) || 0);
      if (debit > 0 && credit > 0) {
        throw new BadRequestException('A journal line cannot have both a positive debit and credit.');
      }
      if (debit === 0 && credit === 0) {
        throw new BadRequestException('Each journal line must have a debit or credit amount.');
      }
      return {
        accountCode: asCleanString(l.accountCode, 20),
        accountName: asCleanString(l.accountName, 100),
        debit: Number(debit.toFixed(2)),
        credit: Number(credit.toFixed(2)),
        description: asCleanString(l.description, 160),
      };
    });

    const totalDebit = Number(parsedLines.reduce((s, l) => s + l.debit, 0).toFixed(2));
    const totalCredit = Number(parsedLines.reduce((s, l) => s + l.credit, 0).toFixed(2));
    if (Math.abs(totalDebit - totalCredit) >= 0.01) {
      throw new BadRequestException(
        `Journal is unbalanced: Debits (${totalDebit.toFixed(2)}) must equal Credits (${totalCredit.toFixed(2)}).`
      );
    }

    const postImmediately =
      body?.status === 'Draft' ? false : body?.postImmediately !== false;
    const entryNumber = `JE-${entryDate.slice(0, 4)}-${Math.floor(1000 + Math.random() * 8999)}`;

    const created = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const periodMeta = await this.ensurePeriodOpen(tenantId, entryDate, sOpts);

      const enrichedLines: Array<{
        accountId?: string;
        accountCode: string;
        accountName: string;
        accountType?: string;
        debit: number;
        credit: number;
        description?: string;
      }> = [];

      for (const l of parsedLines) {
        const account = await this.accountModel
          .findOne({ tenantId, code: l.accountCode }, null, sOpts)
          .exec();
        if (!account) {
          throw new BadRequestException(`GL account code "${l.accountCode}" does not exist.`);
        }
        enrichedLines.push({
          accountId: String(account._id),
          accountCode: account.code,
          accountName: account.name,
          accountType: account.accountType,
          debit: l.debit,
          credit: l.credit,
          description: l.description,
        });
      }

      if (postImmediately) {
        await this.postJournalLinesToAccounts(tenantId, enrichedLines, sOpts);
      }

      const doc = new this.journalModel({
        tenantId,
        entryNumber,
        entryDate,
        periodId: periodMeta.periodId,
        periodCode: periodMeta.periodCode,
        referenceType: asCleanString(body?.referenceType, 40) || 'Manual',
        referenceNumber: asCleanString(body?.referenceNumber, 60),
        memo,
        lines: enrichedLines,
        totalDebit,
        totalCredit,
        status: (postImmediately ? 'Posted' : 'Draft') as 'Draft' | 'Posted',
        postedBy: postImmediately ? auth.name : '',
        postedAt: postImmediately ? new Date() : undefined,
      });
      await doc.save(sOpts);
      return doc.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: postImmediately ? 'POST_JOURNAL' : 'CREATE',
      resource: 'JournalEntry',
      resourceId: created.entryNumber,
      summary: `${postImmediately ? 'Posted' : 'Drafted'} journal ${created.entryNumber} (${totalDebit.toFixed(2)}) — ${memo}`,
    });
    return created;
  }

  @Post('journals/:id/post')
  @RequirePermissions('accounting:write')
  async postDraftJournal(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid journal id');
    const tenantId = this.requireTenantId(auth);

    const posted = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const je = await this.journalModel
        .findOne({ _id: new Types.ObjectId(id), tenantId }, null, sOpts)
        .exec();
      if (!je) throw new NotFoundException('Journal entry not found.');
      if (je.status !== 'Draft') {
        throw new BadRequestException(`Only Draft journals can be posted (current: ${je.status}).`);
      }
      if (Math.abs(je.totalDebit - je.totalCredit) >= 0.01) {
        throw new BadRequestException('Cannot post an unbalanced journal entry.');
      }

      const periodMeta = await this.ensurePeriodOpen(tenantId, je.entryDate, sOpts);
      await this.postJournalLinesToAccounts(tenantId, je.lines, sOpts);

      je.periodId = periodMeta.periodId;
      je.periodCode = periodMeta.periodCode;
      je.status = 'Posted';
      je.postedBy = auth.name;
      je.postedAt = new Date();
      await je.save(sOpts);
      return je.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'POST_JOURNAL',
      resource: 'JournalEntry',
      resourceId: posted.entryNumber,
      summary: `Posted draft journal ${posted.entryNumber} (${posted.totalDebit.toFixed(2)})`,
    });
    return posted;
  }

  @Patch('journals/:id')
  @RequirePermissions('accounting:write')
  async updateDraftJournal(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid journal id');
    const tenantId = this.requireTenantId(auth);

    const je = await this.journalModel.findOne({ _id: new Types.ObjectId(id), tenantId }).exec();
    if (!je) throw new NotFoundException('Journal entry not found.');
    if (je.status !== 'Draft') {
      throw new BadRequestException('Only Draft journals can be edited. Reverse posted entries instead.');
    }

    if (body.memo !== undefined) {
      const memo = asCleanString(body.memo, 240);
      if (!memo) throw new BadRequestException('Journal memo cannot be empty.');
      je.memo = memo;
    }
    if (body.entryDate !== undefined) {
      je.entryDate = asCleanString(body.entryDate, 20) || je.entryDate;
    }
    if (body.periodCode !== undefined) {
      je.periodCode = asCleanString(body.periodCode, 30) || je.entryDate.slice(0, 7);
    }
    if (body.referenceType !== undefined) {
      je.referenceType = (asCleanString(body.referenceType, 40) || 'Manual') as typeof je.referenceType;
    }
    if (body.referenceNumber !== undefined) {
      je.referenceNumber = asCleanString(body.referenceNumber, 60);
    }

    if (Array.isArray(body.lines)) {
      if (body.lines.length < 2) {
        throw new BadRequestException('A double-entry journal requires at least two lines.');
      }
      const parsedLines = body.lines.map((raw) => {
        const l = raw as Record<string, unknown>;
        const debit = Math.max(0, Number(l.debit) || 0);
        const credit = Math.max(0, Number(l.credit) || 0);
        if (debit > 0 && credit > 0) {
          throw new BadRequestException('A journal line cannot have both a positive debit and credit.');
        }
        if (debit === 0 && credit === 0) {
          throw new BadRequestException('Each journal line must have a debit or credit amount.');
        }
        return {
          accountCode: asCleanString(l.accountCode, 20),
          accountName: asCleanString(l.accountName, 100),
          debit: Number(debit.toFixed(2)),
          credit: Number(credit.toFixed(2)),
          description: asCleanString(l.description, 160),
        };
      });
      const totalDebit = Number(parsedLines.reduce((s, l) => s + l.debit, 0).toFixed(2));
      const totalCredit = Number(parsedLines.reduce((s, l) => s + l.credit, 0).toFixed(2));
      if (Math.abs(totalDebit - totalCredit) >= 0.01) {
        throw new BadRequestException(
          `Journal is unbalanced: Debits (${totalDebit.toFixed(2)}) must equal Credits (${totalCredit.toFixed(2)}).`
        );
      }

      const enrichedLines: typeof je.lines = [];
      for (const l of parsedLines) {
        const account = await this.accountModel.findOne({ tenantId, code: l.accountCode }).lean().exec();
        if (!account) {
          throw new BadRequestException(`GL account code "${l.accountCode}" does not exist.`);
        }
        enrichedLines.push({
          accountId: String(account._id),
          accountCode: account.code,
          accountName: account.name,
          accountType: account.accountType,
          debit: l.debit,
          credit: l.credit,
          description: l.description,
        });
      }
      je.lines = enrichedLines;
      je.totalDebit = totalDebit;
      je.totalCredit = totalCredit;
    }

    await je.save();
    return je.toObject();
  }

  @Delete('journals/:id')
  @RequirePermissions('accounting:write')
  async deleteDraftJournal(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid journal id');
    const tenantId = this.requireTenantId(auth);
    const je = await this.journalModel.findOne({ _id: new Types.ObjectId(id), tenantId }).exec();
    if (!je) throw new NotFoundException('Journal entry not found.');
    if (je.status !== 'Draft') {
      throw new BadRequestException('Only Draft journals can be deleted. Posted journals must be reversed.');
    }
    await this.journalModel.deleteOne({ _id: je._id, tenantId }).exec();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'JournalEntry',
      resourceId: je.entryNumber,
      summary: `Deleted draft journal ${je.entryNumber}`,
    });
    return { deleted: true, entryNumber: je.entryNumber };
  }

  @Post('journals/:id/reverse')
  @RequirePermissions('accounting:write')
  async reverseJournal(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid journal id');
    const tenantId = this.requireTenantId(auth);

    const result = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const original = await this.journalModel
        .findOne({ _id: new Types.ObjectId(id), tenantId }, null, sOpts)
        .exec();
      if (!original) throw new NotFoundException('Journal entry not found.');
      if (original.status !== 'Posted') {
        throw new BadRequestException('Only Posted journals can be reversed.');
      }

      const reversalDate = new Date().toISOString().slice(0, 10);
      const periodMeta = await this.ensurePeriodOpen(tenantId, reversalDate, sOpts);
      const reversedLines = original.lines.map((l) => ({
        accountId: l.accountId,
        accountCode: l.accountCode,
        accountName: l.accountName,
        accountType: l.accountType,
        debit: l.credit,
        credit: l.debit,
        description: `Reversal of ${original.entryNumber}`,
      }));

      await this.postJournalLinesToAccounts(tenantId, reversedLines, sOpts);

      original.status = 'Reversed';
      original.reversedBy = auth.name;
      original.reversedAt = new Date();
      await original.save(sOpts);

      const [reversalDoc] = await this.journalModel.create(
        [
          {
            tenantId,
            entryNumber: `REV-${original.entryNumber}`,
            entryDate: reversalDate,
            periodId: periodMeta.periodId,
            periodCode: periodMeta.periodCode,
            referenceType: 'Adjustment',
            referenceNumber: original.entryNumber,
            memo: `Reversal of ${original.entryNumber}: ${original.memo}`,
            lines: reversedLines,
            totalDebit: original.totalCredit,
            totalCredit: original.totalDebit,
            status: 'Posted',
            postedBy: auth.name,
            postedAt: new Date(),
            reversalOfEntryId: String(original._id),
          },
        ],
        sOpts
      );

      return { original: original.toObject(), reversal: reversalDoc.toObject() };
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'REVERSE_JOURNAL',
      resource: 'JournalEntry',
      resourceId: result.original.entryNumber,
      summary: `Reversed journal ${result.original.entryNumber} via ${result.reversal.entryNumber}`,
    });
    return result;
  }

  // =========================================================================
  // INVOICES (AR & AP WITH GL POSTING & SETTLEMENT)
  // =========================================================================

  @Get('invoices')
  @RequirePermissions('accounting:read')
  async listInvoices(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['issueDate', 'dueDate', 'invoiceNumber', 'counterpartyName', 'totalAmount', 'balanceDue', 'status'],
      'issueDate',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId };
    const direction = asCleanString(query.direction, 20);
    if (direction === 'Receivable' || direction === 'Payable') filter.invoiceDirection = direction;
    const status = asCleanString(query.status, 30);
    const todayStr = new Date().toISOString().slice(0, 10);
    if (status && status !== 'All') {
      if (status === 'Overdue') {
        filter.$or = [
          { status: 'Overdue' },
          {
            status: { $in: ['Issued', 'Partially Paid'] },
            dueDate: { $lt: todayStr },
            balanceDue: { $gt: 0 },
          },
        ];
      } else {
        filter.status = status;
      }
    }
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      const searchCond = [{ invoiceNumber: rx }, { counterpartyName: rx }, { sourceReference: rx }];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
        delete filter.$or;
      } else {
        filter.$or = searchCond;
      }
    }
    const [rawItems, total, allInvoices] = await Promise.all([
      this.invoiceModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.invoiceModel.countDocuments(filter).exec(),
      this.invoiceModel.find({ tenantId, status: { $ne: 'Voided' } }).lean().exec(),
    ]);

    const normalizeStatus = <T extends { status: string; dueDate: string; balanceDue: number }>(inv: T) => {
      if (
        (inv.status === 'Issued' || inv.status === 'Partially Paid') &&
        inv.balanceDue > 0 &&
        inv.dueDate < todayStr
      ) {
        return { ...inv, status: 'Overdue' };
      }
      return inv;
    };

    const items = rawItems.map(normalizeStatus);
    const normalizedAll = allInvoices.map(normalizeStatus);

    const receivablesDue = Number(
      normalizedAll
        .filter((i) => i.invoiceDirection === 'Receivable')
        .reduce((s, i) => s + Number(i.balanceDue || 0), 0)
        .toFixed(2)
    );
    const payablesDue = Number(
      normalizedAll
        .filter((i) => i.invoiceDirection === 'Payable')
        .reduce((s, i) => s + Number(i.balanceDue || 0), 0)
        .toFixed(2)
    );
    const overdueCount = normalizedAll.filter((i) => i.status === 'Overdue').length;

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      summary: { receivablesDue, payablesDue, overdueCount, totalCount: normalizedAll.length },
    };
  }

  @Post('invoices')
  @RequirePermissions('accounting:write')
  async createInvoice(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const counterpartyName = asCleanString(body?.counterpartyName, 120);
    if (!counterpartyName) throw new BadRequestException('Counterparty name is required.');
    const direction = body?.invoiceDirection === 'Payable' ? 'Payable' : 'Receivable';
    const issueDate = asCleanString(body?.issueDate, 20) || new Date().toISOString().slice(0, 10);
    const dueDate = asCleanString(body?.dueDate, 20) || issueDate;
    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    if (rawLines.length === 0) throw new BadRequestException('At least one invoice line is required.');

    const parsedLines = rawLines.map((raw) => {
      const r = raw as Record<string, unknown>;
      const qty = Math.max(1, asPositiveNumber(r.qty, 1));
      const unitPrice = asPositiveNumber(r.unitPrice, 0);
      const taxRate = asPositiveNumber(r.taxRate, 13);
      const lineSubtotal = Number((qty * unitPrice).toFixed(2));
      const lineTax = Number(((lineSubtotal * taxRate) / 100).toFixed(2));
      const lineTotal = Number((lineSubtotal + lineTax).toFixed(2));
      return {
        description: asCleanString(r.description, 160) || 'Hospitality Service',
        accountCode: asCleanString(r.accountCode, 20) || (direction === 'Receivable' ? '4100' : '5000'),
        qty,
        unitPrice,
        taxRate,
        lineSubtotal,
        lineTax,
        lineTotal,
      };
    });

    const subtotal = Number(parsedLines.reduce((s, l) => s + l.lineSubtotal, 0).toFixed(2));
    const taxAmount = Number(parsedLines.reduce((s, l) => s + l.lineTax, 0).toFixed(2));
    const totalAmount = Number((subtotal + taxAmount).toFixed(2));
    const prefix = direction === 'Receivable' ? 'INV-AR' : 'INV-AP';
    const invoiceNumber = `${prefix}-${Date.now().toString().slice(-5)}`;

    const created = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const periodMeta = await this.ensurePeriodOpen(tenantId, issueDate, sOpts);

      // Ensure control accounts exist
      const arAccount = await this.accountModel.findOne({ tenantId, code: '1100' }, null, sOpts).exec();
      const apAccount = await this.accountModel.findOne({ tenantId, code: '2010' }, null, sOpts).exec();
      const taxAccount = await this.accountModel.findOne({ tenantId, code: '2200' }, null, sOpts).exec();

      const jeLines: Array<{
        accountCode: string;
        accountName: string;
        debit: number;
        credit: number;
        description: string;
      }> = [];

      if (direction === 'Receivable') {
        const controlCode = arAccount ? '1100' : '1010';
        jeLines.push({
          accountCode: controlCode,
          accountName: arAccount?.name || 'Operating Checking',
          debit: totalAmount,
          credit: 0,
          description: `AR ${invoiceNumber} · ${counterpartyName}`,
        });
        for (const l of parsedLines) {
          jeLines.push({
            accountCode: l.accountCode,
            accountName: l.description,
            debit: 0,
            credit: l.lineSubtotal,
            description: l.description,
          });
        }
        if (taxAmount > 0) {
          jeLines.push({
            accountCode: taxAccount ? '2200' : '2010',
            accountName: taxAccount?.name || 'VAT & Tax Payable',
            debit: 0,
            credit: taxAmount,
            description: `Output VAT on ${invoiceNumber}`,
          });
        }
      } else {
        for (const l of parsedLines) {
          jeLines.push({
            accountCode: l.accountCode,
            accountName: l.description,
            debit: l.lineSubtotal,
            credit: 0,
            description: l.description,
          });
        }
        if (taxAmount > 0) {
          jeLines.push({
            accountCode: taxAccount ? '2200' : '2010',
            accountName: taxAccount?.name || 'VAT Input Credit',
            debit: taxAmount,
            credit: 0,
            description: `Input VAT on ${invoiceNumber}`,
          });
        }
        jeLines.push({
          accountCode: apAccount ? '2010' : '1010',
          accountName: apAccount?.name || 'Accounts Payable',
          debit: 0,
          credit: totalAmount,
          description: `AP ${invoiceNumber} · ${counterpartyName}`,
        });
      }

      await this.postJournalLinesToAccounts(tenantId, jeLines, sOpts);

      const [jeDoc] = await this.journalModel.create(
        [
          {
            tenantId,
            entryNumber: `JE-INV-${Date.now().toString().slice(-5)}`,
            entryDate: issueDate,
            periodId: periodMeta.periodId,
            periodCode: periodMeta.periodCode,
            referenceType: 'Invoice',
            referenceNumber: invoiceNumber,
            memo: `${direction} Invoice ${invoiceNumber} — ${counterpartyName}`,
            lines: jeLines,
            totalDebit: totalAmount,
            totalCredit: totalAmount,
            status: 'Posted',
            postedBy: auth.name,
            postedAt: new Date(),
          },
        ],
        sOpts
      );

      const [invDoc] = await this.invoiceModel.create(
        [
          {
            tenantId,
            invoiceNumber,
            invoiceDirection: direction,
            counterpartyName,
            counterpartyTaxId: asCleanString(body?.counterpartyTaxId, 40),
            counterpartyEmail: asCleanString(body?.counterpartyEmail, 120),
            issueDate,
            dueDate,
            fiscalPeriodCode: periodMeta.periodCode,
            sourceReference: asCleanString(body?.sourceReference, 60),
            lines: parsedLines,
            subtotal,
            taxAmount,
            totalAmount,
            paidAmount: 0,
            balanceDue: totalAmount,
            status: 'Issued',
            irdSynced: direction === 'Receivable',
            journalEntryId: String(jeDoc._id),
            notes: asCleanString(body?.notes, 200),
          },
        ],
        sOpts
      );

      return invDoc.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'AccountingInvoice',
      resourceId: created.invoiceNumber,
      summary: `Issued ${direction} invoice ${created.invoiceNumber} (${totalAmount.toFixed(2)}) for ${counterpartyName}`,
    });
    return created;
  }

  @Post('invoices/:id/payment')
  @RequirePermissions('accounting:write')
  async recordInvoicePayment(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      amount?: number;
      method?: string;
      paymentMethod?: string;
      reference?: string;
      referenceNumber?: string;
      paymentDate?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid invoice id');
    const tenantId = this.requireTenantId(auth);

    const updated = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const inv = await this.invoiceModel
        .findOne({ _id: new Types.ObjectId(id), tenantId }, null, sOpts)
        .exec();
      if (!inv) throw new NotFoundException('Invoice not found.');
      if (inv.status === 'Paid' || inv.status === 'Voided') {
        throw new BadRequestException(`Invoice is already ${inv.status}.`);
      }

      const amount = Math.min(
        inv.balanceDue,
        Math.max(0.01, Number(body?.amount) || inv.balanceDue)
      );
      const payDate = asCleanString(body?.paymentDate, 20) || new Date().toISOString().slice(0, 10);
      const method =
        asCleanString(body?.method ?? body?.paymentMethod, 40) || 'Bank Transfer';
      const ref =
        asCleanString(body?.reference ?? body?.referenceNumber, 60) ||
        `INV-PAY-${Date.now().toString().slice(-5)}`;
      const periodMeta = await this.ensurePeriodOpen(tenantId, payDate, sOpts);

      const arAccount = await this.accountModel.findOne({ tenantId, code: '1100' }, null, sOpts).exec();
      const apAccount = await this.accountModel.findOne({ tenantId, code: '2010' }, null, sOpts).exec();

      const jeLines =
        inv.invoiceDirection === 'Receivable'
          ? [
              {
                accountCode: '1010',
                accountName: 'Operating Checking',
                debit: amount,
                credit: 0,
                description: `Payment ${ref} (${method})`,
              },
              {
                accountCode: arAccount ? '1100' : '4100',
                accountName: arAccount?.name || 'Accounts Receivable',
                debit: 0,
                credit: amount,
                description: `Settle ${inv.invoiceNumber}`,
              },
            ]
          : [
              {
                accountCode: apAccount ? '2010' : '5000',
                accountName: apAccount?.name || 'Supplier Accounts Payable',
                debit: amount,
                credit: 0,
                description: `Settle ${inv.invoiceNumber}`,
              },
              {
                accountCode: '1010',
                accountName: 'Operating Checking',
                debit: 0,
                credit: amount,
                description: `Vendor payment ${ref} (${method})`,
              },
            ];

      await this.postJournalLinesToAccounts(tenantId, jeLines, sOpts);

      await this.journalModel.create(
        [
          {
            tenantId,
            entryNumber: `JE-PAY-${Date.now().toString().slice(-5)}`,
            entryDate: payDate,
            periodId: periodMeta.periodId,
            periodCode: periodMeta.periodCode,
            referenceType: 'Invoice',
            referenceNumber: inv.invoiceNumber,
            memo: `Settlement for ${inv.invoiceNumber} (${inv.counterpartyName})`,
            lines: jeLines,
            totalDebit: amount,
            totalCredit: amount,
            status: 'Posted',
            postedBy: auth.name,
            postedAt: new Date(),
          },
        ],
        sOpts
      );

      inv.paidAmount = Number((inv.paidAmount + amount).toFixed(2));
      inv.balanceDue = Math.max(0, Number((inv.totalAmount - inv.paidAmount).toFixed(2)));
      inv.status = inv.balanceDue <= 0.01 ? 'Paid' : 'Partially Paid';
      await inv.save(sOpts);

      if (inv.invoiceDirection === 'Receivable') {
        await this.paymentModel.create(
          [
            {
              tenantId,
              referenceNumber: ref,
              orderNumber: inv.invoiceNumber,
              amount,
              tipAmount: 0,
              method,
              gateway: 'AR Invoice Settlement',
              status: 'Captured',
            },
          ],
          sOpts
        );
      }

      return inv.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'SETTLE_INVOICE',
      resource: 'AccountingInvoice',
      resourceId: updated.invoiceNumber,
      summary: `Recorded payment on ${updated.invoiceNumber} — status ${updated.status}`,
    });
    return updated;
  }

  @Patch('invoices/:id/void')
  @RequirePermissions('accounting:write')
  async voidInvoice(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid invoice id');
    const tenantId = this.requireTenantId(auth);
    const inv = await this.invoiceModel.findOne({ _id: new Types.ObjectId(id), tenantId }).exec();
    if (!inv) throw new NotFoundException('Invoice not found.');
    if (inv.paidAmount > 0) {
      throw new BadRequestException('Cannot void an invoice with recorded payments.');
    }
    inv.status = 'Voided';
    inv.balanceDue = 0;
    await inv.save();
    return inv.toObject();
  }

  // =========================================================================
  // FISCAL PERIODS
  // =========================================================================

  @Get('periods')
  @RequireAnyPermissions('accounting:read', 'periods:manage')
  async listPeriods(@CurrentUser() auth: AuthenticatedContext) {
    const tenantId = this.requireTenantId(auth);
    const [periods, journals] = await Promise.all([
      this.periodModel.find({ tenantId }).sort({ startDate: -1 }).lean().exec(),
      this.journalModel.find({ tenantId }).lean().exec(),
    ]);

    const items = periods.map((p) => {
      const pJournals = journals.filter(
        (j) => j.periodCode === p.code || (j.entryDate >= p.startDate && j.entryDate <= p.endDate)
      );
      const postedCount = pJournals.filter((j) => j.status === 'Posted').length;
      const draftCount = pJournals.filter((j) => j.status === 'Draft').length;
      const totalVolume = Number(
        pJournals
          .filter((j) => j.status === 'Posted')
          .reduce((s, j) => s + Number(j.totalDebit || 0), 0)
          .toFixed(2)
      );
      return {
        ...p,
        postedCount,
        draftCount,
        totalVolume,
        journalStats: {
          total: pJournals.length,
          posted: postedCount,
          draft: draftCount,
          volume: totalVolume,
        },
      };
    });
    return { items };
  }

  @Post('periods')
  @RequirePermissions('periods:manage')
  async createPeriod(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const code = asCleanString(body?.code, 20);
    const name = asCleanString(body?.name, 80);
    const startDate = asCleanString(body?.startDate, 20);
    const endDate = asCleanString(body?.endDate, 20);
    if (!code || !name || !startDate || !endDate) {
      throw new BadRequestException('Period code, name, startDate, and endDate are required.');
    }
    if (startDate > endDate) {
      throw new BadRequestException('Start date must precede end date.');
    }
    const dup = await this.periodModel.findOne({ tenantId, code }).lean().exec();
    if (dup) throw new BadRequestException(`Fiscal period ${code} already exists.`);

    const created = await this.periodModel.create({
      tenantId,
      code,
      name,
      fiscalYear: asCleanString(body?.fiscalYear, 20) || '2083/84',
      startDate,
      endDate,
      status: 'Open',
      notes: asCleanString(body?.notes, 200),
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'FiscalPeriod',
      resourceId: code,
      summary: `Opened fiscal period ${name} (${code})`,
    });
    return created;
  }

  @Patch('periods/:id/status')
  @RequirePermissions('periods:manage')
  async updatePeriodStatus(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Open' | 'Soft-Closed' | 'Locked'; notes?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid period id');
    const tenantId = this.requireTenantId(auth);
    const nextStatus = body?.status;
    if (!nextStatus || !['Open', 'Soft-Closed', 'Locked'].includes(nextStatus)) {
      throw new BadRequestException('Valid status (Open, Soft-Closed, Locked) is required.');
    }

    const updated = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const period = await this.periodModel
        .findOne({ _id: new Types.ObjectId(id), tenantId }, null, sOpts)
        .exec();
      if (!period) throw new NotFoundException('Fiscal period not found.');

      if (nextStatus === 'Locked') {
        const draftCount = await this.journalModel
          .countDocuments(
            {
              tenantId,
              status: 'Draft',
              $or: [
                { periodCode: period.code },
                { entryDate: { $gte: period.startDate, $lte: period.endDate } },
              ],
            },
            sOpts
          )
          .exec();
        if (draftCount > 0) {
          throw new BadRequestException(
            `Cannot lock period ${period.code}: ${draftCount} Draft journal(s) must be posted or removed first.`
          );
        }
      }

      period.status = nextStatus;
      if (body?.notes !== undefined) period.notes = asCleanString(body.notes, 200);
      if (nextStatus === 'Open') {
        period.closedBy = '';
        period.closedAt = undefined;
      } else {
        period.closedBy = auth.name;
        period.closedAt = new Date();
      }
      await period.save(sOpts);
      return period.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'PERIOD_STATUS',
      resource: 'FiscalPeriod',
      resourceId: updated.code,
      summary: `Changed fiscal period ${updated.name} (${updated.code}) to ${updated.status}`,
    });
    return updated;
  }

  // =========================================================================
  // BANK & GL RECONCILIATION STATEMENTS
  // =========================================================================

  @Get('bank-reconciliations')
  @RequirePermissions('accounting:read')
  async listBankReconciliations(@CurrentUser() auth: AuthenticatedContext) {
    const tenantId = this.requireTenantId(auth);
    const [items, accounts] = await Promise.all([
      this.bankReconModel.find({ tenantId }).sort({ statementDate: -1 }).lean().exec(),
      this.accountModel.find({ tenantId, accountType: 'Asset' }).sort({ code: 1 }).lean().exec(),
    ]);
    return { items, accounts };
  }

  @Post('bank-reconciliations')
  @RequirePermissions('accounting:write')
  async createBankReconciliation(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const accountCode = asCleanString(body?.accountCode, 20) || '1010';
    const account = await this.accountModel.findOne({ tenantId, code: accountCode }).lean().exec();
    if (!account) throw new BadRequestException('Selected asset account not found.');

    const statementDate = asCleanString(body?.statementDate, 20) || new Date().toISOString().slice(0, 10);
    const closingStatementBalance = Number(body?.closingStatementBalance) || account.balance;
    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    const lines = rawLines.map((raw, idx) => {
      const r = raw as Record<string, unknown>;
      return {
        lineId: asCleanString(r.lineId, 40) || `LN-${idx + 1}-${Date.now().toString().slice(-3)}`,
        txDate: asCleanString(r.txDate, 20) || statementDate,
        description: asCleanString(r.description, 160) || 'Statement transaction',
        reference: asCleanString(r.reference, 60),
        amount: asPositiveNumber(r.amount, 0),
        type: r.type === 'Withdrawal' ? ('Withdrawal' as const) : ('Deposit' as const),
        matchedJournalNumber: asCleanString(r.matchedJournalNumber, 40),
        isCleared: Boolean(r.isCleared),
      };
    });

    const clearedNet = lines
      .filter((l) => l.isCleared)
      .reduce((s, l) => s + (l.type === 'Deposit' ? l.amount : -l.amount), 0);
    const clearedBalance = Number(((account.balance || 0) + clearedNet).toFixed(2));
    const difference = Number((closingStatementBalance - clearedBalance).toFixed(2));

    return this.bankReconModel.create({
      tenantId,
      statementNumber: `BR-${Date.now().toString().slice(-5)}`,
      accountId: String(account._id),
      accountCode: account.code,
      accountName: account.name,
      statementDate,
      statementPeriod: asCleanString(body?.statementPeriod, 40) || statementDate.slice(0, 7),
      openingBookBalance: Number(account.balance || 0),
      closingStatementBalance,
      clearedBalance,
      difference,
      lines,
      status: 'In Progress',
    });
  }

  @Post('bank-reconciliations/:id/toggle-line')
  @RequirePermissions('accounting:write')
  async toggleStatementLine(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { lineId: string; matchedJournalNumber?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid statement id');
    const tenantId = this.requireTenantId(auth);
    const stmt = await this.bankReconModel
      .findOne({ _id: new Types.ObjectId(id), tenantId })
      .exec();
    if (!stmt) throw new NotFoundException('Bank reconciliation statement not found.');
    if (stmt.status === 'Reconciled') {
      throw new BadRequestException('Statement is already finalized.');
    }

    let found = false;
    stmt.lines = stmt.lines.map((line) => {
      if (line.lineId !== body.lineId) return line;
      found = true;
      return {
        ...line,
        isCleared: !line.isCleared,
        matchedJournalNumber:
          body.matchedJournalNumber !== undefined
            ? asCleanString(body.matchedJournalNumber, 40)
            : line.matchedJournalNumber,
      };
    });
    if (!found) throw new NotFoundException('Statement line not found.');

    const clearedNet = stmt.lines
      .filter((l) => l.isCleared)
      .reduce((s, l) => s + (l.type === 'Deposit' ? l.amount : -l.amount), 0);
    stmt.clearedBalance = Number((stmt.openingBookBalance + clearedNet).toFixed(2));
    stmt.difference = Number((stmt.closingStatementBalance - stmt.clearedBalance).toFixed(2));
    await stmt.save();
    return stmt.toObject();
  }

  @Post('bank-reconciliations/:id/finalize')
  @RequirePermissions('accounting:write')
  async finalizeBankReconciliation(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { postAdjustment?: boolean; createAdjustment?: boolean }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid statement id');
    const tenantId = this.requireTenantId(auth);
    const shouldPostAdjustment = Boolean(body?.postAdjustment ?? body?.createAdjustment);

    const finalized = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const stmt = await this.bankReconModel
        .findOne({ _id: new Types.ObjectId(id), tenantId }, null, sOpts)
        .exec();
      if (!stmt) throw new NotFoundException('Statement not found.');
      if (stmt.status === 'Reconciled') {
        throw new BadRequestException('Statement is already reconciled.');
      }

      if (Math.abs(stmt.difference) >= 0.01) {
        if (!shouldPostAdjustment) {
          throw new BadRequestException(
            `Statement still has an unreconciled difference of ${stmt.difference.toFixed(2)}. Clear matching lines or post a balancing adjustment.`
          );
        }
        const periodMeta = await this.ensurePeriodOpen(tenantId, stmt.statementDate, sOpts);
        const absDiff = Math.abs(stmt.difference);
        const adjLines =
          stmt.difference > 0
            ? [
                {
                  accountCode: stmt.accountCode,
                  accountName: stmt.accountName,
                  debit: absDiff,
                  credit: 0,
                  description: `Bank reconciliation adjustment ${stmt.statementNumber}`,
                },
                {
                  accountCode: '4100',
                  accountName: 'Miscellaneous Bank Credit',
                  debit: 0,
                  credit: absDiff,
                  description: `Reconciling adjustment ${stmt.statementNumber}`,
                },
              ]
            : [
                {
                  accountCode: '5000',
                  accountName: 'Bank Fees & Variance',
                  debit: absDiff,
                  credit: 0,
                  description: `Bank reconciliation variance ${stmt.statementNumber}`,
                },
                {
                  accountCode: stmt.accountCode,
                  accountName: stmt.accountName,
                  debit: 0,
                  credit: absDiff,
                  description: `Bank reconciliation adjustment ${stmt.statementNumber}`,
                },
              ];

        await this.postJournalLinesToAccounts(tenantId, adjLines, sOpts);
        await this.journalModel.create(
          [
            {
              tenantId,
              entryNumber: `JE-REC-${Date.now().toString().slice(-5)}`,
              entryDate: stmt.statementDate,
              periodId: periodMeta.periodId,
              periodCode: periodMeta.periodCode,
              referenceType: 'Reconciliation',
              referenceNumber: stmt.statementNumber,
              memo: `Bank reconciliation balancing entry (${stmt.statementNumber})`,
              lines: adjLines,
              totalDebit: absDiff,
              totalCredit: absDiff,
              status: 'Posted',
              postedBy: auth.name,
              postedAt: new Date(),
            },
          ],
          sOpts
        );
        stmt.clearedBalance = stmt.closingStatementBalance;
        stmt.difference = 0;
      }

      stmt.status = 'Reconciled';
      stmt.reconciledBy = auth.name;
      stmt.reconciledAt = new Date();
      await stmt.save(sOpts);
      return stmt.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'RECONCILE',
      resource: 'BankReconciliationStatement',
      resourceId: finalized.statementNumber,
      summary: `Finalized bank reconciliation ${finalized.statementNumber} for ${finalized.accountCode}`,
    });
    return finalized;
  }

  // =========================================================================
  // TAXES & VAT RETURNS
  // =========================================================================

  @Get('taxes')
  @RequireAnyPermissions('accounting:read', 'taxes:manage')
  async getTaxCenter(@CurrentUser() auth: AuthenticatedContext) {
    const tenantId = this.requireTenantId(auth);
    const [taxCodes, filings, orders, invoices, purchaseOrders, supplierInvoices] =
      await Promise.all([
        this.taxCategoryModel.find({ tenantId }).sort({ rate: -1 }).lean().exec(),
        this.taxFilingModel.find({ tenantId }).sort({ periodCode: -1 }).lean().exec(),
        this.orderModel
          .find({ tenantId, orderStatus: { $nin: ['Cancelled', 'Refunded'] } })
          .lean()
          .exec(),
        this.invoiceModel.find({ tenantId, status: { $ne: 'Voided' } }).lean().exec(),
        this.poModel.find({ tenantId, status: { $ne: 'Cancelled' } }).lean().exec(),
        this.supInvoiceModel.find({ tenantId }).lean().exec(),
      ]);

    const posTaxableSales = orders.reduce((s, o) => s + Number(o.taxableAmount || o.subtotal || 0), 0);
    const posOutputVat = orders.reduce((s, o) => s + Number(o.taxAmount || 0), 0);
    const arInvoices = invoices.filter((i) => i.invoiceDirection === 'Receivable');
    const apInvoices = invoices.filter((i) => i.invoiceDirection === 'Payable');

    const arTaxableSales = arInvoices.reduce((s, i) => s + Number(i.subtotal || 0), 0);
    const arOutputVat = arInvoices.reduce((s, i) => s + Number(i.taxAmount || 0), 0);

    const apTaxablePurchases =
      apInvoices.reduce((s, i) => s + Number(i.subtotal || 0), 0) +
      supplierInvoices.reduce((s, i) => s + Number(i.subtotal || 0), 0) +
      purchaseOrders.reduce((s, p) => s + Number(p.subtotal || 0), 0);
    const inputVatCredit =
      apInvoices.reduce((s, i) => s + Number(i.taxAmount || 0), 0) +
      supplierInvoices.reduce((s, i) => s + Number(i.taxAmount || 0), 0) +
      purchaseOrders.reduce((s, p) => s + Number(p.taxAmount || 0), 0);

    const totalOutputVat = Number((posOutputVat + arOutputVat).toFixed(2));
    const totalInputVat = Number(inputVatCredit.toFixed(2));
    const netVatLiability = Number((totalOutputVat - totalInputVat).toFixed(2));

    const mappedCodes = taxCodes.map((t) => ({
      ...t,
      ratePercent: t.rate,
      inclusive: t.isInclusive,
    }));

    return {
      summary: {
        taxableSales: Number((posTaxableSales + arTaxableSales).toFixed(2)),
        outputVat: totalOutputVat,
        taxablePurchases: Number(apTaxablePurchases.toFixed(2)),
        inputVat: totalInputVat,
        netVatLiability,
        activeTaxRulesCount: taxCodes.filter((t) => t.isActive).length,
        filedReturnsCount: filings.filter((f) => f.status !== 'Draft').length,
      },
      liveSummary: {
        posTaxableSales: Number(posTaxableSales.toFixed(2)),
        posOutputVat: Number(posOutputVat.toFixed(2)),
        arInvoiceOutputVat: Number(arOutputVat.toFixed(2)),
        totalOutputVat,
        totalInputVat,
        estimatedNetPayable: netVatLiability,
      },
      taxCodes: mappedCodes,
      codes: mappedCodes,
      filings,
    };
  }

  @Post('taxes/codes')
  @RequirePermissions('taxes:manage')
  async createTaxCode(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const name = asCleanString(body?.name, 80);
    const code = asCleanString(body?.code, 30).toUpperCase();
    if (!name || !code) throw new BadRequestException('Tax code and name are required.');
    const dup = await this.taxCategoryModel.findOne({ tenantId, code }).lean().exec();
    if (dup) throw new BadRequestException(`Tax code ${code} already exists.`);
    const allowedTypes = ['VAT', 'Sales Tax', 'Service Charge', 'Excise', 'Exempt'] as const;
    const taxType = allowedTypes.includes(body?.taxType as (typeof allowedTypes)[number])
      ? (body.taxType as (typeof allowedTypes)[number])
      : 'VAT';
    const isDefault = Boolean(body?.isDefault);
    if (isDefault) {
      await this.taxCategoryModel.updateMany({ tenantId }, { $set: { isDefault: false } }).exec();
    }
    return this.taxCategoryModel.create({
      tenantId,
      name,
      code,
      rate: asPositiveNumber(body?.ratePercent ?? body?.rate, 13),
      taxType,
      isInclusive: Boolean(body?.inclusive ?? body?.isInclusive),
      isDefault,
      irdTaxCode: asCleanString(body?.irdTaxCode, 30) || code,
      isActive: true,
    });
  }

  @Patch('taxes/codes/:id')
  @RequirePermissions('taxes:manage')
  async updateTaxCode(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      isActive?: boolean;
      rate?: number;
      ratePercent?: number;
      name?: string;
      taxType?: string;
      isInclusive?: boolean;
      inclusive?: boolean;
      isDefault?: boolean;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tax code id');
    const tenantId = this.requireTenantId(auth);
    const setFields: Record<string, unknown> = {};
    if (body.isActive !== undefined) setFields.isActive = Boolean(body.isActive);
    const rawRate = body.ratePercent ?? body.rate;
    if (rawRate !== undefined) setFields.rate = asPositiveNumber(rawRate, 13);
    if (body.name !== undefined) {
      const cleanName = asCleanString(body.name, 80);
      if (!cleanName) throw new BadRequestException('Tax name cannot be empty.');
      setFields.name = cleanName;
    }
    const allowedTypes = ['VAT', 'Sales Tax', 'Service Charge', 'Excise', 'Exempt'] as const;
    if (body.taxType !== undefined && allowedTypes.includes(body.taxType as (typeof allowedTypes)[number])) {
      setFields.taxType = body.taxType;
    }
    if (body.isInclusive !== undefined || body.inclusive !== undefined) {
      setFields.isInclusive = Boolean(body.inclusive ?? body.isInclusive);
    }
    if (body.isDefault !== undefined) {
      setFields.isDefault = Boolean(body.isDefault);
      if (setFields.isDefault) {
        await this.taxCategoryModel
          .updateMany({ tenantId, _id: { $ne: new Types.ObjectId(id) } }, { $set: { isDefault: false } })
          .exec();
      }
    }
    const updated = await this.taxCategoryModel
      .findOneAndUpdate({ _id: new Types.ObjectId(id), tenantId }, { $set: setFields }, { returnDocument: 'after' })
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Tax code not found.');
    return {
      ...updated,
      ratePercent: updated.rate,
      inclusive: updated.isInclusive,
    };
  }

  @Post('taxes/filings')
  @RequirePermissions('taxes:manage')
  async createTaxFiling(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = this.requireTenantId(auth);
    const periodCode = asCleanString(body?.periodCode, 30);
    if (!periodCode) throw new BadRequestException('Period code is required.');

    const periodDoc = await this.periodModel.findOne({ tenantId, code: periodCode }).lean().exec();
    const startStr = periodDoc?.startDate || (/^\d{4}-\d{2}$/.test(periodCode) ? `${periodCode}-01` : '');
    const endStr = periodDoc?.endDate || (/^\d{4}-\d{2}$/.test(periodCode) ? `${periodCode}-31` : '');

    const hasExplicitValues =
      body?.taxableSales !== undefined ||
      body?.outputVat !== undefined ||
      body?.taxablePurchases !== undefined ||
      body?.inputVat !== undefined;

    let taxableSales = asPositiveNumber(body?.taxableSales, 0);
    let outputVat = asPositiveNumber(body?.outputVat, 0);
    let taxablePurchases = asPositiveNumber(body?.taxablePurchases, 0);
    let inputVat = asPositiveNumber(body?.inputVat, 0);

    if (!hasExplicitValues) {
      const [orders, invoices, purchaseOrders, supplierInvoices] = await Promise.all([
        this.orderModel
          .find({ tenantId, orderStatus: { $nin: ['Cancelled', 'Refunded'] } })
          .lean()
          .exec(),
        this.invoiceModel.find({ tenantId, status: { $ne: 'Voided' } }).lean().exec(),
        this.poModel.find({ tenantId, status: { $ne: 'Cancelled' } }).lean().exec(),
        this.supInvoiceModel.find({ tenantId }).lean().exec(),
      ]);

      const inDateRange = (dateStr?: string, createdAt?: Date): boolean => {
        if (!startStr || !endStr) return true;
        const d = dateStr || (createdAt ? new Date(createdAt).toISOString().slice(0, 10) : '');
        if (!d) return false;
        return d >= startStr && d <= endStr;
      };

      const periodOrders = orders.filter((o) => inDateRange(undefined, (o as { createdAt?: Date }).createdAt));
      const periodAr = invoices.filter(
        (i) =>
          i.invoiceDirection === 'Receivable' &&
          (i.fiscalPeriodCode === periodCode || (!i.fiscalPeriodCode && inDateRange(i.issueDate)))
      );
      const periodAp = invoices.filter(
        (i) =>
          i.invoiceDirection === 'Payable' &&
          (i.fiscalPeriodCode === periodCode || (!i.fiscalPeriodCode && inDateRange(i.issueDate)))
      );
      const periodPos = purchaseOrders.filter((p) =>
        inDateRange(undefined, (p as { createdAt?: Date }).createdAt)
      );
      const periodSupInv = supplierInvoices.filter((s) =>
        inDateRange((s as { invoiceDate?: string }).invoiceDate, (s as { createdAt?: Date }).createdAt)
      );

      taxableSales = Number(
        (
          periodOrders.reduce((s, o) => s + Number(o.taxableAmount || o.subtotal || 0), 0) +
          periodAr.reduce((s, i) => s + Number(i.subtotal || 0), 0)
        ).toFixed(2)
      );
      outputVat = Number(
        (
          periodOrders.reduce((s, o) => s + Number(o.taxAmount || 0), 0) +
          periodAr.reduce((s, i) => s + Number(i.taxAmount || 0), 0)
        ).toFixed(2)
      );
      taxablePurchases = Number(
        (
          periodAp.reduce((s, i) => s + Number(i.subtotal || 0), 0) +
          periodSupInv.reduce((s, i) => s + Number(i.subtotal || 0), 0) +
          periodPos.reduce((s, p) => s + Number(p.subtotal || 0), 0)
        ).toFixed(2)
      );
      inputVat = Number(
        (
          periodAp.reduce((s, i) => s + Number(i.taxAmount || 0), 0) +
          periodSupInv.reduce((s, i) => s + Number(i.taxAmount || 0), 0) +
          periodPos.reduce((s, p) => s + Number(p.taxAmount || 0), 0)
        ).toFixed(2)
      );
    }

    const adjustments = Number(body?.adjustments) || 0;
    const netTaxPayable = Number((outputVat - inputVat + adjustments).toFixed(2));

    const created = await this.taxFilingModel.create({
      tenantId,
      filingNumber: `VAT-${periodCode}-${Date.now().toString().slice(-3)}`,
      periodCode,
      taxAuthority: asCleanString(body?.taxAuthority, 80) || 'IRD VAT Return',
      taxableSales,
      outputVat,
      taxablePurchases,
      inputVat,
      adjustments,
      netTaxPayable,
      status: 'Draft',
      notes: asCleanString(body?.notes, 200),
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'TaxFiling',
      resourceId: created.filingNumber,
      summary: `Prepared VAT return ${created.filingNumber} for ${periodCode} (Net payable: ${netTaxPayable.toFixed(2)})`,
    });
    return created;
  }

  @Patch('taxes/filings/:id/status')
  @RequirePermissions('taxes:manage')
  async advanceTaxFiling(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status: 'Filed' | 'Paid'; paymentRef?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tax filing id');
    const tenantId = this.requireTenantId(auth);
    if (body?.status !== 'Filed' && body?.status !== 'Paid') {
      throw new BadRequestException('Target status must be Filed or Paid.');
    }

    const updated = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const filing = await this.taxFilingModel
        .findOne({ _id: new Types.ObjectId(id), tenantId }, null, sOpts)
        .exec();
      if (!filing) throw new NotFoundException('Tax filing not found.');

      if (body.status === 'Paid' && filing.status !== 'Paid' && filing.netTaxPayable > 0) {
        const today = new Date().toISOString().slice(0, 10);
        const periodMeta = await this.ensurePeriodOpen(tenantId, today, sOpts);
        const taxAccount = await this.accountModel.findOne({ tenantId, code: '2200' }, null, sOpts).exec();
        const jeLines = [
          {
            accountCode: taxAccount ? '2200' : '2010',
            accountName: taxAccount?.name || 'VAT & Tax Payable',
            debit: filing.netTaxPayable,
            credit: 0,
            description: `Remit ${filing.filingNumber}`,
          },
          {
            accountCode: '1010',
            accountName: 'Operating Checking',
            debit: 0,
            credit: filing.netTaxPayable,
            description: `Tax remittance ${filing.periodCode}`,
          },
        ];
        await this.postJournalLinesToAccounts(tenantId, jeLines, sOpts);
        await this.journalModel.create(
          [
            {
              tenantId,
              entryNumber: `JE-TAX-${Date.now().toString().slice(-5)}`,
              entryDate: today,
              periodId: periodMeta.periodId,
              periodCode: periodMeta.periodCode,
              referenceType: 'Tax',
              referenceNumber: filing.filingNumber,
              memo: `Tax return remittance ${filing.filingNumber} (${filing.periodCode})`,
              lines: jeLines,
              totalDebit: filing.netTaxPayable,
              totalCredit: filing.netTaxPayable,
              status: 'Posted',
              postedBy: auth.name,
              postedAt: new Date(),
            },
          ],
          sOpts
        );
      }

      filing.status = body.status;
      filing.filedBy = auth.name;
      filing.filedAt = new Date();
      if (body.paymentRef) filing.paymentRef = asCleanString(body.paymentRef, 80);
      await filing.save(sOpts);
      return filing.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'TAX_FILING',
      resource: 'TaxFiling',
      resourceId: updated.filingNumber,
      summary: `Marked tax return ${updated.filingNumber} as ${updated.status}`,
    });
    return updated;
  }
}
