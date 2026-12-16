/**
 * `expo-contacts/legacy` on web: browsers have no address book, so access is always denied and
 * cannot be asked for. People come from projects, groups and "Add person".
 */
const DENIED = { status: 'denied', canAskAgain: false, granted: false, expires: 'never' } as const;

export const Fields = { Name: 'name', PhoneNumbers: 'phoneNumbers' } as const;

export async function getPermissionsAsync() {
  return DENIED;
}

export async function requestPermissionsAsync() {
  return DENIED;
}

export async function presentAccessPickerAsync(): Promise<string[]> {
  return [];
}

export async function getContactsAsync() {
  return { data: [], hasNextPage: false, hasPreviousPage: false };
}
