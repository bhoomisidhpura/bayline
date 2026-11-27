import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { ItemForm } from '../components/ItemForm';
import type { ItemRow } from '../itemTypes';

type Result = { data: ItemRow[]; total: number; page: number; pageSize: number };

const PAGE_SIZE = 15;

export function Items() {
  const { can } = useAuth();
  const canWrite = can('items:write');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<ItemRow | 'new' | null>(null);

  const closeForm = useCallback(() => setEditing(null), []);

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
    if (status) params.set('status', status);

    apiFetch(`/api/items?${params}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((data) => {
        if (!cancelled) {
          setResult(data);
          setError(false);
        }
      })
      .catch(() => !cancelled && setError(true));

    return () => {
      cancelled = true;
    };
  }, [search, status, page, refresh]);

  const total = result?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const cols = canWrite ? 8 : 7;

  return (
    <>
      <h1 className="page-title">Items</h1>
      <p className="page-sub">Every product you store, with its units, pack sizes and barcodes.</p>

      <div className="toolbar">
        <input
          className="field"
          placeholder="Search by SKU, name or barcode…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select
          className="field"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <div className="spacer" />
        {canWrite && (
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            <Plus size={14} /> New item
          </button>
        )}
      </div>

      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Name</th>
                <th>Units</th>
                <th>Tracking</th>
                <th>Barcodes</th>
                <th>Status</th>
                {canWrite && <th></th>}
              </tr>
            </thead>
            <tbody>
              {error && (
                <tr>
                  <td className="empty" colSpan={cols}>
                    Could not load items. Is the API running?
                  </td>
                </tr>
              )}
              {!error && result && result.data.length === 0 && (
                <tr>
                  <td className="empty" colSpan={cols}>
                    No items match your filters.
                  </td>
                </tr>
              )}
              {!error &&
                result?.data.map((i) => (
                  <tr key={i.id}>
                    <td className="mono">{i.sku}</td>
                    <td>{i.name}</td>
                    <td className="mono">
                      {[i.baseUom, ...i.uoms.map((u) => `${u.code}×${u.quantity}`)].join(' · ')}
                    </td>
                    <td>
                      {i.isLotTracked && <span className="tag">Lot</span>}
                      {i.isSerialTracked && <span className="tag">Serial</span>}
                      {!i.isLotTracked && !i.isSerialTracked && '—'}
                    </td>
                    <td className="mono">
                      {i.barcodes.length === 0
                        ? '—'
                        : i.barcodes[0].barcode +
                          (i.barcodes.length > 1 ? `  +${i.barcodes.length - 1}` : '')}
                    </td>
                    <td>
                      <span className={i.isActive ? 'badge ok' : 'badge bad'}>
                        {i.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {canWrite && (
                      <td>
                        <button className="btn btn-sm" onClick={() => setEditing(i)}>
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

      {editing && (
        <ItemForm
          key={editing === 'new' ? 'new' : editing.id}
          item={editing === 'new' ? null : editing}
          onClose={closeForm}
          onSaved={() => {
            setEditing(null);
            setRefresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}