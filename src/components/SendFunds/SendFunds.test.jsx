/**
 * @jest-environment jsdom
 *
 * `sendsAll` tells the transfer to follow the balance. Only the Max button
 * sets it: a typed or link amount equal to the whole balance never goes above
 * itself.
 *
 *   npx jest src/components/SendFunds
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {updateCurrentTransferData} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import SendFunds from '.';

const mockCoin = {
  chain_name: 'ethereum',
  symbol: 'ETH',
  type: 'coin',
  address: '0xown',
  totalAmount: '1.5',
  currencyRate: '2',
  decimal: 18,
};
let mockParams = {};

jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => action => action,
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({push: jest.fn()}),
  useSearchParams: () => ({get: key => mockParams[key] ?? null}),
}));
jest.mock('src/hooks/useAppRoutes', () => ({
  useAppRoutes: () => ({coin: {transfer: () => '/transfer'}}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({
    calculateEstimateFee: jest.fn(),
    updateCurrentTransferData: jest.fn(),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSelector',
  () => ({getTransferData: () => ({})}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentCoin: () => mockCoin,
    selectCurrentWallet: () => ({clientId: 'w1'}),
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  revokeDelegation: jest.fn(),
}));
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({
  getChain: () => ({isValidAddress: async () => true}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/exchange/exchangeSlice',
  () => ({setExchangeSuccess: jest.fn()}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({setRouteStateData: jest.fn()}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/batchTransaction/batchTransactionSlice',
  () => ({addBatchTransaction: jest.fn()}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/customRpc/customRpcSelectors',
  () => ({getCustomRPCWithData: () => null, selectAllCustomRpc: () => ({})}),
);
jest.mock('src/hooks/useAddressPoisoningCheck', () => () => ({
  poisonWarning: null,
  checkPoisoningThenProceed: (_, proceed) => proceed(),
}));
jest.mock('src/hooks/useHederaAccount', () => ({
  useHederaRecipientLookup: () => ({status: 'idle'}),
}));
jest.mock('src/utils/toast', () => ({showToast: jest.fn()}));
jest.mock('components/PageTitle', () => () => null);
jest.mock('components/InscriptionsNotice', () => () => null);
jest.mock('components/ModalSend', () => () => null);
jest.mock('components/ModalDelegation', () => () => null);
jest.mock('components/ModalAddressPoisoningWarning', () => () => null);

const CRYPTO = /amount of Crypto to send/;
const amountInput = () => screen.getAllByPlaceholderText(CRYPTO)[0];
const settle = action =>
  act(async () => {
    action?.();
    await new Promise(resolve => setTimeout(resolve, 20));
  });
const open = async params => {
  mockParams = params;
  render(<SendFunds />);
  await settle();
};
const next = async () => {
  await settle(() => fireEvent.click(screen.getByText('Next')));
  expect(updateCurrentTransferData).toHaveBeenCalledTimes(1);
  const {amount, sendsAll} = updateCurrentTransferData.mock.calls[0][0];
  return {amount, sendsAll};
};
const pressMax = index =>
  settle(() => fireEvent.click(screen.getAllByText('Max')[index]));
const type = value =>
  settle(() => fireEvent.change(amountInput(), {target: {value}}));

beforeEach(() => updateCurrentTransferData.mockClear());

it.each([0, 1])('follows the balance after Max (button %i)', async index => {
  await open({address: '0xto'});
  await pressMax(index);
  expect(await next()).toEqual({amount: '1.5', sendsAll: true});
});

it('does not after typing the whole balance, also when Max came first', async () => {
  await open({address: '0xto'});
  await pressMax(0);
  await type('1');
  await type('1.5');
  expect(await next()).toEqual({amount: '1.5', sendsAll: false});
});

it('does not for a link that asks for the whole balance', async () => {
  await open({address: '0xto', amount: '1.5'});
  expect(await next()).toEqual({amount: '1.5', sendsAll: false});
});

// The form starts over when its first values change, and a fixed-amount
// Lightning link has its fiat value among them.
it('keeps a typed recipient when the price refreshes after an invoice link', async () => {
  const coin = {...mockCoin};
  Object.assign(mockCoin, {
    chain_name: 'bitcoin_lightning',
    symbol: 'BTC',
    currencyRate: '60000',
  });
  // 2500u = 0.0025 BTC
  mockParams = {address: 'lnbc2500u1pvjluez'};
  const {rerender} = render(<SendFunds />);
  await settle();
  const recipient = () => screen.getByPlaceholderText(/wallet adress/);
  expect(amountInput().value).toBe('0.0025');
  await settle(() =>
    fireEvent.change(recipient(), {target: {value: 'lnbc1500u1pvjluez'}}),
  );
  mockCoin.currencyRate = '90000';
  rerender(<SendFunds />);
  await settle();
  const shown = [recipient().value, amountInput().value];
  Object.assign(mockCoin, coin);
  expect(shown).toEqual(['lnbc1500u1pvjluez', '0.0015']);
});
