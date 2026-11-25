import { useEffect, useState } from 'react';

type Health = { status: string; database: string; time: string };

const kpis = [
  { label: 'Open receipts', value: '—' },
  { label: 'Orders to ship', value: '—' },
  { label: 'Active tasks', value: '—' },
  { label: 'Inventory accuracy', value: '—' },
];

export function Dashboard() {
  const [health, setHealth] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setFailed(true));
  }, []);

  let badge = <span className="badge warn">Checking…</span>;
  if (failed) badge = <span className="badge bad">API unreachable</span>;
  else if (health?.status === 'ok')
    badge = <span className="badge ok">API connected · database up</span>;
  else if (health) badge = <span className="badge warn">API up · database down</span>;

  return (
    <>
      <h1 className="page-title">Dashboard</h1>
      <p className="page-sub">Warehouse activity at a glance.</p>

      <div className="grid">
        {kpis.map((k) => (
          <div className="card" key={k.label}>
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-title">System status</div>
        {badge}
      </div>
    </>
  );
}