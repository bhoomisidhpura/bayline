import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { ItemRow } from '../itemTypes';

type Props = {
  item: ItemRow | null;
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

export function ItemForm({ item, onClose, onSaved }: Props) {
  const [sku, setSku] = useState(item?.sku ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [baseUom, setBaseUom] = useState(item?.baseUom ?? 'EA');
  const [isLotTracked, setLot] = useState(item?.isLotTracked ?? false);
  const [isSerialTracked, setSerial] = useState(item?.isSerialTracked ?? false);
  const [weightKg, setWeight] = useState(item?.weightKg ?? '');
  const [lengthCm, setLength] = useState(item?.lengthCm ?? '');
  const [widthCm, setWidth] = useState(item?.widthCm ?? '');
  const [heightCm, setHeight] = useState(item?.heightCm ?? '');
  const [uoms, setUoms] = useState<{ code: string; quantity: string }[]>(
    item?.uoms.map((u) => ({ code: u.code, quantity: String(u.quantity) })) ?? [],
  );
  const [barcodes, setBarcodes] = useState<{ barcode: string; uomCode: string }[]>(
    item?.barcodes.map((b) => ({ ...b })) ?? [],
  );
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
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

  const unitOptions = [baseUom.trim().toUpperCase(), ...uoms.map((u) => u.code.trim().toUpperCase())]
    .filter(Boolean)
    .filter((u, i, all) => all.indexOf(u) === i);

  async function submit(e: FormEvent) {
    e.preventDefault();

    const local: FieldErrors = {};
    if (!sku.trim()) local.sku = ['SKU is required'];
    if (!name.trim()) local.name = ['Name is required'];
    if (!baseUom.trim()) local.baseUom = ['Unit is required'];
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');

    try {
      const res = await apiFetch(item ? `/api/items/${item.id}` : '/api/items', {
        method: item ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku,
          name,
          description,
          baseUom,
          isLotTracked,
          isSerialTracked,
          weightKg,
          lengthCm,
          widthCm,
          heightCm,
          uoms: uoms
            .filter((u) => u.code.trim() || u.quantity.trim())
            .map((u) => ({ code: u.code, quantity: Number(u.quantity) })),
          barcodes: barcodes
            .filter((b) => b.barcode.trim())
            .map((b) => ({ barcode: b.barcode, uomCode: b.uomCode || baseUom })),
          ...(item ? { isActive } : {}),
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
      <form className="modal modal-wide" onSubmit={submit} noValidate>
        <div className="modal-head">
          <h2 className="modal-title">{item ? 'Edit item' : 'New item'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="form-grid">
          <div className="form-grid form-cols-2">
            <Field label="SKU" error={errors.sku}>
              <input
                className="field mono"
                value={sku}
                maxLength={40}
                autoFocus
                placeholder="e.g. WIDGET-003"
                onChange={(e) => setSku(e.target.value)}
              />
            </Field>
            <Field label="Name" error={errors.name}>
              <input
                className="field"
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          </div>

          <Field label="Description" error={errors.description}>
            <textarea
              className="field"
              rows={2}
              value={description}
              maxLength={500}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>

          <div className="form-grid form-cols-2">
            <Field label="Base unit" error={errors.baseUom}>
              <input
                className="field mono"
                value={baseUom}
                maxLength={10}
                onChange={(e) => setBaseUom(e.target.value)}
              />
            </Field>
            <div className="form-field">
              <span className="form-label">Tracking</span>
              <label className="check-row">
                <input type="checkbox" checked={isLotTracked} onChange={(e) => setLot(e.target.checked)} />
                <span>Track lot numbers</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={isSerialTracked}
                  onChange={(e) => setSerial(e.target.checked)}
                />
                <span>Track serial numbers</span>
              </label>
            </div>
          </div>

          <div className="form-grid form-cols-4">
            <Field label="Weight (kg)" error={errors.weightKg}>
              <input className="field" inputMode="decimal" value={weightKg} onChange={(e) => setWeight(e.target.value)} />
            </Field>
            <Field label="Length (cm)" error={errors.lengthCm}>
              <input className="field" inputMode="decimal" value={lengthCm} onChange={(e) => setLength(e.target.value)} />
            </Field>
            <Field label="Width (cm)" error={errors.widthCm}>
              <input className="field" inputMode="decimal" value={widthCm} onChange={(e) => setWidth(e.target.value)} />
            </Field>
            <Field label="Height (cm)" error={errors.heightCm}>
              <input className="field" inputMode="decimal" value={heightCm} onChange={(e) => setHeight(e.target.value)} />
            </Field>
          </div>

          <div className="form-field">
            <span className="form-label">Pack sizes (each = how many base units)</span>
            {uoms.map((u, i) => (
              <div className="repeat-row" key={i}>
                <input
                  className="field mono"
                  placeholder="Unit, e.g. CASE"
                  value={u.code}
                  maxLength={10}
                  onChange={(e) =>
                    setUoms(uoms.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))
                  }
                />
                <input
                  className="field"
                  placeholder="Quantity, e.g. 12"
                  inputMode="numeric"
                  value={u.quantity}
                  onChange={(e) =>
                    setUoms(uoms.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))
                  }
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Remove pack size"
                  onClick={() => setUoms(uoms.filter((_, j) => j !== i))}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            <div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setUoms([...uoms, { code: '', quantity: '' }])}
              >
                <Plus size={12} /> Add pack size
              </button>
            </div>
            {errors.uoms?.length ? <span className="field-error">{errors.uoms[0]}</span> : null}
          </div>

          <div className="form-field">
            <span className="form-label">Barcodes</span>
            {barcodes.map((b, i) => (
              <div className="repeat-row" key={i}>
                <input
                  className="field mono"
                  placeholder="Scan or type a barcode"
                  value={b.barcode}
                  maxLength={48}
                  onChange={(e) =>
                    setBarcodes(barcodes.map((x, j) => (j === i ? { ...x, barcode: e.target.value } : x)))
                  }
                />
                <select
                  className="field"
                  value={b.uomCode || baseUom.trim().toUpperCase()}
                  onChange={(e) =>
                    setBarcodes(barcodes.map((x, j) => (j === i ? { ...x, uomCode: e.target.value } : x)))
                  }
                >
                  {[...new Set([...unitOptions, b.uomCode].filter(Boolean))].map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Remove barcode"
                  onClick={() => setBarcodes(barcodes.filter((_, j) => j !== i))}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            <div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setBarcodes([...barcodes, { barcode: '', uomCode: baseUom.trim().toUpperCase() }])
                }
              >
                <Plus size={12} /> Add barcode
              </button>
            </div>
            {errors.barcodes?.length ? <span className="field-error">{errors.barcodes[0]}</span> : null}
          </div>

          {item && (
            <label className="check-row">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <span>Active (inactive items cannot be ordered or received)</span>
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