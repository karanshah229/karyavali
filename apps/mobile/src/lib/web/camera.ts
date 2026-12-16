import * as ImagePicker from 'expo-image-picker';

import { S } from '@/i18n';

import { createDomDialog } from './dom-dialog';

export type Photo = { uri: string; width: number; height: number };
export type CameraResult =
  { kind: 'photo'; photo: Photo } | { kind: 'canceled' } | { kind: 'denied' };

const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;

async function fromFileChooser(): Promise<CameraResult> {
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return { kind: 'canceled' };
  return { kind: 'photo', photo: { uri: asset.uri, width: asset.width, height: asset.height } };
}

/**
 * "Take photo". Phones and tablets open their own camera through the file input; computers get the
 * webcam in a dialog, or the file chooser when there is no webcam.
 */
export async function takePhoto(): Promise<CameraResult> {
  if (isTouchDevice() || !navigator.mediaDevices?.getUserMedia) return fromFileChooser();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
  } catch (error) {
    const name = (error as { name?: string }).name;
    return name === 'NotAllowedError' ? { kind: 'denied' } : fromFileChooser();
  }
  return new Promise((resolve) => {
    let result: CameraResult = { kind: 'canceled' };
    let lost = false;
    const dialog = createDomDialog(S.web.takePhoto, () => {
      stream.getTracks().forEach((track) => track.stop());
      resolve(lost ? fromFileChooser() : result);
    });
    // The webcam was unplugged or taken by another app: without this the photo would be black.
    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      lost = true;
      dialog.close();
    });
    const video = document.createElement('video');
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    video.setAttribute('aria-label', S.web.takePhoto);
    video.style.cssText =
      'display:block;width:100%;max-height:60vh;border-radius:8px;background:#000;object-fit:contain';
    const cancel = dialog.button(S.common.cancel, 'plain');
    cancel.addEventListener('click', dialog.close);
    const shoot = dialog.button(S.web.takePhoto, 'primary');
    shoot.disabled = true;
    video.addEventListener('loadeddata', () => (shoot.disabled = false));
    shoot.addEventListener('click', () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      canvas.toBlob(
        (blob) => {
          if (blob)
            result = {
              kind: 'photo',
              photo: {
                uri: URL.createObjectURL(blob),
                width: canvas.width,
                height: canvas.height,
              },
            };
          dialog.close();
        },
        'image/jpeg',
        0.92,
      );
    });
    dialog.element.append(video, dialog.actions(cancel, shoot));
    dialog.show(shoot);
  });
}
