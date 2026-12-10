import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../api';
import type { ReasonRow } from '../adminTypes';
import { useAuth } from '../auth/context';
import { ReasonDialog } from '../components/ReasonDialog';

export function ReasonCodes() {
  const { can } = useAuth();
  const canWrite = can('reasons:write');

  const [rows, setRows] = useState<ReasonRow[] | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<ReasonRow | 'new' | null>(null);
  const [notice, setNotice] = useState('');

  const closeDialog = useCallback(() => setEditing(null), []);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/reasons')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((d: { data: ReasonRow[] }) => {
        if (cancelled) return;
        setRows(d.data);
        setError(false);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const q = searchInput.trim().toLowerCase();
  const shown = (rows ?? []).filter(
    (r) =>
      (!q || r.code.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)) &&
      (status === '' || (status === 'active' ? r.isActive : !r.isActive)),
  );

  return (
    <>
      <h1 className="page-title">Reason codes</h1>
      <p className="page-sub">Why stock changed. Every adjustment, status change and count correction records one.</p>

      {notice && <div className="notice">{notice}</div>}

      <div className="toolbar">
        <input
          className="field"
          placeholder="Search by code or description…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <div className="spacer" />
        {canWrite && (
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            <Plus size={14} /> New reason
          </button>
        )}
      </div>

      {error && <div className="card muted">Could not load reason codes. Is the API running?</div>}
      {!error && rows && shown.length === 0 && <div className="card muted">No reason codes match.</div>}

      <div className="stack">
        {shown.map((r) => (
          <div className={'card reason-row' + (r.isActive ? '' : ' off')} key={r.id}>
            <span className="chip">{r.code}</span>
            <div className="grow">
              <div>{r.description}</div>
              <div className="muted">
                Used on {r.uses} {r.uses === 1 ? 'movement' : 'movements'}
              </div>
            </div>
            <span className="tag">{r.system ? 'Built-in' : 'Custom'}</span>
            <span className={'badge ' + (r.isActive ? 'ok' : 'bad')}>{r.isActive ? 'Active' : 'Inactive'}</span>
            {canWrite && (
              <button className="btn btn-sm" onClick={() => setEditing(r)}>
                Edit
              </button>
            )}
          </div>
        ))}
      </div>

      {editing && (
        <ReasonDialog
          key={editing === 'new' ? 'new' : editing.id}
          reason={editing === 'new' ? null : editing}
          onClose={closeDialog}
          onSaved={(message) => {
            setEditing(null);
            setRefresh((n) => n + 1);
            setNotice(message);
          }}
        />
      )}
    </>
  );
}
