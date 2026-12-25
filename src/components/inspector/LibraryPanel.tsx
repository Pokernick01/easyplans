import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StampCategory, StampDefinition } from '@/types/library';
import { allStamps, getStampsByCategory } from '@/library';
import { modelAssets } from '@/library/model-assets';
import type { ModelGroup } from '@/library/model-assets';
import { categories } from '@/library/categories';
import { searchStamps } from '@/library/search';
import type { CategoryInfo } from '@/library/categories';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';

/** Draws a symbol onto a small canvas. */
function StampThumbnail({ stamp, size = 48 }: { stamp: StampDefinition; size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);

    // Compute scale to fit stamp into the thumbnail with some padding
    const padding = 4;
    const availW = size - padding * 2;
    const availH = size - padding * 2;
    const scaleX = availW / stamp.width;
    const scaleY = availH / stamp.depth;
    const sc = Math.min(scaleX, scaleY);

    // Center the stamp
    const drawW = stamp.width * sc;
    const drawH = stamp.depth * sc;
    const offX = padding + (availW - drawW) / 2;
    const offY = padding + (availH - drawH) / 2;

    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(sc, sc);
    stamp.draw(ctx, stamp.width, stamp.depth);
    ctx.restore();
  }, [stamp, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: size,
        height: size,
        borderRadius: 4,
        background: '#fff',
      }}
    />
  );
}

function ModelThumbnail({ stamp }: { stamp: StampDefinition }) {
  const model = modelAssets[stamp.id];
  const [missing, setMissing] = useState(false);
  if (!model || missing) return <StampThumbnail stamp={stamp} size={48} />;
  return (
    <img
      className="ep-model-thumbnail"
      src={import.meta.env.BASE_URL + 'models/' + model.file + '.webp'}
      width={106}
      height={71}
      loading="lazy"
      alt=""
      onError={() => setMissing(true)}
    />
  );
}

const modelGroups: ('all' | ModelGroup)[] = ['all', 'interior', 'vehicles', 'landscape'];

export function LibraryPanel() {
  const modelView = useUIStore((s) => s.viewMode === 'isometric');
  const [activeCategory, setActiveCategory] = useState<StampCategory | 'models'>(modelView ? 'models' : 'furniture');
  const [modelGroup, setModelGroup] = useState<'all' | ModelGroup>('all');
  const [search, setSearch] = useState('');
  const setTool = useUIStore((s) => s.setTool);
  const setActiveStamp = useUIStore((s) => s.setActiveStamp);
  const activeStampId = useUIStore((s) => s.activeTool === 'stamp' ? s.activeStampId : null);
  const lang = useUIStore((s) => s.language);
  const t = useTranslation();

  const stamps = useMemo(() => {
    const candidates = activeCategory === 'models' ? allStamps.filter((stamp) => {
      const model = modelAssets[stamp.id];
      return model && (modelGroup === 'all' || (model.group ?? 'interior') === modelGroup);
    }) : getStampsByCategory(activeCategory);
    if (!search.trim()) return candidates;
    // The whole library is searched; what is in the open tab comes first.
    const here = new Set(candidates);
    const found = searchStamps(search);
    return [...found.filter((stamp) => here.has(stamp)), ...found.filter((stamp) => !here.has(stamp))];
  }, [activeCategory, modelGroup, search]);

  const handleStampClick = useCallback(
    (stampId: string) => {
      setActiveStamp(stampId);
      setTool('stamp');
      const ui = useUIStore.getState();
      if (ui.isMobile && ui.rightSidebarOpen) ui.toggleRightSidebar();
    },
    [setActiveStamp, setTool],
  );

  const catName = (cat: CategoryInfo) => lang === 'en' ? cat.name : cat.nameEs;

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      {/* Category tabs */}
      <div className="ep-library-tabs">
        <button
          type="button"
          onClick={() => setActiveCategory('models')}
          className={`ep-tab ep-library-tab ${activeCategory === 'models' ? 'active' : ''}`}
          aria-pressed={activeCategory === 'models'}
        >
          {t('viewer.models')}
        </button>
        {categories.map((cat: CategoryInfo) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setActiveCategory(cat.id)}
            className={`ep-tab ep-library-tab ${activeCategory === cat.id ? 'active' : ''}`}
            aria-pressed={activeCategory === cat.id}
            title={catName(cat)}
          >
            {catName(cat)}
          </button>
        ))}
      </div>

      <div className="ep-library-controls">
        <input
          type="search"
          aria-label={t('library.search')}
          placeholder={t('library.search')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {activeCategory === 'models' && (
          <div className="ep-model-filters" role="group" aria-label={t('library.modelGroups')}>
            {modelGroups.map((group) => (
              <button
                key={group}
                type="button"
                onClick={() => setModelGroup(group)}
                aria-pressed={modelGroup === group}
              >{t('library.group.' + group)}</button>
            ))}
          </div>
        )}
      </div>

      {/* Stamp grid */}
      <div className="ep-library-results flex-1 overflow-y-auto">
        <div className="grid grid-cols-2 gap-2">
          {stamps.map((stamp) => (
            <button
              key={stamp.id}
              type="button"
              onClick={() => handleStampClick(stamp.id)}
              aria-pressed={activeStampId === stamp.id}
              className={`ep-stamp-item flex flex-col items-center gap-1 p-2 rounded transition-colors ${activeStampId === stamp.id ? 'selected' : ''}`}
            >
              {activeCategory === 'models' ? <ModelThumbnail stamp={stamp} /> : <StampThumbnail stamp={stamp} size={48} />}
              <span className="text-xs text-center leading-tight">
                {lang === 'en' ? stamp.name : stamp.nameEs}
              </span>
            </button>
          ))}
          {stamps.length === 0 && (
            <div className="col-span-2 text-center py-4">
              <p className="ep-note">{t(search.trim() ? 'library.noMatches' : 'ui.noItems')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
