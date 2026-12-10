import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import type { ActivityRow, DashboardData } from '../dashboardTypes';
import { movementLabels } from '../inventoryTypes';

const pipeline = ['NEW', 'ALLOCATED', 'RELEASED', 'PICKING', 'PICKED', 'PACKED', 'SHIPPED'] as const;
const pipelineLabels: Record<string, string> = {
  NEW: 'New',
  ALLOCATED: 'Allocated',
  RELEASED: 'Released',
  PICKING: 'Picking',
  PICKED: 'Picked',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
};

const stockParts = [
  { key: 'AVAILABLE', label: 'Available', color: 'var(--success)' },
  { key: 'HOLD', label: 'On hold', color: 'var(--warning)' },
  { key: 'DAMAGED', label: 'Damaged', color: 'var(--danger)' },
  { key: 'QUARANTINE', label: 'Quarantine', color: 'var(--muted)' },
];

const nf = new Intl.NumberFormat();
const n = (v: number) => nf.format(v);

type Attention = { tone: 'bad' | 'warn' | 'info'; text: string; to: string };

function attention(d: DashboardData): Attention[] {
  const items: Attention[] = [];
  const { orders, putaway, shipping } = d.flow;
  const held = d.stock.byStatus.HOLD + d.stock.byStatus.DAMAGED + d.stock.byStatus.QUARANTINE;

  if (orders.late > 0) {
    items.push({
      tone: 'bad',
      text: `${orders.late} ${orders.late === 1 ? 'order is' : 'orders are'} past the due date`,
      to: '/orders',
    });
  }
  if (orders.short > 0) {
    items.push({
      tone: 'warn',
      text: `${orders.short} ${orders.short === 1 ? 'order is' : 'orders are'} short on stock`,
      to: '/orders',
    });
  }
  if (putaway.waitingUnits > 0) {
    items.push({
      tone: 'warn',
      text: `${n(putaway.waitingUnits)} units are waiting on the docks without a putaway task`,
      to: '/putaway',
    });
  }
  if (held > 0) {
    items.push({
      tone: 'info',
      text: `${n(held)} units are on hold, damaged or in quarantine`,
      to: '/inventory',
    });
  }
  if (shipping.readyOrders > 0) {
    items.push({
      tone: 'info',
      text: `${shipping.readyOrders} packed ${shipping.readyOrders === 1 ? 'order is' : 'orders are'} ready to ship`,
      to: '/shipping',
    });
  }
  return items;
}

function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString();
}

function describe(a: ActivityRow): string {
  const from = a.fromLocation?.code;
  const to = a.toLocation?.code;
  const path = from && to ? `${from} → ${to}` : to ? `into ${to}` : from ? `out of ${from}` : '';
  return `${n(a.quantity)} × ${a.item.sku} ${path}`.trim();
}

export function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch('/api/dashboard')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))))
      .then((d: DashboardData) => {
        if (cancelled) return;
        setData(d);
        setError(false);
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  // Quietly refresh every 30 seconds while the tab is visible.
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) setRefresh((x) => x + 1);
    }, 30000);
    return () => clearInterval(t);
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const d = data;
  const tiles = d
    ? [
        {
          to: '/receiving',
          label: 'Receiving',
          value: d.flow.receiving.openOrders,
          unit: 'open purchase orders',
          sub: `${n(d.flow.receiving.unitsExpected)} units expected`,
        },
        {
          to: '/putaway',
          label: 'Putaway',
          value: d.flow.putaway.openTasks,
          unit: 'open tasks',
          sub: `${n(d.flow.putaway.waitingUnits)} units waiting`,
        },
        {
          to: '/orders',
          label: 'Orders',
          value: d.flow.orders.active,
          unit: 'active orders',
          sub: `${d.flow.orders.byStatus.NEW ?? 0} new`,
        },
        {
          to: '/picking',
          label: 'Picking',
          value: d.flow.picking.openTasks,
          unit: 'open tasks',
          sub: `${n(d.flow.picking.openUnits)} units to pick`,
        },
        {
          to: '/packing',
          label: 'Packing',
          value: d.flow.packing.waiting,
          unit: 'orders to pack',
          sub: 'fully picked',
        },
        {
          to: '/shipping',
          label: 'Shipping',
          value: d.flow.shipping.readyOrders,
          unit: 'ready to ship',
          sub: `${d.flow.shipping.openShipments} open shipments`,
        },
      ]
    : [];

  const orderTotal = d ? pipeline.reduce((s, k) => s + (d.flow.orders.byStatus[k] ?? 0), 0) : 0;
  const stockTotal = d?.stock.onHand ?? 0;
  const free = d ? Math.max(0, d.stock.byStatus.AVAILABLE - d.stock.reserved) : 0;
  const items = d ? attention(d) : [];

  return (
    <>
      <div className="row-between">
        <div>
          <h1 className="page-title">
            {greeting}
            {user?.firstName ? `, ${user.firstName}` : ''}
          </h1>
          <p className="page-sub">Where everything stands right now.</p>
        </div>
        <div className="row-between" style={{ gap: 10 }}>
          {d && (
            <span className="muted">Updated {new Date(d.generatedAt).toLocaleTimeString()}</span>
          )}
          <button className="btn btn-icon" onClick={() => setRefresh((x) => x + 1)} disabled={loading}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {error && <div className="notice bad">Could not load the dashboard. Is the API running?</div>}
      {!d && !error && <div className="card muted">Loading…</div>}

      {d && (
        <>
          <div className="flow">
            {tiles.map((t) => (
              <Link key={t.to} to={t.to} className="flow-tile">
                <div className="flow-label">
                  <span>{t.label}</span>
                  <ArrowRight size={14} />
                </div>
                <div className="flow-num">{n(t.value)}</div>
                <div className="muted">{t.unit}</div>
                <div className="muted">{t.sub}</div>
              </Link>
            ))}
          </div>

          <div className="dash-cols">
            <div className="card">
              <div className="card-title">Needs attention</div>
              {items.length === 0 && <p className="muted">Nothing needs attention right now.</p>}
              {items.map((a) => (
                <Link key={a.text} to={a.to} className={'attn attn-' + a.tone}>
                  <span>{a.text}</span>
                  <ArrowRight size={14} />
                </Link>
              ))}
            </div>

            <div className="card">
              <div className="card-title">Stock health</div>
              <div className="mini-grid">
                <div>
                  <div className="kpi-label">On hand</div>
                  <div className="kpi-value">{n(d.stock.onHand)}</div>
                </div>
                <div>
                  <div className="kpi-label">Reserved</div>
                  <div className="kpi-value">{n(d.stock.reserved)}</div>
                </div>
                <div>
                  <div className="kpi-label">Free</div>
                  <div className="kpi-value">{n(free)}</div>
                </div>
                <div>
                  <div className="kpi-label">SKUs</div>
                  <div className="kpi-value">{d.stock.skus}</div>
                </div>
              </div>
              {stockTotal === 0 ? (
                <p className="muted">No stock in the warehouse yet.</p>
              ) : (
                <>
                  <div className="stackbar">
                    {stockParts.map((p) => {
                      const v = d.stock.byStatus[p.key] ?? 0;
                      return v > 0 ? (
                        <div
                          key={p.key}
                          style={{ flex: v, background: p.color }}
                          title={`${p.label}: ${n(v)}`}
                        />
                      ) : null;
                    })}
                  </div>
                  <div className="legend">
                    {stockParts.map((p) => (
                      <span key={p.key}>
                        <i className="swatch" style={{ background: p.color }} />
                        {p.label} <strong>{n(d.stock.byStatus[p.key] ?? 0)}</strong>
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-title">Orders by stage</div>
            {orderTotal === 0 ? (
              <p className="muted">No orders yet.</p>
            ) : (
              <div className="stackbar">
                {pipeline.map((k) => {
                  const v = d.flow.orders.byStatus[k] ?? 0;
                  return v > 0 ? (
                    <div
                      key={k}
                      className={'seg seg-' + k}
                      style={{ flex: v }}
                      title={`${pipelineLabels[k]}: ${v}`}
                    />
                  ) : null;
                })}
              </div>
            )}
            <div className="legend">
              {pipeline.map((k) => (
                <span key={k}>
                  <i className={'swatch seg-' + k} />
                  {pipelineLabels[k]} <strong>{d.flow.orders.byStatus[k] ?? 0}</strong>
                </span>
              ))}
            </div>
          </div>

          <div className="dash-cols dash-cols-even">
            <div className="card">
              <div className="card-title">Today</div>
              <div className="mini-grid">
                <div>
                  <div className="kpi-label">Units received</div>
                  <div className="kpi-value">{n(d.today.receivedUnits)}</div>
                </div>
                <div>
                  <div className="kpi-label">Units shipped</div>
                  <div className="kpi-value">{n(d.today.shippedUnits)}</div>
                </div>
                <div>
                  <div className="kpi-label">Shipments sent</div>
                  <div className="kpi-value">{d.today.shipmentsShipped}</div>
                </div>
                <div>
                  <div className="kpi-label">Tasks done</div>
                  <div className="kpi-value">{d.today.tasksDone}</div>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="row-between">
                <div className="card-title">Recent activity</div>
                <Link to="/inventory" className="link-btn">
                  See all
                </Link>
              </div>
              {d.activity.length === 0 && <p className="muted">Nothing has happened yet.</p>}
              {d.activity.map((a) => (
                <div className="feed-row" key={a.id}>
                  <span className="tag">{movementLabels[a.type] ?? a.type}</span>
                  <div className="grow">
                    <div>{describe(a)}</div>
                    <div className="muted">
                      {a.reference ?? a.reasonCode ?? ''}
                      {a.reference || a.reasonCode ? ' · ' : ''}
                      {a.user.firstName} {a.user.lastName}
                    </div>
                  </div>
                  <span className="muted" style={{ whiteSpace: 'nowrap' }}>
                    {ago(a.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}
