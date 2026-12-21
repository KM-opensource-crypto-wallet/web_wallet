'use client';
import React, {useState} from 'react';
import {useParams, useRouter} from 'next/navigation';
import ModalConfirmTransaction from 'components/ModalConfirmTransaction';
import {hasPhraseAccess} from 'security/phraseAccess';

/**
 * Asks for the password before anything of a seed phrase page is drawn (see
 * security/phraseAccess). Closing the question leaves the page.
 */
const PhraseGate = ({children}) => {
  const router = useRouter();
  const {clientId} = useParams();
  // The wallet it is open for: another wallet in the URL asks again.
  const [openFor, setOpenFor] = useState(() =>
    hasPhraseAccess(clientId) ? clientId : null,
  );

  if (clientId && openFor === clientId) {
    return children;
  }
  return (
    <ModalConfirmTransaction
      visible={true}
      hideModal={() => router.replace('/home')}
      onSuccess={() => setOpenFor(clientId)}
      title='Please enter your password to see your seed phrase'
    />
  );
};

export default PhraseGate;
