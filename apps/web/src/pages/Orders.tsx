import { useCallback, useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { OrderForm } from '../components/OrderForm';
import { Progress } from '../components/Progress';
import type { Paged } from '../inventoryTypes';
import { boardColumns, orderStatusBadge, orderStatusLabels } from '../ordersTypes';
import type { OrderDetail, OrderStatus, OrderSummary } from '../ordersTypes';
import { firstError } from '../putawayTypes';
import { dueLabel } from '../receivingTypes';

type Notice = { text: string; kind?: 'warn' | 'bad' };
type Action = 'allocate' | 'release' | 'cancel';

export function Orders() {
  const { can } = useAuth();
  const canWrite = can('orders:write');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [list, setList] = useState<Paged<OrderSummary> | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [creating, setCreating] = useState(false);

  const closeForm = useCallback(() => setCreating(false), []);
  const closeDrawer = useCallback(() => {
    setSelectedId(null);
    setDetail(null);
    setConfirmCancel(false);
  }, []);

  // Wait briefly after typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ pageSize: '200' });
    if (search) params.set('search', search);
    apiFetch(`/api/orders?${params}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((data: Paged<OrderSummary>) => {
        if (cancelled) return;
        setList(data);
        setError(false);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [search, refresh]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    apiFetch(`/api/orders/${selectedId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((d: OrderDetail) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setDetail(null));
    return () => {
      cancelled = true;
    };
  }, [selectedId, refresh]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!selectedId || creating) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, creating, closeDrawer]);

  async function act(action: Action) {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/orders/${selectedId}/${action}`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ text: firstError(body), kind: 'bad' });
      } else {
        if (action === 'allocate') {
          if (body.outstanding === 0) {
            setNotice({ text: `All ${body.allocatedNow} units are reserved. The order is ready to release.` });
          } else if (body.allocatedNow > 0) {
            setNotice({
              text: `Reserved ${body.allocatedNow} units. ${body.outstanding} are short. Allocate again once more stock arrives.`,
              kind: 'warn',
            });
          } else {
            setNotice({ text: 'No free stock is available for this order right now.', kind: 'warn' });
          }
        } else if (action === 'release') {
          setNotice({ text: 'Order released for picking.' });
        } else {
          setNotice({ text: `Order cancelled. ${body.unitsFreed} reserved units are free again.` });
        }
        setConfirmCancel(false);
        setRefresh((n) => n + 1);
      }
    } catch {
      setNotice({ text: 'Could not reach the API. Is it running?', kind: 'bad' });
    } finally {
      setBusy(false);
    }
  }

  const byStatus = (s: OrderStatus) => (list?.data ?? []).filter((o) => o.status === s);
  const shown = detail && detail.id === selectedId ? detail : null;
  const ordered = shown?.lines.reduce((n, l) => n + l.orderedQty, 0) ?? 0;
  const allocated = shown?.lines.reduce((n, l) => n + l.allocatedQty, 0) ?? 0;
  const canCancel = canWrite && !!shown && ['NEW', 'ALLOCATED', 'RELEASED'].includes(shown.status);

  const noticeEl = notice && (
    <div className={'notice' + (notice.kind ? ' ' + notice.kind : '')}>{notice.text}</div>
  );

  return (
    <>
      <h1 className="page-title">Orders</h1>
      <p className="page-sub">Every customer order by stage. Click a card for its lines and actions.</p>

      {!selectedId && noticeEl}

      <div className="toolbar">
        <input
          className="field"
          placeholder="Search order number or customer…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <div className="spacer" />
        {canWrite && (
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus size={14} /> New order
          </button>
        )}
      </div>

      {error && <div className="card muted">Could not load orders. Is the API running?</div>}

      {!error && (
        <div className="kanban">
          {boardColumns.map((s) => {
            const orders = byStatus(s);
            return (
              <div className="kcol" key={s}>
                <div className="kcol-head">
                  <span>{orderStatusLabels[s]}</span>
                  <span className="tag">{orders.length}</span>
                </div>
                {orders.length === 0 && <div className="muted">Empty</div>}
                {orders.map((o) => {
                  const short = o.status === 'NEW' && o.allocated > 0 && o.allocated < o.ordered;
                  return (
                    <button
                      key={o.id}
                      className={'kcard clickable' + (o.id === selectedId ? ' active' : '')}
                      onClick={() => {
                        setSelectedId(o.id);
                        setConfirmCancel(false);
                      }}
                    >
                      <div className="row-between">
                        <strong className="mono">{o.number}</strong>
                        {short && <span className="badge warn">Short</span>}
                      </div>
                      <div>{o.customer.name}</div>
                      <div className="muted">
                        {o.lineCount} {o.lineCount === 1 ? 'line' : 'lines'} · due {dueLabel(o.dueDate)}
                      </div>
                      {['NEW', 'ALLOCATED', 'RELEASED'].includes(o.status) && (
                        <div style={{ marginTop: 8 }}>
                          <Progress value={o.allocated} max={o.ordered} />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {selectedId && (
        <div className="drawer-backdrop" onClick={closeDrawer}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()}>
            {!shown && <div className="muted">Loading…</div>}
            {shown && (
              <>
                <div className="row-between">
                  <div>
                    <div className="card-title mono">{shown.number}</div>
                    <div>{shown.customer.name}</div>
                    <div className="muted">
                      Due {dueLabel(shown.dueDate)} ·{' '}
                      <span className={'badge ' + orderStatusBadge[shown.status]}>
                        {orderStatusLabels[shown.status]}
                      </span>
                    </div>
                  </div>
                  <button className="icon-btn" onClick={closeDrawer} aria-label="Close">
                    <X size={16} />
                  </button>
                </div>

                <div style={{ marginTop: 14 }}>{noticeEl}</div>

                <div className="muted" style={{ margin: '6px 0' }}>
                  {shown.status === 'SHIPPED' ? 'All ' + ordered + ' units shipped' : allocated + ' of ' + ordered + ' units reserved'}
                </div>
                <Progress value={shown.status === 'SHIPPED' ? ordered : allocated} max={ordered} />

                <table className="data-table" style={{ marginTop: 14 }}>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="num">{shown.status === 'SHIPPED' ? 'Shipped' : 'Reserved'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.lines.map((l) => (
                      <tr key={l.id}>
                        <td style={{ whiteSpace: 'normal' }}>
                          <div>{l.item.name}</div>
                          <div className="mono muted">{l.item.sku}</div>
                          {l.allocations.length > 0 && (
                            <div className="chips">
                              {l.allocations.map((a) => (
                                <span className="chip" key={a.balance.location.code + a.balance.lot}>
                                  {a.balance.location.code}
                                  {a.balance.lot ? ` · ${a.balance.lot}` : ''} ×{a.quantity}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="num" style={{ width: 130 }}>
                          {shown.status === 'SHIPPED' ? l.orderedQty : l.allocatedQty} / {l.orderedQty}
                          <Progress value={shown.status === 'SHIPPED' ? l.orderedQty : l.allocatedQty} max={l.orderedQty} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="drawer-actions">
                  {canWrite && shown.status === 'NEW' && (
                    <button className="btn btn-primary" disabled={busy} onClick={() => act('allocate')}>
                      {busy ? 'Working…' : allocated > 0 ? 'Allocate the rest' : 'Allocate stock'}
                    </button>
                  )}
                  {canWrite && shown.status === 'ALLOCATED' && (
                    <button className="btn btn-primary" disabled={busy} onClick={() => act('release')}>
                      {busy ? 'Working…' : 'Release for picking'}
                    </button>
                  )}
                  {canCancel &&
                    (confirmCancel ? (
                      <>
                        <button className="btn" disabled={busy} onClick={() => act('cancel')}>
                          Yes, cancel the order
                        </button>
                        <button className="btn" onClick={() => setConfirmCancel(false)}>
                          Keep it
                        </button>
                      </>
                    ) : (
                      <button className="btn" onClick={() => setConfirmCancel(true)}>
                        Cancel order
                      </button>
                    ))}
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {creating && (
        <OrderForm
          onClose={closeForm}
          onSaved={(message) => {
            setCreating(false);
            setRefresh((n) => n + 1);
            setNotice({ text: message });
          }}
        />
      )}
    </>
  );
}
