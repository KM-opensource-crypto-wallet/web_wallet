'use client';

import {useEffect, Suspense} from 'react';
import {useSearchParams, useRouter} from 'next/navigation';
import {useSelector} from 'react-redux';
import {getHasAccount} from 'dok-wallet-blockchain-networks/redux/auth/authSelectors';
import styles from './Error.module.css';
import {sameOriginUrl} from 'utils/postUnlockRoute';

// Our own words for the codes of the sign-in library. The code itself is never
// shown: it comes from the address, where anybody can write any text.
const NOT_FINISHED_TEXT =
  'The sign-in with Google was cancelled or could not be finished. Nothing was changed.';
const ERROR_TEXTS = new Map([
  // The code of a cancel at Google; the other one is an answer that could not
  // be read.
  ['Callback', NOT_FINISHED_TEXT],
  ['OAuthCallback', NOT_FINISHED_TEXT],
  [
    'AccessDenied',
    'Google did not allow this sign-in. Please try another Google account.',
  ],
]);
const DEFAULT_ERROR_TEXT =
  'There was a problem signing in with Google. Please try again.';

function SignInContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const error = searchParams.get('error');
  const callbackUrl = searchParams.get('callbackUrl');
  const hasAccount = useSelector(getHasAccount);

  // Only a page of this wallet: anything that resolves elsewhere (another
  // host, `//host`, `/\\host`, `javascript:`) goes to the login page.
  const getRedirectPath = () => {
    // This page is open to everybody, the others are not: a wallet made
    // without an account would be gone after a reload.
    if (!hasAccount) {
      return '/';
    }
    const url = sameOriginUrl(callbackUrl);
    return url ? `${url.pathname}${url.search}` : '/auth/login';
  };

  const redirectPath = getRedirectPath();

  useEffect(() => {
    if (!error) {
      // If no error, redirect to the callbackUrl or login
      router.replace(redirectPath);
    } else {
      // The backup that asked for this sign-in does not go on by itself later.
      sessionStorage.removeItem('backup_pending');
    }
  }, [error, router, redirectPath]);

  if (!error) {
    return (
      <div className={styles.redirectContainer}>
        <p>Redirecting...</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.icon}>⚠️</div>
        <h2 className={styles.title}>Sign-in Error</h2>
        <p className={styles.errorText}>
          {ERROR_TEXTS.get(error) ?? DEFAULT_ERROR_TEXT}
        </p>
        <button
          className={styles.button}
          onClick={() => router.push(redirectPath)}>
          Go Back
        </button>
      </div>
    </div>
  );
}

export default function CustomSignIn() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <SignInContent />
    </Suspense>
  );
}
