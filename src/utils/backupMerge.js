// Merges the wallets being backed up into the wallets already in the Drive
// backup. Every device and the web app of one brand share that backup, and
// each one names its first wallet "Main Wallet", so the name cannot tell two
// wallets apart: entries are the same wallet only when their client IDs match.
// An older entry that has no client ID is the same wallet only with the same
// name, chain and key; it then takes the new entry's ID. With another key it is
// another wallet, and both are kept.
const hasSameKey = (oldW, newW) =>
  newW.phrase
    ? oldW.phrase === newW.phrase
    : !oldW.phrase && oldW.privateKey === newW.privateKey;

const findBackupMatch = (wallets, newW) => {
  if (newW.clientId) {
    const byId = wallets.findIndex(oldW => oldW.clientId === newW.clientId);
    if (byId !== -1) {
      return byId;
    }
  }
  return wallets.findIndex(
    oldW =>
      !oldW.clientId &&
      oldW.walletName === newW.walletName &&
      oldW.chain_name === newW.chain_name &&
      hasSameKey(oldW, newW),
  );
};

// A wallet can be restored only from its phrase or private key. An entry with
// neither (its keys are not open right now) would also replace a good entry of
// the same wallet, so nothing is written and the user is told which wallet.
const requireSecrets = wallet => {
  if (!wallet?.phrase && !wallet?.privateKey) {
    throw new Error(
      `The keys of "${
        wallet?.walletName || 'this wallet'
      }" are not available right now, so nothing was backed up. Sign in again and try once more.`,
    );
  }
};

export const mergeBackupWallets = (existing = [], incoming = []) => {
  const merged = [...existing];
  incoming.forEach(newW => {
    requireSecrets(newW);
    const index = findBackupMatch(merged, newW);
    if (index !== -1) {
      merged[index] = {...merged[index], ...newW};
    } else {
      merged.push(newW);
    }
  });
  return merged;
};
