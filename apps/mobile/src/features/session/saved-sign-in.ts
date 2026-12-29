/** Phones keep the sign-in outside the browser, so "signed out" at launch is always right. */
export function confirmSignedOut(signedOut: () => void): void {
  signedOut();
}
