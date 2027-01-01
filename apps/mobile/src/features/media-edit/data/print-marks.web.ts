import { canvasOf, type Raster } from './engine.web';
import { marksOf, type Edit } from '../domain/edits';
import { placeOf } from '../domain/place';
import { FONT_FAMILY, shapesOf, type Shape } from '../domain/shapes';

function draw(context: CanvasRenderingContext2D, shape: Shape): void {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  switch (shape.kind) {
    case 'block':
      context.fillStyle = shape.color;
      context.fillRect(shape.x, shape.y, shape.w, shape.h);
      return;
    case 'line':
      context.strokeStyle = shape.color;
      context.lineWidth = shape.width;
      context.stroke(new Path2D(shape.d));
      return;
    case 'text':
      context.save();
      context.translate(shape.cx, shape.cy);
      context.rotate((shape.turn * Math.PI) / 180);
      context.translate(-shape.cx, -shape.cy);
      context.font = `bold ${shape.size}px ${FONT_FAMILY}`;
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.strokeStyle = shape.edge;
      context.lineWidth = shape.edgeWidth;
      context.fillStyle = shape.color;
      for (const { text, x, y } of shape.lines) context.strokeText(text, x, y);
      for (const { text, x, y } of shape.lines) context.fillText(text, x, y);
      context.restore();
  }
}

/** See print-marks.ts. Browsers draw straight onto a canvas. */
export async function printMarks(
  picture: Raster,
  edit: Edit,
  _seeThrough: boolean,
): Promise<Raster> {
  const { canvas, context } = canvasOf(picture);
  context.drawImage(picture.canvas, 0, 0);
  for (const shape of shapesOf(marksOf(edit), placeOf(edit, picture))) draw(context, shape);
  return { width: picture.width, height: picture.height, canvas };
}
