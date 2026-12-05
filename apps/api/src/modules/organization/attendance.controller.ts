import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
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
  AttendanceCorrection,
  AttendanceDevice,
  AttendanceEvent,
  AttendanceOvertime,
  AttendanceRecord,
  AttendanceSchedule,
  AttendanceShift,
  Branch,
  Employee,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

function parseHHMM(timeStr?: string): number | null {
  if (!timeStr) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getState(status: string): any {
  if (['Absent', 'On Leave'].includes(status)) {
    return status;
  }
  return 'Clocked Out';
}

function computeAttendanceMetrics(params: {
  clockInTime?: string;
  clockOutTime?: string;
  breakMinutes?: number;
  scheduledStart?: string;
  scheduledEnd?: string;
  graceMinutes?: number;
  overtimeAfterMinutes?: number;
}) {
  const inMin = parseHHMM(params.clockInTime);
  const outMinRaw = parseHHMM(params.clockOutTime);
  const schedStartMin = parseHHMM(params.scheduledStart) ?? 540;
  const schedEndMinRaw = parseHHMM(params.scheduledEnd) ?? 1020;
  const breakMin = Math.max(0, Number(params.breakMinutes) || 0);
  const grace = Math.max(0, Number(params.graceMinutes || 15));
  const otAfter = Math.max(240, Number(params.overtimeAfterMinutes || 480));

  let lateMinutes = 0;
  if (inMin !== null && inMin > schedStartMin + grace) {
    lateMinutes = inMin - schedStartMin;
  }

  let workedMinutes = 0;
  let overtimeMinutes = 0;
  let earlyLeaveMinutes = 0;

  if (inMin !== null && outMinRaw !== null) {
    const outMin = outMinRaw < inMin ? outMinRaw + 1440 : outMinRaw;
    workedMinutes = Math.max(0, outMin - inMin - breakMin);
    overtimeMinutes = Math.max(0, workedMinutes - otAfter);
    const schedEnd = schedEndMinRaw < schedStartMin ? schedEndMinRaw + 1440 : schedEndMinRaw;
    if (outMin < schedEnd) {
      earlyLeaveMinutes = Math.max(0, schedEnd - outMin);
    }
  }

  let status: 'Present' | 'Late' | 'Half-Day' | 'Absent' | 'On Leave' = 'Present';
  if (inMin === null) {
    status = 'Absent';
  } else if (outMinRaw !== null && workedMinutes > 0 && workedMinutes < 240) {
    status = 'Half-Day';
  } else if (lateMinutes > 0) {
    status = 'Late';
  }

  return {
    lateMinutes,
    workedMinutes,
    overtimeMinutes,
    earlyLeaveMinutes,
    status,
  };
}

@Controller('api/organization/attendance')
@UseGuards(AuthGuard)
export class AttendanceController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(AttendanceShift.name))
    private readonly shiftModel: Model<AttendanceShift>,
    @Inject(getModelToken(AttendanceSchedule.name))
    private readonly scheduleModel: Model<AttendanceSchedule>,
    @Inject(getModelToken(AttendanceDevice.name))
    private readonly deviceModel: Model<AttendanceDevice>,
    @Inject(getModelToken(AttendanceEvent.name))
    private readonly eventModel: Model<AttendanceEvent>,
    @Inject(getModelToken(AttendanceRecord.name))
    private readonly recordModel: Model<AttendanceRecord>,
    @Inject(getModelToken(AttendanceCorrection.name))
    private readonly correctionModel: Model<AttendanceCorrection>,
    @Inject(getModelToken(AttendanceOvertime.name))
    private readonly overtimeModel: Model<AttendanceOvertime>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown): Record<string, unknown> {
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(queryBranchId, 64);
    return bId && Types.ObjectId.isValid(bId) ? { branchId: new Types.ObjectId(bId) } : {};
  }

  private async getBranchEmployeeIds(
    auth: AuthenticatedContext,
    queryBranchId?: unknown
  ): Promise<Set<string> | null> {
    const scope = this.branchScope(auth, queryBranchId);
    if (!scope.branchId) return null;
    const emps = await this.empModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId), ...scope })
      .select('_id')
      .lean()
      .exec();
    return new Set(emps.map((e) => String(e._id)));
  }

  // =========================================================================
  // 1. ATTENDANCE DASHBOARD / OVERVIEW
  // =========================================================================

  @Get('dashboard')
  @RequirePermissions('attendance:read')
  async getDashboard(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('date') dateParam?: string,
    @Query('branchId') branchId?: string
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const targetDate = asCleanString(dateParam, 20) || new Date().toISOString().slice(0, 10);
    const branchMatch = this.branchScope(auth, branchId);
    const allowedEmpIds = await this.getBranchEmployeeIds(auth, branchId);
    const empIdFilter = allowedEmpIds ? { employeeId: { $in: Array.from(allowedEmpIds) } } : {};

    const [employees, records, corrections, overtimeList, devices, recentEvents, shifts] =
      await Promise.all([
        this.empModel
          .find({ tenantId: tenantObj, status: 'Active', ...branchMatch })
          .lean()
          .exec(),
        this.recordModel
          .find({ tenantId: tenantObj, ...branchMatch })
          .sort({ date: -1, createdAt: -1 })
          .limit(300)
          .lean()
          .exec(),
        this.correctionModel
          .find({ tenantId: tenantObj, status: 'Pending', ...empIdFilter })
          .lean()
          .exec(),
        this.overtimeModel
          .find({ tenantId: tenantObj, ...branchMatch })
          .lean()
          .exec(),
        this.deviceModel
          .find({ tenantId: tenantObj, ...branchMatch })
          .lean()
          .exec(),
        this.eventModel
          .find({ tenantId: tenantObj, ...branchMatch })
          .sort({ eventTimestamp: -1 })
          .limit(8)
          .lean()
          .exec(),
        this.shiftModel.find({ tenantId: tenantObj, isActive: true }).lean().exec(),
      ]);

    const todayRecords = records.filter(r => r.date === targetDate);
    const referenceRecords =
      todayRecords.length > 0 ? todayRecords : records.slice(0, Math.max(employees.length, 6));
    const effectiveDate = todayRecords.length > 0 ? targetDate : records[0]?.date || targetDate;

    const presentCount = referenceRecords.filter(r => r.status === 'Present').length;
    const lateCount = referenceRecords.filter(r => r.status === 'Late').length;
    const absentCount = referenceRecords.filter(r => r.status === 'Absent').length;
    const onLeaveCount = referenceRecords.filter(r => r.status === 'On Leave').length;
    const clockedInLive = records.filter(r => r.isLive && r.currentState === 'Clocked In').length;
    const onBreakLive = records.filter(r => r.isLive && r.currentState === 'On Break').length;

    const totalStaff = employees.length;
    const attended = presentCount + lateCount;
    const punctualityRate = attended > 0 ? Math.round((presentCount / attended) * 100) : 100;
    const totalWorkedHours = Number(
      (referenceRecords.reduce((s, r) => s + (r.workedMinutes || 0), 0) / 60).toFixed(1)
    );
    const pendingOvertimeHours = Number(
      overtimeList
        .filter(o => o.status === 'Pending')
        .reduce((s, o) => s + (o.hours || 0), 0)
        .toFixed(1)
    );
    const approvedOvertimeHours = Number(
      overtimeList
        .filter(o => o.status === 'Approved' || o.status === 'Paid')
        .reduce((s, o) => s + (o.hours || 0), 0)
        .toFixed(1)
    );

    const deptMap = new Map<
      string,
      {
        department: string;
        staffCount: number;
        present: number;
        late: number;
        absent: number;
        workedHours: number;
      }
    >();
    for (const emp of employees) {
      const dept = emp.departmentName || 'General';
      const entry = deptMap.get(dept) ?? {
        department: dept,
        staffCount: 0,
        present: 0,
        late: 0,
        absent: 0,
        workedHours: 0,
      };
      entry.staffCount += 1;
      deptMap.set(dept, entry);
    }
    for (const r of referenceRecords) {
      const dept = r.departmentName || 'General';
      const entry = deptMap.get(dept) ?? {
        department: dept,
        staffCount: 0,
        present: 0,
        late: 0,
        absent: 0,
        workedHours: 0,
      };
      if (r.status === 'Present') entry.present += 1;
      else if (r.status === 'Late') entry.late += 1;
      else if (r.status === 'Absent') entry.absent += 1;
      entry.workedHours = Number((entry.workedHours + (r.workedMinutes || 0) / 60).toFixed(1));
      deptMap.set(dept, entry);
    }

    return {
      effectiveDate,
      summary: {
        totalStaff,
        presentCount,
        lateCount,
        absentCount,
        onLeaveCount,
        clockedInLive,
        onBreakLive,
        punctualityRate,
        totalWorkedHours,
        pendingCorrectionsCount: corrections.length,
        pendingOvertimeHours,
        approvedOvertimeHours,
        devicesTotal: devices.length,
        devicesOnline: devices.filter(d => d.status === 'Online').length,
        activeShiftsCount: shifts.length,
      },
      departmentBreakdown: Array.from(deptMap.values()),
      recentEvents,
    };
  }

  // =========================================================================
  // 2. ATTENDANCE LIVE BOARD & PUNCH ACTIONS
  // =========================================================================

  @Get('live')
  @RequirePermissions('attendance:read')
  async listLiveAttendance(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search } = parsePaginationAndSort(
      query,
      [
        'employeeName',
        'employeeCode',
        'departmentName',
        'currentState',
        'clockInTime',
        'workedMinutes',
      ],
      'employeeName',
      'asc'
    );
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const todayStr = asCleanString(query.date, 20) || new Date().toISOString().slice(0, 10);
    const branchMatch = this.branchScope(auth, query.branchId);

    const empFilter: Record<string, unknown> = { tenantId: tenantObj, status: 'Active', ...branchMatch };

    const [employees, todayRecords, todaySchedules] = await Promise.all([
      this.empModel.find(empFilter).sort({ fullName: 1 }).lean().exec(),
      this.recordModel.find({ tenantId: tenantObj, date: todayStr, ...branchMatch }).lean().exec(),
      this.scheduleModel.find({ tenantId: tenantObj, date: todayStr, ...branchMatch }).lean().exec(),
    ]);

    const recordMap = new Map(todayRecords.map(r => [r.employeeId, r]));
    const scheduleMap = new Map(todaySchedules.map(s => [s.employeeId, s]));

    let rows = employees.map(emp => {
      const empId = String(emp._id);
      const rec = recordMap.get(empId);
      const sched = scheduleMap.get(empId);
      const currentState = rec?.currentState ?? 'Clocked Out';
      return {
        _id: rec?._id ? String(rec._id) : empId,
        employeeId: empId,
        employeeName: emp.fullName,
        employeeCode: emp.employeeCode,
        departmentName: emp.departmentName,
        designationTitle: emp.designationTitle,
        branchId: emp.branchId ? String(emp.branchId) : '',
        branchName: emp.branchName || 'Flagship',
        avatarUrl: emp.avatarUrl,
        date: todayStr,
        shiftName: rec?.shiftName || sched?.shiftName || emp.shiftPattern || 'Day Shift',
        scheduledStart: rec?.scheduledStart || sched?.startTime || '09:00',
        scheduledEnd: rec?.scheduledEnd || sched?.endTime || '17:00',
        clockInTime: rec?.clockInTime || '',
        clockOutTime: rec?.clockOutTime || '',
        breakMinutes: rec?.breakMinutes || 0,
        workedMinutes: rec?.workedMinutes || 0,
        lateMinutes: rec?.lateMinutes || 0,
        currentState,
        isLive: Boolean(rec?.isLive),
        status: rec?.status || 'Absent',
        source: rec?.source || '—',
      };
    });

    const stateFilter = asCleanString(query.status, 30);
    if (stateFilter && stateFilter !== 'All') {
      rows = rows.filter(r => r.currentState === stateFilter);
    }
    const deptFilter = asCleanString(query.category, 80);
    if (deptFilter && deptFilter !== 'All') {
      rows = rows.filter(r => r.departmentName === deptFilter);
    }
    if (search) {
      const q = search.toLowerCase();
      rows = rows.filter(
        r =>
          r.employeeName.toLowerCase().includes(q) ||
          r.employeeCode.toLowerCase().includes(q) ||
          r.departmentName.toLowerCase().includes(q) ||
          r.shiftName.toLowerCase().includes(q)
      );
    }

    const sortBy = asCleanString(query.sortBy, 40) || 'employeeName';
    const sortDir = query.sortOrder === 'desc' ? -1 : 1;
    rows.sort((a, b) => {
      if (sortBy === 'workedMinutes') return (a.workedMinutes - b.workedMinutes) * sortDir;
      if (sortBy === 'clockInTime') return a.clockInTime.localeCompare(b.clockInTime) * sortDir;
      if (sortBy === 'currentState') return a.currentState.localeCompare(b.currentState) * sortDir;
      if (sortBy === 'departmentName')
        return a.departmentName.localeCompare(b.departmentName) * sortDir;
      if (sortBy === 'employeeCode') return a.employeeCode.localeCompare(b.employeeCode) * sortDir;
      return a.employeeName.localeCompare(b.employeeName) * sortDir;
    });

    const total = rows.length;
    const paged = rows.slice(skip, skip + limit);
    return {
      items: paged,
      meta: buildPaginationMeta(page, limit, total),
      summary: {
        totalStaff: employees.length,
        clockedIn: rows.filter(r => r.currentState === 'Clocked In').length,
        onBreak: rows.filter(r => r.currentState === 'On Break').length,
        clockedOut: rows.filter(r => r.currentState === 'Clocked Out').length,
      },
    };
  }

  @Post('live/punch')
  @RequirePermissions('attendance:write')
  async recordLivePunch(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      employeeId?: string;
      eventType?: 'Check-In' | 'Break-Start' | 'Break-End' | 'Check-Out';
      deviceId?: string;
      verificationMethod?: 'Face ID' | 'Fingerprint' | 'RFID Badge' | 'PIN' | 'Web / GPS';
      time?: string;
      date?: string;
      notes?: string;
    }
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const empId = asCleanString(body?.employeeId, 64);
    if (!empId || !Types.ObjectId.isValid(empId)) {
      throw new BadRequestException('Valid employeeId is required.');
    }
    const employee = await this.empModel
      .findOne({ _id: new Types.ObjectId(empId), tenantId: tenantObj })
      .lean()
      .exec();
    if (!employee) throw new NotFoundException('Employee not found.');
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      employee.branchId &&
      String(employee.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Cannot record punch for employee in another branch.');
    }

    const allowedTypes = ['Check-In', 'Break-Start', 'Break-End', 'Check-Out'] as const;
    const eventType = allowedTypes.includes(body?.eventType as (typeof allowedTypes)[number])
      ? (body.eventType as (typeof allowedTypes)[number])
      : 'Check-In';

    const allowedMethods = ['Face ID', 'Fingerprint', 'RFID Badge', 'PIN', 'Web / GPS'] as const;
    const verificationMethod = allowedMethods.includes(
      body?.verificationMethod as (typeof allowedMethods)[number]
    )
      ? (body.verificationMethod as (typeof allowedMethods)[number])
      : 'Web / GPS';

    const eventDate = asCleanString(body?.date, 20) || new Date().toISOString().slice(0, 10);
    const punchTime = asCleanString(body?.time, 10) || nowHHMM();

    let deviceName = 'Web Supervisor Desk';
    let deviceIdStr = '';
    if (body?.deviceId && Types.ObjectId.isValid(body.deviceId)) {
      const dev = await this.deviceModel
        .findOne({ _id: new Types.ObjectId(body.deviceId), tenantId: tenantObj })
        .lean()
        .exec();
      if (dev) {
        deviceIdStr = String(dev._id);
        deviceName = dev.name;
      }
    }

    const { eventDoc, record } = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const [createdEvent] = await this.eventModel.create(
        [
          {
            tenantId: tenantObj,
            branchId: employee.branchId,
            branchName: employee.branchName || 'Flagship',
            employeeId: String(employee._id),
            employeeName: employee.fullName,
            employeeCode: employee.employeeCode,
            departmentName: employee.departmentName,
            deviceId: deviceIdStr,
            deviceName,
            eventType,
            verificationMethod,
            eventDate,
            eventTimestamp: new Date(),
            locationNote: asCleanString(body?.notes, 160) || `${deviceName} · Verified`,
            status: 'Accepted',
            rawNote: asCleanString(body?.notes, 160),
          },
        ],
        opts
      );

      const sched = await this.scheduleModel
        .findOne({ tenantId: tenantObj, employeeId: String(employee._id), date: eventDate }, undefined, opts)
        .lean()
        .exec();
      const defaultShift = await this.shiftModel
        .findOne({ tenantId: tenantObj, isActive: true }, undefined, opts)
        .lean()
        .exec();

      const shiftDoc =
        sched?.shiftId && Types.ObjectId.isValid(sched.shiftId)
          ? await this.shiftModel.findById(sched.shiftId, undefined, opts).lean().exec()
          : defaultShift;

      let rec =
        (await this.recordModel
          .findOne({ tenantId: tenantObj, employeeId: String(employee._id), date: eventDate }, undefined, opts)
          .exec()) ??
        new this.recordModel({
          tenantId: tenantObj,
          branchId: employee.branchId,
          branchName: employee.branchName || 'Flagship',
          employeeId: String(employee._id),
          employeeName: employee.fullName,
          employeeCode: employee.employeeCode,
          departmentName: employee.departmentName,
          date: eventDate,
          shiftId: shiftDoc ? String(shiftDoc._id) : '',
          shiftName: sched?.shiftName || shiftDoc?.name || 'Standard Shift',
          scheduledStart: sched?.startTime || shiftDoc?.startTime || '09:00',
          scheduledEnd: sched?.endTime || shiftDoc?.endTime || '17:00',
          breakMinutes: 0,
          source: verificationMethod,
        });

      if (eventType === 'Check-In') {
        rec.clockInTime = rec.clockInTime || punchTime;
        rec.isLive = true;
        rec.currentState = 'Clocked In';
        rec.source = verificationMethod;
      } else if (eventType === 'Break-Start') {
        if (!rec.clockInTime) rec.clockInTime = punchTime;
        rec.isLive = true;
        rec.currentState = 'On Break';
      } else if (eventType === 'Break-End') {
        rec.isLive = true;
        rec.currentState = 'Clocked In';
        rec.breakMinutes = (rec.breakMinutes || 0) + (shiftDoc?.breakMinutes ?? 30);
      } else if (eventType === 'Check-Out') {
        if (!rec.clockInTime) rec.clockInTime = rec.scheduledStart || '09:00';
        rec.clockOutTime = punchTime;
        rec.isLive = false;
        rec.currentState = 'Clocked Out';
      }

      const metrics = computeAttendanceMetrics({
        clockInTime: rec.clockInTime,
        clockOutTime: rec.clockOutTime,
        breakMinutes: rec.breakMinutes,
        scheduledStart: rec.scheduledStart,
        scheduledEnd: rec.scheduledEnd,
        graceMinutes: shiftDoc?.graceMinutes ?? 15,
        overtimeAfterMinutes: shiftDoc?.overtimeAfterMinutes ?? 480,
      });
      rec.lateMinutes = metrics.lateMinutes;
      rec.workedMinutes = metrics.workedMinutes;
      rec.overtimeMinutes = metrics.overtimeMinutes;
      rec.earlyLeaveMinutes = metrics.earlyLeaveMinutes;
      rec.status = metrics.status;

      await rec.save(opts);

      if (eventType === 'Check-Out' && rec.overtimeMinutes >= 30) {
        const otHours = Number((rec.overtimeMinutes / 60).toFixed(2));
        const existingOt = await this.overtimeModel
          .findOne({ tenantId: tenantObj, employeeId: String(employee._id), date: eventDate }, undefined, opts)
          .exec();
        if (!existingOt) {
          const hourlyBase = Number(((employee.baseMonthlySalary || 3200) / 176).toFixed(2));
          await this.overtimeModel.create(
            [
              {
                tenantId: tenantObj,
                branchId: employee.branchId,
                branchName: employee.branchName || 'Flagship',
                overtimeNumber: `OT-${Date.now().toString().slice(-5)}`,
                employeeId: String(employee._id),
                employeeName: employee.fullName,
                employeeCode: employee.employeeCode,
                departmentName: employee.departmentName,
                date: eventDate,
                hours: otHours,
                rateMultiplier: 1.5,
                estimatedPay: Number((otHours * hourlyBase * 1.5).toFixed(2)),
                source: 'Auto-Detected',
                reason: `Auto-detected ${otHours}h beyond ${Math.round((shiftDoc?.overtimeAfterMinutes ?? 480) / 60)}h shift threshold`,
                status: 'Pending',
              },
            ],
            opts
          );
        }
      }

      return { eventDoc: createdEvent!.toObject(), record: rec.toObject() };
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'AttendancePunch',
      resourceId: employee.employeeCode,
      summary: `Recorded ${eventType} for ${employee.fullName} at ${punchTime} (${verificationMethod})`,
    });

    return { event: eventDoc, record: record.toObject() };
  }

  // =========================================================================
  // 3. ATTENDANCE EVENTS STREAM
  // =========================================================================

  @Get('events')
  @RequirePermissions('attendance:read')
  async listEvents(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'eventTimestamp',
        'eventDate',
        'employeeName',
        'employeeCode',
        'departmentName',
        'deviceName',
        'eventType',
        'verificationMethod',
        'status',
      ],
      'eventTimestamp',
      'desc'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const eventType = asCleanString(query.eventType, 30) || asCleanString(query.category, 30);
    if (eventType && eventType !== 'All') filter.eventType = eventType;
    const date = asCleanString(query.date, 20);
    if (date) filter.eventDate = date;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { employeeName: rx },
        { employeeCode: rx },
        { deviceName: rx },
        { verificationMethod: rx },
        { locationNote: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.eventModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.eventModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('events')
  @RequirePermissions('attendance:write')
  async ingestPunchEvent(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    return this.recordLivePunch(auth, {
      employeeId: asCleanString(body?.employeeId, 64),
      eventType: body?.eventType as 'Check-In' | 'Break-Start' | 'Break-End' | 'Check-Out',
      deviceId: asCleanString(body?.deviceId, 64),
      verificationMethod: body?.verificationMethod as
        'Face ID' | 'Fingerprint' | 'RFID Badge' | 'PIN' | 'Web / GPS',
      time: asCleanString(body?.time, 10),
      date: asCleanString(body?.date, 20),
      notes: asCleanString(body?.notes, 160),
    });
  }

  // =========================================================================
  // 4. ATTENDANCE RECORDS (DAILY TIMESHEETS)
  // =========================================================================

  @Get('records')
  @RequirePermissions('attendance:read')
  async listRecords(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'date',
        'employeeName',
        'employeeCode',
        'departmentName',
        'shiftName',
        'clockInTime',
        'clockOutTime',
        'workedMinutes',
        'overtimeMinutes',
        'lateMinutes',
        'status',
        'createdAt',
      ],
      'date',
      'desc'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const dept = asCleanString(query.category, 80) || asCleanString(query.departmentName, 80);
    if (dept && dept !== 'All') filter.departmentName = dept;
    const date = asCleanString(query.date, 20);
    if (date) filter.date = date;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { employeeName: rx },
        { employeeCode: rx },
        { departmentName: rx },
        { shiftName: rx },
        { notes: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.recordModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.recordModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('records')
  @RequirePermissions('attendance:write')
  async createRecord(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const empId = asCleanString(body?.employeeId, 64);
    if (!empId || !Types.ObjectId.isValid(empId))
      throw new BadRequestException('Valid employeeId is required.');
    const emp = await this.empModel
      .findOne({ _id: new Types.ObjectId(empId), tenantId: tenantObj })
      .lean()
      .exec();
    if (!emp) throw new NotFoundException('Employee not found.');
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      emp.branchId &&
      String(emp.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Cannot create record for employee in another branch.');
    }

    const date = asCleanString(body?.date, 20) || new Date().toISOString().slice(0, 10);
    const clockInTime = asCleanString(body?.clockInTime, 10) || '09:00';
    const clockOutTime = asCleanString(body?.clockOutTime, 10) || '17:30';
    const breakMinutes = Math.max(0, asPositiveNumber(body?.breakMinutes, 30));
    const scheduledStart = asCleanString(body?.scheduledStart, 10) || '09:00';
    const scheduledEnd = asCleanString(body?.scheduledEnd, 10) || '17:00';

    const metrics = computeAttendanceMetrics({
      clockInTime,
      clockOutTime,
      breakMinutes,
      scheduledStart,
      scheduledEnd,
    });
    const allowedStatuses = ['Present', 'Late', 'Half-Day', 'Absent', 'On Leave'] as const;
    const status = allowedStatuses.includes(body?.status as (typeof allowedStatuses)[number])
      ? (body.status as (typeof allowedStatuses)[number])
      : metrics.status;

    const created = await this.recordModel.create({
      tenantId: tenantObj,
      branchId: emp.branchId,
      branchName: emp.branchName || 'Flagship',
      employeeId: String(emp._id),
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
      departmentName: emp.departmentName,
      date,
      shiftName: asCleanString(body?.shiftName, 60) || 'Standard Shift',
      scheduledStart,
      scheduledEnd,
      clockInTime: status === 'Absent' || status === 'On Leave' ? '' : clockInTime,
      clockOutTime: status === 'Absent' || status === 'On Leave' ? '' : clockOutTime,
      breakMinutes,
      workedMinutes: status === 'Absent' || status === 'On Leave' ? 0 : metrics.workedMinutes,
      overtimeMinutes: status === 'Absent' || status === 'On Leave' ? 0 : metrics.overtimeMinutes,
      lateMinutes: status === 'Absent' || status === 'On Leave' ? 0 : metrics.lateMinutes,
      earlyLeaveMinutes:
        status === 'Absent' || status === 'On Leave' ? 0 : metrics.earlyLeaveMinutes,
      isLive: false,
      currentState: getState(status),
      source: 'Manual Entry',
      status,
      notes: asCleanString(body?.notes, 200),
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'AttendanceRecord',
      resourceId: emp.employeeCode,
      summary: `Logged attendance record for ${emp.fullName} on ${date} (${status})`,
    });
    return created;
  }

  @Patch('records/:id')
  @RequirePermissions('attendance:write')
  async updateRecord(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid attendance record id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const existing = await this.recordModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) })
      .exec();
    if (!existing) throw new NotFoundException('Attendance record not found.');

    if (body.clockInTime !== undefined) existing.clockInTime = asCleanString(body.clockInTime, 10);
    if (body.clockOutTime !== undefined)
      existing.clockOutTime = asCleanString(body.clockOutTime, 10);
    if (body.breakMinutes !== undefined)
      existing.breakMinutes = Math.max(0, asPositiveNumber(body.breakMinutes, 0));
    if (body.notes !== undefined) existing.notes = asCleanString(body.notes, 200);
    if (body.shiftName !== undefined) existing.shiftName = asCleanString(body.shiftName, 60);

    const metrics = computeAttendanceMetrics({
      clockInTime: existing.clockInTime,
      clockOutTime: existing.clockOutTime,
      breakMinutes: existing.breakMinutes,
      scheduledStart: existing.scheduledStart,
      scheduledEnd: existing.scheduledEnd,
    });
    existing.workedMinutes = metrics.workedMinutes;
    existing.overtimeMinutes = metrics.overtimeMinutes;
    existing.lateMinutes = metrics.lateMinutes;
    existing.earlyLeaveMinutes = metrics.earlyLeaveMinutes;

    const allowedStatuses = ['Present', 'Late', 'Half-Day', 'Absent', 'On Leave'] as const;
    existing.status =
      body.status && allowedStatuses.includes(body.status as (typeof allowedStatuses)[number])
        ? (body.status as (typeof allowedStatuses)[number])
        : metrics.status;

    await existing.save();
    return existing.toObject();
  }

  @Delete('records/:id')
  @RequirePermissions('attendance:write')
  async deleteRecord(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid attendance record id');
    await this.recordModel
      .deleteOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    return { ok: true };
  }

  // =========================================================================
  // 5. ATTENDANCE CORRECTIONS (REGULARIZATION WORKFLOW)
  // =========================================================================

  @Get('corrections')
  @RequirePermissions('attendance:read')
  async listCorrections(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'createdAt',
        'requestNumber',
        'date',
        'employeeName',
        'employeeCode',
        'correctionType',
        'status',
      ],
      'createdAt',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const allowedEmpIds = await this.getBranchEmployeeIds(auth, query.branchId);
    if (allowedEmpIds) {
      filter.employeeId = { $in: Array.from(allowedEmpIds) };
    }
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const correctionType =
      asCleanString(query.category, 40) || asCleanString(query.correctionType, 40);
    if (correctionType && correctionType !== 'All') filter.correctionType = correctionType;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { requestNumber: rx },
        { employeeName: rx },
        { employeeCode: rx },
        { reason: rx },
        { date: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.correctionModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.correctionModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('corrections')
  @RequirePermissions('attendance:write')
  async createCorrection(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const empId = asCleanString(body?.employeeId, 64);
    if (!empId || !Types.ObjectId.isValid(empId))
      throw new BadRequestException('Valid employeeId is required.');
    const emp = await this.empModel
      .findOne({ _id: new Types.ObjectId(empId), tenantId: tenantObj })
      .lean()
      .exec();
    if (!emp) throw new NotFoundException('Employee not found.');
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      emp.branchId &&
      String(emp.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Cannot submit correction for employee in another branch.');
    }

    const reason = asCleanString(body?.reason, 250);
    if (!reason) throw new BadRequestException('Correction reason is required.');

    const date = asCleanString(body?.date, 20) || new Date().toISOString().slice(0, 10);
    const linkedRecord = await this.recordModel
      .findOne({ tenantId: tenantObj, employeeId: String(emp._id), date })
      .lean()
      .exec();
    const allowedTypes = [
      'Missed Clock-In',
      'Missed Clock-Out',
      'Time Adjustment',
      'Break Correction',
      'Shift Override',
    ] as const;
    const correctionType = allowedTypes.includes(
      body?.correctionType as (typeof allowedTypes)[number]
    )
      ? (body.correctionType as (typeof allowedTypes)[number])
      : 'Time Adjustment';

    const created = await this.correctionModel.create({
      tenantId: tenantObj,
      requestNumber: `COR-${Date.now().toString().slice(-5)}`,
      employeeId: String(emp._id),
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
      departmentName: emp.departmentName,
      attendanceRecordId: linkedRecord ? String(linkedRecord._id) : '',
      date,
      correctionType,
      originalClockIn: linkedRecord?.clockInTime || asCleanString(body?.originalClockIn, 10),
      originalClockOut: linkedRecord?.clockOutTime || asCleanString(body?.originalClockOut, 10),
      requestedClockIn:
        asCleanString(body?.requestedClockIn, 10) || linkedRecord?.clockInTime || '09:00',
      requestedClockOut:
        asCleanString(body?.requestedClockOut, 10) || linkedRecord?.clockOutTime || '17:30',
      requestedBreakMinutes: Math.max(
        0,
        asPositiveNumber(body?.requestedBreakMinutes, linkedRecord?.breakMinutes ?? 30)
      ),
      reason,
      status: 'Pending',
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'AttendanceCorrection',
      resourceId: created.requestNumber,
      summary: `Submitted ${correctionType} correction for ${emp.fullName} (${date})`,
    });
    return created;
  }

  @Patch('corrections/:id')
  @RequirePermissions('attendance:write')
  async reviewCorrection(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Approved' | 'Rejected'; reviewNote?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid correction id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const correction = await this.correctionModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .exec();
    if (!correction) throw new NotFoundException('Correction request not found.');
    const allowedEmpIds = await this.getBranchEmployeeIds(auth);
    if (allowedEmpIds && !allowedEmpIds.has(String(correction.employeeId))) {
      throw new ForbiddenException('Correction request belongs to another branch.');
    }

    const nextStatus = body?.status === 'Rejected' ? 'Rejected' : 'Approved';

    const savedCorrection = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const doc = await this.correctionModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, undefined, opts)
        .exec();
      if (!doc) throw new NotFoundException('Correction request not found.');
      if (allowedEmpIds && !allowedEmpIds.has(String(doc.employeeId))) {
        throw new ForbiddenException('Correction request belongs to another branch.');
      }

      doc.status = nextStatus;
      doc.reviewedBy = auth.name;
      doc.reviewedAt = new Date();
      doc.reviewNote = asCleanString(body?.reviewNote, 200);
      await doc.save(opts);

      if (nextStatus === 'Approved') {
        let rec =
          doc.attendanceRecordId && Types.ObjectId.isValid(doc.attendanceRecordId)
            ? await this.recordModel
                .findOne(
                  {
                    _id: new Types.ObjectId(doc.attendanceRecordId),
                    tenantId: tenantObj,
                  },
                  undefined,
                  opts
                )
                .exec()
            : await this.recordModel
                .findOne(
                  {
                    tenantId: tenantObj,
                    employeeId: doc.employeeId,
                    date: doc.date,
                  },
                  undefined,
                  opts
                )
                .exec();

        if (!rec) {
          const emp = await this.empModel
            .findById(doc.employeeId, undefined, opts)
            .lean()
            .exec()
            .catch(() => null);
          rec = new this.recordModel({
            tenantId: tenantObj,
            branchId: emp?.branchId,
            branchName: emp?.branchName || 'Flagship',
            employeeId: doc.employeeId,
            employeeName: doc.employeeName,
            employeeCode: doc.employeeCode,
            departmentName: doc.departmentName,
            date: doc.date,
            shiftName: 'Standard Shift',
            scheduledStart: '09:00',
            scheduledEnd: '17:00',
            source: 'Correction Applied',
          });
        }

        if (doc.requestedClockIn) rec.clockInTime = doc.requestedClockIn;
        if (doc.requestedClockOut) rec.clockOutTime = doc.requestedClockOut;
        rec.breakMinutes = doc.requestedBreakMinutes ?? rec.breakMinutes ?? 30;
        rec.isLive = false;
        rec.currentState = 'Clocked Out';
        rec.notes = `Corrected via ${doc.requestNumber}: ${doc.reason}`;

        const metrics = computeAttendanceMetrics({
          clockInTime: rec.clockInTime,
          clockOutTime: rec.clockOutTime,
          breakMinutes: rec.breakMinutes,
          scheduledStart: rec.scheduledStart,
          scheduledEnd: rec.scheduledEnd,
        });
        rec.workedMinutes = metrics.workedMinutes;
        rec.overtimeMinutes = metrics.overtimeMinutes;
        rec.lateMinutes = metrics.lateMinutes;
        rec.earlyLeaveMinutes = metrics.earlyLeaveMinutes;
        rec.status = metrics.status;
        await rec.save(opts);
      }

      return doc.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'AttendanceCorrection',
      resourceId: savedCorrection.requestNumber,
      summary: `${nextStatus} attendance correction ${savedCorrection.requestNumber} for ${savedCorrection.employeeName}`,
    });
    return savedCorrection;
  }

  // =========================================================================
  // 6. ATTENDANCE SHIFTS
  // =========================================================================

  @Get('shifts')
  @RequirePermissions('attendance:read')
  async listShifts(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'code',
        'startTime',
        'endTime',
        'breakMinutes',
        'graceMinutes',
        'isActive',
        'createdAt',
      ],
      'startTime',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { description: rx }];
    }
    const [items, total] = await Promise.all([
      this.shiftModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.shiftModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('shifts')
  @RequirePermissions('attendance:write')
  async createShift(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    const code = asCleanString(body?.code, 20).toUpperCase();
    if (!name || !code) throw new BadRequestException('Shift name and code are required.');
    const created = await this.shiftModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code,
      startTime: asCleanString(body?.startTime, 10) || '09:00',
      endTime: asCleanString(body?.endTime, 10) || '17:00',
      breakMinutes: Math.max(0, asPositiveNumber(body?.breakMinutes, 30)),
      graceMinutes: Math.max(0, asPositiveNumber(body?.graceMinutes, 15)),
      minFullDayMinutes: Math.max(120, asPositiveNumber(body?.minFullDayMinutes, 480)),
      overtimeAfterMinutes: Math.max(240, asPositiveNumber(body?.overtimeAfterMinutes, 480)),
      isNightShift: Boolean(body?.isNightShift),
      colorHex: asCleanString(body?.colorHex, 20) || '#059669',
      description: asCleanString(body?.description, 200),
      isActive: body?.isActive !== false,
    });
    return created;
  }

  @Patch('shifts/:id')
  @RequirePermissions('attendance:write')
  async updateShift(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid shift id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.code !== undefined) update.code = asCleanString(body.code, 20).toUpperCase();
    if (body.startTime !== undefined) update.startTime = asCleanString(body.startTime, 10);
    if (body.endTime !== undefined) update.endTime = asCleanString(body.endTime, 10);
    if (body.breakMinutes !== undefined)
      update.breakMinutes = Math.max(0, asPositiveNumber(body.breakMinutes, 30));
    if (body.graceMinutes !== undefined)
      update.graceMinutes = Math.max(0, asPositiveNumber(body.graceMinutes, 15));
    if (body.overtimeAfterMinutes !== undefined)
      update.overtimeAfterMinutes = Math.max(240, asPositiveNumber(body.overtimeAfterMinutes, 480));
    if (body.isNightShift !== undefined) update.isNightShift = Boolean(body.isNightShift);
    if (body.colorHex !== undefined) update.colorHex = asCleanString(body.colorHex, 20);
    if (body.description !== undefined) update.description = asCleanString(body.description, 200);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);

    return this.shiftModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('shifts/:id')
  @RequirePermissions('attendance:write')
  async deleteShift(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid shift id');
    await this.shiftModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // =========================================================================
  // 7. ATTENDANCE SCHEDULES (ROSTERS)
  // =========================================================================

  @Get('schedules')
  @RequirePermissions('attendance:read')
  async listSchedules(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'date',
        'employeeName',
        'employeeCode',
        'departmentName',
        'shiftName',
        'startTime',
        'status',
        'createdAt',
      ],
      'date',
      'asc'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const dept = asCleanString(query.category, 80);
    if (dept && dept !== 'All') filter.departmentName = dept;
    const fromDate = asCleanString(query.fromDate, 20);
    const toDate = asCleanString(query.toDate, 20);
    if (fromDate || toDate) {
      filter.date = {
        ...(fromDate ? { $gte: fromDate } : {}),
        ...(toDate ? { $lte: toDate } : {}),
      };
    }
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { employeeName: rx },
        { employeeCode: rx },
        { shiftName: rx },
        { shiftCode: rx },
        { departmentName: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.scheduleModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.scheduleModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('schedules')
  @RequirePermissions('attendance:write')
  async createSchedule(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const empId = asCleanString(body?.employeeId, 64);
    const shiftId = asCleanString(body?.shiftId, 64);
    if (!empId || !Types.ObjectId.isValid(empId))
      throw new BadRequestException('Valid employeeId is required.');
    if (!shiftId || !Types.ObjectId.isValid(shiftId))
      throw new BadRequestException('Valid shiftId is required.');

    const [emp, shift] = await Promise.all([
      this.empModel
        .findOne({ _id: new Types.ObjectId(empId), tenantId: tenantObj })
        .lean()
        .exec(),
      this.shiftModel
        .findOne({ _id: new Types.ObjectId(shiftId), tenantId: tenantObj })
        .lean()
        .exec(),
    ]);
    if (!emp || !shift) throw new NotFoundException('Employee or shift not found.');
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      emp.branchId &&
      String(emp.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Cannot schedule employee in another branch.');
    }

    const startDate =
      asCleanString(body?.startDate, 20) ||
      asCleanString(body?.date, 20) ||
      new Date().toISOString().slice(0, 10);
    const endDate = asCleanString(body?.endDate, 20) || startDate;
    const allowedStatuses = ['Draft', 'Published', 'Day Off', 'Swapped'] as const;
    const status = allowedStatuses.includes(body?.status as (typeof allowedStatuses)[number])
      ? (body.status as (typeof allowedStatuses)[number])
      : 'Published';

    const startD = new Date(`${startDate}T00:00:00Z`);
    const endD = new Date(`${endDate}T00:00:00Z`);
    const dates: string[] = [];
    if (!Number.isNaN(startD.getTime()) && !Number.isNaN(endD.getTime()) && endD >= startD) {
      const cur = new Date(startD);
      while (cur <= endD && dates.length < 14) {
        dates.push(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    } else {
      dates.push(startDate);
    }

    const createdItems = await Promise.all(
      dates.map(d =>
        this.scheduleModel
          .findOneAndUpdate(
            { tenantId: tenantObj, employeeId: String(emp._id), date: d },
            {
              $set: {
                branchId: emp.branchId,
                branchName: emp.branchName || 'Flagship',
                employeeName: emp.fullName,
                employeeCode: emp.employeeCode,
                departmentName: emp.departmentName,
                shiftId: String(shift._id),
                shiftName: shift.name,
                shiftCode: shift.code,
                startTime: shift.startTime,
                endTime: shift.endTime,
                status,
                notes: asCleanString(body?.notes, 200),
              },
            },
            { upsert: true, returnDocument: 'after' }
          )
          .lean()
          .exec()
      )
    );

    return { count: createdItems.length, items: createdItems };
  }

  @Patch('schedules/:id')
  @RequirePermissions('attendance:write')
  async updateSchedule(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid schedule id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};
    if (body.shiftId && Types.ObjectId.isValid(String(body.shiftId))) {
      const shift = await this.shiftModel
        .findOne({ _id: new Types.ObjectId(String(body.shiftId)), tenantId: tenantObj })
        .lean()
        .exec();
      if (shift) {
        update.shiftId = String(shift._id);
        update.shiftName = shift.name;
        update.shiftCode = shift.code;
        update.startTime = shift.startTime;
        update.endTime = shift.endTime;
      }
    }
    const allowedStatuses = ['Draft', 'Published', 'Day Off', 'Swapped'] as const;
    if (body.status && allowedStatuses.includes(body.status as (typeof allowedStatuses)[number])) {
      update.status = body.status;
    }
    if (body.notes !== undefined) update.notes = asCleanString(body.notes, 200);
    return this.scheduleModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('schedules/:id')
  @RequirePermissions('attendance:write')
  async deleteSchedule(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid schedule id');
    await this.scheduleModel
      .deleteOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    return { ok: true };
  }

  // =========================================================================
  // 8. ATTENDANCE OVERTIME
  // =========================================================================

  @Get('overtime')
  @RequirePermissions('attendance:read')
  async listOvertime(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'date',
        'overtimeNumber',
        'employeeName',
        'employeeCode',
        'departmentName',
        'hours',
        'rateMultiplier',
        'estimatedPay',
        'source',
        'status',
        'createdAt',
      ],
      'date',
      'desc'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const source = asCleanString(query.category, 30) || asCleanString(query.source, 30);
    if (source && source !== 'All') filter.source = source;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { overtimeNumber: rx },
        { employeeName: rx },
        { employeeCode: rx },
        { departmentName: rx },
        { reason: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.overtimeModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.overtimeModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('overtime')
  @RequirePermissions('attendance:write')
  async createOvertime(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const empId = asCleanString(body?.employeeId, 64);
    if (!empId || !Types.ObjectId.isValid(empId))
      throw new BadRequestException('Valid employeeId is required.');
    const emp = await this.empModel
      .findOne({ _id: new Types.ObjectId(empId), tenantId: tenantObj })
      .lean()
      .exec();
    if (!emp) throw new NotFoundException('Employee not found.');
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      emp.branchId &&
      String(emp.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Cannot claim overtime for employee in another branch.');
    }

    const hours = Math.max(0.25, Math.min(24, asPositiveNumber(body?.hours, 2)));
    const rateMultiplier = Math.max(1, Math.min(3, asPositiveNumber(body?.rateMultiplier, 1.5)));
    const hourlyBase = Number(((emp.baseMonthlySalary || 3200) / 176).toFixed(2));
    const estimatedPay =
      body?.estimatedPay !== undefined
        ? asPositiveNumber(body.estimatedPay, 0)
        : Number((hours * hourlyBase * rateMultiplier).toFixed(2));

    const created = await this.overtimeModel.create({
      tenantId: tenantObj,
      branchId: emp.branchId,
      branchName: emp.branchName || 'Flagship',
      overtimeNumber: `OT-${Date.now().toString().slice(-5)}`,
      employeeId: String(emp._id),
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
      departmentName: emp.departmentName,
      date: asCleanString(body?.date, 20) || new Date().toISOString().slice(0, 10),
      hours,
      rateMultiplier,
      estimatedPay,
      source: 'Manual Claim',
      reason: asCleanString(body?.reason, 220) || 'Extended shift coverage',
      status: 'Pending',
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'AttendanceOvertime',
      resourceId: created.overtimeNumber,
      summary: `Logged ${hours}h overtime claim for ${emp.fullName}`,
    });
    return created;
  }

  @Patch('overtime/:id')
  @RequirePermissions('attendance:write')
  async reviewOvertime(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Approved' | 'Rejected' | 'Paid'; reviewNote?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid overtime id');
    const allowed = ['Approved', 'Rejected', 'Paid'] as const;
    const nextStatus = allowed.includes(body?.status as (typeof allowed)[number])
      ? (body.status as (typeof allowed)[number])
      : 'Approved';
    const updated = await this.overtimeModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(auth.activeTenantId),
          ...this.branchScope(auth),
        },
        {
          $set: {
            status: nextStatus,
            approvedBy: auth.name,
            approvedAt: new Date(),
            ...(body.reviewNote !== undefined
              ? { reviewNote: asCleanString(body.reviewNote, 200) }
              : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Overtime entry not found.');

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'AttendanceOvertime',
      resourceId: updated.overtimeNumber,
      summary: `${nextStatus} overtime ${updated.overtimeNumber} (${updated.hours}h for ${updated.employeeName})`,
    });
    return updated;
  }

  // =========================================================================
  // 9. ATTENDANCE DEVICES
  // =========================================================================

  @Get('devices')
  @RequirePermissions('attendance:read')
  async listDevices(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'deviceCode',
        'name',
        'branchName',
        'location',
        'deviceType',
        'status',
        'enrolledUsersCount',
        'lastSyncAt',
        'createdAt',
      ],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const deviceType = asCleanString(query.category, 40) || asCleanString(query.deviceType, 40);
    if (deviceType && deviceType !== 'All') filter.deviceType = deviceType;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { deviceCode: rx },
        { name: rx },
        { location: rx },
        { branchName: rx },
        { ipAddress: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.deviceModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.deviceModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('devices')
  @RequirePermissions('attendance:write')
  async createDevice(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const name = asCleanString(body?.name, 80);
    const deviceCode = asCleanString(body?.deviceCode, 30).toUpperCase();
    if (!name || !deviceCode)
      throw new BadRequestException('Device name and device code are required.');

    let branchObj: Types.ObjectId | undefined;
    let branchName = 'Flagship';
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64) || auth.branchId;
    if (bId && Types.ObjectId.isValid(bId)) {
      const br = await this.branchModel
        .findOne({ _id: new Types.ObjectId(bId), tenantId: tenantObj })
        .lean()
        .exec();
      if (br) {
        branchObj = br._id as Types.ObjectId;
        branchName = br.name;
      }
    }

    const allowedTypes = [
      'Face ID Terminal',
      'Fingerprint Scanner',
      'RFID Badge Reader',
      'POS Kiosk',
      'Mobile Geofence',
    ] as const;
    const deviceType = allowedTypes.includes(body?.deviceType as (typeof allowedTypes)[number])
      ? (body.deviceType as (typeof allowedTypes)[number])
      : 'Face ID Terminal';

    const created = await this.deviceModel.create({
      tenantId: tenantObj,
      branchId: branchObj,
      branchName,
      deviceCode,
      name,
      location: asCleanString(body?.location, 80) || 'Staff Entrance',
      deviceType,
      ipAddress: asCleanString(body?.ipAddress, 45) || '192.168.10.25',
      firmwareVersion: asCleanString(body?.firmwareVersion, 30) || 'v4.2.1',
      enrolledUsersCount: Math.max(0, asPositiveNumber(body?.enrolledUsersCount, 6)),
      status: body?.status === 'Offline' || body?.status === 'Maintenance' ? body.status : 'Online',
      lastSyncAt: new Date(),
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'AttendanceDevice',
      resourceId: created.deviceCode,
      summary: `Registered attendance terminal ${created.name} (${created.deviceType})`,
    });
    return created;
  }

  @Patch('devices/:id')
  @RequirePermissions('attendance:write')
  async updateDevice(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid device id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.location !== undefined) update.location = asCleanString(body.location, 80);
    if (body.ipAddress !== undefined) update.ipAddress = asCleanString(body.ipAddress, 45);
    if (body.firmwareVersion !== undefined)
      update.firmwareVersion = asCleanString(body.firmwareVersion, 30);
    if (body.enrolledUsersCount !== undefined)
      update.enrolledUsersCount = Math.max(0, asPositiveNumber(body.enrolledUsersCount, 0));
    if (body.status === 'Online' || body.status === 'Offline' || body.status === 'Maintenance')
      update.status = body.status;

    return this.deviceModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(auth.activeTenantId),
          ...this.branchScope(auth),
        },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Post('devices/:id/sync')
  @RequirePermissions('attendance:write')
  async syncDevice(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid device id');
    const updated = await this.deviceModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(auth.activeTenantId),
          ...this.branchScope(auth),
        },
        { $set: { lastSyncAt: new Date(), status: 'Online' } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Device not found.');
    return updated;
  }

  @Delete('devices/:id')
  @RequirePermissions('attendance:write')
  async deleteDevice(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid device id');
    await this.deviceModel
      .deleteOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    return { ok: true };
  }
}
