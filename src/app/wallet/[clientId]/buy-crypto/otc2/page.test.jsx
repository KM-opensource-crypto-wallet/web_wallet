/**
 * @jest-environment jsdom
 *
 * The personal data of the first page is kept in memory only. After a reload
 * of this page it is gone, and the request must not go out without it.
 *
 *   npx jest "src/app/wallet/\[clientId\]/buy-crypto/otc2"
 */
import React from 'react';
import {act, fireEvent, render} from '@testing-library/react';
import {
  extraDataSlice,
  setOTCData,
} from 'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice';
import {addOTC} from 'dok-wallet-blockchain-networks/service/dokApi';
import {toast} from 'react-toastify';
import OTC2Screen from './page';

const mockReplace = jest.fn();
let mockState;
let mockPick = 0;
jest.mock('react-redux', () => ({
  useSelector: selector => selector(mockState),
}));
jest.mock('next/navigation', () => ({
  useParams: () => ({clientId: 'w1'}),
  useRouter: () => ({replace: mockReplace, push: jest.fn()}),
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    getUserCoinsOptions: () => [
      {label: 'Bitcoin', value: 'BTC', options: {title: 'Bitcoin'}},
    ],
  }),
);
jest.mock('dok-wallet-blockchain-networks/service/dokApi', () => ({
  addOTC: jest.fn(async () => ({status: 200})),
}));
jest.mock('whitelabel/whiteLabelInfo', () => ({
  getAppIcon: () => '',
  getAppIconDark: () => '',
}));
jest.mock('theme/ThemeContext', () => ({
  ThemeContext: require('react').createContext({themeType: 'light'}),
}));
jest.mock('components/GoBackButton', () => () => null);
jest.mock('components/SelectInputExchange', () => {
  const Select = ({onValueChange, listData}) => (
    <button
      onClick={() => {
        const {value} = listData.at(mockPick);
        onValueChange({target: {value}});
      }}>
      select
    </button>
  );
  return Select;
});

const submit = async () => {
  const {container} = render(<OTC2Screen />);
  const click = element => act(async () => fireEvent.click(element));
  for (const button of container.querySelectorAll('button')) {
    if (button.textContent === 'select') {
      await click(button);
    }
  }
  for (const input of container.querySelectorAll('input[type=checkbox]')) {
    if (!input.checked) {
      await click(input);
    }
  }
  const [last] = [...container.querySelectorAll('button')].slice(-1);
  expect(last.disabled).toBe(false);
  await click(last);
};

beforeEach(() => {
  addOTC.mockClear();
  mockReplace.mockClear();
  mockState = {extraData: extraDataSlice.getInitialState()};
});

it('sends nothing without the personal data', async () => {
  await submit();
  expect(addOTC).not.toHaveBeenCalled();
  expect(mockReplace).toHaveBeenCalledWith('/contact-us/otc');
});

it('sends the request with it', async () => {
  mockState = {
    extraData: extraDataSlice.reducer(
      undefined,
      setOTCData({fullname: 'A B', email: 'a@b.test'}),
    ),
  };
  await submit();
  expect(addOTC).toHaveBeenCalledWith(
    expect.objectContaining({fullName: 'A B', email: 'a@b.test'}),
  );
});

describe('a coin the wallet does not have', () => {
  beforeEach(() => {
    mockPick = -1;
    mockState = {
      extraData: extraDataSlice.reducer(undefined, setOTCData({email: 'a@b'})),
    };
  });
  afterEach(() => {
    mockPick = 0;
  });

  it('is never sent with an empty field, which the server refuses', async () => {
    await submit();
    const {chain, asset, walletAddress} = addOTC.mock.calls[0][0];
    expect([chain, asset, walletAddress]).toEqual([
      'Other',
      'Other',
      'Not given',
    ]);
  });

  it('does not hide why the server refused the request', async () => {
    const error = jest.spyOn(toast, 'error');
    addOTC.mockResolvedValueOnce({status: 400, error: 'chain is required'});
    await submit();
    expect(error).toHaveBeenCalledWith('chain is required');
  });
});

it('names the provider and links its terms and risk pages', () => {
  const {container} = render(<OTC2Screen />);
  expect(container.textContent).toContain(
    'This service is provided by kimelexchange.com.',
  );
  expect([...container.querySelectorAll('a')].map(({href}) => href)).toEqual([
    'https://www.kimelexchange.com/terms',
    'https://www.kimelexchange.com/risk-disclosure',
  ]);
});
