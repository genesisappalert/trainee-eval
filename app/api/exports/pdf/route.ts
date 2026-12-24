import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { auth } from '@/lib/auth';
import connectDB from '@/lib/db';
import { Appraisal, SupervisorSheet, AuditLog } from '@/lib/models';
import {
  buildPdfInputFromAppraisal,
  renderAppraisalPdfBuffer,
} from '@/lib/documents/pdfGenerator';
import { hasHrViewerAccess, resolveCallerAuth } from '@/lib/security';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    const caller = await resolveCallerAuth(session);
    if (!caller) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const appraisalId = searchParams.get('appraisalId');
    const cycleId = searchParams.get('cycleId');
    const idsParam = searchParams.get('ids');
    const statusParam = searchParams.get('status') || 'complete';
    const viewParam = searchParams.get('viewMode');
    const viewMode: 'both' | 'supervisor' | 'trainee' =
      viewParam === 'supervisor' || viewParam === 'trainee' ? viewParam : 'both';
    const isHr = hasHrViewerAccess(caller.roles);
    const isHrCopy = isHr && searchParams.get('isHrCopy') !== 'false';
    const forceDownload = searchParams.get('download') === '1' || searchParams.get('download') === 'true';

    const filter: Record<string, unknown> = { voidedAt: null };

    if (appraisalId) {
      if (!mongoose.Types.ObjectId.isValid(appraisalId)) {
        return NextResponse.json({ error: 'Invalid appraisalId provided' }, { status: 400 });
      }
      filter._id = appraisalId;
    } else if (idsParam) {
      if (!isHr) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const idList = idsParam
        .split(',')
        .map((s) => s.trim())
        .filter((s) => mongoose.Types.ObjectId.isValid(s));
      if (idList.length === 0) {
        return NextResponse.json({ error: 'No valid appraisal IDs provided' }, { status: 400 });
      }
      filter._id = { $in: idList };
    } else if (cycleId) {
      if (!isHr) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!mongoose.Types.ObjectId.isValid(cycleId)) {
        return NextResponse.json({ error: 'Invalid cycleId provided' }, { status: 400 });
      }
      filter.cycleId = cycleId;
      if (statusParam === 'complete') {
        filter.status = { $in: ['complete', 'printed'] };
      } else if (statusParam !== 'all') {
        filter.status = statusParam;
      }
    } else {
      return NextResponse.json(
        { error: 'Please specify ?appraisalId, ?cycleId, or ?ids parameter' },
        { status: 400 }
      );
    }

    const appraisals = await Appraisal.find(filter)
      .populate('cycleId')
      .populate('traineeSheetId')
      .populate('supervisorSheetId')
      .populate('supervisorId', 'name staffId email department location savedSignatureKey')
      .sort({ traineeName: 1 });

    if (appraisals.length === 0) {
      return NextResponse.json({ error: 'No matching appraisal records found' }, { status: 404 });
    }

    // Enforce authorization if single appraisal accessed by non-HR supervisor
    if (!isHr) {
      const target = appraisals[0] as unknown as {
        supervisorId?: { _id?: { toString(): string }; toString(): string } | string | null;
      };
      const supId =
        typeof target.supervisorId === 'string'
          ? target.supervisorId
          : target.supervisorId?._id?.toString() || target.supervisorId?.toString();
      if (supId !== caller.userId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const appraisalIds = appraisals.map((a) => a._id);
    const allSupSheets = await SupervisorSheet.find({ appraisalId: { $in: appraisalIds } }).sort({
      updatedAt: 1,
    });
    const supSheetsByAppraisal = new Map<string, Array<{ answers?: Record<string, unknown> }>>();
    for (const s of allSupSheets) {
      const key = s.appraisalId.toString();
      if (!supSheetsByAppraisal.has(key)) supSheetsByAppraisal.set(key, []);
      supSheetsByAppraisal.get(key)!.push(s);
    }

    const pdfInputs = appraisals.map((a) =>
      buildPdfInputFromAppraisal(a, supSheetsByAppraisal.get(a._id.toString()) || [], { isHrCopy })
    );

    const pdfBuffer = await renderAppraisalPdfBuffer(pdfInputs, viewMode);

    let filename = 'Genesis_Appraisal_Bundle.pdf';
    if (pdfInputs.length === 1) {
      const cleanName = pdfInputs[0].appraisal.traineeName.replace(/[/\\?%*:|"<>]/g, '_').trim();
      const cleanId = pdfInputs[0].appraisal.traineeStaffId.replace(/[/\\?%*:|"<>]/g, '_').trim();
      filename = `${cleanName} (${cleanId}) - Performance Appraisal.pdf`;
    } else if (pdfInputs[0]?.appraisal.cohort) {
      const safeCohort = pdfInputs[0].appraisal.cohort.replace(/[/\\?%*:|"<>]/g, '_').trim();
      filename = `Genesis_Appraisals_${safeCohort}.pdf`.replace(/\s+/g, '_');
    }

    if (isHr) {
      try {
        await AuditLog.create({
          actorId: caller.userId,
          actorRole: caller.roles.includes('superadmin') ? 'superadmin' : 'hr_admin',
          action: pdfInputs.length > 1 ? 'bulk_pdf_exported' : 'pdf_exported',
          entity: 'appraisal_pdf',
          entityId: appraisalId || cycleId || 'custom_selection',
          targetType: appraisalId ? 'appraisal' : 'cycle',
          targetId: appraisalId || cycleId || '',
          cycleId: cycleId && mongoose.Types.ObjectId.isValid(cycleId) ? cycleId : null,
          metadata: {
            recordCount: pdfInputs.length,
            viewMode,
            isHrCopy,
          },
        });
      } catch (e) {
        console.warn('Audit log warning during PDF export:', e);
      }
    }

    const dispositionType = forceDownload ? 'attachment' : 'inline';

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${dispositionType}; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Internal server error';
    console.error('Error generating vector PDF export:', error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
