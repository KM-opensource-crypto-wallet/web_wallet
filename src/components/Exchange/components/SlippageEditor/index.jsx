'use client';

import React, {useCallback, useEffect, useState} from 'react';
import EditIcon from '@mui/icons-material/Edit';
import {validateNumberInInput} from 'dok-wallet-blockchain-networks/helper';
import {
  getHighSlippageNote,
  getSlippageProblem,
} from 'dok-wallet-blockchain-networks/helper/slippage';
import s from './SlippageEditor.module.css';

// Inline slippage row. Edits happen in local draft state so the field can
// be cleared while typing (an empty redux value used to snap back to the
// backend default instantly). The new value is committed once, on blur —
// no double refetch. A value that is not allowed leaves the field open.
// `onDraftChange` tells the page what the open field holds (null: closed),
// because the order must not go out with the old value meanwhile.
const SlippageEditor = ({
  slippage,
  backendSlippage,
  onCommit,
  onDraftChange,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    onDraftChange?.(isEditing ? draft : null);
  }, [isEditing, draft, onDraftChange]);
  useEffect(() => () => onDraftChange?.(null), [onDraftChange]);

  const displayValue = slippage || backendSlippage;

  const startEditing = useCallback(() => {
    setDraft(`${displayValue ?? ''}`);
    setIsEditing(true);
  }, [displayValue]);

  const onChangeDraft = useCallback(event => {
    setDraft(validateNumberInInput(event.target.value, 2));
  }, []);

  const finishEditing = useCallback(() => {
    if (getSlippageProblem(draft)) {
      return;
    }
    setIsEditing(false);
    // Empty draft means "back to the provider default".
    if (draft !== `${slippage ?? ''}`) {
      onCommit?.(draft);
    }
  }, [draft, slippage, onCommit]);

  const note =
    (isEditing && getSlippageProblem(draft)) ||
    getHighSlippageNote(displayValue);

  return (
    <>
      <div className={s.row}>
        <p className={s.label}>Slippage tolerance</p>
        {isEditing ? (
          <div className={s.valueRow}>
            <input
              className={s.input}
              inputMode='decimal'
              autoFocus={true}
              value={draft}
              onChange={onChangeDraft}
              onBlur={finishEditing}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.currentTarget.blur();
                }
              }}
              placeholder={`${backendSlippage ?? ''}`}
            />
            <p className={s.value}>%</p>
          </div>
        ) : (
          <button
            type='button'
            className={s.valueButton}
            onClick={startEditing}
            aria-label='Edit slippage tolerance'>
            <p className={s.value}>
              {displayValue ? `${displayValue}%` : 'Default'}
            </p>
            <EditIcon
              sx={{fontSize: 14, color: 'var(--gray)', marginLeft: '6px'}}
            />
          </button>
        )}
      </div>
      {!!note && <p className={s.note}>{note}</p>}
    </>
  );
};

export default SlippageEditor;
