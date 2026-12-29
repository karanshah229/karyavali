import { router } from 'expo-router';
import { ChevronDown, ChevronUp, Pencil } from 'lucide-react-native';
import * as React from 'react';

import { ListRow, ListSection } from '@/components/list-row';
import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { shareTemplatesHref } from '@/features/share-templates/navigation';
import { STS } from '@/features/share-templates/strings';

type Choice = { id: string; name: string; subtitle: string | null };

/**
 * "Template · {name}" of the two "Share on WhatsApp" sheets: opens the choices under it, then
 * `children` (rows of one sheet only) and "Edit templates", which closes the sheet.
 */
export function ShareTemplateRow({
  choices,
  selected,
  onPick,
  close,
  footer,
  children,
}: {
  choices: readonly Choice[];
  selected: Pick<Choice, 'id' | 'name'>;
  onPick(id: string): void;
  close(): void;
  footer?: string | null;
  children?: React.ReactNode;
}) {
  const [picking, setPicking] = React.useState(false);
  return (
    <ListSection footer={footer} footerTestID={TestIds.shareTemplates.shareNote}>
      <ListRow
        testID={TestIds.shareTemplates.shareRow}
        title={STS.template}
        value={selected.name}
        onPress={() => setPicking((p) => !p)}
        expanded={picking}
        accessibilityLabel={`${STS.template}, ${selected.name}`}
        trailing={
          <Icon
            as={picking ? ChevronUp : ChevronDown}
            size="md"
            className="text-muted-foreground"
          />
        }
      />
      {picking ? (
        <>
          {choices.map((o) => (
            <ListRow
              key={o.id}
              testID={TestIds.shareTemplates.shareOption(o.id)}
              title={o.name}
              subtitle={o.subtitle}
              selected={o.id === selected.id}
              onPress={() => onPick(o.id)}
            />
          ))}
          {children}
          <ListRow
            testID={TestIds.shareTemplates.shareManage}
            icon={Pencil}
            primary
            title={STS.manage}
            onPress={() => {
              close();
              router.push(shareTemplatesHref());
            }}
          />
        </>
      ) : null}
    </ListSection>
  );
}
