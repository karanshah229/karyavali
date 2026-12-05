import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

import type { InboxFilter } from '../domain/inbox-view';

/** Inbox filter, remembered per device (ux-spec 12.3). */
type InboxUiState = { filter: InboxFilter; setFilter(filter: InboxFilter): void; reset(): void };

export const useInboxUi = create<InboxUiState>()(
  persist(
    (set) => ({
      filter: 'all',
      setFilter: (filter) => set({ filter }),
      reset: () => set({ filter: 'all' }),
    }),
    { name: 'karyavali.inbox-ui', storage: persistStorage },
  ),
);
