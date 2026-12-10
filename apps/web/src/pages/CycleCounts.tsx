import { useCallback, useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { CountDialog } from '../components/CountDialog';
import { Progress } from '../components/Progress';
import { allErrors, countBadge, countLabels } from '../countsTypes';
import type { CountDetail, CountList } from '../countsTypes';
import { statusBadge, statusLabels } from '../inventoryTypes';
import type { InvStatus, Reason } from '../inventoryTypes';

type Tab = 'active' | 'done';
type Notice = { text: string; bad?: boolean; items?: string[] };
type ApiBody = { errors?: Record<string, string[]>; message?: string; [key: string]: unknown };
type Extra = { sku: string; location: string; lot: string; status: InvStatus; qty: string };

const statuses = Object.keys(statusLabels) as InvStatus[];

function problem(data: ApiBody): Notice {
  const [first, ...rest] = allErrors(data);
  return { text: first, bad: true, items: rest };
}

export function CycleCounts() {
  const { can } = useAuth();
  const canCount = can('tasks:execute');
  const canManage = can('inventory:write');

  const [tab, setTab] = useState<Tab>('active');
  const [list, setList] = useState<CountList | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CountDetail | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState<'cancel' | 'approve' | null>(null);
  const [reasons, setReasons] = useState<Reason[]>([]);
  const [reasonCode, setReasonCode] = useState('COUNT_CORRECTION');
  const [extra, setExtra] = useState<Extra | null>(null);
  const [extraErrors, setExtraErrors] = useState<Record<string, string[]>>({});

  const closeDialog = useCallback(() => setCreating(false), []);

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/counts?status=${tab}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((l: CountList) => {
        if (cancelled) return;
        setList(l);
        setError(false);
        setSelectedId((cur) => cur ?? l.data[0]?.id ?? null);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [tab, refresh]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    apiFetch(`/api/counts/${selectedId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((d: CountDetail) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setDetail(null));
    return () => {
      cancelled = true;
    };
  }, [selectedId, refresh]);

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    apiFetch('/api/inventory/reasons')
      .then((r) => (r.ok ? r.json() : []))
      .then((x: Reason[]) => !cancelled && setReasons(x))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canManage]);

  // Let a message disappear on its own, unless it is an error that needs reading.
  useEffect(() => {
    if (!notice || notice.bad) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  const shown = detail && detail.id === selectedId ? detail : null;
  const isOpen = shown?.status === 'OPEN';
  const isSubmitted = shown?.status === 'SUBMITTED';
  const canEdit = isOpen && canCount;
  const dirty = Object.keys(edits).length > 0;
  const valueOf = (id: string, saved: number | null) => edits[id] ?? (saved === null ? '' : String(saved));
  const uncounted = shown ? shown.lines.filter((l) => valueOf(l.id, l.countedQty).trim() === '').length : 0;

  async function send(method: 'POST' | 'PUT', path: string, body?: unknown) {
    const res = await apiFetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as ApiBody };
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

  function selectCount(id: string) {
    setSelectedId(id);
    setEdits({});
    setPending(null);
    setExtra(null);
    setNotice(null);
  }

  async function saveEdits(): Promise<boolean> {
    if (!shown) return false;
    const lines: { lineId: string; quantity: number | null }[] = [];
    for (const [lineId, raw] of Object.entries(edits)) {
      const t = raw.trim();
      if (t === '') {
        lines.push({ lineId, quantity: null });
        continue;
      }
      const n = Number(t);
      if (!Number.isInteger(n) || n < 0) {
        setNotice({ text: 'Counts must be whole numbers, 0 or more.', bad: true });
        return false;
      }
      lines.push({ lineId, quantity: n });
    }
    if (lines.length === 0) return true;
    const r = await send('PUT', `/api/counts/${shown.id}/lines`, { lines });
    if (!r.ok) {
      setNotice(problem(r.data));
      return false;
    }
    setEdits({});
    return true;
  }

  async function saveProgress() {
    await run(async () => {
      if (await saveEdits()) {
        setNotice({ text: 'Progress saved.' });
        setRefresh((n) => n + 1);
      }
    });
  }

  async function submitCount() {
    if (!shown) return;
    await run(async () => {
      if (!(await saveEdits())) return;
      const r = await send('POST', `/api/counts/${shown.id}/submit`);
      setNotice(r.ok ? { text: `${shown.number} submitted for review.` } : problem(r.data));
      setRefresh((n) => n + 1);
    });
  }

  async function addFound() {
    if (!shown || !extra) return;
    const q = Number(extra.qty);
    const local: Record<string, string[]> = {};
    if (!extra.sku.trim()) local.sku = ['SKU is required'];
    if (!extra.location) local.locationCode = ['Choose a location'];
    if (!Number.isInteger(q) || q < 1) local.quantity = ['Enter a whole number of at least 1'];
    if (Object.keys(local).length > 0) {
      setExtraErrors(local);
      return;
    }
    await run(async () => {
      const r = await send('POST', `/api/counts/${shown.id}/extra`, {
        sku: extra.sku,
        locationCode: extra.location,
        lot: extra.lot,
        status: extra.status,
        quantity: q,
      });
      if (r.ok) {
        setExtra(null);
        setExtraErrors({});
        setNotice({ text: `Added ${q} × ${extra.sku.trim().toUpperCase()} as found stock.` });
        setRefresh((n) => n + 1);
      } else {
        setExtraErrors(r.data.errors ?? { sku: [String(r.data.message ?? 'Could not add it')] });
      }
    });
  }

  async function approve() {
    if (!shown) return;
    await run(async () => {
      const r = await send('POST', `/api/counts/${shown.id}/approve`, { reasonCode });
      if (r.ok) {
        setNotice({
          text: `${shown.number} approved. ${Number(r.data.adjusted)} ${Number(r.data.adjusted) === 1 ? 'line' : 'lines'} adjusted: +${Number(r.data.unitsUp)} and −${Number(r.data.unitsDown)} units.`,
        });
      } else {
        setNotice(problem(r.data));
      }
      setPending(null);
      setRefresh((n) => n + 1);
    });
  }

  async function reopen() {
    if (!shown) return;
    await run(async () => {
      const r = await send('POST', `/api/counts/${shown.id}/reopen`);
      setNotice(r.ok ? { text: `${shown.number} sent back for a recount.` } : problem(r.data));
      setRefresh((n) => n + 1);
    });
  }

  async function cancelCount() {
    if (!shown) return;
    await run(async () => {
      const r = await send('POST', `/api/counts/${shown.id}/cancel`);
      setNotice(r.ok ? { text: `${shown.number} cancelled.` } : problem(r.data));
      setPending(null);
      setRefresh((n) => n + 1);
    });
  }

  function nextOnEnter(e: KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    document.querySelector<HTMLInputElement>(`[data-count-idx="${index + 1}"]`)?.focus();
  }

  const summary = list?.summary;

  return (
    <>
      <div className="row-between">
        <div>
          <h1 className="page-title">Cycle counts</h1>
          <p className="page-sub">Count what is really on the shelf, then correct the system where it differs.</p>
        </div>
        {canManage && (
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus size={14} /> New count
          </button>
        )}
      </div>

      {notice && (
        <div className={'notice' + (notice.bad ? ' bad' : '')}>
          {notice.text}
          {notice.items && notice.items.length > 0 && (
            <ul className="notice-list">
              {notice.items.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <div className="card muted">Could not load cycle counts. Is the API running?</div>}

      {!error && (
        <>
          <div className="grid">
            <div className="card">
              <div className="kpi-label">Being counted</div>
              <div className="kpi-value">{summary?.open ?? '—'}</div>
              <div className="muted">open counts</div>
            </div>
            <div className="card">
              <div className="kpi-label">Awaiting review</div>
              <div className="kpi-value">{summary?.awaitingReview ?? '—'}</div>
              <div className="muted">submitted by counters</div>
            </div>
            <div className="card">
              <div className="kpi-label">Completed today</div>
              <div className="kpi-value">{summary?.completedToday ?? '—'}</div>
              <div className="muted">counts</div>
            </div>
          </div>

          <div className="tabs">
            <button className={'tab' + (tab === 'active' ? ' active' : '')} onClick={() => setTab('active')}>
              Active
            </button>
            <button className={'tab' + (tab === 'done' ? ' active' : '')} onClick={() => setTab('done')}>
              Finished
            </button>
          </div>

          {list && list.data.length === 0 && (
            <div className="card muted">
              {tab === 'active'
                ? canManage
                  ? 'No active counts. Click New count to start one.'
                  : 'No active counts.'
                : 'No finished counts yet.'}
            </div>
          )}

          <div className="tiles">
            {list?.data.map((c) => (
              <button
                key={c.id}
                className={'list-item' + (c.id === selectedId ? ' active' : '')}
                onClick={() => selectCount(c.id)}
              >
                <div className="row-between">
                  <strong className="mono">{c.number}</strong>
                  <span className={'badge ' + countBadge[c.status]}>{countLabels[c.status]}</span>
                </div>
                <div className="muted">
                  {c.locations} {c.locations === 1 ? 'location' : 'locations'} · {c.lines}{' '}
                  {c.lines === 1 ? 'line' : 'lines'}
                  {c.varianceLines !== undefined ? ` · ${c.varianceLines} off` : ''}
                </div>
                <div className="muted">
                  {c.createdBy.firstName} {c.createdBy.lastName} · {new Date(c.createdAt).toLocaleDateString()}
                </div>
                <div style={{ marginTop: 8 }}>
                  <Progress value={c.counted} max={c.lines} />
                </div>
              </button>
            ))}
          </div>

          {!shown && selectedId && <div className="card muted">Loading…</div>}

          {shown && (
            <div className="workspace">
              <div className="row-between">
                <div>
                  <div className="card-title">
                    <span className="mono">{shown.number}</span>{' '}
                    <span className={'badge ' + countBadge[shown.status]}>{countLabels[shown.status]}</span>
                  </div>
                  <div className="muted">
                    {shown.locations.join(', ')}
                    {shown.note ? ` · ${shown.note}` : ''}
                  </div>
                  <div className="muted">
                    Started by {shown.createdBy.firstName} {shown.createdBy.lastName}
                    {shown.completedBy
                      ? ` · finished by ${shown.completedBy.firstName} ${shown.completedBy.lastName}`
                      : ''}
                  </div>
                </div>
                {shown.review && shown.totals.varianceLines !== undefined && (
                  <div style={{ textAlign: 'right' }}>
                    <div className="kpi-label">Variance</div>
                    <div>
                      <strong className="variance-pos">+{shown.totals.unitsUp}</strong> /{' '}
                      <strong className="variance-neg">−{shown.totals.unitsDown}</strong> units on{' '}
                      {shown.totals.varianceLines} {shown.totals.varianceLines === 1 ? 'line' : 'lines'}
                    </div>
                  </div>
                )}
              </div>

              {isOpen && (
                <p className="muted" style={{ margin: '10px 0 0' }}>
                  This is a blind count: the system quantities are hidden. Count what is physically there and press
                  Enter to move to the next line.
                </p>
              )}

              <div className="table-card" style={{ marginTop: 12 }}>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Location</th>
                        <th>Item</th>
                        <th>Lot</th>
                        <th>Stock status</th>
                        {shown.review && <th className="num">System</th>}
                        <th className="num">Counted</th>
                        {shown.review && <th className="num">Variance</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.lines.length === 0 && (
                        <tr>
                          <td className="empty" colSpan={shown.review ? 7 : 5}>
                            The system holds no stock at these locations. Use "Add found stock" if you find any.
                          </td>
                        </tr>
                      )}
                      {shown.lines.map((l, i) => {
                        const v = l.variance;
                        return (
                          <tr key={l.id}>
                            <td className="mono">{l.location.code}</td>
                            <td style={{ whiteSpace: 'normal' }}>
                              <div>
                                {l.item.name} {l.isExtra && <span className="tag">Found</span>}
                              </div>
                              <div className="mono muted">{l.item.sku}</div>
                            </td>
                            <td className="mono">{l.lot || '—'}</td>
                            <td>
                              <span className={'badge ' + statusBadge[l.status]}>{statusLabels[l.status]}</span>
                            </td>
                            {shown.review && <td className="num">{l.expectedQty ?? '—'}</td>}
                            <td className="num">
                              {canEdit ? (
                                <input
                                  className="field count-input"
                                  inputMode="numeric"
                                  data-count-idx={i}
                                  value={valueOf(l.id, l.countedQty)}
                                  onChange={(e) => setEdits((m) => ({ ...m, [l.id]: e.target.value }))}
                                  onKeyDown={(e) => nextOnEnter(e, i)}
                                />
                              ) : (
                                (l.countedQty ?? '—')
                              )}
                            </td>
                            {shown.review && (
                              <td
                                className={
                                  'num ' + (v === null || v === undefined || v === 0 ? '' : v > 0 ? 'variance-pos' : 'variance-neg')
                                }
                              >
                                {v === null || v === undefined ? '—' : v > 0 ? `+${v}` : v}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {canEdit && extra && (
                <div className="card" style={{ marginTop: 12 }}>
                  <div className="card-title">Add stock you found</div>
                  <div className="extra-row">
                    <input
                      className="field mono"
                      placeholder="SKU"
                      value={extra.sku}
                      onChange={(e) => setExtra({ ...extra, sku: e.target.value })}
                    />
                    <select
                      className="field mono"
                      value={extra.location}
                      onChange={(e) => setExtra({ ...extra, location: e.target.value })}
                    >
                      {shown.locations.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      className="field mono"
                      placeholder="Lot (if tracked)"
                      value={extra.lot}
                      maxLength={30}
                      onChange={(e) => setExtra({ ...extra, lot: e.target.value })}
                    />
                    <select
                      className="field"
                      value={extra.status}
                      onChange={(e) => setExtra({ ...extra, status: e.target.value as InvStatus })}
                    >
                      {statuses.map((s) => (
                        <option key={s} value={s}>
                          {statusLabels[s]}
                        </option>
                      ))}
                    </select>
                    <input
                      className="field"
                      inputMode="numeric"
                      placeholder="Qty"
                      value={extra.qty}
                      onChange={(e) => setExtra({ ...extra, qty: e.target.value })}
                    />
                    <button className="btn btn-primary" disabled={busy} onClick={addFound}>
                      Add
                    </button>
                  </div>
                  {Object.values(extraErrors).flat().map((m) => (
                    <p className="field-error" key={m}>
                      {m}
                    </p>
                  ))}
                </div>
              )}

              <div className="drawer-actions">
                {canEdit && (
                  <>
                    <button className="btn" disabled={busy || !dirty} onClick={saveProgress}>
                      Save progress
                    </button>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        setExtraErrors({});
                        setExtra(
                          extra
                            ? null
                            : { sku: '', location: shown.locations[0] ?? '', lot: '', status: 'AVAILABLE', qty: '' },
                        );
                      }}
                    >
                      Add found stock
                    </button>
                    <button className="btn btn-primary" disabled={busy || uncounted > 0} onClick={submitCount}>
                      {uncounted > 0
                        ? `Submit (${uncounted} ${uncounted === 1 ? 'line' : 'lines'} to count)`
                        : 'Submit count'}
                    </button>
                  </>
                )}

                {isSubmitted && canManage && (
                  <>
                    {pending === 'approve' ? (
                      <>
                        <select className="field" value={reasonCode} onChange={(e) => setReasonCode(e.target.value)}>
                          {reasons.length === 0 && <option value="COUNT_CORRECTION">Count correction</option>}
                          {reasons.map((r) => (
                            <option key={r.code} value={r.code}>
                              {r.description}
                            </option>
                          ))}
                        </select>
                        <button className="btn btn-primary" disabled={busy} onClick={approve}>
                          {busy ? 'Adjusting…' : 'Yes, apply the adjustments'}
                        </button>
                        <button className="btn" onClick={() => setPending(null)}>
                          Not yet
                        </button>
                      </>
                    ) : (
                      <>
                        <button className="btn btn-primary" disabled={busy} onClick={() => setPending('approve')}>
                          Approve and adjust stock
                        </button>
                        <button className="btn" disabled={busy} onClick={reopen}>
                          Send back for recount
                        </button>
                      </>
                    )}
                  </>
                )}

                {isSubmitted && !canManage && (
                  <span className="muted">Waiting for a supervisor to review this count.</span>
                )}

                {(isOpen || isSubmitted) &&
                  canManage &&
                  pending !== 'approve' &&
                  (pending === 'cancel' ? (
                    <>
                      <button className="btn" disabled={busy} onClick={cancelCount}>
                        Yes, cancel the count
                      </button>
                      <button className="btn" onClick={() => setPending(null)}>
                        Keep it
                      </button>
                    </>
                  ) : (
                    <button className="btn" onClick={() => setPending('cancel')}>
                      Cancel count
                    </button>
                  ))}

                {shown.status === 'COMPLETED' && (
                  <span className="muted">
                    Approved
                    {shown.completedAt ? ` ${new Date(shown.completedAt).toLocaleString()}` : ''}. The adjustments are
                    in Inventory → History under {shown.number}.
                  </span>
                )}
                {shown.status === 'CANCELLED' && <span className="muted">This count was cancelled. No stock was changed.</span>}
              </div>
            </div>
          )}
        </>
      )}

      {creating && (
        <CountDialog
          onClose={closeDialog}
          onSaved={(id, number, lines) => {
            setCreating(false);
            setTab('active');
            selectCount(id);
            setRefresh((n) => n + 1);
            setNotice({
              text: `${number} started with ${lines} ${lines === 1 ? 'line' : 'lines'} to count.`,
            });
          }}
        />
      )}
    </>
  );
}
