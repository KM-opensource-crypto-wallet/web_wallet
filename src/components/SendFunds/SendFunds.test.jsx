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
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {
  calculateEstimateFee,
  updateCurrentTransferData,
} from 'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice';
import {revokeDelegation} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSlice';
import {showToast} from 'src/utils/toast';
import SendFunds from '.';

let mockPicked = {};
const ETH = {
  chain_name: 'ethereum',
  symbol: 'ETH',
  type: 'coin',
  address: '0xown',
  totalAmount: '1.5',
  currencyRate: '2',
  decimal: 18,
};
let mockCoin = ETH;
let mockParams = {};

jest.mock('react-redux', () => ({
  useSelector: selector => selector(),
  useDispatch: () => action => action,
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({push: jest.fn()}),
  useSearchParams: () => new URLSearchParams(mockParams),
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
  () => ({getTransferData: () => mockPicked}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    selectCurrentCoin: () => mockCoin,
    selectCurrentWallet: () => ({clientId: 'w1'}),
  }),
);
jest.mock('dok-wallet-blockchain-networks/redux/wallets/walletsSlice', () => ({
  refreshCurrentCoin: jest.fn(),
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
jest.mock(
  'components/ModalDelegation',
  () =>
    function Window({visible, onConfirm}) {
      return visible ? <button onClick={onConfirm}>remove</button> : null;
    },
);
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

const recipientInput = () => screen.getByPlaceholderText(/wallet adress/);
const typeRecipient = value =>
  settle(() => fireEvent.change(recipientInput(), {target: {value}}));
const fiatInput = () => screen.getAllByPlaceholderText(CRYPTO)[1];

describe('when the price refreshes', () => {
  const coin = {...mockCoin};
  afterEach(() => Object.assign(mockCoin, coin));
  const openAt = async (params, fields) => {
    Object.assign(mockCoin, fields);
    mockParams = params;
    const {rerender} = render(<SendFunds />);
    await settle();
    return async currencyRate => {
      mockCoin.currencyRate = currencyRate;
      rerender(<SendFunds />);
      await settle();
    };
  };
  const LIGHTNING = {
    chain_name: 'bitcoin_lightning',
    symbol: 'BTC',
    currencyRate: '60000',
  };

  // The form starts over when its first values change.
  it('keeps a recipient typed after an invoice link', async () => {
    // 2500u = 0.0025 BTC
    const setRate = await openAt({address: 'lnbc2500u1pvjluez'}, LIGHTNING);
    expect(amountInput().value).toBe('0.0025');
    await typeRecipient('lnbc1500u1pvjluez');
    await setRate('90000');
    expect(recipientInput().value).toBe('lnbc1500u1pvjluez');
    expect(amountInput().value).toBe('0.0015');
    expect(fiatInput().value).toBe('135.00');
  });

  it('shows the new value of an invoice link', async () => {
    const setRate = await openAt({address: 'lnbc2500u1pvjluez'}, LIGHTNING);
    expect(fiatInput().value).toBe('150.00');
    await setRate('90000');
    expect(amountInput().value).toBe('0.0025');
    expect(fiatInput().value).toBe('225.00');
  });

  it('shows the new value of Max, and leaves what the user typed', async () => {
    const setRate = await openAt({address: '0xto'}, {});
    await pressMax(0);
    expect(fiatInput().value).toBe('3.00');
    await setRate('3');
    expect(fiatInput().value).toBe('4.50');
    await type('1');
    await setRate('4');
    expect(fiatInput().value).toBe('3.00');
  });
});

describe('the amount typed as money', () => {
  const coin = {...mockCoin};
  afterEach(() => Object.assign(mockCoin, coin));
  const typeFiat = value =>
    settle(() => fireEvent.change(fiatInput(), {target: {value}}));

  it.each([
    ['when it is deleted', '2', ['3', '']],
    ['for a coin without a price', undefined, ['3']],
  ])('is never shown as NaN %s', async (_, currencyRate, typed) => {
    Object.assign(mockCoin, {currencyRate});
    await open({address: '0xto'});
    for (const value of typed) {
      await typeFiat(value);
    }
    expect(fiatInput().value).toBe(typed.at(-1));
    // A number field hides a text it cannot read, so not .value here.
    expect(amountInput().getAttribute('value')).toBe('');
  });
});

// A memo or tag from a link is for the link's address only.
describe('the memo of a link', () => {
  const coin = {...mockCoin};
  beforeEach(() => Object.assign(mockCoin, {chain_name: 'ripple', decimal: 6}));
  afterEach(() => Object.assign(mockCoin, coin));
  const memoInput = () => screen.getByPlaceholderText('Enter memo');

  it('goes when the address changes, and comes back with it', async () => {
    await open({address: 'rExchange', memo: '12345'});
    expect(memoInput().value).toBe('12345');
    await typeRecipient('rFriend');
    expect(memoInput().value).toBe('');
    await typeRecipient('rExchange');
    expect(memoInput().value).toBe('12345');
  });

  it.each(['dt', 'tag'])('is also read from %s', async name => {
    await open({address: 'rExchange', [name]: '12345'});
    expect(memoInput().value).toBe('12345');
  });

  it('stays deleted when the user deleted it, also back at its address', async () => {
    await open({address: 'rExchange', memo: '12345'});
    await settle(() => fireEvent.change(memoInput(), {target: {value: ''}}));
    await typeRecipient('rFriend');
    await typeRecipient('rExchange');
    expect(memoInput().value).toBe('');
  });

  it('stays when the user typed another one', async () => {
    await open({address: 'rExchange', memo: '12345'});
    await settle(() => fireEvent.change(memoInput(), {target: {value: '999'}}));
    await typeRecipient('rFriend');
    expect(memoInput().value).toBe('999');
  });
});

it('fills in nothing from a link that names a field twice', async () => {
  await open('address=0xfirst&amount=1&address=0xsecond');
  expect(amountInput().value).toBe('');
  expect(document.body.innerHTML).not.toMatch(/0xfirst|0xsecond/);
  expect(showToast).toHaveBeenCalledWith(
    expect.objectContaining({title: 'Payment link not used'}),
  );
});

it('drops the recipient of an earlier link when the next one is refused', async () => {
  mockParams = 'address=0xearlier&amount=1';
  const {rerender} = render(<SendFunds />);
  await settle();
  expect(document.body.innerHTML).toMatch(/0xearlier/);
  mockParams = 'address=0xfirst&amount=1&address=0xsecond';
  rerender(<SendFunds />);
  await settle();
  expect(document.body.innerHTML).not.toMatch(/0xearlier|0xfirst|0xsecond/);
});

// Back or a reload can open the page with the other of two tokens that share a
// symbol; the address of the page stays that of the link.
it('fills in a link to pay a token only for that token', async () => {
  const contract = `0x${'1'.repeat(40)}`;
  const params = {address: '0xshop', amount: '1', contract};
  mockCoin = {...ETH, symbol: 'USDT', type: 'token', contractAddress: contract};
  await open(params);
  expect(amountInput().value).toBe('1');
  cleanup();
  mockCoin = {...mockCoin, contractAddress: `0x${'2'.repeat(40)}`};
  showToast.mockClear();
  await open(params);
  expect(amountInput().value).toBe('');
  expect(document.body.innerHTML).not.toMatch(/0xshop/);
  expect(showToast).toHaveBeenCalledTimes(1);
  mockCoin = ETH;
});

it('uses a link that repeats the same value', async () => {
  showToast.mockClear();
  await open('address=0xfirst&amount=1&amount=1');
  expect(amountInput().value).toBe('1');
  expect(showToast).not.toHaveBeenCalled();
});

describe('coins picked by hand', () => {
  const picked = [{txid: 'a', vout: 0, fromAddress: 'bc1me'}];
  const bitcoin = address => ({
    ...ETH,
    chain_name: 'bitcoin',
    symbol: 'BTC',
    address,
    decimal: 8,
  });
  beforeEach(() => {
    mockPicked = {selectedUTXOs: picked, selectedUTXOsValue: '0.2'};
  });
  afterEach(() => {
    mockCoin = ETH;
    mockPicked = {};
  });

  it.each([
    ['are what can be sent of their own coin', 'bc1me', '0.2', picked],
    ['do not count for another wallet', 'bc1other', '1.5', undefined],
  ])('%s', async (_, address, amount, used) => {
    mockCoin = bitcoin(address);
    await open({address: 'bc1to'});
    await pressMax(0);
    expect((await next()).amount).toBe(amount);
    const {selectedUTXOs} = updateCurrentTransferData.mock.lastCall[0];
    expect(selectedUTXOs).toEqual(used);
    expect(calculateEstimateFee.mock.lastCall[0].selectedUTXOs).toEqual(used);
  });
});

describe('a coin with a part that must stay in the account', () => {
  afterEach(() => {
    mockCoin = ETH;
  });
  const xrp = (totalAmount, minimumBalance) => ({
    ...ETH,
    chain_name: 'ripple',
    symbol: 'XRP',
    totalAmount,
    minimumBalance,
    decimal: 6,
  });
  const NOTE = '1.2 XRP must stay in the account.';

  it('leaves it out of Max and says so', async () => {
    mockCoin = xrp('20', '1.2');
    await open({address: 'rTo'});
    expect(screen.queryByText(NOTE)).not.toBeNull();
    await pressMax(0);
    expect((await next()).amount).toBe('18.8');
  });

  it('shows 0, not less, when the balance is below it', async () => {
    mockCoin = xrp('1', '1.2');
    await open({address: 'rTo'});
    expect(screen.queryAllByText('0').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('-0.2');
  });

  // The network removes a rest below 0.01 DOT, unless staked DOT stays too.
  it('lets a small rest go only when nothing else stays (Polkadot)', async () => {
    showToast.mockClear();
    mockCoin = {
      ...xrp('10', '6'),
      chain_name: 'polkadot',
      symbol: 'DOT',
      decimal: 10,
    };
    await open({address: '1To'});
    await type('3.995');
    expect((await next()).amount).toBe('3.995');
    expect(showToast).not.toHaveBeenCalled();

    cleanup();
    updateCurrentTransferData.mockClear();
    mockCoin = {...mockCoin, totalAmount: '4', minimumBalance: '0'};
    await open({address: '1To'});
    await type('3.995');
    await settle(() => fireEvent.click(screen.getByText('Next')));
    expect(updateCurrentTransferData).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({title: 'Polkadot warning'}),
    );
  });

  it('says nothing for a coin that can be sent whole', async () => {
    await open({address: '0xto'});
    expect(document.body.textContent).not.toContain('must stay');
  });
});

describe('removing the delegation', () => {
  beforeEach(() => {
    mockCoin = {...ETH, isDelegationAvailable: true};
  });
  afterEach(() => {
    mockCoin = ETH;
  });

  it.each([
    [async () => ({status: 'pending'}), 'successToast', 'Removal submitted'],
    [async () => ({status: 'confirmed'}), 'successToast', 'Delegation Removed'],
    [
      async () => ({status: 'maybeSent'}),
      'warningToast',
      'Removal not confirmed',
    ],
    [
      async () => {
        throw new Error('no funds');
      },
      'errorToast',
      'Failed to Remove Delegation',
    ],
  ])('says what is known (%#)', async (unwrap, type, title) => {
    revokeDelegation.mockReturnValue({unwrap});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await open({});
    await settle(() => fireEvent.click(screen.getByText('Remove Delegation')));
    await settle(() => fireEvent.click(screen.getByText('remove')));
    expect(showToast.mock.lastCall[0]).toMatchObject({type, title});
    // A second removal would only cost another fee.
    expect(!!screen.queryByText('Remove Delegation')).toBe(
      title !== 'Removal submitted',
    );
  });
});
