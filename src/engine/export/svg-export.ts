import type { Clip, Stroke, SubPath, VectorContext } from './vector-context';

const round = (value: number) => String(Math.round(value * 1000) / 1000);

export function escapeXML(text: string): string {
  return text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function pathData(path: SubPath[]): string {
  return path.map(({ start, segments, closed }) => {
    const parts = segments.map(({ c1, c2, to, straight }) => (straight
      ? `L${round(to.x)} ${round(to.y)}`
      : `C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(to.x)} ${round(to.y)}`));
    return `M${round(start.x)} ${round(start.y)}${parts.join('')}${closed ? 'Z' : ''}`;
  }).join('');
}

function strokeAttributes({ color, alpha, width, dash, cap, join }: Stroke): string {
  return ` stroke="${color}" stroke-width="${round(width)}"` +
    (alpha < 1 ? ` stroke-opacity="${round(alpha)}"` : '') +
    (dash.length ? ` stroke-dasharray="${dash.map(round).join(' ')}"` : '') +
    (cap !== 'butt' ? ` stroke-linecap="${cap}"` : '') +
    (join !== 'miter' ? ` stroke-linejoin="${join}"` : '');
}

/** Write recorded shapes as an SVG page measured in millimeters. */
export function toSVG({ shapes }: VectorContext, page: { width: number; height: number }, title: string): string {
  const clipIds = new Map<Clip, string>();
  const definitions: string[] = [];
  const body: string[] = [];
  let layer: string | null = null;

  /** Id of the innermost clip. Each one is itself cut by the clip around it. */
  const clipId = (clips: Clip[]): string => {
    const last = clips[clips.length - 1];
    let id = clipIds.get(last);
    if (!id) {
      const outer = clips.length > 1 ? ` clip-path="url(#${clipId(clips.slice(0, -1))})"` : '';
      id = `clip${clipIds.size + 1}`;
      clipIds.set(last, id);
      definitions.push(`<clipPath id="${id}"${outer}><path d="${pathData(last.path)}"${last.evenOdd ? ' clip-rule="evenodd"' : ''}/></clipPath>`);
    }
    return id;
  };

  for (const shape of shapes) {
    if (shape.layer !== layer) {
      if (layer !== null) body.push('</g>');
      layer = shape.layer;
      body.push(`<g data-layer="${escapeXML(layer)}">`);
    }
    const clip = shape.clips.length ? ` clip-path="url(#${clipId(shape.clips)})"` : '';
    if (shape.kind === 'path') {
      const { fill, stroke } = shape;
      body.push(`<path d="${pathData(shape.path)}" fill="${fill?.color ?? 'none'}"` +
        (fill && fill.alpha < 1 ? ` fill-opacity="${round(fill.alpha)}"` : '') + (fill?.evenOdd ? ' fill-rule="evenodd"' : '') +
        (stroke ? strokeAttributes(stroke) : '') + `${clip}/>`);
    } else if (shape.kind === 'text') {
      const { at, angle, size, weight, family, align, paint } = shape;
      const x = round(at.x);
      const y = round(at.y);
      const text = `<text x="${x}" y="${y}" font-family="${escapeXML(family.replace(/"/g, "'"))}" font-size="${round(size)}"` +
        (weight !== 400 ? ` font-weight="${weight}"` : '') + (align !== 'left' ? ` text-anchor="${align === 'center' ? 'middle' : 'end'}"` : '') +
        (Math.abs(angle) > 1e-6 ? ` transform="rotate(${round((angle * 180) / Math.PI)} ${x} ${y})"` : '') +
        ` fill="${paint.color}"${paint.alpha < 1 ? ` fill-opacity="${round(paint.alpha)}"` : ''}>${escapeXML(shape.text)}</text>`;
      // A clip on the text itself would turn with it.
      body.push(clip ? `<g${clip}>${text}</g>` : text);
    } else {
      body.push(`<image x="${round(shape.x)}" y="${round(shape.y)}" width="${round(shape.width)}" height="${round(shape.height)}" href="${shape.image.toDataURL('image/png')}"${clip}/>`);
    }
  }
  if (layer !== null) body.push('</g>');

  const { width, height } = page;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}mm" height="${round(height)}mm" viewBox="0 0 ${round(width)} ${round(height)}">`,
    `<title>${escapeXML(title)}</title>`,
    ...(definitions.length ? [`<defs>${definitions.join('')}</defs>`] : []),
    ...body,
    '</svg>',
    '',
  ].join('\n');
}
