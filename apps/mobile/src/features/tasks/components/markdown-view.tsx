import * as Linking from 'expo-linking';
import * as React from 'react';
import { View } from 'react-native';

import { Text } from '@/components/ui/text';

import { parseMarkdown, type Inline } from '../domain/markdown';

function Inlines({ inlines }: { inlines: Inline[] }) {
  return (
    <>
      {inlines.map((part, i) => {
        if (part.kind === 'bold')
          return (
            <Text key={i} className="font-semibold">
              {part.text}
            </Text>
          );
        if (part.kind === 'italic')
          return (
            <Text key={i} className="italic">
              {part.text}
            </Text>
          );
        if (part.kind === 'link')
          return (
            <Text
              key={i}
              className="text-primary underline"
              role="link"
              onPress={() => void Linking.openURL(part.url)}
            >
              {part.text}
            </Text>
          );
        return <React.Fragment key={i}>{part.text}</React.Fragment>;
      })}
    </>
  );
}

/** Renders light markdown (T9 "rendered on blur"): headings, lists, bold, italic, links. */
export function MarkdownView({ source }: { source: string }) {
  const blocks = React.useMemo(() => parseMarkdown(source), [source]);
  return (
    <View className="gap-1">
      {blocks.map((block, i) => {
        switch (block.kind) {
          case 'blank':
            return <View key={i} className="h-2" />;
          case 'heading':
            return (
              <Text key={i} variant="headline" role="heading">
                <Inlines inlines={block.inlines} />
              </Text>
            );
          case 'bullet':
            return (
              <View key={i} className="flex-row gap-2 pl-1">
                <Text accessibilityElementsHidden importantForAccessibility="no">
                  •
                </Text>
                <Text className="flex-1">
                  <Inlines inlines={block.inlines} />
                </Text>
              </View>
            );
          case 'numbered':
            return (
              <View key={i} className="flex-row gap-2 pl-1">
                <Text style={{ fontVariant: ['tabular-nums'] }}>{`${block.number}.`}</Text>
                <Text className="flex-1">
                  <Inlines inlines={block.inlines} />
                </Text>
              </View>
            );
          default:
            return (
              <Text key={i}>
                <Inlines inlines={block.inlines} />
              </Text>
            );
        }
      })}
    </View>
  );
}
