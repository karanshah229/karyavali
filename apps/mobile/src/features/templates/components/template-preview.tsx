import {
  CalendarDays,
  CircleDot,
  Hash,
  ToggleLeft,
  Type,
  Zap,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  countStarterTasks,
  FIELD_TYPE_ICON,
  type FieldDef,
  type FieldType,
} from '@karyavali/shared';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { FS } from '@/features/fields/strings';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { ruleText } from '@/features/rules/domain/rule-draft';
import { RowHairline } from '@/features/tasks/components/property-row';
import { TagDot } from '@/features/tasks/components/tag-pill';
import { fmt } from '@/i18n';

import { starterTaskDetail, type TemplateEntry } from '../domain/templates';
import { TS } from '../strings';

const ICONS: Record<string, LucideIcon> = {
  type: Type,
  hash: Hash,
  'calendar-days': CalendarDays,
  'circle-dot': CircleDot,
  'toggle-left': ToggleLeft,
};

export function fieldTypeIcon(type: FieldType): LucideIcon {
  return ICONS[FIELD_TYPE_ICON[type]] ?? Type;
}

type Props = {
  entry: TemplateEntry;
  includeStarterTasks: boolean;
  onIncludeStarterTasks(next: boolean): void;
  onUse(): void;
};

/**
 * J23 Template preview (12B.16): header, STATUSES, TAGS, FIELDS, RULES (saved templates),
 * STARTER TASKS with the "Add starter tasks" switch, and "Use template" at the bottom.
 */
export function TemplatePreview({
  entry,
  includeStarterTasks,
  onIncludeStarterTasks,
  onUse,
}: Props) {
  const insets = useSafeAreaInsets();
  const t = entry.template;
  const starterCount = countStarterTasks(t.starterTasks);
  const fieldById = React.useMemo(() => {
    const map = new Map<string, FieldDef<unknown>>();
    t.fieldDefs.forEach((f, i) =>
      map.set(f.id, {
        name: f.name,
        type: f.type,
        options: f.options,
        order: String(i),
        createdAt: null,
        deletedAt: null,
      }),
    );
    return map;
  }, [t.fieldDefs]);
  const names = {
    status: (id: string) => t.columns.find((c) => c.id === id)?.name ?? null,
    tag: (id: string) => t.tags.find((x) => x.id === id)?.name ?? null,
    person: () => null,
    field: (id: string) => fieldById.get(id) ?? null,
  };

  return (
    <View testID={TestIds.templates.previewScreen} className="flex-1">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 24 }}>
        <View className="items-center gap-2">
          <ProjectIcon name={t.name} color={t.color} avatar={t.icon} size={56} />
          <Text variant="title3" role="heading">
            {t.name}
          </Text>
          <Text variant="muted" className="text-center">
            {entry.subtitle}
          </Text>
        </View>

        <Section title={TS.j23.statuses}>
          {t.columns.map((c) => (
            <View key={c.id} className="min-h-11 flex-row items-center gap-3 bg-card px-4 py-2">
              <Text>{c.name}</Text>
            </View>
          ))}
        </Section>

        {t.tags.length ? (
          <Section title={TS.j23.tags} plain>
            <View className="flex-row flex-wrap gap-2">
              {t.tags.map((tag) => (
                <View
                  key={tag.id}
                  className="flex-row items-center gap-1.5 rounded-full bg-card px-3 py-1.5"
                >
                  <TagDot color={tag.color} />
                  <Text variant="footnote">{tag.name}</Text>
                </View>
              ))}
            </View>
          </Section>
        ) : null}

        {t.fieldDefs.length ? (
          <Section title={TS.j23.fields}>
            {t.fieldDefs.map((f) => (
              <View key={f.id} className="min-h-11 flex-row items-center gap-3 bg-card px-4 py-2">
                <Icon as={fieldTypeIcon(f.type)} size="md" className="text-muted-foreground" />
                <Text className="flex-1">{f.name}</Text>
                <Text variant="muted">
                  {f.type === 'select'
                    ? fmt(TS.j23.selectOptions, { n: f.options.length })
                    : FS.types[f.type]}
                </Text>
              </View>
            ))}
          </Section>
        ) : null}

        {t.rules.length ? (
          <Section title={TS.j23.rules} footer={TS.j23.rulesNote}>
            {t.rules.map((r, i) => (
              <View key={`${r.name}-${i}`} className="flex-row gap-3 bg-card px-4 py-3">
                <Icon as={Zap} size="md" className="mt-0.5 text-primary" />
                <View className="flex-1 gap-0.5">
                  <Text className="font-semibold">{r.name}</Text>
                  <Text variant="muted">{ruleText(r, names)}</Text>
                </View>
              </View>
            ))}
          </Section>
        ) : null}

        {starterCount ? (
          <Section title={fmt(TS.j23.starterTasks, { n: starterCount })}>
            {t.starterTasks.map((s, i) => {
              const detail = starterTaskDetail(s);
              return (
                <View key={`${s.title}-${i}`} className="gap-0.5 bg-card px-4 py-2.5">
                  <Text>{s.title}</Text>
                  {detail ? <Text variant="muted">{detail}</Text> : null}
                </View>
              );
            })}
            <View className="min-h-12 flex-row items-center gap-3 bg-card px-4 py-2">
              {/* Inset hairline (O2) from the row text. */}
              <RowHairline top inset={16} />
              <Text className="flex-1">{TS.j23.addStarter}</Text>
              <Switch
                testID={TestIds.templates.previewStarterSwitch}
                checked={includeStarterTasks}
                onCheckedChange={onIncludeStarterTasks}
                accessibilityLabel={`${TS.j23.addStarter}, ${starterCount}`}
              />
            </View>
          </Section>
        ) : null}
      </ScrollView>
      <View className="px-4 pt-2" style={{ paddingBottom: insets.bottom + 12 }}>
        <Button testID={TestIds.templates.previewUse} onPress={onUse}>
          <Text>{TS.j23.use}</Text>
        </Button>
      </View>
    </View>
  );
}

function Section({
  title,
  footer,
  plain,
  children,
}: {
  title: string;
  footer?: string;
  plain?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View className="gap-2">
      <Text variant="section" role="heading" className="px-4">
        {title}
      </Text>
      {plain ? children : <View className="overflow-hidden rounded-group">{children}</View>}
      {footer ? (
        <Text variant="footnote" className="px-4 text-muted-foreground">
          {footer}
        </Text>
      ) : null}
    </View>
  );
}
