/** Move to another project as a job (KD-62): `moveTask`'s own steps for each task. */
import { checkMoveProjects, MoveError, moveTaskSteps, undoMove } from '../tasks/move';
import { JobRefused, type JobItem, type JobWork } from './work';

const inputOf = ({ personId, projectId, toProjectId, taskId }: JobItem) => ({
  callerId: personId,
  projectId,
  toProjectId,
  taskId,
});

export const moveWork: JobWork = {
  async check(db, { personId, projectIds, toProjectId }) {
    const [projectId = ''] = projectIds;
    const { to } = await checkMoveProjects(db, { callerId: personId, projectId, toProjectId });
    return { to: String(to.name ?? '') };
  },
  async run(db, item) {
    try {
      return (await moveTaskSteps(db, { ...inputOf(item), resume: true })).events;
    } catch (err) {
      if (err instanceof MoveError) throw new JobRefused(err.code);
      throw err;
    }
  },
  undo: (db, item) => undoMove(db, inputOf(item)),
};
