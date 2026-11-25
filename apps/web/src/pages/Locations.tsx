import { useEffect, useState } from 'react';

type Zone = { code: string; name: string };
type Location = {
  id: string;
  code: string;
  type: string;
  zone: Zone;
  aisle: string | null;
  bay: string | null;
  level: string | null;
  isActive: boolean;
};
type Result = { data: Location[]; total: number; page: number; pageSize: number };

const PAGE_SIZE = 15;

const typeLabels: Record<string, string> = {
  RECEIVING_DOCK: 'Receiving dock',
  RESERVE: 'Reserve',
  PICK_FACE: 'Pick face',
  PACK_STATION: 'Pack station',
  SHIPPING_DOCK: 'Shipping dock',
  QUARANTINE: 'Quarantine',
};

export function Locations() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [zone, setZone] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch('/api/locations/zones')
      .then((r) => r.json())
      .then(setZones)
      .catch(() => setError(true));
  }, []);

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
    if (zone) params.set('zone', zone);
    if (type) params.set('type', type);

    fetch(`/api/locations?${params}`)
      .then((r) => r.json())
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
  }, [search, zone, type, page]);

  const total = result?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  return (
    <>
      <h1 className="page-title">Locations</h1>
      <p className="page-sub">Every storage, dock and station location in this warehouse.</p>

      <div className="toolbar">
        <input
          className="field"
          placeholder="Search by location code…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select
          className="field"
          value={zone}
          onChange={(e) => {
            setZone(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All zones</option>
          {zones.map((z) => (
            <option key={z.code} value={z.code}>
              {z.code} · {z.name}
            </option>
          ))}
        </select>
        <select
          className="field"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All types</option>
          {Object.entries(typeLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Zone</th>
                <th>Type</th>
                <th>Aisle</th>
                <th>Bay</th>
                <th>Level</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {error && (
                <tr>
                  <td className="empty" colSpan={7}>
                    Could not load locations. Is the API running?
                  </td>
                </tr>
              )}
              {!error && result && result.data.length === 0 && (
                <tr>
                  <td className="empty" colSpan={7}>
                    No locations match your filters.
                  </td>
                </tr>
              )}
              {!error &&
                result?.data.map((l) => (
                  <tr key={l.id}>
                    <td className="mono">{l.code}</td>
                    <td>{l.zone.name}</td>
                    <td>{typeLabels[l.type] ?? l.type}</td>
                    <td>{l.aisle ?? '—'}</td>
                    <td>{l.bay ?? '—'}</td>
                    <td>{l.level ?? '—'}</td>
                    <td>
                      <span className={l.isActive ? 'badge ok' : 'badge bad'}>
                        {l.isActive ? 'Active' : 'Inactive'}
                      </span>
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
    </>
  );
}