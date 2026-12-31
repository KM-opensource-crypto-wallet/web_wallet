/**
 * The real web root reducer + redux-persist over the IndexedDB adapters:
 * plain slices land in the plain store, wallet data lands sealed, and nothing
 * anywhere at rest contains a secret.
 */
import 'fake-indexeddb/auto';
import {IDBFactory} from 'fake-indexeddb';
import * as vault from 'dok-wallet-blockchain-networks/security/vault';
import {
  assertNoSecrets,
  extractVaultPayload,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletSecrets';
import {parsePersistEnvelope} from 'dok-wallet-blockchain-networks/redux/storage/legacyRootMigration';
import {
  logOutSuccess,
  signUpSuccess,
} from 'dok-wallet-blockchain-networks/redux/auth/authSlice';
import {setWalletHideSettings} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {setRequestDetails} from 'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSlice';
import * as secureStore from 'security/secureStore';
import {resetBootstrap} from 'redux/storage/bootstrap';
import {plainKv, stateDatabase} from 'redux/storage/stateDb';
import {
  __resetSealedForTests,
  listSealedKeys,
  readSealed,
} from 'redux/storage/sealedStorage';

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

global.window = global.window || {};
global.localStorage = global.localStorage || {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

const HEX = i => `0x${String(i).padStart(2, '0').repeat(32)}`;
const MNEMONIC = 'abandon '.repeat(11) + 'about';
const newStoreWallet = () => ({
  clientId: 'w1',
  walletName: 'Main',
  phrase: MNEMONIC,
  coins: [
    {
      _id: 'c1',
      chain_name: 'ethereum',
      symbol: 'ETH',
      address: '0xa0',
      privateKey: HEX(1),
      deriveAddresses: [
        {address: '0xa0', derivePath: "m/44'/60'/0'/0/0", privateKey: HEX(1)},
      ],
    },
  ],
  chain_existing_coin: {},
});

const waitFor = async (predicate, timeout = 4000) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) {
      throw new Error('waitFor timed out');
    }
    await new Promise(r => setTimeout(r, 10));
  }
};

describe('web store persistence guard', () => {
  let store;
  let persistor;
  let vaultSync;

  beforeAll(async () => {
    await stateDatabase.close();
    await secureStore.close();
    global.indexedDB = new IDBFactory();
    resetBootstrap();
    __resetSealedForTests();
    vault.__resetForTests();
    // The payment request page of an older version.
    await plainKv.set(
      'persist:settings',
      JSON.stringify({
        localCurrency: '"EUR"',
        paymentUrlCoin: '{"walletAddress":"0xMe"}',
        paymentUrlAmount: '"5"',
        errorReporting: 'true',
        _persist: '{"version":1,"rehydrated":true}',
      }),
    );
    ({store, persistor, vaultSync} = require('redux/store'));
    await waitFor(() => persistor.getState().bootstrapped);
  });

  it('drops what older versions kept of the payment request page and error reports', async () => {
    await persistor.flush();
    const saved = await plainKv.get('persist:settings');
    expect(parsePersistEnvelope(saved).localCurrency).toBe('EUR');
    expect(saved).not.toMatch(/paymentUrl|0xMe|errorReporting/);
  });

  it('plain slices persist before unlock; sealed writes are dropped', async () => {
    store.dispatch(signUpSuccess('Secret123!'));
    await persistor.flush();
    const auth = parsePersistEnvelope(await plainKv.get('persist:auth'));
    expect(auth.hasAccount).toBe(true);
    expect(auth.password).toBeUndefined();
    expect(auth.isVaultUnlocked).toBeUndefined();
    expect(await plainKv.get('persist:settings')).toEqual(expect.any(String));
    // Locked: nothing sealed may be written.
    expect(await listSealedKeys()).toEqual([]);
    expect(await plainKv.get('persist:wallets')).toBeNull();
  });

  it('after createAccount, wallet data is sealed without secrets and mirrored to the vault', async () => {
    const {createAccount} = require('security/unlockFlow');
    // The previous test registered an account (without a vault) to exercise
    // the plain store; createAccount refuses to run over an existing account,
    // so log it out first. The real page dispatches signUpSuccess only after
    // createAccount, mirrored below.
    store.dispatch(logOutSuccess());
    await vaultSync.flush();
    await store.dispatch(createAccount('Secret123!'));
    store.dispatch(signUpSuccess());
    store.dispatch({
      type: 'wallets/createWallet/fulfilled',
      payload: {newStoreWallet: newStoreWallet(), isFromImportWallet: false},
    });
    store.dispatch(
      setWalletHideSettings({
        clientId: 'w1',
        secretCodeSalt: 'b'.repeat(32),
        secretCodeHash: 'a'.repeat(64),
        secretCodeIterations: 100000,
        relockOption: 'MANUAL',
      }),
    );
    await persistor.flush();
    await vaultSync.flush();

    expect(store.getState().wallets.allWallets[0].phrase).toBe(MNEMONIC);
    // Registration runs the same post-unlock initialisation as a login.
    expect(store.getState().wallets.masterClientId).toEqual(expect.any(String));

    const stateKey = await vault.getStateKey();
    const sealedWallets = parsePersistEnvelope(
      await readSealed('persist:wallets', stateKey),
    );
    expect(sealedWallets.allWallets[0].walletName).toBe('Main');
    expect(sealedWallets.allWallets[0].hideSettings.relockOption).toBe(
      'MANUAL',
    );
    expect(() =>
      assertNoSecrets(sealedWallets, {allowHexKeys: ['secretCodeHash']}),
    ).not.toThrow();
    // Ciphertext at rest, never the wallet name in the clear.
    const raw = await require('redux/storage/stateDb').sealedKv.get(
      'persist:wallets',
    );
    expect(JSON.stringify(raw)).not.toContain('Main');
    // Plain store holds no wallet data.
    expect(await plainKv.get('persist:wallets')).toBeNull();

    expect(await vault.readSecrets()).toEqual(
      extractVaultPayload(store.getState().wallets.allWallets),
    );
  });

  it('strips coin copies held by the sellCrypto and batchTransaction slices', async () => {
    // Continues unlocked from the previous test, so sealed writes land.
    const coin = {
      _id: 'c1',
      chain_name: 'ethereum',
      symbol: 'ETH',
      address: '0xa0',
      privateKey: HEX(1),
      deriveAddresses: [{address: '0xa1', privateKey: HEX(2)}],
    };
    store.dispatch(
      setRequestDetails({
        requestId: 'r1',
        selectedFromAsset: coin,
        selectedFromWallet: {clientId: 'w1', phrase: MNEMONIC, coins: [coin]},
      }),
    );
    const tx = {
      transactionId: 't1',
      transferData: {amount: '1'},
      coinInfo: coin,
    };
    store.dispatch({
      type: 'batchTransaction/addBatchTransaction/fulfilled',
      payload: {wallet_id: 'w1', chain_name: 'ethereum', transaction: tx},
      // The reducer releases this addition's addsInFlight entry by requestId.
      meta: {requestId: 'batch-add-1'},
    });
    store.dispatch({
      type: 'batchTransaction/initializeFilters/fulfilled',
      payload: {
        filteredTransactions: [tx],
        uniqueChains: ['ethereum'],
        uniqueAddresses: ['0xa0'],
        selectedChain: 'ethereum',
        selectedAddress: '0xa0',
        isValid: true,
        invalid_reason: '',
      },
      // The answer of the newest request (none was made here).
      meta: {requestId: null},
    });
    await persistor.flush();

    // In memory the copies keep their keys for this session.
    expect(
      store.getState().batchTransaction.filteredData.filteredTransactions[0]
        .coinInfo.privateKey,
    ).toBe(HEX(1));

    const stateKey = await vault.getStateKey();
    const sealed = async name =>
      parsePersistEnvelope(await readSealed(`persist:${name}`, stateKey));
    const sellCrypto = await sealed('sellCrypto');
    const batchTransaction = await sealed('batchTransaction');
    expect(() => assertNoSecrets(sellCrypto)).not.toThrow();
    expect(() => assertNoSecrets(batchTransaction)).not.toThrow();
    expect(sellCrypto.requestDetails.selectedFromAsset).toEqual({
      _id: 'c1',
      chain_name: 'ethereum',
      symbol: 'ETH',
      address: '0xa0',
      deriveAddresses: [{address: '0xa1'}],
    });
    expect(
      batchTransaction.filteredData.filteredTransactions[0].coinInfo.address,
    ).toBe('0xa0');
  });
});
