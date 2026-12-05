import { useTranslation } from '@/utils/i18n';
import type { WalkDirection } from '@/renderer/webgl/walk-camera';

const keys: { direction: WalkDirection; rotation: number }[] = [
  { direction: 'forward', rotation: 0 },
  { direction: 'left', rotation: -90 },
  { direction: 'back', rotation: 180 },
  { direction: 'right', rotation: 90 },
];

export function WalkPad({
  step, input,
}: {
  step: (direction: WalkDirection) => void;
  input: (key: string, direction: WalkDirection | null) => void;
}) {
  const t = useTranslation();
  return (
    <div className="ep-walk-pad" role="group" aria-label={t('walk.controls')}>
      {keys.map(({ direction, rotation }) => (
        <button
          type="button"
          key={direction}
          className={'ep-walk-key ep-walk-key-' + direction}
          aria-label={t('walk.' + direction)}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            step(direction);
            input('pad:' + event.pointerId, direction);
          }}
          onPointerUp={(event) => input('pad:' + event.pointerId, null)}
          onPointerCancel={(event) => input('pad:' + event.pointerId, null)}
          onLostPointerCapture={(event) => input('pad:' + event.pointerId, null)}
          onClick={(event) => { if (event.detail === 0) step(direction); }}
        >
          <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ transform: 'rotate(' + rotation + 'deg)' }}>
            <path d="M10 16V4m-5 5 5-5 5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ))}
    </div>
  );
}
