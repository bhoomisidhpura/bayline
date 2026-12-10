import { useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import { partnerKinds } from '../adminTypes';
import type { FieldErrors, PartnerKind, PartnerRow } from '../adminTypes';
import { useEscape } from '../hooks/useEscape';
import { Field } from './Field';

type Props = {
  kind: PartnerKind;
  partner: PartnerRow | null;
  onClose: () => void;
  onSaved: (message: string) => void;
};

export function PartnerDialog({ kind, partner, onClose, onSaved }: Props) {
  const info = partnerKinds.find((k) => k.kind === kind)!;
  const [code, setCode] = useState(partner?.code ?? '');
  const [name, setName] = useState(partner?.name ?? '');
  const [isActive, setIsActive] = useState(partner?.isActive ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEscape(onClose);

  async function submit(e: FormEvent) {
    e.preventDefault();

    const local: FieldErrors = {};
    if (!partner && !code.trim()) local.code = ['Code is required'];
    if (!name.trim()) local.name = ['Name is required'];
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const res = await apiFetch(partner ? `/api/partners/${kind}/${partner.id}` : `/api/partners/${kind}`, {
        method: partner ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partner ? { name, isActive } : { code, name }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(`${info.singular[0].toUpperCase()}${info.singular.slice(1)} ${body.code} ${partner ? 'updated' : 'created'}.`);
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
          <h2 className="modal-title">
            {partner ? `Edit ${info.singular}` : `New ${info.singular}`}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="form-grid">
          <Field label="Code" error={errors.code}>
            <input
              className="field mono"
              value={code}
              maxLength={20}
              autoFocus={!partner}
              disabled={!!partner}
              placeholder="e.g. NORTHWIND"
              onChange={(e) => setCode(e.target.value)}
            />
            {partner && <span className="muted">The code cannot be changed once it is created.</span>}
          </Field>
          <Field label="Name" error={errors.name}>
            <input
              className="field"
              value={name}
              maxLength={80}
              autoFocus={!!partner}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          {partner && (
            <div>
              <label className="check-row">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                <span>Active</span>
              </label>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {info.inactiveNote}
              </p>
            </div>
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
