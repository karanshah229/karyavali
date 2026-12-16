export type PickedContact = { name: string; numbers: string[] };

/** Phones have the whole address book; only some mobile browsers need a picker. */
export function canPickContacts(): boolean {
  return false;
}

export async function pickContacts(): Promise<PickedContact[]> {
  return [];
}
