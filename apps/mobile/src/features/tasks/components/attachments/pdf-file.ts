/** Pure rules for showing a PDF in the viewer on the web (KD-33). */

const latin1 = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

/**
 * Whether the bytes are a PDF the viewer can show. The stored type is whatever the uploader's
 * device said, so the content decides: "%PDF-" near the start, as PDF readers require. Files with
 * a password are left out: the browser would ask for it inside the PDF, where the viewer does not
 * leave the keyboard.
 */
export function isShowablePdf(bytes: Uint8Array): boolean {
  return latin1(bytes.subarray(0, 1024)).includes('%PDF-') && !latin1(bytes).includes('/Encrypt');
}

/** How soon after Tab the PDF must take the keyboard for Tab to be the reason. */
const TAB_MS = 500;

/**
 * Whether the viewer takes the keyboard back when the PDF gets it. Always (a click in the PDF, or
 * the PDF itself while it loads), so the arrow keys and Escape keep working; not when the person
 * went in with Tab, to scroll the PDF with the keyboard. Tab leads out again.
 */
export function takesKeyboardBack(nowMs: number, lastTabMs: number | null): boolean {
  return lastTabMs === null || nowMs - lastTabMs > TAB_MS;
}
