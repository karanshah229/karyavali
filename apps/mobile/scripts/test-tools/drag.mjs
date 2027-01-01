/** Drags files from the computer over a page, through the browser itself (Chrome and Edge only). */

/** `over` and `drop` take a locator and aim at its middle; `cancel` leaves the window. */
export async function dragFiles(page, paths) {
  const client = await page.context().newCDPSession(page);
  const data = { items: [], files: paths, dragOperationsMask: 1 };
  let at = { x: 0, y: 0 };
  let entered = false;
  let keep;
  const send = (type) => client.send('Input.dispatchDragEvent', { type, ...at, data });
  const end = async () => {
    clearInterval(keep);
    await client.detach();
  };
  return {
    async over(locator) {
      const box = await locator.boundingBox();
      at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      if (!entered) await send('dragEnter');
      entered = true;
      await send('dragOver');
      // A real drag goes on sending these while the mouse is still.
      clearInterval(keep);
      keep = setInterval(() => void send('dragOver').catch(() => {}), 300);
    },
    async drop() {
      clearInterval(keep);
      await send('drop');
      await end();
    },
    async cancel() {
      clearInterval(keep);
      await send('dragCancel');
      await end();
    },
  };
}

/** A paste as a browser sends it; true: the page took it, false: left to the browser. */
export function paste(locator, { files = [], text = '', html = '' }) {
  return locator.evaluate(
    (el, data) => {
      const dt = new DataTransfer();
      if (data.text) dt.setData('text/plain', data.text);
      if (data.html) dt.setData('text/html', data.html);
      for (const { name, type, base64 } of data.files) {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        dt.items.add(new File([bytes], name, { type }));
      }
      return !el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
      );
    },
    { files, text, html },
  );
}
