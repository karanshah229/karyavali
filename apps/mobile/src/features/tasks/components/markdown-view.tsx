import * as Linking from 'expo-linking';
import * as React from 'react';
import { Platform, View } from 'react-native';

import { maskedSegments, unmaskMentions, type PersonId } from '@karyavali/shared';

import { Text } from '@/components/ui/text';
import { isTouchInput } from '@/lib/pointer-input';
import { cn } from '@/lib/utils';

import { parseMarkdown, type Block, type HeadingLevel, type Inline } from '../domain/markdown';

const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
});

/**
 * Mentions in a comment (KD-29): the source has one stand-in character per person (shared
 * `maskMentions`); `nameOf` gives each viewer's own name for them (L2).
 */
export type MarkdownMentions = {
  personIds: readonly PersonId[];
  nameOf: (personId: PersonId) => string;
};

/**
 * `notes`: the task's notes (KD-11), headings on the screen's title scale.
 * `comment` (KD-29): headings scaled down so they never dwarf the author line; they are bold
 * lines, not page headings (the comment is one element for screen readers, 12.4.8).
 */
export type MarkdownSize = 'notes' | 'comment';

const MarkdownContext = React.createContext<{
  size: MarkdownSize;
  mentions?: MarkdownMentions;
}>({ size: 'notes' });

/** Long words, addresses and code lines wrap inside the box instead of widening it (web). */
const WRAP = Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as object) : null;

/** Text with stand-ins shown as "@Name" (link text, code). */
function useUnmask(): (text: string) => string {
  const { mentions } = React.useContext(MarkdownContext);
  return React.useCallback(
    (text: string) =>
      mentions ? unmaskMentions(text, mentions.personIds, (id) => `@${mentions.nameOf(id)}`) : text,
    [mentions],
  );
}

/** A plain run: mentions highlighted (`--primary`, medium weight, as in the composer, 12.4.7). */
function PlainRun({ text, className }: { text: string; className?: string }) {
  const { mentions } = React.useContext(MarkdownContext);
  if (!mentions) {
    if (className) return <Text className={className}>{text}</Text>;
    return <>{text}</>;
  }
  const parts = maskedSegments(text, mentions.personIds).map((seg, i) =>
    seg.kind === 'mention' ? (
      <Text key={i} className="font-medium text-primary">
        {`@${mentions.nameOf(seg.personId)}`}
      </Text>
    ) : (
      <React.Fragment key={i}>{seg.text}</React.Fragment>
    ),
  );
  if (className) return <Text className={className}>{parts}</Text>;
  return <>{parts}</>;
}

function marksClass(part: Inline): string {
  return cn(part.bold && 'font-semibold', part.italic && 'italic', part.strike && 'line-through');
}

/**
 * Phones open the address. Browsers get a real link (KD-54), so Ctrl+click, middle-click and the
 * right-click menu work as anywhere else. Both events stay here: a click around notes starts
 * editing, and a right-click on a comment opens its menu. A held finger still opens that menu.
 */
function linkProps(url: string): object {
  if (Platform.OS !== 'web') return { onPress: () => void Linking.openURL(url) };
  type Stoppable = { stopPropagation(): void };
  return {
    href: url,
    hrefAttrs: { rel: 'noopener noreferrer' },
    onClick: (event: Stoppable) => event.stopPropagation(),
    onContextMenu: (event: Stoppable) => {
      if (!isTouchInput()) event.stopPropagation();
    },
  };
}

function Inlines({ inlines }: { inlines: Inline[] }) {
  const { mentions } = React.useContext(MarkdownContext);
  const unmask = useUnmask();
  return (
    <>
      {inlines.map((part, i) => {
        if (part.kind === 'link')
          return (
            <Text
              key={i}
              className={cn('text-primary underline', marksClass(part))}
              role="link"
              {...linkProps(
                mentions
                  ? unmaskMentions(part.url, mentions.personIds, (id) => `@{${id}}`)
                  : part.url,
              )}
            >
              {unmask(part.text)}
            </Text>
          );
        if (part.kind === 'code')
          return (
            <Text
              key={i}
              className={cn('bg-muted text-foreground', marksClass(part))}
              style={{ fontFamily: MONO }}
            >
              {unmask(part.text)}
            </Text>
          );
        return <PlainRun key={i} text={part.text} className={marksClass(part) || undefined} />;
      })}
    </>
  );
}

/**
 * H1–H4 (KD-11): sizes step down from the screen's title scale; all are headings for readers.
 * The weight is a style: the Android / web type tokens carry their own (regular) weight.
 */
const HEADING_VARIANT = {
  1: { variant: 'title1', fontWeight: '700' },
  2: { variant: 'title3', fontWeight: '700' },
  3: { variant: 'headline', fontWeight: '600' },
  4: { variant: 'subhead', fontWeight: '600' },
} as const satisfies Record<
  HeadingLevel,
  { variant: 'title1' | 'title3' | 'headline' | 'subhead'; fontWeight: '600' | '700' }
>;

/** KD-29: in a comment, H1–H2 on the `headline` step, H3–H4 body size; all bold. */
const COMMENT_HEADING_VARIANT = {
  1: { variant: 'headline', fontWeight: '700' },
  2: { variant: 'headline', fontWeight: '600' },
  3: { variant: 'default', fontWeight: '700' },
  4: { variant: 'default', fontWeight: '600' },
} as const satisfies Record<
  HeadingLevel,
  { variant: 'headline' | 'default'; fontWeight: '600' | '700' }
>;

/** Browsers get the level too (React Native has no heading levels). */
const levelProps = (level: HeadingLevel) =>
  Platform.OS === 'web' ? ({ 'aria-level': level } as object) : null;

/** Indent of a list item: one step per level. */
const indent = (depth: number) => ({ paddingLeft: 4 + depth * 20 });

function BlockView({ block }: { block: Block }) {
  const { size } = React.useContext(MarkdownContext);
  const unmask = useUnmask();
  switch (block.kind) {
    case 'blank':
      return <View className={size === 'comment' ? 'h-1' : 'h-2'} />;
    case 'heading': {
      if (size === 'comment') {
        const c = COMMENT_HEADING_VARIANT[block.level];
        return (
          <Text variant={c.variant} style={[{ fontWeight: c.fontWeight }, WRAP]}>
            <Inlines inlines={block.inlines} />
          </Text>
        );
      }
      const h = HEADING_VARIANT[block.level];
      return (
        <Text
          variant={h.variant}
          style={{ fontWeight: h.fontWeight }}
          role="heading"
          {...levelProps(block.level)}
        >
          <Inlines inlines={block.inlines} />
        </Text>
      );
    }
    case 'bullet':
      return (
        <View className="flex-row gap-2" style={indent(block.depth)}>
          <Text accessibilityElementsHidden importantForAccessibility="no">
            {block.depth % 2 === 0 ? '•' : '◦'}
          </Text>
          <Text className="min-w-0 flex-1" style={WRAP}>
            <Inlines inlines={block.inlines} />
          </Text>
        </View>
      );
    case 'numbered':
      return (
        <View className="flex-row gap-2" style={indent(block.depth)}>
          <Text style={{ fontVariant: ['tabular-nums'] }}>{`${block.number}.`}</Text>
          <Text className="min-w-0 flex-1" style={WRAP}>
            <Inlines inlines={block.inlines} />
          </Text>
        </View>
      );
    case 'task':
      // Shown, not ticked here: the notes are text. The task's Checklist is the list to tick.
      return (
        <View className="flex-row gap-2" style={indent(block.depth)}>
          <Text className="text-muted-foreground">{block.checked ? '☑' : '☐'}</Text>
          <Text
            className={cn('min-w-0 flex-1', block.checked && 'text-muted-foreground line-through')}
            style={WRAP}
          >
            <Inlines inlines={block.inlines} />
          </Text>
        </View>
      );
    case 'quote':
      return (
        <View className="border-l-4 border-border pl-3">
          <Text className="text-muted-foreground" style={WRAP}>
            <Inlines inlines={block.inlines} />
          </Text>
        </View>
      );
    case 'code':
      return (
        <View className="rounded-control bg-muted px-3 py-2">
          <Text className="text-foreground" style={[{ fontFamily: MONO }, WRAP]}>
            {unmask(block.text)}
          </Text>
        </View>
      );
    case 'rule':
      return <View className="my-1 h-px bg-border" />;
    default:
      return (
        <Text style={WRAP}>
          <Inlines inlines={block.inlines} />
        </Text>
      );
  }
}

/**
 * Renders the notes' markdown (T9 "rendered on blur") and comments (KD-29): headings H1–H4,
 * lists with nesting and task items, quotes, code, rules, bold, italic, strikethrough and links
 * (see @karyavali/shared markdown.ts). Comments pass `size="comment"` and their mentions.
 */
export function MarkdownView({
  source,
  size = 'notes',
  mentions,
}: {
  source: string;
  size?: MarkdownSize;
  mentions?: MarkdownMentions;
}) {
  const blocks = React.useMemo(() => parseMarkdown(source), [source]);
  const context = React.useMemo(() => ({ size, mentions }), [size, mentions]);
  return (
    <MarkdownContext.Provider value={context}>
      <View className="min-w-0 gap-1">
        {blocks.map((block, i) => (
          <BlockView key={i} block={block} />
        ))}
      </View>
    </MarkdownContext.Provider>
  );
}
