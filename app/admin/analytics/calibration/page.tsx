'use client';

import { getScoreTextColor, useAnalytics } from '../_components/AnalyticsContext';

export default function AnalyticsCalibrationPage() {
  const { data } = useAnalytics();

  const kpis = data?.kpis || {};
  const overallComparison = data?.overallComparison || {};
  const departmentBreakdown = data?.departmentBreakdown || [];
  const supervisorBreakdown = data?.supervisorBreakdown || [];

  return (
    <>
      <div className="analytics-two-col animate-in">
        {/* Overall Rating Calibration */}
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

        {/* Department & Business Unit Analytics */}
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

      {/* Supervisor Completion & Turnaround Calibration */}
      <div className="card animate-in animate-in-delay-1">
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
    </>
  );
}
