'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  getScoreTextColor,
  RecommendationBadge,
  TraineeAnalyticalRow,
  useAnalytics,
} from '../_components/AnalyticsContext';

export default function AnalyticsTraineesPage() {
  const { data, reload } = useAnalytics();

  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [recFilter, setRecFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [expandedTraineeId, setExpandedTraineeId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TraineeAnalyticalRow | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      setDeleteError(null);
      const res = await fetch(`/api/appraisals/${deleteTarget._id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: deleteReason.trim() || undefined }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to delete response');
      }
      if (expandedTraineeId === deleteTarget._id) {
        setExpandedTraineeId(null);
      }
      setDeleteTarget(null);
      setDeleteReason('');
      reload();
    } catch (e: unknown) {
      setDeleteError(e instanceof Error ? e.message : 'Failed to delete response');
    } finally {
      setDeleting(false);
    }
  };

  const traineeRows = useMemo(() => data?.traineeRows ?? [], [data?.traineeRows]);
  const supervisorCompetencies = data?.supervisorCompetencies || [];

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

  return (
    <div className="card animate-in">
      <div className="card-header" style={{ flexWrap: 'wrap', gap: 14 }}>
        <div>
          <h3 className="card-title">Individual Trainee Scorecards &amp; Qualitative Analysis</h3>
          <p className="text-xs text-muted" style={{ margin: '3px 0 0 0' }}>
            Showing {filteredTrainees.length} of {traineeRows.length} records — click any row to inspect comments, strengths &amp; confidential notes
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
            <option value="fast_track">Fast Track to Unit Head</option>
            <option value="confirm_promotion">Confirm Appointment</option>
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
                      <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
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
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteReason('');
                            setDeleteTarget(row);
                          }}
                          title="Delete this response"
                          className="gh-btn gh-btn-ghost"
                          style={{
                            padding: '5px 8px',
                            fontSize: 11,
                            color: 'var(--danger)',
                            borderColor: 'rgba(220, 38, 38, 0.25)',
                          }}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                );

                if (!isExpanded) return [mainRow];

                const detailRow = (
                  <tr key={`${row._id}_details`} style={{ background: 'var(--bg-3)' }}>
                    <td colSpan={9} style={{ padding: 20 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 18 }}>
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

      {deleteTarget && (
        <div
          className="no-print"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 120,
            padding: 20,
          }}
        >
          <div
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text)',
              borderRadius: 16,
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
              maxWidth: 460,
              width: '100%',
              padding: 28,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--danger)' }}>
              Delete Assessment Response
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.5 }}>
              Delete the response for <strong>{deleteTarget.traineeName || 'this trainee'}</strong> ({deleteTarget.traineeStaffId || 'N/A'})?
              It will be removed from analytics, cohort exports, tracker, and access links.
            </p>

            {deleteError && (
              <div
                style={{
                  marginTop: 12,
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: 'var(--danger-dim)',
                  color: 'var(--danger)',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {deleteError}
              </div>
            )}

            <div style={{ marginTop: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                Reason (Optional):
              </label>
              <input
                type="text"
                placeholder="e.g. Duplicate submission, test entry..."
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                className="gh-input"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="gh-btn gh-btn-ghost"
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="btn btn-danger"
                disabled={deleting}
              >
                {deleting ? 'Deleting...' : 'Delete Response'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
