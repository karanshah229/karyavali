import * as React from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  KeyboardAwareScrollView,
  KeyboardEvents,
  KeyboardStickyView,
} from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TestIds } from '@/constants/test-ids';
import { cn } from '@/lib/utils';

import { keyboardLift, type Box } from './dock-lift';

export type DetailScrollRef = React.ComponentRef<typeof KeyboardAwareScrollView>;
/** A mounted view (comment row, composer bar) that can be measured. */
export type ViewNode = React.ComponentRef<typeof View>;

type DockApi = {
  /** The comment row a reply or edit may start from (Reply, long-press). */
  anchor(node: ViewNode | null): void;
  /** A reply or edit started from the last anchored row: keep that row in view. */
  replyStarted(): void;
  /** The composer field gained or lost focus. */
  focusChanged(focused: boolean): void;
};

const DockContext = React.createContext<DockApi | null>(null);

/** The pinned composer's helpers, or null outside a task screen (tests, previews). */
export function useComposerDock(): DockApi | null {
  return React.useContext(DockContext);
}

type Props = {
  scrollRef: React.RefObject<DetailScrollRef | null>;
  /** The comment composer while the Comments tab is selected; null pins nothing. */
  composer: React.ReactNode | null;
  /** Over the scrolling part only, not the composer (where files are dropped, KD-87). */
  overlay?: React.ReactNode;
  /** Content padding (the bottom padding is set here). */
  contentContainerStyle: StyleProp<ViewStyle>;
  children: React.ReactNode;
};

/** Gap kept between a focused field (or the last comment) and the pinned composer. */
const GAP = 24;

function measure(node: ViewNode | null): Promise<Box | null> {
  return new Promise((resolve) => {
    if (!node) return resolve(null);
    node.measureInWindow((_x, y, _w, height) => resolve(height > 0 ? { y, height } : null));
  });
}

/**
 * T3 / Linked task scroll with the comment composer pinned under it (KD-38, ux-spec 12.4.7): the
 * task and the thread scroll above the composer, like a chat. The composer is a sibling after the
 * scroll view, so screen readers reach it after the comments and nothing scrolls behind it; on the
 * web it sits at the bottom of the task page, not the browser window.
 *
 * Phones: the composer rides on the keyboard (KeyboardStickyView). When its field opens the
 * keyboard the content moves up by as much as the composer did, so the last comments stay just
 * above it; for a reply or edit, only as far as needed to keep that comment in view. Other fields
 * (notes, checklist, subtasks) stay above the keyboard (KeyboardAwareScrollView); while one of them
 * has the keyboard the composer steps aside to give it the room.
 */
export function DetailScrollWithComposer({
  scrollRef,
  composer,
  overlay,
  contentContainerStyle,
  children,
}: Props) {
  const insets = useSafeAreaInsets();
  const docked = composer != null;
  const [dockHeight, setDockHeight] = React.useState(0);
  // The hairline over the composer shows only while content continues under it, so at the end
  // of the thread the composer reads as part of the Comments tab (F-4d xiv).
  const [atEnd, setAtEnd] = React.useState(true);
  // While another field (notes, checklist, a subtask) has the keyboard the composer steps aside,
  // so that field gets the room above the keyboard (it stays mounted: draft and files are kept).
  const [elsewhere, setElsewhere] = React.useState(false);

  const frame = React.useRef<ViewNode>(null);
  const dock = React.useRef<ViewNode>(null);
  const scrollY = React.useRef(0);
  const viewHeight = React.useRef(0);
  const contentHeight = React.useRef(0);
  const focused = React.useRef(false);
  const anchorNode = React.useRef<ViewNode | null>(null);
  const pendingAnchor = React.useRef<ViewNode | null>(null);
  const keyboardOpen = React.useRef(false);
  const keyboardClosing = React.useRef(false);

  const updateEnd = React.useCallback(() => {
    const end = scrollY.current + viewHeight.current >= contentHeight.current - 2;
    setAtEnd((was) => (was === end ? was : end));
  }, []);

  /** Scrolls the task up as the composer rises by `lift`, keeping `target` (if any) in view. */
  const follow = React.useCallback(
    (lift: number, target: ViewNode | null) => {
      const from = scrollY.current;
      void Promise.all([measure(frame.current), measure(dock.current), measure(target)]).then(
        ([view, bar, comment]) => {
          const by = keyboardLift({ lift, view, dock: bar, anchor: comment });
          if (by > 0) scrollRef.current?.scrollTo({ y: from + by, animated: true });
        },
      );
    },
    [scrollRef],
  );

  const api = React.useMemo<DockApi>(
    () => ({
      anchor: (node) => {
        anchorNode.current = node;
      },
      replyStarted: () => {
        // The field is about to be focused (it may already be, with the keyboard closed).
        focused.current = true;
        setElsewhere(false);
        const target = anchorNode.current;
        anchorNode.current = null;
        if (target && keyboardOpen.current) follow(0, target);
        else pendingAnchor.current = target;
      },
      focusChanged: (isFocused) => {
        focused.current = isFocused;
        if (isFocused) setElsewhere(false);
        // Focus moved to another field with the keyboard staying up (not the keyboard closing).
        else
          setTimeout(() => {
            if (!focused.current && keyboardOpen.current && !keyboardClosing.current)
              setElsewhere(true);
          }, 150);
      },
    }),
    [follow],
  );

  React.useEffect(() => {
    if (!docked) return;
    const show = KeyboardEvents.addListener('keyboardWillShow', (e) => {
      const wasOpen = keyboardOpen.current;
      keyboardOpen.current = true;
      keyboardClosing.current = false;
      if (!focused.current) setElsewhere(true);
      const target = pendingAnchor.current;
      pendingAnchor.current = null;
      // Only when the composer's own field opens the keyboard (other fields are handled by the
      // keyboard-aware scroll view) and not on a resize of an open keyboard.
      if (wasOpen || !focused.current) return;
      follow(e.height - insets.bottom, target);
    });
    const closing = KeyboardEvents.addListener('keyboardWillHide', () => {
      keyboardClosing.current = true;
    });
    const hide = KeyboardEvents.addListener('keyboardDidHide', () => {
      keyboardOpen.current = false;
      keyboardClosing.current = false;
      pendingAnchor.current = null;
      setElsewhere(false);
    });
    return () => {
      show.remove();
      closing.remove();
      hide.remove();
    };
  }, [docked, insets.bottom, follow]);

  const onScroll = React.useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.current = e.nativeEvent.contentOffset.y;
      updateEnd();
    },
    [updateEnd],
  );
  const onLayout = React.useCallback(
    (e: LayoutChangeEvent) => {
      viewHeight.current = e.nativeEvent.layout.height;
      updateEnd();
    },
    [updateEnd],
  );
  const onContentSizeChange = React.useCallback(
    (_w: number, h: number) => {
      contentHeight.current = h;
      updateEnd();
    },
    [updateEnd],
  );

  return (
    <DockContext.Provider value={api}>
      <View ref={frame} style={styles.fill} collapsable={false}>
        <KeyboardAwareScrollView
          ref={scrollRef}
          // Third-party component: plain styles (NativeWind classNames are not mapped onto it).
          style={styles.fill}
          // A focused field stays clear of the keyboard and of the composer riding on it.
          bottomOffset={docked && !elsewhere ? dockHeight + GAP : GAP}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[
            contentContainerStyle,
            { paddingBottom: docked ? GAP : insets.bottom + 32 },
          ]}
          onScroll={onScroll}
          onLayout={onLayout}
          onContentSizeChange={onContentSizeChange}
        >
          {children}
        </KeyboardAwareScrollView>
        {overlay}
      </View>
      {docked ? (
        // Closed: above the bottom safe area. Open: the keyboard covers the inset, so the offset
        // cancels it and the composer sits right on the keyboard (as FormScreen's footer).
        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
          <View
            ref={dock}
            testID={TestIds.composer.dock}
            collapsable={false}
            onLayout={(e) => setDockHeight(Math.round(e.nativeEvent.layout.height))}
            className={cn(
              'border-t bg-background px-4',
              atEnd ? 'border-transparent' : 'border-border',
            )}
            style={{ paddingBottom: insets.bottom, display: elsewhere ? 'none' : 'flex' }}
          >
            {composer}
          </View>
        </KeyboardStickyView>
      ) : null}
    </DockContext.Provider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
