export function Progress({ value, max }: { value: number; max: number }) {
  const pct = max === 0 ? 0 : Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="progress" title={`${pct}%`}>
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}
