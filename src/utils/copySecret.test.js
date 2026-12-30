/**
 * @jest-environment jsdom
 *
 * A copied private key is removed from the clipboard after a short time.
 *
 *   npx jest src/utils/copySecret.test.js
 */
jest.mock('utils/toast', () => ({showToast: jest.fn()}));

const KEY = '0x' + '11'.repeat(32);

const load = () => {
  jest.resetModules();
  return require('utils/copySecret');
};
const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
};

describe('copySecret', () => {
  let clipboard;
  let writeText;

  beforeEach(() => {
    jest.useFakeTimers();
    clipboard = '';
    writeText = jest.fn(async value => {
      clipboard = value;
    });
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {writeText},
    });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('copies the key and empties the clipboard after 60 seconds', async () => {
    const {copySecret} = load();
    await expect(copySecret(KEY)).resolves.toBe(true);
    expect(clipboard).toBe(KEY);

    jest.advanceTimersByTime(59000);
    await flush();
    expect(clipboard).toBe(KEY);

    jest.advanceTimersByTime(1000);
    await flush();
    expect(clipboard).toBe('');
  });

  it('leaves the clipboard alone when the user copied something else on the page', async () => {
    const {copySecret} = load();
    await copySecret(KEY);
    clipboard = 'an address copied later';
    document.dispatchEvent(new Event('copy'));
    jest.advanceTimersByTime(60000);
    await flush();
    expect(clipboard).toBe('an address copied later');
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('does not take away an address that was copied with another button later', async () => {
    const {copySecret} = load();
    const {copyToClipboard} = require('utils/copyToClipboard');
    await copySecret(KEY);
    await copyToClipboard('an address');
    jest.advanceTimersByTime(60000);
    await flush();
    expect(clipboard).toBe('an address');
  });

  it('tries again when the user returns if the browser refused in the background', async () => {
    const {copySecret} = load();
    await copySecret(KEY);
    writeText.mockRejectedValueOnce(new Error('Document is not focused'));
    jest.advanceTimersByTime(60000);
    await flush();
    expect(clipboard).toBe(KEY);

    window.dispatchEvent(new Event('focus'));
    await flush();
    expect(clipboard).toBe('');

    // Done: later clicks do not write again.
    window.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(writeText).toHaveBeenCalledTimes(3);
  });

  it('does nothing on a click before the time is up', async () => {
    const {copySecret} = load();
    await copySecret(KEY);
    jest.advanceTimersByTime(10000);
    window.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(clipboard).toBe(KEY);
  });

  it('restarts the time when another key is copied', async () => {
    const {copySecret} = load();
    const second = '0x' + '22'.repeat(32);
    await copySecret(KEY);
    jest.advanceTimersByTime(40000);
    await copySecret(second);
    jest.advanceTimersByTime(40000);
    await flush();
    expect(clipboard).toBe(second);
    jest.advanceTimersByTime(20000);
    await flush();
    expect(clipboard).toBe('');
  });

  it('copies nothing without a key and reports a refused copy', async () => {
    const {copySecret} = load();
    await expect(copySecret(undefined)).resolves.toBe(false);
    await expect(copySecret('')).resolves.toBe(false);
    expect(writeText).not.toHaveBeenCalled();
    writeText.mockRejectedValueOnce(new Error('denied'));
    await expect(copySecret(KEY)).resolves.toBe(false);
  });
});
