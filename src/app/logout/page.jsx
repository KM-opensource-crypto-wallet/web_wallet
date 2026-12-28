'use client';
import {useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {useDispatch, useSelector} from 'react-redux';
import {getHasAccount} from 'dok-wallet-blockchain-networks/redux/auth/authSelectors';
import {logOutAllTabs} from 'security/logOut';
import {captureError} from 'services/logger';
import Loading from 'components/Loading';

// "Logout" opened in a new tab, or its address typed in: the same as the entry
// of the sidebar, which never comes here.
const LogOut = () => {
  const dispatch = useDispatch();
  const router = useRouter();
  const hasAccount = useSelector(getHasAccount);

  useEffect(() => {
    (async () => {
      await dispatch(logOutAllTabs());
      router.replace(hasAccount ? '/auth/login' : '/');
    })().catch(error =>
      captureError(error, {tags: {area: 'auth', op: 'logout_page'}}),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <Loading />;
};

export default LogOut;
