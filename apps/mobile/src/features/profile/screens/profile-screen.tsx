import { Stack, useRouter } from 'expo-router';
import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Text } from '@/components/ui/text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAuthStore } from '@/stores/auth';
import type { ThemePreference } from '@/stores/theme';

const APPEARANCE: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/**
 * P1 Profile and settings, M0 subset (ux-spec §10). Wave 2 adds Edit profile, People (contacts)
 * and About. Appearance (P5) is shown inline as a segmented control until its own screen exists.
 */
export function ProfileScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const { preference, setPreference } = useColorScheme();

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Profile and settings',
          headerRight:
            Platform.OS === 'ios'
              ? () => (
                  <Button variant="ghost" onPress={() => router.back()}>
                    <Text className="text-primary">Done</Text>
                  </Button>
                )
              : undefined,
        }}
      />
      <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 p-4">
        <Card>
          <CardContent className="gap-1">
            <Text variant="headline">{user?.displayName ?? 'Your name'}</Text>
            <Text variant="subhead" className="text-muted-foreground">
              {user?.phoneNumber ?? 'Phone number'}
            </Text>
          </CardContent>
        </Card>

        <View className="gap-2">
          <Text variant="section" role="heading" className="px-1">
            Appearance
          </Text>
          <Tabs value={preference} onValueChange={(v) => setPreference(v as ThemePreference)}>
            <TabsList>
              {APPEARANCE.map((o) => (
                <TabsTrigger key={o.value} value={o.value}>
                  <Text>{o.label}</Text>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </View>

        <Separator />

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost">
              <Text className="text-destructive">Sign out</Text>
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Sign out?</AlertDialogTitle>
              <AlertDialogDescription>
                Your tasks will be removed from this phone. They stay safe in your account.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <Text>Cancel</Text>
              </AlertDialogCancel>
              <AlertDialogAction onPress={signOut} className="bg-destructive">
                <Text className="text-destructive-foreground">Sign out</Text>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </ScrollView>
    </>
  );
}
