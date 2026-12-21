'use client';

import s from './ActiveLink.module.css';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {getActiveNavSegment} from 'utils/common';

const MODAL_PAGES = {
  '/reset-wallet': 'Reset Wallet',
};
// Logout deletes nothing, so it runs at once (Sidebar's onLogout).
const LOGOUT_HREF = '/logout';

function ActiveLink({children, href, setModal, setPage, onLogout}) {
  const path = usePathname();
  const pathname = getActiveNavSegment(path);
  // href may be wallet-scoped (/wallet/{id}/buy-crypto) - normalize it the
  // same way as pathname before comparing.
  const isActive = pathname === getActiveNavSegment(href);

  const style = {
    color: isActive ? 'var(--background)' : 'var(--gray)',
    fill: isActive ? 'var(--background)' : 'var(--gray)',
  };

  // Reset Wallet opens a modal and Logout logs out, instead of navigating.
  // Matching on the href (not the translated label) keeps that working in
  // every locale, and skipping prefetch avoids a 404 for the pseudo-route
  // `/reset-wallet`, which has no page of its own.
  const modalPage = MODAL_PAGES[href];
  const isLogout = href === LOGOUT_HREF;

  const handleClick = event => {
    if (isLogout) {
      event.preventDefault();
      onLogout?.();
    } else if (modalPage) {
      setPage(modalPage);
      setModal(true);
      event.preventDefault();
    }
  };

  return (
    <Link
      href={href}
      className={s.item}
      style={style}
      onClick={handleClick}
      prefetch={modalPage || isLogout ? false : undefined}>
      {children}
    </Link>
  );
}

export default ActiveLink;
