/**
 * @jest-environment jsdom
 *
 * The browser is asked to keep the wallets on this device.
 *
 *   npx jest src/utils/lastingStorage.test.js
 */
import fs from 'fs';
import path from 'path';
import {askForLastingStorage} from 'utils/lastingStorage';

const setStorage = storage =>
  Object.defineProperty(navigator, 'storage', {
    value: storage,
    configurable: true,
  });
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  localStorage.clear();
  jest.useFakeTimers({now: new Date('2026-12-31')});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('asks once, and again only after a month', async () => {
  const persist = jest.fn(async () => false);
  setStorage({persist, persisted: async () => false});
  await askForLastingStorage();
  await askForLastingStorage();
  expect(persist).toHaveBeenCalledTimes(1);
  jest.setSystemTime(Date.now() + 29 * DAY);
  await askForLastingStorage();
  expect(persist).toHaveBeenCalledTimes(1);
  jest.setSystemTime(Date.now() + 2 * DAY);
  await askForLastingStorage();
  expect(persist).toHaveBeenCalledTimes(2);
});

it('does not ask when the browser keeps the data already', async () => {
  const persist = jest.fn();
  setStorage({persist, persisted: async () => true});
  await askForLastingStorage();
  expect(persist).not.toHaveBeenCalled();
});

it.each([
  ['a browser without it', undefined],
  ['a browser with only a part of it', {estimate: jest.fn()}],
  ['one that refuses', {persist: async () => Promise.reject(new Error('no'))}],
  [
    'one that throws',
    {
      persist: () => {
        throw new TypeError('no');
      },
    },
  ],
])('%s gives no error', async (_name, storage) => {
  setStorage(storage);
  await expect(askForLastingStorage()).resolves.toBeUndefined();
});

it('a blocked localStorage gives no error', async () => {
  const persist = jest.fn(async () => true);
  setStorage({persist, persisted: async () => false});
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  await expect(askForLastingStorage()).resolves.toBeUndefined();
});

it('is asked for on every page, once a wallet is open', () => {
  const routing = fs.readFileSync(
    path.join(__dirname, '../components/AppRouting/index.jsx'),
    'utf8',
  );
  expect(routing.replace(/\s+/g, ' ')).toContain(
    'if (isVaultUnlocked && hasWallet) { askForLastingStorage(); } }, [isVaultUnlocked, hasWallet]);',
  );
});
