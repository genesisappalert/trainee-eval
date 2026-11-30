import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import connectDB from '@/lib/db';
import { User, AuditLog } from '@/lib/models';
import bcrypt from 'bcryptjs';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userRoles = (session.user as any).roles || [];
    if (!userRoles.includes('hr_admin') && !userRoles.includes('superadmin')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await connectDB();
    const callerId = session.user.id;
    const dbCaller = callerId ? await User.findById(callerId).select('roles') : null;
    const callerRoles = dbCaller
      ? Array.from(dbCaller.roles).map(String)
      : (((session.user as { roles?: string[] }).roles) || []);
    const isCallerSuperAdmin = callerRoles.includes('superadmin');
    const isCallerHrAdmin = callerRoles.includes('hr_admin');

    if (!isCallerSuperAdmin && !isCallerHrAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    const { action } = body;

    const user = await User.findById(id);
    if (!user) {
      return NextResponse.json({ error: 'Supervisor not found' }, { status: 404 });
    }

    // Protect existing superadmins from non-root modification
    if (user.roles.includes('superadmin') && !isCallerSuperAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: Only Root (Superadmin) users can modify Root accounts.' },
        { status: 403 }
      );
    }

    if (action === 'promote_to_root') {
      if (!isCallerSuperAdmin) {
        return NextResponse.json(
          { error: 'Forbidden: Only Root (Superadmin) users can upgrade supervisors to Root.' },
          { status: 403 }
        );
      }

      if (!user.active) {
        return NextResponse.json(
          { error: 'Cannot upgrade a deactivated supervisor to Root. Activate the account first.' },
          { status: 400 }
        );
      }

      const currentRoles = Array.from(user.roles || []).map(String);
      if (!currentRoles.includes('supervisor')) currentRoles.push('supervisor');
      if (!currentRoles.includes('hr_admin')) currentRoles.push('hr_admin');
      if (!currentRoles.includes('superadmin')) currentRoles.push('superadmin');
      user.roles = currentRoles as ('supervisor' | 'hr_admin' | 'hr_viewer' | 'superadmin')[];

      let issuedTempPassword: string | undefined;
      if (typeof body.password === 'string' && body.password.trim().length > 0) {
        const rawPass = body.password.trim();
        if (rawPass.length < 6) {
          return NextResponse.json(
            { error: 'Admin password must be at least 6 characters long.' },
            { status: 400 }
          );
        }
        user.passwordHash = await bcrypt.hash(rawPass, 10);
        user.mustChangePassword = false;
        issuedTempPassword = rawPass;
      } else if (body.generatePassword) {
        issuedTempPassword = `Gen#${Math.floor(100000 + Math.random() * 900000)}!`;
        user.passwordHash = await bcrypt.hash(issuedTempPassword, 10);
        user.mustChangePassword = false;
      }

      user.failedLogins = 0;
      user.lockedUntil = null;
      await user.save();

      await AuditLog.create({
        actorId: callerId,
        actorRole: 'superadmin',
        action: 'supervisor_promoted_to_root',
        targetType: 'user',
        targetId: user._id.toString(),
        metadata: {
          staffId: user.staffId,
          name: user.name,
          passwordIssued: Boolean(issuedTempPassword),
        },
      });

      return NextResponse.json({
        success: true,
        message: `${user.name} has been upgraded to Root (Superadmin).`,
        roles: Array.from(user.roles).map(String),
        tempPassword: issuedTempPassword || null,
      });
    }

    if (action === 'revoke_root') {
      if (!isCallerSuperAdmin) {
        return NextResponse.json(
          { error: 'Forbidden: Only Root (Superadmin) users can revoke Root privileges.' },
          { status: 403 }
        );
      }

      if (user._id.toString() === callerId) {
        return NextResponse.json(
          { error: 'You cannot revoke your own Root privileges.' },
          { status: 400 }
        );
      }

      const activeSuperAdminCount = await User.countDocuments({
        roles: 'superadmin',
        active: true,
        _id: { $ne: user._id },
      });
      if (activeSuperAdminCount === 0) {
        return NextResponse.json(
          { error: 'Cannot revoke the sole active Root (Superadmin) in the system.' },
          { status: 400 }
        );
      }

      const nextRoles = Array.from(user.roles || [])
        .map(String)
        .filter((r) => r !== 'superadmin' && r !== 'hr_admin');
      if (!nextRoles.includes('supervisor')) nextRoles.push('supervisor');
      user.roles = nextRoles as ('supervisor' | 'hr_admin' | 'hr_viewer' | 'superadmin')[];
      await user.save();

      await AuditLog.create({
        actorId: callerId,
        actorRole: 'superadmin',
        action: 'supervisor_root_revoked',
        targetType: 'user',
        targetId: user._id.toString(),
        metadata: {
          staffId: user.staffId,
          name: user.name,
        },
      });

      return NextResponse.json({
        success: true,
        message: `Root privileges revoked for ${user.name}.`,
        roles: Array.from(user.roles).map(String),
      });
    }

    if (action === 'regenerate_access_code') {
      const rand = Math.floor(100000 + Math.random() * 900000);
      const newCode = body.customCode?.trim().toUpperCase() || `SUP-${rand}`;
      user.accessCode = newCode;
      user.failedLogins = 0;
      user.lockedUntil = null;
      await user.save();

      await AuditLog.create({
        actorId: session.user.id,
        actorRole: 'hr_admin',
        action: 'supervisor_access_code_regenerated',
        targetType: 'user',
        targetId: user._id.toString(),
        metadata: { staffId: user.staffId, accessCode: newCode },
      });

      return NextResponse.json({
        success: true,
        message: 'Access code regenerated successfully',
        accessCode: newCode,
      });
    }

    if (action === 'reset_password') {
      const tempPassword = 'Genesis' + Math.floor(1000 + Math.random() * 9000) + '!';
      const passwordHash = await bcrypt.hash(tempPassword, 10);
      user.passwordHash = passwordHash;
      user.mustChangePassword = true;
      user.failedLogins = 0;
      user.lockedUntil = null;
      await user.save();

      await AuditLog.create({
        actorId: session.user.id,
        actorRole: 'hr_admin',
        action: 'supervisor_password_reset',
        targetType: 'user',
        targetId: user._id.toString(),
        metadata: { staffId: user.staffId },
      });

      return NextResponse.json({
        success: true,
        message: 'Password reset successfully',
        tempPassword,
      });
    }

    if (action === 'unlock') {
      user.failedLogins = 0;
      user.lockedUntil = null;
      await user.save();

      await AuditLog.create({
        actorId: session.user.id,
        actorRole: 'hr_admin',
        action: 'supervisor_unlocked',
        targetType: 'user',
        targetId: user._id.toString(),
      });

      return NextResponse.json({ success: true, message: 'Account unlocked' });
    }

    if (action === 'toggle_active') {
      if (user.active && user._id.toString() === callerId) {
        return NextResponse.json({ error: 'You cannot deactivate your own account.' }, { status: 400 });
      }
      if (user.active && user.roles.includes('superadmin')) {
        const activeSuperAdminCount = await User.countDocuments({
          roles: 'superadmin',
          active: true,
          _id: { $ne: user._id },
        });
        if (activeSuperAdminCount === 0) {
          return NextResponse.json(
            { error: 'Cannot deactivate the sole active Root (Superadmin) in the system.' },
            { status: 400 }
          );
        }
      }

      user.active = !user.active;
      await user.save();

      await AuditLog.create({
        actorId: session.user.id,
        actorRole: isCallerSuperAdmin ? 'superadmin' : 'hr_admin',
        action: user.active ? 'supervisor_activated' : 'supervisor_deactivated',
        targetType: 'user',
        targetId: user._id.toString(),
      });

      return NextResponse.json({ success: true, active: user.active });
    }

    // Update profile
    if (body.name) user.name = body.name.trim();
    if (body.department) user.department = body.department.trim();
    if (body.location) user.location = body.location.trim();
    await user.save();

    return NextResponse.json({ success: true, user });
  } catch (error: any) {
    console.error('Error updating supervisor:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
