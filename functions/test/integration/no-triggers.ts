/**
 * Import this before `./helpers`: `db` is then a project of its own, which has no triggers, so a
 * test delivers events itself.
 */
import { getApps, initializeApp } from 'firebase-admin/app';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:28080';
process.env.FIREBASE_DATABASE_EMULATOR_HOST ??= '127.0.0.1:29000';
const projectId = 'demo-repeated-events';

if (getApps().length) throw new Error('Import no-triggers first');
initializeApp({
  projectId,
  databaseURL: `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}?ns=${projectId}`,
});
