import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { ItemOption, Paged } from '../inventoryTypes';
import { Field } from './Field';

type Props = {
  onClose: () => void;
  onSaved: (message: string) => void;
};

type FieldErrors = Record<string, string[]>;
type Row = { sku: string; qty: string };
type Customer = { code: string; name: string };

export function OrderForm({ onClose, onSaved }: Props) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [items, setItems] = useState<ItemOption[]>([]);
  const [customerCode, setCustomerCode] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [rows, setRows] = useState<Row[]>([{ sku: '', qty: '' }]);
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

  // Suggestions for the customer and SKU boxes. Typing still works if these fail to load.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetch('/api/orders/customers').then((r) => (r.ok ? r.json() : [])).catch(() => []),
      apiFetch('/api/items?pageSize=100').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([c, i]: [Customer[], Paged<ItemOption> | null]) => {
      if (cancelled) return;
      setCustomers(c);
      setItems(i?.data ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function submit(e: FormEvent) {
    e.preventDefault();

    const sent = rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.sku.trim() || r.qty.trim());

    const local: FieldErrors = {};
    if (!customerCode) local.customerCode = ['Choose a customer'];
    if (sent.length === 0) local.lines = ['Add at least one line'];
    for (const { r, i } of sent) {
      const n = Number(r.qty);
      if (!r.sku.trim()) local[`row_${i}`] = ['SKU is required'];
      else if (!r.qty.trim() || !Number.isInteger(n) || n < 1) {
        local[`row_${i}`] = ['Enter a whole number of at least 1'];
      }
    }
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const res = await apiFetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerCode,
          dueDate,
          lines: sent.map(({ r }) => ({ sku: r.sku, quantity: Number(r.qty) })),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(`Order ${body.number} created.`);
        return;
      }
      if (body.errors) {
        // The server numbers lines in the order we sent them, so map those back to the visible rows.
        const mapped: FieldErrors = {};
        for (const [key, msgs] of Object.entries(body.errors as FieldErrors)) {
          const m = /^line_(\d+)$/.exec(key);
          if (m) mapped[`row_${sent[Number(m[1])]?.i ?? m[1]}`] = msgs;
          else mapped[key] = msgs;
        }
        setErrors(mapped);
      } else {
        setFormError(body.message ?? 'Something went wrong. Please try again.');
      }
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
          <h2 className="modal-title">New order</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <datalist id="order-skus">
          {items
            .filter((i) => i.isActive && !i.isSerialTracked)
            .map((i) => (
              <option key={i.sku} value={i.sku}>
                {i.name}
              </option>
            ))}
        </datalist>

        <div className="form-grid">
          <div className="form-grid form-cols-2">
            <Field label="Customer" error={errors.customerCode}>
              <select
                className="field"
                value={customerCode}
                onChange={(e) => setCustomerCode(e.target.value)}
              >
                <option value="">Choose a customer…</option>
                {customers.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Due date (optional)" error={errors.dueDate}>
              <input
                className="field"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </Field>
          </div>

          <div className="form-field">
            <span className="form-label">Lines</span>
            {rows.map((r, i) => (
              <div key={i}>
                <div className="order-row">
                  <input
                    className="field mono"
                    list="order-skus"
                    placeholder="SKU, e.g. WIDGET-001"
                    value={r.sku}
                    onChange={(e) => setRow(i, { sku: e.target.value })}
                  />
                  <input
                    className="field"
                    inputMode="numeric"
                    placeholder="Qty"
                    value={r.qty}
                    onChange={(e) => setRow(i, { qty: e.target.value })}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Remove line"
                    disabled={rows.length === 1}
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                  >
                    <X size={14} />
                  </button>
                </div>
                {errors[`row_${i}`]?.length ? (
                  <div className="field-error">{errors[`row_${i}`][0]}</div>
                ) : null}
              </div>
            ))}
            <div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setRows([...rows, { sku: '', qty: '' }])}
              >
                <Plus size={12} /> Add line
              </button>
            </div>
            {errors.lines?.length ? <span className="field-error">{errors.lines[0]}</span> : null}
          </div>
        </div>

        {formError && <p className="field-error">{formError}</p>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Creating…' : 'Create order'}
          </button>
        </div>
      </form>
    </div>
  );
}
