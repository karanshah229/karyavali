import type { PickedContact } from './contact-picker';

export type { PickedContact };

/** Contact Picker API (Chrome on Android): the person chooses which contacts the page gets. */
type ContactsManager = {
  select(
    properties: ('name' | 'tel')[],
    options: { multiple: boolean },
  ): Promise<{ name?: string[]; tel?: string[] }[]>;
};

const manager = () => (navigator as Navigator & { contacts?: ContactsManager }).contacts;

export function canPickContacts(): boolean {
  return 'contacts' in navigator && 'ContactsManager' in window;
}

export async function pickContacts(): Promise<PickedContact[]> {
  try {
    const chosen = (await manager()?.select(['name', 'tel'], { multiple: true })) ?? [];
    return chosen.map((c) => ({ name: c.name?.[0]?.trim() ?? '', numbers: c.tel ?? [] }));
  } catch {
    // Closed without choosing.
    return [];
  }
}
