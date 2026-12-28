import {getSentLabel} from './exchangeFormat';

// The hash of a payment can be missing although it was made (its report to our
// server is sent only once), so the label never says "not paid".
it.each([
  [{from_tx_hash: '0x1', status: 'waiting'}, 'You sent'],
  [{from_tx_hash: '0x1', status: 'failed'}, 'You sent'],
  [{status: 'completed'}, 'You sent'],
  [{status: 'refunded'}, 'You sent'],
  [{status: 'waiting'}, 'No payment seen yet'],
  [{status: undefined}, 'No payment seen yet'],
  [{status: 'expired'}, 'No payment seen'],
  [{status: 'failed'}, 'No payment seen'],
  [undefined, 'No payment seen yet'],
])('%j: %s', (transaction, label) => {
  expect(getSentLabel(transaction)).toBe(label);
});
