/**
 * @jest-environment jsdom
 *
 * A brand without a mail address or a Telegram account shows no button that
 * does nothing, on the contact page and on the page of a blocked app.
 *
 *   npx jest src/app/contact-us/contactWays.test.jsx
 */
import React from 'react';
import {render, screen} from '@testing-library/react';
import DisabledView from 'components/DisabledView';
import ContactUs from './page';

let mockMail;
let mockTelegram;
jest.mock('react-redux', () => ({useSelector: selector => selector()}));
jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('next/image', () => () => null);
jest.mock('whitelabel/whiteLabelInfo', () => ({
  getAppAssets: () => ({}),
  getContactUsEmail: () => mockMail,
  getShownOTC: () => false,
}));
jest.mock('utils/contactSupport', () => ({
  getSupportTelegramUrl: () => mockTelegram,
  openSupportEmail: jest.fn(),
  openSupportTelegram: jest.fn(),
}));
jest.mock('utils/copyToClipboard', () => ({copyToClipboard: jest.fn()}));
jest.mock('services/logger', () => ({getSupportId: () => 'abc'}));
jest.mock('theme/ThemeContext', () => ({
  ThemeContext: jest.requireActual('react').createContext({}),
}));
jest.mock('data/currency', () => ({currencySymbol: {}}));
jest.mock('data/cards', () => [{}, {}]);
jest.mock(
  'dok-wallet-blockchain-networks/redux/settings/settingsSelectors',
  () => ({getLocalCurrency: () => 'USD'}),
);
jest.mock(
  'dok-wallet-blockchain-networks/redux/cryptoProviders/cryptoProvidersSelectors',
  () => ({getDisableMessage: () => 'We are updating the app.'}),
);
jest.mock('components/WalletConnectItem', () => () => null);

const MAIL = 'support@example.com';
const TELEGRAM = 'https://t.me/example';
it.each([
  [MAIL, TELEGRAM, 2, true],
  [MAIL, undefined, 1, false],
  [undefined, TELEGRAM, 1, false],
  ['', '', 0, false],
])('mail %s, Telegram %s: %i ways', (mail, telegram, count, hasOr) => {
  mockMail = mail;
  mockTelegram = telegram;

  const page = render(<ContactUs />);
  expect(screen.queryAllByText(/^Contact via/)).toHaveLength(count);
  expect(!!screen.queryByText('OR')).toBe(hasOr);
  page.unmount();

  render(<DisabledView />);
  expect(screen.getByText('We are updating the app.')).toBeTruthy();
  expect(screen.queryAllByText(/^(Email|Telegram)$/)).toHaveLength(count);
  expect(!!screen.queryByText('or')).toBe(hasOr);
  expect(!!screen.queryByText(/Please contact us/)).toBe(count > 0);
});
