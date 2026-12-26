import * as React from 'react';

import { needsLinkedTaskWarning } from '@karyavali/shared';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { TestIds } from '@/constants/test-ids';
import { markLinkedWarningSeen, type ProjectDoc } from '@/data';
import { usePrefs } from '@/features/notifications/data/prefs';
import { fmt } from '@/i18n';

import { LS } from '../m3-strings';

type Words = { title: string; body: string };
/** How long an answer waits for the account's settings (offline they may not come). */
const PREFS_LIMIT_MS = 2000;

type Pending = { project: Pick<ProjectDoc, 'name'>; run(): void; words: Words };

/**
 * T18 Linked task privacy warning (ux-spec 12A.4): before the first Linked task into a project
 * with other people, once per account (prefs.seen.linkedTaskWarning). "Cancel" adds nothing and
 * it shows again next time; "Add" adds and records that it was seen.
 *
 *   const warning = useLinkedWarning();
 *   warning.confirm(project, () => add(project));
 *   {warning.element}
 */
export function useLinkedWarning(portalHost?: string) {
  const { prefs, loading } = usePrefs();
  // Seen on this phone in this session, before the prefs write comes back.
  const [seenHere, setSeenHere] = React.useState(false);
  const [pending, setPending] = React.useState<Pending | null>(null);
  // Asked before the settings arrived, e.g. right after a reload: "not seen" is not known yet.
  const [waiting, setWaiting] = React.useState<Pending | null>(null);
  const seen = seenHere || prefs.seen?.linkedTaskWarning === true;

  React.useEffect(() => {
    if (!waiting) return;
    const decide = () => {
      setWaiting(null);
      if (seen) waiting.run();
      else setPending(waiting);
    };
    const timer = setTimeout(decide, loading && !seen ? PREFS_LIMIT_MS : 0);
    return () => clearTimeout(timer);
  }, [waiting, loading, seen]);

  const confirm = React.useCallback(
    (
      project: Pick<ProjectDoc, 'name' | 'personal' | 'memberIds'>,
      run: () => void,
      /** For several tasks at once (KD-63). */
      words: Words = LS.warning,
    ) => {
      const needed = needsLinkedTaskWarning({
        seenWarning: seen,
        holderPersonal: project.personal,
        holderMemberCount: project.memberIds.length,
      });
      if (!needed) run();
      else if (loading) setWaiting({ project, run, words });
      else setPending({ project, run, words });
    },
    [seen, loading],
  );

  const element = (
    <ConfirmDialog
      open={pending !== null}
      onClose={() => setPending(null)}
      testID={TestIds.linkedWarning.dialog}
      portalHost={portalHost}
      title={fmt(pending?.words.title ?? '', { project: pending?.project.name ?? '' })}
      description={fmt(pending?.words.body ?? '', { project: pending?.project.name ?? '' })}
      confirmLabel={LS.warning.add}
      cancelLabel={LS.warning.cancel}
      confirmTestID={TestIds.linkedWarning.add}
      cancelTestID={TestIds.linkedWarning.cancel}
      onConfirm={() => {
        const run = pending?.run;
        setSeenHere(true);
        markLinkedWarningSeen();
        run?.();
      }}
    />
  );

  return { confirm, element };
}
