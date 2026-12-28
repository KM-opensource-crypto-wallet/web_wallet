import {getWhiteLabelInfo} from 'dok-wallet-blockchain-networks/service/dokApi';

// What the server said last for each host, in the memory of this process.
const lastAnswers = new Map();

// Every page waits for this answer.
const TIMEOUT_MS = 8000;

/**
 * The brand settings of a host. Without them there is no wallet page at all,
 * so one lost answer is made good: with the last settings of this host, or by
 * asking again. An error never means that the host is unknown (that is an
 * answer without settings): it is an outage or the limit of the server.
 */
export const loadWhiteLabel = async host => {
  const ask = async () => {
    const settings = (await getWhiteLabelInfo(host, {timeout: TIMEOUT_MS}))
      ?.data;
    if (settings) {
      lastAnswers.set(host, settings);
    }
    return settings;
  };
  try {
    return await ask();
  } catch (error) {
    return lastAnswers.get(host) ?? ask();
  }
};
