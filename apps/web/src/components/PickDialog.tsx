import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Paged } from '../inventoryTypes';
import type { PickTask } from '../pickingTypes';
import { Field } from './Field';

type Props = {
  task: PickTask;
  onClose: () => void;
  /** Resolves to null on success, or an error message to show. */
  onSubmit: (locationCode: string, quantity: number) => Promise<string | null>;
};

export function PickDialog({ task, onClose, onSubmit }: Props) {
  const [locationCode, setLocationCode] = useState(task.suggestedLocation?.code ?? '');
  const [quantity, setQuantity] = useState(String(task.quantity));
  const [stations, setStations] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Suggestions for the pack station box. The form still works if this fails to load.
  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/locations?type=PACK_STATION&pageSize=100')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Paged<{ code: string }> | null) => {
        if (!cancelled && d) setStations(d.data.map((x) => x.code));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(quantity);
    if (!locationCode.trim()) return setError('Choose a pack station');
    if (!Number.isInteger(n) || n < 1 || n > task.quantity) {
      return setError(`Enter a whole number from 1 to ${task.quantity}`);
    }
    setSaving(true);
    setError('');
    const message = await onSubmit(locationCode.trim().toUpperCase(), n);
    setSaving(false);
    if (message) setError(message);
    else onClose();
  }

  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit} noValidate>
        <div className="modal-head">
          <h2 className="modal-title">Pick T-{task.number}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p className="muted" style={{ marginTop: 0 }}>
          {task.item.name} · <span className="mono">{task.item.sku}</span>
          {task.lot ? <span className="mono"> · {task.lot}</span> : null}
          <br />
          From <span className="mono">{task.fromLocation.code}</span> · {task.quantity}{' '}
          {task.item.baseUom} to pick
          {task.salesOrder ? <> · order <span className="mono">{task.salesOrder.number}</span></> : null}
        </p>

        <datalist id="pick-stations">
          {stations.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>

        <div className="form-grid">
          <Field label="Deliver to pack station">
            <input
              className="field mono"
              list="pick-stations"
              value={locationCode}
              autoFocus
              onChange={(e) => setLocationCode(e.target.value)}
            />
          </Field>
          <Field label={`Quantity picked (up to ${task.quantity}; less leaves the rest open)`}>
            <input
              className="field"
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </Field>
        </div>

        {error && <p className="field-error">{error}</p>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Confirm pick'}
          </button>
        </div>
      </form>
    </div>
  );
}
