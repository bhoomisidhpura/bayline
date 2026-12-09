import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { InventoryForm } from '../components/InventoryForm';
import { movementLabels, statusBadge, statusLabels } from '../inventoryTypes';
import type { BalanceRow, InvStatus, MovementRow, Mode, Paged, Prefill } from '../inventoryTypes';

const PAGE_SIZE = 15;

type Tab = 'stock' | 'history';
type Notice = { text: string; bad?: boolean };

function where(code?: string, status?: InvStatus | null) {
  if (!code) return '—';
  return status ? `${code} · ${statusLabels[status]}` : code;
}

export function Inventory() {
  const { can } = useAuth();
  const canWrite = can('inventory:write');
  const canAudit = can('inventory:audit');

  const [tab, setTab] = useState<Tab>('stock');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [stock, setStock] = useState<Paged<BalanceRow> | null>(null);
  const [history, setHistory] = useState<Paged<MovementRow> | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState<Prefill | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [checking, setChecking] = useState(false);

  const closeForm = useCallback(() => setForm(null), []);

  // Wait briefly after typing before searching.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (search) params.set('search', search);
    if (tab === 'stock' && status) params.set('status', status);

    const path = tab === 'stock' ? 'balances' : 'movements';
    apiFetch(`/api/inventory/${path}?${params}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((data) => {
        if (cancelled) return;
        if (tab === 'stock') setStock(data);
        else setHistory(data);
        setError(false);
      })
      .catch(() => !cancelled && setError(true));

    return () => {
      cancelled = true;
    };
  }, [tab, search, status, page, refresh]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  async function checkLedger() {
    setChecking(true);
    try {
      const res = await apiFetch('/api/inventory/reconcile');
      if (!res.ok) throw new Error('failed');
      const r = await res.json();
      setNotice(
        r.ok
          ? { text: `Ledger check passed: all ${r.checked} balances match the movement history.` }
          : { text: `Ledger check found ${r.mismatchCount} mismatch(es).`, bad: true },
      );
    } catch {
      setNotice({ text: 'Could not run the ledger check.', bad: true });
    } finally {
      setChecking(false);
    }
  }

  function openForm(mode: Mode, row?: BalanceRow) {
    setForm({
      mode,
      sku: row?.item.sku,
      locationCode: row?.location.code,
      lot: row?.lot,
      status: row?.status,
    });
  }

  function switchTab(next: Tab) {
    setTab(next);
    setPage(1);
    setError(false);
  }

  const current = tab === 'stock' ? stock : history;
  const total = current?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const cols = tab === 'stock' ? (canWrite ? 7 : 6) : 8;

  return (
    <>
      <h1 className="page-title">Inventory</h1>
      <p className="page-sub">What is in the warehouse, where it is, and how it got there.</p>

      {notice && <div className={'notice' + (notice.bad ? ' bad' : '')}>{notice.text}</div>}

      <div className="tabs">
        <button className={'tab' + (tab === 'stock' ? ' active' : '')} onClick={() => switchTab('stock')}>
          Stock
        </button>
        <button
          className={'tab' + (tab === 'history' ? ' active' : '')}
          onClick={() => switchTab('history')}
        >
          History
        </button>
      </div>

      <div className="toolbar">
        <input
          className="field"
          placeholder={
            tab === 'stock' ? 'Search SKU, item, location or lot…' : 'Search SKU, item or location…'
          }
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        {tab === 'stock' && (
          <select
            className="field"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {(Object.keys(statusLabels) as InvStatus[]).map((s) => (
              <option key={s} value={s}>
                {statusLabels[s]}
              </option>
            ))}
          </select>
        )}
        <div className="spacer" />
        {canAudit && (
          <button className="btn btn-icon" onClick={checkLedger} disabled={checking}>
            <ShieldCheck size={14} /> {checking ? 'Checking…' : 'Check ledger'}
          </button>
        )}
        {canWrite && (
          <>
            <button className="btn" onClick={() => openForm('move')}>
              Move
            </button>
            <button className="btn" onClick={() => openForm('status')}>
              Change status
            </button>
            <button className="btn btn-primary" onClick={() => openForm('adjust')}>
              Adjust stock
            </button>
          </>
        )}
      </div>

      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              {tab === 'stock' ? (
                <tr>
                  <th>SKU</th>
                  <th>Item</th>
                  <th>Location</th>
                  <th>Lot</th>
                  <th>Status</th>
                  <th className="num">Quantity</th>
                  {canWrite && <th></th>}
                </tr>
              ) : (
                <tr>
                  <th>When</th>
                  <th>Type</th>
                  <th>SKU</th>
                  <th className="num">Qty</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Reason</th>
                  <th>By</th>
                </tr>
              )}
            </thead>
            <tbody>
              {error && (
                <tr>
                  <td className="empty" colSpan={cols}>
                    Could not load inventory. Is the API running?
                  </td>
                </tr>
              )}
              {!error && current && current.data.length === 0 && (
                <tr>
                  <td className="empty" colSpan={cols}>
                    {tab === 'stock' ? 'No stock matches your filters.' : 'No movements match your search.'}
                  </td>
                </tr>
              )}

              {!error &&
                tab === 'stock' &&
                stock?.data.map((b) => (
                  <tr key={b.id}>
                    <td className="mono">{b.item.sku}</td>
                    <td>{b.item.name}</td>
                    <td className="mono">{b.location.code}</td>
                    <td className="mono">{b.lot || '—'}</td>
                    <td>
                      <span className={'badge ' + statusBadge[b.status]}>{statusLabels[b.status]}</span>
                    </td>
                    <td className="num">
                      {b.quantity.toLocaleString()} <span className="muted">{b.item.baseUom}</span>
                    </td>
                    {canWrite && (
                      <td>
                        <button className="btn btn-sm" onClick={() => openForm('adjust', b)}>
                          Adjust
                        </button>{' '}
                        <button className="btn btn-sm" onClick={() => openForm('move', b)}>
                          Move
                        </button>{' '}
                        <button className="btn btn-sm" onClick={() => openForm('status', b)}>
                          Status
                        </button>
                      </td>
                    )}
                  </tr>
                ))}

              {!error &&
                tab === 'history' &&
                history?.data.map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.createdAt).toLocaleString()}</td>
                    <td>{movementLabels[m.type] ?? m.type}</td>
                    <td className="mono">
                      {m.item.sku}
                      {m.lot ? ` · ${m.lot}` : ''}
                    </td>
                    <td className="num">{m.quantity.toLocaleString()}</td>
                    <td>{where(m.fromLocation?.code, m.fromStatus)}</td>
                    <td>{where(m.toLocation?.code, m.toStatus)}</td>
                    <td>{m.reasonCode ?? m.reference ?? '—'}</td>
                    <td>
                      {m.user.firstName} {m.user.lastName}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="pager">
          <span>
            {from}–{to} of {total}
          </span>
          <div className="pager-buttons">
            <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button className="btn" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        </div>
      </div>

      {form && (
        <InventoryForm
          key={`${form.mode}-${form.sku ?? ''}-${form.locationCode ?? ''}-${form.lot ?? ''}`}
          prefill={form}
          onClose={closeForm}
          onSaved={(message) => {
            setForm(null);
            setRefresh((n) => n + 1);
            setNotice({ text: message });
          }}
        />
      )}
    </>
  );
}