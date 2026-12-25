// Imported first by index.ts so the options apply before any function is defined.
import { setGlobalOptions } from 'firebase-functions/v2/options';
import { REGION } from './config';

// The default 256 MiB is hardly more than the code itself takes: one instance handles up to 80 calls
// at once, and bulk actions (KD-48) send that many.
setGlobalOptions({ region: REGION, maxInstances: 10, memory: '512MiB' });
