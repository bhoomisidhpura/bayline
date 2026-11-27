const columns = [
  { name: 'New', orders: [
    { no: 'SO-5008', cust: 'Acme Retail', lines: 4, due: 'Fri' },
    { no: 'SO-5009', cust: 'Blue Door Cafe', lines: 2, due: 'Mon' } ] },
  { name: 'Allocated', orders: [{ no: 'SO-5006', cust: 'Orbit Stores', lines: 6, due: 'Fri' }] },
  { name: 'Released', orders: [{ no: 'SO-5004', cust: 'Acme Retail', lines: 3, due: 'Today' }] },
  { name: 'Picking', orders: [
    { no: 'SO-5002', cust: 'Pine & Co', lines: 5, due: 'Today' },
    { no: 'SO-5003', cust: 'Orbit Stores', lines: 1, due: 'Today' } ] },
  { name: 'Packed', orders: [{ no: 'SO-4998', cust: 'Blue Door Cafe', lines: 2, due: 'Today' }] },
  { name: 'Shipped', orders: [{ no: 'SO-4990', cust: 'Pine & Co', lines: 7, due: 'Yesterday' }] },
];

export function Orders() {
  return (
    <>
      <h1 className="page-title">Orders <span className="tag">Sample data</span></h1>
      <p className="page-sub">Every customer order, by stage.</p>
      <div className="kanban">
        {columns.map((c) => (
          <div className="kcol" key={c.name}>
            <div className="kcol-head"><span>{c.name}</span><span className="tag">{c.orders.length}</span></div>
            {c.orders.map((o) => (
              <div className="kcard" key={o.no}>
                <strong className="mono">{o.no}</strong>
                <div>{o.cust}</div>
                <div className="muted">{o.lines} lines · due {o.due}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
