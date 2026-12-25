import type { jsPDF } from 'jspdf';
import type { DrawnShape, SubPath, TextShape, VectorContext } from './vector-context';

/** Millimeters in a typographic point. */
const POINT = 25.4 / 72;
const CAPS = { butt: 0, round: 1, square: 2 } as const;
const JOINS = { miter: 0, round: 1, bevel: 2 } as const;

function trace(doc: jsPDF, path: SubPath[]): void {
  for (const { start, segments, closed } of path) {
    doc.moveTo(start.x, start.y);
    for (const { c1, c2, to, straight } of segments) {
      if (straight) doc.lineTo(to.x, to.y);
      else doc.curveTo(c1.x, c1.y, c2.x, c2.y, to.x, to.y);
    }
    if (closed) doc.close();
  }
}

/** Write signs the built-in PDF fonts lack with the closest ones they have. */
function plainText(text: string): string {
  return text.replace(/[‘’′]/g, "'").replace(/[“”″]/g, '"').replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/\s/g, ' ');
}

/** Scripts that the built-in fonts cannot write, such as Greek or Chinese, go in as a small picture. */
function writeAsPicture(doc: jsPDF, { text, at, angle, size, weight, family, align, paint }: TextShape): void {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context for text');
  const font = `${weight} 100px ${family}`;
  ctx.font = font;
  const reach = (ctx.measureText(text).width / 100 + 1) * size;
  const pixelsPerMM = Math.min(24, 3000 / (reach * 2));
  canvas.width = canvas.height = Math.ceil(reach * 2 * pixelsPerMM);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(angle);
  ctx.scale((size * pixelsPerMM) / 100, (size * pixelsPerMM) / 100);
  ctx.font = font;
  ctx.textAlign = align;
  ctx.fillStyle = paint.color;
  ctx.fillText(text, 0, 0);
  doc.addImage(canvas, 'PNG', at.x - reach, at.y - reach, reach * 2, reach * 2, undefined, 'FAST');
}

function write(doc: jsPDF, shape: TextShape): void {
  const text = plainText(shape.text);
  if (/[^\u0020-\u007e\u00a0-\u00ff]/.test(text)) {
    writeAsPicture(doc, shape);
    return;
  }
  const { at, angle, size, bold, align, paint } = shape;
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size / POINT);
  doc.setTextColor(paint.color);
  const width = doc.getStringUnitWidth(text) * size;
  const back = align === 'center' ? width / 2 : align === 'right' ? width : 0;
  doc.text(text, at.x - Math.cos(angle) * back, at.y - Math.sin(angle) * back, { angle: (-angle * 180) / Math.PI });
}

function draw(doc: jsPDF, shape: DrawnShape): void {
  if (shape.kind === 'image') {
    doc.addImage(shape.image, 'PNG', shape.x, shape.y, shape.width, shape.height, undefined, 'FAST');
  } else if (shape.kind === 'text') {
    write(doc, shape);
  } else {
    const { path, fill, stroke } = shape;
    if (fill) {
      doc.setFillColor(fill.color);
      trace(doc, path);
      if (fill.evenOdd) doc.fillEvenOdd();
      else doc.fill();
    }
    if (stroke) {
      doc.setDrawColor(stroke.color);
      doc.setLineWidth(stroke.width);
      doc.setLineCap(CAPS[stroke.cap]);
      doc.setLineJoin(JOINS[stroke.join]);
      doc.setLineDashPattern(stroke.dash, 0);
      trace(doc, path);
      doc.stroke();
    }
  }
}

const alphaOf = (shape: DrawnShape) =>
  shape.kind === 'text' ? shape.paint.alpha : shape.kind === 'path' ? (shape.fill ?? shape.stroke)!.alpha : 1;

/** Write recorded pages, measured in millimeters, as one PDF with real lines and text. */
export async function toPDF(
  pages: VectorContext[], page: { width: number; height: number }, info: { title: string; author: string; language: 'en' | 'es' },
): Promise<Blob> {
  const { jsPDF, GState } = await import('jspdf');
  const orientation = page.width > page.height ? 'l' : 'p';
  const format = [page.width, page.height];
  const doc = new jsPDF({ orientation, unit: 'mm', compress: true, format });
  doc.setProperties({ title: info.title, author: info.author, creator: 'EasyPlans' });
  doc.setLanguage(info.language);

  let alpha = 1;
  pages.forEach(({ shapes }, index) => {
    if (index) doc.addPage(format, orientation);
    // Every page starts opaque.
    alpha = index ? -1 : 1;
    for (const shape of shapes) {
      const next = Math.round(alphaOf(shape) * 1000) / 1000;
      if (next !== alpha) {
        alpha = next;
        doc.setGState(new GState({ opacity: alpha, 'stroke-opacity': alpha }));
      }
      if (shape.clips.length) doc.saveGraphicsState();
      for (const clip of shape.clips) {
        trace(doc, clip.path);
        if (clip.evenOdd) doc.clipEvenOdd();
        else doc.clip();
        doc.discardPath();
      }
      draw(doc, shape);
      if (shape.clips.length) doc.restoreGraphicsState();
    }
  });
  return doc.output('blob');
}
