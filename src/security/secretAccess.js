import * as vault from 'dok-wallet-blockchain-networks/security/vault';

/*
 * The password check in front of showing the seed phrase, copying a private
 * key, backing up and confirming a payment (same rule as the mobile app).
 *
 * After 5 wrong passwords in a row the next try has to wait, 30 seconds at
 * first, doubling up to 5 minutes. Nothing is deleted. The wait is measured
 * from page load (performance.now), so changing the device clock does not
 * shorten it; reloading the page ends it, but a reload locks the wallet and
 * goes through the sign-in page and its own attempt counter.
 */
export const SECRET_ACCESS_FREE_ATTEMPTS = 5;
const FIRST_WAIT_MS = 30 * 1000;
const MAX_WAIT_MS = 5 * 60 * 1000;

const monotonicNow = () =>
  typeof globalThis.performance?.now === 'function'
    ? globalThis.performance.now()
    : Date.now();

let failures = 0;
let blockedUntil = 0;

const reset = () => {
  failures = 0;
  blockedUntil = 0;
};

/** Seconds before the next password try is accepted (0: now). */
export const getSecretAccessWaitSeconds = () =>
  Math.max(0, Math.ceil((blockedUntil - monotonicNow()) / 1000));

/**
 * {ok: true} for the right password. Otherwise {ok: false, waitSeconds}:
 * waitSeconds > 0 means the password was not checked, or that this wrong
 * password started a wait. With `error` it could not be checked (storage
 * unavailable): that is no wrong password.
 */
export const verifySecretAccessPassword = async password => {
  const waiting = getSecretAccessWaitSeconds();
  if (waiting > 0) {
    return {ok: false, waitSeconds: waiting};
  }
  let ok;
  try {
    ok = await vault.verifyPassword(password);
  } catch (error) {
    return {ok: false, waitSeconds: 0, error};
  }
  if (ok) {
    reset();
    return {ok: true};
  }
  failures += 1;
  if (failures < SECRET_ACCESS_FREE_ATTEMPTS) {
    return {ok: false, waitSeconds: 0};
  }
  const delay = Math.min(
    FIRST_WAIT_MS * 2 ** (failures - SECRET_ACCESS_FREE_ATTEMPTS),
    MAX_WAIT_MS,
  );
  blockedUntil = monotonicNow() + delay;
  return {ok: false, waitSeconds: Math.ceil(delay / 1000)};
};

export const secretAccessWaitMessage = seconds =>
  `Too many wrong passwords. Try again in ${seconds} seconds.`;

/**
 * What to say about an answer of verifySecretAccessPassword that is not ok, or
 * null when the password was simply wrong.
 */
export const secretAccessMessage = ({waitSeconds, error}) => {
  if (error) {
    return 'Your password could not be checked. Please try again.';
  }
  return waitSeconds > 0 ? secretAccessWaitMessage(waitSeconds) : null;
};

// Test hook only.
export const __resetSecretAccessForTests = reset;
