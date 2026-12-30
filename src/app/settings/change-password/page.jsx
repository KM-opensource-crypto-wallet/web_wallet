'use client';
import React, {useRef, useState, useCallback} from 'react';
import styles from './ChangePassword.module.css';
import {Formik} from 'formik';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import InputAdornment from '@mui/material/InputAdornment';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import Input from '@mui/material/Input';
import IconButton from '@mui/material/IconButton';
import {validationSchemaChangePassword} from 'utils/validationSchema';
import GoBackButton from 'components/GoBackButton';
import {useDispatch} from 'react-redux';
import * as vault from 'dok-wallet-blockchain-networks/security/vault';
import {VAULT_ERROR_CODES} from 'dok-wallet-blockchain-networks/security/errors';
import {captureError} from 'services/logger';
import {
  secretAccessWaitMessage,
  verifySecretAccessPassword,
} from 'security/secretAccess';
import {toast} from 'react-toastify';
import {useRouter} from 'next/navigation';
import {changePasswordSuccess} from 'dok-wallet-blockchain-networks/redux/auth/authSlice';
import {logOutAllTabs} from 'security/logOut';

const WRONG = 'You have entered an invalid password';

const ChangePassword = () => {
  const [hideCurrentPassword, setHideCurrentPassword] = useState(true);
  const [hideNewPassword, setHideNewPassword] = useState(true);
  const [hideConfirmPassword, setHideConfirmPassword] = useState(true);
  // What is wrong with the current password, or null.
  const [wrong, setWrong] = useState(null);
  const router = useRouter();

  const dispatch = useDispatch();
  // One password at a time; a state would only count after the next render.
  const isBusy = useRef(false);
  const newPasswordRef = useRef();
  const buttonRef = useRef();
  const confirmPasswordRef = useRef();

  const showNotUpdated = error => {
    captureError(error, {tags: {area: 'vault', op: 'change_password'}});
    toast.error('Password not updated: secure storage is unavailable.');
  };

  // Re-wraps the vault key under the new password; the current password is
  // enforced by the unwrap (previously a wrong one only set a flag — W3).
  const handleSubmit = async values => {
    if (isBusy.current) {
      return;
    }
    isBusy.current = true;
    // The same limit as in front of a payment: after 5 wrong passwords the
    // next try has to wait.
    const {ok, waitSeconds, error} = await verifySecretAccessPassword(
      values.currentPassword,
    );
    if (error) {
      isBusy.current = false;
      showNotUpdated(error);
      return;
    }
    if (!ok) {
      isBusy.current = false;
      setWrong(waitSeconds ? secretAccessWaitMessage(waitSeconds) : WRONG);
      return;
    }
    try {
      await vault.changePassword(values.currentPassword, values.newPassword);
    } catch (error) {
      isBusy.current = false;
      if (error?.code === VAULT_ERROR_CODES.INVALID_PASSWORD) {
        setWrong(WRONG);
        return;
      }
      showNotUpdated(error);
      return;
    }
    isBusy.current = false;
    setWrong(null);
    dispatch(changePasswordSuccess());
    // The message asks to log in again: the session really ends, here and in
    // every other open tab (as Log out does), before the login page shows.
    await dispatch(logOutAllTabs());
    toast.success('Password updated sucessfully. Please do login again');
    router.replace('/auth/login');
  };

  const onCurrentPasswordKeyDown = useCallback(e => {
    if (e.key === 'Tab') {
      e.preventDefault();
      newPasswordRef.current?.focus?.();
    }
  }, []);

  const onNewPasswordKeyDown = useCallback(e => {
    if (e.key === 'Tab') {
      e.preventDefault();
      confirmPasswordRef.current?.focus?.();
    }
  }, []);

  const onConfirmPasswordKeyDown = useCallback(e => {
    if (e.key === 'Tab') {
      e.preventDefault();
      buttonRef.current?.focus?.();
    }
  }, []);

  return (
    <div className={styles.container}>
      <GoBackButton />
      <Formik
        enableReinitialize={true}
        initialValues={{
          currentPassword: '',
          newPassword: '',
          retypePassword: '',
        }}
        validationSchema={validationSchemaChangePassword}
        onSubmit={handleSubmit}>
        {({
          handleChange,
          handleBlur,
          handleSubmit,
          values,
          errors,
          touched,
          isValid,
        }) => (
          <form className={styles.formInput} onSubmit={handleSubmit}>
            <div className={styles.inputsList}>
              <FormControl sx={{m: 1}} variant='standard'>
                <InputLabel
                  sx={{
                    color:
                      (errors.currentPassword && touched.currentPassword) ||
                      wrong
                        ? 'red'
                        : 'var(--borderActiveColor)',
                  }}
                  focused={false}>
                  Current Password
                </InputLabel>
                <Input
                  fullWidth
                  autoFocus={true}
                  id='currentPassword'
                  type={!hideCurrentPassword ? 'text' : 'password'}
                  name='currentPassword'
                  onChange={handleChange('currentPassword')}
                  onKeyDown={onCurrentPasswordKeyDown}
                  onBlur={() => {
                    setWrong(null);
                    handleBlur('currentPassword');
                  }}
                  value={values.currentPassword}
                  endAdornment={
                    <InputAdornment position='end'>
                      <IconButton
                        aria-label='toggle password visibility'
                        onClick={() =>
                          setHideCurrentPassword(!hideCurrentPassword)
                        }
                        edge='end'
                        sx={{
                          '&  .MuiSvgIcon-root': {
                            color: 'var(--borderActiveColor) ',
                          },
                        }}>
                        {!hideCurrentPassword ? (
                          <VisibilityOff />
                        ) : (
                          <Visibility />
                        )}
                      </IconButton>
                    </InputAdornment>
                  }
                  label='Current Password'
                  sx={{
                    '& .MuiOutlinedInput-notchedOutline': {
                      borderColor:
                        errors.currentPassword && touched.currentPassword
                          ? 'red'
                          : 'var(--sidebarIcon)',
                    },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                      borderColor:
                        errors.currentPassword && touched.currentPassword
                          ? 'red'
                          : 'var(--borderActiveColor)',
                    },
                    '& .MuiInputLabel-outlined': {
                      color:
                        errors.currentPassword && touched.currentPassword
                          ? 'red'
                          : 'var(--sidebarIcon)',
                    },
                  }}
                />
              </FormControl>
              {errors.currentPassword && touched.currentPassword && (
                <p className={styles.textConfirm}>{errors.currentPassword}</p>
              )}
              {!!wrong && <p className={styles.textWarning}>{`* ${wrong}`}</p>}
              <FormControl sx={{m: 1}} variant='standard'>
                <InputLabel
                  sx={{
                    color:
                      errors.newPassword && touched.newPassword
                        ? 'red'
                        : 'var(--borderActiveColor)',
                  }}
                  focused={false}>
                  New Password
                </InputLabel>
                <Input
                  inputRef={newPasswordRef}
                  onKeyDown={onNewPasswordKeyDown}
                  fullWidth
                  id='newPassword'
                  type={!hideNewPassword ? 'text' : 'password'}
                  name='newPassword'
                  onChange={handleChange('newPassword')}
                  onBlur={handleBlur('newPassword')}
                  value={values.newPassword}
                  endAdornment={
                    <InputAdornment position='end'>
                      <IconButton
                        aria-label='toggle password visibility'
                        onClick={() => setHideNewPassword(!hideNewPassword)}
                        edge='end'
                        sx={{
                          '&  .MuiSvgIcon-root': {
                            color: 'var(--borderActiveColor) ',
                          },
                        }}>
                        {!hideNewPassword ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  }
                  label='New Password'
                  sx={{
                    '& .MuiOutlinedInput-notchedOutline': {
                      borderColor:
                        errors.newPassword && touched.newPassword
                          ? 'red'
                          : 'var(--sidebarIcon)',
                    },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                      borderColor:
                        errors.newPassword && touched.newPassword
                          ? 'red'
                          : 'var(--borderActiveColor)',
                    },
                    '& .MuiInputLabel-outlined': {
                      color:
                        errors.newPassword && touched.newPassword
                          ? 'red'
                          : 'var(--sidebarIcon)',
                    },
                  }}
                />
              </FormControl>
              {errors.newPassword && touched.newPassword && (
                <p className={styles.textConfirm}>{errors.newPassword}</p>
              )}

              <FormControl sx={{m: 1}} variant='standard'>
                <InputLabel
                  sx={{
                    color:
                      errors.retypePassword && touched.retypePassword
                        ? 'red'
                        : 'var(--borderActiveColor)',
                  }}
                  focused={false}>
                  New Password
                </InputLabel>
                <Input
                  inputRef={confirmPasswordRef}
                  onKeyDown={onConfirmPasswordKeyDown}
                  fullWidth
                  id='retypePassword'
                  type={!hideConfirmPassword ? 'text' : 'password'}
                  name='retypePassword'
                  onChange={handleChange('retypePassword')}
                  onBlur={handleBlur('retypePassword')}
                  value={values.retypePassword}
                  endAdornment={
                    <InputAdornment position='end'>
                      <IconButton
                        aria-label='toggle password visibility'
                        onClick={() =>
                          setHideConfirmPassword(!hideConfirmPassword)
                        }
                        edge='end'
                        sx={{
                          '&  .MuiSvgIcon-root': {
                            color: 'var(--borderActiveColor) ',
                          },
                        }}>
                        {!hideConfirmPassword ? (
                          <VisibilityOff />
                        ) : (
                          <Visibility />
                        )}
                      </IconButton>
                    </InputAdornment>
                  }
                  label='New Password'
                  sx={{
                    '& .MuiOutlinedInput-notchedOutline': {
                      borderColor:
                        errors.retypePassword && touched.retypePassword
                          ? 'red'
                          : 'var(--sidebarIcon)',
                    },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                      borderColor:
                        errors.retypePassword && touched.retypePassword
                          ? 'red'
                          : 'var(--borderActiveColor)',
                    },
                    '& .MuiInputLabel-outlined': {
                      color:
                        errors.retypePassword && touched.retypePassword
                          ? 'red'
                          : 'var(--sidebarIcon)',
                    },
                  }}
                />
              </FormControl>
              {errors.retypePassword && touched.retypePassword && (
                <p className={styles.textConfirm}>{errors.retypePassword}</p>
              )}
            </div>

            <button
              ref={buttonRef}
              type='submit'
              disabled={isValid ? false : true}
              className={styles.button}
              style={{
                opacity: !isValid && 0.5,
              }}>
              Update password
            </button>
          </form>
        )}
      </Formik>
    </div>
  );
};

export default ChangePassword;
