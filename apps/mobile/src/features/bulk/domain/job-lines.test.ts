import { jobReason, jobResult } from './job-lines';

describe('jobResult', () => {
  const job = { action: 'move' as const, done: 247, failed: 0, toProjectName: 'Garden' };
  it('counts, and names up to three tasks that stayed', () => {
    expect(jobResult(job, [])).toEqual({ text: 'Moved 247 tasks to Garden', detail: null });
    const failures = ['One', 'Two', 'Three', 'Four'].map((title) => ({ title, code: 'archived' }));
    expect(jobResult({ ...job, failed: 4 }, failures)).toEqual({
      text: "Moved 247 tasks to Garden. 4 couldn't be moved.",
      detail: 'One: it is archived\nTwo: it is archived\nThree: it is archived\nand 1 more',
    });
  });

  it('has its own words for copies and for tasks shown elsewhere', () => {
    expect(jobResult({ ...job, action: 'copy', done: 1 }, []).text).toBe('Copied 1 task to Garden');
    expect(
      jobResult({ ...job, action: 'link', failed: 2 }, [
        { title: 'One', code: 'already_here' },
        // A task that can't be seen has no title to show.
        { title: '', code: 'no_access' },
      ]),
    ).toEqual({
      text: "Added 247 tasks to Garden. 2 couldn't be added.",
      detail: "One: that project shows it already\nyou can't open it",
    });
  });

  it('has words for a reason of a newer server', () => {
    expect(jobReason('brand_new')).toBe('something went wrong');
  });
});
