import {
  INSCRIPTIONS_NOTICE,
  showsInscriptionsNotice,
} from 'dok-wallet-blockchain-networks/helper/inscriptionsNotice';
import s from './InscriptionsNotice.module.css';

// Bitcoin receive and send screens: the wallet does not track inscriptions
// or runes.
const InscriptionsNotice = ({chainName, isReceive = false}) =>
  showsInscriptionsNotice(chainName, {isReceive}) ? (
    <div className={s.container}>
      <p className={s.text}>{INSCRIPTIONS_NOTICE}</p>
    </div>
  ) : null;

export default InscriptionsNotice;
