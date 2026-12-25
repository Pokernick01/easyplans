import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { beginChange, commitChange } from '@/store/history';
import { parseColor } from '@/utils/css-color';

/** Folds a stream of edits (a slider, a color wheel) into one undo step. */
function useLiveEdit() {
  const open = useRef(false);
  const finish = () => {
    if (!open.current) return;
    open.current = false;
    commitChange();
  };
  useEffect(() => finish, []);
  return {
    edit: (run: () => void) => {
      if (!open.current) {
        open.current = true;
        beginChange();
      }
      run();
    },
    finish,
  };
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ep-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function ReadOnly({ label, value }: { label: string; value: string }) {
  return <div className="ep-field"><span>{label}</span><output>{value}</output></div>;
}

export function SelectField<T extends string>({ label, value, options, text, onChange }: {
  label: string; value: T | null; options: readonly T[]; text: (option: T) => string; onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="ep-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="ep-input" value={value ?? ''} onChange={(event) => onChange(event.target.value as T)}>
        {value === null && <option value="" disabled>–</option>}
        {options.map((option) => <option key={option} value={option}>{text(option)}</option>)}
      </select>
    </div>
  );
}

export function SwitchField<T extends string>({ label, value, options, text, onChange }: {
  label: string; value: T | null; options: readonly T[]; text: (option: T) => string; onChange: (value: T) => void;
}) {
  return (
    <div className="ep-field">
      <span>{label}</span>
      <div className="ep-segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}>{text(option)}</button>
        ))}
      </div>
    </div>
  );
}

export function CheckField({ label, value, onChange }: { label: string; value: boolean | null; onChange: (value: boolean) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (input.current) input.current.indeterminate = value === null; }, [value]);
  return (
    <div className="ep-field">
      <label htmlFor={id}>{label}</label>
      <input ref={input} id={id} type="checkbox" checked={value ?? false} onChange={(event) => onChange(event.target.checked)} />
    </div>
  );
}

export function ColorField({ label, value, onChange, reset }: {
  label: string; value: string | null; onChange: (hex: string) => void; reset?: { label: string; run: () => void };
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const live = useLiveEdit();
  const finish = useRef(live.finish);
  useEffect(() => { finish.current = live.finish; });
  // React's onChange follows every move in the color wheel; the native event marks the end.
  useEffect(() => {
    const element = input.current!;
    const done = () => finish.current();
    element.addEventListener('change', done);
    return () => element.removeEventListener('change', done);
  }, []);
  return (
    <div className="ep-field">
      <label htmlFor={id}>{label}</label>
      <span className="ep-field-value">
        {reset && <button type="button" className="ep-btn-ghost" onClick={reset.run}>{reset.label}</button>}
        <input
          ref={input}
          id={id}
          type="color"
          className={`ep-color${value === null ? ' is-mixed' : ''}`}
          value={value === null ? '#808080' : parseColor(value).hex}
          onInput={(event) => {
            const hex = event.currentTarget.value;
            live.edit(() => onChange(hex));
          }}
          onBlur={live.finish}
        />
      </span>
    </div>
  );
}

export function RangeField({ label, value, min, max, step, format, onChange }: {
  label: string; value: number | null; min: number; max: number; step: number; format: (value: number) => string; onChange: (value: number) => void;
}) {
  const id = useId();
  const live = useLiveEdit();
  return (
    <div className="ep-field">
      <label htmlFor={id}>{label}</label>
      <span className="ep-field-value">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value ?? min}
          onChange={(event) => {
            const next = Number(event.target.value);
            live.edit(() => onChange(next));
          }}
          onPointerUp={live.finish}
          onKeyUp={live.finish}
          onBlur={live.finish}
        />
        <output htmlFor={id}>{value === null ? '–' : format(value)}</output>
      </span>
    </div>
  );
}
