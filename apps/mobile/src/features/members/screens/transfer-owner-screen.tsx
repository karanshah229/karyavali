import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as React from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { callableErrorCode, transferOwnership, useMembers } from '@/data';
import { useIsOnline } from '@/hooks/use-network';
import { fmt } from '@/i18n';
import { section } from '@/i18n/section';
import { cn } from '@/lib/utils';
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
      <ScrollView contentContainerClassName="gap-3 p-4">
        {!online ? (
          <Text
            testID={TestIds.members.transferOffline}
            variant="footnote"
            className="px-4 text-muted-foreground"
          >
            {T.offline}
          </Text>
        ) : null}
        {error ? (
          <Text
            variant="footnote"
            className="px-4 text-destructive"
            accessibilityLiveRegion="polite"
          >
            {error}
          </Text>
        ) : null}
        <View className="overflow-hidden rounded-xl bg-card">
          {sorted.length === 0 && !members.loading ? (
            <Text variant="muted" className="px-4 py-3">
              {T.empty}
            </Text>
          ) : null}
          {sorted.map((m, i) => {
            const info = directory.get(m.personId);
            return (
              <Pressable
                key={m.personId}
                testID={TestIds.members.transferRow(m.personId)}
                disabled={!online || busy}
                onPress={() => setChoice(m.personId)}
                role="radio"
                accessibilityState={{ checked: choice === m.personId, disabled: !online || busy }}
                accessibilityLabel={info.name}
                className={cn(
                  'min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent',
                  i > 0 && 'border-t border-border',
                  !online && 'opacity-40',
                )}
              >
                <PersonAvatar name={info.name} uri={info.avatarUrl} />
                <Text className="flex-1">{info.name}</Text>
                {busy && pendingId === m.personId ? <ActivityIndicator /> : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <ConfirmDialog
        open={choice !== null && !busy}
        onClose={() => setChoice(null)}
        title={fmt(T.confirmTitle, { name: chosenName })}
        description={fmt(T.confirmBody, { name: chosenName })}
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
