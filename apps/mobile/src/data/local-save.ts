/**
 * Called for every Firestore write. Phones need nothing here: the native SDK saves the write even
 * when the app goes to the background at once. Browsers do (local-save.web.ts).
 */
export function guardUntilSaved(): void {}
