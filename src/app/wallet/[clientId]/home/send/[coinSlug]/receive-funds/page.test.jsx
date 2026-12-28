/**
 * @jest-environment jsdom
 *
 * Money sent to the wrong kind of address is lost, so the kind that is chosen,
 * the note, the address and the code always belong together.
 *
 *   npx jest receive-funds
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react';
import {copyToClipboard} from 'utils/copyToClipboard';
import {showToast} from 'utils/toast';
import ReceiveFunds from './page';

let mockCoin;
let mockAnswers;
let mockChoose;
const mockAsk = kind => () =>
  new Promise((resolve, reject) => {
    mockAnswers[kind] = {resolve, reject};
  });
jest.mock('react-redux', () => ({useSelector: selector => selector()}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentCoin: () => mockCoin,
    getCurrentWalletPhrase: () => 'phrase',
    selectCurrentWallet: () => null,
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/customRpc/customRpcSelectors',
  () => ({getCustomRPCWithData: () => null, selectAllCustomRpc: () => null}),
);
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({
  getChain: () => ({
    generateSparkAddress: mockAsk('lightning_address'),
    generateInvoiceViaBitcoinAddress: mockAsk('btc_mainnet'),
    generateInvoiceViaBolt11: mockAsk('invoice'),
  }),
}));
jest.mock('components/GoBackButton', () => () => null);
jest.mock('react-qr-code', () => {
  const Code = ({value}) => <i data-testid='code'>{value}</i>;
  return Code;
});
jest.mock('utils/copyToClipboard', () => ({copyToClipboard: jest.fn()}));
jest.mock('utils/toast', () => ({showToast: jest.fn()}));
jest.mock('src/components/LightningDropDown', () => {
  const Choice = ({value, handleLightningDropDownChange}) => {
    mockChoose = handleLightningDropDownChange;
    return <i data-testid='kind'>{value}</i>;
  };
  return Choice;
});
jest.mock('src/components/InscriptionsNotice', () => () => null);
jest.mock('src/hooks/useHederaAccount', () => ({
  useHederaAccountId: () => null,
}));

const lightning = (address = 'spark1me') => ({
  _id: 'ln',
  symbol: 'BTC',
  chain_name: 'bitcoin_lightning',
  address,
});
const shown = () => ({
  kind: screen.getByTestId('kind').textContent,
  code: screen.queryByTestId('code')?.textContent,
  address: screen.queryByRole('textbox')?.value,
  hasNote: !!screen.queryByText(/4 confirmations/),
});
const START = {
  kind: 'lightning_address',
  code: 'BTC:spark1me',
  address: 'spark1me',
  hasNote: false,
};
const choose = kind => act(async () => void mockChoose(kind));
const answer = (kind, value) =>
  act(async () => mockAnswers[kind].resolve(value));

beforeEach(() => {
  mockCoin = lightning();
  mockAnswers = {};
  showToast.mockClear();
});

it('changes note, address and code together', async () => {
  render(<ReceiveFunds />);
  expect(shown()).toEqual(START);
  await choose('btc_mainnet');
  expect(shown()).toEqual({kind: 'btc_mainnet', hasNote: false});
  await answer('btc_mainnet', {address: 'bc1me'});
  expect(shown()).toEqual({
    kind: 'btc_mainnet',
    code: 'BTC:bc1me',
    address: 'bc1me',
    hasNote: true,
  });
  await act(async () => screen.getByRole('button', {name: 'Copy'}).click());
  expect(copyToClipboard).toHaveBeenLastCalledWith('bc1me');
});

it.each([
  ['no answer', undefined],
  ['an answer without an address', {}],
])('goes back to the kind before after %s', async (_, value) => {
  render(<ReceiveFunds />);
  await choose('btc_mainnet');
  await answer('btc_mainnet', value);
  expect(shown()).toEqual(START);
  expect(showToast.mock.lastCall[0].title).toBe('Address not loaded');
});

it('goes back after an error too', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  render(<ReceiveFunds />);
  await choose('invoice');
  await act(async () => mockAnswers.invoice.reject(new Error('offline')));
  expect(shown()).toEqual(START);
  log.mockRestore();
});

it('drops the answer for a kind that is no longer chosen', async () => {
  render(<ReceiveFunds />);
  await choose('btc_mainnet');
  await choose('invoice');
  await answer('invoice', {address: 'lnbc1'});
  await answer('btc_mainnet', {address: 'bc1me'});
  expect(shown()).toMatchObject({kind: 'invoice', address: 'lnbc1'});
});

it('goes back to the known address without a connection', async () => {
  render(<ReceiveFunds />);
  await choose('btc_mainnet');
  await choose('lightning_address');
  expect(shown()).toEqual(START);
  expect(mockAnswers.lightning_address).toBeUndefined();
  await answer('btc_mainnet', {address: 'bc1me'});
  expect(shown()).toEqual(START);
});

it('stops waiting for a connection that never answers', async () => {
  jest.useFakeTimers();
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  render(<ReceiveFunds />);
  await choose('btc_mainnet');
  await act(async () => jest.advanceTimersByTimeAsync(29000));
  expect(shown().code).toBeUndefined();
  await act(async () => jest.advanceTimersByTimeAsync(2000));
  expect(shown()).toEqual(START);
  expect(showToast.mock.lastCall[0].title).toBe('Address not loaded');
  log.mockRestore();
  jest.useRealTimers();
});

it('shows the address of another wallet at once', async () => {
  const page = render(<ReceiveFunds />);
  await choose('btc_mainnet');
  mockCoin = lightning('spark1other');
  page.rerender(<ReceiveFunds />);
  await answer('btc_mainnet', {address: 'bc1me'});
  expect(shown()).toEqual({
    ...START,
    code: 'BTC:spark1other',
    address: 'spark1other',
  });
});
