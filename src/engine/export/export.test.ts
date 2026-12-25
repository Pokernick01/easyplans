import { beforeEach, describe, expect, it } from 'vitest';
import { box, byId, dimension, door, elements, furniture, openPlan, stair, wall, windowOn } from '@/test/plan';
import type { AnyElement } from '@/types/elements';
import { allStamps } from '@/library';
import { openSamplePlan } from '@/commands/sample';
import { collectDrawing, drawSheet, fitsAt, getPrintScale, layoutSheet, suggestScale } from './sheet';
import type { Sheet, SheetOptions } from './sheet';
import { drawingToDXF } from './export-plan';
import { escapeText, toLayerName } from './dxf-export';
import { escapeXML, toSVG } from './svg-export';
import { toPDF } from './pdf-export';
import { VectorContext } from './vector-context';
import type { PathShape } from './vector-context';

const options: SheetOptions = { paperSize: 'A4', orientation: 'landscape', titleBlock: true, compass: true, transparent: false };
const drawing = (list: Record<string, AnyElement> = byId(box(5, 4)), dimensions = true) => collectDrawing(list, 'm', dimensions)!;

function sheet(content = drawing(), change: Partial<Sheet> = {}): Sheet {
  return {
    options, content, scale: '1:50', frontDirection: 'south', northAngle: 0,
    text: { projectName: 'Casa <A> & Peña', author: 'Ana', date: '01/02/2026', floorName: 'Planta baja' }, ...change,
  };
}
function record(page: Sheet): VectorContext {
  const vector = new VectorContext();
  drawSheet(vector.canvas2d, page, (layer) => { vector.layer = layer; });
  return vector;
}

/** Group codes and values of a DXF file. */
function pairs(dxf: string): Array<[number, string]> {
  const lines = dxf.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  expect(lines.length % 2).toBe(0);
  return Array.from({ length: lines.length / 2 }, (_, i) => [Number(lines[i * 2]), lines[i * 2 + 1]]);
}

beforeEach(() => openPlan());

describe('scales', () => {
  it('reads ratios', () => {
    expect(getPrintScale('1:100')).toBe(10);
    expect(getPrintScale(' 1:20 ')).toBe(50);
    for (const bad of ['', '1:0', 'abc', '2:1', '1:-5']) expect(getPrintScale(bad)).toBeNull();
  });

  it('suggests the largest usual scale that fits the paper', () => {
    const layout = layoutSheet(options);
    const plan = drawing(byId(box(10, 8)));
    const scale = suggestScale([plan], layout)!;
    const denominator = Number(scale.slice(2));
    expect(fitsAt(plan, layout, 1000 / denominator)).toBe(true);
    expect(denominator).toBeGreaterThanOrEqual(50);
    expect(suggestScale([drawing(byId(box(9000, 8000)))], layout)).toBeNull();
  });

  it('prints walls at their true length on paper', () => {
    const shapes = record(sheet(drawing(), { scale: '1:50' })).shapes.filter((shape): shape is PathShape => shape.kind === 'path' && shape.layer === 'wall');
    const xs = shapes.flatMap((shape) => shape.path.flatMap((path) => [path.start.x, ...path.segments.map((segment) => segment.to.x)]));
    // 5 m between centerlines plus a 0.2 m wall, at 20 mm per meter.
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(5.2 * 20, 2);
  });

  it('keeps the drawing out of the title block', () => {
    for (const paperSize of ['A4', 'A3', 'Letter'] as SheetOptions['paperSize'][]) {
      for (const orientation of ['landscape', 'portrait'] as const) {
        const { page, area, band } = layoutSheet({ ...options, paperSize, orientation });
        expect(area.y + area.height).toBeLessThanOrEqual(band!.y);
        expect(band!.y + band!.height).toBeLessThan(page.height);
      }
    }
  });
});

describe('what is printed', () => {
  it('leaves out hidden elements and, when asked, dimensions', () => {
    const list = byId([...box(5, 4), dimension('d', 0, 0, 5, 0), furniture('f', 2, 2, { visible: false })]);
    expect(collectDrawing(list, 'm', false)!.data.dimensions ?? []).toHaveLength(0);
    expect(collectDrawing(list, 'm', true)!.data.dimensions).toHaveLength(1);
    expect(collectDrawing(byId([furniture('f', 2, 2, { visible: false })]), 'm', true)).toBeNull();
    expect(collectDrawing({}, 'm', true)).toBeNull();
  });
});

describe('the recording canvas', () => {
  it('applies nested transforms', () => {
    const vector = new VectorContext();
    vector.translate(10, 20);
    vector.save();
    vector.rotate(Math.PI / 2);
    vector.scale(2, 2);
    vector.beginPath();
    vector.moveTo(1, 0);
    vector.lineTo(2, 0);
    vector.lineWidth = 3;
    vector.canvas2d.stroke();
    vector.restore();
    const [shape] = vector.shapes as PathShape[];
    expect(shape.path[0].start.x).toBeCloseTo(10);
    expect(shape.path[0].start.y).toBeCloseTo(22);
    expect(shape.path[0].segments[0].to.y).toBeCloseTo(24);
    expect(shape.stroke!.width).toBeCloseTo(6);
    expect(vector.lineWidth).toBe(1);
  });

  it.each(allStamps.map((stamp) => [stamp.id, stamp] as const))('draws the symbol %s with finite coordinates', (_id, stamp) => {
    const vector = new VectorContext();
    stamp.draw(vector.canvas2d, 1.2, 0.8);
    expect(vector.shapes.length).toBeGreaterThan(0);
    for (const shape of vector.shapes) {
      if (shape.kind !== 'path') continue;
      for (const { start, segments } of shape.path) {
        for (const { x, y } of [start, ...segments.map((segment) => segment.to)]) {
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
        }
      }
    }
  });
});

describe('SVG', () => {
  it('is sized in millimeters and escapes what people type', () => {
    const page = sheet();
    const svg = toSVG(record(page), layoutSheet(page.options).page, page.text.projectName);
    expect(svg).toMatch(/width="297mm" height="210mm"/);
    expect(svg).toContain('Casa &lt;A&gt; &amp; Peña');
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(escapeXML('<a b="c">&\'')).not.toMatch(/[<>"]/);
  });
});

describe('DXF', () => {
  const list = () => byId([
    ...box(5, 4), door('d', 'top', 0.5), windowOn('w', 'left', 0.5), furniture('f', 2, 2), stair('s', 1, 1), dimension('m', 0, 0, 5, 0),
  ]);

  it('is a well-formed file with a layer per element type', () => {
    const file = pairs(drawingToDXF(drawing(list()), '1:50'));
    expect(file.at(-1)).toEqual([0, 'EOF']);
    expect(file.filter(([code, value]) => code === 0 && value === 'SECTION')).toHaveLength(file.filter(([code, value]) => code === 0 && value === 'ENDSEC').length);
    const layers = new Set(file.filter(([code]) => code === 8).map(([, value]) => value));
    expect(layers.size).toBeGreaterThanOrEqual(6);
    for (const [code, value] of file) {
      if ((code >= 10 && code < 60) || code === 210) expect(Number.isFinite(Number(value)), `${code} ${value}`).toBe(true);
    }
  });

  it('is in meters, with y pointing up', () => {
    const file = pairs(drawingToDXF(drawing(), '1:100'));
    const start = file.findIndex(([code, value]) => code === 2 && value === 'ENTITIES');
    const range = (code: number) => {
      const values = file.slice(start).filter((pair) => pair[0] === code).map(([, value]) => Number(value));
      return [Math.min(...values.filter((value) => value !== 0)), Math.max(...values)];
    };
    expect(range(10)[1]).toBeCloseTo(5.1, 3);
    expect(range(20)[0]).toBeCloseTo(-4.1, 3);
  });

  it('writes names and notes any CAD program can read', () => {
    expect(toLayerName('Cocina/Baño: 1')).toMatch(/^[A-Z0-9_$-]+$/i);
    expect(escapeText('Baño 5 m²')).not.toMatch(/[^\x20-\x7e]/);
  });
});

describe('PDF', () => {
  it('has a page per floor and keeps text as text', async () => {
    const page = sheet();
    const blob = await toPDF([record(page), record(page)], layoutSheet(page.options).page, { title: 'Casa', author: 'Ana', language: 'es' });
    const text = new TextDecoder('latin1').decode(await blob.arrayBuffer());
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text.match(/\/Type \/Page\b/g)).toHaveLength(2);
    expect(text).toMatch(/\/MediaBox \[0 0 841\.8\d* 595\.2\d*\]/);
    expect(text).not.toMatch(/\/Subtype \/Image/);
  });
});

it('exports the sample house in every vector format', () => {
  openSamplePlan();
  const plan = drawing(elements());
  const page = sheet(plan, { scale: suggestScale([plan], layoutSheet(options)) });
  expect(toSVG(record(page), layoutSheet(options).page, 'x')).not.toMatch(/NaN|undefined/);
  expect(drawingToDXF(plan, '1:75')).not.toMatch(/NaN|undefined|Infinity/);
});

it('leaves the wall out of the opening', () => {
  const vector = record(sheet(drawing(byId([wall('a', 0, 0, 5, 0), door('d', 'a', 0.5, 1)]))));
  const filled = vector.shapes.filter((shape): shape is PathShape => shape.kind === 'path' && shape.layer === 'wall' && !!shape.fill);
  expect(filled.flatMap((shape) => shape.path)).toHaveLength(2);
});
