import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Linking, ScrollView } from 'react-native';

import { ListRow, ListSection } from '@/components/list-row';
import { PersonAvatar } from '@/components/person-avatar';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { plural } from '@/i18n';

import { nudgeWhatsAppMessage } from '../domain/nudge-everyone';
import { whatsAppUrl } from '../domain/whatsapp-message';
import { NES } from '../nudge-everyone-strings';

export type NudgeWhatsAppPerson = {
  personId: string;
  name: string;
  phoneE164: string | null;
  /** null: their tasks are from several projects. */
  projectName: string | null;
  titles: string[];
};

type Props = {
  open: boolean;
  onClose(): void;
  people: readonly NudgeWhatsAppPerson[];
  /** Tests swap the opener. */
  openUrl?: (url: string) => Promise<unknown>;
};

/**
 * KD-49: people not on Karyavali yet, each with their open tasks. Tapping a row
 * opens WhatsApp with a reminder listing their tasks and the install link; the row then shows
 * "Sent" and the sheet stays open for the next person (ux-spec 12.4.13).
 */
export function NudgeWhatsAppSheet({ open, onClose, people, openUrl }: Props) {
  // Who WhatsApp was opened for, for this list (a new list starts empty).
  const [state, setState] = React.useState<{ list: readonly NudgeWhatsAppPerson[]; ids: string[] }>(
    {
      list: people,
      ids: [],
    },
  );
  const opened = state.list === people ? state.ids : [];
  const send = (p: NudgeWhatsAppPerson) => {
    if (!p.phoneE164) return;
    const url = whatsAppUrl(
      nudgeWhatsAppMessage({ name: p.name, projectName: p.projectName, titles: p.titles }),
      p.phoneE164,
    );
    void (openUrl ?? ((u: string) => Linking.openURL(u)))(url)
      .then(() =>
        setState((s) => {
          const ids = s.list === people ? s.ids : [];
          return { list: people, ids: ids.includes(p.personId) ? ids : [...ids, p.personId] };
        }),
      )
      .catch(() => undefined);
  };
  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={NES.whatsApp.title}
      testID={TestIds.project.nudgeWhatsAppSheet}
    >
      <SheetHeader title={NES.whatsApp.title} onClose={onClose} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-4 pb-2">
        <ListSection>
          {people.map((p) => {
            const sent = opened.includes(p.personId);
            const tasks = plural(p.titles.length, NES.whatsApp.tasks);
            return (
              <ListRow
                key={p.personId}
                testID={TestIds.project.nudgeWhatsAppRow(p.personId)}
                avatar={<PersonAvatar name={p.name} size="md" dormant />}
                title={p.name}
                subtitle={p.phoneE164 ? tasks : `${tasks} · ${NES.whatsApp.noPhone}`}
                disabled={!p.phoneE164}
                onPress={() => send(p)}
                accessibilityLabel={[p.name, tasks, sent ? NES.whatsApp.opened : null]
                  .filter(Boolean)
                  .join(', ')}
                trailing={
                  sent ? (
                    <>
                      <Icon as={Check} size="sm" className="text-primary" />
                      <Text variant="footnote" className="text-muted-foreground">
                        {NES.whatsApp.opened}
                      </Text>
                    </>
                  ) : null
                }
              />
            );
          })}
        </ListSection>
      </ScrollView>
      <SheetFooter>
        <Button variant="outline" onPress={onClose}>
          <Text>{NES.whatsApp.done}</Text>
        </Button>
      </SheetFooter>
    </ControlledSheet>
  );
}
