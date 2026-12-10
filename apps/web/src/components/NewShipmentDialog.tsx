import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Carrier, Door } from '../shippingTypes';
import { Field } from './Field';

type Props = {
  doors: Door[];
  dock?: string;
  onClose: () => void;
  onSaved: (id: string, number: string) => void;
};

type FieldErrors = Record<string, string[]>;

export function NewShipmentDialog({ doors, dock, onClose, onSaved }: Props) {
  const free = doors.filter((d) => !d.shipment);

  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [carrierCode, setCarrierCode] = useState('');
  const [dockCode, setDockCode] = useState(
    dock && free.some((d) => d.code === dock) ? dock : (free[0]?.code ?? ''),
  );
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
    apiFetch('/api/shipping/carriers')
      .then((r) => (r.ok ? r.json() : []))
      .then((c: Carrier[]) => {
        if (cancelled) return;
        setCarriers(c);
        setCarrierCode((cur) => cur || c[0]?.code || '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: FieldErrors = {};
    if (!carrierCode) local.carrierCode = ['Choose a carrier'];
    if (!dockCode) local.dockCode = ['Choose a dock door'];
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const res = await apiFetch('/api/shipping/shipments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ carrierCode, dockCode }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(body.id, body.number);
        return;
      }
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
      <form className="modal" onSubmit={submit} noValidate>
        <div className="modal-head">
          <h2 className="modal-title">New shipment</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {free.length === 0 && (
          <p className="field-error">Every dock door has an open shipment. Ship or cancel one first.</p>
        )}

        <div className="form-grid">
          <Field label="Carrier" error={errors.carrierCode}>
            <select className="field" value={carrierCode} onChange={(e) => setCarrierCode(e.target.value)}>
              <option value="">Choose a carrier…</option>
              {carriers.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Dock door" error={errors.dockCode}>
            <select
              className="field mono"
              value={dockCode}
              autoFocus
              onChange={(e) => setDockCode(e.target.value)}
            >
              {doors.map((d) => (
                <option key={d.code} value={d.code} disabled={!!d.shipment}>
                  {d.code}
                  {d.shipment ? `  (in use: ${d.shipment.number})` : ''}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {formError && <p className="field-error">{formError}</p>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || free.length === 0}>
            {saving ? 'Creating…' : 'Open shipment'}
          </button>
        </div>
      </form>
    </div>
  );
}
