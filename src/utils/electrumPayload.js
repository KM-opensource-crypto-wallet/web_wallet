/**
 * What a request to /api/bitcoin may contain, per Electrum operation.
 *
 * All requests share one Electrum client, so the route checks every value
 * before it gets there. The limits are above anything the wallet sends, and a
 * refused request goes to the backend providers (see bitcoinDataSource).
 */

// The longest text of a Bitcoin address (bech32).
const MAX_ADDRESS_LENGTH = 90;
// The wallet stops at 500 addresses per chain (MAX_ADDRESSES_PER_CHAIN), for
// receiving and for change, plus the ones the user added.
const MAX_ADDRESSES = 2000;
// A transaction of standard size has room for about 1,700 inputs.
const MAX_COINS = 2000;
// Every coin is answered together with the whole transaction it comes from, so
// the same transaction may come back only this often in one answer.
const MAX_REPEATED_TRANSACTIONS = 200;
// The longest confirmation target of a fee estimate: one week of blocks.
const MAX_FEE_BLOCKS = 1008;

const isMissing = value => value === undefined || value === null;

const isAddress = value =>
  typeof value === 'string' && value.length <= MAX_ADDRESS_LENGTH;

const isAddressList = (list, isItem = isAddress) =>
  isMissing(list) ||
  (Array.isArray(list) && list.length <= MAX_ADDRESSES && list.every(isItem));

const isTxid = value =>
  typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);

const isHex = value =>
  typeof value === 'string' &&
  value.length % 2 === 0 &&
  /^[0-9a-f]+$/i.test(value);

const isCoinList = list => {
  if (isMissing(list)) {
    return true;
  }
  if (!Array.isArray(list) || list.length > MAX_COINS) {
    return false;
  }
  const coins = new Set();
  const txids = new Set();
  const isValid = list.every(coin => {
    if (!isTxid(coin?.txid) || !Number.isInteger(coin.vout) || coin.vout < 0) {
      return false;
    }
    const txid = coin.txid.toLowerCase();
    coins.add(`${txid}:${coin.vout}`);
    txids.add(txid);
    return true;
  });
  return (
    isValid &&
    coins.size === list.length &&
    list.length - txids.size <= MAX_REPEATED_TRANSACTIONS
  );
};

const checkAddressItems = ({derive_addresses}) =>
  isAddressList(derive_addresses, item => isAddress(item?.address))
    ? null
    : 'derive_addresses is not valid';

const checkOwnAddresses = ({address, derive_addresses}) => {
  if (!isMissing(address) && !isAddress(address)) {
    return 'address is not valid';
  }
  return isAddressList(derive_addresses)
    ? null
    : 'derive_addresses is not valid';
};

// One entry per operation in ELECTRUM_QUERIES: the text of the refusal, or
// null when the payload is fine.
export const PAYLOAD_CHECKS = {
  balances: checkAddressItems,
  utxo: checkAddressItems,
  txdetails: ({transaction_data}) =>
    isCoinList(transaction_data) ? null : 'transaction_data is not valid',
  transactions: checkOwnAddresses,
  transaction: payload =>
    isTxid(payload.transactionId)
      ? checkOwnAddresses(payload)
      : 'transactionId is not valid',
  addressusage: ({addresses}) =>
    isAddressList(addresses) ? null : 'addresses is not valid',
  broadcast: ({txHex}) => (isHex(txHex) ? null : 'txHex must be hex'),
  feerate: ({blocks}) =>
    blocks === undefined ||
    (Number.isInteger(blocks) && blocks >= 1 && blocks <= MAX_FEE_BLOCKS)
      ? null
      : 'blocks is not valid',
};

/** `op` has to be a known operation (isKnownElectrumOp). */
export const getPayloadProblem = (op, payload) => PAYLOAD_CHECKS[op](payload);
