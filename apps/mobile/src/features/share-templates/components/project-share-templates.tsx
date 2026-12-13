import { MessageCircle } from 'lucide-react-native';
import * as React from 'react';

import { type ShareTemplateTarget } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { TestIds } from '@/constants/test-ids';
import { useShareTemplates, useShareTemplateUses } from '@/data/share-templates';
import { fmt } from '@/i18n';

import { templateAt, TemplatePickerSheet } from './template-picker-sheet';
import { templateOptions } from '../domain/templates';
import { STS } from '../strings';

/**
 * J5 Project settings section "WhatsApp template" (F-4d ix, D11): my template for this project
 * and for each of its statuses. Personal: any member sees it and their choice is only theirs.
 */
export function ProjectShareTemplates({
  projectId,
  statuses,
}: {
  projectId: string;
  statuses: readonly { id: string; name: string }[];
}) {
  const own = useShareTemplates().data;
  const uses = useShareTemplateUses().data;
  const options = React.useMemo(() => templateOptions(own), [own]);
  const [target, setTarget] = React.useState<ShareTemplateTarget | null>(null);
  const [open, setOpen] = React.useState(false);
  const pick = (t: ShareTemplateTarget) => {
    setTarget(t);
    setOpen(true);
  };
  const projectTarget: ShareTemplateTarget = { scope: 'project', projectId };
  return (
    <>
      <ListSection header={STS.projectSection} footer={STS.projectFootnote}>
        <ListRow
          testID={TestIds.shareTemplates.projectRow}
          icon={MessageCircle}
          title={STS.projectRow}
          value={templateAt(projectTarget, options, uses).label}
          onPress={() => pick(projectTarget)}
          className={statuses.length ? 'border-b border-border' : undefined}
        />
        {statuses.map((s, i) => {
          const t: ShareTemplateTarget = { scope: 'status', projectId, statusId: s.id };
          return (
            <ListRow
              key={s.id}
              testID={TestIds.shareTemplates.statusRow(s.id)}
              title={fmt(STS.statusRow, { name: s.name })}
              value={templateAt(t, options, uses).label}
              onPress={() => pick(t)}
              className={i < statuses.length - 1 ? 'border-b border-border' : undefined}
            />
          );
        })}
      </ListSection>
      <TemplatePickerSheet
        open={open}
        onClose={() => setOpen(false)}
        target={target}
        options={options}
        uses={uses}
      />
    </>
  );
}
