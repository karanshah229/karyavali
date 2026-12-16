import { S } from '@/i18n';

import { createDomDialog } from './dom-dialog';

const OUTPUT = 1024;
const MAX_ZOOM = 4;
const STEP = 16;

export type CropView = { x: number; y: number; zoom: number };

/**
 * Keeps the photo covering the whole square. `x` / `y`: the photo's centre relative to the square's,
 * in square widths; `ratio` = photo width / height.
 */
export function clampCrop(view: CropView, ratio: number): CropView {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
  const spareX = (Math.max(1, ratio) * zoom - 1) / 2;
  const spareY = (Math.max(1, 1 / ratio) * zoom - 1) / 2;
  const clamp = (value: number, spare: number) => Math.min(spare, Math.max(-spare, value)) || 0;
  return { zoom, x: clamp(view.x, spareX), y: clamp(view.y, spareY) };
}

/** Square crop: drag (or arrow keys) to move, slider or wheel to zoom. Null when cancelled. */
export async function cropSquare(uri: string): Promise<string | null> {
  const image = new Image();
  image.src = uri;
  await image.decode();
  const ratio = image.naturalWidth / image.naturalHeight;

  return new Promise((resolve) => {
    let result: string | null = null;
    const dialog = createDomDialog(S.web.cropTitle, () => resolve(result));
    const c = dialog.colors;
    let view: CropView = { x: 0, y: 0, zoom: 1 };

    const title = document.createElement('h2');
    title.textContent = S.web.cropTitle;
    title.style.cssText = 'margin:0 0 12px;font-size:20px;line-height:28px;font-weight:600';

    const frame = document.createElement('div');
    frame.tabIndex = 0;
    frame.setAttribute('role', 'application');
    frame.setAttribute('aria-label', S.web.cropHint);
    frame.style.cssText =
      'position:relative;width:min(320px,76vw);aspect-ratio:1;margin:0 auto;overflow:hidden;border-radius:50%;background:#000;cursor:grab;touch-action:none';
    image.alt = '';
    image.draggable = false;
    image.style.cssText = 'position:absolute;left:50%;top:50%;max-width:none';
    frame.append(image);

    const zoom = document.createElement('input');
    zoom.type = 'range';
    zoom.min = '1';
    zoom.max = String(MAX_ZOOM);
    zoom.step = '0.05';
    zoom.setAttribute('aria-label', S.web.cropZoom);
    zoom.style.cssText = `display:block;width:min(320px,76vw);height:48px;margin:8px auto 0;accent-color:${c.primary}`;

    const size = () => frame.clientWidth || 320;
    const draw = (next: CropView) => {
      view = clampCrop(next, ratio);
      zoom.value = String(view.zoom);
      const s = size();
      image.style.width = `${Math.max(1, ratio) * view.zoom * s}px`;
      image.style.height = `${Math.max(1, 1 / ratio) * view.zoom * s}px`;
      image.style.transform = `translate(calc(-50% + ${view.x * s}px), calc(-50% + ${view.y * s}px))`;
    };

    frame.addEventListener('pointerdown', (e) => frame.setPointerCapture(e.pointerId));
    frame.addEventListener('pointermove', (e) => {
      if (!e.buttons) return;
      draw({ ...view, x: view.x + e.movementX / size(), y: view.y + e.movementY / size() });
    });
    frame.addEventListener('wheel', (e) => {
      e.preventDefault();
      draw({ ...view, zoom: view.zoom * Math.exp(-e.deltaY * 0.002) });
    });
    frame.addEventListener('keydown', (e) => {
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
        e.key
      ];
      if (!move) return;
      e.preventDefault();
      const by = STEP / size();
      draw({ ...view, x: view.x + (move[0] ?? 0) * by, y: view.y + (move[1] ?? 0) * by });
    });
    zoom.addEventListener('input', () => draw({ ...view, zoom: Number(zoom.value) }));

    const cancel = dialog.button(S.common.cancel, 'plain');
    cancel.addEventListener('click', dialog.close);
    const done = dialog.button(S.common.done, 'primary');
    done.addEventListener('click', () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = OUTPUT;
      const w = Math.max(1, ratio) * view.zoom * OUTPUT;
      const h = Math.max(1, 1 / ratio) * view.zoom * OUTPUT;
      canvas
        .getContext('2d')
        ?.drawImage(
          image,
          (OUTPUT - w) / 2 + view.x * OUTPUT,
          (OUTPUT - h) / 2 + view.y * OUTPUT,
          w,
          h,
        );
      canvas.toBlob(
        (blob) => {
          if (blob) result = URL.createObjectURL(blob);
          dialog.close();
        },
        'image/jpeg',
        0.92,
      );
    });

    dialog.element.append(title, frame, zoom, dialog.actions(cancel, done));
    dialog.show(frame);
    draw(view);
  });
}
