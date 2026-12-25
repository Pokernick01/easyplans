import type { Point } from '@/types/geometry';
import type { Segment, SubPath, VectorContext } from './vector-context';

/**
 * DXF in the R12 dialect, which every CAD program reads. One unit is one
 * meter. DXF measures y upward, so the plan is turned over on the way out.
 */

/** AutoCAD color numbers for each kind of element. 7 is black on white, white on black. */
const COLORS: Record<string, number> = {
  wall: 7, door: 3, window: 5, room: 9, stair: 6, furniture: 8, shape: 4, dimension: 1, text: 2, archline: 30,
};
/** Height of a capital letter as a share of the text size. */
const CAP_HEIGHT = 0.7;
const CURVE_PIECES = 8;

const number = (value: number) => {
  const text = (Math.round(value * 1e6) / 1e6).toString();
  return text.includes('.') || text.includes('e') ? text : `${text}.0`;
};

/** R12 names take capitals, digits, `-`, `_` and `$`. */
export function toLayerName(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9_$-]+/g, '_').slice(0, 31) || '0';
}

/** Letters outside ASCII are written as codes, since R12 has no Unicode. */
export function escapeText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/%%/g, '% %')
    .replace(/[^\u0020-\u007e]/g, (letter) => `\\U+${letter.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
}

function curvePoint(from: Point, { c1, c2, to }: Segment, share: number): Point {
  const rest = 1 - share;
  const [a, b, c, d] = [rest ** 3, 3 * rest * rest * share, 3 * rest * share * share, share ** 3];
  return { x: a * from.x + b * c1.x + c * c2.x + d * to.x, y: a * from.y + b * c1.y + c * c2.y + d * to.y };
}

/** Corners of an outline. Arcs stay arcs: the bulge bends the side that follows the corner. */
function vertices({ start, segments }: SubPath): Array<Point & { bulge: number }> {
  const list = [{ ...start, bulge: 0 }];
  let from = start;
  for (const segment of segments) {
    if (!segment.straight && segment.bulge === undefined) {
      for (let i = 1; i <= CURVE_PIECES; i++) list.push({ ...curvePoint(from, segment, i / CURVE_PIECES), bulge: 0 });
    } else if (Math.hypot(segment.to.x - from.x, segment.to.y - from.y) > 1e-7) {
      list[list.length - 1].bulge = -(segment.bulge ?? 0);
      list.push({ ...segment.to, bulge: 0 });
    }
    from = segment.to;
  }
  return list;
}

export function toDXF({ shapes }: VectorContext, layerNames: Record<string, string>): string {
  const lines: string[] = [];
  const add = (...pairs: Array<[number, string | number]>) => {
    for (const [code, value] of pairs) lines.push(String(code).padStart(3), typeof value === 'number' ? number(value) : value);
  };
  const lineTypes = new Map<string, { name: string; dash: number[] }>();
  const used = new Set<string>();
  const seen = new Set<string>();
  const body: Array<() => void> = [];

  const lineType = (dash: number[]): string => {
    if (!dash.length) return 'BYLAYER';
    const key = dash.map((part) => part.toFixed(4)).join(' ');
    let entry = lineTypes.get(key);
    if (!entry) {
      entry = { name: `EP_DASH_${lineTypes.size + 1}`, dash };
      lineTypes.set(key, entry);
    }
    return entry.name;
  };

  for (const shape of shapes) {
    // Clipped shapes are fill patterns, which would only be loose lines in CAD.
    if (shape.clips.length || shape.kind === 'image') continue;
    const layer = toLayerName(layerNames[shape.layer] ?? shape.layer);
    if (shape.kind === 'text') {
      const { at, angle, size, align } = shape;
      used.add(shape.layer);
      body.push(() => add(
        [0, 'TEXT'], [8, layer], [10, at.x], [20, -at.y], [30, 0], [40, size * CAP_HEIGHT], [1, escapeText(shape.text)],
        [50, (-angle * 180) / Math.PI], [72, align === 'left' ? '0' : align === 'center' ? '1' : '2'],
        ...(align === 'left' ? [] : [[11, at.x], [21, -at.y], [31, 0]] as Array<[number, number]>),
      ));
      continue;
    }
    for (const path of shape.path) {
      const points = vertices(path);
      if (points.length < 2) continue;
      const first = points[0];
      const last = points[points.length - 1];
      const returns = points.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6;
      if (returns) points.pop();
      const closed = path.closed || returns || Boolean(shape.fill);
      // A fill and its outline are the same line here.
      const key = `${layer} ${closed} ${points.map((p) => `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.bulge.toFixed(4)}`).join(' ')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      used.add(shape.layer);
      const style = lineType(shape.stroke?.dash ?? []);
      const common: Array<[number, string]> = [[8, layer], ...(style === 'BYLAYER' ? [] : [[6, style]] as Array<[number, string]>)];
      body.push(() => {
        if (points.length === 2 && !first.bulge) {
          add([0, 'LINE'], ...common, [10, first.x], [20, -first.y], [30, 0], [11, points[1].x], [21, -points[1].y], [31, 0]);
          return;
        }
        add([0, 'POLYLINE'], ...common, [66, '1'], [10, 0], [20, 0], [30, 0], [70, closed ? '1' : '0']);
        for (const { x, y, bulge } of points) {
          add([0, 'VERTEX'], [8, layer], [10, x], [20, -y], [30, 0], ...(bulge ? [[42, bulge]] as Array<[number, number]> : []));
        }
        add([0, 'SEQEND'], [8, layer]);
      });
    }
  }

  const layers = new Map([...used].map((layer) => [toLayerName(layerNames[layer] ?? layer), COLORS[layer] ?? 7]));
  add([0, 'SECTION'], [2, 'HEADER'], [9, '$ACADVER'], [1, 'AC1009'], [0, 'ENDSEC']);
  add([0, 'SECTION'], [2, 'TABLES']);
  add([0, 'TABLE'], [2, 'LTYPE'], [70, String(lineTypes.size + 1)]);
  add([0, 'LTYPE'], [2, 'CONTINUOUS'], [70, '0'], [3, 'Solid line'], [72, '65'], [73, '0'], [40, 0]);
  for (const { name, dash } of lineTypes.values()) {
    add([0, 'LTYPE'], [2, name], [70, '0'], [3, name], [72, '65'], [73, String(dash.length)], [40, dash.reduce((sum, part) => sum + part, 0)]);
    dash.forEach((part, i) => add([49, i % 2 ? -part : part]));
  }
  add([0, 'ENDTAB']);
  add([0, 'TABLE'], [2, 'LAYER'], [70, String(layers.size + 1)]);
  for (const [name, color] of [['0', 7] as const, ...layers]) add([0, 'LAYER'], [2, name], [70, '0'], [62, String(color)], [6, 'CONTINUOUS']);
  add([0, 'ENDTAB'], [0, 'ENDSEC']);
  add([0, 'SECTION'], [2, 'ENTITIES']);
  for (const entity of body) entity();
  add([0, 'ENDSEC'], [0, 'EOF']);
  return `${lines.join('\r\n')}\r\n`;
}
