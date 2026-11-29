import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { Menu } from '../Menu';
import { PAGES } from '../../pages';
import { t } from '../../i18n';
import { render as preactRender } from 'preact';
import * as install from '../../lib/install';

vi.mock('../../lib/install', async (orig) => {
  const actual = await orig<typeof import('../../lib/install')>();
  return {
    installState: vi.fn(actual.installState),
    listenForInstall: vi.fn(actual.listenForInstall),
    promptInstall: vi.fn(actual.promptInstall),
  };
});

const renderMenu = (lang: 'pl' | 'en', slug: string) =>
  render(<Menu lang={lang} slug={slug} labels={t(lang).menu} langNames={t(lang).langName} />);

describe('Menu', () => {
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(navigator, 'wakeLock');
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('menu toggles aria-expanded and closes on Escape with focus returned', () => {
    renderMenu('pl', 'caged');
    const button = screen.getByRole('button', { name: 'Otwórz menu' });
    const panelId = button.getAttribute('aria-controls')!;
    const panel = document.getElementById(panelId)!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Zamknij menu');
    expect(panel.hidden).toBe(false);
    expect(panel.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(button);
  });

  it('menu closes on a second activation of the button', () => {
    renderMenu('en', 'caged');
    const button = screen.getByRole('button', { name: 'Open menu' });
    const panel = document.getElementById(button.getAttribute('aria-controls')!)!;

    fireEvent.click(button);
    expect(panel.hidden).toBe(false);

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Open menu');
    expect(panel.hidden).toBe(true);
  });

  it('menu lists registry pages and links the switch to the same page in the other language', () => {
    renderMenu('en', 'caged');
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));

    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/en/');
    for (const page of PAGES) {
      expect(screen.getByRole('link', { name: page.title.en }).getAttribute('href')).toBe(`/en/${page.slug}`);
    }

    const other = screen.getByRole('link', { name: 'Polski' });
    expect(other.getAttribute('href')).toBe('/pl/caged');
    expect(other.getAttribute('hreflang')).toBe('pl');
    expect(screen.queryByRole('link', { name: 'English' })).toBeNull();

    other.addEventListener('click', (e) => e.preventDefault()); // keep jsdom from navigating
    fireEvent.click(other);
    expect(localStorage.getItem('guitar.lang')).toBe('pl');
  });

  it('language switch keeps the current query', () => {
    const start = location.pathname + location.search;
    try {
      // Triads page with a shared progression: the EN link carries the query.
      history.replaceState(null, '', '/pl/triads?mode=changes&prog=G+C+D+G');
      renderMenu('pl', 'triads');
      fireEvent.click(screen.getByRole('button', { name: 'Otwórz menu' }));
      const en = screen.getByRole('link', { name: 'English' });
      expect(en.getAttribute('href')).toBe('/en/triads?mode=changes&prog=G+C+D+G');

      // The explorer rewrites the query after load; the link follows it at click time.
      history.replaceState(null, '', '/pl/triads?mode=changes&prog=C+G+Am+F');
      en.addEventListener('click', (e) => e.preventDefault()); // keep jsdom from navigating
      fireEvent.click(en);
      expect(en.getAttribute('href')).toBe('/en/triads?mode=changes&prog=C+G+Am+F');
      expect(localStorage.getItem('guitar.lang')).toBe('en');

      // ...and when the menu is opened again after a query change.
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      history.replaceState(null, '', '/pl/triads?mode=inversions&root=D');
      fireEvent.click(screen.getByRole('button', { name: 'Otwórz menu' }));
      expect(screen.getByRole('link', { name: 'English' }).getAttribute('href')).toBe('/en/triads?mode=inversions&root=D');
      cleanup();

      // A page without a query still links to the bare page.
      history.replaceState(null, '', '/pl/caged');
      renderMenu('pl', 'caged');
      fireEvent.click(screen.getByRole('button', { name: 'Otwórz menu' }));
      expect(screen.getByRole('link', { name: 'English' }).getAttribute('href')).toBe('/en/caged');
    } finally {
      history.replaceState(null, '', start);
    }
  });

  it('menu lists the four registry pages', () => {
    renderMenu('pl', 'triads');
    fireEvent.click(screen.getByRole('button', { name: 'Otwórz menu' }));
    const nav = screen.getByRole('navigation');
    const links = Array.from(nav.querySelectorAll('a')).slice(1);
    expect(links.map((a) => a.textContent)).toEqual(['System CAGED', 'Pentatonika', 'System Nashville', 'Triady i przewroty']);
    expect(links[3].getAttribute('href')).toBe('/pl/triads');
    expect(links[3].getAttribute('aria-current')).toBe('page');
  });

  describe('wake lock switch', () => {
    // Let pending request() promises settle.
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    const mockWakeLock = () => {
      const release = vi.fn(() => Promise.resolve());
      const request = vi.fn(() => Promise.resolve({ release }));
      Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
      return { request, release };
    };

    it('Menu: switch toggles and stores preference', async () => {
      const { request, release } = mockWakeLock();
      renderMenu('en', 'caged');
      await flush();
      expect(request).toHaveBeenCalledWith('screen');

      fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
      const toggle = screen.getByRole('button', { name: 'Keep screen on' });
      expect(toggle.getAttribute('aria-pressed')).toBe('true');

      fireEvent.click(toggle);
      expect(release).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem('guitar.wakeLock')).toBe('off');
      expect(toggle.getAttribute('aria-pressed')).toBe('false');

      fireEvent.click(toggle);
      await flush();
      expect(request).toHaveBeenCalledTimes(2);
      expect(localStorage.getItem('guitar.wakeLock')).toBe('on');
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
    });

    it('Menu: stored off makes no request', async () => {
      localStorage.setItem('guitar.wakeLock', 'off');
      const { request } = mockWakeLock();
      renderMenu('pl', 'caged');
      await flush();
      expect(request).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Otwórz menu' }));
      const toggle = screen.getByRole('button', { name: 'Ekran nie gaśnie' });
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
    });

    it('Menu: no switch without wakeLock API', () => {
      expect('wakeLock' in navigator).toBe(false);
      expect(() => renderMenu('en', 'caged')).not.toThrow();
      fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
      expect(screen.queryByRole('button', { name: 'Keep screen on' })).toBeNull();
    });

    it('Menu: storage throwing still requests the lock', async () => {
      const getItem = vi.fn(() => {
        throw new Error('denied');
      });
      const setItem = vi.fn(() => {
        throw new Error('denied');
      });
      vi.stubGlobal('localStorage', { getItem, setItem, clear: () => {} });
      const { request } = mockWakeLock();
      expect(() => renderMenu('en', 'caged')).not.toThrow();
      await flush();
      expect(getItem).toHaveBeenCalledWith('guitar.wakeLock');
      expect(request).toHaveBeenCalledWith('screen');

      fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
      const toggle = screen.getByRole('button', { name: 'Keep screen on' });
      expect(() => fireEvent.click(toggle)).not.toThrow();
      expect(setItem).toHaveBeenCalledWith('guitar.wakeLock', 'off');
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
    });
  });

  describe('install entry', () => {
    const open = (lang: 'pl' | 'en' = 'en') => {
      renderMenu(lang, 'caged');
      fireEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'Open menu' : 'Otwórz menu' }));
    };

    afterEach(() => {
      vi.mocked(install.installState).mockReset();
      vi.mocked(install.promptInstall).mockReset();
    });

    it('shows Install and prompts when installable', () => {
      vi.mocked(install.installState).mockReturnValue('installable');
      vi.mocked(install.promptInstall).mockResolvedValue(undefined);
      open('pl');
      fireEvent.click(screen.getByRole('button', { name: 'Zainstaluj aplikację' }));
      expect(install.promptInstall).toHaveBeenCalledTimes(1);
    });

    it('ios shows a toggleable Add to Home Screen hint', () => {
      vi.mocked(install.installState).mockReturnValue('ios');
      open('en');
      expect(screen.queryByText('Share → Add to Home Screen')).toBeNull();
      const entry = screen.getByRole('button', { name: 'Install app' });
      fireEvent.click(entry);
      expect(screen.getByText('Share → Add to Home Screen')).toBeTruthy();
      expect(install.promptInstall).not.toHaveBeenCalled();
      fireEvent.click(entry);
      expect(screen.queryByText('Share → Add to Home Screen')).toBeNull();
      cleanup();
      vi.mocked(install.installState).mockReturnValue('ios');
      open('pl');
      fireEvent.click(screen.getByRole('button', { name: 'Zainstaluj aplikację' }));
      expect(screen.getByText('Udostępnij → Do ekranu początkowego')).toBeTruthy();
    });

    it('no entry when standalone or unsupported', () => {
      for (const state of ['standalone', 'none'] as const) {
        vi.mocked(install.installState).mockReturnValue(state);
        open('en');
        expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull();
        cleanup();
      }
    });

    it('no entry in the server render', () => {
      // preact-render-to-string is not a direct dependency, so assert on the first render, before effects run.
      vi.mocked(install.installState).mockReturnValue('installable');
      const host = document.createElement('div');
      preactRender(<Menu lang="en" slug="caged" labels={t('en').menu} langNames={t('en').langName} />, host);
      expect(host.textContent).not.toContain('Install app');
      preactRender(null, host);
    });

    it('entry follows beforeinstallprompt and appinstalled', () => {
      open('en');
      expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull();
      act(() => {
        window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
      });
      expect(screen.getByRole('button', { name: 'Install app' })).toBeTruthy();
      act(() => {
        window.dispatchEvent(new Event('appinstalled'));
      });
      expect(screen.queryByRole('button', { name: 'Install app' })).toBeNull();
    });

    it('listener is removed on unmount', () => {
      const unsubscribe = vi.fn();
      vi.mocked(install.listenForInstall).mockReturnValueOnce(unsubscribe);
      renderMenu('en', 'caged');
      expect(unsubscribe).not.toHaveBeenCalled();
      cleanup();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
  });
});
