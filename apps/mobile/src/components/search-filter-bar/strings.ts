/**
 * Search / filter / sort bar and saved filter list (F-5h, D12/D13; ux-spec §9.4). Component-local
 * strings until they are merged into src/i18n/en.ts. Use `fmt()` from '@/i18n'.
 */
export const SFB = {
  clearSearch: 'Clear search',
  filter: 'Filter',
  filterActive: 'Filter, {n} on',
  filterSaved: 'Filter, saved filter {name} on',
  sort: 'Sort',
  sortActive: 'Sort, {sort}',
  saved: {
    section: 'Saved filters',
    item: 'Saved filter, {name}',
    hintApply: 'Applies this filter',
    hintClear: 'Clears this filter',
    moveUp: 'Move up',
    moveDown: 'Move down',
    moveUpLabel: 'Move {name} up',
    moveDownLabel: 'Move {name} down',
    options: 'Options for {name}',
  },
} as const;
