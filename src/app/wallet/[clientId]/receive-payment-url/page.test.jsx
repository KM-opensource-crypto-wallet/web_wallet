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

let mockWallet;
jest.mock('react-redux', () => ({
  shallowEqual: jest.fn(),
  useSelector: selector => selector(mockWallet),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    getUserCoinsOptions: wallet => wallet.coins,
    selectCurrentWalletClientId: wallet => wallet.clientId,
  }),
);
jest.mock('whitelabel/whiteLabelInfo', () => ({
  getDesktopWalletUrl: () => 'https://app.test',
}));
jest.mock('components/SelectInputExchange', () => {
  const Select = ({onValueChange, listData}) =>
    listData.map(({value}) => (
      <button key={value} onClick={() => onValueChange({target: {value}})}>
        {value}
      </button>
    ));
  return Select;
});

const coin = (chain_name, symbol, options) => ({
  value: `${chain_name}_${symbol}`,
  label: symbol,
  options: {chain_name, symbol, type: 'coin', decimal: 4, ...options},
});
const wallet = (clientId, addressEnd) => ({
  clientId,
  coins: [
    coin('bitcoin', 'BTC', {
      walletAddress: `btc-${addressEnd}`,
      currencyRate: 50000,
    }),
    coin('ethereum', 'ETH', {
      walletAddress: `eth-${addressEnd}`,
      currencyRate: 2000,
    }),
    coin('solana', 'NEW', {
      walletAddress: `new-${addressEnd}`,
      type: 'token',
      contractAddress: 'MINT',
    }),
  ],
});

const open = () => {
  mockWallet = wallet('w1', 'one');
  const page = render(<ReceivePaymentUrl />);
  const {container} = page;
  const [amount, money] = container.querySelectorAll('input');
  return {
    choose: name => act(async () => fireEvent.click(page.getByText(name))),
    type: (input, value) =>
      act(async () => fireEvent.change(input, {target: {value}})),
    values: () =>
      [...container.querySelectorAll('input')].map(({value}) => value),
    link: () => /https:\/\/app\.test[^<]*/.exec(container.innerHTML)?.[0],
    show: next => {
      mockWallet = next;
      page.rerender(<ReceivePaymentUrl />);
    },
    amount,
    money,
  };
};

it('works the amount out again for another coin', async () => {
  const page = open();
  await page.choose('bitcoin_BTC');
  await page.type(page.money, '100');
  expect(page.values()).toEqual(['0.0020', '100']);
  await page.choose('ethereum_ETH');
  expect(page.values()).toEqual(['0.0500', '100']);
  expect(page.link()).toBe(
    'https://app.test/wallet/home/send/ethereum-eth/send-funds?address=eth-one&amp;amount=0.0500',
  );
});

it('shows no link and no NaN when the new coin has no price', async () => {
  const page = open();
  await page.choose('bitcoin_BTC');
  await page.type(page.money, '100');
  await page.choose('solana_NEW');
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
  await page.choose('ethereum_ETH');
  expect(page.values()).toEqual(['0.5', '1000.00']);
  await page.choose('bitcoin_BTC');
  expect(page.values()).toEqual(['0.0200', '1000.00']);
});

it('starts again when another wallet is opened', async () => {
  const page = open();
  await page.choose('bitcoin_BTC');
  await page.type(page.amount, '1');
  expect(page.link()).toContain('btc-one');
  page.show(wallet('w2', 'two'));
  expect(page.values()).toEqual(['', '']);
  expect(page.link()).toBeUndefined();
});

it('always uses the address and price the wallet has now', async () => {
  const page = open();
  await page.choose('bitcoin_BTC');
  await page.type(page.amount, '1');
  const changed = wallet('w1', 'new');
  changed.coins[0].options.currencyRate = 60000;
  page.show(changed);
  expect(page.link()).toContain('btc-new');
  await page.type(page.amount, '2');
  expect(page.values()).toEqual(['2', '120000.00']);
});
