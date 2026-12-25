import type { Ref } from 'react';
import { Icon } from './icons';
import type { IconName } from './icons';

interface IconButtonProps {
  icon: IconName;
  label: string;
  /** Keys shown in the tooltip. */
  shortcut?: string;
  /** Set for on/off buttons. */
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  tip?: 'top' | 'bottom' | 'right' | 'left';
  size?: number;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ icon, label, shortcut, active, disabled, onClick, tip = 'bottom', size = 18, className = '', ref }: IconButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      className={`ep-tool-btn ${active ? 'active' : ''} ${className}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      data-tip={shortcut ? `${label}  ${shortcut}` : label}
      data-tip-side={tip}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}
