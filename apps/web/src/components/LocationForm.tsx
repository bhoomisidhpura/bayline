import { apiFetch } from '../api';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { X } from 'lucide-react';
import { typeLabels } from '../locationTypes';
import type { LocationRow, Zone } from '../locationTypes';

type Props = {
  zones: Zone[];
  location: LocationRow | null;
  onClose: () => void;
  onSaved: () => void;
};

type FieldErrors = Record<string, string[]>;

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string[];
  children: ReactNode;
}) {
  return (
    <label className="form-field">
      <span className="form-label">{label}</span>
      {children}
      {error?.length ? <span className="field-error">{error[0]}</span> : null}
    </label>
  );
}

export function LocationForm({ zones, location, onClose, onSaved }: Props) {
  const [code, setCode] = useState(location?.code ?? '');
  const [zoneCode, setZoneCode] = useState(location?.zone.code ?? '');
  const [type, setType] = useState(location?.type ?? '');
  const [aisle, setAisle] = useState(location?.aisle ?? '');
  const [bay, setBay] = useState(location?.bay ?? '');
  const [level, setLevel] = useState(location?.level ?? '');
  const [isActive, setIsActive] = useState(location?.isActive ?? true);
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

  async function submit(e: FormEvent) {
    e.preventDefault();

    const local: FieldErrors = {};
    if (!code.trim()) local.code = ['Code is required'];
    if (!zoneCode) local.zoneCode = ['Choose a zone'];
    if (!type) local.type = ['Choose a location type'];
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');

    const url = location ? `/api/locations/${location.id}` : '/api/locations';
    try {
      const res = await apiFetch(url, {
        method: location ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          zoneCode,
          type,
          aisle,
          bay,
          level,
          ...(location ? { isActive } : {}),
        }),
      });
      if (res.ok) {
        onSaved();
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
      <form className="modal" onSubmit={submit} noValidate>
        <div className="modal-head">
          <h2 className="modal-title">{location ? 'Edit location' : 'New location'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="form-grid">
          <Field label="Code" error={errors.code}>
            <input
              className="field mono"
              value={code}
              maxLength={30}
              placeholder="e.g. A-05-1"
              autoFocus
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>

          <div className="form-grid form-cols-2">
            <Field label="Zone" error={errors.zoneCode}>
              <select className="field" value={zoneCode} onChange={(e) => setZoneCode(e.target.value)}>
                <option value="">Choose a zone…</option>
                {zones.map((z) => (
                  <option key={z.code} value={z.code}>
                    {z.code} · {z.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Type" error={errors.type}>
              <select className="field" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Choose a type…</option>
                {Object.entries(typeLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="form-grid form-cols-3">
            <Field label="Aisle" error={errors.aisle}>
              <input className="field" value={aisle} maxLength={10} onChange={(e) => setAisle(e.target.value)} />
            </Field>
            <Field label="Bay" error={errors.bay}>
              <input className="field" value={bay} maxLength={10} onChange={(e) => setBay(e.target.value)} />
            </Field>
            <Field label="Level" error={errors.level}>
              <input className="field" value={level} maxLength={10} onChange={(e) => setLevel(e.target.value)} />
            </Field>
          </div>

          {location && (
            <label className="check-row">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <span>Active (inactive locations cannot receive new stock)</span>
            </label>
          )}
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