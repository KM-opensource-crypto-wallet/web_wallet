/**
 * Every page of the web wallet waits for the settings of the brand. A lost
 * answer must not blank the wallet.
 *
 *   npx jest src/app/layout.test.jsx
 */
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {getWhiteLabelInfo} from 'dok-wallet-blockchain-networks/service/dokApi';
import RootLayout from './layout';

let mockHost;
jest.mock('dok-wallet-blockchain-networks/service/dokApi', () => ({
  getWhiteLabelInfo: jest.fn(),
}));
jest.mock('next/headers', () => ({
  headers: async () => new Map([['host', mockHost]]),
}));
jest.mock('next-intl', () => ({
  NextIntlClientProvider: ({children}) => children,
}));
jest.mock('next-intl/server', () => ({getMessages: async () => ({})}));
jest.mock('utils/updateLocale', () => ({isLocaleSet: async () => false}));
jest.mock('services/logger', () => ({
  captureError: jest.fn(),
  setWhiteLabelContext: jest.fn(),
}));
jest.mock('whitelabel/serverWhiteLabel', () => ({
  rememberWhiteLabelForHost: jest.fn(),
}));
jest.mock(
  'theme/ThemeContext',
  () =>
    ({children}) =>
      children,
);
jest.mock(
  '../redux/StateProvider',
  () =>
    ({children}) =>
      children,
);
jest.mock(
  'components/AuthProvider',
  () =>
    ({children}) =>
      children,
);
jest.mock(
  'components/AppRouting',
  () =>
    ({children}) =>
      children,
);

const answer = () =>
  getWhiteLabelInfo.mockResolvedValueOnce({data: {name: 'Brand'}});
const lose = () => getWhiteLabelInfo.mockRejectedValueOnce(new Error('lost'));
const load = async host => {
  mockHost = host;
  return renderToStaticMarkup(await RootLayout({children: 'the wallet'}));
};

beforeEach(() => getWhiteLabelInfo.mockReset());

it('is not blank when the first answer is lost', async () => {
  lose();
  answer();
  expect(await load('one.example')).toContain('the wallet');
});

it('is not blank when the server fails later', async () => {
  answer();
  await load('two.example');
  lose();
  lose();
  expect(await load('two.example')).toContain('the wallet');
});

it('has a way to try again when there was never an answer', async () => {
  lose();
  lose();
  const page = await load('three.example');
  expect(page).not.toContain('the wallet');
  expect(page).toContain('Try again');
});
