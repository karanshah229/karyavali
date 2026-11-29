import { Stack, useNavigation, useRouter } from 'expo-router';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  deriveProjectKey,
  LIMITS,
  validateProjectKey,
  validateProjectName,
} from '@karyavali/shared';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { createProject, sanitiseKey, useAllProjects } from '@/data';
import { projectHref } from '@/features/board/navigation';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { ProjectColorPicker } from '../components/project-color-picker';
import { ProjectIcon, type ProjectColor } from '../components/project-icon';
import { PS } from '../strings';

/** Maps a key validation code to the J2 error copy, or null. */
export function keyErrorText(
  code: ReturnType<typeof validateProjectKey>,
  key: string,
): string | null {
  switch (code) {
    case 'key_taken':
      return fmt(PS.newProject.errors.taken, { KEY: key });
    case 'key_format':
      return PS.newProject.errors.letter;
    case 'key_length':
    case 'required':
      return PS.newProject.errors.length;
    default:
      return null;
  }
}

/**
 * J2 New project (sheet; full-screen on Android): icon and colour, Name (autofocus, max 40), Key
 * (derived from the name until edited), Description. Create pushes the new project's screen.
 * Cancel with a typed name asks "Discard this project?".
 */
export function NewProjectScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { data: projects } = useAllProjects();
  const keysInUse = React.useMemo(() => projects.map((p) => p.key), [projects]);

  const [name, setName] = React.useState('');
  const [key, setKey] = React.useState('');
  const [keyEdited, setKeyEdited] = React.useState(false);
  const [description, setDescription] = React.useState('');
  const [color, setColor] = React.useState<ProjectColor>('brand');
  const [mode, setMode] = React.useState<'letters' | 'emoji'>('letters');
  const [emoji, setEmoji] = React.useState('');
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [keyTouched, setKeyTouched] = React.useState(false);

  const effectiveKey = keyEdited ? key : deriveProjectKey(name);
  const keyCode = validateProjectKey(effectiveKey, keysInUse);
  const nameOk = validateProjectName(name) === null;
  const canCreate = nameOk && keyCode === null;
  const dirty = name.trim().length > 0;
  const keyError =
    (keyTouched || keyEdited || name.length > 2) && effectiveKey
      ? keyErrorText(keyCode, effectiveKey)
      : null;

  // A typed name must not be lost to an accidental swipe (ux-spec §7).
  React.useEffect(() => {
    navigation.setOptions({ gestureEnabled: !dirty });
  }, [navigation, dirty]);

  const create = () => {
    if (!canCreate) return;
    const projectId = createProject({
      name,
      key: effectiveKey,
      description: description.trim() || null,
      color,
      avatar: mode === 'emoji' && emoji.trim() ? emoji.trim() : null,
      keysInUse,
    });
    router.back();
    setTimeout(() => router.push(projectHref(projectId)), 50);
  };

  const cancel = () => (dirty ? setDiscardOpen(true) : router.back());

  return (
    <View testID={TestIds.newProject.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: PS.newProject.title,
          headerLeft: () => (
            <Pressable
              testID={TestIds.newProject.cancel}
              onPress={cancel}
              role="button"
              accessibilityLabel={PS.newProject.cancel}
              className="min-h-12 justify-center px-2"
            >
              <Text className="text-primary">{PS.newProject.cancel}</Text>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable
              testID={TestIds.newProject.create}
              onPress={create}
              disabled={!canCreate}
              role="button"
              accessibilityLabel={PS.newProject.create}
              accessibilityState={{ disabled: !canCreate }}
              className={cn('min-h-12 justify-center px-2', !canCreate && 'opacity-40')}
            >
              <Text className="font-semibold text-primary">{PS.newProject.create}</Text>
            </Pressable>
          ),
        }}
      />
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}
      >
        <View className="items-center gap-3">
          <View testID={TestIds.newProject.iconPreview}>
            <ProjectIcon
              name={name || PS.newProject.title}
              color={color}
              avatar={mode === 'emoji' ? emoji : null}
              size={72}
            />
          </View>
          <Text variant="subhead" className="text-muted-foreground">
            {PS.newProject.icon}
          </Text>
          <ProjectColorPicker value={color} onChange={setColor} testID={TestIds.newProject.color} />
          <SegmentedControl
            className="w-full"
            accessibilityLabel={PS.newProject.icon}
            value={mode}
            onChange={setMode}
            options={[
              {
                value: 'letters',
                label: PS.newProject.letters,
                testID: TestIds.newProject.lettersMode,
              },
              { value: 'emoji', label: PS.newProject.emoji, testID: TestIds.newProject.emojiMode },
            ]}
          />
          {mode === 'emoji' ? (
            <Input
              testID={TestIds.newProject.emojiInput}
              value={emoji}
              onChangeText={(t) => setEmoji(Array.from(t).slice(-2).join(''))}
              accessibilityLabel={PS.newProject.emojiInput}
              placeholder="🏠"
              className="w-24 text-center"
            />
          ) : null}
        </View>

        <Field label={PS.newProject.name}>
          <Input
            testID={TestIds.newProject.nameInput}
            value={name}
            onChangeText={setName}
            autoFocus
            maxLength={LIMITS.projectName}
            accessibilityLabel={PS.newProject.name}
            returnKeyType="next"
          />
        </Field>

        <Field label={PS.newProject.key} help={PS.newProject.keyHelp}>
          <Input
            testID={TestIds.newProject.keyInput}
            value={effectiveKey}
            onChangeText={(t) => {
              setKeyEdited(true);
              setKey(sanitiseKey(t));
            }}
            onBlur={() => setKeyTouched(true)}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={LIMITS.projectKeyMax}
            accessibilityLabel={PS.newProject.key}
            accessibilityHint={PS.newProject.keyHelp}
          />
          {keyError ? (
            <Text
              testID={TestIds.newProject.keyError}
              variant="footnote"
              className="text-destructive"
              accessibilityLiveRegion="polite"
            >
              {keyError}
            </Text>
          ) : null}
        </Field>

        <Field label={PS.newProject.description}>
          <Input
            testID={TestIds.newProject.descriptionInput}
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={LIMITS.projectDescription}
            accessibilityLabel={PS.newProject.description}
            className="min-h-24 py-3"
            textAlignVertical="top"
          />
        </Field>

        <Text variant="footnote" className="text-muted-foreground">
          {PS.newProject.footnote}
        </Text>
      </KeyboardAwareScrollView>

      <ConfirmDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title={PS.newProject.discardTitle}
        confirmLabel={PS.newProject.discard}
        cancelLabel={PS.newProject.keepEditing}
        destructive
        confirmTestID={TestIds.newProject.discardConfirm}
        cancelTestID={TestIds.newProject.discardCancel}
        onConfirm={() => router.back()}
      />
    </View>
  );
}

function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <View className="gap-1.5">
      <Text variant="subhead" className="font-semibold">
        {label}
      </Text>
      {children}
      {help ? (
        <Text variant="footnote" className="text-muted-foreground">
          {help}
        </Text>
      ) : null}
    </View>
  );
}
