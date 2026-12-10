import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Zone } from '../locationTypes';
import { Field } from './Field';

type Props = {
  onClose: () => void;
  onSaved: (id: string, number: string, lines: number) => void;
};

type FieldErrors = Record<string, string[]>;

export function CountDialog({ onClose, onSaved }: Props) {
  const [mode, setMode] = useState<'zone' | 'locations'>('zone');
  const [zones, setZones] = useState<Zone[]>([]);
  const [zoneCode, setZoneCode] = useState('');
  const [codes, setCodes] = useState('');
  const [note, setNote] = useState('');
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
    apiFetch('/api/locations/zones')
      .then((r) => (r.ok ? r.json() : []))
      .then((z: Zone[]) => !cancelled && setZones(z))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();

    const list = codes.split(/[\s,;]+/).filter(Boolean);
    const local: FieldErrors = {};
    if (mode === 'zone' && !zoneCode) local.zoneCode = ['Choose a zone'];
    if (mode === 'locations' && list.length === 0) local.locationCodes = ['Enter at least one location code'];
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const res = await apiFetch('/api/counts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'zone' ? { zoneCode, note } : { locationCodes: list, note }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(body.id, body.number, body.lines);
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
          <h2 className="modal-title">New cycle count</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="tabs">
          <button type="button" className={'tab' + (mode === 'zone' ? ' active' : '')} onClick={() => setMode('zone')}>
            A whole zone
          </button>
          <button
            type="button"
            className={'tab' + (mode === 'locations' ? ' active' : '')}
            onClick={() => setMode('locations')}
          >
            Specific locations
          </button>
        </div>

        <div className="form-grid">
          {mode === 'zone' ? (
            <Field label="Zone" error={errors.zoneCode}>
              <select className="field" value={zoneCode} autoFocus onChange={(e) => setZoneCode(e.target.value)}>
                <option value="">Choose a zone…</option>
                {zones.map((z) => (
                  <option key={z.code} value={z.code}>
                    {z.code} · {z.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Location codes (separated by spaces or commas)" error={errors.locationCodes}>
              <textarea
                className="field mono"
                rows={3}
                value={codes}
                autoFocus
                placeholder="e.g. A-01-1, A-01-2, B-02-3"
                onChange={(e) => setCodes(e.target.value)}
              />
            </Field>
          )}
          <Field label="Note (optional)" error={errors.note}>
            <input className="field" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>

        {formError && <p className="field-error">{formError}</p>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Creating…' : 'Start count'}
          </button>
        </div>
      </form>
    </div>
  );
}
