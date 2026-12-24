'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export interface CycleOption {
  _id: string;
  name: string;
  slug: string;
  cohort: string;
  status: string;
}

export interface SelectedCycleInfo extends CycleOption {
  traineeDeadline?: string;
  supervisorDeadline?: string;
}

export interface CompetencyStat {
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

export interface TraineeAreaStat {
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

export interface RecommendationStat {
  id: string;
  label: string;
  count: number;
  color: string;
}

export interface OverallTierComparison {
  label: string;
  supervisor: number;
  trainee: number;
}

export interface DepartmentStat {
  department: string;
  total: number;
  complete: number;
  completionPct: number;
  avgSupervisorScore: number | null;
  avgTraineeScore: number | null;
  fastTrackCount: number;
  pipOrAttentionCount: number;
}

export interface SupervisorPerfStat {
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

export interface TraineeAnalyticalRow {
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

export interface AnalyticsKpis {
  totalAppraisals?: number;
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

export interface AnalyticsData {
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

export function getScoreBarColor(score: number | null) {
  if (score === null || score === 0) return 'var(--border)';
  if (score >= 4.2) return 'var(--success)';
  if (score >= 3.4) return 'var(--accent)';
  if (score >= 2.5) return 'var(--warning)';
  return 'var(--danger)';
}

export function getScoreTextColor(score: number | null) {
  if (score === null || score === 0) return 'var(--text-dim)';
  if (score >= 4.2) return 'var(--success)';
  if (score >= 3.4) return 'var(--text)';
  if (score >= 2.5) return 'var(--warning)';
  return 'var(--danger)';
}

export function RecommendationBadge({ rec, label }: { rec: string | null; label: string | null }) {
  if (!rec) {
    return (
      <span className="gh-badge gh-badge-draft">
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
        Awaiting Supervisor
      </span>
    );
  }
  const map: Record<string, { cls: string; text: string }> = {
    fast_track: { cls: 'gh-badge-complete', text: 'Fast Track to Unit Head' },
    confirm_promotion: { cls: 'gh-badge-complete', text: 'Confirm Appointment' },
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

interface AnalyticsContextValue {
  data: AnalyticsData | null;
  loading: boolean;
  error: string | null;
  selectedCycleId: string;
  selectCycle: (cycleId: string) => void;
  reload: () => void;
}

const AnalyticsContext = createContext<AnalyticsContextValue | null>(null);

export function AnalyticsProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCycleId, setSelectedCycleId] = useState<string>('');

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
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const initialCycle = params?.get('cycleId') || '';

    (async () => {
      try {
        const query = initialCycle ? `?cycleId=${encodeURIComponent(initialCycle)}` : '';
        const res = await fetch(`/api/admin/analytics${query}`);
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || 'Failed to load analytics report');
        }
        const json = (await res.json()) as AnalyticsData;
        if (!cancelled) {
          setData(json);
          if (initialCycle) {
            setSelectedCycleId(initialCycle);
          } else if (json.selectedCycle?._id) {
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

  const selectCycle = useCallback(
    (cycleId: string) => {
      setSelectedCycleId(cycleId);
      void loadAnalytics(cycleId);
    },
    [loadAnalytics]
  );

  const reload = useCallback(() => {
    void loadAnalytics(selectedCycleId || undefined);
  }, [loadAnalytics, selectedCycleId]);

  return (
    <AnalyticsContext.Provider
      value={{
        data,
        loading,
        error,
        selectedCycleId,
        selectCycle,
        reload,
      }}
    >
      {children}
    </AnalyticsContext.Provider>
  );
}

export function useAnalytics() {
  const ctx = useContext(AnalyticsContext);
  if (!ctx) {
    throw new Error('useAnalytics must be used inside AnalyticsProvider');
  }
  return ctx;
}
