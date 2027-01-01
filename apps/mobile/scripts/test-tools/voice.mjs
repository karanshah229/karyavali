/**
 * Voice notes in a browser (KD-87), with Chrome's fake microphone (a beep every second): the
 * browser has to be started with `FAKE_MICROPHONE`.
 */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';

import { BufferSource, EncodedPacketSink, Input, MP4 } from 'mediabunny';

export const FAKE_MICROPHONE = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
];

const shown = (page) => (testId) => page.getByTestId(testId).filter({ visible: true });
/** "0:03" as seconds. */
const seconds = (clock) => {
  const [minutes, rest] = clock.split(':').map(Number);
  return minutes * 60 + rest;
};

/**
 * As on first use. The fake microphone is allowed from the start, and a context that was given other
 * permissions refuses it, so the browser is made to say that it would ask.
 */
export async function firstUse(page) {
  await page.evaluate(() => {
    navigator.permissions.query = async () => ({ state: 'prompt' });
  });
}

/** The recorder is open: lets it use the microphone if it asks, and waits until it records. */
export async function startRecording(page, { onAsk } = {}) {
  const id = shown(page);
  await id('voice.sheet').waitFor();
  await id('voice.allow').or(id('voice.clock')).first().waitFor();
  if (await id('voice.allow').count()) {
    await onAsk?.();
    await id('voice.allow').click();
  }
  await id('voice.clock').waitFor();
}

/** One of the recorder's buttons. A press in the first 600 ms of a step counts as a double tap. */
export async function pressVoice(page, button) {
  const found = shown(page)(`voice.${button}`);
  await found.waitFor();
  await page.waitForTimeout(700);
  await found.click();
}

/** Waits until at least this much is recorded. */
export async function recordFor(page, atLeast) {
  await page.waitForFunction((wanted) => {
    const clock = document.querySelector('[data-testid="voice.clock"]')?.textContent ?? '0:00';
    const [minutes, rest] = clock.split(':').map(Number);
    return minutes * 60 + rest >= wanted;
  }, atLeast);
}

export const recorded = async (page) => seconds(await shown(page)('voice.clock').textContent());

/** Chrome never hides a page in a test: says that it is hidden, and that it is back. */
export async function leaveAndComeBack(page) {
  for (const state of ['hidden', 'visible'])
    await page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await page.evaluate(() => delete document.visibilityState);
}

/** What a voice note's file is: its codec, channels, length and bits a second. */
export async function inspectVoice(bytes) {
  const input = new Input({ source: new BufferSource(bytes), formats: [MP4] });
  const track = await input.getPrimaryAudioTrack();
  assert.ok(track, 'the file has sound');
  let size = 0;
  for await (const packet of new EncodedPacketSink(track).packets()) size += packet.byteLength;
  const duration = await input.computeDuration();
  const at = (box) => Buffer.from(bytes).indexOf(box);
  return {
    codec: track.codec,
    channels: track.numberOfChannels,
    duration,
    kbps: Math.round((size * 8) / duration / 1000),
    // The index before the sound: it plays before all of it has arrived.
    indexFirst: at('moov') > 0 && at('moov') < at('mdat'),
    inPieces: at('moof') >= 0,
  };
}
