import { useState } from 'react';
import { Check } from 'lucide-react';

const initial = [
  { sku: 'WIDGET-001', name: 'Steel Widget, small', qty: 3, packed: 0, kg: 0.25 },
  { sku: 'MUG-WHT', name: 'Ceramic Mug, white', qty: 2, packed: 0, kg: 0.35 },
  { sku: 'LABEL-4X6', name: 'Thermal Label 4x6, roll', qty: 1, packed: 0, kg: 0.4 },
];

export function Packing() {
  const [items, setItems] = useState(initial);
  const [scan, setScan] = useState('');
  const [msg, setMsg] = useState('');
  const [closed, setClosed] = useState(false);

  const allPacked = items.every((i) => i.packed === i.qty);
  const weight = items.reduce((n, i) => n + i.packed * i.kg, 0);

  function onScan(value: string) {
    const code = value.trim().toUpperCase();
    const hit = items.find((i) => i.sku === code && i.packed < i.qty);
    if (!hit) {
      setMsg(`"${code}" is not on this order, or already fully packed.`);
    } else {
      setItems(items.map((i) => (i === hit ? { ...i, packed: i.packed + 1 } : i)));
      setMsg('');
    }
    setScan('');
  }

  return (
    <>
      <h1 className="page-title">Packing <span className="tag">Sample data</span></h1>
      <p className="page-sub">Order <span className="mono">SO-5002</span> · Pine &amp; Co · Station PACK-01</p>
      <input
        className="field scanbox"
        autoFocus
        placeholder="Scan an item barcode or type a SKU, then press Enter"
        value={scan}
        onChange={(e) => setScan(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onScan(scan)}
        disabled={closed}
      />
      {msg && <p className="field-error">{msg}</p>}
      <div className="split split-wide">
        <div className="card">
          <div className="card-title">Items to pack</div>
          {items.map((i) => (
            <div className={'check-line' + (i.packed === i.qty ? ' done' : '')} key={i.sku}>
              <span className="check-box">{i.packed === i.qty && <Check size={14} />}</span>
              <div className="grow">
                <div>{i.name}</div>
                <div className="mono muted">{i.sku}</div>
              </div>
              <strong className="mono">{i.packed} / {i.qty}</strong>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-title">Carton 1 of 1</div>
          <div className="kpi-label">Weight</div>
          <div className="kpi-value">{weight.toFixed(2)} kg</div>
          <p className="muted">{allPacked ? 'Everything is packed.' : 'Scan every item to enable closing.'}</p>
          {closed ? (
            <div className="notice">Carton closed. Label ready to print.</div>
          ) : (
            <button className="btn btn-primary btn-block" disabled={!allPacked} onClick={() => setClosed(true)}>
              Close carton
            </button>
          )}
        </div>
      </div>
    </>
  );
}
