/**
 * @jest-environment jsdom
 *
 * "Logout" opened in a new tab locks every tab before it goes on.
 *
 *   npx jest src/app/logout/page.test.jsx
 */
import React from 'react';
import {act, render} from '@testing-library/react';
import LogOut from './page';

let mockHasAccount;
let mockFinish;
const mockReplace = jest.fn();
jest.mock('react-redux', () => ({
  useDispatch: () => action => action,
  useSelector: selector => selector(),
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({replace: mockReplace}),
}));
jest.mock('dok-wallet-blockchain-networks/redux/auth/authSelectors', () => ({
  getHasAccount: () => mockHasAccount,
}));
jest.mock('security/logOut', () => ({
  logOutAllTabs: () =>
    new Promise(resolve => {
      mockFinish = resolve;
    }),
}));
jest.mock('components/Loading', () => () => null);

it.each([
  [true, '/auth/login'],
  [false, '/'],
])('with an account: %s, then opens %s', async (hasAccount, page) => {
  mockReplace.mockClear();
  mockHasAccount = hasAccount;
  await act(async () => render(<LogOut />));
  expect(mockReplace).not.toHaveBeenCalled();
  await act(async () => mockFinish());
  expect(mockReplace).toHaveBeenCalledWith(page);
});
