import { Stack, useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowDownUp,
  Bell,
  CircleAlert,
  CirclePlay,
  Info,
  Languages,
  MessageCircle,
  Palette,
  UsersRound,
} from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { ListRow, ListSection } from '@/components/list-row';
import { PersonAvatar } from '@/components/person-avatar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { loadPermission } from '@/features/contacts/data/contacts-service';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { importExportHref } from '@/features/import-export/navigation';
import { IES } from '@/features/import-export/strings';
import { readPermission } from '@/features/notifications/data/push';
import { useNotifyLocal } from '@/features/notifications/stores/notify-local';
import { NS } from '@/features/notifications/strings';
import { INTRO_PATH } from '@/features/onboarding/hooks/use-intro-gate';
import { OS } from '@/features/onboarding/strings';
import { signOutAndClear } from '@/features/session/firebase-session';
import { shareTemplatesHref } from '@/features/share-templates/navigation';
import { STS } from '@/features/share-templates/strings';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { isOnlineNow } from '@/hooks/use-network';
import { fmt, LOCALE_NATIVE_NAMES, S, useLocale } from '@/i18n';
import { formatInternational } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth';
import { usePendingWrites } from '@/stores/pending-writes';

import { signOutBlocker } from '../domain/sign-out';
import { useOwnAvatar } from '../hooks/use-own-avatar';
import { useLocalProfile } from '../stores/local-profile';

type SignOutDialog = { kind: 'confirm' } | { kind: 'blocked'; message: string } | null;

/** P1 Settings, the Settings tab root (ux-spec §10, D3). */
export function ProfileScreen() {
  const router = useRouter();
  const profile = useAuthStore((s) => s.profile);
  const phone = useAuthStore((s) => s.user?.phoneNumber ?? null);
  const avatar = useOwnAvatar();
  const photoFailed = useLocalProfile((s) => s.photoState === 'failed');
  const permission = useContactsStore((s) => s.permission);
  const { preference } = useColorScheme();
  const pushPermission = useNotifyLocal((s) => s.permission);
  const locale = useLocale();
  const [dialog, setDialog] = React.useState<SignOutDialog>(null);

  useFocusEffect(
    React.useCallback(() => {
      void loadPermission().catch(() => undefined);
      void readPermission();
    }, []),
  );

  const contactsSubtitle =
    permission.status === 'granted'
      ? permission.limited
        ? S.profile.contactsLimited
        : S.profile.contactsOn
      : // Browsers have no contacts to turn on.
        permission.status === 'unknown' || Platform.OS === 'web'
        ? null
        : S.profile.contactsOff;

  const startSignOut = async () => {
    const blocker = signOutBlocker(await isOnlineNow(), usePendingWrites.getState().count);
    setDialog(blocker ? { kind: 'blocked', message: blocker } : { kind: 'confirm' });
  };

  const name = profile?.displayName ?? '';

  return (
    <>
      <Stack.Screen options={{ title: S.profile.title }} />
      <ScrollView
        testID={TestIds.profile.screen}
        className="flex-1 bg-background"
        contentContainerClassName="gap-6 p-4"
      >
        <Pressable
          testID={TestIds.profile.headerCard}
          onPress={() => router.push('/profile/edit')}
          className="flex-row items-center gap-4 rounded-xl bg-card p-4 active:bg-accent"
          accessibilityRole="button"
          accessibilityLabel={[
            fmt(S.profile.editProfileLabel, { name }),
            phone ? formatInternational(phone) : null,
            photoFailed ? S.profile.photoFailedBadge : null,
          ]
            .filter(Boolean)
            .join(', ')}
        >
          <View>
            <PersonAvatar name={name} uri={avatar} size="lg" />
            {photoFailed ? (
              <View className="absolute -right-1 -top-1 rounded-full bg-card">
                <Icon as={CircleAlert} size={20} className="text-destructive" />
              </View>
            ) : null}
          </View>
          <View className="flex-1 gap-0.5">
            <Text testID={TestIds.profile.name} variant="headline">
              {name}
            </Text>
            {phone ? (
              <Text testID={TestIds.profile.phone} variant="muted">
                {formatInternational(phone)}
              </Text>
            ) : null}
          </View>
        </Pressable>

        <ListSection header={S.profile.general}>
          <ListRow
            testID={TestIds.profile.peopleRow}
            icon={UsersRound}
            title={S.profile.people}
            subtitle={contactsSubtitle}
            navigates
            onPress={() => router.push('/profile/people')}
          />
          <ListRow
            testID={TestIds.profile.appearanceRow}
            icon={Palette}
            title={S.profile.appearance}
            value={S.appearance[preference]}
            navigates
            onPress={() => router.push('/profile/appearance')}
          />
          <ListRow
            testID={TestIds.intro.languageRow}
            icon={Languages}
            title={OS.language.row}
            value={LOCALE_NATIVE_NAMES[locale]}
            navigates
            onPress={() => router.push('/profile/language' as never)}
          />
          <ListRow
            testID={TestIds.notifications.profileRow}
            icon={Bell}
            title={NS.profileRow}
            value={
              pushPermission === 'unknown' ? null : pushPermission === 'granted' ? NS.on : NS.off
            }
            navigates
            onPress={() => router.push('/profile/notifications' as never)}
          />
          <ListRow
            testID={TestIds.shareTemplates.profileRow}
            icon={MessageCircle}
            title={STS.row}
            navigates
            onPress={() => router.push(shareTemplatesHref())}
          />
        </ListSection>

        <ListSection header={IES.profile.data}>
          <ListRow
            testID={TestIds.m4Entry.importExportRow}
            icon={ArrowDownUp}
            title={IES.profile.row}
            navigates
            onPress={() => router.push(importExportHref())}
          />
        </ListSection>

        <ListSection>
          <ListRow
            testID={TestIds.intro.replayRow}
            icon={CirclePlay}
            title={OS.replayIntro}
            onPress={() => router.push(INTRO_PATH as never)}
          />
          <ListRow
            testID={TestIds.profile.aboutRow}
            icon={Info}
            title={S.profile.about}
            navigates
            onPress={() => router.push('/profile/about')}
          />
        </ListSection>

        <Button
          variant="ghost"
          testID={TestIds.profile.signOut}
          className="bg-card"
          onPress={() => void startSignOut()}
        >
          {/* flex-1: Android measured the medium-weight label narrower than it draws it, so
              "साइन आउट" showed only "साइन"; the label now takes the button's width. */}
          <Text className="flex-1 text-destructive">{S.profile.signOut}</Text>
        </Button>
      </ScrollView>

      <AlertDialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <AlertDialogContent>
          {dialog?.kind === 'blocked' ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{S.profile.signOutTitle}</AlertDialogTitle>
                <AlertDialogDescription testID={TestIds.profile.signOutBlocked}>
                  {dialog.message}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel testID={TestIds.profile.signOutCancel}>
                  <Text>{S.common.done}</Text>
                </AlertDialogCancel>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{S.profile.signOutTitle}</AlertDialogTitle>
                <AlertDialogDescription>{S.profile.signOutBody}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel testID={TestIds.profile.signOutCancel}>
                  <Text>{S.common.cancel}</Text>
                </AlertDialogCancel>
                <AlertDialogAction
                  testID={TestIds.profile.signOutConfirm}
                  className="bg-destructive"
                  onPress={() => void signOutAndClear()}
                >
                  <Text className="text-destructive-foreground">{S.profile.signOut}</Text>
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
