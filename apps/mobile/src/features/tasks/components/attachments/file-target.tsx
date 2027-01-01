import type { PickedFile } from '../../domain/attachments';

export type FileTargetProps = {
  /** What letting go here does: "Drop to add to the task". */
  label: string;
  testID: string;
  /** False where this person can't add files: no target, and nothing happens. */
  enabled: boolean;
  /** The target for what is pasted while no text box has the focus. */
  page?: boolean;
  onFiles(files: PickedFile[]): void;
};

/**
 * Browsers (file-target.web.tsx): makes the view it is the last child of take files that are dragged
 * onto it or pasted into it (KD-87). Phones have neither.
 */
export function FileTarget(_props: FileTargetProps) {
  return null;
}
