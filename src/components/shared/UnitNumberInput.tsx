import { useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useProjectStore } from '@/store/project-store.ts';
import { formatInUnit, metersToUnit, parseLength, UNIT_LABELS, unitDecimals, unitStep, unitToMeters } from '@/utils/units.ts';

interface UnitNumberInputProps {
  label: string;
  /** Value in meters, or null when a selection has several different values. */
  value: number | null;
  /** Called with the new value in meters. */
  onChange: (meters: number) => void;
  /** Limits in meters. */
  min?: number;
  max?: number;
  disabled?: boolean;
  /** Label and field side by side in a toolbar. */
  inline?: boolean;
}

/**
 * A length in the project's unit. It also takes other units and feet with
 * inches (`350cm`, `12'6"`), and the arrow keys step it.
 */
export function UnitNumberInput({ label, value, onChange, min = -Infinity, max = Infinity, disabled = false, inline = false }: UnitNumberInputProps) {
  const inputId = useId();
  const unit = useProjectStore((s) => s.project.displayUnit);
  const [draft, setDraft] = useState<string | null>(null);

  const shown = value === null ? ''
    : unit === 'ft-in' ? formatInUnit(value, unit)
    : Number(metersToUnit(value, unit).toFixed(unitDecimals(unit))).toString();

  function apply(meters: number) {
    const next = Math.min(max, Math.max(min, meters));
    if (value === null || Math.abs(next - value) > 1e-9) onChange(next);
  }

  function commit() {
    if (draft !== null && draft !== shown) {
      const meters = parseLength(draft, unit);
      if (meters !== null) apply(meters);
    }
    setDraft(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      commit();
      event.currentTarget.select();
    } else if (event.key === 'Escape' && draft !== null) {
      event.stopPropagation();
      setDraft(null);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const current = (draft === null ? null : parseLength(draft, unit)) ?? value;
      if (current === null) return;
      event.preventDefault();
      const step = unitToMeters(unitStep(unit), unit) * (event.shiftKey ? 10 : 1);
      apply(current + (event.key === 'ArrowUp' ? step : -step));
      setDraft(null);
    }
  }

  return (
    <div className={`ep-field${inline ? ' is-inline' : ''}`}>
      <label htmlFor={inputId}>{label}</label>
      <span className="ep-field-value">
        <input
          id={inputId}
          type="text"
          inputMode={unit === 'ft-in' ? 'text' : 'decimal'}
          autoComplete="off"
          className="ep-input"
          value={draft ?? shown}
          placeholder={value === null ? '–' : undefined}
          disabled={disabled}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
        <span className="ep-field-unit">{unit === 'ft-in' ? '' : UNIT_LABELS[unit]}</span>
      </span>
    </div>
  );
}
