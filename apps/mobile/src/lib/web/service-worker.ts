let registration: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registers public/sw.js (built sites only); null where browsers have no service workers. */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  registration ??=
    __DEV__ || !('serviceWorker' in navigator)
      ? Promise.resolve(null)
      : navigator.serviceWorker.register('/sw.js').catch(() => null);
  return registration;
}
