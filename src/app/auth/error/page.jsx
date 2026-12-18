'use client';

import {useEffect, Suspense} from 'react';
import {useSearchParams, useRouter} from 'next/navigation';
import styles from './Error.module.css';
import {sameOriginUrl} from 'utils/postUnlockRoute';

function SignInContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const error = searchParams.get('error');
  const callbackUrl = searchParams.get('callbackUrl');

  // Only a page of this wallet: anything that resolves elsewhere (another
  // host, `//host`, `/\\host`, `javascript:`) goes to the login page.
  const getRedirectPath = () => {
    const url = sameOriginUrl(callbackUrl);
    return url ? `${url.pathname}${url.search}` : '/auth/login';
  };

  const redirectPath = getRedirectPath();

  useEffect(() => {
    if (!error) {
      // If no error, redirect to the callbackUrl or login
      router.replace(redirectPath);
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
          {error === 'Callback'
            ? 'There was a problem signing in with Google. Please try again.'
            : error || 'An error occurred during sign-in.'}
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
