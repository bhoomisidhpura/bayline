import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { PickDialog } from '../components/PickDialog';
import { Progress } from '../components/Progress';
import type { Paged } from '../inventoryTypes';
import { orderStatusBadge, orderStatusLabels } from '../ordersTypes';
import type { PickOverview, PickTask } from '../pickingTypes';
import { firstError } from '../putawayTypes';
import { dueLabel } from '../receivingTypes';

type Filter = 'open' | 'done';
type Notice = { text: string; bad?: boolean };

export function Picking() {
  const { can } = useAuth();
  const canExecute = can('tasks:execute');
  const canManage = can('tasks:manage');

  const [filter, setFilter] = useState<Filter>('open');
  const [orderFilter, setOrderFilter] = useState<string | null>(null);
  const [overview, setOverview] = useState<PickOverview | null>(null);
  const [tasks, setTasks] = useState<Paged<PickTask> | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [editing, setEditing] = useState<PickTask | null>(null);

  const closeDialog = useCallback(() => setEditing(null), []);

  useEffect(() => {
    let cancelled = false;
    const get = (url: string) =>
      apiFetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))));

    const params = new URLSearchParams({ status: filter, pageSize: '200' });
    if (orderFilter) params.set('order', orderFilter);

    Promise.all([get('/api/picking/overview'), get(`/api/picking/tasks?${params}`)])
      .then(([o, t]) => {
        if (cancelled) return;
        setOverview(o);
        setTasks(t);
        setError(false);
      })
      .catch(() => !cancelled && setError(true));

    return () => {
      cancelled = true;
    };
  }, [filter, orderFilter, refresh]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  async function sync() {
    setSyncing(true);
    try {
      const res = await apiFetch('/api/picking/sync', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ text: firstError(body), bad: true });
      else {
        setNotice({ text: `Created ${body.created} pick tasks for ${body.orders} released orders.` });
        setRefresh((n) => n + 1);
      }
    } catch {
      setNotice({ text: 'Could not reach the API. Is it running?', bad: true });
    } finally {
      setSyncing(false);
    }
  }

  /** Resolves to null on success, or an error message to show. */
  async function complete(task: PickTask, locationCode: string, quantity: number) {
    try {
      const res = await apiFetch(`/api/picking/tasks/${task.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationCode, quantity }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return firstError(body);
      setRefresh((n) => n + 1);
      setNotice({
        text:
          body.orderStatus === 'PICKED' && task.salesOrder
            ? `Picked ${quantity} × ${task.item.sku}. ${task.salesOrder.number} is fully picked and ready to pack.`
            : `Picked ${quantity} × ${task.item.sku} to ${locationCode}.`,
      });
      return null;
    } catch {
      return 'Could not reach the API. Is it running?';
    }
  }

  async function quickPick(task: PickTask) {
    if (!task.suggestedLocation) {
      setEditing(task);
      return;
    }
    setBusy(task.id);
    const message = await complete(task, task.suggestedLocation.code, task.quantity);
    setBusy(null);
    if (message) setNotice({ text: message, bad: true });
  }

  const shown = tasks?.data ?? [];
  const total = tasks?.total ?? 0;
  const orders = overview?.orders ?? [];
  const summary = overview?.summary;

  const groups = useMemo(() => {
    const byZone = new Map<string, { name: string; rows: { task: PickTask; stop: number }[] }>();
    shown.forEach((task, i) => {
      const key = task.fromLocation.zone.code;
      const g = byZone.get(key) ?? { name: task.fromLocation.zone.name, rows: [] };
      g.rows.push({ task, stop: i + 1 });
      byZone.set(key, g);
    });
    return [...byZone.values()];
  }, [shown]);

  return (
    <>
      <div className="row-between">
        <div>
          <h1 className="page-title">Picking</h1>
          <p className="page-sub">Pick lists for released orders, in walking order.</p>
        </div>
        {canManage && summary && summary.unsynced > 0 && (
          <button className="btn btn-primary" onClick={sync} disabled={syncing}>
            {syncing ? 'Creating…' : `Create tasks for ${summary.unsynced} released ${summary.unsynced === 1 ? 'order' : 'orders'}`}
          </button>
        )}
      </div>

      {notice && <div className={'notice' + (notice.bad ? ' bad' : '')}>{notice.text}</div>}

      <div className="grid">
        <div className="card">
          <div className="kpi-label">Open pick tasks</div>
          <div className="kpi-value">{summary?.openTasks ?? '—'}</div>
          <div className="muted">{summary ? `${summary.openUnits} units to pick` : ' '}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Orders being picked</div>
          <div className="kpi-value">{summary?.activeOrders ?? '—'}</div>
          <div className="muted">pick lists</div>
        </div>
        <div className="card">
          <div className="kpi-label">Done today</div>
          <div className="kpi-value">{summary?.doneToday ?? '—'}</div>
          <div className="muted">tasks</div>
        </div>
      </div>

      {orders.length > 0 && (
        <>
          <h2 className="section-title" style={{ marginTop: 4 }}>
            Pick lists
          </h2>
          <div className="tiles">
            {orders.map((o) => (
              <button
                key={o.id}
                className={'list-item' + (orderFilter === o.number ? ' active' : '')}
                onClick={() => setOrderFilter((cur) => (cur === o.number ? null : o.number))}
              >
                <div className="row-between">
                  <strong className="mono">{o.number}</strong>
                  <span className={'badge ' + orderStatusBadge[o.status]}>
                    {o.status === 'PICKED' ? 'Ready to pack' : orderStatusLabels[o.status]}
                  </span>
                </div>
                <div>{o.customer.name}</div>
                <div className="muted">
                  Due {dueLabel(o.dueDate)} ·{' '}
                  {o.tasks === 0 ? 'no pick tasks yet' : `${o.picked} of ${o.planned} picked`}
                </div>
                <div style={{ marginTop: 8 }}>
                  <Progress value={o.picked} max={o.planned} />
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      <div className="tabs">
        <button className={'tab' + (filter === 'open' ? ' active' : '')} onClick={() => setFilter('open')}>
          Route
        </button>
        <button className={'tab' + (filter === 'done' ? ' active' : '')} onClick={() => setFilter('done')}>
          Done
        </button>
        {orderFilter && (
          <button className="link-btn" style={{ marginLeft: 'auto' }} onClick={() => setOrderFilter(null)}>
            Showing {orderFilter} only. Show all
          </button>
        )}
      </div>

      {error && <div className="card muted">Could not load picking. Is the API running?</div>}

      {!error && tasks && shown.length === 0 && (
        <div className="card muted">
          {filter === 'open'
            ? 'No open pick tasks. Release an allocated order on the Orders page to create some.'
            : 'No finished picks yet.'}
        </div>
      )}

      {groups.map((g) => (
        <div className="table-card zone" key={g.name}>
          <div className="zone-head">{g.name}</div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  {filter === 'open' && <th>Stop</th>}
                  <th>Location</th>
                  <th>Item</th>
                  <th>Order</th>
                  <th className="num">Qty</th>
                  <th>{filter === 'open' ? 'Deliver to' : 'Delivered to'}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map(({ task: t, stop }) => (
                  <tr key={t.id}>
                    {filter === 'open' && (
                      <td>
                        <span className="stop">{stop}</span>
                      </td>
                    )}
                    <td className="mono">{t.fromLocation.code}</td>
                    <td style={{ whiteSpace: 'normal' }}>
                      <div>{t.item.name}</div>
                      <div className="mono muted">
                        {t.item.sku}
                        {t.lot ? ` · ${t.lot}` : ''}
                      </div>
                    </td>
                    <td>
                      <div className="mono">{t.salesOrder?.number ?? '—'}</div>
                      <div className="muted">{t.salesOrder?.customer.name}</div>
                    </td>
                    <td className="num">{t.status === 'OPEN' ? t.quantity : t.plannedQuantity}</td>
                    <td className="mono">
                      {t.status === 'DONE'
                        ? (t.completedLocation?.code ?? '—')
                        : (t.suggestedLocation?.code ?? '—')}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {t.status === 'OPEN' && canExecute && (
                        <>
                          <button
                            className="btn btn-primary btn-sm"
                            disabled={busy === t.id}
                            onClick={() => quickPick(t)}
                          >
                            {busy === t.id ? 'Picking…' : 'Pick'}
                          </button>{' '}
                          <button className="btn btn-sm" onClick={() => setEditing(t)}>
                            Partial…
                          </button>
                        </>
                      )}
                      {t.status === 'DONE' && (
                        <span className="muted">
                          {t.completedBy?.firstName} {t.completedBy?.lastName}
                          {t.completedAt ? ` · ${new Date(t.completedAt).toLocaleTimeString()}` : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {total > shown.length && (
        <p className="muted">
          Showing {shown.length} of {total} tasks.
        </p>
      )}

      {editing && (
        <PickDialog
          key={editing.id}
          task={editing}
          onClose={closeDialog}
          onSubmit={(locationCode, quantity) => complete(editing, locationCode, quantity)}
        />
      )}
    </>
  );
}
