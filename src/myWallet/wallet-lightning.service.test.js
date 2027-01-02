// A fake SDK per mnemonic, so which instance a caller received is directly
// observable through the balance getLightningBalance returns.
const balanceFor = mnemonic => `${mnemonic}-balance`;

// `build` is what actually opens a connection, so it -- not SdkBuilder.new --
// is the call the assertions count.
const build = jest.fn();

jest.mock('@breeztech/breez-sdk-spark/web', () => ({
  __esModule: true,
  default: jest.fn(() => Promise.resolve()),
  defaultConfig: jest.fn(() => ({})),
  SdkBuilder: {
    new: jest.fn((config, seed) => ({
      withDefaultStorage: async () => ({
        build: () => build(seed.mnemonic),
      }),
    })),
  },
}));

jest.mock('dok-wallet-blockchain-networks/config/config', () => ({
  IS_SANDBOX: false,
}));

jest.mock('dok-wallet-blockchain-networks/helper', () => ({
  convertToSmallAmount: jest.fn(),
  parseBalance: jest.fn(value => value),
}));

jest.mock('services/logger', () => ({
  captureError: jest.fn(),
  addBreadcrumb: jest.fn(),
  logger: {info: jest.fn(), warn: jest.fn(), error: jest.fn()},
}));

// The service keeps connection state at module scope, so every test needs a
// fresh copy -- and the breez mock must come from the SAME fresh registry as
// the service, or the assertions would watch a different jest.fn.
const load = () => {
  jest.resetModules();
  build.mockReset();
  const service = require('myWallet/wallet-lightning.service');
  // `gate` lets a test hold connects open (to force real overlap) or reject.
  const state = {gate: null};
  // Every SDK handed out, in connect order, so a test can see which were
  // closed.
  const sdks = [];
  build.mockImplementation(async mnemonic => {
    if (state.gate) {
      await state.gate(mnemonic);
    }
    const sdk = {
      getInfo: async () => ({balanceSats: balanceFor(mnemonic)}),
      disconnect: jest.fn(async () => {}),
    };
    sdks.push(sdk);
    return sdk;
  });
  return {
    ...service,
    getBalance: service.getLightningBalance,
    connect: build,
    state,
    sdks,
  };
};

const openGate = () => {
  let release;
  const promise = new Promise(resolve => {
    release = resolve;
  });
  return {promise, release};
};

describe('connectToSdk wallet isolation', () => {
  it('gives each wallet its own SDK when two connect concurrently', async () => {
    const {getBalance, connect, state} = load();
    const gate = openGate();
    state.gate = () => gate.promise;

    const both = Promise.all([getBalance('wallet-a'), getBalance('wallet-b')]);
    gate.release();
    const [balanceA, balanceB] = await both;

    // Before the fix, wallet-b was handed wallet-a's in-flight promise and
    // reported wallet-a's balance.
    expect(balanceA).toBe(balanceFor('wallet-a'));
    expect(balanceB).toBe(balanceFor('wallet-b'));
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('reuses a cached instance after another wallet fails to connect', async () => {
    const {getBalance, connect, state} = load();
    expect(await getBalance('wallet-a')).toBe(balanceFor('wallet-a'));
    expect(connect).toHaveBeenCalledTimes(1);

    state.gate = mnemonic =>
      mnemonic === 'wallet-b'
        ? Promise.reject(new Error('connect failed'))
        : Promise.resolve();
    await getBalance('wallet-b');
    expect(connect).toHaveBeenCalledTimes(2);

    // Before the fix, wallet-b's failure nulled the shared instance and this
    // call opened a SECOND live connection for wallet-a.
    state.gate = null;
    expect(await getBalance('wallet-a')).toBe(balanceFor('wallet-a'));
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('collapses concurrent connects for the same wallet into one', async () => {
    const {getBalance, connect, state} = load();
    const gate = openGate();
    state.gate = () => gate.promise;

    const both = Promise.all([getBalance('wallet-a'), getBalance('wallet-a')]);
    gate.release();
    const [first, second] = await both;

    expect(first).toBe(balanceFor('wallet-a'));
    expect(second).toBe(balanceFor('wallet-a'));
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('does not reconnect a wallet that is already connected', async () => {
    const {getBalance, connect} = load();
    await getBalance('wallet-a');
    await getBalance('wallet-a');
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('retries after a failed connect instead of caching the failure', async () => {
    const {getBalance, connect, state} = load();
    state.gate = () => Promise.reject(new Error('connect failed'));
    await getBalance('wallet-a');
    expect(connect).toHaveBeenCalledTimes(1);

    state.gate = null;
    expect(await getBalance('wallet-a')).toBe(balanceFor('wallet-a'));
    expect(connect).toHaveBeenCalledTimes(2);
  });

  describe('with no phrase', () => {
    // A wallet whose phrase is not in memory (locked, signed out, hidden)
    // must never be served by another wallet's connection.
    it('never hands out the connection of another wallet', async () => {
      const {getBalance, connect} = load();
      await getBalance('wallet-a');
      connect.mockClear();

      expect(await getBalance(undefined)).toBeUndefined();
      expect(connect).not.toHaveBeenCalled();
    });

    it('refuses with a clear error instead of using any connection', async () => {
      const {prepareLightning, getBalance} = load();
      await getBalance('wallet-a');
      await expect(
        prepareLightning(undefined, 'invoice-1', '0.001'),
      ).rejects.toThrow(/recovery phrase/);
    });

    it('resolves without throwing when nothing is connected yet', async () => {
      const {getBalance, connect} = load();
      expect(await getBalance(undefined)).toBeUndefined();
      expect(connect).not.toHaveBeenCalled();
    });
  });
});

describe('disconnectAllLightning', () => {
  it('closes every connection, and the next call connects again', async () => {
    const {getBalance, connect, sdks, disconnectAllLightning} = load();
    await getBalance('wallet-a');
    await getBalance('wallet-b');
    expect(connect).toHaveBeenCalledTimes(2);

    await disconnectAllLightning();
    expect(sdks[0].disconnect).toHaveBeenCalledTimes(1);
    expect(sdks[1].disconnect).toHaveBeenCalledTimes(1);

    expect(await getBalance('wallet-a')).toBe(balanceFor('wallet-a'));
    expect(connect).toHaveBeenCalledTimes(3);
  });

  it('reports a connection that fails to close and still closes the others', async () => {
    const {getBalance, connect, sdks, disconnectAllLightning} = load();
    const {captureError} = require('services/logger');
    await getBalance('wallet-a');
    await getBalance('wallet-b');
    sdks[0].disconnect.mockRejectedValueOnce(new Error('close failed'));

    await expect(disconnectAllLightning()).resolves.toBeUndefined();
    expect(sdks[1].disconnect).toHaveBeenCalledTimes(1);
    expect(captureError).toHaveBeenCalledWith(
      expect.objectContaining({message: 'close failed'}),
      expect.objectContaining({
        tags: expect.objectContaining({area: 'lightning'}),
      }),
    );
    await getBalance('wallet-a');
    expect(connect).toHaveBeenCalledTimes(3);
  });

  it('closes a connection that was still opening and does not keep it', async () => {
    const {getBalance, connect, sdks, state, disconnectAllLightning} = load();
    const gate = openGate();
    state.gate = () => gate.promise;

    const pending = getBalance('wallet-a');
    await new Promise(resolve => setTimeout(resolve, 0));
    // Lock and sign-out return only once that connection is closed.
    let isDone = false;
    const closing = disconnectAllLightning().then(() => {
      isDone = true;
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(isDone).toBe(false);
    gate.release();
    await closing;
    expect(sdks[0].disconnect).toHaveBeenCalledTimes(1);
    expect(await pending).toBeUndefined();

    state.gate = null;
    expect(await getBalance('wallet-a')).toBe(balanceFor('wallet-a'));
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('opens no connection when the session ended before it started', async () => {
    const {getBalance, connect, disconnectAllLightning} = load();
    const init = require('@breeztech/breez-sdk-spark/web').default;
    const started = openGate();
    init.mockImplementationOnce(() => started.promise);
    const pending = getBalance('wallet-a');
    await new Promise(resolve => setTimeout(resolve, 0));

    const closing = disconnectAllLightning();
    started.release();
    await closing;
    expect(await pending).toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
  });

  it('builds no connection when the session ended while its storage opened', async () => {
    const {getBalance, connect, disconnectAllLightning} = load();
    const {SdkBuilder} = require('@breeztech/breez-sdk-spark/web');
    const stored = openGate();
    SdkBuilder.new.mockImplementationOnce((config, seed) => ({
      withDefaultStorage: () =>
        stored.promise.then(() => ({build: () => build(seed.mnemonic)})),
    }));
    const pending = getBalance('wallet-a');
    await new Promise(resolve => setTimeout(resolve, 0));

    const closing = disconnectAllLightning();
    stored.release();
    await closing;
    expect(await pending).toBeUndefined();
    expect(connect).not.toHaveBeenCalled();
  });

  it('makes a second lock wait for a connection still opening too', async () => {
    const {getBalance, sdks, state, disconnectAllLightning} = load();
    const gate = openGate();
    state.gate = () => gate.promise;

    const pending = getBalance('wallet-a');
    await new Promise(resolve => setTimeout(resolve, 0));
    const first = disconnectAllLightning();
    let isSecondDone = false;
    const second = disconnectAllLightning().then(() => {
      isSecondDone = true;
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(isSecondDone).toBe(false);
    gate.release();
    await Promise.all([first, second]);
    expect(sdks[0].disconnect).toHaveBeenCalledTimes(1);
    expect(await pending).toBeUndefined();
  });

  it('is what the lock, sign-out, hiding and wipe paths reach through lightningSessions', async () => {
    const {getBalance, sdks} = load();
    const {disconnectAllLightning} = require('myWallet/lightningSessions');
    await getBalance('wallet-a');
    await disconnectAllLightning();
    expect(sdks[0].disconnect).toHaveBeenCalledTimes(1);
  });
});

describe('lightningSessions', () => {
  it('has nothing to close before the Lightning service is loaded', async () => {
    jest.resetModules();
    build.mockReset();
    const {disconnectAllLightning} = require('myWallet/lightningSessions');
    await expect(disconnectAllLightning()).resolves.toBeUndefined();
    expect(build).not.toHaveBeenCalled();
  });

  it("closes every connection once a hidden wallet's keys leave memory", async () => {
    jest.resetModules();
    const {configureStore, createAction} = require('@reduxjs/toolkit');
    const {
      createCloseLightningOnHide,
      registerLightningSessions,
    } = require('myWallet/lightningSessions');
    const close = jest.fn(async () => {});
    registerLightningSessions(close);
    const keysCleared = createAction('wallets/clearWalletKeys');
    const listener = createCloseLightningOnHide(keysCleared);
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: getDefault => getDefault().prepend(listener.middleware),
    });

    store.dispatch({type: 'wallets/setWalletRevealed'});
    expect(close).not.toHaveBeenCalled();
    store.dispatch(keysCleared({clientIds: ['w1']}));
    await Promise.resolve();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("names the SDK's own databases and no others", () => {
    jest.resetModules();
    const {isLightningDatabaseName} = require('myWallet/lightningSessions');
    expect(isLightningDatabaseName('./.data/mainnet/0a1b2c3d')).toBe(true);
    expect(isLightningDatabaseName('./.data/regtest/0a1b2c3d-tree')).toBe(true);
    expect(isLightningDatabaseName('WALLET_CONNECT_V2_INDEXED_DB')).toBe(false);
    expect(isLightningDatabaseName('./.database')).toBe(false);
    expect(isLightningDatabaseName(undefined)).toBe(false);
  });
});

// prepareSendPayment is the only SDK call in the estimate path, so a fake sdk
// carrying just that method is enough to drive every outcome. Same registry
// discipline as `load()` above: reset modules first, then pull the mocked
// helper out of the FRESH registry so mockReturnValue lands on the jest.fn the
// service actually calls.
const loadPrepare = () => {
  jest.resetModules();
  build.mockReset();
  const helper = require('dok-wallet-blockchain-networks/helper');
  const {prepareLightning} = require('myWallet/wallet-lightning.service');
  const sdk = {prepareSendPayment: jest.fn()};
  build.mockImplementation(async () => sdk);
  helper.convertToSmallAmount.mockReturnValue('6608');
  return {prepareLightning, sdk};
};

const INVOICE = 'lnbc66080n1p4gccf9pp5zn4fkzz39983lvzz4a2yye8pye3zja6hxkkdc9';

describe('prepareLightning', () => {
  it('rejects when the SDK cannot prepare the payment', async () => {
    const {prepareLightning, sdk} = loadPrepare();
    sdk.prepareSendPayment.mockRejectedValue(new Error('prepare blew up'));

    // Before the fix prepareAndSendPayment swallowed this and returned
    // undefined, so the failure surfaced as a confusing destructuring
    // TypeError instead of the real cause.
    await expect(
      prepareLightning('wallet-a', INVOICE, '0.00006608'),
    ).rejects.toThrow('prepare blew up');
  });

  it('rejects when the prepared payment method is not one we can price', async () => {
    const {prepareLightning, sdk} = loadPrepare();
    // 0.23.0 added crossChainAddress, which this service prices nothing for.
    sdk.prepareSendPayment.mockResolvedValue({
      paymentMethod: {type: 'crossChainAddress'},
    });

    // Before the fix this returned {}, so prepareLightning resolved to
    // {fee: '0'}: calculateEstimateFee reported success and Transfer rendered
    // the form with a zero fee instead of its error view.
    await expect(
      prepareLightning('wallet-a', INVOICE, '0.00006608'),
    ).rejects.toThrow(
      'Unsupported lightning payment method: crossChainAddress',
    );
  });

  it('sends the invoice as a PaymentRequest input variant and returns the fee', async () => {
    const {prepareLightning, sdk} = loadPrepare();
    sdk.prepareSendPayment.mockResolvedValue({
      paymentMethod: {
        type: 'bolt11Invoice',
        lightningFeeSats: 12,
        sparkTransferFeeSats: undefined,
      },
    });

    const result = await prepareLightning('wallet-a', INVOICE, '0.00006608');

    // SDK 0.23.0 takes the PaymentRequest union, not a bare string. The WASM
    // binding spells it as a `{type, ...}` object where mobile's uniffi
    // binding uses `new PaymentRequest.Input({input})`.
    const request = sdk.prepareSendPayment.mock.calls[0][0];
    expect(request.paymentRequest).toEqual({type: 'input', input: INVOICE});
    expect(request.amount).toBe(6608n);
    // parseBalance is mocked to the identity, so the fee arrives verbatim.
    expect(result.fee).toBe(12);
  });
});

describe('a send to a Bitcoin address', () => {
  const quote = (userFeeSat, l1BroadcastFeeSat) => ({
    paymentMethod: {
      type: 'bitcoinAddress',
      feeQuote: {
        speedFast: {userFeeSat, l1BroadcastFeeSat},
        speedMedium: {userFeeSat: 1, l1BroadcastFeeSat: 1},
        speedSlow: {userFeeSat: 1, l1BroadcastFeeSat: 1},
      },
    },
  });

  const load = () => {
    const {sdk} = loadPrepare();
    sdk.sendPayment = jest.fn(async () => ({payment: {id: 'paid'}}));
    // Same module registry as loadPrepare's copy.
    return {...require('myWallet/wallet-lightning.service'), sdk};
  };

  it('prices the Fast speed with the network fee included', async () => {
    const {prepareLightning, sdk} = load();
    sdk.prepareSendPayment.mockResolvedValue(quote(500, 4500));
    expect((await prepareLightning('wallet-a', 'bc1qx', '0.001')).fee).toBe(
      5000,
    );
    sdk.prepareSendPayment.mockResolvedValue(quote(0, 4500));
    expect((await prepareLightning('wallet-a', 'bc1qx', '0.001')).fee).toBe(
      4500,
    );
  });

  it('is sent at the Fast speed it was priced at', async () => {
    const {prepareLightning, sendLightning, sdk} = load();
    sdk.prepareSendPayment.mockResolvedValue(quote(500, 4500));
    await prepareLightning('wallet-a', 'bc1qx', '0.001');
    await sendLightning('wallet-a', 'bc1qx', '0.001');
    expect(sdk.sendPayment.mock.calls[0][0].options).toEqual({
      type: 'bitcoinAddress',
      confirmationSpeed: 'fast',
    });
  });
});

describe('claimOnchainDeposit', () => {
  it('still lists a deposit that reports no claim error', async () => {
    jest.resetModules();
    build.mockReset();
    const {claimOnchainDeposit} = require('myWallet/wallet-lightning.service');
    build.mockImplementation(async () => ({
      listUnclaimedDeposits: async () => ({
        deposits: [{txid: 'abc', vout: 0, amountSats: 5000}],
      }),
    }));

    // Before the guard, reading requiredFeeSats off an absent claimError threw
    // a TypeError that the catch turned into [], so the unclaimed-deposit
    // modal showed nothing at all -- not even the refund action.
    expect(await claimOnchainDeposit('wallet-a')).toEqual([
      {txid: 'abc', vout: 0, amount: 5000, fees: 0, receivedAmount: 5000},
    ]);
  });
});

// What is sent is the payment prepared for exactly that wallet, recipient
// and amount, never whichever one was prepared last.
describe('sendLightning', () => {
  const loadSend = () => {
    jest.resetModules();
    build.mockReset();
    const helper = require('dok-wallet-blockchain-networks/helper');
    const service = require('myWallet/wallet-lightning.service');
    helper.convertToSmallAmount.mockImplementation(amount =>
      String(Math.round(Number(amount) * 1e8)),
    );
    // One SDK per wallet. Each prepared payment says what it was prepared for.
    const sdks = {};
    build.mockImplementation(async wallet => {
      sdks[wallet] = sdks[wallet] || {
        prepareSendPayment: jest.fn(async request => ({
          wallet,
          to: request.paymentRequest.input,
          amount: request.amount,
          paymentMethod: {type: 'bolt11Invoice', lightningFeeSats: 1},
        })),
        sendPayment: jest.fn(async () => ({payment: {id: `paid-${wallet}`}})),
        disconnect: jest.fn(async () => {}),
      };
      return sdks[wallet];
    });
    return {...service, sdks};
  };
  const UUID = /^[0-9a-f-]{36}$/;

  it('prepares again after a lock instead of sending what was priced before it', async () => {
    const {prepareLightning, sendLightning, disconnectAllLightning, sdks} =
      loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    await disconnectAllLightning();
    await sendLightning('wallet-a', 'invoice-1', '0.001');
    expect(sdks['wallet-a'].prepareSendPayment).toHaveBeenCalledTimes(2);
  });

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    console.error.mockRestore();
  });

  it('is not changed by a later estimate for another wallet, recipient or amount', async () => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    // Estimates that arrive after the user confirmed the payment above.
    await prepareLightning('wallet-b', 'invoice-9', '5');
    await prepareLightning('wallet-a', 'invoice-1', '0.5');

    await expect(sendLightning('wallet-a', 'invoice-1', '0.001')).resolves.toBe(
      'paid-wallet-a',
    );
    const sent = sdks['wallet-a'].sendPayment.mock.calls[0][0];
    expect(sent.prepareResponse).toMatchObject({
      wallet: 'wallet-a',
      to: 'invoice-1',
      amount: 100000n,
    });
    expect(sent.idempotencyKey).toMatch(UUID);
    expect(sdks['wallet-b'].sendPayment).not.toHaveBeenCalled();
  });

  it('prepares the confirmed payment itself when no estimate for it is on file', async () => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-2', '0.5');
    await sendLightning('wallet-a', 'invoice-1', '0.001');
    expect(
      sdks['wallet-a'].sendPayment.mock.calls[0][0].prepareResponse,
    ).toMatchObject({to: 'invoice-1', amount: 100000n});
  });

  // Another wallet deleted or hidden, or the app locked: all connections close.
  it.each(['before', 'after'])(
    'is still the same payment when the connections close %s its answer is lost',
    async when => {
      const {prepareLightning, sendLightning, disconnectAllLightning, sdks} =
        loadSend();
      await prepareLightning('wallet-a', 'invoice-1', '0.001');
      const {sendPayment, prepareSendPayment} = sdks['wallet-a'];
      sendPayment.mockImplementationOnce(async () => {
        if (when === 'before') {
          await disconnectAllLightning();
        }
        throw new Error('timeout');
      });
      await expect(
        sendLightning('wallet-a', 'invoice-1', '0.001'),
      ).rejects.toThrow('timeout');
      if (when === 'after') {
        await disconnectAllLightning();
      }
      // Priced again by the new connection, whether the form asked or not.
      await expect(
        sendLightning('wallet-a', 'invoice-1', '0.001'),
      ).resolves.toBe('paid-wallet-a');
      expect(prepareSendPayment).toHaveBeenCalledTimes(2);
      const [first, second] = sendPayment.mock.calls.map(([sent]) => sent);
      expect(second.idempotencyKey).toBe(first.idempotencyKey);
      expect(second.prepareResponse).toMatchObject({to: 'invoice-1'});
      // It went through: the next one is a new payment.
      await sendLightning('wallet-a', 'invoice-1', '0.001');
      expect(sendPayment.mock.calls[2][0].idempotencyKey).not.toBe(
        first.idempotencyKey,
      );
    },
  );

  it('says "Already sent" when a repeat only finds the earlier payment', async () => {
    const {prepareLightning, sendLightning, disconnectAllLightning, sdks} =
      loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    const {sendPayment} = sdks['wallet-a'];
    const listPayments = jest.fn(async () => ({payments: [{id: 'earlier'}]}));
    sdks['wallet-a'].listPayments = listPayments;
    sendPayment
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({payment: {id: 'earlier'}});
    await expect(
      sendLightning('wallet-a', 'invoice-1', '0.001'),
    ).rejects.toThrow('timeout');
    // Nothing to compare with at a first try.
    expect(listPayments).not.toHaveBeenCalled();
    await disconnectAllLightning();
    await expect(
      sendLightning('wallet-a', 'invoice-1', '0.001'),
    ).rejects.toMatchObject({userTitle: 'Already sent', sentHash: 'earlier'});
    // Pressed once more: a new payment.
    await expect(sendLightning('wallet-a', 'invoice-1', '0.001')).resolves.toBe(
      'paid-wallet-a',
    );
    const keys = sendPayment.mock.calls.map(([sent]) => sent.idempotencyKey);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('a refusal while an earlier try has no answer yet is not called "failed"', async () => {
    const {prepareLightning, sendLightning, disconnectAllLightning, sdks} =
      loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    let answer;
    sdks['wallet-a'].sendPayment
      .mockReturnValueOnce(new Promise(resolve => (answer = resolve)))
      .mockRejectedValueOnce(new Error('Insufficient funds'));
    const first = sendLightning('wallet-a', 'invoice-1', '0.001');
    await new Promise(resolve => setImmediate(resolve));
    await disconnectAllLightning();
    await expect(
      sendLightning('wallet-a', 'invoice-1', '0.001'),
    ).rejects.toMatchObject({maybeSent: true});
    answer({payment: {id: 'first'}});
    await expect(first).resolves.toBe('first');
  });

  it('does not use a price that arrives after its connection was closed', async () => {
    const {prepareLightning, sendLightning, disconnectAllLightning, sdks} =
      loadSend();
    await prepareLightning('wallet-a', 'invoice-9', '1');
    const {prepareSendPayment, sendPayment} = sdks['wallet-a'];
    const usual = prepareSendPayment.getMockImplementation();
    let answer;
    prepareSendPayment.mockReturnValueOnce(
      new Promise(resolve => (answer = resolve)),
    );
    const late = prepareLightning('wallet-a', 'invoice-1', '0.001');
    await new Promise(resolve => setImmediate(resolve));
    await disconnectAllLightning();
    const request = prepareSendPayment.mock.calls[1][0];
    answer({...(await usual(request)), isLate: true});
    await late;
    await sendLightning('wallet-a', 'invoice-1', '0.001');
    expect(sendPayment.mock.calls[0][0].prepareResponse.isLate).toBeUndefined();
  });

  it('uses the same repeat-safe key when the payment is sent again after a failure', async () => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    sdks['wallet-a'].sendPayment.mockRejectedValueOnce(new Error('timeout'));
    await expect(
      sendLightning('wallet-a', 'invoice-1', '0.001'),
    ).rejects.toThrow('timeout');
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    await sendLightning('wallet-a', 'invoice-1', '0.001');
    const [first, second] = sdks['wallet-a'].sendPayment.mock.calls.map(
      call => call[0].idempotencyKey,
    );
    expect(second).toBe(first);
  });

  it('reports a payment the SDK returns as failed, and a retry is a new payment', async () => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    sdks['wallet-a'].sendPayment.mockResolvedValueOnce({
      payment: {id: 'failed-1', status: 'failed'},
    });
    await expect(
      sendLightning('wallet-a', 'invoice-1', '0.001'),
    ).rejects.toThrow('The Lightning payment failed');
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    await expect(sendLightning('wallet-a', 'invoice-1', '0.001')).resolves.toBe(
      'paid-wallet-a',
    );
    const [first, second] = sdks['wallet-a'].sendPayment.mock.calls.map(
      call => call[0].idempotencyKey,
    );
    expect(second).not.toBe(first);
  });

  it.each([
    ['a lost connection', new Error('Network error: timed out')],
    ['an error without a text', undefined],
  ])('says that it may have been sent after %s', async (_name, error) => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    sdks['wallet-a'].sendPayment.mockRejectedValueOnce(error);
    await expect(
      sendLightning('wallet-a', 'invoice-1', '0.001'),
    ).rejects.toMatchObject({maybeSent: true});
  });

  it('says plainly that nothing was sent when the SDK refuses the payment', async () => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    const refusal = new Error('Insufficient funds');
    sdks['wallet-a'].sendPayment.mockRejectedValueOnce(refusal);
    const error = await sendLightning('wallet-a', 'invoice-1', '0.001').catch(
      e => e,
    );
    expect(error).toBe(refusal);
    expect(error.maybeSent).toBeUndefined();
  });

  it('does not take a refusal for "not sent" when an earlier press got no answer', async () => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    const {sendPayment} = sdks['wallet-a'];
    sendPayment.mockRejectedValueOnce(new Error('Network error: timed out'));
    await sendLightning('wallet-a', 'invoice-1', '0.001').catch(() => {});
    // The first one took the money, so the second finds too little.
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    sendPayment.mockRejectedValueOnce(new Error('Insufficient funds'));
    await expect(
      sendLightning('wallet-a', 'invoice-1', '0.001'),
    ).rejects.toMatchObject({maybeSent: true});
  });

  it('does not call a payment the SDK reports as failed maybe sent', async () => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    sdks['wallet-a'].sendPayment.mockResolvedValueOnce({
      payment: {id: 'failed-1', status: 'failed'},
    });
    const error = await sendLightning('wallet-a', 'invoice-1', '0.001').catch(
      e => e,
    );
    expect(error.message).toMatch(/payment failed/);
    expect(error.maybeSent).toBeUndefined();
  });

  it('sends nothing without a recipient', async () => {
    const {prepareLightning, sendLightning, sdks} = loadSend();
    await prepareLightning('wallet-a', 'invoice-1', '0.001');
    await expect(sendLightning('wallet-a')).resolves.toBeUndefined();
    expect(sdks['wallet-a'].sendPayment).not.toHaveBeenCalled();
  });
});

describe('waitForLightningConfirmation', () => {
  const loadWait = getPayment => {
    const service = load();
    service.connect.mockImplementation(async () => ({getPayment}));
    return service.waitForLightningConfirmation;
  };
  const payment = status => ({payment: {id: 'p1', status}});
  const run = async (getPayment, retries = 3) => {
    const wait = loadWait(getPayment)('wallet-a', {
      transaction: 'p1',
      interval: 1000,
      retries,
    });
    await jest.advanceTimersByTimeAsync(10000);
    return wait;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.useRealTimers();
    console.error.mockRestore();
  });

  it('asks again after one lost answer', async () => {
    const getPayment = jest
      .fn()
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValue(payment('completed'));
    await expect(run(getPayment)).resolves.toEqual(payment('completed'));
    expect(getPayment).toHaveBeenCalledTimes(2);
  });

  it('ends as pending when no answer comes, never as failed', async () => {
    const getPayment = jest.fn().mockRejectedValue(new Error('Network error'));
    await expect(run(getPayment)).resolves.toBe('pending');
    expect(getPayment).toHaveBeenCalledTimes(3);
  });

  it('reports a payment that failed as an answer', async () => {
    const getPayment = jest.fn().mockResolvedValue(payment('failed'));
    await expect(run(getPayment)).resolves.toEqual({status: 'failed'});
  });
});

// What the history shows of the library's own words for direction and outcome.
describe('Lightning history', () => {
  const payment = extra => ({
    id: 'payment',
    amount: 5000,
    timestamp: 1700000000,
    status: 'completed',
    paymentType: 'receive',
    details: {},
    ...extra,
  });
  const read = async item => {
    jest.resetModules();
    const service = require('myWallet/wallet-lightning.service');
    build.mockReset();
    build.mockImplementation(async () => ({
      listPayments: async () => ({payments: [item]}),
      getPayment: async () => ({payment: item}),
      receivePayment: async () => ({paymentRequest: 'spark1own'}),
    }));
    const [row] = await service.getLightningTransactions('wallet-a');
    const {data} = await service.getLightningTransaction('wallet-a', 'payment');
    return [row, data];
  };

  it.each([
    ['done', 'completed', 'SUCCESS'],
    ['waiting', 'pending', 'Pending'],
    ['failed', 'failed', 'FAILED'],
  ])('says that a payment is %s', async (_, status, expected) => {
    const [row, data] = await read(payment({status}));
    expect(row.status).toBe(expected);
    expect(data.status).toBe(expected);
  });

  // The page takes an answer only when it names the payment as the list does.
  it('names a payment the same way on the list and on its page', async () => {
    const [row, data] = await read(
      payment({
        details: {txId: 'network id', inner: {paymentHash: 'network id'}},
      }),
    );
    expect(row.link).toBe('payment');
    expect(data.link).toBe('payment');
  });

  // The screens take 1 as received.
  it.each([
    ['received', 'receive', 1],
    ['sent', 'send', 0],
  ])('says that a payment was %s', async (_, paymentType, expected) => {
    const [row, data] = await read(payment({paymentType}));
    expect(row.paymentType).toBe(expected);
    expect(data.paymentType).toBe(expected);
    expect(row[expected ? 'to' : 'from']).toBe('spark1own');
    expect(row[expected ? 'from' : 'to']).toBeNull();
  });
});

// A Spark address also receives tokens. Their amount is in another unit, so they
// are no Bitcoin payments.
describe('Lightning history with token payments', () => {
  const payment = (id, method, extra) => ({
    id,
    amount: 500n,
    timestamp: 1700000000,
    status: 'completed',
    paymentType: 'receive',
    method,
    details: {type: method},
    ...extra,
  });
  const tokens = Array.from({length: 25}, (_, i) =>
    payment(`token-${i}`, 'token', {amount: 500000000n, timestamp: 1800000000}),
  );
  const open = payments => {
    jest.resetModules();
    const service = require('myWallet/wallet-lightning.service');
    build.mockReset();
    build.mockImplementation(async () => ({
      // As the library does in the browser: newest first, the filter before
      // the limit, and a payment without details never passes it.
      listPayments: async ({limit, assetFilter}) => ({
        payments: payments
          .filter(
            ({details}) =>
              assetFilter?.type !== 'bitcoin' ||
              (details && details.type !== 'token'),
          )
          .slice(0, limit),
      }),
      getPayment: async ({paymentId}) => ({
        payment: payments.find(({id}) => id === paymentId),
      }),
      receivePayment: async () => ({paymentRequest: 'spark1own'}),
    }));
    return service;
  };

  it('lists the Bitcoin payments, however many tokens came later', async () => {
    const service = open([
      ...tokens,
      payment('newer', 'spark'),
      payment('older', 'lightning', {timestamp: 1600000000}),
    ]);
    const rows = await service.getLightningTransactions('wallet-a');
    expect(rows.map(({link}) => link)).toEqual(['newer', 'older']);
  });

  it('lists a payment the library has no details of yet, in its place', async () => {
    const service = open([
      payment('newest', 'spark', {timestamp: 1700000002}),
      payment('waiting', 'withdraw', {
        details: undefined,
        status: 'pending',
        timestamp: 1700000001,
      }),
      tokens[0],
      payment('oldest', 'deposit'),
    ]);
    const rows = await service.getLightningTransactions('wallet-a');
    expect(rows.map(({link}) => link)).toEqual(['newest', 'waiting', 'oldest']);
  });

  it('lists the newest 20', async () => {
    const service = open(
      Array.from({length: 30}, (_, i) =>
        payment(`${i}`, 'spark', {timestamp: 1700000000 - i}),
      ),
    );
    const rows = await service.getLightningTransactions('wallet-a');
    expect(rows.map(({link}) => link)).toEqual(
      Array.from({length: 20}, (_, i) => `${i}`),
    );
  });

  it('lists the newest 20 of both answers, also when they differ', async () => {
    const waiting = Array.from({length: 10}, (_, i) =>
      payment(`waiting-${i}`, 'spark', {
        details: undefined,
        status: 'pending',
        timestamp: 1700000100 - i,
      }),
    );
    const done = Array.from({length: 30}, (_, i) =>
      payment(`${i}`, 'spark', {timestamp: 1700000000 - i}),
    );
    const service = open([...waiting, ...done]);
    const rows = await service.getLightningTransactions('wallet-a');
    expect(rows.map(({link}) => link)).toEqual(
      [...waiting, ...done].slice(0, 20).map(({id}) => id),
    );
  });

  it('lists nothing when only tokens came', async () => {
    const service = open(tokens);
    await expect(service.getLightningTransactions('wallet-a')).resolves.toEqual(
      [],
    );
  });

  it('gives no amount on the page of a token payment', async () => {
    const service = open(tokens);
    const {data} = await service.getLightningTransaction('wallet-a', 'token-1');
    expect(data).toEqual({
      isStatusOnly: true,
      link: 'token-1',
      status: 'SUCCESS',
    });
  });
});
