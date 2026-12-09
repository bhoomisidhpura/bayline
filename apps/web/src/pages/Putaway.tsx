import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../auth/context';
import { PutawayDialog } from '../components/PutawayDialog';
import type { Paged } from '../inventoryTypes';
import { firstError } from '../putawayTypes';
import type { PutawaySummary, PutawayTask } from '../putawayTypes';

type Filter = 'open' | 'done' | 'all';
type Notice = { text: string; bad?: boolean };

const filters: { value: Filter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'done', label: 'Done' },
  { value: 'all', label: 'All' },
];

export function Putaway() {
  const { can } = useAuth();
  const canExecute = can('tasks:execute');
  const canManage = can('tasks:manage');

  const [filter, setFilter] = useState<Filter>('open');
  const [list, setList] = useState<Paged<PutawayTask> | null>(null);
  const [summary, setSummary] = useState<PutawaySummary | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [generating, setGenerating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [editing, setEditing] = useState<PutawayTask | null>(null);

  const closeDialog = useCallback(() => setEditing(null), []);

  useEffect(() => {
    let cancelled = false;
    const get = (url: string) =>
      apiFetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error('request failed'))));

    Promise.all([get(`/api/putaway/tasks?status=${filter}&pageSize=60`), get('/api/putaway/summary')])
      .then(([tasks, stats]) => {
        if (cancelled) return;
        setList(tasks);
        setSummary(stats);
        setError(false);
      })
      .catch(() => !cancelled && setError(true));

    return () => {
      cancelled = true;
    };
  }, [filter, refresh]);

  // Let a message disappear on its own.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  async function generate() {
    setGenerating(true);
    try {
      const res = await apiFetch('/api/putaway/generate', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ text: firstError(body), bad: true });
      } else {
        setNotice({
          text:
            body.created > 0
              ? `Created ${body.created} putaway ${body.created === 1 ? 'task' : 'tasks'}.`
              : 'Nothing new is waiting on the docks.',
        });
        setRefresh((n) => n + 1);
      }
    } catch {
      setNotice({ text: 'Could not reach the API. Is it running?', bad: true });
    } finally {
      setGenerating(false);
    }
  }

  /** Resolves to null on success, or an error message to show. */
  async function complete(task: PutawayTask, locationCode: string, quantity: number) {
    try {
      const res = await apiFetch(`/api/putaway/tasks/${task.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationCode, quantity }),
      });
      if (res.ok) {
        setRefresh((n) => n + 1);
        setNotice({ text: `Put away ${quantity} × ${task.item.sku} into ${locationCode}.` });
        return null;
      }
      return firstError(await res.json().catch(() => ({})));
    } catch {
      return 'Could not reach the API. Is it running?';
    }
  }

  async function quickConfirm(task: PutawayTask) {
    if (!task.suggestedLocation) {
      setEditing(task);
      return;
    }
    setBusy(task.id);
    const message = await complete(task, task.suggestedLocation.code, task.quantity);
    setBusy(null);
    setCardErrors((e) => ({ ...e, [task.id]: message ?? '' }));
  }

  async function cancel(task: PutawayTask) {
    setBusy(task.id);
    try {
      const res = await apiFetch(`/api/putaway/tasks/${task.id}/cancel`, { method: 'POST' });
      if (res.ok) {
        setCancelling(null);
        setRefresh((n) => n + 1);
        setNotice({ text: `Task T-${task.number} cancelled.` });
      } else {
        setCardErrors((e) => ({ ...e, [task.id]: firstError({ ...(res.status === 409 ? {} : {}), message: 'Could not cancel this task.' }) }));
      }
    } catch {
      setCardErrors((e) => ({ ...e, [task.id]: 'Could not reach the API. Is it running?' }));
    } finally {
      setBusy(null);
    }
  }

  const shown = list?.data ?? [];
  const total = list?.total ?? 0;

  return (
    <>
      <div className="row-between">
        <div>
          <h1 className="page-title">Putaway</h1>
          <p className="page-sub">Move received stock from the dock to its directed location.</p>
        </div>
        {canManage && (
          <button className="btn btn-primary" onClick={generate} disabled={generating}>
            {generating ? 'Generating…' : 'Generate tasks'}
          </button>
        )}
      </div>

      {notice && <div className={'notice' + (notice.bad ? ' bad' : '')}>{notice.text}</div>}

      <div className="grid">
        <div className="card">
          <div className="kpi-label">Open tasks</div>
          <div className="kpi-value">{summary?.open ?? '—'}</div>
          <div className="muted">{summary ? `${summary.openUnits} units` : ' '}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Waiting for a task</div>
          <div className="kpi-value">{summary?.waiting ?? '—'}</div>
          <div className="muted">units on the docks</div>
        </div>
        <div className="card">
          <div className="kpi-label">Done today</div>
          <div className="kpi-value">{summary?.doneToday ?? '—'}</div>
          <div className="muted">tasks</div>
        </div>
      </div>

      <div className="tabs">
        {filters.map((f) => (
          <button
            key={f.value}
            className={'tab' + (filter === f.value ? ' active' : '')}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <div className="card muted">Could not load putaway tasks. Is the API running?</div>}

      {!error && list && shown.length === 0 && (
        <div className="card muted">
          {filter === 'open'
            ? summary && summary.waiting > 0
              ? `No open tasks, but ${summary.waiting} units are waiting on the docks. ${canManage ? 'Click Generate tasks.' : 'Ask a supervisor to generate tasks.'}`
              : 'No open putaway tasks. Received stock will show up here.'
            : 'Nothing here yet.'}
        </div>
      )}

      <div className="cards">
        {shown.map((t) => {
          const closed = t.status !== 'OPEN';
          return (
            <div className={'card task' + (closed ? ' done' : '')} key={t.id}>
              <div className="row-between">
                <span className="mono muted">T-{t.number}</span>
                <span className="tag">
                  {closed ? t.plannedQuantity : t.quantity} {t.item.baseUom}
                </span>
              </div>
              <div className="task-title">{t.item.name}</div>
              <div className="mono muted">
                {t.item.sku}
                {t.lot ? ` · ${t.lot}` : ''}
              </div>

              <div className="route">
                <span className="chip">{t.fromLocation.code}</span>
                <ArrowRight size={14} />
                {t.status === 'DONE' ? (
                  <span className="chip chip-blue">
                    <MapPin size={12} /> {t.completedLocation?.code ?? '—'}
                  </span>
                ) : t.suggestedLocation ? (
                  <span className="chip chip-blue">
                    <MapPin size={12} /> {t.suggestedLocation.code}
                  </span>
                ) : (
                  <span className="chip chip-warn">No suggestion</span>
                )}
              </div>

              {t.status === 'DONE' && (
                <div className="muted">
                  Done by {t.completedBy?.firstName} {t.completedBy?.lastName}
                  {t.completedAt ? ` · ${new Date(t.completedAt).toLocaleString()}` : ''}
                </div>
              )}
              {t.status === 'CANCELLED' && <div className="muted">Cancelled</div>}

              {!closed && canExecute && (
                <>
                  <button
                    className="btn btn-primary btn-block"
                    disabled={busy === t.id}
                    onClick={() => quickConfirm(t)}
                  >
                    {busy === t.id
                      ? 'Putting away…'
                      : t.suggestedLocation
                        ? 'Confirm putaway'
                        : 'Choose a location…'}
                  </button>
                  {t.suggestedLocation && (
                    <button className="btn btn-block" onClick={() => setEditing(t)}>
                      Other location or partial…
                    </button>
                  )}
                </>
              )}

              {!closed &&
                canManage &&
                (cancelling === t.id ? (
                  <div className="btn-row">
                    <button className="btn btn-sm" disabled={busy === t.id} onClick={() => cancel(t)}>
                      Yes, cancel it
                    </button>
                    <button className="btn btn-sm" onClick={() => setCancelling(null)}>
                      Keep
                    </button>
                  </div>
                ) : (
                  <button className="link-btn" onClick={() => setCancelling(t.id)}>
                    Cancel task
                  </button>
                ))}

              {cardErrors[t.id] && <p className="field-error">{cardErrors[t.id]}</p>}
            </div>
          );
        })}
      </div>

      {total > shown.length && (
        <p className="muted">
          Showing {shown.length} of {total} tasks.
        </p>
      )}

      {editing && (
        <PutawayDialog
          key={editing.id}
          task={editing}
          onClose={closeDialog}
          onSubmit={(locationCode, quantity) => complete(editing, locationCode, quantity)}
        />
      )}
    </>
  );
}
