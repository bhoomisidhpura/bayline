import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Paged } from '../inventoryTypes';
import type { PutawayTask } from '../putawayTypes';
import { Field } from './Field';

type Props = {
  task: PutawayTask;
  onClose: () => void;
  /** Resolves to null on success, or an error message to show. */
  onSubmit: (locationCode: string, quantity: number) => Promise<string | null>;
};

export function PutawayDialog({ task, onClose, onSubmit }: Props) {
  const [locationCode, setLocationCode] = useState(task.suggestedLocation?.code ?? '');
  const [quantity, setQuantity] = useState(String(task.quantity));
  const [locations, setLocations] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Suggestions for the location box. The form still works if these fail to load.
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      ['RESERVE', 'PICK_FACE'].map((type) =>
        apiFetch(`/api/locations?type=${type}&pageSize=100`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ),
    ).then((pages: (Paged<{ code: string }> | null)[]) => {
      if (cancelled) return;
      setLocations(pages.flatMap((p) => p?.data.map((x) => x.code) ?? []).sort());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(quantity);
    if (!locationCode.trim()) return setError('Choose a location');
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
          <h2 className="modal-title">Put away T-{task.number}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p className="muted" style={{ marginTop: 0 }}>
          {task.item.name} · <span className="mono">{task.item.sku}</span>
          {task.lot ? <span className="mono"> · {task.lot}</span> : null}
          <br />
          From <span className="mono">{task.fromLocation.code}</span> · {task.quantity}{' '}
          {task.item.baseUom} to put away
        </p>

        <datalist id="putaway-locations">
          {locations.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>

        <div className="form-grid">
          <Field label="Destination location">
            <input
              className="field mono"
              list="putaway-locations"
              value={locationCode}
              autoFocus
              onChange={(e) => setLocationCode(e.target.value)}
            />
          </Field>
          <Field label={`Quantity (up to ${task.quantity}; less leaves the rest open)`}>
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
            {saving ? 'Saving…' : 'Put away'}
          </button>
        </div>
      </form>
    </div>
  );
}
