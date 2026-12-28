import {getWhiteLabelInfo} from 'dok-wallet-blockchain-networks/service/dokApi';
import {loadWhiteLabel} from './loadWhiteLabel';

jest.mock('dok-wallet-blockchain-networks/service/dokApi', () => ({
  getWhiteLabelInfo: jest.fn(),
}));

const settings = {_id: 'brand', name: 'Brand'};
const answer = () => getWhiteLabelInfo.mockResolvedValueOnce({data: settings});
const fail = status =>
  getWhiteLabelInfo.mockRejectedValueOnce(
    Object.assign(new Error('failed'), status && {response: {status}}),
  );

beforeEach(() => getWhiteLabelInfo.mockReset());

describe('loadWhiteLabel', () => {
  it('asks again when the first answer is lost', async () => {
    fail();
    answer();
    await expect(loadWhiteLabel('one.example')).resolves.toEqual(settings);
  });

  it.each([undefined, 502, 429, 404])(
    'takes the last settings of the host without an answer (%s)',
    async status => {
      answer();
      await loadWhiteLabel('two.example');
      fail(status);
      await expect(loadWhiteLabel('two.example')).resolves.toEqual(settings);
      expect(getWhiteLabelInfo).toHaveBeenCalledTimes(2);
    },
  );

  it('never gives a host the settings of another one', async () => {
    fail();
    fail();
    await expect(loadWhiteLabel('three.example')).rejects.toThrow('failed');
  });
});
