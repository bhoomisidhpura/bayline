import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import { statusLabels } from '../inventoryTypes';
import type { InvStatus, ItemOption, Mode, Paged, Prefill, Reason } from '../inventoryTypes';
import { Field } from './Field';

type Props = {
  prefill: Prefill;
  onClose: () => void;
  onSaved: (message: string) => void;
};

type FieldErrors = Record<string, string[]>;

const modeLabels: Record<Mode, string> = {
  adjust: 'Adjust stock',
  move: 'Move stock',
  status: 'Change status',
};

const statuses = Object.keys(statusLabels) as InvStatus[];

export function InventoryForm({ prefill, onClose, onSaved }: Props) {
  const [mode, setMode] = useState<Mode>(prefill.mode);
  const [sku, setSku] = useState(prefill.sku ?? '');
  const [locationCode, setLocationCode] = useState(prefill.locationCode ?? '');
  const [toLocationCode, setToLocationCode] = useState('');
  const [lot, setLot] = useState(prefill.lot ?? '');
  const [status, setStatus] = useState<InvStatus>(prefill.status ?? 'AVAILABLE');
  const [toStatus, setToStatus] = useState<InvStatus>('HOLD');
  const [direction, setDirection] = useState<'increase' | 'decrease'>('increase');
  const [quantity, setQuantity] = useState('');
  const [reasonCode, setReasonCode] = useState('');
  const [note, setNote] = useState('');

  const [items, setItems] = useState<ItemOption[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [reasons, setReasons] = useState<Reason[]>([]);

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

  // Suggestions for the SKU and location boxes. The form still works if these fail to load.
  useEffect(() => {
    let cancelled = false;
    const load = async <T,>(url: string): Promise<T | null> => {
      try {
        const res = await apiFetch(url);
        return res.ok ? ((await res.json()) as T) : null;
      } catch {
        return null;
      }
    };
    Promise.all([
      load<Paged<ItemOption>>('/api/items?pageSize=100'),
      load<Paged<{ code: string }>>('/api/locations?pageSize=100'),
      load<Reason[]>('/api/inventory/reasons'),
    ]).then(([i, l, r]) => {
      if (cancelled) return;
      setItems(i?.data ?? []);
      setLocations((l?.data ?? []).map((x) => x.code));
      setReasons(r ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = items.find((i) => i.sku === sku.trim().toUpperCase());
  // Show the lot box only for lot-tracked items (and when we could not look the item up).
  const showLot = selected ? selected.isLotTracked : true;
  const needsReason = mode !== 'move';

  function chooseMode(next: Mode) {
    setMode(next);
    setErrors({});
    setFormError('');
  }

  async function submit(e: FormEvent) {
    e.preventDefault();

    const qty = Number(quantity);
    const local: FieldErrors = {};
    const locKey = mode === 'move' ? 'fromLocationCode' : 'locationCode';
    if (!sku.trim()) local.sku = ['SKU is required'];
    if (!locationCode.trim()) local[locKey] = ['Location is required'];
    if (mode === 'move' && !toLocationCode.trim()) local.toLocationCode = ['Location is required'];
    if (mode === 'status' && status === toStatus) local.toStatus = ['Choose a different status'];
    if (!quantity.trim() || !Number.isInteger(qty) || qty < 1) {
      local.quantity = ['Enter a whole number of at least 1'];
    }
    if (needsReason && !reasonCode) local.reasonCode = ['Choose a reason'];
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    const common = { sku, lot: showLot ? lot : '', quantity: qty, note };
    const request =
      mode === 'adjust'
        ? { path: 'adjust', body: { ...common, locationCode, status, direction, reasonCode } }
        : mode === 'move'
          ? {
              path: 'move',
              body: { ...common, fromLocationCode: locationCode, toLocationCode, status },
            }
          : {
              path: 'status',
              body: { ...common, locationCode, fromStatus: status, toStatus, reasonCode },
            };

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const res = await apiFetch(`/api/inventory/${request.path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.body),
      });
      if (res.ok) {
        onSaved(`${modeLabels[mode]}: saved.`);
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

  const statusSelect = (value: InvStatus, onChange: (s: InvStatus) => void) => (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value as InvStatus)}>
      {statuses.map((s) => (
        <option key={s} value={s}>
          {statusLabels[s]}
        </option>
      ))}
    </select>
  );

  return (
    <div className="modal-backdrop">
      <form className="modal modal-wide" onSubmit={submit} noValidate>
        <div className="modal-head">
          <h2 className="modal-title">{modeLabels[mode]}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="tabs">
          {(Object.keys(modeLabels) as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={'tab' + (m === mode ? ' active' : '')}
              onClick={() => chooseMode(m)}
            >
              {modeLabels[m]}
            </button>
          ))}
        </div>

        <datalist id="inv-skus">
          {items
            .filter((i) => i.isActive && !i.isSerialTracked)
            .map((i) => (
              <option key={i.sku} value={i.sku}>
                {i.name}
              </option>
            ))}
        </datalist>
        <datalist id="inv-locations">
          {locations.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>

        <div className="form-grid">
          <Field label="SKU" error={errors.sku}>
            <input
              className="field mono"
              list="inv-skus"
              value={sku}
              autoFocus
              placeholder="e.g. WIDGET-001"
              onChange={(e) => setSku(e.target.value)}
            />
            {selected && <span className="muted">{selected.name}</span>}
          </Field>

          <div className={'form-grid ' + (mode === 'move' ? 'form-cols-2' : '')}>
            <Field
              label={mode === 'move' ? 'From location' : 'Location'}
              error={errors[mode === 'move' ? 'fromLocationCode' : 'locationCode']}
            >
              <input
                className="field mono"
                list="inv-locations"
                value={locationCode}
                placeholder="e.g. A-01-1"
                onChange={(e) => setLocationCode(e.target.value)}
              />
            </Field>
            {mode === 'move' && (
              <Field label="To location" error={errors.toLocationCode}>
                <input
                  className="field mono"
                  list="inv-locations"
                  value={toLocationCode}
                  placeholder="e.g. A-01-2"
                  onChange={(e) => setToLocationCode(e.target.value)}
                />
              </Field>
            )}
          </div>

          {showLot && (
            <Field label="Lot (for lot-tracked items)" error={errors.lot}>
              <input
                className="field mono"
                value={lot}
                maxLength={30}
                placeholder="e.g. LOT-2026-A"
                onChange={(e) => setLot(e.target.value)}
              />
            </Field>
          )}

          {mode === 'adjust' && (
            <div className="form-grid form-cols-3">
              <Field label="Change" error={errors.direction}>
                <select
                  className="field"
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'increase' | 'decrease')}
                >
                  <option value="increase">Add stock</option>
                  <option value="decrease">Remove stock</option>
                </select>
              </Field>
              <Field label="Stock status" error={errors.status}>
                {statusSelect(status, setStatus)}
              </Field>
              <Field label="Quantity" error={errors.quantity}>
                <input
                  className="field"
                  inputMode="numeric"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </Field>
            </div>
          )}

          {mode === 'move' && (
            <div className="form-grid form-cols-2">
              <Field label="Stock status" error={errors.status}>
                {statusSelect(status, setStatus)}
              </Field>
              <Field label="Quantity" error={errors.quantity}>
                <input
                  className="field"
                  inputMode="numeric"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </Field>
            </div>
          )}

          {mode === 'status' && (
            <div className="form-grid form-cols-3">
              <Field label="From status" error={errors.fromStatus}>
                {statusSelect(status, setStatus)}
              </Field>
              <Field label="To status" error={errors.toStatus}>
                {statusSelect(toStatus, setToStatus)}
              </Field>
              <Field label="Quantity" error={errors.quantity}>
                <input
                  className="field"
                  inputMode="numeric"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </Field>
            </div>
          )}

          {needsReason && (
            <Field label="Reason" error={errors.reasonCode}>
              <select
                className="field"
                value={reasonCode}
                onChange={(e) => setReasonCode(e.target.value)}
              >
                <option value="">Choose a reason…</option>
                {reasons.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.description}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label="Note (optional)" error={errors.note}>
            <input
              className="field"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </div>

        {formError && <p className="field-error">{formError}</p>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}