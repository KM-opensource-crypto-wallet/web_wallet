/**
 * The support chat over the real connection: only listed fields leave
 * (config/requestFields.js of the shared code), and none of its own is lost.
 */
import fs from 'fs';
import path from 'path';
import {DokApi} from 'dok-wallet-blockchain-networks/config/dokApi';
import {REQUEST_FIELDS} from 'dok-wallet-blockchain-networks/config/requestFields';
import {getStarters, send} from './supportChatApi';

let sent;
let warn;

beforeEach(() => {
  sent = [];
  DokApi.defaults.adapter = async config => {
    sent.push(config);
    return {status: 200, data: {v: 1}, headers: {}, config};
  };
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

it('has a list for each of its calls', () => {
  const source = fs.readFileSync(
    path.join(__dirname, 'supportChatApi.js'),
    'utf8',
  );
  const methods = [...source.matchAll(/DokApi\.([a-z]+)\(URL_PATH/g)].map(
    ([, method]) => method.toUpperCase(),
  );
  expect(methods.length).toBe(source.match(/DokApi\.[a-z]+\(/g).length);
  methods.forEach(method =>
    expect(REQUEST_FIELDS[`${method} /support-chat`]).toBeDefined(),
  );
});

it('sends a question, a starter and the page complete', async () => {
  const {signal} = new AbortController();
  const question = {
    v: 1,
    type: 'text',
    message: 'How do I send?',
    history: ['Hello', 'What is a memo?'],
  };
  const starter = {v: 1, type: 'chip', entryId: 'send-1', history: []};
  await send(question, signal);
  await send(starter, signal);
  await getStarters(signal, '/wallet/[clientId]/swap');
  expect(JSON.parse(sent[0].data)).toEqual(question);
  expect(JSON.parse(sent[1].data)).toEqual(starter);
  expect(sent[2].params).toEqual({v: 1, path: '/wallet/[clientId]/swap'});
  expect(sent[2]).toMatchObject({timeout: 0, signal});
  expect(warn).not.toHaveBeenCalled();
});

it('leaves out anything else', async () => {
  await send({v: 1, type: 'text', message: 'x', phrase: 'my twelve words'});
  expect(sent[0].data).toBe('{"v":1,"type":"text","message":"x"}');
  expect(JSON.stringify(warn.mock.calls)).not.toContain('twelve');
});
