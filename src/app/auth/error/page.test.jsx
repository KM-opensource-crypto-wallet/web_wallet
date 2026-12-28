/**
 * @jest-environment jsdom
 *
 * The page after a failed sign-in with Google shows our own words, never the
 * text of its address, and leads back to a page of this wallet only.
 *
 *   npx jest src/app/auth/error/page.test.jsx
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import ErrorPage from './page';

const mockRouter = {push: jest.fn(), replace: jest.fn()};
let mockQuery;
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(mockQuery),
}));

let mockHasAccount;
jest.mock('react-redux', () => ({useSelector: selector => selector()}));
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSelectors', () => ({
  getHasAccount: () => mockHasAccount,
}));

beforeEach(() => {
  mockHasAccount = true;
  jest.clearAllMocks();
  sessionStorage.setItem('backup_pending', 'true');
});

it.each([
  // The code of a cancel at Google.
  ['Callback', /was cancelled or could not be finished/],
  ['OAuthCallback', /was cancelled or could not be finished/],
  ['AccessDenied', /did not allow this sign-in/],
  ['Your wallet is blocked, call 555', /There was a problem signing in/],
  ['constructor', /There was a problem signing in/],
])('explains %s in our own words', (error, text) => {
  mockQuery = {error, callbackUrl: `${window.location.origin}/settings?a=1`};
  render(<ErrorPage />);
  expect(screen.getByText(text)).toBeTruthy();
  expect(document.body.textContent).not.toContain(error);
  // The backup that asked for the sign-in does not start by itself later.
  expect(sessionStorage.getItem('backup_pending')).toBeNull();
  fireEvent.click(screen.getByText('Go Back'));
  expect(mockRouter.push).toHaveBeenCalledWith('/settings?a=1');
});

it.each(['https://evil.example/x', '//evil.example', 'javascript:alert(1)'])(
  'never leads to %s',
  callbackUrl => {
    mockQuery = {error: 'OAuthCallback', callbackUrl};
    render(<ErrorPage />);
    fireEvent.click(screen.getByText('Go Back'));
    expect(mockRouter.push).toHaveBeenCalledWith('/auth/login');
  },
);

it('goes on without an error', () => {
  mockQuery = {};
  render(<ErrorPage />);
  expect(mockRouter.replace).toHaveBeenCalledWith('/auth/login');
});

it('leads to the start page without an account', () => {
  mockHasAccount = false;
  const callbackUrl = `${window.location.origin}/auth/create-wallet`;
  mockQuery = {callbackUrl};
  render(<ErrorPage />);
  expect(mockRouter.replace).toHaveBeenCalledWith('/');
  mockQuery = {error: 'Callback', callbackUrl};
  render(<ErrorPage />);
  fireEvent.click(screen.getByText('Go Back'));
  expect(mockRouter.push).toHaveBeenCalledWith('/');
});
