'use client';

import Link from 'next/link';
import { getScoreTextColor, useAnalytics } from './_components/AnalyticsContext';

export default function AnalyticsOverviewPage() {
  const { data } = useAnalytics();

  const kpis = data?.kpis || {};
  const recommendations = data?.recommendations || [];
  const supervisorCompetencies = data?.supervisorCompetencies || [];
  const departmentBreakdown = data?.departmentBreakdown || [];
  const totalRecommendations = recommendations.reduce((acc, r) => acc + r.count, 0);

  const sortedComps = supervisorCompetencies.filter((c) => c.evaluatedCount > 0).sort((a, b) => b.average - a.average);
  const strongest = kpis.strongestCompetency || sortedComps[0] || null;
  const weakest = kpis.weakestCompetency || sortedComps[sortedComps.length - 1] || null;

  return (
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
            <div className="kpi-sub">{kpis.awaitingSupervisor || 0} awaiting supervisor</div>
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
              {strongest ? `Top: ${strongest.shortLabel} (${strongest.average.toFixed(2)})` : 'Across 7 core competencies'}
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

      {/* 2. Executive Summary Panels */}
      <div className="analytics-two-col animate-in animate-in-delay-1">
        {/* Career Status Recommendations */}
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
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {recommendations.map((rec) => {
              const pct = totalRecommendations > 0 ? Math.round((rec.count / totalRecommendations) * 100) : 0;
              return (
                <div key={rec.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, marginBottom: 5, gap: 8 }}>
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
          <div className="card-footer" style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Link href="/admin/analytics/trainees" style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)', textDecoration: 'none' }}>
              Inspect Individual Outcomes →
            </Link>
          </div>
        </div>

        {/* Cohort Highlights & Report Drill-Downs */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Cohort Executive Highlights</h3>
              <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
                Key benchmark signals and quick report sections
              </p>
            </div>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-3)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--success)' }}>
                  Strongest Competency
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginTop: 4 }}>
                  {strongest ? strongest.shortLabel : '—'}
                </div>
                <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-dim)', marginTop: 2 }}>
                  {strongest ? `${strongest.average.toFixed(2)} / 5.0 · ${strongest.highPerformerPct}% ≥4★` : 'No ratings yet'}
                </div>
              </div>

              <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-3)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--warning)' }}>
                  Development Focus
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginTop: 4 }}>
                  {weakest ? weakest.shortLabel : '—'}
                </div>
                <div style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-dim)', marginTop: 2 }}>
                  {weakest ? `${weakest.average.toFixed(2)} / 5.0 · ${weakest.needsDevPct}% ≤2★` : 'No ratings yet'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Link
                href="/admin/analytics/competencies"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '11px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  textDecoration: 'none',
                  color: 'var(--text)',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Competencies &amp; Trainee Voice</div>
                  <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                    7 supervisor competencies + 5 trainee onboarding metrics
                  </div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>View →</span>
              </Link>

              <Link
                href="/admin/analytics/calibration"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '11px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  textDecoration: 'none',
                  color: 'var(--text)',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Calibration, Departments &amp; Supervisors</div>
                  <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                    {departmentBreakdown.length} departments • Self vs. supervisor scoring alignment
                  </div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>View →</span>
              </Link>

              <Link
                href="/admin/analytics/trainees"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '11px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  textDecoration: 'none',
                  color: 'var(--text)',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Individual Trainee Scorecards</div>
                  <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                    {kpis.totalAppraisals || 0} appraisals • Competency remarks &amp; confidential HR notes
                  </div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>View →</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
