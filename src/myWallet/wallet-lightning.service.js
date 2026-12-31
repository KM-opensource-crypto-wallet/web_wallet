import init, {defaultConfig, SdkBuilder} from '@breeztech/breez-sdk-spark/web';
import {IS_SANDBOX} from 'dok-wallet-blockchain-networks/config/config';
import {
  convertToSmallAmount,
  parseBalance,
} from 'dok-wallet-blockchain-networks/helper';
import {
  createPreparedPayments,
  isLightningRefusal,
} from 'dok-wallet-blockchain-networks/helper/preparedPayments';
import {
  alreadySentError,
  broadcastStep,
  isMaybeSent,
} from 'dok-wallet-blockchain-networks/helper/sendErrors';
import {sha256, toUtf8Bytes} from 'ethers';
import {captureError} from 'services/logger';
import {
  LIGHTNING_STORAGE_DIR,
  registerLightningSessions,
} from 'myWallet/lightningSessions';

// Map keys must not be the mnemonic itself: a Map key is a live string that
// survives for the process lifetime and shows up in heap dumps. A SHA-256 of
// it is enough to tell wallets apart (W5 in the secure-storage plan).
const sdkKeyOf = mnemonic => sha256(toUtf8Bytes(String(mnemonic ?? '')));

// Callers pass the wallet's phrase from the store, which is absent while the
// session is locked or the wallet is hidden. Such a call is refused:
// answering it with another wallet's connection would act on the wrong
// wallet, or on a locked one.
export const LIGHTNING_NO_PHRASE_MESSAGE =
  'Lightning is not available: the recovery phrase of this wallet is not loaded.';
const LIGHTNING_SESSION_ENDED_MESSAGE =
  'Lightning connection closed: the session ended while it was opening.';

// Prepared (priced) payments, per wallet (sdkKeyOf), recipient and amount.
const preparedPayments = createPreparedPayments();
// Connected instances, keyed by sdkKeyOf(mnemonic). This is the single source of truth:
// never gate a lookup on a mutable "current instance" global, or a failed
// connect for one wallet makes the next call re-connect an already-live one.
const sdkMap = new Map();
// In-flight connects, keyed by sdkKeyOf(mnemonic). Keying matters: a single shared
// promise would hand wallet B the SDK of whichever wallet connected first.
const connectingMap = new Map();
// Every connect until it has finished, also after a disconnectAllLightning
// cleared connectingMap: each later lock or sign-out waits for them too.
const opening = new Set();
// Counts disconnectAllLightning calls: a connect that started before one is
// closed again when it finishes instead of being kept.
let session = 0;

const STORAGE_DIR = LIGHTNING_STORAGE_DIR;

// A connect still opening when the session ends closes itself when it
// finishes. Lock, sign-out and "delete all data" wait for that (at most this
// long, so a slow network cannot hold them), so nothing of it is left after
// them.
const OPENING_WAIT_MS = 10000;
const settleOpening = async () => {
  if (!opening.size) {
    return;
  }
  let timer;
  await Promise.race([
    Promise.allSettled([...opening]),
    new Promise(resolve => {
      timer = setTimeout(resolve, OPENING_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
};

const closeSdk = async sdk => {
  try {
    await sdk?.disconnect?.();
  } catch (error) {
    captureError(error, {
      level: 'warning',
      tags: {area: 'lightning', op: 'disconnect'},
    });
  }
};

/**
 * Closes every Lightning connection and forgets the prices asked with them
 * (lock, sign-out, hiding a wallet, delete all data). The next call with a
 * phrase connects again.
 */
export const disconnectAllLightning = async () => {
  session += 1;
  const sdks = [...sdkMap.values()];
  sdkMap.clear();
  connectingMap.clear();
  preparedPayments.forgetPrices();
  await Promise.all([...sdks.map(closeSdk), settleOpening()]);
};
registerLightningSessions(disconnectAllLightning);

const commonConnectSdk = async mnemonic => {
  const startedIn = session;
  let sdk;
  try {
    // Initialise the WebAssembly module
    await init();
    // Nothing is stored or opened for a session that ended meanwhile.
    if (startedIn !== session) {
      throw new Error(LIGHTNING_SESSION_ENDED_MESSAGE);
    }
    // "mainnet" | "regtest";
    const network = IS_SANDBOX ? 'regtest' : 'mainnet';

    // Connect using the config
    let config = defaultConfig(network);
    config.apiKey = process.env.BREEZ_API_KEY;
    config.maxDepositClaimFee = undefined;

    let sdkBuilder = SdkBuilder.new(config, {
      type: 'mnemonic',
      mnemonic: mnemonic,
    });

    sdkBuilder = await sdkBuilder.withDefaultStorage(STORAGE_DIR);
    if (startedIn !== session) {
      throw new Error(LIGHTNING_SESSION_ENDED_MESSAGE);
    }

    sdk = await sdkBuilder.build();

    // await sdk.addEventListener(eventListener);
  } catch (err) {
    if (startedIn !== session) {
      // Locked, signed out or a wallet hidden meanwhile: nothing to report.
      throw err;
    }
    // Breez errors carry their cause in .tag/.inner, which a bare
    // console.error drops -- leaving only "Error" with no message.
    console.error('❌ Connection error:', {
      name: err?.constructor?.name,
      message: err?.message,
      tag: err?.tag,
      inner: err?.inner,
      storageDir: STORAGE_DIR,
      raw: JSON.stringify(err, Object.getOwnPropertyNames(err || {})),
    });
    // Deliberately no shared state cleared here: one wallet's failure must
    // not invalidate another wallet's working instance.
    throw err;
  }
  if (startedIn !== session) {
    // Locked, signed out or a wallet hidden while this was connecting.
    await closeSdk(sdk);
    throw new Error(LIGHTNING_SESSION_ENDED_MESSAGE);
  }
  sdkMap.set(sdkKeyOf(mnemonic), sdk);
  return sdk;
};

async function connectToSdk(phrase) {
  const mnemonic = phrase;
  if (!mnemonic) {
    throw new Error(LIGHTNING_NO_PHRASE_MESSAGE);
  }
  const key = sdkKeyOf(mnemonic);
  const existing = sdkMap.get(key);
  if (existing) {
    return existing;
  }
  // Per mnemonic, so a concurrent connect for a DIFFERENT wallet is never
  // handed this wallet's in-flight promise.
  const inflight = connectingMap.get(key);
  if (inflight) {
    return inflight;
  }
  const promise = commonConnectSdk(mnemonic);
  connectingMap.set(key, promise);
  opening.add(promise);
  try {
    return await promise;
  } finally {
    opening.delete(promise);
    // Only this connect's own entry: after a disconnectAllLightning a newer
    // connect for the same wallet may be in the map.
    if (connectingMap.get(key) === promise) {
      connectingMap.delete(key);
    }
  }
}

async function prepareAndSendPayment(phrase, paymentRequest, amount) {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk || !paymentRequest) {
      // Must throw, not return: the fee estimate is only reported as failed
      // when this rejects, and a bare `return` would leave prepareLightning
      // destructuring undefined.
      throw new Error('SDK not connected or no payment request');
    }
    const startedIn = session;
    const prepareResponse = await sdk.prepareSendPayment({
      // 0.23.0 changed `paymentRequest` from a plain string to the
      // PaymentRequest union. The WASM binding spells its variants as
      // `{type, ...}` objects, so this is the twin of mobile's
      // `new PaymentRequest.Input({input})`.
      paymentRequest: {type: 'input', input: paymentRequest},
      amount: BigInt(convertToSmallAmount(amount, 8)),
    });
    // A price of a connection that was closed meanwhile is not for the next one.
    if (startedIn === session) {
      preparedPayments.remember(
        sdkKeyOf(phrase),
        paymentRequest,
        amount,
        prepareResponse,
      );
    }
    if (prepareResponse.paymentMethod?.type === 'bitcoinAddress') {
      // Sent at Fast speed (see sendLightning), which costs the SDK's fee plus
      // the Bitcoin network fee for the broadcast.
      const fast = prepareResponse.paymentMethod.feeQuote.speedFast;
      return {
        lightningFee:
          Number(fast.userFeeSat ?? 0) + Number(fast.l1BroadcastFeeSat ?? 0),
        sparkFee: '',
      };
    }
    if (prepareResponse.paymentMethod?.type === 'sparkAddress') {
      const feeSats = prepareResponse.paymentMethod.fee;
      return {
        lightningFee: feeSats,
        sparkFee: '',
      };
    }
    if (prepareResponse.paymentMethod?.type === 'bolt11Invoice') {
      const feeSats = prepareResponse.paymentMethod.lightningFeeSats;
      return {
        lightningFee: feeSats,
        sparkFee: '',
      };
    }
    // No known payment method matched, so the payment cannot be priced. Never
    // fall through to an empty object: the estimate would look successful and
    // Transfer would show a 0 fee instead of its error state.
    throw new Error(
      `Unsupported lightning payment method: ${prepareResponse.paymentMethod?.type}`,
    );
  } catch (err) {
    console.error('Error preparing payment:', err);
    throw err;
  }
}

export const getLightningBalance = async phrase => {
  try {
    const sdk = await connectToSdk(phrase);
    const info = await sdk.getInfo({});
    return info.balanceSats;
  } catch (error) {
    console.error(error);
  }
};

export const isLightningAddressValid = async (address, phrase) => {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk) {
      console.error('Error', 'SDK not connected or no payment request');
      return;
    }
    const input = await sdk.parse(address);
    if (input.type === 'bitcoinAddress') {
      return true;
    } else if (input.type === 'bolt11Invoice') {
      return true;
    } else if (input.type === 'sparkAddress') {
      return true;
    }
    return false;
  } catch (error) {
    console.error(error);
    return false;
  }
};

export const generateLightningInvoiceViaBolt11 = async phrase => {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk) {
      console.error('Error', 'SDK not connected');
      return;
    }
    const response = await sdk.receivePayment({
      paymentMethod: {type: 'bolt11Invoice', description: 'Dokwallet Invoice'},
    });
    return {
      address: response.paymentRequest,

      receiveFeeSats: response.fee,
    };
  } catch (error) {
    console.error('Error generating invoice:', error);
  }
};

export const generateLightningSparkAddress = async phrase => {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk) {
      console.error('Error', 'SDK not connected');
      return;
    }
    const response = await sdk.receivePayment({
      paymentMethod: {type: 'sparkAddress'},
    });
    return {
      address: response.paymentRequest,
      privateKey: null,
      publicKey: null,
      receiveFeeSats: response.fee,
    };
  } catch (error) {
    console.error('Error generating invoice:', error);
  }
};

export const generateLightningInvoiceViaBitcoinAddress = async phrase => {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk) {
      console.error('Error', 'SDK not connected');
      return;
    }
    const response = await sdk.receivePayment({
      paymentMethod: {type: 'bitcoinAddress'},
    });

    return {
      address: response.paymentRequest,
      receiveFeeSats: response.fee,
    };
  } catch (err) {
    console.error('Error generating invoice:', err);
  }
};

export const prepareLightning = async (phrase, toAddress, amount) => {
  try {
    const {lightningFee} = await prepareAndSendPayment(
      phrase,
      toAddress,
      amount,
    );
    const fee = parseBalance(lightningFee, 8);
    return {
      fee: fee,
      estimateGas: 0,
      feesOptions: [],
    };
  } catch (error) {
    console.error('Error in bitcoin gas fee', error);
    throw error;
  }
};

const isTokenPayment = payment => payment?.method === 'token';

// Bitcoin only: a Spark address also receives tokens, and their amount is not in
// satoshis. In the browser the library's filter also drops the payments it has no
// details of yet, so the newest ones are asked for without it too.
const listBitcoinPayments = async sdk => {
  const page = {offset: undefined, limit: 20};
  const [bitcoin, newest] = await Promise.all([
    sdk.listPayments({...page, assetFilter: {type: 'bitcoin'}}),
    sdk.listPayments(page),
  ]);
  const byId = new Map(
    [...bitcoin.payments, ...newest.payments]
      .filter(payment => !isTokenPayment(payment))
      .map(payment => [payment.id, payment]),
  );
  return [...byId.values()]
    .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))
    .slice(0, page.limit);
};

// The payments the history knows. Without an answer: none.
const listPaymentIds = async sdk => {
  try {
    const payments = await listBitcoinPayments(sdk);
    return payments.map(({id}) => id);
  } catch (e) {
    console.warn('Lightning payments could not be listed', e);
    return [];
  }
};

// Sends the payment prepared for exactly this wallet, recipient and amount.
// When the estimate on file is for something else (the fee is re-estimated on
// a timer, and another wallet or amount may have been priced meanwhile) it is
// prepared again for what the user confirmed.
export const sendLightning = async (phrase, toAddress, amount) => {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk || !toAddress) {
      console.error('Error', 'SDK not connected or no payment request');
      return;
    }
    const payer = sdkKeyOf(phrase);
    let prepared = preparedPayments.find(payer, toAddress, amount);
    if (!prepared?.response) {
      await prepareAndSendPayment(phrase, toAddress, amount);
      prepared = preparedPayments.find(payer, toAddress, amount);
    }
    if (!prepared?.response) {
      // The connection was closed while this was prepared.
      throw new Error(LIGHTNING_SESSION_ENDED_MESSAGE);
    }

    // Send the token payment. The key is the same for every attempt at this
    // payment, so a repeat after an attempt that got no answer is the same
    // payment to the SDK, not a second one.
    // A send to a Bitcoin address goes at the speed it was priced at.
    const options =
      prepared.response?.paymentMethod?.type === 'bitcoinAddress'
        ? {type: 'bitcoinAddress', confirmationSpeed: 'fast'}
        : undefined;
    const isRepeat = prepared.openTries > 0;
    const knownIds = isRepeat ? await listPaymentIds(sdk) : [];
    preparedPayments.startTry(payer, toAddress, amount);
    const sendResponse = await broadcastStep(
      () =>
        sdk.sendPayment({
          prepareResponse: prepared.response,
          options,
          idempotencyKey: prepared.idempotencyKey,
        }),
      // After an attempt without an answer a refusal says nothing about that
      // one: it may be what took the money.
      e => isLightningRefusal(e) && !isRepeat,
    ).catch(e => {
      if (!isMaybeSent(e)) {
        preparedPayments.endRefusedTry(payer, toAddress, amount);
      }
      throw e;
    });
    preparedPayments.forget(payer, toAddress, amount);
    const payment = sendResponse.payment;
    // An answer, not a lost one: the SDK says this payment failed. Reported
    // now rather than as sent; a retry is a new payment (new key).
    if (payment?.status === 'failed') {
      throw new Error('The Lightning payment failed. Please try again.');
    }
    // The payment of an earlier try, already in the history: nothing new was
    // paid, and the next press is a new payment.
    if (knownIds.includes(payment?.id)) {
      throw alreadySentError(payment.id);
    }
    return payment.id;
  } catch (error) {
    console.error('Error in bitcoin gas fee', error);
    throw error;
  }
};

export const waitForLightningConfirmation = async (phrase, txData) => {
  const sdk = await connectToSdk(phrase);

  if (!sdk) {
    console.error('Error', 'SDK not connected');
    return;
  }
  const {transaction, interval, retries} = txData || {};

  if (!transaction) {
    console.error('No transaction id found for tron');
    return null;
  }
  return new Promise(resolve => {
    let numberOfRetries = 0;
    let timer = setInterval(async () => {
      try {
        numberOfRetries += 1;
        const response = await sdk.getPayment({
          paymentId: transaction,
        });
        const status = response.payment.status;
        if (status === 'completed') {
          clearInterval(timer);
          resolve(response);
        } else if (status === 'failed') {
          clearInterval(timer);
          resolve({status: 'failed'});
        } else if (numberOfRetries >= retries) {
          clearInterval(timer);
          resolve('pending');
        }
      } catch (e) {
        // The payment is out: one lost answer is asked for again.
        console.error('Error in get transaction for lightning chain', e);
        if (numberOfRetries >= retries) {
          clearInterval(timer);
          resolve('pending');
        }
      }
    }, interval);
  });
};

const PAYMENT_STATUSES = {completed: 'SUCCESS', failed: 'FAILED'};
const readPaymentStatus = payment =>
  PAYMENT_STATUSES[`${payment?.status ?? ''}`.toLowerCase()] ?? 'Pending';

// The library names the direction here; on the phone it gives 0 (sent) or 1
// (received), and that is what the screens of both apps read.
const isSentPayment = payment => payment?.paymentType === 'send';

export const getLightningTransactions = async phrase => {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk) return;

    const transactions = await listBitcoinPayments(sdk);
    let address;
    if (transactions.length) {
      const response2 = await sdk.receivePayment({
        paymentMethod: {type: 'sparkAddress'},
      });
      address = response2.paymentRequest;
    }
    return transactions.map(item => {
      return {
        amount: item.amount,
        // The page asks for the payment by this id.
        link: item.id,
        status: readPaymentStatus(item),
        date: Number(item?.timestamp) * 1000,
        from: isSentPayment(item) ? address : null,
        to: isSentPayment(item) ? null : address,
        totalCourse: '0$',
        paymentType: isSentPayment(item) ? 0 : 1,
      };
    });
  } catch (error) {
    console.error(`error getting transactions for bitcoin lightning ${error}`);
    return null;
  }
};

export const getLightningTransaction = async (phrase, txHash) => {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk || !txHash) return null;
    const response = await sdk.getPayment({paymentId: txHash});
    const item = response?.payment;
    if (!item) return null;
    if (isTokenPayment(item)) {
      return {
        data: {
          isStatusOnly: true,
          link: txHash,
          status: readPaymentStatus(item),
        },
      };
    }

    const isSend = isSentPayment(item);

    // Same endpoint semantics as the list mapping above: the wallet's own
    // spark address sits on its side of the payment, the unknown
    // counterparty is null.
    let address = null;
    try {
      const addressResp = await sdk.receivePayment({
        paymentMethod: {type: 'sparkAddress'},
      });
      address = addressResp?.paymentRequest || null;
    } catch (e) {
      console.error('error fetching lightning spark address', e);
    }

    return {
      data: {
        amount: item.amount,
        link: txHash,
        url: null,
        status: readPaymentStatus(item),
        date: Number(item?.timestamp) * 1000,
        from: isSend ? address : null,
        to: isSend ? null : address,
        paymentType: isSend ? 0 : 1,
        totalCourse: '0$',
      },
    };
  } catch (error) {
    console.error(
      `error getting transaction by hash for bitcoin lightning ${error}`,
    );
    return null;
  }
};

export const claimOnchainDeposit = async phrase => {
  try {
    const sdk = await connectToSdk(phrase);
    if (!sdk) {
      throw new Error('SDK not connected');
    }

    const request = {};
    const result = [];

    const response = await sdk.listUnclaimedDeposits(request);

    for (const deposit of response.deposits) {
      // `?? 0`, not `|| BigInt(0)`: amountSats is a number, so a bigint
      // fallback throws "Cannot mix BigInt and other types" on the next line.
      // claimError is optional, and only its maxDepositClaimFeeExceeded
      // variant carries requiredFeeSats -- without the guard a single such
      // deposit collapsed the whole list to [].
      const requiredFeeRate = deposit.claimError?.requiredFeeSats ?? 0;
      const amountReceive = deposit.amountSats - requiredFeeRate;
      result.push({
        txid: deposit.txid,
        vout: deposit.vout,
        amount: parseBalance(deposit.amountSats, 8),
        fees: parseBalance(requiredFeeRate, 8),
        receivedAmount: parseBalance(amountReceive, 8),
      });
    }

    return result;
  } catch (error) {
    console.error(`error getting deposits for bitcoin lightning ${error}`);
    throw error;
  }
};

export const approveClaimDepositRequest = async (phrase, txData) => {
  try {
    const {txid, vout, fees} = txData || {};
    const sdk = await connectToSdk(phrase);
    if (!sdk) return;

    const claimRequest = {
      txid: txid,
      vout: vout,
      maxFee: {type: 'fixed', amount: BigInt(convertToSmallAmount(fees, 8))},
    };
    await sdk.claimDeposit(claimRequest);
    return true;
  } catch (error) {
    console.error(`error getting transactions for bitcoin lightning ${error}`);
    return false;
  }
};

export const refundClaimRequest = async (phrase, txData) => {
  try {
    const {txid, vout, destinationAddress} = txData || {};
    const sdk = await connectToSdk(phrase);
    if (!sdk) return;
    const feeEstimates = {
      slow: 500,
      medium: 1000,
      fast: 2000,
    };

    const fee = {type: 'fixed', amount: feeEstimates['fast']};
    const request = {
      txid,
      vout,
      destinationAddress,
      fee,
    };
    await sdk.refundDeposit(request);
    return true;
  } catch (error) {
    console.error(`error refund transactions for bitcoin lightning ${error}`);
    return false;
  }
};
