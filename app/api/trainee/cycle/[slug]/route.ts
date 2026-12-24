import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '@/lib/db';
import { Cycle, Appraisal, TraineeSheet, User, FormVersion, AppraisalFlag } from '@/lib/models';
import { createHash, randomBytes } from 'crypto';
import { pickAllowedAnswers, TRAINEE_ALLOWED_KEYS } from '@/lib/security';

// GET /api/trainee/cycle/[slug] — Get cycle info + supervisor list for trainee form
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    await connectDB();
    const { slug } = await params;

    const cycle = await Cycle.findOne({ slug }).populate('traineeFormVersionId');
    if (!cycle) {
      return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });
    }

    // Check if cycle is open
    const now = new Date();
    if (cycle.status !== 'open') {
      return NextResponse.json({
        error: 'cycle_not_open',
        status: cycle.status,
        opensAt: cycle.opensAt,
        traineeDeadline: cycle.traineeDeadline,
        name: cycle.name,
      }, { status: 403 });
    }

    // Get the form version
    const formVersion = await FormVersion.findById(cycle.traineeFormVersionId);

    // Get all active supervisors so any newly created supervisors in the DB are always selectable
    const supervisors = await User.find({
      active: true,
      roles: 'supervisor',
    })
      .select('_id name staffId department')
      .sort({ name: 1 });

    return NextResponse.json({
      cycle: {
        id: cycle._id,
        slug: cycle.slug,
        name: cycle.name,
        cohort: cycle.cohort,
        traineeDeadline: cycle.traineeDeadline,
      },
      formVersion: formVersion,
      supervisors: supervisors.map((s) => ({
        id: s._id.toString(),
        name: s.name,
        staffId: s.staffId,
        department: s.department,
      })),
    });
  } catch (error) {
    console.error('Error fetching cycle:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST /api/trainee/cycle/[slug] — Create or update a trainee draft
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    await connectDB();
    const { slug } = await params;
    const body = await request.json();
    const { token, answers, step } = body;

    const cycle = await Cycle.findOne({ slug, status: 'open' });
    if (!cycle) {
      return NextResponse.json({ error: 'Cycle not open' }, { status: 403 });
    }

    const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '';
    const userAgent = request.headers.get('user-agent') || '';

    // Filter to allowed trainee form fields and sync comment keys
    const normalizedAnswers: Record<string, string | number> = pickAllowedAnswers(answers, TRAINEE_ALLOWED_KEYS);
    for (let i = 1; i <= 5; i++) {
      const cVal = normalizedAnswers[`t_c${i}`] ?? normalizedAnswers[`t_r${i}_comment`];
      if (cVal !== undefined) {
        normalizedAnswers[`t_c${i}`] = cVal;
        normalizedAnswers[`t_r${i}_comment`] = cVal;
      }
    }

    // Resolve validated supervisorId if selected
    let validatedSupId: mongoose.Types.ObjectId | null = null;
    if (
      typeof normalizedAnswers.t_supervisor === 'string' &&
      normalizedAnswers.t_supervisor !== 'unassigned' &&
      mongoose.Types.ObjectId.isValid(normalizedAnswers.t_supervisor)
    ) {
      const supUser = await User.findOne({ _id: normalizedAnswers.t_supervisor, roles: 'supervisor', active: true }).select('_id');
      if (supUser) validatedSupId = supUser._id;
    }

    // If token provided, update existing draft
    if (token && typeof token === 'string') {
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const sheet = await TraineeSheet.findOne({ tokenHash, status: { $in: ['draft', 'reopened'] } });

      if (!sheet) {
        return NextResponse.json({ error: 'Invalid or expired token' }, { status: 404 });
      }

      const appraisal = await Appraisal.findById(sheet.appraisalId);
      if (!appraisal || appraisal.voidedAt || appraisal.cycleId.toString() !== cycle._id.toString()) {
        return NextResponse.json({ error: 'Invalid token for this cycle' }, { status: 403 });
      }

      // Update answers
      sheet.answers = { ...(sheet.answers || {}), ...normalizedAnswers };
      sheet.markModified('answers');
      await sheet.save();

      // Update appraisal identity & supervisor selection
      if (typeof normalizedAnswers.t_name === 'string' && normalizedAnswers.t_name) appraisal.traineeName = normalizedAnswers.t_name;
      if (typeof normalizedAnswers.t_staff_id === 'string' && normalizedAnswers.t_staff_id) {
        appraisal.traineeStaffId = normalizedAnswers.t_staff_id.trim().toUpperCase();
      }
      if (typeof normalizedAnswers.t_department === 'string' && normalizedAnswers.t_department) appraisal.department = normalizedAnswers.t_department;
      if (typeof normalizedAnswers.t_location === 'string' && normalizedAnswers.t_location) appraisal.location = normalizedAnswers.t_location;
      if (typeof normalizedAnswers.t_email === 'string' && normalizedAnswers.t_email) appraisal.traineeEmail = normalizedAnswers.t_email;

      if (normalizedAnswers.t_supervisor === 'unassigned') {
        appraisal.supervisorId = null;
        if (!appraisal.flags.includes('unassigned')) {
          appraisal.flags.push('unassigned');
        }
      } else if (validatedSupId) {
        appraisal.supervisorId = validatedSupId;
        appraisal.flags = appraisal.flags.filter((f: string) => f !== 'unassigned');
      }

      appraisal.flags = appraisal.flags.filter((f: string) => f !== 'unmatched');
      if (!appraisal.supervisorEvalToken) {
        const genToken = randomBytes(16).toString('hex');
        appraisal.supervisorEvalToken = genToken;
        appraisal.supervisorEvalTokenHash = createHash('sha256').update(genToken).digest('hex');
      }
      await appraisal.save();

      return NextResponse.json({
        success: true,
        token,
        supervisorToken: appraisal.supervisorEvalToken || null,
        appraisalId: sheet.appraisalId.toString(),
      });
    }

    // New submission — create appraisal + trainee sheet
    // Generate a private token (128-bit)
    const newToken = randomBytes(16).toString('hex');
    const tokenHash = createHash('sha256').update(newToken).digest('hex');

    const cleanStaffId = normalizedAnswers.t_staff_id ? String(normalizedAnswers.t_staff_id).trim().toUpperCase() : '';

    // Check for duplicates in this cycle
    const flags: AppraisalFlag[] = [];
    if (cleanStaffId) {
      const existing = await Appraisal.findOne({
        cycleId: cycle._id,
        traineeStaffId: cleanStaffId,
        voidedAt: null,
      });
      if (existing) {
        flags.push('duplicate');
      }
    }

    // Handle supervisor
    let supervisorId: mongoose.Types.ObjectId | null = null;
    if (validatedSupId) {
      supervisorId = validatedSupId;
    } else {
      flags.push('unassigned');
    }

    // Create appraisal record with unique private supervisor evaluation token
    const supervisorEvalToken = randomBytes(16).toString('hex');
    const supervisorEvalTokenHash = createHash('sha256').update(supervisorEvalToken).digest('hex');
    const appraisalDoc = await Appraisal.create({
      cycleId: cycle._id,
      traineeStaffId: cleanStaffId,
      traineeName: typeof normalizedAnswers.t_name === 'string' ? normalizedAnswers.t_name : '',
      traineeEmail: typeof normalizedAnswers.t_email === 'string' ? normalizedAnswers.t_email : '',
      department: typeof normalizedAnswers.t_department === 'string' ? normalizedAnswers.t_department : '',
      location: typeof normalizedAnswers.t_location === 'string' ? normalizedAnswers.t_location : '',
      supervisorId,
      supervisorEvalToken,
      supervisorEvalTokenHash,
      status: 'trainee_draft',
      flags,
    } as Record<string, unknown>);
    const appraisal = appraisalDoc as unknown as {
      _id: mongoose.Types.ObjectId;
      traineeSheetId?: mongoose.Types.ObjectId;
      save: () => Promise<unknown>;
    };

    // Create trainee sheet
    const sheet = await TraineeSheet.create({
      appraisalId: appraisal._id,
      formVersionId: cycle.traineeFormVersionId,
      answers: normalizedAnswers,
      status: 'draft',
      tokenHash,
      submitIp: ip,
      userAgent,
    });

    // Link sheet to appraisal
    appraisal.traineeSheetId = sheet._id;
    await appraisal.save();

    return NextResponse.json({
      success: true,
      token: newToken,
      supervisorToken: supervisorEvalToken,
      appraisalId: appraisal._id.toString(),
    });
  } catch (error) {
    console.error('Error saving trainee data:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
