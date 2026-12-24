import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '@/lib/db';
import { TraineeSheet, Appraisal, Cycle, User, AuditLog } from '@/lib/models';
import { createHash, randomBytes } from 'crypto';
import { pickAllowedAnswers, sanitizeSignatureSrc, TRAINEE_ALLOWED_KEYS } from '@/lib/security';

// POST /api/trainee/submit — Submit a completed trainee sheet
export async function POST(request: NextRequest) {
  try {
    await connectDB();
    const body = await request.json();
    const { token, signatureDataUrl, answers } = body;

    if (!token) {
      return NextResponse.json({ error: 'Token required' }, { status: 400 });
    }

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const sheet = await TraineeSheet.findOne({ tokenHash });

    if (!sheet) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 404 });
    }

    if (sheet.status === 'submitted') {
      return NextResponse.json({ error: 'Already submitted' }, { status: 400 });
    }

    const appraisal = await Appraisal.findById(sheet.appraisalId);
    if (!appraisal || appraisal.voidedAt) {
      return NextResponse.json({ error: 'Appraisal not found' }, { status: 404 });
    }

    const cycle = await Cycle.findById(appraisal.cycleId);
    if (!cycle || cycle.status !== 'open') {
      return NextResponse.json({ error: 'Cycle is not open' }, { status: 403 });
    }

    const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '';
    const now = new Date();

    // Merge any final answers (strict allowlist) and normalize comment keys
    const safeIncoming = pickAllowedAnswers(answers, TRAINEE_ALLOWED_KEYS);
    const mergedAnswers: Record<string, string | number> = {
      ...(sheet.answers || {}),
      ...safeIncoming,
    };
    for (let i = 1; i <= 5; i++) {
      const cVal = mergedAnswers[`t_c${i}`] ?? mergedAnswers[`t_r${i}_comment`];
      if (cVal !== undefined) {
        mergedAnswers[`t_c${i}`] = cVal;
        mergedAnswers[`t_r${i}_comment`] = cVal;
      }
    }
    const safeSignature = sanitizeSignatureSrc(signatureDataUrl);
    if (safeSignature) {
      mergedAnswers.t_signature = safeSignature;
      mergedAnswers.t_signature_svg = safeSignature;
      sheet.signatureKey = safeSignature;
      sheet.signedAt = now;
    }
    if (!mergedAnswers.t_signature_date) {
      mergedAnswers.t_signature_date = now.toISOString().split('T')[0];
    }

    sheet.answers = mergedAnswers;
    sheet.markModified('answers');
    sheet.status = 'submitted';
    sheet.submittedAt = now;
    sheet.submitIp = ip;
    await sheet.save();

    // Update appraisal identity & status
    if (typeof mergedAnswers.t_name === 'string' && mergedAnswers.t_name) appraisal.traineeName = mergedAnswers.t_name;
    if (typeof mergedAnswers.t_staff_id === 'string' && mergedAnswers.t_staff_id) {
      appraisal.traineeStaffId = mergedAnswers.t_staff_id.trim().toUpperCase();
    }
    if (typeof mergedAnswers.t_email === 'string' && mergedAnswers.t_email) appraisal.traineeEmail = mergedAnswers.t_email;
    if (typeof mergedAnswers.t_department === 'string' && mergedAnswers.t_department) appraisal.department = mergedAnswers.t_department;
    if (typeof mergedAnswers.t_location === 'string' && mergedAnswers.t_location) appraisal.location = mergedAnswers.t_location;
    if (
      typeof mergedAnswers.t_supervisor === 'string' &&
      mergedAnswers.t_supervisor !== 'unassigned' &&
      mongoose.Types.ObjectId.isValid(mergedAnswers.t_supervisor)
    ) {
      const supUser = await User.findOne({ _id: mergedAnswers.t_supervisor, roles: 'supervisor', active: true }).select('_id');
      if (supUser) {
        appraisal.supervisorId = supUser._id;
        appraisal.flags = appraisal.flags.filter((f: string) => f !== 'unassigned');
      }
    }
    appraisal.flags = appraisal.flags.filter((f: string) => f !== 'unmatched');

    // Generate unique private supervisor evaluation token if not already present
    if (!appraisal.supervisorEvalToken) {
      const supToken = randomBytes(16).toString('hex');
      appraisal.supervisorEvalToken = supToken;
      appraisal.supervisorEvalTokenHash = createHash('sha256').update(supToken).digest('hex');
    }

    appraisal.status = 'awaiting_supervisor';
    appraisal.traineeSubmittedAt = now;
    await appraisal.save();

    await AuditLog.create({
      actorType: 'trainee',
      actorId: appraisal.traineeStaffId || appraisal._id.toString(),
      actorRole: 'trainee',
      action: 'trainee_sheet_submitted',
      targetType: 'appraisal',
      targetId: appraisal._id.toString(),
      cycleId: cycle._id,
      metadata: {
        traineeStaffId: appraisal.traineeStaffId,
        traineeName: appraisal.traineeName,
        overallRating: mergedAnswers.t_overall,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Your appraisal has been submitted successfully.',
      supervisorToken: appraisal.supervisorEvalToken,
      appraisalId: appraisal._id.toString(),
    });
  } catch (error) {
    console.error('Error submitting trainee sheet:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
