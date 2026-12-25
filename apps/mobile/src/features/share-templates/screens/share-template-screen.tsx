import { Stack } from 'expo-router';
import { MessageCircle } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  builtinShareTemplate,
  copyName,
  isBuiltinShareTemplateId,
  SHARE_TEMPLATE_LIMITS,
  SHARE_TEMPLATE_VARIABLES,
  unknownShareVariables,
  type ShareTemplateVariable,
} from '@karyavali/shared';

import { EmptyState } from '@/components/empty-state';
import { HeaderTextButton } from '@/components/navigation/header-buttons';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  createShareTemplate,
  deleteShareTemplate,
  updateShareTemplate,
  useShareTemplates,
  useShareTemplateUses,
} from '@/data/share-templates';
import { WhatsAppText } from '@/features/tasks/components/share-sheet';
import { buildShareMessage, lastLineFor } from '@/features/tasks/domain/whatsapp-message';
import { AUTOSAVE_MS } from '@/hooks/use-autosave-text';
import { useRouter } from '@/hooks/use-router';
import { fmt, getLocale } from '@/i18n';
import { useInProgress } from '@/lib/in-progress';
import { shortcutHint, useSubmitKeys } from '@/lib/submit-keys';

import { previewTask } from '../domain/templates';
import { NEW_TEMPLATE_ID, shareTemplateHref } from '../navigation';
import { STS } from '../strings';

/** How long after the last keystroke an edit is saved (D14 autosave, shared with useAutosaveText). */
export { AUTOSAVE_MS } from '@/hooks/use-autosave-text';

/**
 * P16 WhatsApp template (F-4d ix, D11; ux-spec 12.6.1). Three modes:
 * - built-in: read-only message, preview and "Make a copy";
 * - new (`templateId` = "new", optionally a copy of `from`): one "Create" button (D14);
 * - mine: name and message autosave; "Make a copy", "Delete template" (after an alert, D15).
 * Fields are inserted at the cursor from the field list; the preview uses the task last opened
 * in Share on WhatsApp, else an example task.
 */
export function ShareTemplateScreen({ templateId, from }: { templateId: string; from?: string }) {
  const own = useShareTemplates();
  if (isBuiltinShareTemplateId(templateId)) {
    const t = builtinShareTemplate(templateId, getLocale());
    return t ? (
      <Editor mode="builtin" id={t.id} name={t.name} body={t.body} ownCount={own.data.length} />
    ) : null;
  }
  if (own.loading) {
    return (
      <View className="flex-1 gap-3 bg-background p-4">
        <Stack.Screen options={{ title: '' }} />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
      </View>
    );
  }
  if (templateId === NEW_TEMPLATE_ID) {
    const source =
      (from ? builtinShareTemplate(from, getLocale()) : null) ??
      own.data.find((t) => t.id === from) ??
      null;
    return (
      <Editor
        mode="new"
        id={null}
        copiedFrom={source ? (from ?? null) : null}
        name={source ? copyName(source.name, STS.copySuffix) : STS.newName}
        body={source?.body ?? ''}
        ownCount={own.data.length}
      />
    );
  }
  const mine = own.data.find((t) => t.id === templateId);
  if (!mine) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: '' }} />
        <EmptyState icon={MessageCircle} title={STS.unavailable} body="" />
      </View>
    );
  }
  return (
    <Editor
      key={mine.id}
      mode="edit"
      id={mine.id}
      name={mine.name}
      body={mine.body}
      ownCount={own.data.length}
    />
  );
}

type EditorProps = {
  mode: 'builtin' | 'new' | 'edit';
  id: string | null;
  name: string;
  body: string;
  ownCount: number;
  copiedFrom?: string | null;
};

function Editor({ mode, id, name: name0, body: body0, ownCount, copiedFrom }: EditorProps) {
  const router = useRouter();
  const uses = useShareTemplateUses().data;
  const [name, setName] = React.useState(name0);
  const [body, setBody] = React.useState(body0);
  const { confirm, element: confirmElement } = useConfirm();
  const selection = React.useRef({ start: body0.length, end: body0.length });
  const saved = React.useRef({ name: name0, body: body0 });
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const deleted = React.useRef(false);
  const readOnly = mode === 'builtin';
  useInProgress(!readOnly);
  const full = ownCount >= SHARE_TEMPLATE_LIMITS.count;

  const nameOk = name.trim().length > 0;
  const bodyOk = body.trim().length > 0;
  const unknown = unknownShareVariables(body);

  // ---------- autosave (mine only) ----------
  const latest = React.useRef({ name, body });
  const flush = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (mode !== 'edit' || !id || deleted.current) return;
    const { name: n, body: b } = latest.current;
    const patch: { name?: string; body?: string } = {};
    if (n.trim() && n.replace(/\s+/g, ' ').trim() !== saved.current.name) patch.name = n;
    if (b.trim() && b !== saved.current.body) patch.body = b;
    if (patch.name === undefined && patch.body === undefined) return;
    updateShareTemplate(id, patch);
    saved.current = {
      name: patch.name !== undefined ? patch.name.replace(/\s+/g, ' ').trim() : saved.current.name,
      body: patch.body ?? saved.current.body,
    };
  }, [mode, id]);
  const schedule = () => {
    if (mode !== 'edit') return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_MS);
  };
  // Leaving the screen saves what is pending.
  React.useEffect(() => flush, [flush]);

  const onName = (t: string) => {
    setName(t);
    latest.current = { ...latest.current, name: t };
    schedule();
  };
  const onBody = (t: string) => {
    setBody(t);
    latest.current = { ...latest.current, body: t };
    schedule();
  };

  const insert = (v: ShareTemplateVariable) => {
    const token = `{${v}}`;
    if (body.length + token.length > SHARE_TEMPLATE_LIMITS.body) return;
    const { start, end } = selection.current;
    const s = Math.min(start, body.length);
    const e = Math.min(Math.max(end, s), body.length);
    const next = body.slice(0, s) + token + body.slice(e);
    selection.current = { start: s + token.length, end: s + token.length };
    onBody(next);
  };

  const create = () => {
    if (!nameOk || !bodyOk || full) return;
    const newId = createShareTemplate({ name, body, copiedFrom, existingCount: ownCount });
    router.replace(shareTemplateHref(newId));
  };
  // Desktop web (KD-3): a new template is created; an existing one saves as editing ends.
  const submit = mode === 'new' ? create : undefined;
  const nameKeys = useSubmitKeys({ onSubmit: submit });
  const bodyKeys = useSubmitKeys({ onSubmit: submit, enter: 'newline' });
  const copy = () => {
    flush();
    if (id) router.push(shareTemplateHref(NEW_TEMPLATE_ID, id));
  };

  const preview = previewTask();
  const message = bodyOk
    ? buildShareMessage(preview.info, {
        body,
        greetingName: preview.greetingName,
        alsoAssigned: preview.alsoAssigned,
        lastLine: lastLineFor(null, preview.deepLink),
      })
    : '';

  return (
    <View testID={TestIds.shareTemplates.editor} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: mode === 'new' ? STS.newTitle : name0,
          // P15: a new template is Cancel / title / Create; saved ones autosave and keep Back.
          ...(mode === 'new'
            ? {
                headerBackVisible: false,
                headerLeft: () => (
                  <HeaderTextButton
                    testID={TestIds.shareTemplates.cancel}
                    label={STS.cancel}
                    onPress={() => router.back()}
                  />
                ),
                headerRight: () => (
                  <HeaderTextButton
                    testID={TestIds.shareTemplates.create}
                    label={STS.create}
                    onPress={create}
                    disabled={!nameOk || !bodyOk || full}
                    primary
                    {...shortcutHint()}
                  />
                ),
              }
            : {}),
        }}
      />
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
        contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 48 }}
      >
        {readOnly ? (
          <Text testID={TestIds.shareTemplates.builtinNote} variant="footnote" className="px-1">
            {STS.builtinNote}
          </Text>
        ) : (
          <Field label={STS.name}>
            <Input
              testID={TestIds.shareTemplates.nameInput}
              value={name}
              onChangeText={onName}
              onBlur={flush}
              maxLength={SHARE_TEMPLATE_LIMITS.name}
              accessibilityLabel={STS.nameLabel}
              {...nameKeys}
              autoFocus={mode === 'new' && !copiedFrom}
            />
            {!nameOk ? <ErrorText text={STS.nameRequired} /> : null}
          </Field>
        )}

        <Field label={STS.body} help={readOnly ? undefined : STS.bodyHelp}>
          {readOnly ? (
            <View className="rounded-group bg-card p-3">
              <Text testID={TestIds.shareTemplates.bodyInput} selectable>
                {body}
              </Text>
            </View>
          ) : (
            <>
              <Input
                testID={TestIds.shareTemplates.bodyInput}
                value={body}
                onChangeText={onBody}
                onBlur={flush}
                onSelectionChange={(e) => {
                  selection.current = e.nativeEvent.selection;
                }}
                multiline
                maxLength={SHARE_TEMPLATE_LIMITS.body}
                accessibilityLabel={STS.bodyLabel}
                {...bodyKeys}
                autoCapitalize="sentences"
                className="min-h-40 py-3"
                textAlignVertical="top"
              />
              <View className="flex-row justify-between gap-2 px-1">
                {!bodyOk ? <ErrorText text={STS.bodyRequired} /> : <View />}
                <Text variant="footnote" className="text-muted-foreground">
                  {fmt(STS.counter, { n: body.length, max: SHARE_TEMPLATE_LIMITS.body })}
                </Text>
              </View>
              {unknown.length ? (
                <Text
                  testID={TestIds.shareTemplates.unknown}
                  variant="footnote"
                  className="px-1 text-muted-foreground"
                >
                  {fmt(STS.unknown, { names: unknown.map((u) => `{${u}}`).join(', ') })}
                </Text>
              ) : null}
            </>
          )}
        </Field>

        {readOnly ? null : (
          <Field label={STS.insert}>
            <View className="flex-row flex-wrap gap-2">
              {SHARE_TEMPLATE_VARIABLES.map((v) => (
                <Pressable
                  key={v}
                  testID={TestIds.shareTemplates.variable(v)}
                  onPress={() => insert(v)}
                  role="button"
                  accessibilityLabel={fmt(STS.insertLabel, { field: STS.variables[v] })}
                  className="min-h-12 justify-center rounded-full border border-border bg-card px-3 active:bg-accent"
                >
                  <Text variant="subhead">{STS.variables[v]}</Text>
                </Pressable>
              ))}
            </View>
          </Field>
        )}

        <Field
          label={STS.preview}
          help={
            preview.taskTitle ? fmt(STS.previewOf, { task: preview.taskTitle }) : STS.previewSample
          }
        >
          <View testID={TestIds.shareTemplates.preview} className="rounded-group bg-muted p-3">
            <WhatsAppText text={message} />
          </View>
        </Field>

        {mode === 'new' ? null : (
          <View className="gap-2">
            <Button
              variant={readOnly ? 'default' : 'secondary'}
              testID={TestIds.shareTemplates.copy}
              disabled={full}
              onPress={copy}
            >
              <Text>{STS.copy}</Text>
            </Button>
            {full ? (
              <Text testID={TestIds.shareTemplates.limit} variant="footnote" className="px-1">
                {STS.limit}
              </Text>
            ) : null}
            {mode === 'edit' ? (
              <Button
                variant="ghost"
                testID={TestIds.shareTemplates.delete}
                onPress={() =>
                  confirm({
                    title: fmt(STS.deleteTitle, { name: name.trim() || name0 }),
                    description: STS.deleteBody,
                    confirmLabel: STS.delete,
                    cancelLabel: STS.cancel,
                    confirmTestID: TestIds.shareTemplates.deleteConfirm,
                    onConfirm: () => {
                      if (!id) return;
                      deleted.current = true;
                      deleteShareTemplate(id, uses);
                      router.back();
                    },
                  })
                }
              >
                <Text className="text-destructive">{STS.deleteTemplate}</Text>
              </Button>
            ) : null}
          </View>
        )}
        {mode === 'new' && full ? (
          <Text testID={TestIds.shareTemplates.limit} variant="footnote" className="px-1">
            {STS.limit}
          </Text>
        ) : null}
      </KeyboardAwareScrollView>

      {confirmElement}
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
      <Text variant="subhead" role="heading" className="px-1 font-semibold">
        {label}
      </Text>
      {children}
      {help ? (
        <Text variant="footnote" className="px-1 text-muted-foreground">
          {help}
        </Text>
      ) : null}
    </View>
  );
}

function ErrorText({ text }: { text: string }) {
  return (
    <Text
      testID={TestIds.shareTemplates.error}
      variant="footnote"
      className="px-1 text-destructive"
      role="alert"
    >
      {text}
    </Text>
  );
}
