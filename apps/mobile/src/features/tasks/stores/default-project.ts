import { create } from 'zustand';

import { UNKNOWN_DEFAULT, type DefaultProject } from '../domain/default-project';

/** Kept by `DefaultProjectHost` while the app is open, so New task knows it at once (KD-101). */
export const useDefaultProjectStore = create<{ value: DefaultProject }>()(() => ({
  value: UNKNOWN_DEFAULT,
}));

/** Where a new task outside a project starts; `id` null is Personal. */
export const useDefaultProject = (): DefaultProject => useDefaultProjectStore((s) => s.value);
