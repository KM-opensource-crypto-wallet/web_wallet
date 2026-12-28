import {ELECTRUM_QUERIES} from 'dok-wallet-blockchain-networks/service/electrum';
import {MAX_ADDRESSES_PER_CHAIN} from 'dok-wallet-blockchain-networks/service/bitcoinHdAddress';
import {getPayloadProblem, PAYLOAD_CHECKS} from './electrumPayload';

const SEGWIT = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
const TAPROOT =
  'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr';
const TAPROOT_TESTNET =
  'tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c';
const ADDRESSES = [
  SEGWIT,
  TAPROOT,
  TAPROOT_TESTNET,
  '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy',
  '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
];
const txid = i => i.toString(16).padStart(64, '0');
const coin = (i, vout = 0) => ({
  txid: txid(i),
  value: 1500,
  fromAddress: SEGWIT,
  vout,
  derivePath: "m/84'/0'/0'/0/0",
});
const times = (count, make) => Array.from({length: count}, (_, i) => make(i));

it('has a check for every operation, and no other', () => {
  expect(Object.keys(PAYLOAD_CHECKS).sort()).toEqual(
    Object.keys(ELECTRUM_QUERIES).sort(),
  );
});

describe('what the wallet sends', () => {
  const items = ADDRESSES.map(address => ({
    address,
    derivePath: "m/84'/0'/0'/0/0",
    balance: '0',
  }));
  const largest = times(2 * MAX_ADDRESSES_PER_CHAIN + 100, () => TAPROOT);

  it.each([
    ['balances', {derive_addresses: items}],
    ['balances', {derive_addresses: []}],
    ['balances', {derive_addresses: largest.map(address => ({address}))}],
    ['utxo', {derive_addresses: items}],
    ['utxo', {derive_addresses: undefined}],
    ['txdetails', {transaction_data: [coin(1), coin(1, 1), coin(2)]}],
    ['txdetails', {transaction_data: []}],
    ['txdetails', {transaction_data: times(1700, i => coin(i))}],
    // Without a value or path: the previous transactions of a PSBT.
    [
      'txdetails',
      {transaction_data: [{txid: txid(1), vout: 3, fromAddress: SEGWIT}]},
    ],
    ['transactions', {address: SEGWIT, derive_addresses: ADDRESSES}],
    ['transactions', {address: SEGWIT, derive_addresses: undefined}],
    ['transactions', {address: SEGWIT, derive_addresses: null}],
    ['transactions', {address: SEGWIT, derive_addresses: largest}],
    ['transaction', {transactionId: txid(1)}],
    [
      'transaction',
      {transactionId: txid(1), address: SEGWIT, derive_addresses: ADDRESSES},
    ],
    ['addressusage', {addresses: ADDRESSES}],
    ['addressusage', {addresses: []}],
    ['addressusage', {addresses: largest}],
    ['broadcast', {txHex: '02000000AbCd'}],
    ['feerate', {}],
    ['feerate', {blocks: 2}],
  ])('%s takes it (%#)', (op, payload) => {
    // The way it arrives: undefined fields are gone.
    expect(getPayloadProblem(op, JSON.parse(JSON.stringify(payload)))).toBe(
      null,
    );
  });
});

describe('what is refused', () => {
  const LONG = '1'.repeat(91);
  const badLists = [
    'text',
    7,
    {length: 3},
    [LONG],
    [SEGWIT, null],
    [{length: 5}],
    [[SEGWIT]],
    times(2001, () => SEGWIT),
  ];
  const badItems = [
    'text',
    {length: 3},
    [null],
    [SEGWIT],
    [{}],
    [{address: LONG}],
    [{address: {length: 5}}],
    times(2001, () => ({address: SEGWIT})),
  ];

  it.each(badItems)('addresses with their path: %#', derive_addresses => {
    ['balances', 'utxo'].forEach(op =>
      expect(getPayloadProblem(op, {derive_addresses})).toBe(
        'derive_addresses is not valid',
      ),
    );
  });

  it.each(badLists)('addresses: %#', list => {
    expect(getPayloadProblem('addressusage', {addresses: list})).toBe(
      'addresses is not valid',
    );
    expect(getPayloadProblem('transactions', {derive_addresses: list})).toBe(
      'derive_addresses is not valid',
    );
    expect(
      getPayloadProblem('transaction', {
        transactionId: txid(1),
        derive_addresses: list,
      }),
    ).toBe('derive_addresses is not valid');
  });

  it.each([LONG, 7, {length: 5}, [SEGWIT]])('one address: %p', address => {
    expect(getPayloadProblem('transactions', {address})).toBe(
      'address is not valid',
    );
    expect(
      getPayloadProblem('transaction', {transactionId: txid(1), address}),
    ).toBe('address is not valid');
  });

  it.each([
    ['not a list', {length: 2}],
    ['no coin', [null]],
    ['no txid', [{vout: 0}]],
    ['a short txid', [{txid: 'ab', vout: 0}]],
    ['a txid in a list', [{txid: [txid(1)], vout: 0}]],
    ['a line break after the txid', [{txid: `${txid(1)}\n`, vout: 0}]],
    ['no vout', [{txid: txid(1)}]],
    ['a vout as text', [coin(1, '0')]],
    ['a negative vout', [coin(1, -1)]],
    ['half a vout', [coin(1, 0.5)]],
    ['one coin twice', [coin(1), coin(2), coin(1)]],
    [
      'one coin twice, in capitals',
      [coin(171), {...coin(171), txid: txid(171).toUpperCase()}],
    ],
    ['many coins of one transaction', times(202, i => coin(1, i))],
    ['many coins of few', times(300, i => coin(i % 40, Math.floor(i / 40)))],
    ['too many coins', times(2001, i => coin(i))],
  ])('coins: %s', (_, transaction_data) => {
    expect(getPayloadProblem('txdetails', {transaction_data})).toBe(
      'transaction_data is not valid',
    );
  });

  it.each([
    ['201 of one', times(201, i => coin(1, i))],
    ['two of each', times(400, i => coin(i % 200, Math.floor(i / 200)))],
  ])('takes coins of the same transactions: %s', (_, transaction_data) => {
    expect(getPayloadProblem('txdetails', {transaction_data})).toBe(null);
  });

  it.each([undefined, null, '', 'ab', 7, {length: 64}, [txid(1)]])(
    'a transaction id: %p',
    transactionId => {
      expect(getPayloadProblem('transaction', {transactionId})).toBe(
        'transactionId is not valid',
      );
    },
  );

  it.each([undefined, null, '', '0', 'zz', '00\ud800', '00\n', {length: 4}])(
    'a transaction to broadcast: %p',
    txHex => {
      expect(getPayloadProblem('broadcast', {txHex})).toBe('txHex must be hex');
    },
  );

  it.each([null, 0, -1, 1.5, 1009, 1e20, '2', '\ud800', [2], {}])(
    'a number of blocks: %p',
    blocks => {
      expect(getPayloadProblem('feerate', {blocks})).toBe(
        'blocks is not valid',
      );
    },
  );
});

it.each(['text', 7, true, [], [1]])(
  'reads a payload that is no object as empty: %p',
  payload => {
    expect(getPayloadProblem('balances', payload)).toBe(null);
    expect(getPayloadProblem('broadcast', payload)).toBe('txHex must be hex');
  },
);
