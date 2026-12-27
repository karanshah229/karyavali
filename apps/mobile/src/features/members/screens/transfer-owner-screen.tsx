import { Stack, useLocalSearchParams } from 'expo-router';
import * as React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { EmptyRow } from '@/components/empty-state';
import { ListRow, ListSection } from '@/components/list-row';
import { PersonAvatar } from '@/components/person-avatar';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { callableErrorCode, transferOwnership, useMembers, useProject } from '@/data';
import { useIsOnline } from '@/hooks/use-network';
import { useRouter } from '@/hooks/use-router';
import { fmt } from '@/i18n';
import { section } from '@/i18n/section';
import { useAuthStore } from '@/stores/auth';

import { transferCandidates } from '../domain/members';
import { usePersonDirectory } from '../hooks/use-person-directory';
import { MS } from '../strings';

const T = section(() => MS.transfer);

/**
 * "Choose the new owner" (12.10): a single-choice list of active members. Needs a connection
 * (callable, A41): offline shows "Connect to the internet to transfer ownership."
 */
export function TransferOwnerScreen() {
  const { projectId = '' } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid) ?? '';
  const online = useIsOnline();
  const members = useMembers(projectId);
  const project = useProject(projectId).data;
  const candidates = transferCandidates(members.data, pid);
  const directory = usePersonDirectory(candidates.map((m) => m.personId));
  const [choice, setChoice] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const sorted = [...candidates].sort((a, b) =>
    directory.nameOf(a.personId).localeCompare(directory.nameOf(b.personId)),
  );
  const chosenName = choice ? directory.nameOf(choice) : '';

  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const transfer = async (target: string) => {
    setPendingId(target);
    setBusy(true);
    setError(null);
    try {
      await transferOwnership(projectId, target);
      router.back();
    } catch (e) {
      const code = callableErrorCode(e);
      setError(code === 'unavailable' ? T.offline : T.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: T.title }} />
      <ScrollView contentContainerClassName="gap-stack p-gutter">
        {!online ? (
          <Text
            testID={TestIds.members.transferOffline}
            variant="footnote"
            className="px-gutter text-muted-foreground"
          >
            {T.offline}
          </Text>
        ) : null}
        {error ? (
          <Text
            variant="footnote"
            className="px-gutter text-destructive"
            accessibilityLiveRegion="polite"
          >
            {error}
          </Text>
        ) : null}
        <ListSection>
          {sorted.length === 0 && !members.loading ? <EmptyRow text={T.empty} /> : null}
          {sorted.map((m) => {
            const info = directory.get(m.personId);
            return (
              <ListRow
                key={m.personId}
                testID={TestIds.members.transferRow(m.personId)}
                avatar={<PersonAvatar name={info.name} uri={info.avatarUrl} />}
                title={info.name}
                selected={choice === m.personId}
                disabled={!online || busy}
                trailing={busy && pendingId === m.personId ? <ActivityIndicator /> : null}
                onPress={() => setChoice(m.personId)}
              />
            );
          })}
        </ListSection>
      </ScrollView>
      <ConfirmDialog
        open={choice !== null && !busy}
        onClose={() => setChoice(null)}
        title={fmt(T.confirmTitle, { name: chosenName })}
        description={[
          fmt(T.confirmBody, { name: chosenName }),
          // KD-94: "Same as my account" will mean theirs.
          project?.ownerApprover && !project.approver
            ? fmt(T.confirmApprover, { name: chosenName })
            : null,
        ]
          .filter(Boolean)
          .join(' ')}
        confirmLabel={T.confirm}
        confirmTestID={TestIds.members.transferConfirm}
        onConfirm={() => {
          const target = choice;
          if (target) void transfer(target);
        }}
      />
    </View>
  );
}
