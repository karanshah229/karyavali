import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { db } from '../lib/admin';
import { syncMemberIds } from '../projects/service';

/** Keep projects/{p}.memberIds equal to the ids in projects/{p}/members. */
export const onMemberWrite = onDocumentWritten(
  'projects/{projectId}/members/{personId}',
  async (event) => {
    await syncMemberIds(db(), event.params.projectId);
  },
);
