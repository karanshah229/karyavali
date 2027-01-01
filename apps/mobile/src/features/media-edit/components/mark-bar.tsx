import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FoldHorizontal,
  FoldVertical,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  UnfoldHorizontal,
  UnfoldVertical,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { cn } from '@/lib/utils';

import { BarButton, ToolRow } from './tool-button';
import { INKS, WIDTHS, type Ink, type Mark, type Width } from '../domain/marks';
import { INK_COLOR } from '../domain/shapes';
import { ME } from '../strings';

import type { Marking } from '../hooks/use-marking';

const IDS = TestIds.markBar;
const LINE_HEIGHT: Record<Width, number> = { thin: 3, medium: 7, thick: 12 };
const MOVES = [
  { way: 'left', icon: ArrowLeft, dx: -1, dy: 0 },
  { way: 'up', icon: ArrowUp, dx: 0, dy: -1 },
  { way: 'down', icon: ArrowDown, dx: 0, dy: 1 },
  { way: 'right', icon: ArrowRight, dx: 1, dy: 0 },
] as const;
const SIDES = [
  { change: 'narrower', icon: FoldHorizontal, across: -1, along: 0 },
  { change: 'wider', icon: UnfoldHorizontal, across: 1, along: 0 },
  { change: 'lower', icon: FoldVertical, across: 0, along: -1 },
  { change: 'taller', icon: UnfoldVertical, across: 0, along: 1 },
] as const;
const LETTERS = [
  { change: 'smaller', icon: ZoomOut, across: -1, along: 0 },
  { change: 'larger', icon: ZoomIn, across: 1, along: 0 },
] as const;
const LENGTH = [
  { change: 'shorter', icon: FoldHorizontal, across: -1, along: 0 },
  { change: 'longer', icon: UnfoldHorizontal, across: 1, along: 0 },
] as const;
const SIZES = { draw: [], arrow: LENGTH, box: SIDES, hide: SIDES, text: LETTERS } as const;

/**
 * Below the photo while a tool is on or a mark is chosen (KD-87 slice 3): colours and widths, then
 * "Add …", or the buttons that do everything a drag does to the chosen mark.
 */
export function MarkBar({ marking }: { marking: Marking }) {
  const { tool, selected } = marking;
  const kind = selected?.kind ?? tool;
  if (!kind) return null;
  const look = selected && 'ink' in selected ? selected : null;
  return (
    <View className="gap-1 pt-2">
      {kind === 'hide' ? null : (
        <LookRow
          ink={look?.ink ?? marking.look.ink}
          width={kind === 'text' ? null : look && 'width' in look ? look.width : marking.look.width}
          onInk={(ink) => marking.restyle({ ink })}
          onWidth={(width) => marking.restyle({ width })}
        />
      )}
      {selected || kind !== 'draw' ? (
        <ToolRow label={ME.marks.actions} gap={4}>
          {selected ? <Actions mark={selected} marking={marking} /> : null}
          {tool && tool !== 'draw' ? (
            <Button testID={IDS.add} variant="outline" onPress={marking.add}>
              <Icon as={Plus} size="md" />
              <Text>{ME.addMark[tool]}</Text>
            </Button>
          ) : null}
        </ToolRow>
      ) : null}
    </View>
  );
}

function LookRow({
  ink,
  width,
  onInk,
  onWidth,
}: {
  ink: Ink;
  /** Null: letters have no width. */
  width: Width | null;
  onInk(ink: Ink): void;
  onWidth(width: Width): void;
}) {
  return (
    <ToolRow label={ME.marks.look} gap={0}>
      {INKS.map((name) => (
        <Choice
          key={name}
          testID={IDS.ink(name)}
          label={ME.inks[name]}
          selected={name === ink}
          onPress={() => onInk(name)}
        >
          <View
            className={cn(
              'rounded-full border-2 p-0.5',
              name === ink ? 'border-primary' : 'border-transparent',
            )}
          >
            <View
              className="h-7 w-7 rounded-full border border-input"
              style={{ backgroundColor: INK_COLOR[name] }}
            />
          </View>
        </Choice>
      ))}
      {width ? <View className="mx-1 h-6 w-px bg-border" /> : null}
      {width
        ? WIDTHS.map((name) => (
            <Choice
              key={name}
              testID={IDS.width(name)}
              label={ME.widths[name]}
              selected={name === width}
              onPress={() => onWidth(name)}
            >
              <View
                className={cn(
                  'h-9 w-10 items-center justify-center rounded-control',
                  name === width && 'bg-primary-tint',
                )}
              >
                <View
                  className={cn(
                    'w-5 rounded-full',
                    name === width ? 'bg-primary' : 'bg-foreground',
                  )}
                  style={{ height: LINE_HEIGHT[name] }}
                />
              </View>
            </Choice>
          ))
        : null}
    </ToolRow>
  );
}

function Choice({
  label,
  selected,
  onPress,
  testID,
  children,
}: {
  label: string;
  selected: boolean;
  onPress(): void;
  testID: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      // Eight of them fit next to each other on a phone.
      className="h-12 w-11 items-center justify-center rounded-control active:bg-accent"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
    >
      {children}
    </Pressable>
  );
}

function Actions({ mark, marking }: { mark: Mark; marking: Marking }) {
  return (
    <>
      <BarButton
        icon={Trash2}
        label={ME.deleteMark[mark.kind]}
        onPress={marking.remove}
        testID={IDS.delete}
      />
      {mark.kind === 'text' ? (
        <BarButton
          icon={Pencil}
          label={ME.marks.editText}
          onPress={marking.startEditText}
          testID={IDS.editText}
        />
      ) : null}
      {MOVES.map(({ way, icon, dx, dy }) => (
        <BarButton
          key={way}
          icon={icon}
          label={ME.move[way]}
          onPress={() => marking.move(dx, dy)}
          testID={IDS.move(way)}
        />
      ))}
      {SIZES[mark.kind].map(({ change, icon, across, along }) => (
        <BarButton
          key={change}
          icon={icon}
          label={ME.size[change]}
          onPress={() => marking.resize(across, along)}
          testID={IDS.size(change)}
        />
      ))}
      {mark.kind === 'arrow' ? (
        <BarButton
          icon={RotateCw}
          label={ME.marks.turnArrow}
          onPress={marking.turn}
          testID={IDS.turn}
        />
      ) : null}
    </>
  );
}
