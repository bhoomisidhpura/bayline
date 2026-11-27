const doors = [
  { door: 'SHIP-DOCK-01', carrier: 'Northline Freight', state: 'Loading', cls: 'ok', pallets: 6 },
  { door: 'SHIP-DOCK-02', carrier: 'Swift Parcel', state: 'Arriving 3:30 PM', cls: 'warn', pallets: 0 },
  { door: 'SHIP-DOCK-03', carrier: '—', state: 'Empty', cls: '', pallets: 0 },
  { door: 'SHIP-DOCK-04', carrier: 'Harbor Express', state: 'Departed', cls: '', pallets: 9 },
];

const shipments = [
  { no: 'SH-801', carrier: 'Northline Freight', orders: 4, cartons: 18, status: 'Loading' },
  { no: 'SH-802', carrier: 'Swift Parcel', orders: 7, cartons: 31, status: 'Ready' },
  { no: 'SH-799', carrier: 'Harbor Express', orders: 3, cartons: 12, status: 'Shipped' },
];

export function Shipping() {
  return (
    <>
      <h1 className="page-title">Shipping <span className="tag">Sample data</span></h1>
      <p className="page-sub">What is at each dock door, and what is leaving today.</p>
      <div className="doors">
        {doors.map((d) => (
          <div className={'card door' + (d.cls ? ' door-' + d.cls : '')} key={d.door}>
            <div className="mono muted">{d.door}</div>
            <div className="task-title">{d.state}</div>
            <div>{d.carrier}</div>
            <div className="muted">{d.pallets} pallets</div>
          </div>
        ))}
      </div>
      <h2 className="section-title">Today's shipments</h2>
      <div className="table-card">
        <table className="data-table">
          <thead><tr><th>Shipment</th><th>Carrier</th><th className="num">Orders</th><th className="num">Cartons</th><th>Status</th></tr></thead>
          <tbody>
            {shipments.map((s) => (
              <tr key={s.no}>
                <td className="mono">{s.no}</td>
                <td>{s.carrier}</td>
                <td className="num">{s.orders}</td>
                <td className="num">{s.cartons}</td>
                <td><span className={'badge ' + (s.status === 'Shipped' ? 'ok' : 'warn')}>{s.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
