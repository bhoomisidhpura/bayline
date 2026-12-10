import { useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api';
import type { FieldErrors, RoleRow, UserRow } from '../adminTypes';
import { useEscape } from '../hooks/useEscape';
import { Field } from './Field';

type Props = {
  user: UserRow | null;
  roles: RoleRow[];
  isSelf: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generatePassword(): string {
  const bytes = crypto.getRandomValues(new Uint32Array(16));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function UserDialog({ user, roles, isSelf, onClose, onSaved }: Props) {
  const [email, setEmail] = useState(user?.email ?? '');
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [chosen, setChosen] = useState<string[]>(user?.roles ?? []);
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEscape(onClose);

  const toggleRole = (name: string) =>
    setChosen((cur) => (cur.includes(name) ? cur.filter((r) => r !== name) : [...cur, name]));

  async function submit(e: FormEvent) {
    e.preventDefault();

    const local: FieldErrors = {};
    if (!user && !email.trim()) local.email = ['Email is required'];
    if (!firstName.trim()) local.firstName = ['First name is required'];
    if (!lastName.trim()) local.lastName = ['Last name is required'];
    if (chosen.length === 0) local.roles = ['Choose at least one role'];
    if (!user && password.length < 10) local.password = ['Use at least 10 characters'];
    if (user && password && password.length < 10) local.password = ['Use at least 10 characters'];
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const res = await apiFetch(user ? `/api/users/${user.id}` : '/api/users', {
        method: user ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          user
            ? { firstName, lastName, roles: chosen, isActive, password }
            : { email, firstName, lastName, roles: chosen, password },
        ),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(
          user
            ? `${firstName} ${lastName} updated.${password ? ' The password was reset.' : ''}`
            : `${firstName} ${lastName} created. Give them the password you set; they sign in with ${body.email}.`,
        );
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
      <form className="modal modal-wide" onSubmit={submit} noValidate>
        <div className="modal-head">
          <h2 className="modal-title">{user ? 'Edit user' : 'New user'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="form-grid">
          <Field label="Email" error={errors.email}>
            <input
              className="field"
              type="email"
              value={email}
              autoFocus={!user}
              disabled={!!user}
              autoComplete="off"
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>

          <div className="form-grid form-cols-2">
            <Field label="First name" error={errors.firstName}>
              <input
                className="field"
                value={firstName}
                maxLength={50}
                autoFocus={!!user}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </Field>
            <Field label="Last name" error={errors.lastName}>
              <input className="field" value={lastName} maxLength={50} onChange={(e) => setLastName(e.target.value)} />
            </Field>
          </div>

          <div className="form-field">
            <span className="form-label">Roles</span>
            <div className="role-pick">
              {roles.map((r) => (
                <label className="check-row" key={r.id} style={{ alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={chosen.includes(r.name)} onChange={() => toggleRole(r.name)} />
                  <span>
                    <strong>{r.name}</strong>
                    {r.description && <span className="muted"> · {r.description}</span>}
                  </span>
                </label>
              ))}
            </div>
            {errors.roles?.length ? <span className="field-error">{errors.roles[0]}</span> : null}
          </div>

          <Field label={user ? 'Reset password (leave empty to keep the current one)' : 'Password'} error={errors.password}>
            <div className="pw-row">
              <input
                className="field mono"
                type={show ? 'text' : 'password'}
                value={password}
                autoComplete="new-password"
                placeholder="At least 10 characters"
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setPassword(generatePassword());
                  setShow(true);
                }}
              >
                Generate
              </button>
            </div>
            <label className="check-row">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
              <span>Show password</span>
            </label>
          </Field>

          {user && (
            <div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={isActive}
                  disabled={isSelf}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Active (switching off locks them out at once)</span>
              </label>
              {isSelf && (
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  This is your own account, so it cannot be switched off.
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
