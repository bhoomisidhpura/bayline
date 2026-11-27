import { useState } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';

const initial = [
  { id: 'T-301', sku: 'BOLT-M8-50', name: 'Hex Bolt M8 x 50 mm', qty: 400, from: 'RCV-DOCK-01', to: 'A-02-2' },
  { id: 'T-302', sku: 'WIDGET-001', name: 'Steel Widget, small', qty: 72, from: 'RCV-DOCK-01', to: 'A-01-1' },
  { id: 'T-303', sku: 'MUG-WHT', name: 'Ceramic Mug, white', qty: 96, from: 'RCV-DOCK-02', to: 'A-03-2' },
  { id: 'T-304', sku: 'LABEL-4X6', name: 'Thermal Label 4x6, roll', qty: 150, from: 'RCV-DOCK-02', to: 'B-02-1' },
];

export function Putaway() {
  const [tasks, setTasks] = useState(initial);
  const done = initial.length - tasks.length;

  return (
    <>
      <h1 className="page-title">Putaway <span className="tag">Sample data</span></h1>
      <p className="page-sub">Move received stock from the dock to its directed location.</p>
      <div className="grid">
        <div className="card"><div className="kpi-label">Open tasks</div><div className="kpi-value">{tasks.length}</div></div>
        <div className="card"><div className="kpi-label">Completed this session</div><div className="kpi-value">{done}</div></div>
      </div>
      {tasks.length === 0 && <div className="notice">All putaway tasks are done.</div>}
      <div className="cards">
        {tasks.map((t) => (
          <div className="card task" key={t.id}>
            <div className="row-between"><span className="mono muted">{t.id}</span><span className="tag">{t.qty} units</span></div>
            <div className="task-title">{t.name}</div>
            <div className="mono muted">{t.sku}</div>
            <div className="route">
              <span className="chip">{t.from}</span><ArrowRight size={14} />
              <span className="chip chip-blue"><MapPin size={12} /> {t.to}</span>
            </div>
            <button className="btn btn-primary btn-block" onClick={() => setTasks(tasks.filter((x) => x.id !== t.id))}>
              Confirm putaway
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
