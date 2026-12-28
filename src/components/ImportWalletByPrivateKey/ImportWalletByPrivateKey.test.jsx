/**
 * @jest-environment jsdom
 *
 * Importing a wallet by its private key: the network the user chose is part of
 * the check, and a key that does not fit it gets the reason.
 *
 *   npx jest src/components/ImportWalletByPrivateKey
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {getChain} from 'dok-wallet-blockchain-networks/cryptoChain';
import {setPrivateKey} from 'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice';
import ImportWalletByPrivateKey from '.';

const mockPush = jest.fn();
jest.mock('react-redux', () => ({useDispatch: () => jest.fn()}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({push: mockPush}),
  usePathname: () => '/wallets/import',
  useSearchParams: () => null,
}));
jest.mock('dok-wallet-blockchain-networks/cryptoChain', () => ({
  getChain: jest.fn(),
}));
jest.mock('dok-wallet-blockchain-networks/helper', () => ({
  PrivateKeyList: [{label: 'Bitcoin', value: 'bitcoin'}],
}));
jest.mock(
  'dok-wallet-blockchain-networks/redux/extraData/extraDataSlice',
  () => ({
    setChainName: jest.fn(),
    setPhrase: jest.fn(),
    setPrivateKey: jest.fn(),
  }),
);
jest.mock(
  '../GoBackButton',
  () =>
    function GoBackButton() {
      return null;
    },
);
jest.mock('../SelectInput', () => {
  const SelectInput = ({onValueChange}) => (
    <button onClick={() => onValueChange('bitcoin')}>choose</button>
  );
  return SelectInput;
});

const importKey = async (chain, key = '5Kkey') => {
  getChain.mockReturnValue(chain);
  render(<ImportWalletByPrivateKey />);
  fireEvent.click(screen.getByText('choose'));
  fireEvent.change(screen.getByRole('textbox'), {target: {value: key}});
  await act(async () => {
    fireEvent.click(screen.getByRole('button', {name: 'Import'}));
  });
};

beforeEach(() => mockPush.mockClear());

it('asks for the chosen network and shows why the key does not fit', async () => {
  const chain = {
    isValidPrivateKey: jest.fn(() => false),
    getPrivateKeyProblem: jest.fn(() => 'Choose Bitcoin Legacy.'),
  };
  await importKey(chain);
  const asked = {privateKey: '5Kkey', chain_name: 'bitcoin'};
  expect(chain.isValidPrivateKey).toHaveBeenCalledWith(asked);
  expect(chain.getPrivateKeyProblem).toHaveBeenCalledWith(asked);
  expect(screen.getByText('Choose Bitcoin Legacy.')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});

it('says "Invalid privateKey" on a network without such a reason', async () => {
  await importKey({isValidPrivateKey: async () => false});
  expect(screen.getByText('Invalid privateKey')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});

it('goes on with a right key', async () => {
  await importKey({isValidPrivateKey: () => true});
  expect(mockPush).toHaveBeenCalledWith('/wallets/create-wallet?import=1');
});

it('takes a key that was copied with a space or a line break', async () => {
  const chain = {
    isValidPrivateKey: jest.fn(({privateKey}) => privateKey === '5Kkey'),
  };
  await importKey(chain, ' 5Kkey \n');
  expect(setPrivateKey).toHaveBeenLastCalledWith('5Kkey');
  expect(mockPush).toHaveBeenCalledTimes(1);
});
