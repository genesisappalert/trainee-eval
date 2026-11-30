'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ThemeToggle } from '@/components/ThemeToggle';

interface CycleOption {
  _id: string;
  name: string;
  slug: string;
  cohort: string;
  status: string;
}

interface SelectedCycleInfo extends CycleOption {
  traineeDeadline?: string;
  supervisorDeadline?: string;
}

interface CompetencyStat {
  id: string;
  shortLabel: string;
  fullLabel: string;
  average: number;
  evaluatedCount: number;
  commentsCount: number;
  highPerformerPct: number;
  needsDevPct: number;
  distribution: Record<number, number>;
}

interface TraineeAreaStat {
  id: string;
  shortLabel: string;
  fullLabel: string;
  confidential: boolean;
  average: number;
  respondentCount: number;
  commentsCount: number;
  positivePct: number;
  distribution: Record<number, number>;
}

interface RecommendationStat {
  id: string;
  label: string;
  count: number;
  color: string;
}

interface OverallTierComparison {
  label: string;
  supervisor: number;
  trainee: number;
}

interface DepartmentStat {
  department: string;
  total: number;
  complete: number;
  completionPct: number;
  avgSupervisorScore: number | null;
  avgTraineeScore: number | null;
  fastTrackCount: number;
  pipOrAttentionCount: number;
}

interface SupervisorPerfStat {
  supervisorId: string;
  name: string;
  staffId: string;
  department: string;
  assigned: number;
  completed: number;
  pending: number;
  completionPct: number;
  avgScoreGiven: number | null;
  avgTurnaroundDays: number | null;
}

interface TraineeAnalyticalRow {
  _id: string;
  traineeName: string;
  traineeStaffId: string;
  traineeEmail: string;
  department: string;
  location: string;
  cycleName: string;
  cohort: string;
  supervisorName: string;
  supervisorStaffId: string;
  status: string;
  flags: string[];
  traineeAvg: number | null;
  supervisorAvg: number | null;
  calibrationGap: number | null;
  traineeOverall: string | null;
  supervisorOverall: string | null;
  recommendation: string | null;
  recommendationLabel: string | null;
  traineeRatings: Record<string, number | null>;
  supervisorRatings: Record<string, number | null>;
  traineeComments: Record<string, string>;
  supervisorComments: Record<string, string>;
  keyStrengths: string[];
  improvementAreas: string;
  recommendedTraining: string;
  traineeProjects: string[];
  traineeWorkflowImprovements: string;
  traineeConfidentialFeedback: string;
  traineeResourcesNeeded: string;
  turnaroundDays: number | null;
}

interface AnalyticsKpis {
  totalAppraisals?: number;
  notStarted?: number;
  traineeDraft?: number;
  awaitingSupervisor?: number;
  supervisorDraft?: number;
  complete?: number;
  reopened?: number;
  completionRatePct?: number;
  avgSupervisorScore?: number | null;
  avgTraineeScore?: number | null;
  avgCalibrationGap?: number | null;
  avgTurnaroundDays?: number | null;
  fastTrackPromotionCount?: number;
  onTrackCount?: number;
  interventionNeededCount?: number;
  strongestCompetency?: CompetencyStat | null;
  weakestCompetency?: CompetencyStat | null;
}

interface AnalyticsData {
  cycles: CycleOption[];
  selectedCycle: SelectedCycleInfo | null;
  kpis: AnalyticsKpis;
  supervisorCompetencies: CompetencyStat[];
  traineeAreas: TraineeAreaStat[];
  overallComparison: Record<string, OverallTierComparison>;
  recommendations: RecommendationStat[];
  departmentBreakdown: DepartmentStat[];
  supervisorBreakdown: SupervisorPerfStat[];
  traineeRows: TraineeAnalyticalRow[];
}

function getScoreBarColor(score: number | null) {
  if (score === null || score === 0) return 'var(--border)';
  if (score >= 4.2) return 'var(--success)';
  if (score >= 3.4) return 'var(--accent)';
  if (score >= 2.5) return 'var(--warning)';
  return 'var(--danger)';
}

function getScoreTextColor(score: number | null) {
  if (score === null || score === 0) return 'var(--text-dim)';
  if (score >= 4.2) return 'var(--success)';
  if (score >= 3.4) return 'var(--text)';
  if (score >= 2.5) return 'var(--warning)';
  return 'var(--danger)';
}

function RecommendationBadge({ rec, label }: { rec: string | null; label: string | null }) {
  if (!rec) {
    return (
      <span className="gh-badge gh-badge-draft">
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
        Awaiting Supervisor
      </span>
    );
  }
  const map: Record<string, { cls: string; text: string }> = {
    confirm_promotion: { cls: 'gh-badge-complete', text: 'Fast-Track / Confirm' },
    retain_on_track: { cls: 'gh-badge-open', text: 'On Track' },
    extend_probation: { cls: 'gh-badge-in_review', text: 'Extend Probation' },
    reassign_unit: { cls: 'gh-badge-medium', text: 'Reassign Unit' },
    discontinue: { cls: 'gh-badge-high', text: 'Discontinue' },
  };
  const cfg = map[rec] || { cls: 'gh-badge-none', text: label || rec };
  return (
    <span className={`gh-badge ${cfg.cls}`}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
      {cfg.text}
    </span>
  );
}

export default function AdminReportAnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCycleId, setSelectedCycleId] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [recFilter, setRecFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [expandedTraineeId, setExpandedTraineeId] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (cycleId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const query = cycleId ? `?cycleId=${encodeURIComponent(cycleId)}` : '';
      const res = await fetch(`/api/admin/analytics${query}`);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Failed to load analytics report');
      }
      const json = (await res.json()) as AnalyticsData;
      setData(json);
      if (!cycleId && json.selectedCycle?._id) {
        setSelectedCycleId(json.selectedCycle._id);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error loading report analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/analytics');
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || 'Failed to load analytics report');
        }
        const json = (await res.json()) as AnalyticsData;
        if (!cancelled) {
          setData(json);
          if (json.selectedCycle?._id) {
            setSelectedCycleId(json.selectedCycle._id);
          }
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Error loading report analytics');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCycleChange = (val: string) => {
    setSelectedCycleId(val);
    setDeptFilter('all');
    setRecFilter('all');
    setExpandedTraineeId(null);
    void loadAnalytics(val);
  };

  const traineeRows = useMemo(() => data?.traineeRows ?? [], [data?.traineeRows]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    traineeRows.forEach((r) => {
      if (r.department) set.add(r.department);
    });
    return Array.from(set).sort();
  }, [traineeRows]);

  const filteredTrainees = useMemo(() => {
    return traineeRows.filter((r) => {
      if (deptFilter !== 'all' && r.department !== deptFilter) return false;
      if (recFilter !== 'all') {
        if (recFilter === 'pending' && r.recommendation) return false;
        if (recFilter !== 'pending' && r.recommendation !== recFilter) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          r.traineeName.toLowerCase().includes(q) ||
          r.traineeStaffId.toLowerCase().includes(q) ||
          r.supervisorName.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [traineeRows, deptFilter, recFilter, search]);

  const kpis = data?.kpis || {};
  const supervisorCompetencies = data?.supervisorCompetencies || [];
  const traineeAreas = data?.traineeAreas || [];
  const recommendations = data?.recommendations || [];
  const overallComparison = data?.overallComparison || {};
  const departmentBreakdown = data?.departmentBreakdown || [];
  const supervisorBreakdown = data?.supervisorBreakdown || [];

  const totalRecommendations = recommendations.reduce((acc, r) => acc + r.count, 0);

  return (
    <>
      <header className="top-header no-print">
        <div>
          <h1 className="top-header-title">Report Analytics</h1>
          <span
            style={{
              display: 'block',
              fontSize: 12,
              color: 'var(--text-dim)',
              fontFamily: 'var(--font-mono)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            Cohort Competency Benchmarks, Calibration &amp; Talent Progression
          </span>
        </div>

        <div className="top-header-actions">
          <ThemeToggle />

          {selectedCycleId && selectedCycleId !== 'all' && (
            <a
              href={`/api/exports/excel?cycleId=${selectedCycleId}`}
              className="gh-btn gh-btn-ghost"
              style={{ textDecoration: 'none', padding: '8px 14px', fontSize: 13 }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Export Excel
            </a>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="gh-btn gh-btn-primary"
            style={{ padding: '8px 16px', fontSize: 13 }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            Print Report
          </button>
        </div>
      </header>

      <div className="page-container">
        {/* Print-only Executive Report Banner */}
        <div style={{ display: 'none' }} className="print-only-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '2px solid #0F172A', paddingBottom: 12, marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Image src="/genesis-logo.png" alt="Genesis Group" width={40} height={40} />
              <div>
                <div style={{ fontSize: 17, fontWeight: 800 }}>GENESIS GROUP — MTP EXECUTIVE ASSESSMENT ANALYTICS REPORT</div>
                <div style={{ fontSize: 12, color: '#475569' }}>
                  Cycle: {data?.selectedCycle ? `${data.selectedCycle.name} (${data.selectedCycle.cohort})` : 'All Cycles'} • Generated {new Date().toLocaleDateString('en-GB')}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Cycle Switcher & Executive Context Bar */}
        <div
          className="card no-print animate-in"
          style={{
            marginBottom: 20,
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-dim)' }}>
                Assessment Cohort
              </span>
            </div>

            <select
              value={selectedCycleId}
              onChange={(e) => handleCycleChange(e.target.value)}
              className="gh-input"
              style={{ width: 'auto', minWidth: 260, maxWidth: '100%', padding: '7px 12px', fontSize: 13, fontWeight: 600 }}
            >
              <option value="all">All Assessment Cycles (Combined)</option>
              {(data?.cycles || []).map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} ({c.cohort})
                </option>
              ))}
            </select>

            {data?.selectedCycle && (
              <span className={`gh-badge ${data.selectedCycle.status === 'open' ? 'gh-badge-open' : 'gh-badge-draft'}`}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
                {data.selectedCycle.status === 'open' ? 'Active Cycle' : data.selectedCycle.status}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-dim)' }}>
            <span>
              Total: <strong style={{ color: 'var(--text)' }}>{kpis.totalAppraisals || 0}</strong>
            </span>
            <span>
              Awaiting Sup.: <strong style={{ color: 'var(--warning)' }}>{kpis.awaitingSupervisor || 0}</strong>
            </span>
            <span>
              Avg Turnaround:{' '}
              <strong style={{ color: 'var(--text)' }}>
                {kpis.avgTurnaroundDays !== null && kpis.avgTurnaroundDays !== undefined ? `${kpis.avgTurnaroundDays}d` : '—'}
              </strong>
            </span>
            {selectedCycleId && selectedCycleId !== 'all' && (
              <Link
                href={`/admin/cycles/${selectedCycleId}/tracker`}
                style={{ color: 'var(--accent)', fontFamily: 'var(--font-sans)', fontWeight: 600, fontSize: 12, textDecoration: 'none' }}
              >
                Open Tracker →
              </Link>
            )}
          </div>
        </div>

        {loading ? (
          <div className="card" style={{ padding: 72, textAlign: 'center' }}>
            <div className="spinner spinner-lg" style={{ margin: '0 auto 14px auto' }} />
            <p style={{ color: 'var(--text-dim)', fontSize: 13, margin: 0 }}>
              Aggregating cohort ratings, supervisor evaluations, and calibration metrics...
            </p>
          </div>
        ) : error ? (
          <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--danger)' }}>
            <p style={{ fontWeight: 700, margin: 0 }}>{error}</p>
            <button onClick={() => void loadAnalytics(selectedCycleId)} className="gh-btn gh-btn-primary" style={{ marginTop: 14 }}>
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* 1. Executive KPI Summary Strip */}
            <div className="stat-grid animate-in" style={{ marginBottom: 24 }}>
              <div className="kpi-card">
                <div className="kpi-icon-chip" style={{ background: 'var(--success-dim)', color: 'var(--success)' }}>
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                </div>
                <div>
                  <div className="kpi-value" style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                    <span>
                      {kpis.complete || 0} / {kpis.totalAppraisals || 0}
                    </span>
                    <span className="gh-badge gh-badge-complete" style={{ fontSize: 11, padding: '2px 7px' }}>
                      {kpis.completionRatePct || 0}%
                    </span>
                  </div>
                  <div className="kpi-label">Evaluations Finalized</div>
                  <div className="kpi-sub">
                    {kpis.awaitingSupervisor || 0} awaiting supervisor
                  </div>
                </div>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon-chip" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                </div>
                <div>
                  <div className="kpi-value" style={{ color: getScoreTextColor(kpis.avgSupervisorScore ?? null) }}>
                    {kpis.avgSupervisorScore !== null && kpis.avgSupervisorScore !== undefined
                      ? kpis.avgSupervisorScore.toFixed(2)
                      : '—'}
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-dim)', marginLeft: 4 }}>/ 5.0</span>
                  </div>
                  <div className="kpi-label">Avg Supervisor Score</div>
                  <div className="kpi-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {kpis.strongestCompetency
                      ? `Top: ${kpis.strongestCompetency.shortLabel} (${kpis.strongestCompetency.average.toFixed(2)})`
                      : 'Across 7 core competencies'}
                  </div>
                </div>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon-chip" style={{ background: 'var(--info-dim)', color: 'var(--info)' }}>
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <polyline points="16 11 18 13 22 9" />
                  </svg>
                </div>
                <div>
                  <div className="kpi-value" style={{ color: getScoreTextColor(kpis.avgTraineeScore ?? null) }}>
                    {kpis.avgTraineeScore !== null && kpis.avgTraineeScore !== undefined
                      ? kpis.avgTraineeScore.toFixed(2)
                      : '—'}
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-dim)', marginLeft: 4 }}>/ 5.0</span>
                  </div>
                  <div className="kpi-label">Avg Trainee Self-Score</div>
                  <div className="kpi-sub">
                    Calibration gap:{' '}
                    <strong style={{ color: 'var(--text)' }}>
                      {kpis.avgCalibrationGap !== null && kpis.avgCalibrationGap !== undefined
                        ? `${kpis.avgCalibrationGap > 0 ? '+' : ''}${kpis.avgCalibrationGap}`
                        : '—'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon-chip" style={{ background: 'var(--warning-dim)', color: 'var(--warning)' }}>
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                    <polyline points="17 6 23 6 23 12" />
                  </svg>
                </div>
                <div>
                  <div className="kpi-value">
                    {kpis.fastTrackPromotionCount || 0}
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim)', marginLeft: 6 }}>Fast-Track</span>
                  </div>
                  <div className="kpi-label">Talent Progression</div>
                  <div className="kpi-sub">
                    {kpis.onTrackCount || 0} on track • {kpis.interventionNeededCount || 0} need review
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Two-Column Benchmarks: 7 Supervisor Competencies & Trainee Voice + Career Recommendations */}
            <div className="analytics-two-col animate-in animate-in-delay-1">
              {/* Left: Supervisor 7 Competencies */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <h3 className="card-title">Supervisor 7-Competency Benchmarks</h3>
                    <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
                      Mean ratings (1–5 scale), ≥ 4 share, and score spread
                    </p>
                  </div>
                  <span className="gh-badge gh-badge-draft">1–5 Scale</span>
                </div>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {supervisorCompetencies.map((comp, idx) => {
                    const pctWidth = Math.min(100, Math.round((comp.average / 5) * 100));
                    const isLast = idx === supervisorCompetencies.length - 1;
                    return (
                      <div
                        key={comp.id}
                        style={{
                          paddingBottom: isLast ? 0 : 14,
                          borderBottom: isLast ? 'none' : '1px solid var(--border-secondary)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 6 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{comp.shortLabel}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 1 }}>{comp.fullLabel}</div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <span style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--font-mono)', color: getScoreTextColor(comp.average) }}>
                              {comp.evaluatedCount > 0 ? comp.average.toFixed(2) : '—'}
                            </span>
                            <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-dim)' }}>
                              {comp.highPerformerPct}% ≥4 · {comp.commentsCount} notes
                            </div>
                          </div>
                        </div>

                        <div style={{ height: 6, background: 'var(--bg-tertiary)', borderRadius: 999, overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${pctWidth}%`,
                              height: '100%',
                              background: getScoreBarColor(comp.average),
                              borderRadius: 999,
                              transition: 'width 0.3s ease',
                            }}
                          />
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            flexWrap: 'wrap',
                            marginTop: 6,
                            fontSize: 11,
                            fontFamily: 'var(--font-mono)',
                            color: 'var(--text-dim)',
                          }}
                        >
                          {[5, 4, 3, 2, 1].map((star) => (
                            <span key={star}>
                              {star}★ <strong style={{ color: (comp.distribution[star] || 0) > 0 ? 'var(--text-muted)' : 'var(--text-dim)' }}>{comp.distribution[star] || 0}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Trainee Index + Career Recommendations */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h3 className="card-title">Trainee Onboarding &amp; Self-Assessment</h3>
                      <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
                        Onboarding transition, KPI clarity, training &amp; unit support
                      </p>
                    </div>
                    <span className="gh-badge gh-badge-complete">Trainee Voice</span>
                  </div>
                  <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
                    {traineeAreas.map((area) => {
                      const pctWidth = Math.min(100, Math.round((area.average / 5) * 100));
                      return (
                        <div key={area.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 5 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>
                                {area.shortLabel}
                              </span>
                              {area.confidential && (
                                <span className="gh-badge gh-badge-in_review" style={{ fontSize: 10, padding: '1px 7px' }}>
                                  HR Confidential
                                </span>
                              )}
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0, fontFamily: 'var(--font-mono)' }}>
                              <span style={{ fontSize: 14, fontWeight: 700, color: getScoreTextColor(area.average) }}>
                                {area.respondentCount > 0 ? area.average.toFixed(2) : '—'}
                              </span>
                              <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 6 }}>
                                {area.positivePct}% positive
                              </span>
                            </div>
                          </div>
                          <div style={{ height: 6, background: 'var(--bg-tertiary)', borderRadius: 999, overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${pctWidth}%`,
                                height: '100%',
                                background: getScoreBarColor(area.average),
                                borderRadius: 999,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Official Career Status Recommendations Breakdown */}
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h3 className="card-title">Supervisor Career Recommendations</h3>
                      <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
                        Post-assessment progression decisions
                      </p>
                    </div>
                    <span className="gh-badge gh-badge-draft">{totalRecommendations} Decided</span>
                  </div>
                  <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                    {recommendations.map((rec) => {
                      const pct = totalRecommendations > 0 ? Math.round((rec.count / totalRecommendations) * 100) : 0;
                      return (
                        <div key={rec.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, marginBottom: 5, gap: 8 }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: 'var(--text)' }}>
                              <span style={{ width: 8, height: 8, borderRadius: '50%', background: rec.color, flexShrink: 0 }} />
                              {rec.label}
                            </span>
                            <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-dim)', flexShrink: 0 }}>
                              <strong style={{ color: 'var(--text)' }}>{rec.count}</strong> ({pct}%)
                            </span>
                          </div>
                          <div style={{ height: 6, background: 'var(--bg-tertiary)', borderRadius: 999, overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${pct}%`,
                                height: '100%',
                                background: rec.color,
                                borderRadius: 999,
                                transition: 'width 0.3s ease',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Overall Rating Calibration & Department Breakdown */}
            <div className="analytics-two-col">
              {/* Overall Tier Comparison */}
              <div className="card">
                <div className="card-header" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <h3 className="card-title">Overall Rating Calibration</h3>
                    <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
                      Trainee self-rating vs. supervisor overall evaluation
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-dim)' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent)' }} />
                      Supervisor
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--info)' }} />
                      Trainee
                    </span>
                  </div>
                </div>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {(['tier5', 'tier4', 'tier3', 'tier2', 'tier1'] as const).map((tierKey, idx) => {
                    const row = overallComparison[tierKey] || { label: tierKey, supervisor: 0, trainee: 0 };
                    const maxCount = Math.max(1, kpis.totalAppraisals || 1);
                    const supPct = Math.round((row.supervisor / maxCount) * 100);
                    const trPct = Math.round((row.trainee / maxCount) * 100);
                    const isLast = idx === 4;
                    return (
                      <div
                        key={tierKey}
                        style={{
                          paddingBottom: isLast ? 0 : 12,
                          borderBottom: isLast ? 'none' : '1px solid var(--border-secondary)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 600, color: 'var(--text)', marginBottom: 7 }}>
                          <span>{row.label}</span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-dim)' }}>
                            Sup <strong style={{ color: 'var(--accent)' }}>{row.supervisor}</strong>
                            {' · '}
                            Self <strong style={{ color: 'var(--info)' }}>{row.trainee}</strong>
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <div style={{ height: 6, background: 'var(--bg-tertiary)', borderRadius: 999, overflow: 'hidden' }}>
                            <div style={{ width: `${supPct}%`, height: '100%', background: 'var(--accent)', borderRadius: 999 }} />
                          </div>
                          <div style={{ height: 6, background: 'var(--bg-tertiary)', borderRadius: 999, overflow: 'hidden' }}>
                            <div style={{ width: `${trPct}%`, height: '100%', background: 'var(--info)', borderRadius: 999 }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Department & Business Unit Leaderboard */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <h3 className="card-title">Department &amp; Unit Analytics</h3>
                    <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
                      Completion rates, competency averages &amp; fast-track outcomes
                    </p>
                  </div>
                </div>
                <div className="data-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Department</th>
                        <th>Trainees</th>
                        <th>Completed</th>
                        <th>Sup. Avg</th>
                        <th>Self Avg</th>
                        <th>Fast-Track</th>
                      </tr>
                    </thead>
                    <tbody>
                      {departmentBreakdown.length === 0 ? (
                        <tr>
                          <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-dim)' }}>
                            No department records available
                          </td>
                        </tr>
                      ) : (
                        departmentBreakdown.map((d) => (
                          <tr key={d.department}>
                            <td style={{ fontWeight: 600, color: 'var(--text)' }}>{d.department}</td>
                            <td style={{ fontFamily: 'var(--font-mono)' }}>{d.total}</td>
                            <td>
                              <span className={`gh-badge ${d.completionPct >= 75 ? 'gh-badge-complete' : d.completionPct > 0 ? 'gh-badge-open' : 'gh-badge-draft'}`}>
                                {d.completionPct}%
                              </span>
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: getScoreTextColor(d.avgSupervisorScore) }}>
                              {d.avgSupervisorScore !== null ? d.avgSupervisorScore.toFixed(2) : '—'}
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                              {d.avgTraineeScore !== null ? d.avgTraineeScore.toFixed(2) : '—'}
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)' }}>
                              {d.fastTrackCount > 0 ? (
                                <span className="gh-badge gh-badge-complete">{d.fastTrackCount}</span>
                              ) : (
                                <span style={{ color: 'var(--text-dim)' }}>0</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* 4. Supervisor Evaluation Completion & Turnaround */}
            <div className="card" style={{ marginBottom: 24 }}>
              <div className="card-header">
                <div>
                  <h3 className="card-title">Supervisor Completion &amp; Scoring Calibration</h3>
                  <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
                    Assessor workload, completion rate, average score awarded, and review turnaround
                  </p>
                </div>
              </div>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Supervisor</th>
                      <th>Department</th>
                      <th>Assigned</th>
                      <th>Completed</th>
                      <th>Pending</th>
                      <th>Completion</th>
                      <th>Avg Score Given</th>
                      <th>Avg Turnaround</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supervisorBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-dim)' }}>
                          No supervisor assignments recorded for this selection
                        </td>
                      </tr>
                    ) : (
                      supervisorBreakdown.map((s) => (
                        <tr key={s.supervisorId}>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--text)' }}>{s.name}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>{s.staffId}</div>
                          </td>
                          <td className="text-muted">{s.department}</td>
                          <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{s.assigned}</td>
                          <td style={{ fontFamily: 'var(--font-mono)', color: 'var(--success)', fontWeight: 600 }}>{s.completed}</td>
                          <td style={{ fontFamily: 'var(--font-mono)', color: s.pending > 0 ? 'var(--warning)' : 'var(--text-dim)', fontWeight: 600 }}>
                            {s.pending}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 110 }}>
                              <div className="progress-bar" style={{ flex: 1 }}>
                                <div className="progress-bar-fill" style={{ width: `${s.completionPct}%` }} />
                              </div>
                              <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-dim)' }}>{s.completionPct}%</span>
                            </div>
                          </td>
                          <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: getScoreTextColor(s.avgScoreGiven) }}>
                            {s.avgScoreGiven !== null ? `${s.avgScoreGiven.toFixed(2)} / 5` : '—'}
                          </td>
                          <td style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                            {s.avgTurnaroundDays !== null ? `${s.avgTurnaroundDays}d` : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 5. Individual Trainee Scorecard & Qualitative Analysis Explorer */}
            <div className="card">
              <div className="card-header" style={{ flexWrap: 'wrap', gap: 14 }}>
                <div>
                  <h3 className="card-title">Individual Trainee Scorecard &amp; Qualitative Analysis</h3>
                  <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
                    Select a trainee row to review competency comments, strengths, L&amp;D needs &amp; confidential HR notes
                  </p>
                </div>

                <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative' }}>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="var(--text-dim)"
                      strokeWidth="2"
                      style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                    >
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                      type="text"
                      placeholder="Search trainee, ID, supervisor..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="gh-input"
                      style={{ width: 220, padding: '7px 12px 7px 32px', fontSize: 12 }}
                    />
                  </div>

                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="gh-input"
                    style={{ width: 'auto', padding: '7px 12px', fontSize: 12 }}
                  >
                    <option value="all">All Departments</option>
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>

                  <select
                    value={recFilter}
                    onChange={(e) => setRecFilter(e.target.value)}
                    className="gh-input"
                    style={{ width: 'auto', padding: '7px 12px', fontSize: 12 }}
                  >
                    <option value="all">All Recommendations</option>
                    <option value="confirm_promotion">Fast-Track / Confirm</option>
                    <option value="retain_on_track">On Track</option>
                    <option value="extend_probation">Extend Probation (PIP)</option>
                    <option value="reassign_unit">Reassign Unit</option>
                    <option value="discontinue">Discontinue</option>
                    <option value="pending">Pending Decision</option>
                  </select>
                </div>
              </div>

              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Trainee</th>
                      <th>Unit &amp; Location</th>
                      <th>Supervisor</th>
                      <th>Self Avg</th>
                      <th>Sup. Avg</th>
                      <th>Gap</th>
                      <th>Overall</th>
                      <th>Recommendation</th>
                      <th className="no-print" style={{ textAlign: 'right' }}>Form</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTrainees.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--text-dim)' }}>
                          No trainee report records match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      filteredTrainees.flatMap((row) => {
                        const isExpanded = expandedTraineeId === row._id;
                        const mainRow = (
                          <tr
                            key={row._id}
                            onClick={() => setExpandedTraineeId(isExpanded ? null : row._id)}
                            style={{ cursor: 'pointer' }}
                          >
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="var(--text-dim)"
                                  strokeWidth="2.5"
                                  style={{
                                    transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                                    transition: 'transform 0.15s ease',
                                    flexShrink: 0,
                                  }}
                                >
                                  <polyline points="9 18 15 12 9 6" />
                                </svg>
                                <div>
                                  <div style={{ fontWeight: 600, color: 'var(--text)' }}>{row.traineeName}</div>
                                  <div style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
                                    {row.traineeStaffId}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 500, fontSize: 12 }}>{row.department}</div>
                              <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{row.location}</div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 500, fontSize: 12 }}>{row.supervisorName}</div>
                              <div style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
                                {row.supervisorStaffId}
                              </div>
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: getScoreTextColor(row.traineeAvg) }}>
                              {row.traineeAvg !== null ? row.traineeAvg.toFixed(2) : '—'}
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: getScoreTextColor(row.supervisorAvg) }}>
                              {row.supervisorAvg !== null ? row.supervisorAvg.toFixed(2) : '—'}
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                              {row.calibrationGap !== null ? (
                                <span
                                  style={{
                                    color:
                                      Math.abs(row.calibrationGap) <= 0.5
                                        ? 'var(--success)'
                                        : row.calibrationGap > 0.5
                                        ? 'var(--warning)'
                                        : 'var(--info)',
                                    fontWeight: 700,
                                  }}
                                >
                                  {row.calibrationGap > 0 ? `+${row.calibrationGap}` : row.calibrationGap}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td style={{ textTransform: 'capitalize', fontWeight: 500, fontSize: 12 }}>
                              {row.supervisorOverall ? String(row.supervisorOverall).replace(/_/g, ' ') : '—'}
                            </td>
                            <td>
                              <RecommendationBadge rec={row.recommendation} label={row.recommendationLabel} />
                            </td>
                            <td className="no-print" style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                              <Link
                                href={`/admin/print/${row._id}`}
                                className="gh-btn gh-btn-ghost"
                                style={{ padding: '5px 10px', fontSize: 11, textDecoration: 'none' }}
                              >
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                  <polyline points="14 2 14 8 20 8" />
                                </svg>
                                Official Form
                              </Link>
                            </td>
                          </tr>
                        );

                        if (!isExpanded) return [mainRow];

                        const detailRow = (
                          <tr key={`${row._id}_details`} style={{ background: 'var(--bg-3)' }}>
                            <td colSpan={9} style={{ padding: 20 }}>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 18 }}>
                                {/* Left: Supervisor Competency Scores & Comments */}
                                <div style={{ background: 'var(--bg-card)', padding: 16, borderRadius: 12, border: '1px solid var(--border)' }}>
                                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                                    Supervisor Competency Scores &amp; Comments
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    {supervisorCompetencies.map((comp) => {
                                      const rScore = row.supervisorRatings[comp.id];
                                      const cText = row.supervisorComments[comp.id];
                                      return (
                                        <div key={comp.id} style={{ borderBottom: '1px solid var(--border-secondary)', paddingBottom: 8 }}>
                                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600 }}>
                                            <span>{comp.shortLabel}</span>
                                            <span style={{ fontFamily: 'var(--font-mono)', color: getScoreTextColor(rScore) }}>
                                              {rScore !== null && rScore !== undefined ? `${rScore} / 5` : '—'}
                                            </span>
                                          </div>
                                          {cText && (
                                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3, lineHeight: 1.45 }}>
                                              &ldquo;{cText}&rdquo;
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Right: Qualitative Highlights & Confidential HR Notes */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                                  <div style={{ background: 'var(--bg-card)', padding: 16, borderRadius: 12, border: '1px solid var(--border)' }}>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--success)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                                      Supervisor Qualitative Report
                                    </div>
                                    <div style={{ fontSize: 12, marginBottom: 8 }}>
                                      <strong>Key Strengths:</strong>
                                      {row.keyStrengths.length > 0 ? (
                                        <ul style={{ margin: '4px 0 0 18px', padding: 0, color: 'var(--text-muted)' }}>
                                          {row.keyStrengths.map((s, idx) => (
                                            <li key={idx}>{s}</li>
                                          ))}
                                        </ul>
                                      ) : (
                                        <span style={{ color: 'var(--text-dim)', marginLeft: 6 }}>Not recorded</span>
                                      )}
                                    </div>
                                    <div style={{ fontSize: 12, marginBottom: 8 }}>
                                      <strong>Areas for Improvement:</strong>{' '}
                                      <span style={{ color: 'var(--text-muted)' }}>{row.improvementAreas || '—'}</span>
                                    </div>
                                    <div style={{ fontSize: 12 }}>
                                      <strong>Recommended L&amp;D Training:</strong>{' '}
                                      <span style={{ color: 'var(--text-muted)' }}>{row.recommendedTraining || '—'}</span>
                                    </div>
                                  </div>

                                  <div style={{ background: 'var(--bg-card)', padding: 16, borderRadius: 12, border: '1px solid var(--border)' }}>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--info)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                                      Trainee Self-Assessment &amp; HR Confidential Notes
                                    </div>
                                    <div style={{ fontSize: 12, marginBottom: 8 }}>
                                      <strong>Key Projects Delivered:</strong>
                                      {row.traineeProjects.length > 0 ? (
                                        <ul style={{ margin: '4px 0 0 18px', padding: 0, color: 'var(--text-muted)' }}>
                                          {row.traineeProjects.map((p, idx) => (
                                            <li key={idx}>{p}</li>
                                          ))}
                                        </ul>
                                      ) : (
                                        <span style={{ color: 'var(--text-dim)', marginLeft: 6 }}>—</span>
                                      )}
                                    </div>
                                    <div style={{ fontSize: 12, marginBottom: 8 }}>
                                      <strong>Unit &amp; Manager Rating (Confidential t_r4):</strong>{' '}
                                      <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                                        {row.traineeRatings.t_r4 ?? '—'} / 5
                                      </span>
                                      {row.traineeComments.t_r4 && (
                                        <div style={{ color: 'var(--text-muted)', fontStyle: 'italic', marginTop: 3 }}>
                                          &ldquo;{row.traineeComments.t_r4}&rdquo;
                                        </div>
                                      )}
                                    </div>
                                    <div style={{ fontSize: 12 }}>
                                      <strong>What Supervisor/Unit Can Do Differently (Confidential t_q3):</strong>{' '}
                                      <span style={{ color: 'var(--text-muted)' }}>
                                        {row.traineeConfidentialFeedback || '—'}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        );

                        return [mainRow, detailRow];
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      <style jsx>{`
        .analytics-two-col {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 24px;
          margin-bottom: 24px;
        }
        @media (max-width: 1080px) {
          .analytics-two-col {
            grid-template-columns: 1fr;
          }
        }
        @media print {
          .print-only-header {
            display: block !important;
          }
        }
      `}</style>
    </>
  );
}
