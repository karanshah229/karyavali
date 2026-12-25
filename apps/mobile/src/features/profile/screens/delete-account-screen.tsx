import { Stack } from 'expo-router';
import { AlertTriangle, Download, Folder, LogOut, UserRound } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, ActivityIndicator, ScrollView, View } from 'react-native';

import type { DeleteAccountPlan } from '@karyavali/shared';

import { Callout } from '@/components/callout';
import { ListRow, ListSection } from '@/components/list-row';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { exportHref } from '@/features/import-export/navigation';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { signOutAndClear } from '@/features/session/firebase-session';
import { useIsOnline } from '@/hooks/use-network';
import { useRouter } from '@/hooks/use-router';
import { fmt, plural } from '@/i18n';
import { useInProgress } from '@/lib/in-progress';

import {
  DeleteAccountError,
  deleteAccountNow,
  previewAccountDeletion,
} from '../data/delete-account';
import { DAS } from '../delete-strings';
import { isDeleteConfirmed, type DeleteErrorKind } from '../domain/delete-account';

const T = TestIds.deleteAccount;

type Check = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; plan: DeleteAccountPlan };

/**
 * P17 Delete account (KD-36): what happens to each project, what stays, Export first, then
 * Continue → a dialog where the person types the confirmation word. The plan comes from the
 * server (`deleteAccount` preview), so it matches what the deletion does. Needs a connection.
 */
export function DeleteAccountScreen() {
  const router = useRouter();
  const online = useIsOnline();
  const [check, setCheck] = React.useState<Check>({ kind: 'loading' });
  const [confirming, setConfirming] = React.useState(false);
  const [typed, setTyped] = React.useState('');
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<DeleteErrorKind | null>(null);
  const run = React.useRef(0);

  const hasPlan = React.useRef(false);

  // Results arrive asynchronously; a newer request wins.
  const fetchPlan = React.useCallback(() => {
    const mine = ++run.current;
    previewAccountDeletion().then(
      (plan) => {
        if (run.current !== mine) return;
        hasPlan.current = true;
        setCheck({ kind: 'ready', plan });
      },
      () => {
        if (run.current === mine) setCheck({ kind: 'error' });
      },
    );
  }, []);

  const retry = () => {
    setCheck({ kind: 'loading' });
    fetchPlan();
  };

  // Check whenever the phone is (back) online and there is no plan yet.
  React.useEffect(() => {
    if (online && !hasPlan.current) fetchPlan();
  }, [online, fetchPlan]);

  const plan = check.kind === 'ready' ? check.plan : null;
  const owners = React.useMemo(() => plan?.handOver.map((p) => p.toPersonId) ?? [], [plan]);
  const people = usePersonDirectory(owners);
  const word = DAS.word;
  useInProgress(true);
  const confirmed = isDeleteConfirmed(typed, word);

  const openConfirm = () => {
    setTyped('');
    setError(null);
    setConfirming(true);
  };

  const onOpenChange = (open: boolean) => {
    if (deleting) return;
    setConfirming(open);
  };

  const remove = async () => {
    if (!confirmed || deleting) return;
    setDeleting(true);
    setError(null);
    AccessibilityInfo.announceForAccessibility(DAS.deleting);
    try {
      await deleteAccountNow();
    } catch (e) {
      const kind = e instanceof DeleteAccountError ? e.kind : 'failed';
      setError(kind);
      setDeleting(false);
      AccessibilityInfo.announceForAccessibility(errorText(kind));
      return;
    }
    // The account is gone: sign out whatever happens next (the server already removed the data).
    await signOutAndClear().catch(() => undefined);
    toast(DAS.done);
  };

  return (
    <>
      <Stack.Screen options={{ title: DAS.title }} />
      <ScrollView
        testID={T.screen}
        className="flex-1 bg-background"
        contentContainerClassName="gap-groups p-gutter"
        keyboardShouldPersistTaps="handled"
      >
        <Callout tone="destructive" icon={AlertTriangle} title={DAS.warningTitle}>
          {DAS.warningBody}
        </Callout>

        {check.kind === 'loading' && online ? (
          <View
            testID={T.checking}
            className="flex-row items-center justify-center gap-3 py-6"
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator />
            <Text variant="muted">{DAS.checking}</Text>
          </View>
        ) : null}

        {check.kind === 'error' ? (
          <View className="items-start gap-3" accessibilityLiveRegion="polite">
            <Text testID={T.checkFailed} className="text-destructive">
              {DAS.checkFailed}
            </Text>
            <Button testID={T.retry} variant="outline" disabled={!online} onPress={retry}>
              <Text>{DAS.tryAgain}</Text>
            </Button>
          </View>
        ) : null}

        {plan ? (
          <>
            {plan.deleteProjects.length > 0 ? (
              <ListSection header={DAS.deleted} footer={DAS.deletedFooter} testID={T.deleted}>
                {plan.deleteProjects.map((p) => (
                  <ListRow key={p.projectId} icon={Folder} title={p.name} />
                ))}
              </ListSection>
            ) : null}
            {plan.handOver.length > 0 ? (
              <ListSection header={DAS.newOwner} footer={DAS.newOwnerFooter} testID={T.handOver}>
                {plan.handOver.map((p) => (
                  <ListRow
                    key={p.projectId}
                    icon={UserRound}
                    title={p.name}
                    value={people.get(p.toPersonId).name}
                  />
                ))}
              </ListSection>
            ) : null}
            {plan.leaveProjects.length > 0 ? (
              <ListSection header={DAS.leave} footer={DAS.leaveFooter} testID={T.leave}>
                {plan.leaveProjects.map((p) => (
                  <ListRow key={p.projectId} icon={LogOut} title={p.name} />
                ))}
              </ListSection>
            ) : null}
            <View className="gap-stack" testID={T.stays}>
              <Text variant="section" role="heading" className="px-gutter">
                {DAS.stays}
              </Text>
              <Text className="px-gutter">
                {DAS.staysBody}
                {plan.assignedTaskCount > 0
                  ? ` ${plural(plan.assignedTaskCount, {
                      one: DAS.unassignedOne,
                      other: DAS.unassigned,
                    })}`
                  : ''}
              </Text>
            </View>
          </>
        ) : null}

        <ListSection>
          <ListRow
            testID={T.export}
            icon={Download}
            title={DAS.export}
            primary
            navigates
            onPress={() => router.push(exportHref('all'))}
          />
        </ListSection>

        <Button
          testID={T.continue}
          variant="destructive"
          disabled={!online || !plan}
          onPress={openConfirm}
        >
          <Text>{DAS.continue}</Text>
        </Button>
        {!online ? (
          <Text
            testID={T.offline}
            variant="footnote"
            className="text-center text-muted-foreground"
            accessibilityLiveRegion="polite"
          >
            {DAS.offline}
          </Text>
        ) : null}
      </ScrollView>

      <AlertDialog open={confirming} onOpenChange={onOpenChange}>
        <AlertDialogContent testID={T.dialog}>
          <AlertDialogHeader>
            <AlertDialogTitle>{DAS.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{DAS.confirmBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <View className="gap-2">
            <Text>{fmt(DAS.typePrompt, { word })}</Text>
            <Input
              testID={T.input}
              value={typed}
              onChangeText={setTyped}
              placeholder={word}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              editable={!deleting}
              accessibilityLabel={fmt(DAS.inputLabel, { word })}
              onSubmitEditing={() => void remove()}
            />
            {error ? (
              <Text testID={T.error} className="text-destructive" accessibilityLiveRegion="polite">
                {errorText(error)}
              </Text>
            ) : null}
          </View>
          <AlertDialogFooter>
            <AlertDialogCancel testID={T.cancel} disabled={deleting}>
              <Text>{DAS.cancel}</Text>
            </AlertDialogCancel>
            {/* A plain Button (not AlertDialogAction): the dialog stays open while deleting. */}
            <Button
              testID={T.confirm}
              variant="destructive"
              disabled={!confirmed || deleting || !online}
              accessibilityState={{ disabled: !confirmed || deleting || !online, busy: deleting }}
              onPress={() => void remove()}
            >
              {deleting ? <ActivityIndicator size="small" color="white" /> : null}
              <Text>{deleting ? DAS.deleting : DAS.confirm}</Text>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function errorText(kind: DeleteErrorKind): string {
  if (kind === 'offline') return DAS.offline;
  if (kind === 'partial') return DAS.partial;
  return DAS.failed;
}
