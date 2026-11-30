'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { ThemeToggle } from '@/components/ThemeToggle';

interface SupervisorItem {
  _id: string;
  staffId: string;
  name: string;
  email: string;
  department: string;
  location: string;
  roles?: string[];
  accessCode: string | null;
  active: boolean;
  lockedUntil: string | null;
  mustChangePassword: boolean;
  assignedCount: number;
  completedCount: number;
  createdAt: string;
}

interface BulkCreatedItem {
  staffId: string;
  name: string;
  accessCode: string;
}

export default function AdminSupervisorsPage() {
  const { data: session } = useSession();
  const [supervisors, setSupervisors] = useState<SupervisorItem[]>([]);
  const [callerIsSuperAdmin, setCallerIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modals
  const [singleModalOpen, setSingleModalOpen] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);

  // Single form state
  const [staffId, setStaffId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [location, setLocation] = useState('');
  const [customAccessCode, setCustomAccessCode] = useState('');
  const [accessCodeModal, setAccessCodeModal] = useState<{ name: string; staffId: string; accessCode: string } | null>(null);

  // Bulk state
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkResult, setBulkResult] = useState<BulkCreatedItem[] | null>(null);

  // Upgrade to Root modal state
  const [promoteTarget, setPromoteTarget] = useState<SupervisorItem | null>(null);
  const [promotePasswordMode, setPromotePasswordMode] = useState<'keep' | 'generate' | 'custom'>('keep');
  const [promoteCustomPassword, setPromoteCustomPassword] = useState('');
  const [showPromotePassword, setShowPromotePassword] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [promotedSummary, setPromotedSummary] = useState<{
    name: string;
    staffId: string;
    email: string;
    accessCode: string | null;
    tempPassword: string | null;
  } | null>(null);

  // Revoke Root confirmation modal state
  const [revokeTarget, setRevokeTarget] = useState<SupervisorItem | null>(null);
  const [revoking, setRevoking] = useState(false);

  const currentUserId = (session?.user as { id?: string } | undefined)?.id;

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  const fetchSupervisors = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/supervisors');
      if (!res.ok) throw new Error('Failed to load supervisors');
      const data = await res.json();
      setSupervisors(data.supervisors || []);
      setCallerIsSuperAdmin(Boolean(data.callerIsSuperAdmin));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load supervisors');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/supervisors');
        if (!res.ok) throw new Error('Failed to load supervisors');
        const data = await res.json();
        if (!cancelled) {
          setSupervisors(data.supervisors || []);
          setCallerIsSuperAdmin(Boolean(data.callerIsSuperAdmin));
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load supervisors');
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

  const handleCreateSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/supervisors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId,
          name,
          email,
          department,
          location,
          customAccessCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create supervisor');

      setSingleModalOpen(false);
      setStaffId('');
      setName('');
      setEmail('');
      setDepartment('');
      setLocation('');
      setCustomAccessCode('');

      setAccessCodeModal({
        name: data.user.name,
        staffId: data.user.staffId,
        accessCode: data.user.accessCode,
      });
      void fetchSupervisors();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create supervisor');
    }
  };

  const handleRegenerateCode = async (sup: SupervisorItem) => {
    if (!confirm(`Generate a new access code for ${sup.name}? Their previous code will stop working.`)) return;
    try {
      const res = await fetch(`/api/supervisors/${sup._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'regenerate_access_code' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to regenerate code');

      setAccessCodeModal({
        name: sup.name,
        staffId: sup.staffId,
        accessCode: data.accessCode,
      });
      void fetchSupervisors();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to regenerate code');
    }
  };

  const handleBulkSubmit = async () => {
    if (!bulkCsvText.trim()) return;
    try {
      setBulkSubmitting(true);
      const lines = bulkCsvText.trim().split('\n');
      const items: Record<string, string>[] = [];
      for (const line of lines) {
        if (!line.trim()) continue;
        const parts = line.split(',').map((p) => p.trim());
        if (parts[0].toLowerCase() === 'staffid' || parts[0].toLowerCase() === 'staff_id') continue;
        items.push({
          staffId: parts[0] || '',
          name: parts[1] || '',
          email: parts[2] || '',
          department: parts[3] || '',
          location: parts[4] || '',
          accessCode: parts[5] || '',
        });
      }

      const res = await fetch('/api/supervisors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ supervisors: items }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Bulk upload failed');

      setBulkResult(data.created || []);
      void fetchSupervisors();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Bulk upload failed');
    } finally {
      setBulkSubmitting(false);
    }
  };

  const handleToggleActive = async (sup: SupervisorItem) => {
    try {
      const res = await fetch(`/api/supervisors/${sup._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_active' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update status');
      showToast('success', `${sup.name} has been ${data.active ? 'activated' : 'deactivated'}.`);
      void fetchSupervisors();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleUnlock = async (sup: SupervisorItem) => {
    try {
      const res = await fetch(`/api/supervisors/${sup._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to unlock account');
      showToast('success', `Account unlocked for ${sup.name}.`);
      void fetchSupervisors();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to unlock account');
    }
  };

  const openPromoteModal = (sup: SupervisorItem) => {
    setPromoteTarget(sup);
    setPromotePasswordMode('keep');
    setPromoteCustomPassword('');
    setShowPromotePassword(false);
  };

  const handlePromoteConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoteTarget) return;

    if (promotePasswordMode === 'custom' && promoteCustomPassword.trim().length < 6) {
      showToast('error', 'Admin password must be at least 6 characters long.');
      return;
    }

    try {
      setPromoting(true);
      const res = await fetch(`/api/supervisors/${promoteTarget._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'promote_to_root',
          generatePassword: promotePasswordMode === 'generate',
          password: promotePasswordMode === 'custom' ? promoteCustomPassword.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upgrade supervisor to Root');

      const upgraded = promoteTarget;
      setPromoteTarget(null);
      setPromotedSummary({
        name: upgraded.name,
        staffId: upgraded.staffId,
        email: upgraded.email,
        accessCode: upgraded.accessCode,
        tempPassword: data.tempPassword || null,
      });
      showToast('success', `${upgraded.name} upgraded to Root (Superadmin).`);
      void fetchSupervisors();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to upgrade supervisor to Root');
    } finally {
      setPromoting(false);
    }
  };

  const handleRevokeConfirm = async () => {
    if (!revokeTarget) return;
    try {
      setRevoking(true);
      const res = await fetch(`/api/supervisors/${revokeTarget._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke_root' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to revoke Root privileges');

      showToast('success', `Root privileges revoked for ${revokeTarget.name}.`);
      setRevokeTarget(null);
      void fetchSupervisors();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to revoke Root privileges');
    } finally {
      setRevoking(false);
    }
  };

  const copyToClipboard = (text: string, label: string = 'Access code') => {
    navigator.clipboard.writeText(text);
    showToast('success', `${label} (${text}) copied to clipboard.`);
  };

  const filtered = supervisors.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.staffId.toLowerCase().includes(q) ||
      (s.accessCode && s.accessCode.toLowerCase().includes(q)) ||
      s.department.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q)
    );
  });

  const rootCount = supervisors.filter((s) => s.roles?.includes('superadmin')).length;

  return (
    <>
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 24,
            zIndex: 9999,
            background: toast.type === 'success' ? 'var(--success)' : 'var(--danger)',
            color: '#fff',
            padding: '11px 18px',
            borderRadius: 10,
            boxShadow: 'var(--shadow-lg)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {toast.message}
        </div>
      )}

      <header className="top-header">
        <div>
          <h1 className="top-header-title">Supervisor Directory</h1>
          <span style={{ fontSize: 12, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
            Access Codes, Assignments &amp; Privilege Controls
          </span>
        </div>

        <div className="top-header-actions">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => {
              setBulkResult(null);
              setBulkModalOpen(true);
            }}
            className="gh-btn gh-btn-ghost"
            style={{ fontSize: 13, padding: '8px 14px' }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            Bulk CSV Import
          </button>
          <button
            type="button"
            onClick={() => setSingleModalOpen(true)}
            className="gh-btn gh-btn-primary"
            style={{ fontSize: 13, padding: '8px 16px' }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add Supervisor
          </button>
        </div>
      </header>

      <div className="page-container">
        {error && (
          <div
            className="card"
            style={{
              marginBottom: 20,
              padding: '14px 18px',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        {/* Directory Box */}
        <div className="card">
          <div
            className="card-header"
            style={{ flexWrap: 'wrap', gap: 12, background: 'var(--bg-3)' }}
          >
            <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: 420 }}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--text-dim)"
                strokeWidth="2"
                style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder="Search by name, staff ID, or access code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="gh-input"
                style={{ padding: '8px 14px 8px 34px', fontSize: 13 }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 13, color: 'var(--text-dim)', fontWeight: 600 }}>
              <span>
                Supervisors: <strong style={{ color: 'var(--text)', fontFamily: 'var(--font-mono)' }}>{supervisors.length}</strong>
              </span>
              {rootCount > 0 && (
                <span>
                  Root Level: <strong style={{ color: 'var(--accent)', fontFamily: 'var(--font-mono)' }}>{rootCount}</strong>
                </span>
              )}
            </div>
          </div>

          {loading ? (
            <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-dim)' }}>
              <div className="spinner" style={{ margin: '0 auto 12px auto' }} />
              <p style={{ margin: 0, fontSize: 13 }}>Loading supervisors...</p>
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-dim)', fontSize: 13 }}>
              No supervisors match your search.
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Supervisor</th>
                    <th>Staff ID</th>
                    <th>Access Code</th>
                    <th>Department &amp; Location</th>
                    <th>Status</th>
                    <th>Trainee Load</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((sup) => {
                    const isLocked = sup.lockedUntil && new Date(sup.lockedUntil) > new Date();
                    const isRoot = Boolean(sup.roles?.includes('superadmin'));
                    const isHrAdmin = Boolean(sup.roles?.includes('hr_admin') && !isRoot);
                    const isSelf = sup._id === currentUserId;

                    return (
                      <tr key={sup._id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, color: 'var(--text)' }}>{sup.name}</span>
                            {isRoot && (
                              <span
                                className="gh-badge gh-badge-high"
                                style={{ fontSize: 10, padding: '2px 7px', letterSpacing: '0.03em' }}
                                title="Root (Superadmin) privileges enabled"
                              >
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                </svg>
                                ROOT
                              </span>
                            )}
                            {isHrAdmin && (
                              <span className="gh-badge gh-badge-open" style={{ fontSize: 10, padding: '2px 7px' }}>
                                HR ADMIN
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 2 }}>{sup.email}</div>
                        </td>

                        <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-muted)' }}>
                          {sup.staffId}
                        </td>

                        {/* Access Code Column */}
                        <td>
                          {sup.accessCode ? (
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                background: 'var(--bg-3)',
                                padding: '4px 9px',
                                borderRadius: 6,
                                border: '1px solid var(--border)',
                              }}
                            >
                              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--text)', letterSpacing: '0.04em', fontSize: 12 }}>
                                {sup.accessCode}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(sup.accessCode!, 'Access code')}
                                title="Copy Access Code"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--text-dim)', display: 'flex' }}
                              >
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                </svg>
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--danger)', fontSize: 11, fontWeight: 600 }}>No code set</span>
                          )}
                        </td>

                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-muted)', fontSize: 12 }}>{sup.department || '—'}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{sup.location || '—'}</div>
                        </td>

                        <td>
                          {isLocked ? (
                            <span className="gh-badge gh-badge-high">Locked</span>
                          ) : sup.active ? (
                            <span className="gh-badge gh-badge-complete">Active</span>
                          ) : (
                            <span className="gh-badge gh-badge-draft">Deactivated</span>
                          )}
                        </td>

                        <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                          <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text)' }}>{sup.assignedCount}</span> assigned (
                          <span style={{ color: 'var(--success)', fontFamily: 'var(--font-mono)' }}>{sup.completedCount}</span> done)
                        </td>

                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                            {isLocked && (
                              <button
                                type="button"
                                onClick={() => handleUnlock(sup)}
                                className="gh-btn"
                                style={{
                                  padding: '5px 10px',
                                  fontSize: 11,
                                  background: 'var(--warning-dim)',
                                  border: '1px solid var(--warning)',
                                  color: 'var(--warning)',
                                }}
                              >
                                Unlock
                              </button>
                            )}

                            {callerIsSuperAdmin && !isRoot && sup.active && (
                              <button
                                type="button"
                                onClick={() => openPromoteModal(sup)}
                                className="gh-btn gh-btn-soft"
                                style={{ padding: '5px 10px', fontSize: 11 }}
                                title="Upgrade supervisor to Root (Superadmin)"
                              >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                  <polyline points="9 12 12 9 15 12" />
                                  <line x1="12" y1="9" x2="12" y2="16" />
                                </svg>
                                Upgrade to Root
                              </button>
                            )}

                            {callerIsSuperAdmin && isRoot && !isSelf && (
                              <button
                                type="button"
                                onClick={() => setRevokeTarget(sup)}
                                className="gh-btn gh-btn-ghost"
                                style={{ padding: '5px 10px', fontSize: 11, color: 'var(--danger)', borderColor: 'var(--accent-border)' }}
                                title="Revoke Root (Superadmin) privileges"
                              >
                                Revoke Root
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleRegenerateCode(sup)}
                              className="gh-btn gh-btn-ghost"
                              style={{ padding: '5px 10px', fontSize: 11 }}
                            >
                              New Code
                            </button>

                            {(!isRoot || callerIsSuperAdmin) && !isSelf && (
                              <button
                                type="button"
                                onClick={() => handleToggleActive(sup)}
                                style={{
                                  padding: '5px 8px',
                                  borderRadius: 6,
                                  background: 'none',
                                  border: 'none',
                                  color: sup.active ? 'var(--text-dim)' : 'var(--success)',
                                  cursor: 'pointer',
                                  fontSize: 11,
                                  fontWeight: 600,
                                }}
                              >
                                {sup.active ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* UPGRADE TO ROOT MODAL */}
      {promoteTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 120, padding: 20 }}>
          <form
            onSubmit={handlePromoteConfirm}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text)',
              borderRadius: 16,
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
              maxWidth: 500,
              width: '100%',
              padding: 28,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: 'var(--accent-dim)',
                  color: 'var(--accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <polyline points="9 12 12 9 15 12" />
                  <line x1="12" y1="9" x2="12" y2="16" />
                </svg>
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
                  Upgrade Supervisor to Root
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
                  {promoteTarget.name} • {promoteTarget.staffId}
                </div>
              </div>
            </div>

            <div
              style={{
                marginTop: 14,
                padding: '12px 14px',
                borderRadius: 10,
                background: 'var(--accent-dim)',
                border: '1px solid var(--accent-border)',
                fontSize: 12.5,
                color: 'var(--text-muted)',
                lineHeight: 1.5,
              }}
            >
              Granting <strong style={{ color: 'var(--accent)' }}>Root (Superadmin)</strong> privileges gives{' '}
              <strong style={{ color: 'var(--text)' }}>{promoteTarget.name}</strong> full governance over cycles,
              analytics, admins &amp; role assignments, exports, and audit logs while preserving their existing
              supervisor access and assigned trainees.
            </div>

            <div style={{ marginTop: 18 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                Admin Console Login Credentials:
              </label>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label className={`radio-option ${promotePasswordMode === 'keep' ? 'selected' : ''}`} style={{ padding: '10px 12px' }}>
                  <input
                    type="radio"
                    name="promotePasswordMode"
                    checked={promotePasswordMode === 'keep'}
                    onChange={() => setPromotePasswordMode('keep')}
                  />
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)' }}>
                      Keep existing credentials
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                      Can sign in via existing Supervisor Access Code ({promoteTarget.accessCode || 'if set'}) and will automatically land on the Admin Console.
                    </div>
                  </div>
                </label>

                <label className={`radio-option ${promotePasswordMode === 'generate' ? 'selected' : ''}`} style={{ padding: '10px 12px' }}>
                  <input
                    type="radio"
                    name="promotePasswordMode"
                    checked={promotePasswordMode === 'generate'}
                    onChange={() => setPromotePasswordMode('generate')}
                  />
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)' }}>
                      Auto-generate Staff ID Admin Password
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                      Creates a one-time temporary password for Staff ID + Password login.
                    </div>
                  </div>
                </label>

                <label className={`radio-option ${promotePasswordMode === 'custom' ? 'selected' : ''}`} style={{ padding: '10px 12px' }}>
                  <input
                    type="radio"
                    name="promotePasswordMode"
                    checked={promotePasswordMode === 'custom'}
                    onChange={() => setPromotePasswordMode('custom')}
                  />
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)' }}>
                      Set custom Admin Password
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                      Specify an initial password (min 6 characters) for Staff ID + Password login.
                    </div>
                  </div>
                </label>
              </div>

              {promotePasswordMode === 'custom' && (
                <div style={{ marginTop: 10, position: 'relative' }}>
                  <input
                    type={showPromotePassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Enter password (min 6 characters)"
                    value={promoteCustomPassword}
                    onChange={(e) => setPromoteCustomPassword(e.target.value)}
                    className="gh-input"
                    style={{ paddingRight: 64, fontSize: 13 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPromotePassword(!showPromotePassword)}
                    style={{
                      position: 'absolute',
                      right: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-dim)',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {showPromotePassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}>
              <button
                type="button"
                onClick={() => setPromoteTarget(null)}
                className="gh-btn gh-btn-ghost"
                disabled={promoting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="gh-btn gh-btn-primary"
                disabled={promoting}
              >
                {promoting ? 'Upgrading...' : 'Confirm Upgrade to Root'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PROMOTED SUMMARY MODAL */}
      {promotedSummary && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 130, padding: 20 }}>
          <div
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text)',
              borderRadius: 16,
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
              maxWidth: 480,
              width: '100%',
              padding: 28,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  background: 'var(--success-dim)',
                  color: 'var(--success)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Root Access Activated</h3>
                <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                  {promotedSummary.name} ({promotedSummary.staffId}) now has Superadmin privileges.
                </div>
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-3)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontSize: 13,
              }}
            >
              <div>
                <span style={{ color: 'var(--text-dim)' }}>Staff ID:</span>{' '}
                <strong style={{ fontFamily: 'var(--font-mono)' }}>{promotedSummary.staffId}</strong>
              </div>
              {promotedSummary.accessCode && (
                <div>
                  <span style={{ color: 'var(--text-dim)' }}>Supervisor Access Code:</span>{' '}
                  <strong style={{ fontFamily: 'var(--font-mono)' }}>{promotedSummary.accessCode}</strong>
                </div>
              )}
              {promotedSummary.tempPassword && (
                <div>
                  <span style={{ color: 'var(--text-dim)' }}>Admin Password (one-time view):</span>{' '}
                  <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}>{promotedSummary.tempPassword}</strong>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
              {promotedSummary.tempPassword && (
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      `Staff ID: ${promotedSummary.staffId} | Admin Password: ${promotedSummary.tempPassword}`,
                      'Root credentials'
                    )
                  }
                  className="gh-btn gh-btn-ghost"
                >
                  Copy Credentials
                </button>
              )}
              <button
                type="button"
                onClick={() => setPromotedSummary(null)}
                className="gh-btn gh-btn-primary"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REVOKE ROOT MODAL */}
      {revokeTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 120, padding: 20 }}>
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
              Revoke Root Privileges
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.5 }}>
              Remove Root (Superadmin &amp; HR Admin) access from <strong>{revokeTarget.name}</strong> ({revokeTarget.staffId})?
              They will remain an active Supervisor with their access code and assigned trainees intact.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="gh-btn gh-btn-ghost"
                disabled={revoking}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRevokeConfirm}
                className="btn btn-danger"
                disabled={revoking}
              >
                {revoking ? 'Revoking...' : 'Confirm Revoke Root'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SINGLE SUPERVISOR MODAL */}
      {singleModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }}>
          <form
            onSubmit={handleCreateSingle}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text)',
              borderRadius: 16,
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
              maxWidth: 500,
              width: '100%',
              padding: 28,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>Add Supervisor</h3>
            <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 4 }}>
              The system will assign an Access Code so the supervisor can log in without needing a password.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 18 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Staff ID: *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. GEN-SUP-012"
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                  className="gh-input"
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Full Name: *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Nkechi Okafor"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="gh-input"
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Work Email: *</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. nkechi.okafor@genesisgroup.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="gh-input"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Department:</label>
                  <input
                    type="text"
                    placeholder="e.g. Restaurant Ops"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="gh-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Location:</label>
                  <input
                    type="text"
                    placeholder="e.g. Port Harcourt"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="gh-input"
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Custom Access Code (Optional — leave blank to auto-generate):
                </label>
                <input
                  type="text"
                  placeholder="Leave empty for auto-generated (e.g. SUP-492014)"
                  value={customAccessCode}
                  onChange={(e) => setCustomAccessCode(e.target.value.toUpperCase())}
                  className="gh-input"
                  style={{ fontFamily: 'var(--font-mono)' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 24 }}>
              <button
                type="button"
                onClick={() => setSingleModalOpen(false)}
                className="gh-btn gh-btn-ghost"
              >
                Cancel
              </button>
              <button type="submit" className="gh-btn gh-btn-primary">
                Create &amp; Generate Code
              </button>
            </div>
          </form>
        </div>
      )}

      {/* BULK CSV MODAL */}
      {bulkModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }}>
          <div
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text)',
              borderRadius: 16,
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
              maxWidth: 650,
              width: '100%',
              padding: 28,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Bulk Import Supervisors</h3>
            <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 4 }}>
              Paste rows below. Format: <span style={{ fontFamily: 'var(--font-mono)' }}>staffId, name, email, department, location, [optional accessCode]</span>
            </p>

            {bulkResult ? (
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--success)', marginBottom: 12 }}>
                  Imported {bulkResult.length} Supervisors &amp; Generated Access Codes:
                </div>
                <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg-3)', padding: 12 }}>
                  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', fontWeight: 700 }}>
                        <th style={{ padding: '4px 8px' }}>Staff ID</th>
                        <th style={{ padding: '4px 8px' }}>Name</th>
                        <th style={{ padding: '4px 8px' }}>Access Code</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bulkResult.map((r, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid var(--border-secondary)' }}>
                          <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>{r.staffId}</td>
                          <td style={{ padding: '6px 8px', fontWeight: 600 }}>{r.name}</td>
                          <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--accent)' }}>{r.accessCode}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => {
                      const text = bulkResult.map((r) => `${r.staffId}\t${r.name}\t${r.accessCode}`).join('\n');
                      copyToClipboard(text, 'Credentials');
                    }}
                    className="gh-btn gh-btn-ghost"
                  >
                    Copy All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkModalOpen(false);
                      setBulkResult(null);
                    }}
                    className="gh-btn gh-btn-primary"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <textarea
                  rows={8}
                  placeholder="GEN-SUP-101, Chidi Obi, chidi.obi@genesisgroup.com, Operations, Port Harcourt&#10;GEN-SUP-102, Amina Bello, amina.bello@genesisgroup.com, Finance, Lagos"
                  value={bulkCsvText}
                  onChange={(e) => setBulkCsvText(e.target.value)}
                  className="gh-input"
                  style={{ fontFamily: 'var(--font-mono)', marginTop: 14, fontSize: 12 }}
                />

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 20 }}>
                  <button
                    type="button"
                    onClick={() => setBulkModalOpen(false)}
                    className="gh-btn gh-btn-ghost"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkSubmit}
                    disabled={bulkSubmitting}
                    className="gh-btn gh-btn-primary"
                  >
                    {bulkSubmitting ? 'Importing...' : 'Import & Generate Codes'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ACCESS CODE NOTIFICATION POPUP */}
      {accessCodeModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110, padding: 20 }}>
          <div
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text)',
              borderRadius: 16,
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)',
              maxWidth: 480,
              width: '100%',
              padding: 28,
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                background: 'var(--success-dim)',
                color: 'var(--success)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px auto',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>

            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Supervisor Access Code Ready</h3>
            <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 6 }}>
              Share this access code with <strong>{accessCodeModal.name}</strong> ({accessCodeModal.staffId}) to log in. No password needed!
            </p>

            <div
              style={{
                background: 'var(--bg-3)',
                padding: '18px 20px',
                borderRadius: 12,
                border: '2px dashed var(--accent-border)',
                margin: '20px 0',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Access Code:
              </div>
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 900,
                  color: 'var(--accent)',
                  fontFamily: 'var(--font-mono)',
                  letterSpacing: '0.1em',
                  marginTop: 6,
                }}
              >
                {accessCodeModal.accessCode}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => {
                  const message = `Genesis Group MTP Assessment Portal: Hi ${accessCodeModal.name}, your supervisor access code is: ${accessCodeModal.accessCode}. Simply enter it at the login page to access your trainee queue.`;
                  copyToClipboard(message, 'Invite message');
                }}
                className="gh-btn gh-btn-ghost"
              >
                Copy Invite Message
              </button>
              <button
                type="button"
                onClick={() => setAccessCodeModal(null)}
                className="gh-btn gh-btn-primary"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
