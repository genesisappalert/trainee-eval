import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import JSZip from 'jszip';
import { auth } from '@/lib/auth';
import connectDB from '@/lib/db';
import { Appraisal, AuditLog, SupervisorSheet } from '@/lib/models';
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

    if (!hasHrViewerAccess(caller.roles)) {
      return NextResponse.json({ error: 'Forbidden: HR Admin access required for ZIP export' }, { status: 403 });
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const cycleId = searchParams.get('cycleId');
    const idsParam = searchParams.get('ids');
    const statusParam = searchParams.get('status') || 'complete';
    const viewParam = searchParams.get('viewMode');
    const viewMode: 'both' | 'supervisor' | 'trainee' =
      viewParam === 'supervisor' || viewParam === 'trainee' ? viewParam : 'both';
    const isHrCopy = searchParams.get('isHrCopy') !== 'false';

    const filter: Record<string, unknown> = { voidedAt: null };

    if (idsParam) {
      const idList = idsParam
        .split(',')
        .map((s) => s.trim())
        .filter((s) => mongoose.Types.ObjectId.isValid(s));

      if (idList.length === 0) {
        return NextResponse.json({ error: 'No valid appraisal IDs provided' }, { status: 400 });
      }
      filter._id = { $in: idList };
    } else if (cycleId) {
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
        { error: 'Please specify either ?cycleId or ?ids parameter' },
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
      return NextResponse.json(
        { error: 'No matching appraisal records found for export' },
        { status: 404 }
      );
    }

    const zip = new JSZip();
    const summaryLines: string[] = [
      '=========================================================================',
      '  GENESIS GROUP - MANAGEMENT TRAINEE PROGRAMME (MTP) APPRAISAL ARCHIVE',
      '=========================================================================',
      `Generated At: ${new Date().toLocaleString('en-GB')}`,
      `Total Trainee Records: ${appraisals.length}`,
      `Export Mode: ${viewMode === 'both' ? 'Both Forms' : viewMode === 'supervisor' ? 'Supervisor Form Only' : 'Trainee Form Only'}`,
      `Confidential HR Copy: ${isHrCopy ? 'Yes' : 'No'}`,
      '-------------------------------------------------------------------------',
      'TRAINEE ROSTER INCLUDED IN THIS ARCHIVE:',
      '-------------------------------------------------------------------------',
    ];

    const appraisalIds = appraisals.map((a) => a._id);
    const allSupSheets = await SupervisorSheet.find({ appraisalId: { $in: appraisalIds } }).sort({ updatedAt: 1 });
    const supSheetsByAppraisal = new Map<string, Array<{ answers?: Record<string, unknown> }>>();
    for (const s of allSupSheets) {
      const key = s.appraisalId.toString();
      if (!supSheetsByAppraisal.has(key)) supSheetsByAppraisal.set(key, []);
      supSheetsByAppraisal.get(key)!.push(s);
    }

    for (let i = 0; i < appraisals.length; i++) {
      const a = appraisals[i];
      const supervisor = a.supervisorId as { name?: string } | null;
      const pdfInput = buildPdfInputFromAppraisal(
        a,
        supSheetsByAppraisal.get(a._id.toString()) || [],
        { isHrCopy }
      );

      const pdfBuffer = await renderAppraisalPdfBuffer([pdfInput], viewMode);

      const cleanTraineeName = a.traineeName.replace(/[/\\?%*:|"<>]/g, '_').trim();
      const cleanStaffId = a.traineeStaffId.replace(/[/\\?%*:|"<>]/g, '_').trim();
      const docFilename = `${cleanTraineeName} (${cleanStaffId}) - Performance Appraisal.pdf`;

      zip.file(docFilename, pdfBuffer);

      summaryLines.push(
        `${String(i + 1).padStart(2, ' ')}. ${a.traineeName} | Staff ID: ${a.traineeStaffId} | Dept: ${a.department || '—'} | Supervisor: ${supervisor?.name || String(pdfInput.supervisorAnswers?.s_signature_name || 'Unassigned')} | File: ${docFilename}`
      );
    }

    summaryLines.push('=========================================================================');
    zip.file('00_Cohort_Summary.txt', summaryLines.join('\n'));

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    try {
      await AuditLog.create({
        actorId: caller.userId,
        actorRole: caller.roles.includes('superadmin') ? 'superadmin' : 'hr_admin',
        action: 'bulk_zip_exported',
        entity: 'appraisal_bundle_zip',
        entityId: cycleId || 'custom_selection',
        targetType: 'cycle',
        targetId: cycleId || '',
        cycleId: cycleId && mongoose.Types.ObjectId.isValid(cycleId) ? cycleId : null,
        metadata: {
          fileCount: appraisals.length,
          viewMode,
          isHrCopy,
          format: 'pdf',
        },
      });
    } catch (e) {
      console.warn('Audit logging error during zip export:', e);
    }

    const firstCycle = appraisals[0]?.cycleId as { cohort?: string } | null;
    const cohortLabel = firstCycle?.cohort ? `_${firstCycle.cohort}` : '';
    const archiveFilename = `Genesis_Appraisals${cohortLabel}.zip`.replace(/\s+/g, '_');

    return new NextResponse(zipBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${archiveFilename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Internal server error';
    console.error('Error exporting appraisals zip:', error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
