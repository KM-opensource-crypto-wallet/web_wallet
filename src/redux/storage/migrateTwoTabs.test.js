/**
 * The first start after the vault update, with the wallet open in two tabs.
 * Only one of them may move the old storage.
 *
 *   npx jest src/redux/storage/migrateTwoTabs.test.js
 */
import 'fake-indexeddb/auto';
import {IDBFactory} from 'fake-indexeddb';
import Aes from 'crypto-js/aes';

jest.mock('services/logger', () => ({
  addBreadcrumb: jest.fn(),
  captureError: jest.fn(),
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));
jest.mock('dok-wallet-blockchain-networks/security/vaultCore', () => {
  const actual = jest.requireActual(
    'dok-wallet-blockchain-networks/security/vaultCore',
  );
  return {
    ...actual,
    wrapDek: (dek, password, options = {}) =>
      actual.wrapDek(dek, password, {iterations: 1000, ...options}),
  };
});
// A tab stands still (`mockTab.pause`) when it is about to save the wallets'
// keys: the browser slows down tabs nobody looks at.
const mockTab = {name: null, pause: () => {}};
jest.mock('security/secureStore', () => {
  const actual = jest.requireActual('security/secureStore');
  const {name} = mockTab;
  return {
    ...actual,
    set: async (key, value, options) => {
      if (key.startsWith('vault.blob')) {
        await mockTab.pause(name);
      }
      return actual.set(key, value, options);
    },
  };
});

const SECRET_KEY = 'test';
const PASSWORD = 'Secret123!';
const PHRASE = 'abandon '.repeat(11) + 'about';
const encryptField = value =>
  JSON.stringify(Aes.encrypt(JSON.stringify(value), SECRET_KEY).toString());
const oldStorage = JSON.stringify({
  auth: encryptField({password: PASSWORD}),
  wallets: encryptField({
    allWallets: [
      {clientId: 'w1', walletName: 'Main', phrase: PHRASE, coins: []},
    ],
    currentWalletIndex: 0,
  }),
  settings: encryptField({theme: 'dark'}),
  _persist: encryptField({version: -1, rehydrated: true}),
});

// The browser's locks: one holder per name, the others wait in line.
const makeLocks = () => {
  const lines = new Map();
  return {
    request: (name, {signal} = {}, run) => {
      const before = lines.get(name) ?? Promise.resolve();
      let isGranted = false;
      const granted = before.then(() => {
        if (!signal?.aborted) {
          isGranted = true;
          return run({name});
        }
      });
      lines.set(
        name,
        granted.catch(() => {}),
      );
      return new Promise((resolve, reject) => {
        signal?.addEventListener('abort', () => {
          if (!isGranted) {
            reject(signal.reason);
          }
        });
        granted.then(resolve, reject);
      });
    },
  };
};
const setLocks = locks =>
  Object.defineProperty(globalThis, 'navigator', {
    value: {locks},
    configurable: true,
  });

const openTab = name => {
  const tab = {name};
  mockTab.name = name;
  jest.isolateModules(() => {
    tab.migrator = require('redux/storage/migrateLegacyRoot');
    tab.vault = require('dok-wallet-blockchain-networks/security/vault');
    tab.sealed = require('redux/storage/sealedStorage');
    tab.state = require('redux/storage/stateDb');
    tab.secure = require('security/secureStore');
  });
  // What the storage bootstrap calls, on this tab's own copy of the modules.
  tab.start = () =>
    tab.migrator.migrateInOneTab().then(
      () => 'ok',
      error => error.code || error.message,
    );
  return tab;
};
const later = ms => new Promise(resolve => setTimeout(resolve, ms));

const readWithPassword = async tab => {
  const payload = await tab.vault.unlockWithPassword(PASSWORD);
  const list = await tab.sealed.readSealed(
    'persist:wallets',
    await tab.vault.getStateKey(),
  );
  return {
    phrase: payload.wallets.w1?.phrase,
    name: JSON.parse(JSON.parse(list).allWallets)[0].walletName,
  };
};

describe('two tabs at the first start after the update', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const values = new Map();
  let tabs = [];

  beforeEach(() => {
    process.env.REDUX_WEB_KEY = SECRET_KEY;
    globalThis.window = globalThis.window || {};
    globalThis.localStorage = {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: key => values.delete(key),
    };
    globalThis.indexedDB = new IDBFactory();
    values.clear();
    values.set('persist:root', oldStorage);
    mockTab.pause = () => {};
    setLocks(makeLocks());
  });
  afterEach(async () => {
    for (const tab of tabs) {
      await tab.state.stateDatabase.close();
      await tab.secure.close();
    }
    tabs = [];
    jest.restoreAllMocks();
    delete globalThis.navigator;
    if (original) {
      Object.defineProperty(globalThis, 'navigator', original);
    }
  });
  const open = name => {
    const tab = openTab(name);
    tabs.push(tab);
    return tab;
  };

  it('the password opens the wallets afterwards, although one tab was slow', async () => {
    const slow = open('slow');
    const other = open('other');
    let otherIsDone;
    const done = new Promise(resolve => {
      otherIsDone = resolve;
    });
    mockTab.pause = name =>
      name === 'slow' ? Promise.race([done, later(100)]) : undefined;

    const first = slow.start();
    await later(5);
    const second = other.start().finally(otherIsDone);
    expect([await first, await second]).toEqual(['ok', 'ok']);

    const next = open('next');
    expect(await next.start()).toBe('ok');
    expect(await readWithPassword(next)).toEqual({
      phrase: PHRASE,
      name: 'Main',
    });
  });

  it('a tab that waits too long says so, and changes nothing', async () => {
    const {MIGRATION_WAIT_MS, MIGRATION_ERROR_CODES} = open('any').migrator;
    const realSetTimeout = globalThis.setTimeout;
    jest
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation((fn, ms, ...rest) =>
        realSetTimeout(fn, ms === MIGRATION_WAIT_MS ? 30 : ms, ...rest),
      );
    const frozen = open('frozen');
    const other = open('other');
    let goOn;
    const paused = new Promise(resolve => {
      goOn = resolve;
    });
    mockTab.pause = name => (name === 'frozen' ? paused : undefined);

    const first = frozen.start();
    await later(5);
    expect(await other.start()).toBe(MIGRATION_ERROR_CODES.OTHER_TAB);
    expect(values.get('persist:root')).toBe(oldStorage);

    // The first tab goes on where it stopped; a reload finds it done.
    goOn();
    expect(await first).toBe('ok');
    const reloaded = open('reloaded');
    expect(await reloaded.start()).toBe('ok');
    expect(await readWithPassword(reloaded)).toMatchObject({phrase: PHRASE});
  });

  it.each([
    ['has no locks', undefined],
    [
      'refuses them',
      {
        request: async () => {
          throw Object.assign(new Error('denied'), {name: 'SecurityError'});
        },
      },
    ],
  ])('migrates as before when the browser %s', async (_name, locks) => {
    setLocks(locks);
    const tab = open('only');
    expect(await tab.start()).toBe('ok');
    expect(await readWithPassword(tab)).toMatchObject({phrase: PHRASE});
  });

  it('a migration that fails inside the lock is not started twice', async () => {
    values.set('persist:root', '{not json');
    const tab = open('only');
    const read = jest.spyOn(globalThis.localStorage, 'getItem');
    expect(await tab.start()).toBe('migrate_parse');
    expect(read.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
