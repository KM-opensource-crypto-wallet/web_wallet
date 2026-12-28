/**
 * @jest-environment jsdom
 *
 * A sale names and pays with the token that was picked, not with another one
 * that only has the same symbol.
 *
 *   npx jest "src/app/wallet/\[clientId\]/sell-crypto"
 */
import React from 'react';
import {act, fireEvent, render} from '@testing-library/react';
import {
  fetchSellCryptoQuote,
  fetchSellCryptoUrl,
  setRequestDetails,
} from 'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSlice';
import SellCrypto from './page';

const mockUsdc = (contractAddress, isInWallet) => ({
  symbol: 'USDC',
  chain_name: 'polygon',
  address: '0xme',
  contractAddress,
  isInWallet,
});
const mockWallet = {
  clientId: 'w1',
  coins: [mockUsdc('0xold', false), mockUsdc('0xnew', true)],
};
const mockPayloads = {url: 'https://sell.test/?requestId=r1'};
const mockDispatch = jest.fn(async ({type}) => ({payload: mockPayloads[type]}));
jest.mock('react-redux', () => ({
  shallowEqual: jest.fn(),
  useDispatch: () => mockDispatch,
  useSelector: selector => selector(),
}));
jest.mock('next/navigation', () => ({
  useParams: () => ({clientId: 'w1'}),
  useRouter: () => ({push: jest.fn()}),
}));
jest.mock('next/image', () => () => null);
jest.mock('react-toastify', () => ({toast: {error: jest.fn()}}));
jest.mock('assets/images/icons', () => ({default: {}}));
jest.mock('src/components/ModalAddCoins', () => () => null);
jest.mock('src/components/ModalLoad', () => () => null);
jest.mock('src/components/Loading', () => () => null);
jest.mock('src/components/SelectInput', () => () => null);
jest.mock('src/components/SelectInputExchange', () => {
  const Select = ({onValueChange, listData}) =>
    listData.map(({value}) => (
      <button key={value} onClick={() => onValueChange({target: {value}})}>
        {value}
      </button>
    ));
  return Select;
});
jest.mock('src/utils/common', () => ({
  isHttpsLink: () => true,
  popupCenter: jest.fn(),
}));
jest.mock('src/utils/validationSchema', () => ({
  sellCryptoValidation: undefined,
}));
jest.mock('utils/copyToClipboard', () => ({copyToClipboard: jest.fn()}));
jest.mock('dok-wallet-blockchain-networks/helper', () => ({
  validateNumber: value => value,
  validateNumberInInput: value => value,
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/wallets/walletsSelector',
  () => ({
    getUserCoinsOptions: () => [
      {value: 'polygon_USDC', options: mockUsdc('0xnew')},
    ],
    selectCurrentWalletClientId: () => 'w1',
    selectVisibleWallets: () => [mockWallet],
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSelectors',
  () => ({
    getSellCryptoLoading: () => false,
    getSellCryptoOffersNote: () => '',
    getSellCryptoProviders: () => [{provider_name: 'paybis', title: 'Paybis'}],
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/sellCrypto/sellCryptoSlice',
  () => ({
    clearSellCryptoOffers: jest.fn(() => ({type: 'clear'})),
    endDetailsLookup: jest.fn(),
    fetchSellCryptoQuote: jest.fn(() => ({type: 'quote'})),
    fetchSellCryptoUrl: jest.fn(() => ({type: 'url'})),
    setRequestDetails: jest.fn(() => ({type: 'details'})),
  }),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/currentTransfer/currentTransferSlice',
  () => ({}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({}),
);

it('is made for the picked token', async () => {
  const {getByText} = render(<SellCrypto />);
  await act(async () => fireEvent.click(getByText('polygon_USDC')));
  expect(fetchSellCryptoQuote.mock.calls[0][0]).toMatchObject({
    contractAddress: '0xnew',
  });
  await act(async () => fireEvent.click(getByText('Paybis')));
  expect(fetchSellCryptoUrl.mock.calls[0][0]).toMatchObject({
    selectedCoin: {contractAddress: '0xnew'},
  });
  expect(setRequestDetails).toHaveBeenCalledWith(
    expect.objectContaining({
      requestId: 'r1',
      selectedFromAsset: mockWallet.coins[1],
      selectedFromWallet: mockWallet,
    }),
  );
});
