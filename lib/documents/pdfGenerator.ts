import fs from 'fs';
import path from 'path';
import { jsPDF } from 'jspdf';
import {
  SUPERVISOR_RECOMMENDATION_OPTIONS,
  computeSupervisorEvalScore,
  computeTraineeSelfScore,
} from '@/lib/forms/definitions';
import { sanitizeSignatureSrc } from '@/lib/security';

export interface PdfAppraisalInput {
  appraisal: {
    _id: string;
    traineeName: string;
    traineeStaffId: string;
    department?: string;
    location?: string;
    cycleName?: string;
    cohort?: string;
    createdAt?: string | Date | null;
    traineeSubmittedAt?: string | Date | null;
    supervisorSubmittedAt?: string | Date | null;
  };
  supervisor?: {
    name?: string;
    staffId?: string;
  } | null;
  traineeAnswers: Record<string, unknown>;
  supervisorAnswers: Record<string, unknown>;
  traineeSignatureSvg?: string | null;
  supervisorSignatureSvg?: string | null;
  traineeScore?: number | null;
  supervisorScore?: number | null;
}

const PAGE_W = 210;
const MARGIN_X = 9;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 192 mm
const TOP_Y = 9;
const MAX_BODY_Y = 279; // Footer sits safely below at y = 287 mm
const FOOTER_Y = 287;
const LOGO_ALIAS = 'GENESIS_MTP_LOGO';

const CONFIDENTIAL_TRAINEE_KEYS = new Set(['t_r4', 't_c4', 't_r4_comment', 't_q3']);

let cachedLogoDataUrl: string | null | undefined;
function getLogoDataUrl(): string | null {
  if (cachedLogoDataUrl !== undefined) return cachedLogoDataUrl;
  try {
    const buffer = fs.readFileSync(
      path.join(process.cwd(), 'public', 'genesis-logo-print.png')
    );
    cachedLogoDataUrl = `data:image/png;base64,${buffer.toString('base64')}`;
    return cachedLogoDataUrl;
  } catch {
    try {
      const buffer = fs.readFileSync(
        path.join(process.cwd(), 'public', 'genesis-logo.png')
      );
      cachedLogoDataUrl = `data:image/png;base64,${buffer.toString('base64')}`;
      return cachedLogoDataUrl;
    } catch {
      cachedLogoDataUrl = null;
      return null;
    }
  }
}

/** Normalize text to clean Windows-1252 / Helvetica-safe strings for jsPDF. */
function pdfText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u2192/g, '->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u20A6/g, 'NGN ')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/[^\x09\x0A\x20-\x7E\xA0-\xFF\u2013\u2014\u2022\u2026]/g, '');
}

function formatDocDate(dateVal?: string | Date | null): string {
  if (!dateVal) return new Date().toLocaleDateString('en-GB');
  try {
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return pdfText(dateVal);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return pdfText(dateVal);
  }
}

function getRatingCommentText(answers: Record<string, unknown>, cid: string, qid: string): string {
  const raw = answers[cid] ?? answers[`${qid}_comment`];
  if (raw === undefined || raw === null) return '—';
  const trimmed = pdfText(raw).trim();
  return trimmed.length > 0 ? trimmed : '—';
}

function isOverallMatch(val: unknown, optId: string): boolean {
  if (typeof val !== 'string' || !val) return false;
  const v = val.toLowerCase().trim();
  if (optId === 'exceptional' || optId === 'excellent') return v === 'exceptional' || v === 'excellent';
  if (optId === 'exceeds_expectations' || optId === 'very_good') {
    return (
      v === 'exceeds_expectations' ||
      v === 'exceeds expectation' ||
      v === 'very_good' ||
      v === 'very good'
    );
  }
  if (optId === 'meets_expectations' || optId === 'good') {
    return v === 'meets_expectations' || v === 'meets expectation' || v === 'good';
  }
  if (optId === 'needs_development' || optId === 'fair') {
    return v === 'needs_development' || v === 'fair' || v === 'satisfactory';
  }
  if (optId === 'unsatisfactory' || optId === 'poor') {
    return v === 'unsatisfactory' || v === 'poor' || v === 'needs improvement';
  }
  return v === optId;
}

interface PopulatedCycle {
  name?: string;
  cohort?: string;
}

interface PopulatedSheet {
  answers?: Record<string, unknown>;
  signatureSvg?: string | null;
  signatureKey?: string | null;
}

interface PopulatedSupervisor {
  _id?: { toString(): string };
  name?: string;
  staffId?: string;
  savedSignatureKey?: string | null;
}

interface PopulatedRecord {
  _id: { toString(): string };
  traineeName?: string;
  traineeStaffId?: string;
  department?: string;
  location?: string;
  createdAt?: string | Date | null;
  traineeSubmittedAt?: string | Date | null;
  supervisorSubmittedAt?: string | Date | null;
  cycleId?: unknown;
  traineeSheetId?: unknown;
  supervisorSheetId?: unknown;
  supervisorId?: unknown;
}

function asObject<T>(val: unknown): T | null {
  return val && typeof val === 'object' ? (val as T) : null;
}

interface SupSheetRecord {
  answers?: Record<string, unknown>;
}

/** Build a normalized PdfAppraisalInput from Mongoose Appraisal + SupervisorSheets. */
export function buildPdfInputFromAppraisal(
  appraisal: PopulatedRecord,
  supSheetsForAppraisal: SupSheetRecord[],
  options: { isHrCopy: boolean }
): PdfAppraisalInput {
  const cycle = asObject<PopulatedCycle>(appraisal.cycleId);
  const traineeSheet = asObject<PopulatedSheet>(appraisal.traineeSheetId);
  const supSheet = asObject<PopulatedSheet>(appraisal.supervisorSheetId);
  const supervisor = asObject<PopulatedSupervisor>(appraisal.supervisorId);

  const rawTraineeAnswers: Record<string, unknown> = { ...(traineeSheet?.answers || {}) };
  for (let i = 1; i <= 5; i++) {
    const cVal = rawTraineeAnswers[`t_c${i}`] ?? rawTraineeAnswers[`t_r${i}_comment`];
    if (cVal !== undefined) {
      rawTraineeAnswers[`t_c${i}`] = cVal;
      rawTraineeAnswers[`t_r${i}_comment`] = cVal;
    }
  }

  const sanitizedTraineeAnswers: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawTraineeAnswers)) {
    if (!CONFIDENTIAL_TRAINEE_KEYS.has(k)) {
      sanitizedTraineeAnswers[k] = v;
    }
  }

  const activeTraineeAnswers = options.isHrCopy ? rawTraineeAnswers : sanitizedTraineeAnswers;

  const supervisorAnswers: Record<string, unknown> = {};
  for (const s of supSheetsForAppraisal) {
    if (s.answers && typeof s.answers === 'object') {
      for (const [k, v] of Object.entries(s.answers)) {
        if (v !== undefined && v !== null && v !== '') {
          supervisorAnswers[k] = v;
        } else if (!(k in supervisorAnswers)) {
          supervisorAnswers[k] = v;
        }
      }
    }
  }
  if (supSheet?.answers) {
    for (const [k, v] of Object.entries(supSheet.answers)) {
      if (v !== undefined && v !== null && v !== '') {
        supervisorAnswers[k] = v;
      }
    }
  }
  for (let i = 1; i <= 7; i++) {
    const cVal = supervisorAnswers[`s_c${i}`] ?? supervisorAnswers[`s_r${i}_comment`];
    if (cVal !== undefined) {
      supervisorAnswers[`s_c${i}`] = cVal;
      supervisorAnswers[`s_r${i}_comment`] = cVal;
    }
  }

  const traineeSignatureSvg =
    traineeSheet?.signatureSvg ||
    traineeSheet?.signatureKey ||
    (rawTraineeAnswers.t_signature as string | undefined) ||
    (rawTraineeAnswers.t_signature_svg as string | undefined) ||
    null;

  const supervisorSignatureSvg =
    supSheet?.signatureKey ||
    supSheet?.signatureSvg ||
    (supervisorAnswers.s_signature_svg as string | undefined) ||
    (supervisorAnswers.s_signature as string | undefined) ||
    supervisor?.savedSignatureKey ||
    null;

  return {
    appraisal: {
      _id: appraisal._id.toString(),
      traineeName: appraisal.traineeName || '—',
      traineeStaffId: appraisal.traineeStaffId || '—',
      department: appraisal.department || '',
      location: appraisal.location || '',
      cycleName: cycle?.name || 'MTP Appraisal',
      cohort: cycle?.cohort || '',
      createdAt: appraisal.createdAt,
      traineeSubmittedAt: appraisal.traineeSubmittedAt,
      supervisorSubmittedAt: appraisal.supervisorSubmittedAt,
    },
    supervisor: supervisor
      ? {
          name: supervisor.name,
          staffId: supervisor.staffId,
        }
      : null,
    traineeAnswers: activeTraineeAnswers,
    supervisorAnswers,
    traineeSignatureSvg,
    supervisorSignatureSvg,
    traineeScore: computeTraineeSelfScore(activeTraineeAnswers),
    supervisorScore: computeSupervisorEvalScore(supervisorAnswers),
  };
}

class VectorDocCursor {
  doc: jsPDF;
  y = TOP_Y;
  hasStartedDocument = false;
  logoDataUrl: string | null;

  constructor(doc: jsPDF) {
    this.doc = doc;
    this.logoDataUrl = getLogoDataUrl();
  }

  startNewPage(footerOnPrevious?: string) {
    if (this.hasStartedDocument) {
      if (footerOnPrevious) {
        this.drawFooter(footerOnPrevious);
      }
      this.doc.addPage('a4', 'portrait');
    }
    this.hasStartedDocument = true;
    this.y = TOP_Y;
  }

  drawFooter(label: string) {
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(0, 0, 0);
    this.doc.text(pdfText(label), PAGE_W - MARGIN_X - 1.5, FOOTER_Y, { align: 'right' });
  }

  drawFormHeader(subtitle: string, formattedDate: string, pageLabel: string) {
    const h = 16.5;
    const logoColW = 26;
    const metaColW = 34;
    const titleColW = CONTENT_W - logoColW - metaColW;

    this.doc.setDrawColor(0, 0, 0);
    this.doc.setFillColor(255, 255, 255);
    this.doc.setLineWidth(0.45);
    this.doc.rect(MARGIN_X, this.y, CONTENT_W, h, 'FD');

    this.doc.setLineWidth(0.25);
    this.doc.line(MARGIN_X + logoColW, this.y, MARGIN_X + logoColW, this.y + h);
    this.doc.line(MARGIN_X + logoColW + titleColW, this.y, MARGIN_X + logoColW + titleColW, this.y + h);

    if (this.logoDataUrl) {
      try {
        this.doc.addImage(
          this.logoDataUrl,
          'PNG',
          MARGIN_X + (logoColW - 11.5) / 2,
          this.y + 2.5,
          11.5,
          11.5,
          LOGO_ALIAS,
          'FAST'
        );
      } catch {
        // Ignore logo error cleanly
      }
    }

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(0, 0, 0);
    const titleCenterX = MARGIN_X + logoColW + titleColW / 2;
    this.doc.text('MANAGEMENT TRAINEE PROGRAMME(MTP)', titleCenterX, this.y + 6.6, { align: 'center' });
    this.doc.text(pdfText(subtitle), titleCenterX, this.y + 11.6, { align: 'center' });

    const metaX = MARGIN_X + logoColW + titleColW;
    const metaSplitY = this.y + 10;
    this.doc.line(metaX, metaSplitY, metaX + metaColW, metaSplitY);

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8);
    this.doc.text('Date', metaX + metaColW / 2, this.y + 4, { align: 'center' });
    this.doc.text(`(${pdfText(formattedDate)})`, metaX + metaColW / 2, this.y + 8.2, { align: 'center' });
    this.doc.text(`Page: ${pdfText(pageLabel)}`, metaX + metaColW / 2, this.y + 14.2, { align: 'center' });

    this.y += h + 3;
  }

  drawIdentityTable(
    rows: Array<{ label1: string; val1: string; label2: string; val2: string }>,
    purposeText: string
  ) {
    const colW = [42, 54, 42, 54]; // sums to 192
    const lineH = 3.5;

    this.doc.setDrawColor(0, 0, 0);
    const tableStartY = this.y;

    for (const row of rows) {
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(8);
      const l1Lines = this.doc.splitTextToSize(pdfText(row.label1), colW[0] - 4);
      const l2Lines = this.doc.splitTextToSize(pdfText(row.label2), colW[2] - 4);

      this.doc.setFont('helvetica', 'normal');
      const v1Lines = this.doc.splitTextToSize(pdfText(row.val1 || '—'), colW[1] - 4);
      const v2Lines = this.doc.splitTextToSize(pdfText(row.val2 || '—'), colW[3] - 4);

      const maxLines = Math.max(l1Lines.length, l2Lines.length, v1Lines.length, v2Lines.length, 1);
      const rowH = Math.max(6.2, maxLines * lineH + 2.4);

      let x = MARGIN_X;
      // Label 1
      this.doc.setFillColor(217, 217, 217);
      this.doc.setLineWidth(0.25);
      this.doc.rect(x, this.y, colW[0], rowH, 'FD');
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(l1Lines, x + 2, this.y + 4.1);
      x += colW[0];

      // Val 1
      this.doc.setFillColor(255, 255, 255);
      this.doc.rect(x, this.y, colW[1], rowH, 'FD');
      this.doc.setFont('helvetica', 'normal');
      this.doc.text(v1Lines, x + 2, this.y + 4.1);
      x += colW[1];

      // Label 2
      this.doc.setFillColor(217, 217, 217);
      this.doc.rect(x, this.y, colW[2], rowH, 'FD');
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(l2Lines, x + 2, this.y + 4.1);
      x += colW[2];

      // Val 2
      this.doc.setFillColor(255, 255, 255);
      this.doc.rect(x, this.y, colW[3], rowH, 'FD');
      this.doc.setFont('helvetica', 'normal');
      this.doc.text(v2Lines, x + 2, this.y + 4.1);

      this.y += rowH;
    }

    // Purpose row
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(7.8);
    const pWidth = CONTENT_W - colW[0];
    const pLines = this.doc.splitTextToSize(pdfText(purposeText), pWidth - 4);
    const pRowH = Math.max(11, pLines.length * 3.4 + 2.6);

    this.doc.setFillColor(217, 217, 217);
    this.doc.setLineWidth(0.25);
    this.doc.rect(MARGIN_X, this.y, colW[0], pRowH, 'FD');
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8);
    this.doc.text('Purpose', MARGIN_X + 2, this.y + 4.5);

    this.doc.setFillColor(255, 255, 255);
    this.doc.rect(MARGIN_X + colW[0], this.y, pWidth, pRowH, 'FD');
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(7.8);
    this.doc.text(pLines, MARGIN_X + colW[0] + 2, this.y + 4.2);

    this.y += pRowH;

    // Crisp thick outer border around identity table
    this.doc.setLineWidth(0.45);
    this.doc.rect(MARGIN_X, tableStartY, CONTENT_W, this.y - tableStartY, 'S');
    this.y += 3;
  }

  drawSectionHeading(text: string) {
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(0, 0, 0);
    this.doc.text(pdfText(text), MARGIN_X, this.y + 3.2);
    this.y += 4.5;
  }

  drawScaleTable(
    rows: Array<{ rating: string; desc?: string; shaded: boolean }>,
    twoCol: boolean
  ) {
    const startY = this.y;
    const tableW = twoCol ? CONTENT_W : 66;
    const col1W = twoCol ? 64 : tableW;
    const col2W = twoCol ? CONTENT_W - col1W : 0;

    // Header
    const headH = 5.4;
    this.doc.setFillColor(255, 255, 255);
    this.doc.setDrawColor(0, 0, 0);
    this.doc.setLineWidth(0.25);
    this.doc.rect(MARGIN_X, this.y, col1W, headH, 'FD');
    if (twoCol) {
      this.doc.setFillColor(255, 255, 255);
      this.doc.rect(MARGIN_X + col1W, this.y, col2W, headH, 'FD');
    }
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8);
    this.doc.setTextColor(0, 0, 0);
    this.doc.text('Rating', MARGIN_X + 2, this.y + 3.8);
    if (twoCol) {
      this.doc.text('Description', MARGIN_X + col1W + 2, this.y + 3.8);
    }
    this.y += headH;

    for (const r of rows) {
      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(8);
      const rLines = this.doc.splitTextToSize(pdfText(r.rating), col1W - 4);
      const dLines = twoCol ? this.doc.splitTextToSize(pdfText(r.desc || ''), col2W - 4) : [];
      const rowH = Math.max(5.2, Math.max(rLines.length, dLines.length, 1) * 3.4 + 1.8);

      this.doc.setFillColor(r.shaded ? 217 : 255, r.shaded ? 217 : 255, r.shaded ? 217 : 255);
      this.doc.rect(MARGIN_X, this.y, col1W, rowH, 'FD');
      this.doc.text(rLines, MARGIN_X + 2, this.y + 3.6);

      if (twoCol) {
        this.doc.setFillColor(255, 255, 255);
        this.doc.rect(MARGIN_X + col1W, this.y, col2W, rowH, 'FD');
        this.doc.text(dLines, MARGIN_X + col1W + 2, this.y + 3.6);
      }

      this.y += rowH;
    }

    this.doc.setLineWidth(0.45);
    this.doc.rect(MARGIN_X, startY, tableW, this.y - startY, 'S');
    this.y += 3.2;
  }

  drawAssessmentGrid(
    commentHeader: string,
    rows: Array<{ question: string; rating: string; comment: string }>,
    formSubtitle: string,
    formattedDate: string,
    reserveBottomMm = 0
  ) {
    const colW = [98, 25, 69]; // sums to 192
    const headH = 6;

    const drawHeaderRow = () => {
      this.doc.setDrawColor(0, 0, 0);
      this.doc.setFillColor(255, 255, 255);
      this.doc.setLineWidth(0.45);
      this.doc.rect(MARGIN_X, this.y, CONTENT_W, headH, 'FD');
      this.doc.setLineWidth(0.25);
      this.doc.line(MARGIN_X + colW[0], this.y, MARGIN_X + colW[0], this.y + headH);
      this.doc.line(MARGIN_X + colW[0] + colW[1], this.y, MARGIN_X + colW[0] + colW[1], this.y + headH);

      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(8.3);
      this.doc.text('Assessment Area', MARGIN_X + 2, this.y + 4.1);
      this.doc.text('Rating (1–5)', MARGIN_X + colW[0] + colW[1] / 2, this.y + 4.1, { align: 'center' });
      this.doc.text(pdfText(commentHeader), MARGIN_X + colW[0] + colW[1] + 2, this.y + 4.1);
      this.y += headH;
    };

    let blockStartY = this.y;
    drawHeaderRow();

    for (let idx = 0; idx < rows.length; idx++) {
      const r = rows[idx];
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(7.8);
      const qLines = this.doc.splitTextToSize(pdfText(r.question), colW[0] - 4);
      this.doc.setFontSize(7.5);
      const cLines = this.doc.splitTextToSize(pdfText(r.comment || '—'), colW[2] - 4);

      const lineCount = Math.max(qLines.length, cLines.length, 1);
      const rowH = Math.max(9.2, lineCount * 3.3 + 2.6);

      const limit = idx === rows.length - 1 ? MAX_BODY_Y - reserveBottomMm : MAX_BODY_Y;
      if (this.y + rowH > limit) {
        // Close current table outer box cleanly, add continuation page
        this.doc.setLineWidth(0.45);
        this.doc.rect(MARGIN_X, blockStartY, CONTENT_W, this.y - blockStartY, 'S');
        this.startNewPage('1 (cont.)');
        this.drawFormHeader(formSubtitle, formattedDate, '1 (cont.) / 2');
        blockStartY = this.y;
        drawHeaderRow();
      }

      this.doc.setFillColor(255, 255, 255);
      this.doc.setLineWidth(0.25);
      this.doc.rect(MARGIN_X, this.y, colW[0], rowH, 'FD');
      this.doc.rect(MARGIN_X + colW[0], this.y, colW[1], rowH, 'FD');
      this.doc.rect(MARGIN_X + colW[0] + colW[1], this.y, colW[2], rowH, 'FD');

      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(7.8);
      this.doc.text(qLines, MARGIN_X + 2, this.y + 3.8);

      this.doc.setFont('helvetica', 'bold');
      this.doc.setFontSize(9);
      this.doc.text(pdfText(r.rating || '—'), MARGIN_X + colW[0] + colW[1] / 2, this.y + rowH / 2 + 1.2, {
        align: 'center',
      });

      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(7.5);
      this.doc.text(cLines, MARGIN_X + colW[0] + colW[1] + 2, this.y + 3.8);

      this.y += rowH;
    }

    this.doc.setLineWidth(0.45);
    this.doc.rect(MARGIN_X, blockStartY, CONTENT_W, this.y - blockStartY, 'S');
    this.y += 3;
  }

  ensureSpace(neededMm: number, formSubtitle: string, formattedDate: string, pageLabel: string) {
    if (this.y + neededMm > MAX_BODY_Y) {
      this.startNewPage('2');
      this.drawFormHeader(formSubtitle, formattedDate, `${pageLabel} (cont.)`);
    }
  }

  drawCheckbox(x: number, y: number, checked: boolean) {
    const size = 3.1;
    this.doc.setDrawColor(0, 0, 0);
    this.doc.setFillColor(255, 255, 255);
    this.doc.setLineWidth(0.32);
    this.doc.rect(x, y, size, size, 'FD');
    if (checked) {
      this.doc.setLineWidth(0.45);
      this.doc.line(x + 0.6, y + 1.6, x + 1.35, y + 2.45);
      this.doc.line(x + 1.35, y + 2.45, x + 2.65, y + 0.65);
    }
  }

  drawLinedAnswer(prefix: string | null, answer: string, minLine = true) {
    this.doc.setFontSize(8.3);
    const leftOffset = prefix ? 6.5 : 0;
    const textW = CONTENT_W - leftOffset;
    const clean = pdfText(answer).trim() || (minLine ? '—' : '');
    this.doc.setFont('helvetica', 'normal');
    const lines = clean ? this.doc.splitTextToSize(clean, textW - 2) : [''];
    const rowH = Math.max(5.5, lines.length * 3.7 + 1.6);

    if (prefix) {
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(pdfText(prefix), MARGIN_X, this.y + 3.9);
    }

    this.doc.setFont('helvetica', 'normal');
    this.doc.text(lines, MARGIN_X + leftOffset + 1, this.y + 3.9);

    this.doc.setDrawColor(0, 0, 0);
    this.doc.setLineWidth(0.25);
    this.doc.line(MARGIN_X + leftOffset, this.y + rowH, MARGIN_X + CONTENT_W, this.y + rowH);
    this.y += rowH + 1.5;
  }

  drawScoreSummary(traineeScore: number | null, supervisorScore: number | null) {
    const boxH = 13.5;
    this.doc.setFillColor(248, 250, 252);
    this.doc.setDrawColor(0, 0, 0);
    this.doc.setLineWidth(0.35);
    this.doc.rect(MARGIN_X, this.y, CONTENT_W, boxH, 'FD');

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(0, 0, 0);

    const tLabel = traineeScore !== null && traineeScore !== undefined ? `${traineeScore.toFixed(2)} / 5.0` : '—';
    const sLabel = supervisorScore !== null && supervisorScore !== undefined ? `${supervisorScore.toFixed(2)} / 5.0` : '—';

    this.doc.text('Trainee Score:', MARGIN_X + 3.5, this.y + 5.1);
    this.doc.text(tLabel, MARGIN_X + CONTENT_W - 3.5, this.y + 5.1, { align: 'right' });

    this.doc.text('Supervisor Score:', MARGIN_X + 3.5, this.y + 10.4);
    this.doc.text(sLabel, MARGIN_X + CONTENT_W - 3.5, this.y + 10.4, { align: 'right' });

    this.y += boxH + 4;
  }

  drawSignatureRow(
    label: string,
    signatureSrc: string | null | undefined,
    formattedDate: string,
    signatoryName?: string
  ) {
    const sigSafe = sanitizeSignatureSrc(signatureSrc);
    const blockStartY = this.y;

    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(0, 0, 0);

    const labelW = this.doc.getTextWidth(pdfText(label)) + 3;
    const sigLineX = MARGIN_X + labelW;
    const sigLineW = 72;
    const sigLineY = blockStartY + 10.5;

    this.doc.text(pdfText(label), MARGIN_X, sigLineY - 0.8);

    if (sigSafe && sigSafe.startsWith('data:image/')) {
      const m = sigSafe.match(/^data:image\/(png|jpeg|jpg);base64,/i);
      if (m) {
        const fmt = m[1].toLowerCase() === 'png' ? 'PNG' : 'JPEG';
        try {
          const props = this.doc.getImageProperties(sigSafe);
          const maxW = 48;
          const maxH = 9.5;
          const aspect = props.width && props.height ? props.width / props.height : 3;
          let drawW = maxH * aspect;
          let drawH = maxH;
          if (drawW > maxW) {
            drawW = maxW;
            drawH = maxW / aspect;
          }
          this.doc.addImage(sigSafe, fmt, sigLineX + 2, sigLineY - drawH - 0.7, drawW, drawH, undefined, 'FAST');
        } catch {
          // Ignore malformed image safely
        }
      }
    }

    this.doc.setDrawColor(0, 0, 0);
    this.doc.setLineWidth(0.3);
    this.doc.line(sigLineX, sigLineY, sigLineX + sigLineW, sigLineY);

    if (signatoryName) {
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(7.6);
      this.doc.setTextColor(71, 85, 105);
      this.doc.text(pdfText(`Signatory: ${signatoryName}`), sigLineX, sigLineY + 3.8);
      this.doc.setTextColor(0, 0, 0);
    }

    // Right Date block
    const dateLineW = 34;
    const dateX = PAGE_W - MARGIN_X - dateLineW;
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.text('Date:', dateX, sigLineY - 6.2);
    this.doc.setFont('helvetica', 'normal');
    this.doc.text(pdfText(formattedDate), dateX + dateLineW / 2, sigLineY - 1.2, { align: 'center' });
    this.doc.line(dateX, sigLineY, dateX + dateLineW, sigLineY);

    this.y = sigLineY + (signatoryName ? 6 : 3);
  }
}

function renderSupervisorPages(cursor: VectorDocCursor, item: PdfAppraisalInput) {
  const a = item.supervisorAnswers || {};
  const formattedDate = formatDocDate(
    item.appraisal.supervisorSubmittedAt || (a.s_signature_date as string | undefined)
  );
  const subtitle = 'PERIODIC PERFORMANCE ASSESMENT-SUPERVISOR';

  // ── Page 1 ────────────────────────────────────────────────
  cursor.startNewPage();
  cursor.drawFormHeader(subtitle, formattedDate, '1 / 2');

  cursor.drawIdentityTable(
    [
      {
        label1: 'Supervisor Name',
        val1: String(a.s_signature_name || item.supervisor?.name || '—'),
        label2: 'Trainee Name:',
        val2: item.appraisal.traineeName || '—',
      },
      {
        label1: 'Staff ID:',
        val1: String(a.s_staff_id || item.appraisal.traineeStaffId || item.supervisor?.staffId || '—'),
        label2: 'Date of Assessment:',
        val2: formattedDate,
      },
      {
        label1: 'Department/Business Unit:',
        val1: String(a.s_department || item.appraisal.department || '—'),
        label2: 'Location:',
        val2: String(a.s_location || item.appraisal.location || '—'),
      },
    ],
    "To assess the trainee's performance, capability, application of knowledge, behavioural competencies, and leadership potential, while identifying development needs and readiness for increased responsibility."
  );

  cursor.drawSectionHeading('Rating Scale');
  cursor.drawScaleTable(
    [
      { rating: '5 – Exceptional', desc: 'Consistently surpasses role requirements; strong leadership trajectory.', shaded: true },
      { rating: '4 – Exceeds Expectations', desc: 'Frequently surpasses role requirements and delivers strong result.', shaded: false },
      { rating: '3 – Meets Expectations', desc: 'Solid, reliable performance; meets operational requirements.', shaded: true },
      { rating: '2 – Needs Development', desc: 'Inconsistent performance; requires targeted support and coaching in key areas.', shaded: false },
      { rating: '1 – Unsatisfactory', desc: 'Fails to meet core requirements; structured performance improvement plan required.', shaded: true },
    ],
    true
  );

  const supervisorQuestions = [
    { id: 's_r1', cid: 's_c1', text: 'To what extent does the trainee independently meet key performance indicators (KPIs), operational goals, and deadlines without requiring constant supervision?' },
    { id: 's_r2', cid: 's_c2', text: 'To what extent does the trainee demonstrates required functional knowledge, technical skill, and accuracy in daily operations.' },
    { id: 's_r3', cid: 's_c3', text: 'To what extent does the trainee handle ambiguous situations proactively and resolves operational challenges without waiting for explicit instruction.' },
    { id: 's_r4', cid: 's_c4', text: 'To what extent does the trainee identify operational inefficiencies and suggests or implements workflow improvements within the department.' },
    { id: 's_r5', cid: 's_c5', text: 'To what extent does the trainee collaborate effectively with peers, cross-functional units, and subordinates while building productive working relationships.' },
    { id: 's_r6', cid: 's_c6', text: 'To what extent does the trainee accept constructive criticism, demonstrates agility, and successfully applies coaching to modify performance or behavior.' },
    { id: 's_r7', cid: 's_c7', text: 'To what extent does the trainee exhibit ownership, accountability, and the leadership potential needed to step into higher-level supervisory or management responsibilities over the next 6–12 months.' },
  ];

  cursor.drawAssessmentGrid(
    'Supervisor Comments',
    supervisorQuestions.map((q) => ({
      question: q.text,
      rating: String(a[q.id] || '—'),
      comment: getRatingCommentText(a, q.cid, q.id),
    })),
    subtitle,
    formattedDate
  );

  cursor.drawFooter('1');

  // ── Page 2 ────────────────────────────────────────────────
  cursor.startNewPage();
  cursor.drawFormHeader(subtitle, formattedDate, '2 / 2');

  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  cursor.doc.text("1. What are the trainee's three key strengths?", MARGIN_X, cursor.y + 3.5);
  cursor.y += 5.2;
  cursor.drawLinedAnswer('a.', String(a.s_q1a || ''));
  cursor.drawLinedAnswer('b.', String(a.s_q1b || ''));
  cursor.drawLinedAnswer('c.', String(a.s_q1c || ''));
  cursor.y += 2;

  cursor.ensureSpace(22, subtitle, formattedDate, '2 / 2');
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  cursor.doc.text('2. Specific areas requiring improvement or behavioural development:', MARGIN_X, cursor.y + 3.5);
  cursor.y += 5.2;
  cursor.drawLinedAnswer(null, String(a.s_q_dev || ''));
  cursor.y += 2;

  cursor.ensureSpace(24, subtitle, formattedDate, '2 / 2');
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  const q3TitleLines = cursor.doc.splitTextToSize(
    '3. What specific training, skill-building, or mentoring resources should the Learning & Development team provide over the next quarter to support this trainee?',
    CONTENT_W
  );
  cursor.doc.text(q3TitleLines, MARGIN_X, cursor.y + 3.5);
  cursor.y += q3TitleLines.length * 3.8 + 1.5;
  cursor.drawLinedAnswer(null, String(a.s_q2 || ''));
  cursor.y += 2.5;

  // Question 4: Overall
  cursor.ensureSpace(16, subtitle, formattedDate, '2 / 2');
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  cursor.doc.text('4. Overall, how would you rate the performance of your trainee so far?', MARGIN_X, cursor.y + 3.5);
  cursor.y += 5.5;

  const overallOptions = [
    { id: 'exceptional', label: 'Exceptional' },
    { id: 'exceeds_expectations', label: 'Exceeds Expectation' },
    { id: 'meets_expectations', label: 'Meets Expectation' },
    { id: 'needs_development', label: 'Needs Development' },
    { id: 'unsatisfactory', label: 'Unsatisfactory' },
  ];

  let checkX = MARGIN_X;
  cursor.doc.setFont('helvetica', 'normal');
  cursor.doc.setFontSize(8.3);
  for (const opt of overallOptions) {
    const labelW = cursor.doc.getTextWidth(opt.label);
    if (checkX + 5 + labelW > PAGE_W - MARGIN_X) {
      checkX = MARGIN_X;
      cursor.y += 5.5;
    }
    cursor.drawCheckbox(checkX, cursor.y, isOverallMatch(a.s_overall, opt.id));
    cursor.doc.text(opt.label, checkX + 4.5, cursor.y + 2.6);
    checkX += 4.5 + labelW + 6;
  }
  cursor.y += 7;

  // Question 5: 6 Recommendation Options
  cursor.ensureSpace(36, subtitle, formattedDate, '2 / 2');
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  cursor.doc.text('5. Recommendation on Trainee Status:', MARGIN_X, cursor.y + 3.5);
  cursor.y += 5.5;

  cursor.doc.setFont('helvetica', 'normal');
  cursor.doc.setFontSize(8.3);
  for (const opt of SUPERVISOR_RECOMMENDATION_OPTIONS) {
    cursor.drawCheckbox(MARGIN_X, cursor.y, a.s_recommendation === opt.id);
    cursor.doc.text(pdfText(opt.label), MARGIN_X + 5, cursor.y + 2.6);
    cursor.y += 4.8;
  }
  cursor.y += 2;

  // Evaluation Score Summary + Signature
  cursor.ensureSpace(32, subtitle, formattedDate, '2 / 2');
  const resolvedTraineeScore =
    item.traineeScore !== undefined ? item.traineeScore : computeTraineeSelfScore(item.traineeAnswers);
  const resolvedSupervisorScore =
    item.supervisorScore !== undefined ? item.supervisorScore : computeSupervisorEvalScore(a);

  cursor.drawScoreSummary(resolvedTraineeScore, resolvedSupervisorScore);
  cursor.drawSignatureRow(
    'Supervisor Signature:',
    item.supervisorSignatureSvg || (a.s_signature_svg as string | undefined),
    formattedDate,
    a.s_signature_name ? String(a.s_signature_name) : undefined
  );

  cursor.drawFooter('2');
}

function renderTraineePages(cursor: VectorDocCursor, item: PdfAppraisalInput) {
  const a = item.traineeAnswers || {};
  const formattedDate = formatDocDate(
    item.appraisal.traineeSubmittedAt || item.appraisal.createdAt || (a.t_signature_date as string | undefined)
  );
  const subtitle = 'PERIODIC PERFORMANCE ASSESMENT-TRAINEE';

  // ── Page 1 ────────────────────────────────────────────────
  cursor.startNewPage();
  cursor.drawFormHeader(subtitle, formattedDate, '1 / 2');

  cursor.drawIdentityTable(
    [
      {
        label1: 'Trainee Name:',
        val1: String(a.t_name || item.appraisal.traineeName || '—'),
        label2: 'Direct Supervisor:',
        val2: String(item.supervisorAnswers?.s_signature_name || item.supervisor?.name || a.t_supervisor_other || '—'),
      },
      {
        label1: 'Staff ID:',
        val1: String(a.t_staff_id || item.appraisal.traineeStaffId || '—'),
        label2: 'Date of Assessment:',
        val2: formattedDate,
      },
      {
        label1: 'Location:',
        val1: String(a.t_location || item.appraisal.location || '—'),
        label2: 'Department/Business Unit:',
        val2: String(a.t_department || item.appraisal.department || '—'),
      },
    ],
    'As part of our commitment to your growth and evaluating our overall onboarding experience, Genesis Academy invites you to complete this self-assessment. This form helps us understand your transition into your unit, measure the direct impact you have delivered, evaluate training effectiveness, and identify key areas where we can support your career trajectory.'
  );

  cursor.drawSectionHeading('Rating Scale');
  cursor.drawScaleTable(
    [
      { rating: '5 – Strongly Agree', shaded: true },
      { rating: '4 – Agree', shaded: false },
      { rating: '3 – Neutral', shaded: true },
      { rating: '2 – Disagree', shaded: false },
      { rating: '1 – Strongly Disagree', shaded: true },
    ],
    false
  );

  const traineeQuestions = [
    { id: 't_r1', cid: 't_c1', text: "My onboarding and transition into my current team were smooth, and I received sufficient support to understand my role's scope." },
    { id: 't_r2', cid: 't_c2', text: 'I have a clear understanding of my daily KPIs, department deliverables, and how my work contributes to overall business goals.' },
    { id: 't_r3', cid: 't_c3', text: 'The foundational training received during the Management Trainee classroom/induction modules prepared me effectively for my post-deployment duties.' },
    { id: 't_r4', cid: 't_c4', text: 'How would you rate your overall experience working in your assigned unit and with your line manager over the past months on the job?' },
    { id: 't_r5', cid: 't_c5', text: 'I feel confident handling routine operational challenges and making day-to-day decisions independently without waiting for step-by-step supervision.' },
  ];

  cursor.drawAssessmentGrid(
    'Trainee Comment & Observation',
    traineeQuestions.map((q) => ({
      question: q.text,
      rating: String(a[q.id] || '—'),
      comment: getRatingCommentText(a, q.cid, q.id),
    })),
    subtitle,
    formattedDate,
    12
  );

  cursor.doc.setFont('helvetica', 'italic');
  cursor.doc.setFontSize(8);
  const q1LeadLines = cursor.doc.splitTextToSize(
    '1. Highlight 2–3 specific tasks, projects, or operational duties you have led or completed in the past 90 days that delivered measurable value to your unit.',
    CONTENT_W
  );
  cursor.doc.text(q1LeadLines, MARGIN_X, cursor.y + 3);
  cursor.y += q1LeadLines.length * 3.6 + 2;

  cursor.drawFooter('1');

  // ── Page 2 ────────────────────────────────────────────────
  cursor.startNewPage();
  cursor.drawFormHeader(subtitle, formattedDate, '2 / 2');

  cursor.drawLinedAnswer('a.', String(a.t_q1a || ''));
  cursor.drawLinedAnswer('b.', String(a.t_q1b || ''));
  cursor.drawLinedAnswer('c.', String(a.t_q1c || ''));
  cursor.y += 2;

  cursor.ensureSpace(22, subtitle, formattedDate, '2 / 2');
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  const q2Lines = cursor.doc.splitTextToSize(
    '2. Have you identified or implemented any workflow changes, cost-saving initiatives, or operational improvements since joining your department?',
    CONTENT_W
  );
  cursor.doc.text(q2Lines, MARGIN_X, cursor.y + 3.5);
  cursor.y += q2Lines.length * 3.8 + 1.5;
  cursor.drawLinedAnswer(null, String(a.t_q2 || ''));
  cursor.y += 2;

  cursor.ensureSpace(22, subtitle, formattedDate, '2 / 2');
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  const q3Lines = cursor.doc.splitTextToSize(
    '3. What can your supervisor or business unit do differently to improve your learning experience?',
    CONTENT_W
  );
  cursor.doc.text(q3Lines, MARGIN_X, cursor.y + 3.5);
  cursor.y += q3Lines.length * 3.8 + 1.5;
  cursor.drawLinedAnswer(null, String(a.t_q3 || ''));
  cursor.y += 2;

  cursor.ensureSpace(24, subtitle, formattedDate, '2 / 2');
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  const q4Lines = cursor.doc.splitTextToSize(
    '4. What additional resources, cross-functional exposure, or leadership opportunities would help accelerate your readiness for managerial roles in the next 6–12 months?',
    CONTENT_W
  );
  cursor.doc.text(q4Lines, MARGIN_X, cursor.y + 3.5);
  cursor.y += q4Lines.length * 3.8 + 1.5;
  cursor.drawLinedAnswer(null, String(a.t_q4 || ''));
  cursor.y += 2.5;

  cursor.ensureSpace(16, subtitle, formattedDate, '2 / 2');
  cursor.doc.setFont('helvetica', 'bold');
  cursor.doc.setFontSize(8.8);
  cursor.doc.text('5. Overall, how would you rate your MTP experience so far?', MARGIN_X, cursor.y + 3.5);
  cursor.y += 5.5;

  const overallOptions = [
    { id: 'excellent', label: 'Excellent' },
    { id: 'very_good', label: 'Very Good' },
    { id: 'good', label: 'Good' },
    { id: 'fair', label: 'Satisfactory' },
    { id: 'poor', label: 'Needs Improvement' },
  ];

  let checkX = MARGIN_X;
  cursor.doc.setFont('helvetica', 'normal');
  cursor.doc.setFontSize(8.3);
  for (const opt of overallOptions) {
    const labelW = cursor.doc.getTextWidth(opt.label);
    if (checkX + 5 + labelW > PAGE_W - MARGIN_X) {
      checkX = MARGIN_X;
      cursor.y += 5.5;
    }
    cursor.drawCheckbox(checkX, cursor.y, isOverallMatch(a.t_overall, opt.id));
    cursor.doc.text(opt.label, checkX + 4.5, cursor.y + 2.6);
    checkX += 4.5 + labelW + 6;
  }
  cursor.y += 9;

  cursor.ensureSpace(22, subtitle, formattedDate, '2 / 2');
  cursor.drawSignatureRow(
    'Management Trainee Signature:',
    item.traineeSignatureSvg || (a.t_signature_svg as string | undefined),
    formattedDate
  );

  cursor.drawFooter('2');
}

/** Generate a native vector A4 PDF Buffer for one or multiple appraisals. */
export async function renderAppraisalPdfBuffer(
  items: PdfAppraisalInput[],
  viewMode: 'both' | 'supervisor' | 'trainee' = 'both'
): Promise<Buffer> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const cursor = new VectorDocCursor(doc);

  for (const item of items) {
    if (viewMode === 'both' || viewMode === 'supervisor') {
      renderSupervisorPages(cursor, item);
    }
    if (viewMode === 'both' || viewMode === 'trainee') {
      renderTraineePages(cursor, item);
    }
  }

  return Buffer.from(doc.output('arraybuffer'));
}
