import { useId, useState } from 'react';

interface NumberInputProps {
  label: string;
  /** Null when a selection has several different values. */
  value: number | null;
  onChange: (value: number) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
}

export function NumberInput({ label, value, onChange, unit = '', min, max, step = 0.01, disabled = false }: NumberInputProps) {
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    const typed = draft === null || draft.trim() === '' ? NaN : Number(draft.replace(',', '.'));
    setDraft(null);
    if (!Number.isFinite(typed)) return;
    const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, typed));
    if (next !== value) onChange(next);
  }

  return (
    <div className="ep-field">
      <label htmlFor={inputId}>{label}</label>
      <span className="ep-field-value">
        <input
          id={inputId}
          type="number"
          className="ep-input"
          value={draft ?? (value === null ? '' : Math.round(value * 1000) / 1000)}
          placeholder={value === null ? '–' : undefined}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
            else if (event.key === 'Escape' && draft !== null) {
              event.stopPropagation();
              setDraft(null);
            }
          }}
        />
        <span className="ep-field-unit">{unit}</span>
      </span>
    </div>
  );
}
