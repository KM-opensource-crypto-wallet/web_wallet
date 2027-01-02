// The wallets and their keys are in IndexedDB, which a browser may empty when
// the disk is full, unless the site has lasting storage. Firefox asks the user
// about it, so it is asked for at most once a month, and no longer once it was
// given.
const ASKED_KEY = 'lasting_storage_asked';
const ASK_AGAIN_MS = 30 * 24 * 60 * 60 * 1000;

/** Nothing may wait for this: the answer can depend on the user. */
export const askForLastingStorage = async () => {
  try {
    const {storage} = navigator;
    if (!storage?.persist || (await storage.persisted?.())) {
      return;
    }
    const askedAt = Number(localStorage.getItem(ASKED_KEY)) || 0;
    if (Date.now() - askedAt < ASK_AGAIN_MS) {
      return;
    }
    localStorage.setItem(ASKED_KEY, String(Date.now()));
    await storage.persist();
  } catch (e) {
    // Not every browser has or allows it: everything works as before.
  }
};
