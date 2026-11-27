import { useState } from 'react';
import { Progress } from '../components/Progress';

const pos = [
  { id: 'PO-1042', supplier: 'Northwind Supply', due: 'Today', lines: [
    { sku: 'WIDGET-001', name: 'Steel Widget, small', ordered: 120, received: 72 },
    { sku: 'BOLT-M8-50', name: 'Hex Bolt M8 x 50 mm', ordered: 400, received: 400 },
    { sku: 'MUG-WHT', name: 'Ceramic Mug, white', ordered: 96, received: 0 },
  ] },
  { id: 'PO-1043', supplier: 'Harbor Goods', due: 'Today', lines: [
    { sku: 'COFFEE-1KG', name: 'Coffee Beans 1 kg', ordered: 60, received: 0 },
    { sku: 'PROTEIN-2LB', name: 'Protein Powder 2 lb', ordered: 48, received: 0 },
  ] },
  { id: 'PO-1044', supplier: 'Metro Electronics', due: 'Tomorrow', lines: [
    { sku: 'CABLE-USBC-1M', name: 'USB-C Cable 1 m', ordered: 200, received: 0 },
  ] },
];

const sum = (a: { ordered: number; received: number }[], k: 'ordered' | 'received') =>
  a.reduce((n, l) => n + l[k], 0);

function state(r: number, o: number) {
  if (r === 0) return { label: 'Expected', cls: 'warn' };
  return r >= o ? { label: 'Complete', cls: 'ok' } : { label: 'Receiving', cls: 'ok' };
}

export function Receiving() {
  const [sel, setSel] = useState(pos[0].id);
  const po = pos.find((p) => p.id === sel)!;

  return (
    <>
      <h1 className="page-title">Receiving <span className="tag">Sample data</span></h1>
      <p className="page-sub">Inbound purchase orders and what has arrived against them.</p>
      <div className="split">
        <div className="stack">
          {pos.map((p) => {
            const s = state(sum(p.lines, 'received'), sum(p.lines, 'ordered'));
            return (
              <button key={p.id} className={'list-item' + (p.id === sel ? ' active' : '')} onClick={() => setSel(p.id)}>
                <div className="row-between">
                  <strong className="mono">{p.id}</strong>
                  <span className={'badge ' + s.cls}>{s.label}</span>
                </div>
                <div>{p.supplier}</div>
                <div className="muted">Due {p.due} · {p.lines.length} lines</div>
              </button>
            );
          })}
        </div>
        <div className="card">
          <div className="row-between">
            <div>
              <div className="card-title">{po.id} · {po.supplier}</div>
              <div className="muted">Due {po.due}</div>
            </div>
            <button className="btn btn-primary">Receive items</button>
          </div>
          <table className="data-table">
            <thead><tr><th>SKU</th><th>Item</th><th className="num">Received</th><th>Progress</th></tr></thead>
            <tbody>
              {po.lines.map((l) => (
                <tr key={l.sku}>
                  <td className="mono">{l.sku}</td>
                  <td>{l.name}</td>
                  <td className="num">{l.received} / {l.ordered}</td>
                  <td style={{ width: 180 }}><Progress value={l.received} max={l.ordered} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
