import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../api';
import type { PermissionInfo, RoleRow, UserRow } from '../adminTypes';
import { useAuth } from '../auth/context';
import { UserDialog } from '../components/UserDialog';
import type { Paged } from '../inventoryTypes';

type Tab = 'users' | 'roles';
type RolesData = { roles: RoleRow[]; catalog: PermissionInfo[] };

export function Users() {
  const { user: me, can } = useAuth();
  const canWrite = can('users:write');

  const [tab, setTab] = useState<Tab>('users');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [list, setList] = useState<Paged<UserRow> | null>(null);
  const [rolesData, setRolesData] = useState<RolesData | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const [notice, setNotice] = useState('');

  const closeDialog = useCallback(() => setEditing(null), []);

  // Wait briefly after typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ pageSize: '100' });
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    const get = (url: string) =>
      apiFetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))));

    Promise.all([get(`/api/users?${params}`), get('/api/users/roles')])
      .then(([users, roles]: [Paged<UserRow>, RolesData]) => {
        if (cancelled) return;
        setList(users);
        setRolesData(roles);
        setError(false);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [search, status, refresh]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 9000);
    return () => clearTimeout(t);
  }, [notice]);

  const users = list?.data ?? [];
  const roles = rolesData?.roles ?? [];
  const catalog = rolesData?.catalog ?? [];
  const groups = [...new Set(catalog.map((c) => c.group))];

  return (
    <>
      <div className="row-between">
        <div>
          <h1 className="page-title">Users &amp; roles</h1>
          <p className="page-sub">Who can sign in, and what each role is allowed to do.</p>
        </div>
        {canWrite && tab === 'users' && (
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            <Plus size={14} /> New user
          </button>
        )}
      </div>

      {notice && <div className="notice">{notice}</div>}
      {error && <div className="card muted">Could not load users. Is the API running?</div>}

      {!error && (
        <>
          <div className="tabs">
            <button className={'tab' + (tab === 'users' ? ' active' : '')} onClick={() => setTab('users')}>
              Users{list ? ` (${list.total})` : ''}
            </button>
            <button className={'tab' + (tab === 'roles' ? ' active' : '')} onClick={() => setTab('roles')}>
              Roles
            </button>
          </div>

          {tab === 'users' && (
            <>
              <div className="toolbar">
                <input
                  className="field"
                  placeholder="Search by name or email…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                <select className="field" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              {list && users.length === 0 && <div className="card muted">No users match.</div>}

              <div className="people">
                {users.map((u) => {
                  const initials = `${u.firstName[0] ?? ''}${u.lastName[0] ?? ''}`.toUpperCase();
                  return (
                    <div className={'card person' + (u.isActive ? '' : ' off')} key={u.id}>
                      <div className="avatar avatar-lg">{initials}</div>
                      <div className="grow">
                        <div>
                          <strong>
                            {u.firstName} {u.lastName}
                          </strong>{' '}
                          {u.id === me?.id && <span className="tag">You</span>}
                        </div>
                        <div className="muted">{u.email}</div>
                        <div className="chips">
                          {u.roles.map((r) => (
                            <span className="chip" key={r}>
                              {r}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="person-side">
                        <span className={'badge ' + (u.isActive ? 'ok' : 'bad')}>{u.isActive ? 'Active' : 'Inactive'}</span>
                        {canWrite && (
                          <button className="btn btn-sm" onClick={() => setEditing(u)}>
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'roles' && (
            <>
              <p className="muted" style={{ marginTop: 0 }}>
                These four roles come with Bayline and are read-only. Assign them to users on the Users tab.
              </p>
              <div className="role-cards">
                {roles.map((r) => (
                  <div className="card" key={r.id}>
                    <div className="row-between">
                      <div className="card-title" style={{ margin: 0 }}>
                        {r.name}
                      </div>
                      <span className="tag">
                        {r.userCount} {r.userCount === 1 ? 'user' : 'users'}
                      </span>
                    </div>
                    {r.description && <p className="muted">{r.description}</p>}

                    {r.permissions.includes('*') ? (
                      <p>Everything, including users, roles and settings.</p>
                    ) : (
                      groups.map((g) => {
                        const granted = catalog.filter((c) => c.group === g && r.permissions.includes(c.key));
                        if (granted.length === 0) return null;
                        return (
                          <div className="perm-group" key={g}>
                            <h4>{g}</h4>
                            {granted.map((c) => (
                              <div className="perm" key={c.key}>
                                <span aria-hidden>✓</span>
                                <span>{c.label}</span>
                              </div>
                            ))}
                          </div>
                        );
                      })
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {editing && rolesData && (
        <UserDialog
          key={editing === 'new' ? 'new' : editing.id}
          user={editing === 'new' ? null : editing}
          roles={roles}
          isSelf={editing !== 'new' && editing.id === me?.id}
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
