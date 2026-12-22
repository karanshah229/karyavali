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
  /** The comment row a reply or edit is about: kept in view when the keyboard opens. */
  anchor(node: ViewNode | null): void;
  /** The composer field gained or lost focus; `withContext` = it opened for a reply or edit. */
  focusChanged(focused: boolean, withContext: boolean): void;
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
 * (notes, checklist, subtasks) stay above the keyboard and the composer (KeyboardAwareScrollView).
 */
export function DetailScrollWithComposer({
  scrollRef,
  composer,
  contentContainerStyle,
  children,
}: Props) {
  const insets = useSafeAreaInsets();
  const docked = composer != null;
  const [dockHeight, setDockHeight] = React.useState(0);
  // The hairline over the composer shows only while content continues under it, so at the end
  // of the thread the composer reads as part of the Comments tab (F-4d xiv).
  const [atEnd, setAtEnd] = React.useState(true);

  const frame = React.useRef<ViewNode>(null);
  const dock = React.useRef<ViewNode>(null);
  const scrollY = React.useRef(0);
  const viewHeight = React.useRef(0);
  const contentHeight = React.useRef(0);
  const focused = React.useRef(false);
  const anchorNode = React.useRef<ViewNode | null>(null);
  const useAnchor = React.useRef(false);
  const keyboardOpen = React.useRef(false);

  const updateEnd = React.useCallback(() => {
    const end = scrollY.current + viewHeight.current >= contentHeight.current - 2;
    setAtEnd((was) => (was === end ? was : end));
  }, []);

  const api = React.useMemo<DockApi>(
    () => ({
      anchor: (node) => {
        anchorNode.current = node;
      },
      focusChanged: (isFocused, withContext) => {
        focused.current = isFocused;
        useAnchor.current = isFocused && withContext && anchorNode.current != null;
      },
    }),
    [],
  );

  React.useEffect(() => {
    if (!docked) return;
    const show = KeyboardEvents.addListener('keyboardWillShow', (e) => {
      const wasOpen = keyboardOpen.current;
      keyboardOpen.current = true;
      // Only when the composer's own field opens the keyboard (other fields are handled by the
      // keyboard-aware scroll view) and not on a resize of an open keyboard.
      if (wasOpen || !focused.current) return;
      const lift = e.height - insets.bottom;
      const from = scrollY.current;
      const target = useAnchor.current ? anchorNode.current : null;
      useAnchor.current = false;
      anchorNode.current = null;
      void Promise.all([measure(frame.current), measure(dock.current), measure(target)]).then(
        ([view, bar, comment]) => {
          const by = keyboardLift({ lift, view, dock: bar, anchor: comment });
          if (by > 0) scrollRef.current?.scrollTo({ y: from + by, animated: true });
        },
      );
    });
    const hide = KeyboardEvents.addListener('keyboardDidHide', () => {
      keyboardOpen.current = false;
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [docked, insets.bottom, scrollRef]);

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
          bottomOffset={docked ? dockHeight + GAP : GAP}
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
            style={{ paddingBottom: insets.bottom }}
          >
            {composer}
          </View>
        </KeyboardStickyView>
      ) : null}
    </DockContext.Provider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
