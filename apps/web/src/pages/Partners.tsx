import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../api';
import { partnerKinds } from '../adminTypes';
import type { PartnerKind, PartnerRow } from '../adminTypes';
import { useAuth } from '../auth/context';
import { PartnerDialog } from '../components/PartnerDialog';
import type { Paged } from '../inventoryTypes';

export function Partners() {
  const { can } = useAuth();
  const canWrite = can('partners:write');

  const [kind, setKind] = useState<PartnerKind>('suppliers');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [list, setList] = useState<Paged<PartnerRow> | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<PartnerRow | 'new' | null>(null);
  const [notice, setNotice] = useState('');

  const info = partnerKinds.find((k) => k.kind === kind)!;
  const closeDialog = useCallback(() => setEditing(null), []);

  // Wait briefly after typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ pageSize: '200' });
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    apiFetch(`/api/partners/${kind}?${params}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((d: Paged<PartnerRow>) => {
        if (cancelled) return;
        setList(d);
        setError(false);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [kind, search, status, refresh]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  function switchKind(next: PartnerKind) {
    setKind(next);
    setList(null);
    setSearchInput('');
    setSearch('');
    setStatus('');
    setNotice('');
  }

  const rows = list?.data ?? [];

  return (
    <>
      <h1 className="page-title">Partners</h1>
      <p className="page-sub">The suppliers you buy from, the customers you sell to, and the carriers that move it.</p>

      {notice && <div className="notice">{notice}</div>}

      <div className="tabs">
        {partnerKinds.map((k) => (
          <button
            key={k.kind}
            className={'tab' + (k.kind === kind ? ' active' : '')}
            onClick={() => switchKind(k.kind)}
          >
            {k.label}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <input
          className="field"
          placeholder={`Search ${info.label.toLowerCase()} by code or name…`}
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
            <Plus size={14} /> New {info.singular}
          </button>
        )}
      </div>

      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th className="num">{info.usedBy}</th>
                <th>Status</th>
                {canWrite && <th></th>}
              </tr>
            </thead>
            <tbody>
              {error && (
                <tr>
                  <td className="empty" colSpan={canWrite ? 5 : 4}>
                    Could not load {info.label.toLowerCase()}. Is the API running?
                  </td>
                </tr>
              )}
              {!error && list && rows.length === 0 && (
                <tr>
                  <td className="empty" colSpan={canWrite ? 5 : 4}>
                    No {info.label.toLowerCase()} match.
                  </td>
                </tr>
              )}
              {!error &&
                rows.map((p) => (
                  <tr key={p.id}>
                    <td className="mono">{p.code}</td>
                    <td>{p.name}</td>
                    <td className="num">{p.uses}</td>
                    <td>
                      <span className={'badge ' + (p.isActive ? 'ok' : 'bad')}>{p.isActive ? 'Active' : 'Inactive'}</span>
                    </td>
                    {canWrite && (
                      <td>
                        <button className="btn btn-sm" onClick={() => setEditing(p)}>
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="pager">
          <span>
            {list ? `${rows.length} of ${list.total}` : ' '}
          </span>
          <span className="muted">Partners are switched off, never deleted, so their history stays intact.</span>
        </div>
      </div>

      {editing && (
        <PartnerDialog
          key={editing === 'new' ? `new-${kind}` : editing.id}
          kind={kind}
          partner={editing === 'new' ? null : editing}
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
