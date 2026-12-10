import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Check, Plus } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { Field } from '../components/Field';
import { NewShipmentDialog } from '../components/NewShipmentDialog';
import { Progress } from '../components/Progress';
import { firstError } from '../putawayTypes';
import { dueLabel } from '../receivingTypes';
import type { ReadyOrder, ShipmentDetail, ShipmentRow, ShipOverview } from '../shippingTypes';

type Tab = 'open' | 'shipped';
type Notice = { text: string; bad?: boolean };
type ApiBody = { errors?: Record<string, string[]>; message?: string; [key: string]: unknown };

function badge(status: string, loaded: number): { cls: string; label: string } {
  if (status === 'SHIPPED') return { cls: 'ok', label: 'Shipped' };
  if (status === 'CANCELLED') return { cls: 'bad', label: 'Cancelled' };
  return loaded > 0 ? { cls: 'warn', label: 'Loading' } : { cls: '', label: 'Open' };
}

export function Shipping() {
  const { can } = useAuth();
  const canManage = can('tasks:manage');
  const canLoad = can('tasks:execute');

  const [tab, setTab] = useState<Tab>('open');
  const [overview, setOverview] = useState<ShipOverview | null>(null);
  const [rows, setRows] = useState<ShipmentRow[] | null>(null);
  const [ready, setReady] = useState<ReadyOrder[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ShipmentDetail | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [feedback, setFeedback] = useState<Notice | null>(null);
  const [scan, setScan] = useState('');
  const [tracking, setTracking] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<'ship' | 'cancel' | null>(null);
  const [creating, setCreating] = useState<{ dock?: string } | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const closeDialog = useCallback(() => setCreating(null), []);

  useEffect(() => {
    let cancelled = false;
    const get = (url: string) =>
      apiFetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))));

    Promise.all([
      get('/api/shipping/overview'),
      get(`/api/shipping/shipments?status=${tab}`),
      get('/api/shipping/ready-orders'),
    ])
      .then(([o, s, r]: [ShipOverview, { data: ShipmentRow[] }, ReadyOrder[]]) => {
        if (cancelled) return;
        setOverview(o);
        setRows(s.data);
        setReady(r);
        setError(false);
        setSelectedId((cur) => cur ?? o.doors.find((d) => d.shipment)?.shipment?.id ?? null);
      })
      .catch(() => !cancelled && setError(true));

    return () => {
      cancelled = true;
    };
  }, [tab, refresh]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    apiFetch(`/api/shipping/shipments/${selectedId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((d: ShipmentDetail) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setDetail(null));
    return () => {
      cancelled = true;
    };
  }, [selectedId, refresh]);

  // Keep the cursor in the scan box, ready for the next carton.
  useEffect(() => {
    scanRef.current?.focus();
  }, [detail]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  const shown = detail && detail.id === selectedId ? detail : null;
  const isOpen = shown?.status === 'OPEN';
  const allLoaded = !!shown && shown.totals.cartons > 0 && shown.totals.loaded === shown.totals.cartons;

  async function post(path: string, body?: unknown): Promise<{ ok: boolean; data: ApiBody }> {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch {
      setNotice({ text: 'Could not reach the API. Is it running?', bad: true });
    } finally {
      setBusy(false);
    }
  }

  function selectShipment(id: string) {
    setSelectedId(id);
    setPending(null);
    setFeedback(null);
    setTracking('');
  }

  async function setLoaded(code: string, load: boolean) {
    if (!shown) return;
    await run(async () => {
      const r = await post(`/api/shipping/shipments/${shown.id}/${load ? 'load' : 'unload'}`, { code });
      if (r.ok) {
        setFeedback({ text: `${code} ${load ? 'loaded' : 'taken off the truck'}.` });
        setRefresh((n) => n + 1);
      } else {
        setFeedback({ text: firstError(r.data), bad: true });
      }
    });
  }

  function onScanKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    const code = scan.trim().toUpperCase();
    setScan('');
    if (code && !busy) void setLoaded(code, true);
  }

  async function addOrder(orderId: string, number: string) {
    if (!shown) return;
    await run(async () => {
      const r = await post(`/api/shipping/shipments/${shown.id}/orders`, { orderId });
      if (r.ok) {
        setNotice({ text: `${number} added. Scan or tap its cartons as they go on the truck.` });
        setRefresh((n) => n + 1);
      } else {
        setNotice({ text: firstError(r.data), bad: true });
      }
    });
  }

  async function removeOrder(orderId: string, number: string) {
    if (!shown) return;
    await run(async () => {
      const r = await post(`/api/shipping/shipments/${shown.id}/orders/${orderId}/remove`);
      if (r.ok) {
        setNotice({ text: `${number} taken off this shipment.` });
        setRefresh((n) => n + 1);
      } else {
        setNotice({ text: firstError(r.data), bad: true });
      }
    });
  }

  async function ship() {
    if (!shown) return;
    await run(async () => {
      const r = await post(`/api/shipping/shipments/${shown.id}/ship`, { trackingRef: tracking });
      if (r.ok) {
        const n = Number(r.data.orders);
        setNotice({
          text: `${shown.number} has departed with ${n} ${n === 1 ? 'order' : 'orders'} (${Number(r.data.units)} units). The stock has left the warehouse.`,
        });
        setTracking('');
      } else {
        setNotice({ text: firstError(r.data), bad: true });
      }
      setPending(null);
      setRefresh((n) => n + 1);
    });
  }

  async function cancelShipment() {
    if (!shown) return;
    await run(async () => {
      const r = await post(`/api/shipping/shipments/${shown.id}/cancel`);
      if (r.ok) {
        setNotice({ text: `${shown.number} cancelled. The door is free and its orders are ready to ship again.` });
        setSelectedId(null);
        setDetail(null);
      } else {
        setNotice({ text: firstError(r.data), bad: true });
      }
      setPending(null);
      setRefresh((n) => n + 1);
    });
  }

  const summary = overview?.summary;

  return (
    <>
      <div className="row-between">
        <div>
          <h1 className="page-title">Shipping</h1>
          <p className="page-sub">Load packed orders onto trucks at the dock doors, then send them out.</p>
        </div>
        {canManage && (
          <button className="btn btn-primary" onClick={() => setCreating({})}>
            <Plus size={14} /> New shipment
          </button>
        )}
      </div>

      {notice && <div className={'notice' + (notice.bad ? ' bad' : '')}>{notice.text}</div>}
      {error && <div className="card muted">Could not load shipping. Is the API running?</div>}

      {!error && (
        <>
          <div className="grid">
            <div className="card">
              <div className="kpi-label">Ready to ship</div>
              <div className="kpi-value">{summary?.readyOrders ?? '—'}</div>
              <div className="muted">packed orders</div>
            </div>
            <div className="card">
              <div className="kpi-label">Open shipments</div>
              <div className="kpi-value">{summary?.openShipments ?? '—'}</div>
              <div className="muted">trucks at the docks</div>
            </div>
            <div className="card">
              <div className="kpi-label">Cartons to load</div>
              <div className="kpi-value">{summary?.cartonsToLoad ?? '—'}</div>
              <div className="muted">across open shipments</div>
            </div>
            <div className="card">
              <div className="kpi-label">Shipped today</div>
              <div className="kpi-value">{summary?.shippedToday ?? '—'}</div>
              <div className="muted">shipments</div>
            </div>
          </div>

          <h2 className="section-title" style={{ marginTop: 4 }}>
            Dock doors
          </h2>
          {overview && overview.doors.length === 0 && (
            <div className="card muted">No shipping docks are set up. Add locations of type Shipping dock.</div>
          )}
          <div className="doors">
            {overview?.doors.map((d) => {
              const s = d.shipment;
              const ready = !!s && s.cartons > 0 && s.loaded === s.cartons;
              const state = !s ? 'Empty' : ready ? 'Ready to depart' : s.loaded > 0 ? 'Loading' : 'Open';
              return (
                <button
                  key={d.code}
                  className={
                    'card door clickable' +
                    (s ? (ready ? ' door-ok' : ' door-warn') : '') +
                    (s && s.id === selectedId ? ' selected' : '')
                  }
                  onClick={() => {
                    if (s) selectShipment(s.id);
                    else if (canManage) setCreating({ dock: d.code });
                  }}
                >
                  <div className="mono muted">{d.code}</div>
                  <div className="task-title">{state}</div>
                  {s ? (
                    <>
                      <div>
                        {s.carrier} · <span className="mono">{s.number}</span>
                      </div>
                      <div className="muted">
                        {s.orders} {s.orders === 1 ? 'order' : 'orders'} · {s.loaded}/{s.cartons} cartons loaded
                      </div>
                    </>
                  ) : (
                    <div className="muted">{canManage ? 'Click to open a shipment here' : 'No truck at this door'}</div>
                  )}
                </button>
              );
            })}
          </div>

          {!shown && (
            <div className="card muted" style={{ marginTop: 16 }}>
              {selectedId ? 'Loading…' : 'Click a door to open its shipment, or an empty door to start one.'}
            </div>
          )}

          {shown && (
            <div className="workspace">
              <div className="row-between">
                <div>
                  <div className="card-title">
                    <span className="mono">{shown.number}</span> · {shown.carrier.name}
                  </div>
                  <div className="muted">
                    Dock <span className="mono">{shown.dock.code}</span> · {shown.totals.orders}{' '}
                    {shown.totals.orders === 1 ? 'order' : 'orders'} · {shown.totals.cartons}{' '}
                    {shown.totals.cartons === 1 ? 'carton' : 'cartons'} · {shown.totals.weightKg.toFixed(1)} kg ·{' '}
                    <span className={'badge ' + badge(shown.status, shown.totals.loaded).cls}>
                      {badge(shown.status, shown.totals.loaded).label}
                    </span>
                  </div>
                </div>
                {isOpen &&
                  canManage &&
                  (pending === 'cancel' ? (
                    <div className="btn-row">
                      <button className="btn" disabled={busy} onClick={cancelShipment}>
                        Yes, cancel shipment
                      </button>
                      <button className="btn" onClick={() => setPending(null)}>
                        Keep it
                      </button>
                    </div>
                  ) : (
                    <button className="btn" onClick={() => setPending('cancel')}>
                      Cancel shipment
                    </button>
                  ))}
              </div>

              <input
                ref={scanRef}
                className="field scanbox"
                style={{ marginTop: 12 }}
                placeholder={
                  !isOpen
                    ? 'This shipment is closed'
                    : !canLoad
                      ? 'You can view this shipment but not load it'
                      : 'Scan a carton label, for example SO-5001-C1, then press Enter'
                }
                value={scan}
                onChange={(e) => setScan(e.target.value)}
                onKeyDown={onScanKey}
                disabled={!isOpen || !canLoad}
              />
              {feedback && <p className={'scan-msg ' + (feedback.bad ? 'bad' : 'ok')}>{feedback.text}</p>}

              <div className="split split-wide">
                <div className="card">
                  <div className="card-title">On this truck</div>
                  {shown.orders.length === 0 && (
                    <p className="muted">
                      {isOpen
                        ? 'No orders yet. Add a packed order from the list.'
                        : 'No orders were on this shipment.'}
                    </p>
                  )}
                  {shown.orders.map((o) => {
                    const done = o.cartons.filter((c) => c.loadedAt).length;
                    return (
                      <div className="order-block" key={o.id}>
                        <div className="row-between">
                          <div>
                            <strong className="mono">{o.number}</strong> · {o.customer.name}
                            <div className="muted">
                              {done} of {o.cartons.length} cartons loaded
                            </div>
                          </div>
                          {isOpen && canManage && (
                            <button className="link-btn" disabled={busy} onClick={() => removeOrder(o.id, o.number)}>
                              Remove
                            </button>
                          )}
                        </div>
                        <div className="chips">
                          {o.cartons.map((c) => (
                            <button
                              key={c.id}
                              className={'carton-chip' + (c.loadedAt ? ' loaded' : '')}
                              disabled={!isOpen || !canLoad || busy}
                              title={c.code}
                              onClick={() => setLoaded(c.code, !c.loadedAt)}
                            >
                              {c.loadedAt && <Check size={12} />}
                              <span className="mono">C{c.number}</span> · {c.weightKg.toFixed(2)} kg
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {shown.totals.cartons > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <div className="muted" style={{ marginBottom: 4 }}>
                        {shown.totals.loaded} of {shown.totals.cartons} cartons loaded
                      </div>
                      <Progress value={shown.totals.loaded} max={shown.totals.cartons} />
                    </div>
                  )}
                </div>

                <div className="stack">
                  {isOpen ? (
                    <>
                      {canManage && (
                        <div className="card">
                          <div className="card-title">Ready to ship</div>
                          {ready.length === 0 && (
                            <p className="muted">
                              No packed orders are waiting. Orders appear here once they are fully packed.
                            </p>
                          )}
                          {ready.map((o) => (
                            <div className="ready-row" key={o.id}>
                              <div className="grow">
                                <strong className="mono">{o.number}</strong> · {o.customer.name}
                                <div className="muted">
                                  Due {dueLabel(o.dueDate)} · {o.cartons} {o.cartons === 1 ? 'carton' : 'cartons'} ·{' '}
                                  {o.weightKg.toFixed(1)} kg
                                </div>
                              </div>
                              <button className="btn btn-sm" disabled={busy} onClick={() => addOrder(o.id, o.number)}>
                                Add
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {canManage && (
                        <div className="card">
                          <div className="card-title">Send it out</div>
                          <Field label="Tracking or BOL reference (optional)">
                            <input
                              className="field mono"
                              value={tracking}
                              maxLength={60}
                              onChange={(e) => setTracking(e.target.value)}
                            />
                          </Field>
                          <p className="muted">
                            {shown.totals.cartons === 0
                              ? 'Add an order to start loading.'
                              : !allLoaded
                                ? `${shown.totals.cartons - shown.totals.loaded} cartons still to load.`
                                : 'Everything is loaded. Confirming takes the stock out of the warehouse and marks the orders shipped.'}
                          </p>
                          {pending === 'ship' ? (
                            <div className="btn-row">
                              <button className="btn btn-primary" disabled={busy} onClick={ship}>
                                {busy ? 'Shipping…' : 'Yes, ship it'}
                              </button>
                              <button className="btn" onClick={() => setPending(null)}>
                                Not yet
                              </button>
                            </div>
                          ) : (
                            <button
                              className="btn btn-primary btn-block"
                              disabled={!allLoaded || busy}
                              onClick={() => setPending('ship')}
                            >
                              Confirm shipment
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="card">
                      <div className="card-title">{shown.status === 'SHIPPED' ? 'Departed' : 'Cancelled'}</div>
                      {shown.status === 'SHIPPED' && shown.shippedAt ? (
                        <>
                          <p style={{ margin: '0 0 6px' }}>
                            {new Date(shown.shippedAt).toLocaleString()}
                            {shown.shippedBy ? ` · ${shown.shippedBy.firstName} ${shown.shippedBy.lastName}` : ''}
                          </p>
                          <div className="muted">
                            Tracking: <span className="mono">{shown.trackingRef ?? '—'}</span>
                          </div>
                        </>
                      ) : (
                        <p className="muted">This shipment was cancelled. Its orders went back to the ready list.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="tabs" style={{ marginTop: 24 }}>
            <button className={'tab' + (tab === 'open' ? ' active' : '')} onClick={() => setTab('open')}>
              Open shipments
            </button>
            <button className={'tab' + (tab === 'shipped' ? ' active' : '')} onClick={() => setTab('shipped')}>
              Shipped
            </button>
          </div>

          <div className="table-card">
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Shipment</th>
                    <th>Carrier</th>
                    <th>Dock</th>
                    <th className="num">Orders</th>
                    <th>Cartons loaded</th>
                    <th>Status</th>
                    <th>Tracking</th>
                    <th>{tab === 'shipped' ? 'Shipped' : 'Created'}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows && rows.length === 0 && (
                    <tr>
                      <td className="empty" colSpan={8}>
                        {tab === 'open' ? 'No open shipments.' : 'Nothing has shipped yet.'}
                      </td>
                    </tr>
                  )}
                  {rows?.map((s) => {
                    const b = badge(s.status, s.loaded);
                    return (
                      <tr key={s.id} className="row-click" onClick={() => selectShipment(s.id)}>
                        <td className="mono">{s.number}</td>
                        <td>{s.carrier.name}</td>
                        <td className="mono">{s.dock.code}</td>
                        <td className="num">{s.orders}</td>
                        <td style={{ width: 160 }}>
                          <div className="muted">
                            {s.loaded}/{s.cartons}
                          </div>
                          <Progress value={s.loaded} max={s.cartons} />
                        </td>
                        <td>
                          <span className={'badge ' + b.cls}>{b.label}</span>
                        </td>
                        <td className="mono">{s.trackingRef ?? '—'}</td>
                        <td>{new Date(s.shippedAt ?? s.createdAt).toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {creating && overview && (
        <NewShipmentDialog
          doors={overview.doors}
          dock={creating.dock}
          onClose={closeDialog}
          onSaved={(id, number) => {
            setCreating(null);
            setTab('open');
            selectShipment(id);
            setRefresh((n) => n + 1);
            setNotice({ text: `${number} opened. Add the packed orders that belong on this truck.` });
          }}
        />
      )}
    </>
  );
}
