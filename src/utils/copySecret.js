/*
 * Copying a private key. The key is removed from the clipboard again after a
 * short time, so it does not stay there for every later paste.
 *
 * A page cannot read the clipboard without asking the user for permission,
 * so it cannot check what the clipboard holds. The clipboard is therefore
 * emptied, unless the user copied or cut something else on this page in the
 * meantime. Browsers only let a page write to the clipboard while it has
 * focus (some only right after a click or key press), so a key that expires
 * while the page is in the background is removed when the user returns.
 */
const SECRET_CLIPBOARD_SECONDS = 60;

/** For the message after copySecret: a page that is closed clears nothing. */
export const SECRET_COPIED_NOTE = `Keep this page open: the clipboard is cleared after ${SECRET_CLIPBOARD_SECONDS} seconds.`;

/** What a page says when copySecret resolved false for a key it has. */
export const SECRET_NOT_COPIED_TOAST = {
  type: 'errorToast',
  title: 'Private key not copied',
  message:
    'Your browser did not allow it. Allow this site to use the clipboard, then try again.',
};

const RETRY_EVENTS = ['focus', 'pointerdown', 'keydown'];
const CANCEL_EVENTS = ['copy', 'cut'];

// The one copied key that is waiting to be removed: {expiresAt, timer}.
let pending = null;

const stopWaiting = () => {
  if (!pending) {
    return;
  }
  clearTimeout(pending.timer);
  pending = null;
  RETRY_EVENTS.forEach(name =>
    window.removeEventListener(name, removeExpiredSecret, true),
  );
  CANCEL_EVENTS.forEach(name =>
    document.removeEventListener(name, stopWaiting, true),
  );
};

async function removeExpiredSecret() {
  if (!pending || Date.now() < pending.expiresAt) {
    return;
  }
  try {
    await navigator.clipboard.writeText('');
    stopWaiting();
  } catch (e) {
    // Not allowed right now (no focus, or no click yet): the listeners
    // registered by copySecret try again.
  }
}

/** Something else was copied through the app: nothing is left to remove. */
export const forgetCopiedSecret = () => stopWaiting();

/**
 * Copies a secret and schedules its removal. Resolves false (and copies
 * nothing) when there is no secret or the browser refused the copy.
 */
export const copySecret = async secret => {
  if (typeof secret !== 'string' || !secret) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(secret);
  } catch (e) {
    return false;
  }
  stopWaiting();
  const lifetime = SECRET_CLIPBOARD_SECONDS * 1000;
  pending = {
    expiresAt: Date.now() + lifetime,
    timer: setTimeout(removeExpiredSecret, lifetime),
  };
  RETRY_EVENTS.forEach(name =>
    window.addEventListener(name, removeExpiredSecret, true),
  );
  CANCEL_EVENTS.forEach(name =>
    document.addEventListener(name, stopWaiting, true),
  );
  return true;
};
