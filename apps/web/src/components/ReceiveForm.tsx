import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Paged } from '../inventoryTypes';
import type { PoDetail } from '../receivingTypes';
import { Field } from './Field';

type Props = {
  po: PoDetail;
  onClose: () => void;
  onSaved: (message: string) => void;
};

type FieldErrors = Record<string, string[]>;
type Row = { qty: string; lot: string };

export function ReceiveForm({ po, onClose, onSaved }: Props) {
  const open = po.lines.filter((l) => l.receivedQty < l.orderedQty);

  const [docks, setDocks] = useState<string[]>([]);
  const [dock, setDock] = useState('');
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/locations?type=RECEIVING_DOCK&pageSize=100')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Paged<{ code: string }> | null) => {
        if (cancelled || !d) return;
        const codes = d.data.map((x) => x.code);
        setDocks(codes);
        setDock((cur) => cur || codes[0] || '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const setRow = (id: string, patch: Partial<Row>) =>
    setRows((r) => ({ ...r, [id]: { ...(r[id] ?? { qty: '', lot: '' }), ...patch } }));

  async function submit(e: FormEvent) {
    e.preventDefault();

    const local: FieldErrors = {};
    if (!dock) local.locationCode = ['Choose a receiving dock'];

    const lines: { lineId: string; quantity: number; lot: string }[] = [];
    for (const l of open) {
      const r = rows[l.id];
      const q = (r?.qty ?? '').trim();
      if (!q) continue;
      const n = Number(q);
      const left = l.orderedQty - l.receivedQty;
      const key = `line_${l.id}`;
      if (!Number.isInteger(n) || n < 1) local[key] = ['Enter a whole number of at least 1'];
      else if (n > left) local[key] = [`Only ${left} left to receive`];
      else if (l.item.isLotTracked && !(r?.lot ?? '').trim()) local[key] = ['Lot is required for this item'];
      else lines.push({ lineId: l.id, quantity: n, lot: l.item.isLotTracked ? (r?.lot ?? '') : '' });
    }
    if (Object.keys(local).length === 0 && lines.length === 0) {
      local.lines = ['Enter a quantity for at least one line'];
    }
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const res = await apiFetch(`/api/receiving/orders/${po.id}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationCode: dock, lines }),
      });
      if (res.ok) {
        const total = lines.reduce((n, l) => n + l.quantity, 0);
        onSaved(`Received ${total} units against ${po.number} into ${dock}.`);
        return;
      }
      const body = await res.json().catch(() => ({}));
      if (body.errors) setErrors(body.errors);
      else setFormError(body.message ?? 'Something went wrong. Please try again.');
    } catch {
      setFormError('Could not reach the API. Is it running?');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="modal modal-wide" onSubmit={submit} noValidate>
        <div className="modal-head">
          <h2 className="modal-title">Receive against {po.number}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="form-grid">
          <Field label="Receiving dock" error={errors.locationCode}>
            <select className="field mono" value={dock} onChange={(e) => setDock(e.target.value)}>
              {docks.length === 0 && <option value="">No receiving docks found</option>}
              {docks.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>

          <div>
            <div className="receive-row receive-head">
              <span>Item</span>
              <span>Lot</span>
              <span>Quantity</span>
            </div>
            {open.map((l) => {
              const left = l.orderedQty - l.receivedQty;
              const r = rows[l.id] ?? { qty: '', lot: '' };
              const err = errors[`line_${l.id}`];
              return (
                <div className="receive-row" key={l.id}>
                  <div>
                    <div>{l.item.name}</div>
                    <div className="mono muted">
                      {l.item.sku} · {left} left
                    </div>
                    {err?.length ? <div className="field-error">{err[0]}</div> : null}
                  </div>
                  {l.item.isSerialTracked ? (
                    <div className="muted" style={{ gridColumn: '2 / 4' }}>
                      Serial items cannot be received yet
                    </div>
                  ) : (
                    <>
                      {l.item.isLotTracked ? (
                        <input
                          className="field mono"
                          placeholder="Lot"
                          maxLength={30}
                          value={r.lot}
                          onChange={(e) => setRow(l.id, { lot: e.target.value })}
                        />
                      ) : (
                        <span className="muted">—</span>
                      )}
                      <div className="qty-cell">
                        <input
                          className="field"
                          inputMode="numeric"
                          placeholder="0"
                          value={r.qty}
                          onChange={(e) => setRow(l.id, { qty: e.target.value })}
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setRow(l.id, { qty: String(left) })}
                        >
                          All
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {errors.lines?.length ? <p className="field-error">{errors.lines[0]}</p> : null}
        </div>

        {formError && <p className="field-error">{formError}</p>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Receiving…' : 'Receive'}
          </button>
        </div>
      </form>
    </div>
  );
}
