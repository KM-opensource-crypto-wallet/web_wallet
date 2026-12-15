import React, {useState} from 'react';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import GppMaybeIcon from '@mui/icons-material/GppMaybe';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import {copyToClipboard} from 'utils/copyToClipboard';
import s from './WalletConnectRequest.module.css';

// The label, and the value under it. Addresses are shown in full (the screen
// is where they are checked) and copy on click, like tokens and the signing
// wallet. An approval amount the user may change (`edit: 'approval'`) opens
// the editor on click instead, and is tagged Edited once changed.
const Row = ({row, site, onEditApproval}) => {
  const editable =
    row.edit === 'approval' && typeof onEditApproval === 'function';
  const copyable = !editable && !!row.copy && row.kind !== 'site';
  const shown = row.kind === 'address' ? row.copy : row.value;
  let value;
  if (row.kind === 'site') {
    // `host` and `status` come from the view model: the origin Verify
    // reported, else the URL's host as a browser reads it. Shown in full;
    // anything Verify did not confirm says so.
    const risky = row.status === 'mismatch' || row.status === 'scam';
    value = (
      <div className={s.startWrap}>
        {!!site?.icon && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={site.icon} alt='' className={s.smallIcon} />
        )}
        <div className={s.column}>
          <span className={s.value}>{row.value}</span>
          {!!row.host && <span className={s.sub}>{row.host}</span>}
        </div>
        {risky ? (
          <GppMaybeIcon sx={{fontSize: 18}} className={s.danger} />
        ) : (
          row.status === 'verified' && (
            <VerifiedUserIcon sx={{fontSize: 18}} className={s.verified} />
          )
        )}
        {row.status !== 'verified' && (
          <span className={s.tag}>{'Not verified'}</span>
        )}
      </div>
    );
  } else {
    value = (
      <div className={s.startWrap}>
        {row.kind === 'token' && !!row.icon && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={row.icon} alt='' className={s.smallIcon} />
        )}
        <span className={`${s.value} ${row.danger ? s.danger : ''}`}>
          {shown}
        </span>
        {row.kind === 'token' && !row.verified && (
          <span className={s.tag}>{'Unverified'}</span>
        )}
        {editable && row.edited && (
          <span className={s.editedTag}>{'Edited'}</span>
        )}
        {editable && (
          <span className={s.editLink}>
            <EditOutlinedIcon sx={{fontSize: 16}} />
            {'Edit'}
          </span>
        )}
        {copyable && (
          <ContentCopyIcon sx={{fontSize: 14}} className={s.copyIcon} />
        )}
      </div>
    );
  }
  if (editable) {
    return (
      <button
        type='button'
        className={s.stackedRow}
        title='Edit approval amount'
        onClick={onEditApproval}>
        <span className={s.label}>{row.label}</span>
        {value}
      </button>
    );
  }
  if (!copyable) {
    return (
      <div className={s.stackedRow}>
        <span className={s.label}>{row.label}</span>
        {value}
      </div>
    );
  }
  return (
    <button
      type='button'
      className={s.stackedRow}
      onClick={() => copyToClipboard(String(row.copy), 'Copied to clipboard')}>
      <span className={s.label}>{row.label}</span>
      {value}
    </button>
  );
};

/**
 * The request's details: `details.first` always, `details.more` behind Show
 * more. `site`: {icon} of the requesting site. `title` names the card
 * (default "Details"). `onEditApproval` opens the approval amount editor.
 */
const DetailsCard = ({details, site, title = 'Details', onEditApproval}) => {
  const [expanded, setExpanded] = useState(false);
  const first = details?.first || [];
  const more = details?.more || [];
  const rows = expanded ? [...first, ...more] : first;
  return (
    <>
      <p className={s.section}>{title}</p>
      <div className={s.card}>
        {rows.map((row, index) => (
          <Row
            key={`${row.key}-${index}`}
            row={row}
            site={site}
            onEditApproval={onEditApproval}
          />
        ))}
        {more.length > 0 && (
          <>
            <div className={s.divider} />
            <button
              type='button'
              className={s.centerLink}
              onClick={() => setExpanded(value => !value)}>
              {expanded ? 'Show less' : 'Show more'}
              {expanded ? (
                <ExpandLessIcon sx={{fontSize: 18}} />
              ) : (
                <ExpandMoreIcon sx={{fontSize: 18}} />
              )}
            </button>
          </>
        )}
      </div>
    </>
  );
};

export default DetailsCard;
