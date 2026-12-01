import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { auth } from '@/lib/auth';
import connectDB from '@/lib/db';
import { Cycle, User, AuditLog } from '@/lib/models';
import { hasAdminAccess, isSuperAdminRole, resolveCallerAuth } from '@/lib/security';

const ALLOWED_CYCLE_STATUSES = new Set(['draft', 'open', 'closed', 'archived']);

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
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await connectDB();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid cycle ID' }, { status: 400 });
    }

    const cycle = await Cycle.findById(id).populate('supervisorIds', 'name staffId email department');
    if (!cycle) {
      return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });
    }

    // Also get all available supervisors for assigning to cycle
    const allSupervisors = await User.find({ roles: 'supervisor', active: true })
      .select('name staffId email department');

    return NextResponse.json({ cycle, allSupervisors });
  } catch (error: any) {
    console.error('Error getting cycle:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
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

    const cycle = await Cycle.findById(id);
    if (!cycle) {
      return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });
    }

    if (body.name) cycle.name = String(body.name).trim();
    if (body.cohort) cycle.cohort = String(body.cohort).trim();
    if (body.status) {
      if (!ALLOWED_CYCLE_STATUSES.has(String(body.status))) {
        return NextResponse.json({ error: 'Invalid cycle status' }, { status: 400 });
      }
      cycle.status = body.status;
    }
    if (body.opensAt) cycle.opensAt = new Date(body.opensAt);
    if (body.traineeDeadline) cycle.traineeDeadline = new Date(body.traineeDeadline);
    if (body.supervisorDeadline) cycle.supervisorDeadline = new Date(body.supervisorDeadline);
    if (Array.isArray(body.supervisorIds)) {
      cycle.supervisorIds = body.supervisorIds.filter(
        (sid: unknown) => typeof sid === 'string' && mongoose.Types.ObjectId.isValid(sid)
      );
    }
    if (typeof body.resultsReleased === 'boolean') cycle.resultsReleased = body.resultsReleased;

    await cycle.save();

    await AuditLog.create({
      actorId: caller.userId,
      actorRole: isSuperAdminRole(caller.roles) ? 'superadmin' : 'hr_admin',
      action: 'cycle_updated',
      targetType: 'cycle',
      targetId: cycle._id.toString(),
      cycleId: cycle._id,
      metadata: { updatedFields: Object.keys(body) },
    });

    return NextResponse.json({ success: true, cycle });
  } catch (error: any) {
    console.error('Error updating cycle:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
