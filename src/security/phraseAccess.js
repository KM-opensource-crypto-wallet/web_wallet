/*
 * The seed phrase pages ask for the password themselves, so a direct link or
 * the browser's back button never opens one without it. A page that just
 * checked the password (the Show seed phrase sign-in, or the phrase page
 * itself on the way to its confirmation page) hands over a short pass, so the
 * next page does not ask a second time. The pass is for one wallet, lives in
 * memory and is measured from page load (performance.now), like the wait in
 * secretAccess.
 */
const PASS_MS = 30 * 1000;

let pass = null;

const now = () => globalThis.performance?.now?.() ?? Date.now();

/** Call right after the password was checked, before opening the next page. */
export const allowPhraseAccess = clientId => {
  pass = clientId ? {clientId, until: now() + PASS_MS} : null;
};

export const hasPhraseAccess = clientId =>
  !!clientId && pass?.clientId === clientId && now() < pass.until;

/** Locking the wallet ends it. */
export const clearPhraseAccess = () => {
  pass = null;
};
