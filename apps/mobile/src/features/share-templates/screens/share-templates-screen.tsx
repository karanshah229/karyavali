import { Stack, useRouter } from 'expo-router';
import { ChevronRight, Copy, MessageCircle, Plus, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { SHARE_TEMPLATE_LIMITS, type ShareTemplateTarget } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  deleteShareTemplate,
  useShareTemplates,
  useShareTemplateUses,
  type ShareTemplateDoc,
} from '@/data/share-templates';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { templateAt, TemplatePickerSheet } from '../components/template-picker-sheet';
import { templateOptions } from '../domain/templates';
import { NEW_TEMPLATE_ID, shareTemplateHref } from '../navigation';
import { STS } from '../strings';

const GLOBAL: ShareTemplateTarget = { scope: 'global' };

/**
 * P14 WhatsApp templates (F-4d ix, D11; ux-spec 12.6.1): the default used when sharing, the three
 * built-ins (open read-only, "Make a copy") and my own (open to edit; long-press "Make a copy" /
 * "Delete"). "New" in the header; up to 20 own templates.
 */
export function ShareTemplatesScreen() {
  const router = useRouter();
  const own = useShareTemplates();
  const uses = useShareTemplateUses().data;
  const options = React.useMemo(() => templateOptions(own.data), [own.data]);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const menu = React.useRef<MenuHandle>(null);
  const [menuFor, setMenuFor] = React.useState<ShareTemplateDoc | null>(null);
  const [deleting, setDeleting] = React.useState<ShareTemplateDoc | null>(null);
  const full = own.data.length >= SHARE_TEMPLATE_LIMITS.count;

  const open = (id: string) => router.push(shareTemplateHref(id));
  const copyOf = (id: string) => router.push(shareTemplateHref(NEW_TEMPLATE_ID, id));
  const builtins = options.filter((o) => o.builtin);
  const rowActions = full
    ? [{ name: 'delete', label: STS.delete }]
    : [
        { name: 'copy', label: STS.copy },
        { name: 'delete', label: STS.delete },
      ];

  return (
    <View testID={TestIds.shareTemplates.screen} className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: STS.title,
          headerRight: () => (
            <Button
              variant="ghost"
              size="icon"
              testID={TestIds.shareTemplates.new}
              accessibilityLabel={STS.newLabel}
              disabled={full}
              onPress={() => router.push(shareTemplateHref(NEW_TEMPLATE_ID))}
            >
              <Icon as={Plus} size={22} className="text-primary" />
            </Button>
          ),
        }}
      />
      <ScrollView contentContainerClassName="gap-6 p-4 pb-12">
        <ListSection header={STS.defaultSection} footer={STS.defaultFootnote}>
          <ListRow
            testID={TestIds.shareTemplates.defaultRow}
            icon={MessageCircle}
            title={STS.defaultRow}
            value={templateAt(GLOBAL, options, uses).label}
            onPress={() => setPickerOpen(true)}
          />
        </ListSection>

        <ListSection header={STS.builtIn}>
          {builtins.map((t, i) => (
            <ListRow
              key={t.id}
              testID={TestIds.shareTemplates.row(t.id)}
              title={t.name}
              subtitle={firstLines(t.body)}
              navigates
              onPress={() => open(t.id)}
              className={i < builtins.length - 1 ? 'border-b border-border' : undefined}
            />
          ))}
        </ListSection>

        <View className="gap-2">
          <Text variant="section" role="heading" className="px-4">
            {STS.mine}
          </Text>
          {own.loading ? (
            <Skeleton className="h-14 w-full" />
          ) : own.data.length === 0 ? (
            <Text variant="muted" className="px-4">
              {STS.emptyMine}
            </Text>
          ) : (
            <View className="overflow-hidden rounded-xl">
              {own.data.map((t, i) => (
                <Pressable
                  key={t.id}
                  testID={TestIds.shareTemplates.row(t.id)}
                  onPress={() => open(t.id)}
                  onLongPress={() => {
                    setMenuFor(t);
                    menu.current?.present();
                  }}
                  className={cn(
                    'min-h-12 flex-row items-center gap-3 bg-card px-4 py-3 active:bg-accent',
                    i < own.data.length - 1 && 'border-b border-border',
                  )}
                  android_ripple={{ borderless: false }}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.name}, ${firstLines(t.body)}`}
                  accessibilityActions={rowActions}
                  onAccessibilityAction={(e) => {
                    if (e.nativeEvent.actionName === 'copy') copyOf(t.id);
                    else if (e.nativeEvent.actionName === 'delete') setDeleting(t);
                  }}
                >
                  <View className="flex-1 gap-0.5">
                    <Text>{t.name}</Text>
                    <Text variant="muted" numberOfLines={2}>
                      {firstLines(t.body)}
                    </Text>
                  </View>
                  {Platform.OS === 'ios' ? (
                    <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
                  ) : null}
                </Pressable>
              ))}
            </View>
          )}
          <Text
            testID={full ? TestIds.shareTemplates.limit : undefined}
            variant="footnote"
            className="px-4 text-muted-foreground"
          >
            {full ? STS.limit : STS.personalFootnote}
          </Text>
        </View>
      </ScrollView>

      <TemplatePickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        target={GLOBAL}
        options={options}
        uses={uses}
      />
      <OptionMenu
        ref={menu}
        title={menuFor?.name ?? STS.title}
        sections={[
          {
            options: [
              ...(full ? [] : [{ key: 'copy', label: STS.copy, icon: Copy }]),
              {
                key: 'delete',
                label: STS.delete,
                icon: Trash2,
                destructive: true,
                testID: menuFor ? TestIds.shareTemplates.rowDelete(menuFor.id) : undefined,
              },
            ],
          },
        ]}
        onSelect={(key) => {
          if (!menuFor) return;
          if (key === 'copy') copyOf(menuFor.id);
          else if (key === 'delete') setDeleting(menuFor);
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={fmt(STS.deleteTitle, { name: deleting?.name ?? '' })}
        description={STS.deleteBody}
        confirmLabel={STS.delete}
        cancelLabel={STS.cancel}
        destructive
        confirmTestID={TestIds.shareTemplates.deleteConfirm}
        onConfirm={() => deleting && deleteShareTemplate(deleting.id, uses)}
      />
    </View>
  );
}

/** The first two non-empty lines of a body, as the row's subtitle. */
export function firstLines(body: string): string {
  return body
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' · ');
}
