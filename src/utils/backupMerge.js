// Merges the wallets being backed up into the wallets already in the Drive
// backup. Every device and the web app of one brand share that backup, and
// each one names its first wallet "Main Wallet", so the name cannot tell two
// wallets apart: entries are the same wallet only when their client IDs match.
// Name + chain still matches an older entry that has no client ID, which then
// takes the new entry's ID.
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
      oldW.chain_name === newW.chain_name,
  );
};

export const mergeBackupWallets = (existing = [], incoming = []) => {
  const merged = [...existing];
  incoming.forEach(newW => {
    const index = findBackupMatch(merged, newW);
    if (index !== -1) {
      merged[index] = {...merged[index], ...newW};
    } else {
      merged.push(newW);
    }
  });
  return merged;
};
