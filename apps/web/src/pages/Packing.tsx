import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { Field } from '../components/Field';
import { Progress } from '../components/Progress';
import type { PackDetail, PackQueue } from '../packingTypes';
import { firstError } from '../putawayTypes';
import { dueLabel } from '../receivingTypes';

type Notice = { text: string; bad?: boolean };
type Pending = Record<string, number>; // order line id -> units in the carton being filled

export function Packing() {
  const { can } = useAuth();
  const canExecute = can('tasks:execute');

  const [queue, setQueue] = useState<PackQueue | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PackDetail | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [pendingByOrder, setPendingByOrder] = useState<Record<string, Pending>>({});
  const [scan, setScan] = useState('');
  const [feedback, setFeedback] = useState<Notice | null>(null);
  const [weightInput, setWeightInput] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmVoid, setConfirmVoid] = useState<string | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/packing/queue')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((q: PackQueue) => {
        if (cancelled) return;
        setQueue(q);
        setError(false);
        setSelectedId((cur) => (cur && q.orders.some((o) => o.id === cur) ? cur : (q.orders[0]?.id ?? null)));
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    apiFetch(`/api/packing/orders/${selectedId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((d: PackDetail) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setDetail(null));
    return () => {
      cancelled = true;
    };
  }, [selectedId, refresh]);

  // Keep the cursor in the scan box, ready for the next scan.
  useEffect(() => {
    scanRef.current?.focus();
  }, [detail]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  const shown = detail && detail.id === selectedId ? detail : null;
  const pending: Pending = (selectedId && pendingByOrder[selectedId]) || {};
  const pendingUnits = Object.values(pending).reduce((n, q) => n + q, 0);
  const estimate = shown
    ? shown.lines.reduce((n, l) => n + (pending[l.id] ?? 0) * Number(l.item.weightKg ?? 0), 0)
    : 0;
  const weightText = weightInput ?? (estimate > 0 ? estimate.toFixed(2) : '');
  const packing = !!shown && shown.status === 'PICKED';
  const active = packing && canExecute;

  const say = (text: string, bad?: boolean) => setFeedback({ text, bad });

  function selectOrder(id: string) {
    setSelectedId(id);
    setWeightInput(null);
    setFeedback(null);
    setConfirmVoid(null);
  }

  function changePending(lineId: string, delta: number) {
    if (!selectedId) return;
    setPendingByOrder((m) => {
      const cur = { ...(m[selectedId] ?? {}) };
      const next = (cur[lineId] ?? 0) + delta;
      if (next > 0) cur[lineId] = next;
      else delete cur[lineId];
      return { ...m, [selectedId]: cur };
    });
  }

  function onScan(raw: string) {
    const code = raw.trim().toUpperCase();
    setScan('');
    if (!code || !shown) return;

    const hit = shown.lines
      .map((line) => ({ line, hit: line.scanCodes.find((s) => s.code === code) }))
      .find((x) => x.hit);
    if (!hit || !hit.hit) return say(`"${code}" is not on this order.`, true);

    const { line } = hit;
    const units = hit.hit.units;
    const left = line.orderedQty - line.packedQty - (pending[line.id] ?? 0);
    if (left <= 0) return say(`${line.item.sku} is already fully packed.`, true);
    if (units > left) {
      return say(`That scan adds ${units}, but only ${left} of ${line.item.sku} are left to pack.`, true);
    }
    changePending(line.id, units);
    say(`${line.item.sku}  +${units}`);
  }

  function onScanKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') onScan(scan);
  }

  async function closeCarton() {
    if (!shown) return;
    const lines = Object.entries(pending).map(([lineId, quantity]) => ({ lineId, quantity }));
    const weightKg = Number(weightText);
    if (lines.length === 0) return say('Scan at least one item first.', true);
    if (!Number.isFinite(weightKg) || weightKg <= 0) return say('Enter the carton weight in kg.', true);

    setBusy(true);
    try {
      const res = await apiFetch(`/api/packing/orders/${shown.id}/cartons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weightKg, lines }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setPendingByOrder((m) => {
          const copy = { ...m };
          delete copy[shown.id];
          return copy;
        });
        setWeightInput(null);
        setFeedback(null);
        setNotice({
          text:
            body.orderStatus === 'PACKED'
              ? `Carton ${body.number} closed. ${shown.number} is fully packed and ready for shipping.`
              : `Carton ${body.number} closed. Keep scanning the rest of ${shown.number}.`,
        });
        setRefresh((n) => n + 1);
      } else {
        say(firstError(body), true);
        if (res.status === 409) setRefresh((n) => n + 1);
      }
    } catch {
      say('Could not reach the API. Is it running?', true);
    } finally {
      setBusy(false);
    }
  }

  async function voidCarton(id: string, number: number) {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/packing/cartons/${id}/void`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setConfirmVoid(null);
        setNotice({ text: `Carton ${number} removed. Its items are back on the order to pack.` });
      } else {
        setNotice({ text: firstError(body), bad: true });
      }
      setRefresh((n) => n + 1);
    } catch {
      setNotice({ text: 'Could not reach the API. Is it running?', bad: true });
    } finally {
      setBusy(false);
    }
  }

  const summary = queue?.summary;

  return (
    <>
      <h1 className="page-title">Packing</h1>
      <p className="page-sub">
        Scan items against the order, then close the carton with its weight.
        {summary && (
          <span className="muted">
            {' '}
            {summary.waiting} {summary.waiting === 1 ? 'order' : 'orders'} waiting · {summary.unitsToPack} units to
            pack · {summary.cartonsToday} cartons closed today
          </span>
        )}
      </p>

      {notice && <div className={'notice' + (notice.bad ? ' bad' : '')}>{notice.text}</div>}
      {error && <div className="card muted">Could not load packing. Is the API running?</div>}

      {!error && (
        <div className="pack-layout">
          <div className="stack">
            {queue && queue.orders.length === 0 && (
              <div className="muted">No orders are waiting. Orders appear here once they are fully picked.</div>
            )}
            {queue?.orders.map((o) => (
              <button
                key={o.id}
                className={'list-item' + (o.id === selectedId ? ' active' : '')}
                onClick={() => selectOrder(o.id)}
              >
                <div className="row-between">
                  <strong className="mono">{o.number}</strong>
                  <span className={'badge ' + (o.status === 'PACKED' ? 'ok' : o.packed > 0 ? 'warn' : '')}>
                    {o.status === 'PACKED' ? 'Packed' : o.packed > 0 ? 'Packing' : 'Ready'}
                  </span>
                </div>
                <div>{o.customer.name}</div>
                <div className="muted">
                  Due {dueLabel(o.dueDate)} · {o.cartons} {o.cartons === 1 ? 'carton' : 'cartons'}
                </div>
                <div style={{ marginTop: 8 }}>
                  <Progress value={o.packed} max={o.ordered} />
                </div>
              </button>
            ))}
          </div>

          <div>
            {!shown && <div className="card muted">{selectedId ? 'Loading…' : 'Select an order to pack.'}</div>}

            {shown && (
              <>
                <div className="row-between" style={{ marginBottom: 10 }}>
                  <div>
                    <div className="card-title">
                      <span className="mono">{shown.number}</span> · {shown.customer.name}
                    </div>
                    <div className="muted">
                      Due {dueLabel(shown.dueDate)}
                      {shown.stations.length > 0 && <> · stock at {shown.stations.join(', ')}</>}
                    </div>
                  </div>
                  {shown.status === 'PACKED' && <span className="badge ok">Packed, ready for shipping</span>}
                </div>

                <input
                  ref={scanRef}
                  className="field scanbox"
                  placeholder={
                    !packing
                      ? 'This order is fully packed'
                      : !canExecute
                        ? 'You can view this order but not pack it'
                        : 'Scan an item barcode or type a SKU, then press Enter'
                  }
                  value={scan}
                  onChange={(e) => setScan(e.target.value)}
                  onKeyDown={onScanKey}
                  disabled={!active}
                />
                {feedback && <p className={'scan-msg ' + (feedback.bad ? 'bad' : 'ok')}>{feedback.text}</p>}

                <div className="split split-wide">
                  <div className="card">
                    <div className="card-title">Items to pack</div>
                    {shown.lines.map((l) => {
                      const p = pending[l.id] ?? 0;
                      const total = l.packedQty + p;
                      const done = total >= l.orderedQty;
                      return (
                        <div className={'check-line' + (done ? ' done' : '')} key={l.id}>
                          <span className="check-box">{done && <Check size={14} />}</span>
                          <div className="grow">
                            <div>{l.item.name}</div>
                            <div className="mono muted">
                              {l.item.sku}
                              {l.packedQty > 0 ? ` · ${l.packedQty} in closed cartons` : ''}
                            </div>
                            <div style={{ marginTop: 6 }}>
                              <Progress value={total} max={l.orderedQty} />
                            </div>
                          </div>
                          {active ? (
                            <div className="qty-ctrl">
                              <button
                                className="icon-btn"
                                aria-label="Remove one"
                                disabled={p === 0}
                                onClick={() => changePending(l.id, -1)}
                              >
                                <Minus size={14} />
                              </button>
                              <strong className="mono">
                                {total} / {l.orderedQty}
                              </strong>
                              <button
                                className="icon-btn"
                                aria-label="Add one"
                                disabled={total >= l.orderedQty}
                                onClick={() => changePending(l.id, 1)}
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                          ) : (
                            <strong className="mono">
                              {total} / {l.orderedQty}
                            </strong>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="card">
                    <div className="card-title">
                      {packing ? `Carton ${shown.cartons.length + 1}` : 'Order complete'}
                    </div>
                    {packing ? (
                      <>
                        <div className="kpi-label">Units in this carton</div>
                        <div className="kpi-value">{pendingUnits}</div>
                        <Field label="Weight (kg)">
                          <input
                            className="field"
                            inputMode="decimal"
                            value={weightText}
                            disabled={!active}
                            onChange={(e) => setWeightInput(e.target.value)}
                          />
                        </Field>
                        <p className="muted">Estimated from the item weights. Change it if you weighed the carton.</p>
                        <button
                          className="btn btn-primary btn-block"
                          disabled={!active || busy || pendingUnits === 0}
                          onClick={closeCarton}
                        >
                          {busy ? 'Closing…' : 'Close carton'}
                        </button>
                      </>
                    ) : (
                      <p className="muted">
                        Every item is in a closed carton. Shipping picks this order up next. To correct a mistake,
                        remove a carton below.
                      </p>
                    )}
                  </div>
                </div>

                <h2 className="section-title">Closed cartons</h2>
                <div className="table-card">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Carton</th>
                        <th>Contents</th>
                        <th className="num">Weight</th>
                        <th>Packed by</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.cartons.length === 0 && (
                        <tr>
                          <td className="empty" colSpan={5}>
                            No cartons closed yet.
                          </td>
                        </tr>
                      )}
                      {shown.cartons.map((c) => (
                        <tr key={c.id}>
                          <td className="mono">#{c.number}</td>
                          <td style={{ whiteSpace: 'normal' }}>
                            {c.lines.map((l) => `${l.quantity} × ${l.orderLine.item.sku}`).join(', ')}
                          </td>
                          <td className="num">{Number(c.weightKg).toFixed(2)} kg</td>
                          <td>
                            {c.packedBy.firstName} {c.packedBy.lastName}
                            <div className="muted">{new Date(c.createdAt).toLocaleTimeString()}</div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {canExecute &&
                              (confirmVoid === c.id ? (
                                <>
                                  <button
                                    className="btn btn-sm"
                                    disabled={busy}
                                    onClick={() => voidCarton(c.id, c.number)}
                                  >
                                    Yes, remove
                                  </button>{' '}
                                  <button className="btn btn-sm" onClick={() => setConfirmVoid(null)}>
                                    Keep
                                  </button>
                                </>
                              ) : (
                                <button className="link-btn" onClick={() => setConfirmVoid(c.id)}>
                                  Remove
                                </button>
                              ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
