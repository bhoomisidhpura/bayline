import { Progress } from '../components/Progress';

const waves = [
  { id: 'WAVE-17', orders: 12, picked: 62, total: 90 },
  { id: 'WAVE-18', orders: 8, picked: 0, total: 54 },
  { id: 'WAVE-16', orders: 15, picked: 120, total: 120 },
];

const zones = [
  { zone: 'Pick Area', lines: [
    { loc: 'P-01-1', sku: 'WIDGET-001', qty: 12, done: 12 },
    { loc: 'P-02-1', sku: 'MUG-WHT', qty: 6, done: 3 } ] },
  { zone: 'Reserve Storage', lines: [
    { loc: 'A-02-1', sku: 'WIDGET-002', qty: 20, done: 8 },
    { loc: 'B-01-1', sku: 'COFFEE-1KG', qty: 10, done: 0 } ] },
];

export function Picking() {
  return (
    <>
      <h1 className="page-title">Picking <span className="tag">Sample data</span></h1>
      <p className="page-sub">Wave progress and the pick lines behind it.</p>
      <div className="grid">
        {waves.map((w) => (
          <div className="card" key={w.id}>
            <div className="row-between"><strong className="mono">{w.id}</strong><span className="muted">{w.orders} orders</span></div>
            <div className="kpi-value">{w.picked}<span className="muted"> / {w.total}</span></div>
            <Progress value={w.picked} max={w.total} />
          </div>
        ))}
      </div>
      <h2 className="section-title">WAVE-17 pick lines</h2>
      {zones.map((z) => (
        <div className="table-card zone" key={z.zone}>
          <div className="zone-head">{z.zone}</div>
          <table className="data-table">
            <thead><tr><th>Location</th><th>SKU</th><th className="num">Picked</th><th>Progress</th></tr></thead>
            <tbody>
              {z.lines.map((l) => (
                <tr key={l.loc}>
                  <td className="mono">{l.loc}</td>
                  <td className="mono">{l.sku}</td>
                  <td className="num">{l.done} / {l.qty}</td>
                  <td style={{ width: 180 }}><Progress value={l.done} max={l.qty} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
