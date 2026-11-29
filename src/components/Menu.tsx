import { useEffect, useRef, useState } from 'preact/hooks';
import { LANGS, type Dict, type Lang } from '../i18n';
import { installState, listenForInstall, promptInstall, type InstallState } from '../lib/install';
import { storeLang } from '../lib/lang';
import {
  disableWakeLock,
  enableWakeLock,
  isWakeLockSupported,
  setWakeLockPreference,
  wakeLockPreference,
} from '../lib/wakeLock';
import { PAGES } from '../pages';

export interface MenuProps {
  lang: Lang;
  /** Path after the language prefix ('' for home), so the switch keeps the page. */
  slug: string;
  labels: Dict['menu'];
  langNames: Dict['langName'];
}

const PANEL_ID = 'site-menu';
const IOS_HINT_ID = 'site-menu-ios-hint';

export function Menu({ lang, slug, labels, langNames }: MenuProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Off until mounted: the server render has no navigator, so the switch appears after hydration.
  const [wakeSupported, setWakeSupported] = useState(false);
  const [wakeOn, setWakeOn] = useState(false);
  // The current query string, so the language switch keeps page state (e.g. a triads progression).
  // Empty in the server render; read on mount and whenever the menu opens, because islands
  // rewrite the query with replaceState after load.
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSearch(location.search);
  }, [open]);

  useEffect(() => {
    if (!isWakeLockSupported()) return;
    const on = wakeLockPreference() === 'on';
    setWakeSupported(true);
    setWakeOn(on);
    if (on) enableWakeLock();
    return disableWakeLock;
  }, []);

  // 'none' until mounted: the server render cannot know, so the entry appears after hydration.
  const [install, setInstall] = useState<InstallState>('none');
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    const read = () => setInstall(installState());
    read();
    return listenForInstall(read);
  }, []);

  const onInstall = () => {
    if (install === 'ios') {
      setIosHint(!iosHint);
      return;
    }
    // The browser's prompt() can throw; the entry just stays as it is.
    promptInstall().catch(() => {});
  };

  const toggleWake = () => {
    const on = !wakeOn;
    setWakeOn(on);
    setWakeLockPreference(on ? 'on' : 'off');
    if (on) enableWakeLock();
    else disableWakeLock();
  };

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
    };
    const onPointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onPointer);
    };
  }, [open]);

  return (
    <div class="menu">
      <button
        ref={button}
        type="button"
        class="menu-button"
        aria-expanded={open ? 'true' : 'false'}
        aria-controls={PANEL_ID}
        aria-label={open ? labels.close : labels.open}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          {open ? (
            <path d="M6 6l12 12M18 6L6 18" />
          ) : (
            <path d="M4 7h16M4 12h16M4 17h16" />
          )}
        </svg>
      </button>
      <div ref={panel} id={PANEL_ID} class="menu-panel" hidden={!open}>
        <nav aria-label={labels.pages}>
          <ul>
            <li>
              <a href={`/${lang}/`} aria-current={slug === '' ? 'page' : undefined}>
                {labels.home}
              </a>
            </li>
            {PAGES.map((p) => (
              <li key={p.slug}>
                <a href={`/${lang}/${p.slug}`} aria-current={slug === p.slug ? 'page' : undefined}>
                  {p.title[lang]}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div class="menu-lang" role="group" aria-label={labels.language}>
          {LANGS.map((l) =>
            l === lang ? (
              <span key={l} lang={l} aria-current="true">
                {langNames[l]}
              </span>
            ) : (
              <a
                key={l}
                href={`/${l}/${slug}${search}`}
                hreflang={l}
                lang={l}
                onClick={(e) => {
                  // Take the query as it is now, not as it was when the menu opened.
                  e.currentTarget.href = `/${l}/${slug}${location.search}`;
                  storeLang(l);
                }}
              >
                {langNames[l]}
              </a>
            ),
          )}
        </div>
        {wakeSupported && (
          <button
            type="button"
            class="menu-switch"
            aria-pressed={wakeOn ? 'true' : 'false'}
            onClick={toggleWake}
          >
            {labels.wakeLock}
          </button>
        )}
        {(install === 'installable' || install === 'ios') && (
          <button
            type="button"
            class="menu-switch menu-action"
            aria-expanded={install === 'ios' ? (iosHint ? 'true' : 'false') : undefined}
            aria-controls={install === 'ios' ? IOS_HINT_ID : undefined}
            onClick={onInstall}
          >
            {labels.install}
          </button>
        )}
        {install === 'ios' && iosHint && (
          <p id={IOS_HINT_ID} class="menu-hint">
            {labels.installIos}
          </p>
        )}
      </div>
    </div>
  );
}
