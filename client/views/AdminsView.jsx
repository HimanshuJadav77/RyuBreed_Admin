import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, ShieldCheck, Edit3, UserX } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import DataTable, { StatusBadge } from '../components/DataTable';
import EntityCell from '../components/EntityCell';
import Modal, { ConfirmDialog } from '../components/Modal';
import { hasPermission } from '../utils/rbac';
import { formatDate, formatNumber } from '../utils/format';

const ROLES = [
  { value: 'super_admin', label: 'Super Admin', desc: 'Full unrestricted platform & admin access' },
  { value: 'operations_admin', label: 'Operations Admin', desc: 'Institutes, plans, billing, data transfer, support' },
  { value: 'billing_admin', label: 'Billing Admin', desc: 'Subscriptions, payments, trials, and plans' },
  { value: 'support_agent', label: 'Support Agent', desc: 'Read-only institutes, support notes, and backups' },
  { value: 'read_only', label: 'Read-Only Auditor', desc: 'View-only compliance access across console' },
];

export default function AdminsView({ user, csrfToken, onNotify }) {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    email: '',
    uid: '',
    name: '',
    role: 'operations_admin',
  });

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', role: 'operations_admin', status: 'active' });
  const [revokeTarget, setRevokeTarget] = useState(null);

  const canManage = hasPermission(user, 'admins.manage');

  const fetchAdmins = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admins', { credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load administrators');
      }
      setAdmins(Array.isArray(data.admins) ? data.admins : []);
    } catch (err) {
      onNotify?.(err.message || 'Unable to load administrators', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchAdmins();
  }, [fetchAdmins]);

  const postAction = async (url, payload, msg) => {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ ...payload, _csrf: csrfToken }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Operation failed');
      }
      onNotify?.(msg || data.message || 'Updated', 'success');
      await fetchAdmins();
      return data;
    } catch (err) {
      onNotify?.(err.message || 'Request failed', 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async (event) => {
    event.preventDefault();
    if (!addForm.email.trim() && !addForm.uid.trim()) {
      onNotify?.('Provide an email address or Firebase UID.', 'warning');
      return;
    }
    const ok = await postAction('/api/admins', addForm, 'Administrator added');
    if (ok) {
      setAddOpen(false);
      setAddForm({ email: '', uid: '', name: '', role: 'operations_admin' });
    }
  };

  const handleEdit = async (event) => {
    event.preventDefault();
    if (!editTarget) return;
    const uid = editTarget.uid || editTarget.id;
    const ok = await postAction(
      `/api/admins/${encodeURIComponent(uid)}/update`,
      editForm,
      'Administrator role updated'
    );
    if (ok) setEditTarget(null);
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    const uid = revokeTarget.uid || revokeTarget.id;
    const ok = await postAction(
      `/api/admins/${encodeURIComponent(uid)}/revoke`,
      {},
      'Administrator access revoked'
    );
    if (ok) setRevokeTarget(null);
  };

  const activeCount = admins.filter((a) => String(a.status || 'active').toLowerCase() === 'active').length;
  const superCount = admins.filter((a) => a.role === 'super_admin').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administrators & RBAC"
        description="Manage console access, role-based permissions, and active administrator accounts."
        actions={
          <>
            <button
              type="button"
              onClick={fetchAdmins}
              disabled={loading}
              className="btn btn-md btn-secondary"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="btn btn-md btn-primary"
              >
                <Plus className="w-4 h-4" />
                Add Administrator
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          label="Total Admins"
          value={formatNumber(admins.length)}
          icon={ShieldCheck}
          loading={loading}
        />
        <MetricCard label="Active Accounts" value={formatNumber(activeCount)} tone="ok" loading={loading} />
        <MetricCard label="Super Admins" value={formatNumber(superCount)} tone="brand" loading={loading} />
      </div>

      <DataTable
        columns={[
          {
            key: 'email',
            label: 'Administrator',
            sortable: true,
            render: (row) => {
              const isSelf =
                (user?.uid && (row.uid === user.uid || row.id === user.uid)) ||
                (user?.email && row.email === user.email);
              return (
                <EntityCell
                  name={row.name || row.email || row.uid}
                  subtitle={row.email}
                  id={row.uid || row.id}
                  meta={
                    isSelf ? (
                      <span className="text-[11px] font-medium text-brand">(You)</span>
                    ) : null
                  }
                />
              );
            },
          },
          {
            key: 'role',
            label: 'Role',
            sortable: true,
            render: (row) => (
              <span className="text-xs font-medium text-ink capitalize">
                {String(row.role || 'admin').replace(/_/g, ' ')}
              </span>
            ),
          },
          {
            key: 'status',
            label: 'Status',
            sortable: true,
            render: (row) => <StatusBadge status={row.status || 'active'} />,
          },
          {
            key: 'updatedAt',
            label: 'Last Updated',
            sortable: true,
            render: (row) => (
              <span className="font-mono text-xs tabular-nums text-ink-secondary">
                {formatDate(row.updatedAt || row.createdAt) || '—'}
              </span>
            ),
          },
          {
            key: 'actions',
            label: '',
            align: 'right',
            render: (row) => {
              const isSelf =
                (user?.uid && (row.uid === user.uid || row.id === user.uid)) ||
                (user?.email && row.email === user.email);
              if (!canManage || isSelf) return null;
              return (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditTarget(row);
                      setEditForm({
                        name: row.name || '',
                        role: row.role || 'operations_admin',
                        status: row.status || 'active',
                      });
                    }}
                    className="btn btn-sm btn-secondary"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevokeTarget(row)}
                    className="btn btn-sm btn-danger"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    Revoke
                  </button>
                </div>
              );
            },
          },
        ]}
        data={admins}
        loading={loading}
        searchPlaceholder="Search administrators by name, email, or UID..."
      />

      {/* Add Admin Modal */}
      <Modal
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Console Administrator"
        description="Grant role-based access to an existing Firebase Auth account."
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="btn btn-md btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleAdd}
              className="btn btn-md btn-primary"
            >
              {busy ? 'Adding...' : 'Grant Access'}
            </button>
          </>
        }
      >
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="field-label">Email Address *</label>
            <input
              type="email"
              value={addForm.email}
              onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="ops@ryubreed.com"
              className="field-input"
            />
          </div>
          <div>
            <label className="field-label">Display Name</label>
            <input
              type="text"
              value={addForm.name}
              onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Operations Lead"
              className="field-input"
            />
          </div>
          <div>
            <label className="field-label">Firebase UID (optional if email resolves)</label>
            <input
              type="text"
              value={addForm.uid}
              onChange={(e) => setAddForm((f) => ({ ...f, uid: e.target.value }))}
              placeholder="Optional UID"
              className="field-input font-mono text-xs"
            />
          </div>
          <div>
            <label className="field-label">Assigned Role</label>
            <select
              value={addForm.role}
              onChange={(e) => setAddForm((f) => ({ ...f, role: e.target.value }))}
              className="field-select w-full"
            >
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label} — {r.desc}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>

      {/* Edit Admin Modal */}
      <Modal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit Administrator"
        description={editTarget?.email || editTarget?.uid || ''}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="btn btn-md btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleEdit}
              className="btn btn-md btn-primary"
            >
              {busy ? 'Saving...' : 'Save Role'}
            </button>
          </>
        }
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <div>
            <label className="field-label">Display Name</label>
            <input
              type="text"
              value={editForm.name}
              onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
              className="field-input"
            />
          </div>
          <div>
            <label className="field-label">Role</label>
            <select
              value={editForm.role}
              onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
              className="field-select w-full"
            >
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Account Status</label>
            <select
              value={editForm.status}
              onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
              className="field-select w-full"
            >
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={handleRevoke}
        title="Revoke Administrator Access"
        message={`Revoke console access for ${revokeTarget?.email || revokeTarget?.uid}? Active sessions will be invalidated.`}
        confirmLabel="Revoke Access"
        variant="danger"
        loading={busy}
      />
    </div>
  );
}
