'use client';

import { getScoreBarColor, getScoreTextColor, useAnalytics } from '../_components/AnalyticsContext';

export default function AnalyticsCompetenciesPage() {
  const { data } = useAnalytics();

  const supervisorCompetencies = data?.supervisorCompetencies || [];
  const traineeAreas = data?.traineeAreas || [];

  return (
    <div className="analytics-two-col animate-in">
      {/* Left: Supervisor 7 Competencies */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Supervisor 7-Competency Benchmarks</h3>
            <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
              Mean ratings (1–5 scale), ≥ 4 share, and rating distribution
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
                      {star}★{' '}
                      <strong style={{ color: (comp.distribution[star] || 0) > 0 ? 'var(--text-muted)' : 'var(--text-dim)' }}>
                        {comp.distribution[star] || 0}
                      </strong>
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Trainee Onboarding & Self-Assessment Index */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Trainee Onboarding &amp; Self-Assessment Index</h3>
            <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
              Onboarding transition, KPI clarity, classroom training &amp; unit support
            </p>
          </div>
          <span className="gh-badge gh-badge-complete">Trainee Voice</span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {traineeAreas.map((area, idx) => {
            const pctWidth = Math.min(100, Math.round((area.average / 5) * 100));
            const isLast = idx === traineeAreas.length - 1;
            return (
              <div
                key={area.id}
                style={{
                  paddingBottom: isLast ? 0 : 14,
                  borderBottom: isLast ? 'none' : '1px solid var(--border-secondary)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 5 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{area.shortLabel}</span>
                    {area.confidential && (
                      <span className="gh-badge gh-badge-in_review" style={{ fontSize: 10, padding: '1px 7px' }}>
                        HR Confidential
                      </span>
                    )}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0, fontFamily: 'var(--font-mono)' }}>
                    <span style={{ fontSize: 15, fontWeight: 700, color: getScoreTextColor(area.average) }}>
                      {area.respondentCount > 0 ? area.average.toFixed(2) : '—'}
                    </span>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                      {area.positivePct}% positive · {area.commentsCount} notes
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 6 }}>{area.fullLabel}</div>

                <div style={{ height: 6, background: 'var(--bg-tertiary)', borderRadius: 999, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${pctWidth}%`,
                      height: '100%',
                      background: getScoreBarColor(area.average),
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
                      {star}★{' '}
                      <strong style={{ color: (area.distribution[star] || 0) > 0 ? 'var(--text-muted)' : 'var(--text-dim)' }}>
                        {area.distribution[star] || 0}
                      </strong>
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
