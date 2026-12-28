/**
 * @jest-environment jsdom
 *
 * The link asks for money to an address, so address and amount must be those
 * of the wallet that is open and of the coin that is chosen.
 *
 *   npx jest "src/app/wallet/\[clientId\]/receive-payment-url"
 */
import React from 'react';
import {act, fireEvent, render} from '@testing-library/react';
import ReceivePaymentUrl from './page';

let mockState;
jest.mock('react-redux', () => ({
  shallowEqual: jest.fn(),
  useSelector: selector => selector(mockState),
}));
jest.mock('whitelabel/whiteLabelInfo', () => ({
  getDesktopWalletUrl: () => 'https://app.test',
}));

const coin = (chain_name, symbol, extra) => ({
  chain_name,
  symbol,
  name: `${chain_name} ${symbol}`,
  type: 'coin',
  decimal: 4,
  isInWallet: true,
  ...extra,
});
const opened = (clientId, coins) => ({
  settings: {localCurrency: 'USD'},
  wallets: {allWallets: [{clientId, coins}], currentWalletClientId: clientId},
});
const wallet = (clientId, end, btcRate = 50000) =>
  opened(clientId, [
    coin('bitcoin', 'BTC', {address: `btc-${end}`, currencyRate: btcRate}),
    coin('ethereum', 'ETH', {address: `eth-${end}`, currencyRate: 2000}),
    coin('solana', 'NEW', {
      address: `new-${end}`,
      type: 'token',
      contractAddress: 'MINT',
    }),
  ]);

const open = (state = wallet('w1', 'one')) => {
  mockState = state;
  const page = render(<ReceivePaymentUrl />);
  const {container} = page;
  const inputs = () => [...container.querySelectorAll('input[name=amount]')];
  const [amount, money] = inputs();
  const rows = () => {
    fireEvent.keyDown(page.getByRole('combobox'), {key: 'ArrowDown'});
    return page.getAllByRole('option');
  };
  return {
    rows,
    choose: text => {
      const row = rows().find(({textContent}) => textContent.includes(text));
      return act(async () => fireEvent.click(row));
    },
    type: (input, value) =>
      act(async () => fireEvent.change(input, {target: {value}})),
    values: () => inputs().map(({value}) => value),
    link: () => /https:\/\/app\.test[^<]*/.exec(container.innerHTML)?.[0],
    show: next => {
      mockState = next;
      page.rerender(<ReceivePaymentUrl />);
    },
    amount,
    money,
  };
};

it('works the amount out again for another coin', async () => {
  const page = open();
  await page.choose('BTC');
  await page.type(page.money, '100');
  expect(page.values()).toEqual(['0.0020', '100']);
  await page.choose('ETH');
  expect(page.values()).toEqual(['0.0500', '100']);
  expect(page.link()).toBe(
    'https://app.test/wallet/home/send/ethereum-eth/send-funds?address=eth-one&amp;amount=0.0500',
  );
});

it('shows no link and no NaN when the new coin has no price', async () => {
  const page = open();
  await page.choose('BTC');
  await page.type(page.money, '100');
  await page.choose('NEW');
  expect(page.values()).toEqual(['', '']);
  expect(page.link()).toBeUndefined();

  await page.type(page.amount, '5');
  expect(page.values()).toEqual(['5', '0']);
  expect(page.link()).toMatch(
    /address=new-one&amp;amount=5&amp;contract=MINT$/,
  );
});

it('keeps an amount typed before the coin is chosen', async () => {
  const page = open();
  await page.type(page.amount, '0.5');
  await page.choose('ETH');
  expect(page.values()).toEqual(['0.5', '1000.00']);
  await page.choose('BTC');
  expect(page.values()).toEqual(['0.0200', '1000.00']);
});

it('starts again when another wallet is opened', async () => {
  const page = open();
  await page.choose('BTC');
  await page.type(page.amount, '1');
  expect(page.link()).toContain('btc-one');
  page.show(wallet('w2', 'two'));
  expect(page.values()).toEqual(['', '']);
  expect(page.link()).toBeUndefined();
});

it('always uses the address and price the wallet has now', async () => {
  const page = open();
  await page.choose('BTC');
  await page.type(page.amount, '1');
  page.show(wallet('w1', 'new', 60000));
  expect(page.link()).toContain('btc-new');
  await page.type(page.amount, '2');
  expect(page.values()).toEqual(['2', '120000.00']);
});

// Anyone can make a token with the symbol of another one. The link has to ask
// for the one the user picked, so both must be there to pick.
it('asks for the picked one of two tokens with one symbol', async () => {
  const contracts = [`0x${'1'.repeat(40)}`, `0x${'2'.repeat(40)}`];
  const page = open(
    opened(
      'w3',
      contracts.map(contractAddress =>
        coin('ethereum', 'USDT', {
          type: 'token',
          address: '0xme',
          contractAddress,
        }),
      ),
    ),
  );
  expect(page.rows().map(row => row.textContent)).toEqual([
    expect.stringContaining('0x1111'),
    expect.stringContaining('0x2222'),
  ]);
  await page.choose('0x2222');
  await page.type(page.amount, '5');
  expect(page.link()).toBe(
    `https://app.test/wallet/home/send/ethereum-usdt/send-funds?address=0xme&amp;amount=5&amp;contract=${contracts[1]}`,
  );
});
