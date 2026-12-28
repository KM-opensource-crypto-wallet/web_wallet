/** @jest-environment jsdom */
/**
 * The window to connect to a site: only what works on a computer (pasting the
 * link), and a reason when it fails.
 *
 *   npx jest src/components/MadalWalletConnect
 */
import React from 'react';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {createWalletConnection} from 'dok-wallet-blockchain-networks/service/walletconnect';
import MadalWalletConnect from '.';

jest.mock('data/walletConnect', () => []);
jest.mock('@walletconnect/utils', () => ({
  parseUri: () => ({topic: 'topic', version: 2}),
}));
jest.mock('dok-wallet-blockchain-networks/service/walletconnect', () => ({
  createWalletConnection: jest.fn(),
  getConnectErrorMessage: error => `What to do about: ${error.message}`,
}));

const onClose = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  render(<MadalWalletConnect visible={true} onClose={onClose} />);
});
afterEach(() => {
  cleanup();
  console.error.mockRestore();
});
const connect = async () => {
  fireEvent.change(screen.getByRole('textbox'), {
    target: {value: ' wc:abc@2 '},
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', {name: 'Connect'}));
  });
};

it('offers no camera', () => {
  expect(screen.queryByText(/scan/i)).toBeNull();
  expect(screen.queryByText(/paste it here/)).not.toBeNull();
});

it('closes once it is connected', async () => {
  createWalletConnection.mockResolvedValue(undefined);
  await connect();
  expect(createWalletConnection).toHaveBeenCalledWith({uri: 'wc:abc@2'});
  expect(onClose).toHaveBeenCalledWith(false);
});

it('stays open and says what to do when it did not work', async () => {
  createWalletConnection.mockRejectedValue(new Error('Expired'));
  await connect();
  expect(onClose).not.toHaveBeenCalled();
  screen.getByText('Could not connect. What to do about: Expired');
});
