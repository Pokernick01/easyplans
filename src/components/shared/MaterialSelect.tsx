import { useId } from 'react';
import { getMaterialPreset, glazingPresets } from '@/types/materials';
import type { GlazingMaterial, MaterialId } from '@/types/materials';
import { useTranslation } from '@/utils/i18n';

interface MaterialSelectProps<T extends MaterialId | GlazingMaterial> {
  label: string;
  value: T | undefined;
  options: readonly T[];
  defaultLabel?: string;
  onChange: (value: T | undefined) => void;
}

export function MaterialSelect<T extends MaterialId | GlazingMaterial>({
  label, value, options, defaultLabel, onChange,
}: MaterialSelectProps<T>) {
  const id = useId();
  const t = useTranslation();
  const selected = value && options.includes(value) ? value : undefined;
  const swatch = getMaterialPreset(selected as MaterialId | undefined) ??
    (selected && Object.hasOwn(glazingPresets, selected) ? glazingPresets[selected as GlazingMaterial] : undefined);

  return (
    <div className="ep-material-field">
      <label htmlFor={id}>{label}</label>
      <div className="ep-material-input">
        <span
          aria-hidden="true"
          className="ep-material-swatch"
          style={{ backgroundColor: swatch?.color }}
        />
        <select
          id={id}
          value={selected ?? ''}
          onChange={(event) => onChange(options.find((option) => option === event.target.value))}
        >
          <option value="">{defaultLabel ?? t('material.original')}</option>
          {options.map((option) => <option key={option} value={option}>{t('material.' + option)}</option>)}
        </select>
      </div>
    </div>
  );
}
