import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { auth } from '@/lib/auth';
import connectDB from '@/lib/db';
import { Appraisal, AuditLog } from '@/lib/models';
import { hasAdminAccess, isSuperAdminRole, resolveCallerAuth } from '@/lib/security';

// DELETE /api/appraisals/[id] — Void / delete an appraisal response (HR Admin / Superadmin only)
export async function DELETE(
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
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid appraisal ID' }, { status: 400 });
    }

    const body = (await request.json().catch(() => ({}))) as { reason?: unknown };
    const reason = typeof body.reason === 'string' && body.reason.trim()
      ? body.reason.trim().slice(0, 500)
      : 'Deleted by HR Admin';

    const appraisal = await Appraisal.findOne({ _id: id, voidedAt: null });
    if (!appraisal) {
      return NextResponse.json({ error: 'Response not found or already deleted' }, { status: 404 });
    }

    appraisal.voidedAt = new Date();
    appraisal.voidReason = reason;
    appraisal.supervisorEvalToken = null;
    appraisal.supervisorEvalTokenHash = null;
    await appraisal.save();

    await AuditLog.create({
      actorId: caller.userId,
      actorRole: isSuperAdminRole(caller.roles) ? 'superadmin' : 'hr_admin',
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
      message: `Response for ${appraisal.traineeName || appraisal.traineeStaffId} has been deleted.`,
    });
  } catch (error) {
    console.error('Error deleting appraisal response:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
