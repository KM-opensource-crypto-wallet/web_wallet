'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import {useSelector} from 'react-redux';
import {
  selectCurrentCoin,
  getCurrentWalletPhrase,
  selectCurrentWallet,
} from 'dok-wallet-blockchain-networks/redux/wallets/walletsSelector';
import {Grid2 as Grid, Typography, TextField} from '@mui/material';
import CopyIcon from '@mui/icons-material/FileCopyOutlined';
import s from './RecieveFunds.module.css';
import GoBackButton from 'components/GoBackButton';
import QRCode from 'react-qr-code';
import {copyToClipboard} from 'utils/copyToClipboard';
import LightningDropDown from 'src/components/LightningDropDown';
import InscriptionsNotice from 'src/components/InscriptionsNotice';
import {useHederaAccountId} from 'src/hooks/useHederaAccount';
import {getChain} from 'dok-wallet-blockchain-networks/cryptoChain';
import {
  getCustomRPCWithData,
  selectAllCustomRpc,
} from 'dok-wallet-blockchain-networks/redux/customRpc/customRpcSelectors';
import {showToast} from 'utils/toast';
import Loading from 'components/Loading';

// The kinds of address of a Lightning wallet and who makes them.
const LIGHTNING_ADDRESSES = {
  lightning_address: 'generateSparkAddress',
  btc_mainnet: 'generateInvoiceViaBitcoinAddress',
  invoice: 'generateInvoiceViaBolt11',
};
const COIN_ADDRESS = {kind: 'lightning_address', address: ''};
// Connecting to the Lightning network has no time limit of its own.
const ANSWER_MS = 30000;

// Read-only identifier with a copy button; used for the address and, on
// Hedera, the ledger account id.
const IdentifierRow = ({value, onCopy}) => (
  <Grid container spacing={1} alignItems='center'>
    <Grid size='grow'>
      <TextField
        value={value}
        className={s.address}
        fullWidth
        sx={{
          '& fieldset': {
            borderColor: 'var(--whiteOutline) !important',
          },
        }}
        slotProps={{
          input: {
            readOnly: true,
            style: {color: 'var(--sidebarIcon)'},
          },
        }}
      />
    </Grid>
    <Grid>
      <button className={s.copyButton} onClick={onCopy}>
        <CopyIcon />
        <span>Copy</span>
      </button>
    </Grid>
  </Grid>
);

const ReceiveFunds = () => {
  const currentCoin = useSelector(selectCurrentCoin);
  const currentPhrase = useSelector(getCurrentWalletPhrase);
  const isLightning = currentCoin?.chain_name === 'bitcoin_lightning';
  const isHedera = currentCoin?.chain_name === 'hedera';
  // The Hedera address is always the EVM address; the ledger account id
  // (`0.0.N`) is assigned by the first deposit and stored on the coin. A live
  // lookup covers a wallet funded since the last coin refresh.
  const hederaAccountId = useHederaAccountId({
    coin: currentCoin,
    phrase: currentPhrase,
  });
  // The note, the address and the code belong together, so they change
  // together, once the address is there. `askedKind` is still being loaded.
  const [shown, setShown] = useState(COIN_ADDRESS);
  const [askedKind, setAskedKind] = useState(null);
  const lastRequest = useRef(0);
  const waitTimer = useRef(null);
  const address = shown.address || currentCoin?.address || '';
  const currentWallet = useSelector(selectCurrentWallet);
  const allCustomRPC = useSelector(selectAllCustomRpc);
  useEffect(
    () => () => {
      // Another coin, or the page is left: an answer on its way is too late.
      lastRequest.current += 1;
      clearTimeout(waitTimer.current);
      setAskedKind(null);
      setShown(COIN_ADDRESS);
    },
    [currentCoin?._id, currentCoin?.address],
  );

  const onPressCopyAddress = useCallback(() => {
    copyToClipboard(address);
  }, [address]);

  const onPressCopyAccountId = useCallback(() => {
    copyToClipboard(hederaAccountId, 'Account ID copied');
  }, [hederaAccountId]);

  const chainName = currentCoin?.chain_name;
  const walletClientId = currentWallet?.clientId;
  const walletPhrase = currentWallet?.phrase;

  const hasCoinAddress = !!currentCoin?.address;
  const handleLightningDropDownChange = useCallback(
    async kind => {
      lastRequest.current += 1;
      const request = lastRequest.current;
      clearTimeout(waitTimer.current);
      if (kind === COIN_ADDRESS.kind && hasCoinAddress) {
        // Known already: it needs no connection.
        setAskedKind(null);
        setShown(COIN_ADDRESS);
        return;
      }
      setAskedKind(kind);
      let newAddress;
      try {
        const customRPC = getCustomRPCWithData(
          allCustomRPC,
          chainName,
          walletClientId,
        );
        const chain = getChain(chainName, walletPhrase, customRPC);
        const answer = await Promise.race([
          chain[LIGHTNING_ADDRESSES[kind]](currentPhrase),
          new Promise((_, reject) => {
            waitTimer.current = setTimeout(
              () => reject(new Error('No answer in time')),
              ANSWER_MS,
            );
          }),
        ]);
        newAddress = answer?.address;
      } catch (error) {
        console.error('Error in making a Lightning address', error);
      }
      if (request !== lastRequest.current) {
        return;
      }
      clearTimeout(waitTimer.current);
      setAskedKind(null);
      if (newAddress) {
        setShown({kind, address: newAddress});
      } else {
        showToast({
          type: 'errorToast',
          title: 'Address not loaded',
          message:
            'The address before it is shown again. Choose this kind once more to try again.',
        });
      }
    },
    [
      allCustomRPC,
      chainName,
      currentPhrase,
      hasCoinAddress,
      walletClientId,
      walletPhrase,
    ],
  );

  return (
    <div className={s.container}>
      <div className={s.goBack}>
        <GoBackButton />
      </div>
      <div style={{padding: 20}}>
        {shown.kind === 'btc_mainnet' && !askedKind && (
          <div className={s.bannerContainer}>
            <p className={s.bannerText}>
              Note: On-chain BTC deposits require 4 confirmations before the
              balance is available. You will need to manually claim the deposit
              once confirmed.
            </p>
          </div>
        )}
        <Typography variant='h5' className={s.title}>
          Receive funds by providing your address or QR code
        </Typography>
        <InscriptionsNotice chainName={chainName} isReceive />

        <LightningDropDown
          isLightning={isLightning}
          value={askedKind || shown.kind}
          handleLightningDropDownChange={handleLightningDropDownChange}
        />
        {askedKind ? (
          <Loading height={250} />
        ) : (
          <>
            <div className={s.qrContainer}>
              <QRCode
                value={`${currentCoin?.symbol}:${address}`}
                size={250}
                bgColor='var(--backgroundColor)'
                fgColor='var(--font)'

                // ref={qrCodeRef}
              />
            </div>
            <Typography variant='h6' className={s.addressTitle}>
              YOUR ADDRESS
            </Typography>
            <IdentifierRow value={address} onCopy={onPressCopyAddress} />
          </>
        )}
        {isHedera && (
          <>
            <Typography variant='h6' className={s.addressTitle}>
              ACCOUNT ID
            </Typography>
            {hederaAccountId ? (
              <IdentifierRow
                value={hederaAccountId}
                onCopy={onPressCopyAccountId}
              />
            ) : (
              <p className={s.hederaNote}>
                Assigned automatically after your first HBAR deposit. Anyone can
                send HBAR to the address above; the sender covers the one-time
                account creation fee.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ReceiveFunds;
