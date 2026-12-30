/**
 * Two tabs of the web wallet over one browser storage, with the real store,
 * vault and sign-in. A wallet deleted in one tab must not lock the user out
 * because the other tab writes its old list back.
 */
import 'fake-indexeddb/auto';
import {IDBFactory} from 'fake-indexeddb';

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
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({
  getChain: jest.fn(),
  getCoin: jest.fn(),
  getHashString: jest.fn(),
}));
jest.mock('myWallet/wallet.service', () => ({
  addCustomDeriveAddressToWallet: jest.fn(),
  addDeriveAddresses: jest.fn(),
  generateMnemonics: jest.fn(),
}));
jest.mock('myWallet/lightningSessions', () => ({
  disconnectAllLightning: jest.fn(async () => {}),
  removeLightningStorage: jest.fn(async () => {}),
  createCloseLightningOnHide: () => ({
    middleware: () => next => action => next(action),
  }),
}));
jest.mock('dok-wallet-blockchain-networks/service/dokApi', () => ({
  fetchCoinByChainAPI: jest.fn(),
  fetchCurrenciesAPI: jest.fn(),
  registerUserAPI: jest.fn(() => Promise.resolve()),
  reportExchangeTransactionHash: jest.fn(),
}));
jest.mock('dok-wallet-blockchain-networks/service/coinMarketCap', () => ({
  getPrice: jest.fn(() => Promise.resolve({})),
}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('utils/navigation', () => ({MainNavigation: {}}));
jest.mock('utils/localStorageData', () => ({
  clearWalletConnectStorageCache: jest.fn(async () => {}),
  getAIDFromLocalStorage: jest.fn(() => null),
}));
jest.mock('security/wipeLock', () => ({
  isWipeRunning: jest.fn(async () => false),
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

// The store reads and writes only in a browser.
globalThis.window = globalThis.window || {};
globalThis.localStorage = globalThis.localStorage || {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

const PASSWORD = 'Secret123!';
const HEX = i => `0x${String(i).padStart(2, '0').repeat(32)}`;
const PHRASE = 'abandon '.repeat(11) + 'about';
const walletOf = (id, n) => ({
  clientId: id,
  walletName: id,
  phrase: PHRASE,
  coins: [
    {
      _id: `c${n}`,
      chain_name: 'ethereum',
      symbol: 'ETH',
      address: `0xa${n}`,
      privateKey: HEX(n),
    },
  ],
  chain_existing_coin: {},
});

// One tab is one fresh copy of all modules over the same storage. The tabs
// hear each other only through `connect`.
let tabs = [];
const originalChannel = globalThis.BroadcastChannel;
class Channel {
  constructor() {
    this.handlers = [];
    this.isOn = true;
    tabs.push(this);
  }
  addEventListener(_type, handler) {
    this.handlers.push(handler);
  }
  postMessage(data) {
    if (this.isOn) {
      tabs
        .filter(tab => tab !== this)
        .forEach(tab =>
          tab.handlers.forEach(handler => setTimeout(() => handler({data}), 1)),
        );
    }
  }
}

const waitFor = async isDone => {
  const start = Date.now();
  while (!isDone()) {
    if (Date.now() - start > 4000) {
      throw new Error('timeout');
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

const openTab = async ({hearsOthers = true} = {}) => {
  let tab;
  jest.isolateModules(() => {
    tab = {
      ...require('redux/store'),
      flow: require('security/unlockFlow'),
      tabSync: require('security/tabSync'),
      slice: require('dok-wallet-blockchain-networks/redux/wallets/walletsSlice'),
      vault: require('dok-wallet-blockchain-networks/security/vault'),
      auth: require('dok-wallet-blockchain-networks/redux/auth/authSlice'),
      vaultCore: require('dok-wallet-blockchain-networks/security/vaultCore'),
    };
  });
  // As components/AppRouting does it.
  if (hearsOthers) {
    tab.tabSync.listenToOtherTabs(type => {
      if (type === tab.tabSync.TAB_MESSAGES.WALLET_DELETED) {
        tab.store.dispatch(tab.flow.followWalletDeletion());
      } else if (type === tab.tabSync.TAB_MESSAGES.WALLET_CODE_CHANGED) {
        tab.store.dispatch(tab.flow.followWalletCodeChange());
      }
    });
  }
  await waitFor(() => tab.persistor.getState().bootstrapped);
  tab.save = async () => {
    await tab.persistor.flush();
    await tab.vaultSync.flush();
    await tab.persistor.flush();
  };
  tab.wallets = () => tab.store.getState().wallets;
  tab.ids = () => tab.wallets().allWallets.map(wallet => wallet.clientId);
  tab.signIn = () => tab.store.dispatch(tab.flow.unlockWithPassword(PASSWORD));
  tab.rename = () =>
    tab.store.dispatch(
      tab.slice.updateWalletName({clientId: 'w1', walletName: 'New name'}),
    );
  tab.idsInVault = async () =>
    Object.keys((await tab.vault.readSecrets()).wallets);
  return tab;
};

beforeEach(async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  globalThis.indexedDB = new IDBFactory();
  globalThis.BroadcastChannel = Channel;
  tabs = [];
  const first = await openTab();
  await first.store.dispatch(first.flow.createAccount(PASSWORD));
  first.store.dispatch(first.auth.signUpSuccess());
  for (const [id, n] of [
    ['w1', 1],
    ['w2', 2],
  ]) {
    first.store.dispatch({
      type: 'wallets/createWallet/fulfilled',
      payload: {newStoreWallet: walletOf(id, n), isFromImportWallet: false},
    });
  }
  first.store.dispatch(first.slice.setCurrentWalletClientId('w1'));
  await first.save();
  tabs = [];
});
afterEach(() => {
  globalThis.BroadcastChannel = originalChannel;
  jest.restoreAllMocks();
});

const deleteInOneTab = async options => {
  const other = await openTab(options);
  const tab = await openTab();
  await other.signIn();
  await tab.signIn();
  other.store.dispatch(other.slice.setCurrentWalletClientId('w1'));
  await other.save();
  tab.store.dispatch(tab.slice.deleteWallet('w2'));
  await tab.save();
  expect(await tab.idsInVault()).toEqual(['w1']);
  return other;
};

it('a wallet deleted in one tab leaves the other tab at its next sign-in', async () => {
  const other = await deleteInOneTab();
  await waitFor(() => !other.vault.isUnlocked());
  expect(other.store.getState().auth.isVaultUnlocked).toBe(false);
  // Nothing of its old list is written any more.
  other.rename();
  await other.save();

  await other.signIn();
  expect(other.ids()).toEqual(['w1']);
  expect(other.wallets().currentWalletClientId).toBe('w1');
  other.rename();
  await other.save();
  expect(await other.idsInVault()).toEqual(['w1']);

  const next = await openTab();
  await next.signIn();
  expect(next.ids()).toEqual(['w1']);
  expect(next.wallets().allWallets[0]).toMatchObject({
    walletName: 'New name',
    phrase: PHRASE,
  });
  expect(next.wallets().deletedWalletIds).toEqual(['w2']);
});

it('a save the other tab had already started does not land afterwards', async () => {
  const other = await openTab();
  const tab = await openTab();
  await other.signIn();
  await tab.signIn();
  await tab.save();
  await other.save();
  // The next save, which is the other tab's, takes long to encrypt.
  let finish;
  const encrypt = other.vaultCore.encryptString;
  jest
    .spyOn(other.vaultCore, 'encryptString')
    .mockImplementationOnce(async (...args) => {
      const sealed = await encrypt(...args);
      await new Promise(resolve => {
        finish = resolve;
      });
      return sealed;
    });
  other.rename();
  await waitFor(() => finish);
  tab.store.dispatch(tab.slice.deleteWallet('w2'));
  await tab.save();
  await waitFor(() => !other.vault.isUnlocked());
  finish();
  await other.save();

  const next = await openTab();
  await next.signIn();
  expect(next.ids()).toEqual(['w1']);
});

it('a tab that is locked already reads the new list too', async () => {
  const other = await openTab();
  const tab = await openTab();
  await other.signIn();
  await tab.signIn();
  other.store.dispatch(other.slice.setCurrentWalletClientId('w2'));
  await other.store.dispatch(other.flow.lockSession());
  tab.store.dispatch(tab.slice.setCurrentWalletClientId('w1'));
  tab.store.dispatch(tab.slice.deleteWallet('w2'));
  await tab.save();
  await new Promise(resolve => setTimeout(resolve, 20));
  await other.signIn();
  expect(other.ids()).toEqual(['w1']);
  expect(other.wallets().currentWalletClientId).toBe('w1');
});

// The other tab has not changed anything itself. What the first tab saved
// before the deletion must stay.
describe('changes made before the deletion', () => {
  const TRON = {
    _id: 'trx',
    chain_name: 'tron',
    symbol: 'TRX',
    type: 'coin',
    isInWallet: true,
    address: 'T1',
    privateKey: 'key-of-T1',
    deriveAddresses: [
      {address: 'T1', privateKey: 'key-of-T1', derivePath: 'm/0'},
      {address: 'T2', privateKey: 'key-of-T2', derivePath: 'm/1'},
    ],
  };
  const openTwoTabs = async () => {
    const other = await openTab();
    const tab = await openTab();
    await other.signIn();
    await tab.signIn();
    tab.store.dispatch(tab.slice.setCurrentWalletClientId('w1'));
    return {other, tab};
  };
  const deleteAndReopen = async ({other, tab}) => {
    tab.store.dispatch(tab.slice.deleteWallet('w2'));
    await tab.save();
    await new Promise(resolve => setTimeout(resolve, 50));
    await other.save();
    tab.rename();
    await tab.save();
    const next = await openTab();
    await next.signIn();
    return next;
  };

  it('keeps the address chosen there, with its own key', async () => {
    const seed = await openTab();
    await seed.signIn();
    seed.store.dispatch(seed.slice.setCurrentWalletClientId('w1'));
    seed.store.dispatch(seed.slice.setCoinsInCurrentWallet([TRON]));
    await seed.save();
    tabs = [];

    const both = await openTwoTabs();
    both.tab.store.dispatch(
      both.tab.slice.setSelectedDeriveAddress({
        chain_name: 'tron',
        address: 'T2',
      }),
    );
    await both.tab.save();
    const next = await deleteAndReopen(both);
    expect(next.wallets().allWallets[0].coins[0]).toMatchObject({
      address: 'T2',
      privateKey: 'key-of-T2',
    });
  });

  it('keeps the wallet made there', async () => {
    const both = await openTwoTabs();
    both.tab.store.dispatch({
      type: 'wallets/createWallet/fulfilled',
      payload: {
        newStoreWallet: {
          ...walletOf('w3', 3),
          phrase: 'zoo '.repeat(11) + 'wrong',
          walletName: 'My savings',
        },
        isFromImportWallet: false,
        keepCurrentWallet: true,
      },
    });
    await both.tab.save();
    const next = await deleteAndReopen(both);
    expect(next.wallets().allWallets.map(wallet => wallet.walletName)).toEqual([
      'New name',
      'My savings',
    ]);
  });
});

it('the others still open when that tab never heard of it', async () => {
  const other = await deleteInOneTab({hearsOthers: false});
  expect(other.ids()).toEqual(['w1', 'w2']);
  other.rename();
  await other.save();

  const next = await openTab();
  await next.signIn();
  expect(next.store.getState().auth.isVaultUnlocked).toBe(true);
  expect(next.wallets().currentWalletClientId).toBe('w1');
  expect(next.wallets().allWallets[0].phrase).toBe(PHRASE);

  // New keys can still be saved.
  next.store.dispatch({
    type: 'wallets/createWallet/fulfilled',
    payload: {newStoreWallet: walletOf('w3', 3), isFromImportWallet: false},
  });
  await next.save();
  expect((await next.vault.readSecrets()).wallets.w3.phrase).toBe(PHRASE);
});

it('a wallet deleted in one tab and restored in the other keeps its keys', async () => {
  const first = await openTab();
  await first.signIn();
  first.store.dispatch(first.slice.setCurrentWalletClientId('w1'));
  first.store.dispatch(first.slice.deleteWallet('w2'));
  await first.save();
  const second = await openTab();
  await second.signIn();
  second.store.dispatch({
    type: 'wallets/createWalletsBatch/fulfilled',
    payload: {newWallets: [walletOf('w2', 2)]},
  });
  await second.save();
  expect(second.wallets().deletedWalletIds).toEqual([]);
  // The first tab still has its list without w2, and changes a key.
  first.store.dispatch({
    type: 'wallets/createWallet/fulfilled',
    payload: {newStoreWallet: walletOf('w3', 3), isFromImportWallet: false},
  });
  await first.save();
  expect((await first.vault.readSecrets()).wallets.w2.phrase).toBe(PHRASE);
});

it('the only wallet with keys cannot be deleted', async () => {
  const tab = await openTab();
  await tab.signIn();
  tab.store.dispatch(tab.slice.setCoinsInCurrentWallet([]));
  tab.store.dispatch({
    type: 'wallets/createWallet/fulfilled',
    payload: {
      newStoreWallet: {clientId: 'w9', walletName: 'No keys', coins: []},
      isFromImportWallet: false,
    },
  });
  tab.store.dispatch(tab.slice.setCurrentWalletClientId('w9'));
  tab.store.dispatch(tab.slice.deleteWallet('w1'));
  expect(() => tab.store.dispatch(tab.slice.deleteWallet('w2'))).toThrow();
  expect(tab.ids()).toEqual(['w2', 'w9']);
});

// The other tab has the wallet open and seals it with the code it knows.
describe('the code of a hidden wallet, changed in one tab', () => {
  const {hashSecretCode, generateSecretCodeSalt} =
    jest.requireActual('utils/hideWallet');
  const settingsFor = async code => {
    const secretCodeSalt = generateSecretCodeSalt();
    return {
      secretCodeSalt,
      secretCodeHash: await hashSecretCode(code, secretCodeSalt, 1000),
      secretCodeIterations: 1000,
      relockOption: 'MANUAL',
    };
  };
  const hide = async (tab, code) => {
    const settings = await settingsFor(code);
    await tab.store
      .dispatch(tab.slice.hideWalletWithCode({clientId: 'w2', code, settings}))
      .unwrap();
    await tab.save();
  };
  const reveal = (tab, code) =>
    tab.store
      .dispatch(tab.slice.revealHiddenWallet({clientId: 'w2', code}))
      .unwrap()
      .then(
        () => 'open',
        () => 'refused',
      );
  const walletIn = tab =>
    tab.wallets().allWallets.find(({clientId}) => clientId === 'w2');

  const openInBothTabs = async () => {
    const seed = await openTab();
    await seed.signIn();
    await hide(seed, 'old-code');
    tabs = [];
    const both = [await openTab(), await openTab()];
    for (const tab of both) {
      await tab.signIn();
      expect(await reveal(tab, 'old-code')).toBe('open');
    }
    return both;
  };
  // What a coin that is added, or a refresh, makes the other tab do.
  const saveInOther = async other => {
    await waitFor(() => !other.vault.isUnlocked());
    other.rename();
    await other.save();
  };

  it('stays the new one', async () => {
    const [other, tab] = await openInBothTabs();
    tab.store.dispatch(tab.slice.clearWalletHideSettings({clientId: 'w2'}));
    await hide(tab, 'new-code');
    await saveInOther(other);
    const next = await openTab();
    await next.signIn();
    expect(walletIn(next).phrase).toBeFalsy();
    expect(await reveal(next, 'old-code')).toBe('refused');
    expect(await reveal(next, 'new-code')).toBe('open');
    expect(walletIn(next).phrase).toBe(PHRASE);
  }, 20000);

  it('stays removed', async () => {
    const [other, tab] = await openInBothTabs();
    tab.store.dispatch(tab.slice.clearWalletHideSettings({clientId: 'w2'}));
    await tab.save();
    await saveInOther(other);
    const next = await openTab();
    await next.signIn();
    expect(walletIn(next).hideSettings).toBeFalsy();
    expect(walletIn(next).phrase).toBe(PHRASE);
  }, 20000);

  // The page asks for the code twice: against the check values in the vault,
  // then to open the sealed keys. One code must do both.
  const codesThatOpen = async codes => {
    const opened = [];
    for (const code of codes) {
      const next = await openTab({hearsOthers: false});
      await next.signIn();
      const {secretCodeSalt, secretCodeHash, secretCodeIterations} =
        walletIn(next).hideSettings;
      const typed = await hashSecretCode(
        code,
        secretCodeSalt,
        secretCodeIterations,
      );
      if (typed === secretCodeHash && (await reveal(next, code)) === 'open') {
        expect(walletIn(next).phrase).toBe(PHRASE);
        opened.push(code);
      }
    }
    return opened;
  };

  it('is the last one when both tabs hide it and one did not hear', async () => {
    const [first, second] = [
      await openTab(),
      await openTab({hearsOthers: false}),
    ];
    await first.signIn();
    await second.signIn();
    await hide(first, 'first-code');
    await hide(second, 'second-code');
    second.rename();
    await second.save();
    expect(await codesThatOpen(['first-code', 'second-code'])).toEqual([
      'second-code',
    ]);
  }, 20000);

  it('opens the wallet when the first tab could save only after the second', async () => {
    const [first, second] = [
      await openTab({hearsOthers: false}),
      await openTab({hearsOthers: false}),
    ];
    await first.signIn();
    await second.signIn();
    const {put} = IDBObjectStore.prototype;
    let refused = 0;
    const disk = jest
      .spyOn(IDBObjectStore.prototype, 'put')
      .mockImplementation(function (...args) {
        if (this.transaction.db.name === 'dok-secure') {
          refused += 1;
          throw new DOMException('disk full', 'QuotaExceededError');
        }
        return put.apply(this, args);
      });
    await hide(first, 'first-code');
    expect(refused).toBeGreaterThan(0);
    disk.mockRestore();
    await hide(second, 'second-code');
    await first.save();
    for (const tab of [second, first]) {
      tab.rename();
      await tab.save();
    }
    expect(await codesThatOpen(['first-code', 'second-code'])).toHaveLength(1);
  }, 20000);
});
