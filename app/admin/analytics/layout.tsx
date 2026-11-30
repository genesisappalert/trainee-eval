'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AnalyticsProvider, useAnalytics } from './_components/AnalyticsContext';

function AnalyticsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data, loading, error, selectedCycleId, selectCycle, reload } = useAnalytics();

  const kpis = data?.kpis || {};
  const traineeCount = data?.traineeRows?.length ?? 0;

  const tabs = [
    {
      href: '/admin/analytics',
      label: 'Executive Overview',
      exact: true,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
        </svg>
      ),
    },
    {
      href: '/admin/analytics/competencies',
      label: 'Competencies & Voice',
      exact: false,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      ),
    },
    {
      href: '/admin/analytics/calibration',
      label: 'Calibration & Teams',
      exact: false,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
    },
    {
      href: '/admin/analytics/trainees',
      label: 'Trainee Scorecards',
      badge: traineeCount,
      exact: false,
      icon: (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      ),
    },
  ];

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

        {/* Shared Cohort Switcher & Subpage Navigation */}
        <div className="card no-print" style={{ marginBottom: 24, overflow: 'hidden' }}>
          <div
            style={{
              padding: '14px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 14,
              borderBottom: '1px solid var(--border-secondary)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.2">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-dim)' }}>
                  Cohort
                </span>
              </div>

              <select
                value={selectedCycleId}
                onChange={(e) => selectCycle(e.target.value)}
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
                  {data.selectedCycle.status === 'open' ? 'Active' : data.selectedCycle.status}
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
                Turnaround:{' '}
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

          {/* Report Subpage Tabs */}
          <nav
            aria-label="Analytics report sections"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 16px',
              background: 'var(--bg-3)',
              overflowX: 'auto',
            }}
          >
            {tabs.map((tab) => {
              const isActive = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '12px 14px',
                    fontSize: 13,
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? 'var(--accent)' : 'var(--text-muted)',
                    textDecoration: 'none',
                    borderBottom: isActive ? '2px solid var(--accent)' : '2px solid transparent',
                    whiteSpace: 'nowrap',
                    transition: 'color 0.15s ease, border-color 0.15s ease',
                  }}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && !loading && (
                    <span
                      style={{
                        fontSize: 10,
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: isActive ? 'var(--accent-dim)' : 'var(--bg-card)',
                        color: isActive ? 'var(--accent)' : 'var(--text-dim)',
                        border: `1px solid ${isActive ? 'var(--accent-border)' : 'var(--border)'}`,
                      }}
                    >
                      {tab.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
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
            <button type="button" onClick={reload} className="gh-btn gh-btn-primary" style={{ marginTop: 14 }}>
              Retry
            </button>
          </div>
        ) : (
          children
        )}
      </div>

      <style jsx>{`
        @media print {
          .print-only-header {
            display: block !important;
          }
        }
      `}</style>
    </>
  );
}

export default function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  return (
    <AnalyticsProvider>
      <AnalyticsShell>{children}</AnalyticsShell>
    </AnalyticsProvider>
  );
}
