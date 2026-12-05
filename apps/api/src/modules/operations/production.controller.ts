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
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  AuthGuard,
  type AuthenticatedContext,
  CurrentUser,
  RequirePermissions,
} from '../../common/auth.guard.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  parsePaginationAndSort,
} from '../../common/security.ts';
import {
  InventoryItem,
  InventoryLedgerEntry,
  MenuItem,
  ProductionBatch,
  ProductionPlan,
  ProductionRecipe,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/operations/production')
@UseGuards(AuthGuard)
export class ProductionController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(ProductionBatch.name))
    private readonly batchModel: Model<ProductionBatch>,
    @Inject(getModelToken(ProductionRecipe.name))
    private readonly recipeModel: Model<ProductionRecipe>,
    @Inject(getModelToken(ProductionPlan.name)) private readonly planModel: Model<ProductionPlan>,
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(InventoryLedgerEntry.name))
    private readonly ledgerModel: Model<InventoryLedgerEntry>,
    @Inject(getModelToken(MenuItem.name)) private readonly menuModel: Model<MenuItem>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown): Record<string, unknown> {
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(queryBranchId, 64);
    return bId && Types.ObjectId.isValid(bId) ? { branchId: new Types.ObjectId(bId) } : {};
  }

  @Get('dashboard')
  @RequirePermissions('production:read')
  async getDashboard(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') branchId?: string
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth, branchId);
    const [batches, recipes, plans] = await Promise.all([
      this.batchModel.find({ tenantId: tenantObj, ...branchMatch }).sort({ createdAt: -1 }).lean().exec(),
      this.recipeModel.find({ tenantId: tenantObj }).lean().exec(),
      this.planModel.find({ tenantId: tenantObj, ...branchMatch }).sort({ planDate: -1 }).lean().exec(),
    ]);

    const totalPlannedQty = batches.reduce((s, b) => s + (b.plannedQty || 0), 0);
    const totalProducedQty = batches.reduce((s, b) => s + (b.producedQty || 0), 0);
    const totalWasteQty = batches.reduce((s, b) => s + (b.wasteQty || 0), 0);
    const completedBatches = batches.filter(b => b.status === 'Completed');
    const completedPlanned = completedBatches.reduce((s, b) => s + (b.plannedQty || 0), 0);
    const completedProduced = completedBatches.reduce((s, b) => s + (b.producedQty || 0), 0);
    const yieldPct =
      completedPlanned > 0
        ? Number(((completedProduced / completedPlanned) * 100).toFixed(1))
        : 100;
    const wastePct =
      totalProducedQty + totalWasteQty > 0
        ? Number(((totalWasteQty / (totalProducedQty + totalWasteQty)) * 100).toFixed(1))
        : 0;

    const deptMap = new Map<
      string,
      {
        department: string;
        batches: number;
        plannedQty: number;
        producedQty: number;
        wasteQty: number;
      }
    >();
    for (const b of batches) {
      const dept = b.department || 'General Prep';
      const entry = deptMap.get(dept) ?? {
        department: dept,
        batches: 0,
        plannedQty: 0,
        producedQty: 0,
        wasteQty: 0,
      };
      entry.batches += 1;
      entry.plannedQty += b.plannedQty || 0;
      entry.producedQty += b.producedQty || 0;
      entry.wasteQty += b.wasteQty || 0;
      deptMap.set(dept, entry);
    }

    return {
      summary: {
        totalBatches: batches.length,
        plannedCount: batches.filter(b => b.status === 'Planned').length,
        inProgressCount: batches.filter(b => b.status === 'In Progress').length,
        completedCount: completedBatches.length,
        totalPlannedQty,
        totalProducedQty,
        totalWasteQty,
        yieldPct,
        wastePct,
        activeRecipes: recipes.filter(r => r.isActive).length,
        activePlans: plans.filter(p => p.status !== 'Completed').length,
      },
      departmentBreakdown: Array.from(deptMap.values()),
      recentBatches: batches.slice(0, 6),
      upcomingPlans: plans.slice(0, 4),
    };
  }

  // --- RECIPES (BILL OF MATERIALS) ---
  @Get('recipes')
  @RequirePermissions('production:read')
  async listRecipes(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'recipeCode',
        'outputItemName',
        'department',
        'yieldQty',
        'prepTimeMinutes',
        'isActive',
        'createdAt',
      ],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { recipeCode: rx }, { outputItemName: rx }, { department: rx }];
    }
    const [items, total] = await Promise.all([
      this.recipeModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.recipeModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('recipes')
  @RequirePermissions('production:write')
  async createRecipe(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    const outputItemName = asCleanString(body?.outputItemName, 100) || name;
    if (!name) throw new BadRequestException('Recipe name is required.');

    const rawIngredients = Array.isArray(body?.ingredients) ? body.ingredients : [];
    const ingredients = rawIngredients.map(raw => {
      const r = raw as Record<string, unknown>;
      return {
        inventoryItemId: asCleanString(r.inventoryItemId, 64),
        itemName: asCleanString(r.itemName, 100),
        sku: asCleanString(r.sku, 40),
        qty: Math.max(0.01, asPositiveNumber(r.qty, 1)),
        unit: asCleanString(r.unit, 20) || 'kg',
        unitCost: asPositiveNumber(r.unitCost, 0),
      };
    });

    return this.recipeModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      recipeCode: asCleanString(body?.recipeCode, 30) || `RCP-${Date.now().toString().slice(-5)}`,
      name,
      outputItemId: asCleanString(body?.outputItemId, 64),
      outputItemName,
      department: asCleanString(body?.department, 60) || 'Bakery & Pastry Lab',
      yieldQty: Math.max(1, asPositiveNumber(body?.yieldQty, 12)),
      yieldUnit: asCleanString(body?.yieldUnit, 20) || 'units',
      prepTimeMinutes: Math.max(1, asPositiveNumber(body?.prepTimeMinutes, 45)),
      laborCostPerBatch: asPositiveNumber(body?.laborCostPerBatch, 15),
      overheadCostPerBatch: asPositiveNumber(body?.overheadCostPerBatch, 5),
      ingredients,
      instructions: asCleanString(body?.instructions, 600),
      isActive: body?.isActive !== false,
    });
  }

  @Patch('recipes/:id')
  @RequirePermissions('production:write')
  async updateRecipe(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid recipe id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 100);
    if (body.outputItemName !== undefined)
      update.outputItemName = asCleanString(body.outputItemName, 100);
    if (body.department !== undefined) update.department = asCleanString(body.department, 60);
    if (body.yieldQty !== undefined)
      update.yieldQty = Math.max(1, asPositiveNumber(body.yieldQty, 12));
    if (body.yieldUnit !== undefined) update.yieldUnit = asCleanString(body.yieldUnit, 20);
    if (body.prepTimeMinutes !== undefined)
      update.prepTimeMinutes = Math.max(1, asPositiveNumber(body.prepTimeMinutes, 45));
    if (body.laborCostPerBatch !== undefined)
      update.laborCostPerBatch = asPositiveNumber(body.laborCostPerBatch, 0);
    if (body.overheadCostPerBatch !== undefined)
      update.overheadCostPerBatch = asPositiveNumber(body.overheadCostPerBatch, 0);
    if (body.instructions !== undefined)
      update.instructions = asCleanString(body.instructions, 600);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.ingredients)) {
      update.ingredients = body.ingredients.map(raw => {
        const r = raw as Record<string, unknown>;
        return {
          inventoryItemId: asCleanString(r.inventoryItemId, 64),
          itemName: asCleanString(r.itemName, 100),
          sku: asCleanString(r.sku, 40),
          qty: Math.max(0.01, asPositiveNumber(r.qty, 1)),
          unit: asCleanString(r.unit, 20) || 'kg',
          unitCost: asPositiveNumber(r.unitCost, 0),
        };
      });
    }
    return this.recipeModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('recipes/:id')
  @RequirePermissions('production:write')
  async deleteRecipe(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid recipe id');
    await this.recipeModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- PRODUCTION PLANS ---
  @Get('plans')
  @RequirePermissions('production:read')
  async listPlans(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'planDate',
      'planCode',
      'title',
      'shift',
      'department',
      'assignedLead',
      'priority',
      'status',
      'createdAt',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ planCode: rx }, { title: rx }, { department: rx }, { assignedLead: rx }];
    }
    const [items, total] = await Promise.all([
      this.planModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.planModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('plans')
  @RequirePermissions('production:write')
  async createPlan(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const title = asCleanString(body?.title, 120);
    if (!title) throw new BadRequestException('Plan title is required.');
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const items = rawItems.map(raw => {
      const r = raw as Record<string, unknown>;
      return {
        recipeId: asCleanString(r.recipeId, 64),
        recipeCode: asCleanString(r.recipeCode, 30),
        productName: asCleanString(r.productName, 100),
        targetBatches: Math.max(1, asPositiveNumber(r.targetBatches, 1)),
        targetQty: Math.max(1, asPositiveNumber(r.targetQty, 12)),
        unit: asCleanString(r.unit, 20) || 'units',
      };
    });
    const resolvedBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? new Types.ObjectId(auth.enforcedBranchId)
        : body?.branchId && Types.ObjectId.isValid(String(body.branchId))
          ? new Types.ObjectId(String(body.branchId))
          : auth.branchId && Types.ObjectId.isValid(auth.branchId)
            ? new Types.ObjectId(auth.branchId)
            : undefined;
    return this.planModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: resolvedBranchId,
      planCode: asCleanString(body?.planCode, 30) || `PLN-${Date.now().toString().slice(-5)}`,
      title,
      planDate: asCleanString(body?.planDate, 20) || new Date().toISOString().slice(0, 10),
      shift: body?.shift === 'Afternoon' || body?.shift === 'Night' ? body.shift : 'Morning',
      department: asCleanString(body?.department, 60) || 'Bakery & Pastry Lab',
      assignedLead: asCleanString(body?.assignedLead, 80) || auth.name,
      items,
      priority: body?.priority === 'High' ? 'High' : 'Normal',
      notes: asCleanString(body?.notes, 240),
      status: 'Scheduled',
    });
  }

  @Patch('plans/:id')
  @RequirePermissions('production:write')
  async updatePlan(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Draft' | 'Scheduled' | 'In Execution' | 'Completed' }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid plan id');
    return this.planModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(auth.activeTenantId),
          ...this.branchScope(auth),
        },
        { $set: { ...(body.status ? { status: body.status } : {}) } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Post('plans/:id/generate-batches')
  @RequirePermissions('production:write')
  async generateBatchesFromPlan(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid plan id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    return runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const plan = await this.planModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          null,
          sOpts
        )
        .exec();
      if (!plan) throw new NotFoundException('Production plan not found.');

      const batchDocs = [];
      for (let idx = 0; idx < plan.items.length; idx++) {
        const line = plan.items[idx]!;
        const recipe =
          line.recipeId && Types.ObjectId.isValid(line.recipeId)
            ? await this.recipeModel.findById(line.recipeId, null, sOpts).lean().exec()
            : null;
        const ingCost = recipe
          ? recipe.ingredients.reduce((s, ing) => s + ing.qty * ing.unitCost, 0) +
            (recipe.laborCostPerBatch || 0) +
            (recipe.overheadCostPerBatch || 0)
          : 0;

        batchDocs.push({
          tenantId: tenantObj,
          branchId: plan.branchId,
          batchCode: `BCH-${plan.planCode.replace('PLN-', '')}-${idx + 1}`,
          productName: line.productName,
          department: plan.department,
          plannedQty: line.targetQty,
          producedQty: 0,
          wasteQty: 0,
          unit: line.unit || 'units',
          leadChef: plan.assignedLead || auth.name,
          status: 'Planned',
          recipeId: line.recipeId,
          recipeCode: line.recipeCode,
          planId: String(plan._id),
          batchCost: Number((ingCost * line.targetBatches).toFixed(2)),
          notes: `Generated from ${plan.planCode}`,
        });
      }

      const createdBatches = batchDocs.length > 0 ? await this.batchModel.insertMany(batchDocs, sOpts) : [];
      plan.status = 'In Execution';
      await plan.save(sOpts);
      return { plan: plan.toObject(), generatedBatches: createdBatches };
    });
  }

  // --- PRODUCTION SIMULATOR ---
  @Post('simulate')
  @RequirePermissions('production:write')
  async simulateProduction(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { scenarios?: Array<{ recipeId?: string; batchMultiplier?: number }> }
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const scenarios = Array.isArray(body?.scenarios) ? body.scenarios : [];
    if (scenarios.length === 0) {
      throw new BadRequestException('Select at least one recipe scenario to simulate.');
    }

    const [recipes, inventory, menuItems] = await Promise.all([
      this.recipeModel.find({ tenantId: tenantObj }).lean().exec(),
      this.invModel.find({ tenantId: tenantObj }).lean().exec(),
      this.menuModel.find({ tenantId: tenantObj }).lean().exec(),
    ]);

    const recipeMap = new Map(recipes.map(r => [String(r._id), r]));
    const invMap = new Map(inventory.map(i => [String(i._id), i]));
    const invBySku = new Map(inventory.map(i => [i.sku, i]));
    const menuMap = new Map(menuItems.map(m => [String(m._id), m]));

    const ingredientReqMap = new Map<
      string,
      {
        inventoryItemId: string;
        itemName: string;
        sku: string;
        unit: string;
        requiredQty: number;
        availableStock: number;
        unitCost: number;
        totalCost: number;
        shortageQty: number;
        status: 'Sufficient' | 'Low Margin' | 'Shortage';
      }
    >();

    let totalMaterialCost = 0;
    let totalLaborCost = 0;
    let totalOverheadCost = 0;
    let totalPrepMinutes = 0;
    let totalOutputValue = 0;
    const recipeBreakdown = [];

    for (const sc of scenarios) {
      const rId = asCleanString(sc.recipeId, 64);
      const mult = Math.max(0.5, Number(sc.batchMultiplier) || 1);
      const recipe = recipeMap.get(rId);
      if (!recipe) continue;

      const outputQty = Number((recipe.yieldQty * mult).toFixed(2));
      const labor = Number(((recipe.laborCostPerBatch || 0) * mult).toFixed(2));
      const overhead = Number(((recipe.overheadCostPerBatch || 0) * mult).toFixed(2));
      let recipeMatCost = 0;

      for (const ing of recipe.ingredients) {
        const invDoc = invMap.get(ing.inventoryItemId) ?? invBySku.get(ing.sku);
        const key = invDoc ? String(invDoc._id) : `${ing.sku || ing.itemName}`;
        const needed = Number((ing.qty * mult).toFixed(3));
        const unitCost = invDoc?.unitCost ?? ing.unitCost ?? 0;
        recipeMatCost += needed * unitCost;

        const existing = ingredientReqMap.get(key) ?? {
          inventoryItemId: invDoc ? String(invDoc._id) : ing.inventoryItemId,
          itemName: invDoc?.name ?? ing.itemName,
          sku: invDoc?.sku ?? ing.sku,
          unit: invDoc?.unit ?? ing.unit,
          requiredQty: 0,
          availableStock: invDoc
            ? Math.max(0, (invDoc.currentStock || 0) - (invDoc.reservedQty || 0))
            : 0,
          unitCost,
          totalCost: 0,
          shortageQty: 0,
          status: 'Sufficient' as const,
        };
        existing.requiredQty = Number((existing.requiredQty + needed).toFixed(3));
        existing.totalCost = Number((existing.requiredQty * existing.unitCost).toFixed(2));
        existing.shortageQty = Number(
          Math.max(0, existing.requiredQty - existing.availableStock).toFixed(3)
        );
        existing.status =
          existing.shortageQty > 0
            ? 'Shortage'
            : existing.availableStock - existing.requiredQty < existing.requiredQty * 0.25
              ? 'Low Margin'
              : 'Sufficient';
        ingredientReqMap.set(key, existing);
      }

      const totalBatchCost = Number((recipeMatCost + labor + overhead).toFixed(2));
      const unitCost = outputQty > 0 ? Number((totalBatchCost / outputQty).toFixed(2)) : 0;
      const linkedMenu = recipe.outputItemId ? menuMap.get(recipe.outputItemId) : undefined;
      const sellingPrice = linkedMenu?.price ?? Number((unitCost * 2.4).toFixed(2));
      const estRevenue = Number((outputQty * sellingPrice).toFixed(2));

      totalMaterialCost += recipeMatCost;
      totalLaborCost += labor;
      totalOverheadCost += overhead;
      totalPrepMinutes += Math.round((recipe.prepTimeMinutes || 30) * Math.ceil(mult));
      totalOutputValue += estRevenue;

      recipeBreakdown.push({
        recipeId: String(recipe._id),
        recipeCode: recipe.recipeCode,
        name: recipe.name,
        department: recipe.department,
        batchMultiplier: mult,
        outputQty,
        yieldUnit: recipe.yieldUnit,
        materialCost: Number(recipeMatCost.toFixed(2)),
        laborCost: labor,
        overheadCost: overhead,
        totalBatchCost,
        unitCost,
        estimatedSellingPrice: sellingPrice,
        estimatedRevenue: estRevenue,
      });
    }

    const ingredients = Array.from(ingredientReqMap.values());
    const shortagesCount = ingredients.filter(i => i.shortageQty > 0).length;
    const totalProductionCost = Number(
      (totalMaterialCost + totalLaborCost + totalOverheadCost).toFixed(2)
    );
    const projectedMarginPct =
      totalOutputValue > 0
        ? Number((((totalOutputValue - totalProductionCost) / totalOutputValue) * 100).toFixed(1))
        : 0;

    return {
      feasible: shortagesCount === 0,
      shortagesCount,
      totals: {
        materialCost: Number(totalMaterialCost.toFixed(2)),
        laborCost: Number(totalLaborCost.toFixed(2)),
        overheadCost: Number(totalOverheadCost.toFixed(2)),
        totalProductionCost,
        estimatedOutputRevenue: Number(totalOutputValue.toFixed(2)),
        projectedMarginPct,
        estimatedPrepMinutes: totalPrepMinutes,
      },
      recipeBreakdown,
      ingredientRequirements: ingredients,
    };
  }
}
