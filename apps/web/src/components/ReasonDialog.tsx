import { useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import type { FieldErrors, ReasonRow } from '../adminTypes';
import { useEscape } from '../hooks/useEscape';
import { Field } from './Field';

type Props = {
  reason: ReasonRow | null;
  onClose: () => void;
  onSaved: (message: string) => void;
};

export function ReasonDialog({ reason, onClose, onSaved }: Props) {
  const [code, setCode] = useState(reason?.code ?? '');
  const [description, setDescription] = useState(reason?.description ?? '');
  const [isActive, setIsActive] = useState(reason?.isActive ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEscape(onClose);

  async function submit(e: FormEvent) {
    e.preventDefault();

    const local: FieldErrors = {};
    if (!reason && !code.trim()) local.code = ['Code is required'];
    if (!description.trim()) local.description = ['Description is required'];
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const res = await apiFetch(reason ? `/api/reasons/${reason.id}` : '/api/reasons', {
        method: reason ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reason ? { description, isActive } : { code, description }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(`Reason ${body.code} ${reason ? 'updated' : 'created'}.`);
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
          <h2 className="modal-title">{reason ? 'Edit reason' : 'New reason'}</h2>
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
              autoFocus={!reason}
              disabled={!!reason}
              placeholder="e.g. CUSTOMER_RETURN"
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <Field label="Description (shown in the dropdowns)" error={errors.description}>
            <input
              className="field"
              value={description}
              maxLength={80}
              autoFocus={!!reason}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          {reason && (
            <div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={isActive}
                  disabled={reason.system}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Active</span>
              </label>
              {reason.system && (
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  Built-in reasons can be renamed but not switched off, because the screens rely on them.
                </p>
              )}
              {errors.isActive?.length ? <p className="field-error">{errors.isActive[0]}</p> : null}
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
