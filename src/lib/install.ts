// PWA install state: the browser's install prompt on Chromium, a manual hint on iOS Safari.

export type InstallState = 'standalone' | 'installable' | 'ios' | 'none';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let attached = false;
const subscribers = new Set<() => void>();

function notify(): void {
  for (const fn of [...subscribers]) fn();
}

function onBeforeInstallPrompt(e: Event): void {
  e.preventDefault();
  deferred = e as BeforeInstallPromptEvent;
  notify();
}

function onAppInstalled(): void {
  deferred = null;
  notify();
}

/** Idempotent. Also runs at import, so an early event is kept; one fired before the module loads is missed. */
function attach(): void {
  if (attached || typeof window === 'undefined') return;
  attached = true;
  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onAppInstalled);
}

attach();

function isStandalone(): boolean {
  try {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
  } catch {
    // Ignore: fall through to the iOS flag.
  }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent || '';
  // iPadOS 13+ reports as a Mac, distinguishable only by its touch points.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

export function installState(): InstallState {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator) return 'none';
  if (isStandalone()) return 'standalone';
  if (deferred) return 'installable';
  if (isIosSafari()) return 'ios';
  return 'none';
}

/** Subscribe to state changes; returns the unsubscribe function. */
export function listenForInstall(onChange: () => void): () => void {
  attach();
  subscribers.add(onChange);
  return () => {
    subscribers.delete(onChange);
  };
}

/** Show the browser's install prompt; a no-op unless the state is installable. */
export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  deferred = null;
  try {
    await event.prompt();
  } finally {
    notify();
  }
}
