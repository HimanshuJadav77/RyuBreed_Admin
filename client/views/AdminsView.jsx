import React, { useState } from 'react';
import Modal from '../components/Modal.jsx';
import { CopyId } from '../components/EntityCell.jsx';
import { Plus, Edit3, ShieldOff } from 'lucide-react';
import { formatRoleLabel } from '../utils/rbac.js';

const ROLES = [
  { value: 'super_admin', label: 'Super Admin — full access' },
  { value: 'admin', label: 'Admin — institutes, plans, billing' },
  { value: 'support', label: 'Support — trials & extensions' },
  { value: 'read_only', label: 'Read only — view access' },
];

export default function AdminsView({
  admins = [],
  currentUser,
  onAction,
  loading,
  error,
  successMsg,
}) {
  const [modalMode, setModalMode] = useState(null); // 'create' | 'edit' | 'revoke'
  const [selected, setSelected] = useState(null);
  const [email, setEmail] = useState('');
  const [uid, setUid] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('support');
  const [active, setActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  const openCreate = () => {
    setLocalError(null);
    setSelected(null);
    setEmail('');
    setUid('');
    setName('');
    setRole('support');
    setActive(true);
    setModalMode('create');
  };

  const openEdit = (adm) => {
    setLocalError(null);
    setSelected(adm);
    setEmail(adm.email || '');
    setUid(adm.uid || '');
    setName(adm.name || '');
    setRole(adm.role || 'read_only');
    setActive(adm.active === true);
    setModalMode('edit');
  };

  const openRevoke = (adm) => {
    setLocalError(null);
    setSelected(adm);
    setModalMode('revoke');
  };

  const closeModal = () => {
    setModalMode(null);
    setSelected(null);
    setLocalError(null);
    setSubmitting(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError(null);

    if (modalMode === 'create' && !email.trim() && !uid.trim()) {
      setLocalError('Provide either an email address or a Firebase UID.');
      return;
    }

    setSubmitting(true);
    try {
      if (modalMode === 'create') {
        await onAction('/api/admins', {
          email: email.trim(),
          uid: uid.trim(),
          name: name.trim(),
          role,
        });
      } else if (modalMode === 'edit' && selected) {
        await onAction(`/api/admins/${encodeURIComponent(selected.uid)}/update`, {
          name: name.trim(),
          role,
          active,
        });
      } else if (modalMode === 'revoke' && selected) {
        await onAction(`/api/admins/${encodeURIComponent(selected.uid)}/revoke`, {});
      }
      closeModal();
    } catch (err) {
      setLocalError(err.message || 'Operation failed.');
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Admins</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Administrator accounts, roles, and access status.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
        >
          <Plus size={14} />
          <span>Add admin</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-lg border border-emerald-800/60 bg-emerald-950/40 text-emerald-300 text-xs">
          {successMsg}
        </div>
      )}

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/80 text-zinc-500">
                <th className="py-2 px-3.5 text-[11px] font-medium uppercase tracking-wider">Administrator</th>
                <th className="py-2 px-3.5 text-[11px] font-medium uppercase tracking-wider">UID</th>
                <th className="py-2 px-3.5 text-[11px] font-medium uppercase tracking-wider">Role</th>
                <th className="py-2 px-3.5 text-[11px] font-medium uppercase tracking-wider">Status</th>
                <th className="py-2 px-3.5 text-[11px] font-medium uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {loading && admins.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-zinc-500">
                    Loading administrators...
                  </td>
                </tr>
              ) : admins.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-zinc-500">
                    No administrators found.
                  </td>
                </tr>
              ) : (
                admins.map((adm) => {
                  const isSelf = currentUser?.uid && adm.uid === currentUser.uid;
                  return (
                    <tr key={adm.uid} className="hover:bg-zinc-800/40 transition-colors">
                      <td className="py-2 px-3.5 align-middle">
                        <div className="font-medium text-zinc-200">
                          {adm.name || adm.email || 'Unnamed Admin'}
                          {isSelf && (
                            <span className="ml-2 text-[10px] font-mono text-indigo-400">(You)</span>
                          )}
                        </div>
                        {adm.email && <div className="text-[11px] text-zinc-400">{adm.email}</div>}
                      </td>
                      <td className="py-2 px-3.5 align-middle">
                        <CopyId value={adm.uid} />
                      </td>
                      <td className="py-2 px-3.5 align-middle">
                        <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-800 text-zinc-200 border border-zinc-700">
                          {formatRoleLabel(adm.role)}
                        </span>
                      </td>
                      <td className="py-2 px-3.5 align-middle">
                        {adm.active ? (
                          <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-red-950/60 text-red-400 border border-red-800/40">
                            Revoked
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3.5 align-middle text-right space-x-2">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => openEdit(adm)}
                          title={isSelf ? 'Cannot edit your own role' : 'Edit role & status'}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
                        >
                          <Edit3 size={12} />
                          <span>Edit</span>
                        </button>
                        {adm.active && (
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => openRevoke(adm)}
                            title={isSelf ? 'Cannot revoke your own access' : 'Revoke access'}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-900/60 bg-red-950/30 text-red-300 hover:bg-red-950/60 disabled:opacity-40"
                          >
                            <ShieldOff size={12} />
                            <span>Revoke</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalMode === 'create' || modalMode === 'edit'}
        onClose={closeModal}
        title={modalMode === 'create' ? 'Add admin' : 'Edit admin'}
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {localError && (
            <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">
              {localError}
            </div>
          )}

          {modalMode === 'create' && (
            <>
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Email Address</label>
                <input
                  type="email"
                  placeholder="admin@ryubreed.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-300 mb-1">
                  Firebase UID <span className="text-zinc-500">(optional if email exists in Firebase Auth)</span>
                </label>
                <input
                  type="text"
                  placeholder="UID"
                  value={uid}
                  onChange={(e) => setUid(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200"
                />
              </div>
            </>
          )}

          <div>
            <label className="block font-medium text-zinc-300 mb-1">Display Name</label>
            <input
              type="text"
              placeholder="Administrator name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
            />
          </div>

          <div>
            <label className="block font-medium text-zinc-300 mb-1">Role *</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200"
            >
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {modalMode === 'edit' && (
            <label className="flex items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />
              <span>Active</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
            <button
              type="button"
              onClick={closeModal}
              className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
            >
              {submitting ? 'Saving...' : modalMode === 'create' ? 'Add admin' : 'Save changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Revoke Confirmation Modal */}
      <Modal
        isOpen={modalMode === 'revoke' && Boolean(selected)}
        onClose={closeModal}
        title="Revoke admin access"
        description="Immediately disables dashboard access and revokes active refresh tokens."
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {localError && (
            <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">
              {localError}
            </div>
          )}
          <p className="text-zinc-300">
            Revoke administrator access for{' '}
            <span className="font-mono font-semibold text-zinc-100">
              {selected?.email || selected?.uid}
            </span>
            ?
          </p>
          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
            <button
              type="button"
              onClick={closeModal}
              className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium disabled:opacity-50"
            >
              {submitting ? 'Revoking...' : 'Confirm Revoke'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

