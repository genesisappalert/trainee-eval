import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { auth } from '@/lib/auth';
import connectDB from '@/lib/db';
import { Cycle, Appraisal, User, TraineeSheet, SupervisorSheet, AuditLog } from '@/lib/models';
import { hasAdminAccess, isSuperAdminRole, resolveCallerAuth } from '@/lib/security';
import { createHash, randomBytes } from 'crypto';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    const caller = await resolveCallerAuth(session);
    if (!caller) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!hasAdminAccess(caller.roles)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid cycle ID' }, { status: 400 });
    }

    const cycle = await Cycle.findById(id);
    if (!cycle) {
      return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });
    }

    // Fetch appraisals
    const appraisals = await Appraisal.find({ cycleId: cycle._id, voidedAt: null })
      .populate('supervisorId', 'name staffId email department')
      .populate('traineeSheetId')
      .populate('supervisorSheetId')
      .sort({ createdAt: -1 });

    // Aggregate summary counters (PRD A-12)
    const counters = {
      total: appraisals.length,
      traineeDraft: appraisals.filter((a) => a.status === 'trainee_draft').length,
      awaitingSupervisor: appraisals.filter((a) => a.status === 'awaiting_supervisor').length,
      supervisorDraft: appraisals.filter((a) => a.status === 'supervisor_draft').length,
      complete: appraisals.filter((a) => a.status === 'complete' || a.status === 'printed').length,
      needsReassignment: appraisals.filter((a) => a.status === 'needs_reassignment' || a.flags.includes('needs_reassignment')).length,
      unassigned: appraisals.filter((a) => a.flags.includes('unassigned')).length,
      duplicate: appraisals.filter((a) => a.flags.includes('duplicate')).length,
    };

    const now = new Date().getTime();
    const rows = await Promise.all(
      appraisals.map(async (a) => {
        const sup = a.supervisorId as any;
        const tSheet = a.traineeSheetId as any;
        const sSheet = a.supervisorSheetId as any;

        // Ensure every appraisal has a supervisorEvalToken so HR or trainee can share it anytime
        if (!a.supervisorEvalToken) {
          const supToken = randomBytes(16).toString('hex');
          a.supervisorEvalToken = supToken;
          a.supervisorEvalTokenHash = createHash('sha256').update(supToken).digest('hex');
          await Appraisal.updateOne(
            { _id: a._id },
            {
              $set: {
                supervisorEvalToken: a.supervisorEvalToken,
                supervisorEvalTokenHash: a.supervisorEvalTokenHash,
              },
            }
          );
        }

        let daysOutstanding = 0;
        if (a.traineeSubmittedAt && a.status !== 'complete') {
          const submitted = new Date(a.traineeSubmittedAt).getTime();
          daysOutstanding = Math.floor((now - submitted) / (1000 * 60 * 60 * 24));
        }

        const directSupervisorName =
          sSheet?.answers?.s_signature_name ||
          tSheet?.answers?.t_supervisor_other ||
          null;

        return {
          _id: a._id.toString(),
          traineeStaffId: a.traineeStaffId,
          traineeName: a.traineeName,
          traineeEmail: a.traineeEmail,
          department: a.department,
          location: a.location,
          supervisor: sup
            ? { _id: sup._id.toString(), name: sup.name, staffId: sup.staffId, email: sup.email }
            : directSupervisorName
            ? { _id: '', name: String(directSupervisorName), staffId: 'Direct Link', email: '' }
            : null,
          status: a.status,
          flags: a.flags,
          traineeSubmittedAt: a.traineeSubmittedAt,
          supervisorSubmittedAt: a.supervisorSubmittedAt,
          daysOutstanding,
          hasTraineeSheet: !!tSheet,
          hasSupervisorSheet: !!sSheet,
          traineeOverall: tSheet?.answers?.t_overall || null,
          supervisorOverall: sSheet?.answers?.s_overall || null,
          releaseWithheld: a.releaseWithheld,
          supervisorToken: a.supervisorEvalToken || null,
          supervisorEvalToken: a.supervisorEvalToken || null,
        };
      })
    );

    // Supervisors for reassign picker
    const allSupervisors = await User.find({ roles: 'supervisor', active: true })
      .select('name staffId department');

    return NextResponse.json({
      cycle: {
        _id: cycle._id.toString(),
        name: cycle.name,
        slug: cycle.slug,
        cohort: cycle.cohort,
        status: cycle.status,
        traineeDeadline: cycle.traineeDeadline,
        supervisorDeadline: cycle.supervisorDeadline,
      },
      counters,
      rows,
      supervisors: allSupervisors,
    });
  } catch (error: any) {
    console.error('Error fetching tracker data:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST: Actions on trainee record (Reassign, Reopen, Reissue Link, Withhold)
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    const caller = await resolveCallerAuth(session);
    if (!caller) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!hasAdminAccess(caller.roles)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid cycle ID' }, { status: 400 });
    }
    const body = await request.json();
    const { action, appraisalId } = body;
    const actorRole = isSuperAdminRole(caller.roles) ? 'superadmin' : 'hr_admin';

    if (action === 'bulk_delete') {
      const rawIds = Array.isArray(body.appraisalIds) ? body.appraisalIds : [];
      const validIds = rawIds.filter((x: unknown) => typeof x === 'string' && mongoose.Types.ObjectId.isValid(x));
      if (validIds.length === 0) {
        return NextResponse.json({ error: 'Select at least one valid response to delete.' }, { status: 400 });
      }
      const reason = typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 500)
        : 'Batch deleted by HR Admin';

      const matching = await Appraisal.find({
        _id: { $in: validIds },
        cycleId: id,
        voidedAt: null,
      }).select('_id traineeName traineeStaffId');

      if (matching.length === 0) {
        return NextResponse.json({ error: 'No matching active responses found.' }, { status: 404 });
      }

      const now = new Date();
      await Appraisal.updateMany(
        { _id: { $in: matching.map((m) => m._id) } },
        {
          $set: {
            voidedAt: now,
            voidReason: reason,
            supervisorEvalToken: null,
            supervisorEvalTokenHash: null,
          },
        }
      );

      await AuditLog.create({
        actorId: caller.userId,
        actorRole,
        action: 'appraisals_bulk_deleted',
        targetType: 'cycle',
        targetId: id,
        cycleId: id,
        metadata: {
          count: matching.length,
          reason,
          traineeStaffIds: matching.map((m) => m.traineeStaffId),
        },
      });

      return NextResponse.json({
        success: true,
        deletedCount: matching.length,
        message: `Deleted ${matching.length} response(s).`,
      });
    }

    if (!appraisalId || !mongoose.Types.ObjectId.isValid(String(appraisalId))) {
      return NextResponse.json({ error: 'Valid appraisalId is required' }, { status: 400 });
    }

    const appraisal = await Appraisal.findOne({ _id: appraisalId, cycleId: id, voidedAt: null });
    if (!appraisal) {
      return NextResponse.json({ error: 'Appraisal not found' }, { status: 404 });
    }

    if (action === 'delete') {
      const reason = typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 500)
        : 'Deleted by HR Admin';
      appraisal.voidedAt = new Date();
      appraisal.voidReason = reason;
      appraisal.supervisorEvalToken = null;
      appraisal.supervisorEvalTokenHash = null;
      await appraisal.save();

      await AuditLog.create({
        actorId: caller.userId,
        actorRole,
        action: 'appraisal_deleted',
        targetType: 'appraisal',
        targetId: appraisal._id.toString(),
        cycleId: appraisal.cycleId,
        metadata: {
          traineeName: appraisal.traineeName,
          traineeStaffId: appraisal.traineeStaffId,
          reason,
        },
      });

      return NextResponse.json({
        success: true,
        message: `Response for ${appraisal.traineeName || appraisal.traineeStaffId} deleted.`,
      });
    }

    if (action === 'reassign') {
      const { newSupervisorId, reason } = body;
      if (!newSupervisorId || !mongoose.Types.ObjectId.isValid(String(newSupervisorId))) {
        return NextResponse.json({ error: 'Valid supervisor ID is required' }, { status: 400 });
      }
      const targetSup = await User.findOne({ _id: newSupervisorId, roles: 'supervisor', active: true }).select('_id');
      if (!targetSup) {
        return NextResponse.json({ error: 'Target supervisor not found or inactive' }, { status: 404 });
      }
      const oldSupervisorId = appraisal.supervisorId;
      appraisal.supervisorId = targetSup._id;
      // Clear reassignment flags
      appraisal.flags = appraisal.flags.filter(
        (f: string) => f !== 'needs_reassignment' && f !== 'unassigned'
      );
      if (appraisal.status === 'needs_reassignment') {
        appraisal.status = 'awaiting_supervisor';
      }
      await appraisal.save();

      await AuditLog.create({
        actorId: caller.userId,
        actorRole,
        action: 'supervisor_reassigned',
        targetType: 'appraisal',
        targetId: appraisal._id.toString(),
        cycleId: appraisal.cycleId,
        metadata: { oldSupervisorId, newSupervisorId, reason },
      });

      return NextResponse.json({ success: true, message: 'Supervisor reassigned successfully' });
    }

    if (action === 'reopen') {
      const { target, reason } = body; // target: 'trainee' | 'supervisor'
      if (!reason) {
        return NextResponse.json({ error: 'Reason for reopening is mandatory' }, { status: 400 });
      }

      if (target === 'supervisor') {
        appraisal.status = 'awaiting_supervisor';
        if (appraisal.supervisorSheetId) {
          await SupervisorSheet.findByIdAndUpdate(appraisal.supervisorSheetId, { status: 'reopened' });
        }
      } else {
        appraisal.status = 'reopened';
        if (appraisal.traineeSheetId) {
          await TraineeSheet.findByIdAndUpdate(appraisal.traineeSheetId, { status: 'reopened' });
        }
      }
      await appraisal.save();

      await AuditLog.create({
        actorId: caller.userId,
        actorRole,
        action: target === 'supervisor' ? 'supervisor_sheet_reopened' : 'trainee_sheet_reopened',
        targetType: 'appraisal',
        targetId: appraisal._id.toString(),
        cycleId: appraisal.cycleId,
        metadata: { target, reason },
      });

      return NextResponse.json({ success: true, message: `${target} sheet reopened for editing` });
    }

    if (action === 'reissue_link') {
      // Reissue trainee link token (A-19)
      const newToken = randomBytes(16).toString('hex');
      const tokenHash = createHash('sha256').update(newToken).digest('hex');

      if (appraisal.traineeSheetId) {
        await TraineeSheet.findByIdAndUpdate(appraisal.traineeSheetId, { tokenHash });
      }

      if (!appraisal.supervisorEvalToken) {
        const supToken = randomBytes(16).toString('hex');
        appraisal.supervisorEvalToken = supToken;
        appraisal.supervisorEvalTokenHash = createHash('sha256').update(supToken).digest('hex');
        await appraisal.save();
      }

      await AuditLog.create({
        actorId: caller.userId,
        actorRole,
        action: 'trainee_link_reissued',
        targetType: 'appraisal',
        targetId: appraisal._id.toString(),
        cycleId: appraisal.cycleId,
        metadata: { traineeEmail: appraisal.traineeEmail },
      });

      const cycle = await Cycle.findById(appraisal.cycleId);
      const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
      const resumeUrl = `${baseUrl}/a/${cycle?.slug}#${newToken}`;
      const supervisorUrl = `${baseUrl}/s/${appraisal.supervisorEvalToken}`;

      return NextResponse.json({
        success: true,
        message: 'New trainee access link generated',
        token: newToken,
        resumeUrl,
        supervisorToken: appraisal.supervisorEvalToken,
        supervisorUrl,
      });
    }

    if (action === 'reissue_supervisor_link') {
      const supToken = randomBytes(16).toString('hex');
      appraisal.supervisorEvalToken = supToken;
      appraisal.supervisorEvalTokenHash = createHash('sha256').update(supToken).digest('hex');
      await appraisal.save();

      await AuditLog.create({
        actorId: caller.userId,
        actorRole,
        action: 'supervisor_link_reissued',
        targetType: 'appraisal',
        targetId: appraisal._id.toString(),
        cycleId: appraisal.cycleId,
        metadata: { traineeName: appraisal.traineeName, traineeStaffId: appraisal.traineeStaffId },
      });

      const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
      const supervisorUrl = `${baseUrl}/s/${supToken}`;

      return NextResponse.json({
        success: true,
        message: 'New supervisor evaluation link generated',
        supervisorToken: supToken,
        supervisorUrl,
      });
    }

    if (action === 'toggle_withhold') {
      appraisal.releaseWithheld = !appraisal.releaseWithheld;
      await appraisal.save();
      return NextResponse.json({ success: true, releaseWithheld: appraisal.releaseWithheld });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error: any) {
    console.error('Error performing tracker action:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
