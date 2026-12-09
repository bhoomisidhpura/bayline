import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { Progress } from '../components/Progress';
import { ReceiveForm } from '../components/ReceiveForm';
import type { Paged } from '../inventoryTypes';
import { dueLabel, poStatusBadge, poStatusLabels } from '../receivingTypes';
import type { PoDetail, PoSummary } from '../receivingTypes';

export function Receiving() {
  const { can } = useAuth();
  const canReceive = can('receiving:receive');

  const [filter, setFilter] = useState('active');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [list, setList] = useState<Paged<PoSummary> | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PoDetail | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [receiving, setReceiving] = useState(false);
  const [notice, setNotice] = useState('');

  const closeForm = useCallback(() => setReceiving(false), []);

  // Wait briefly after typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ pageSize: '50' });
    if (search) params.set('search', search);
    if (filter) params.set('status', filter);

    apiFetch(`/api/receiving/orders?${params}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((data: Paged<PoSummary>) => {
        if (cancelled) return;
        setList(data);
        setError(false);
        setSelectedId((cur) => cur ?? data.data[0]?.id ?? null);
      })
      .catch(() => !cancelled && setError(true));

    return () => {
      cancelled = true;
    };
  }, [search, filter, refresh]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    apiFetch(`/api/receiving/orders/${selectedId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((d: PoDetail) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setDetail(null));
    return () => {
      cancelled = true;
    };
  }, [selectedId, refresh]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const shown = detail && detail.id === selectedId ? detail : null;
  const ordered = shown?.lines.reduce((n, l) => n + l.orderedQty, 0) ?? 0;
  const received = shown?.lines.reduce((n, l) => n + l.receivedQty, 0) ?? 0;
  const canShowReceive =
    canReceive && !!shown && (shown.status === 'OPEN' || shown.status === 'PARTIAL') && received < ordered;

  return (
    <>
      <h1 className="page-title">Receiving</h1>
      <p className="page-sub">Inbound purchase orders and what has arrived against them.</p>

      {notice && <div className="notice">{notice}</div>}

      <div className="split">
        <div className="stack">
          <input
            className="field"
            placeholder="Search PO or supplier…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <select className="field" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="active">Open orders</option>
            <option value="RECEIVED">Received</option>
            <option value="">All orders</option>
          </select>

          {error && <div className="muted">Could not load orders. Is the API running?</div>}
          {!error && list && list.data.length === 0 && <div className="muted">No orders match.</div>}

          {list?.data.map((p) => (
            <button
              key={p.id}
              className={'list-item' + (p.id === selectedId ? ' active' : '')}
              onClick={() => setSelectedId(p.id)}
            >
              <div className="row-between">
                <strong className="mono">{p.number}</strong>
                <span className={'badge ' + poStatusBadge[p.status]}>{poStatusLabels[p.status]}</span>
              </div>
              <div>{p.supplier.name}</div>
              <div className="muted">
                Due {dueLabel(p.expectedDate)} · {p.lineCount} {p.lineCount === 1 ? 'line' : 'lines'}
              </div>
              <div style={{ marginTop: 8 }}>
                <Progress value={p.received} max={p.ordered} />
              </div>
            </button>
          ))}
        </div>

        <div className="stack">
          {!shown && <div className="card muted">{selectedId ? 'Loading…' : 'Select an order.'}</div>}

          {shown && (
            <>
              <div className="card">
                <div className="row-between">
                  <div>
                    <div className="card-title">
                      {shown.number} · {shown.supplier.name}
                    </div>
                    <div className="muted">
                      Due {dueLabel(shown.expectedDate)} ·{' '}
                      <span className={'badge ' + poStatusBadge[shown.status]}>
                        {poStatusLabels[shown.status]}
                      </span>
                    </div>
                  </div>
                  {canShowReceive && (
                    <button className="btn btn-primary" onClick={() => setReceiving(true)}>
                      Receive items
                    </button>
                  )}
                </div>
                <div style={{ margin: '14px 0 6px' }} className="muted">
                  {received} of {ordered} units received
                </div>
                <Progress value={received} max={ordered} />

                <table className="data-table" style={{ marginTop: 14 }}>
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Item</th>
                      <th className="num">Received</th>
                      <th>Progress</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.lines.map((l) => (
                      <tr key={l.id}>
                        <td className="mono">{l.item.sku}</td>
                        <td>
                          {l.item.name}{' '}
                          {l.item.isLotTracked && <span className="tag">Lot</span>}
                          {l.item.isSerialTracked && <span className="tag">Serial</span>}
                        </td>
                        <td className="num">
                          {l.receivedQty} / {l.orderedQty}
                        </td>
                        <td style={{ width: 180 }}>
                          <Progress value={l.receivedQty} max={l.orderedQty} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h2 className="section-title">Receipts</h2>
              <div className="table-card">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>SKU</th>
                      <th>Lot</th>
                      <th className="num">Qty</th>
                      <th>Dock</th>
                      <th>By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.receipts.length === 0 && (
                      <tr>
                        <td className="empty" colSpan={6}>
                          Nothing received yet.
                        </td>
                      </tr>
                    )}
                    {shown.receipts.map((r) => (
                      <tr key={r.id}>
                        <td>{new Date(r.createdAt).toLocaleString()}</td>
                        <td className="mono">{r.item.sku}</td>
                        <td className="mono">{r.lot || '—'}</td>
                        <td className="num">{r.quantity}</td>
                        <td className="mono">{r.toLocation?.code ?? '—'}</td>
                        <td>
                          {r.user.firstName} {r.user.lastName}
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

      {receiving && shown && (
        <ReceiveForm
          key={shown.id}
          po={shown}
          onClose={closeForm}
          onSaved={(message) => {
            setReceiving(false);
            setRefresh((n) => n + 1);
            setNotice(message);
          }}
        />
      )}
    </>
  );
}
