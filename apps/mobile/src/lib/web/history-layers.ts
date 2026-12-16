/**
 * Browser Back for menus, sheets and unsaved forms, like Android's Back button.
 *
 * An open layer adds a history entry for the same page, so Back removes that entry first and the
 * layer is told instead of the router. An entry whose layer was closed another way is skipped: the
 * next Back goes on to the page before. Every entry carries `kvIndex` (to tell Back from Forward),
 * and layer entries also `kvLayer` and `kvDepth` (layer entries in a row on this page).
 *
 * Installed before the router (interop.web.ts), because its popstate listener must run first.
 */
type LayerState = { kvIndex?: number; kvLayer?: number; kvDepth?: number } | null;
type Layer = { onBack(): void; released: boolean };

const REARM_MS = 60;

export function createHistoryLayers(win: Window) {
  const history = win.history;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  const go = history.go.bind(history);

  const layers = new Map<number, Layer>();
  let nextId = 1;
  let current: LayerState = history.state as LayerState;
  let ownMove = false;
  let ownMoveTimer: ReturnType<typeof setTimeout> | undefined;

  const index = (state: LayerState) => state?.kvIndex ?? 0;

  history.pushState = (data, unused, url) => {
    const state = { ...(data as object), kvIndex: index(current) + 1 };
    push(state, unused, url);
    current = state;
  };
  history.replaceState = (data, unused, url) => {
    const { kvIndex = 0, kvLayer, kvDepth } = current ?? {};
    const state = { ...(data as object), kvIndex, ...(kvLayer ? { kvLayer, kvDepth } : null) };
    replace(state, unused, url);
    current = state;
  };
  // The router counts pages; step over the layer entries on top of this one.
  history.go = (delta = 0) => {
    const extra = delta < 0 ? (current?.kvDepth ?? 0) : 0;
    ownMove = true;
    clearTimeout(ownMoveTimer);
    ownMoveTimer = setTimeout(() => (ownMove = false), 300);
    go(delta - extra);
  };

  win.addEventListener(
    'popstate',
    (event) => {
      const left = current;
      current = event.state as LayerState;
      if (ownMove) {
        ownMove = false;
        return;
      }
      if (!left?.kvLayer || index(current) >= index(left)) return;
      // Back from a layer entry: the page itself does not change.
      event.stopImmediatePropagation();
      const layer = layers.get(left.kvLayer);
      layers.delete(left.kvLayer);
      if (!layer || layer.released) {
        go(-1);
        return;
      }
      layer.onBack();
      // Still open (an unsaved form that asked first): catch the next Back too.
      setTimeout(() => {
        if (!layer.released) add(layer);
      }, REARM_MS);
    },
    true,
  );

  function add(layer: Layer) {
    const id = nextId++;
    layers.set(id, layer);
    const top = current?.kvLayer ? layers.get(current.kvLayer) : undefined;
    const reuse = !!current?.kvLayer && (!top || top.released);
    if (reuse && current?.kvLayer) layers.delete(current.kvLayer);
    const state = {
      ...(history.state as object),
      kvIndex: index(current) + (reuse ? 0 : 1),
      kvLayer: id,
      kvDepth: (current?.kvDepth ?? 0) + (reuse ? 0 : 1),
    };
    if (reuse) replace(state, '');
    else push(state, '');
    current = state;
  }

  return {
    /** Opens a layer; call the result when it closes. */
    open(onBack: () => void): () => void {
      const layer: Layer = { onBack, released: false };
      add(layer);
      return () => {
        layer.released = true;
      };
    },
  };
}

let installed: ReturnType<typeof createHistoryLayers> | null = null;

export function installHistoryLayers(): ReturnType<typeof createHistoryLayers> {
  return (installed ??= createHistoryLayers(window));
}
