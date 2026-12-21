/** @jest-environment jsdom */
/**
 * Sidebar links: Logout logs out at once (nothing is deleted, so there is
 * nothing to confirm); Reset Wallet still opens its modal.
 *
 *   npx jest src/components/ActiveLink
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import ActiveLink from './index';

jest.mock('next/navigation', () => ({
  usePathname: () => '/home',
}));

const renderLink = href => {
  const props = {
    setModal: jest.fn(),
    setPage: jest.fn(),
    onLogout: jest.fn(),
  };
  render(
    <ActiveLink href={href} {...props}>
      Link
    </ActiveLink>,
  );
  fireEvent.click(screen.getByText('Link'));
  return props;
};

describe('ActiveLink', () => {
  it('logs out without opening a modal', () => {
    const {onLogout, setModal} = renderLink('/logout');
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(setModal).not.toHaveBeenCalled();
  });

  it('still opens the Reset Wallet modal', () => {
    const {onLogout, setModal, setPage} = renderLink('/reset-wallet');
    expect(setPage).toHaveBeenCalledWith('Reset Wallet');
    expect(setModal).toHaveBeenCalledWith(true);
    expect(onLogout).not.toHaveBeenCalled();
  });
});
