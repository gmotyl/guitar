import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const IOS_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP_CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const setUA = (ua: string) => Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
const setStandaloneMedia = (matches: boolean) =>
  Object.defineProperty(window, 'matchMedia', {
    value: vi.fn(() => ({ matches })),
    configurable: true,
    writable: true,
  });
const setNavStandalone = (value: boolean | undefined) =>
  Object.defineProperty(navigator, 'standalone', { value, configurable: true });

const fakePrompt = () => {
  const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void> };
  e.prompt = vi.fn(() => Promise.resolve());
  vi.spyOn(e, 'preventDefault');
  return e;
};

const load = () => import('../install');

describe('install', () => {
  beforeEach(() => {
    vi.resetModules();
    setUA(DESKTOP_CHROME);
    setStandaloneMedia(false);
    setNavStandalone(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('standalone wins over every other signal', async () => {
    const { installState, listenForInstall } = await load();
    listenForInstall(() => {});
    setUA(IOS_SAFARI);
    window.dispatchEvent(fakePrompt());
    setStandaloneMedia(true);
    expect(installState()).toBe('standalone');
    setStandaloneMedia(false);
    setNavStandalone(true);
    expect(installState()).toBe('standalone');
  });

  it('beforeinstallprompt makes the state installable and notifies', async () => {
    const { installState, listenForInstall } = await load();
    const onChange = vi.fn();
    listenForInstall(onChange);
    expect(installState()).toBe('none');
    const e = fakePrompt();
    window.dispatchEvent(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(installState()).toBe('installable');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('iOS Safari is detected when no prompt event fired', async () => {
    const { installState } = await load();
    setUA(IOS_SAFARI);
    expect(installState()).toBe('ios');
    // iPadOS 13+ reports as a Mac with touch points.
    setUA(IOS_SAFARI.replace(/\(iPhone;[^)]*\)/, '(Macintosh; Intel Mac OS X 10_15_7)'));
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    expect(installState()).toBe('ios');
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true });
    expect(installState()).toBe('none');
    // Chrome on iOS cannot show the hint.
    setUA(IOS_SAFARI.replace('Version/17.0', 'CriOS/120.0'));
    expect(installState()).toBe('none');
  });

  it('appinstalled clears the installable state', async () => {
    const { installState, listenForInstall } = await load();
    const onChange = vi.fn();
    listenForInstall(onChange);
    window.dispatchEvent(fakePrompt());
    expect(installState()).toBe('installable');
    window.dispatchEvent(new Event('appinstalled'));
    expect(installState()).toBe('none');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('promptInstall calls prompt once and drops the event', async () => {
    const { installState, promptInstall, listenForInstall } = await load();
    listenForInstall(() => {});
    const e = fakePrompt();
    window.dispatchEvent(e);
    await promptInstall();
    await promptInstall();
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(installState()).toBe('none');
  });

  it('unsubscribe stops notifications', async () => {
    const { listenForInstall } = await load();
    const onChange = vi.fn();
    const off = listenForInstall(onChange);
    off();
    window.dispatchEvent(fakePrompt());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('server render is none and does not throw', async () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('navigator', undefined);
    const { installState, listenForInstall, promptInstall } = await load();
    expect(installState()).toBe('none');
    expect(() => listenForInstall(() => {})()).not.toThrow();
    await expect(promptInstall()).resolves.toBeUndefined();
  });
});
