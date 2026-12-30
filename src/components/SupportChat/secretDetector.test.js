import cases from './__fixtures__/secret-cases.json';
import {findSecret} from './secretDetector';

// Same fixture, same expectations as the backend's secretDetector test.
describe('findSecret fixture parity', () => {
  test.each(cases)('$name', ({text, expected}) => {
    expect(findSecret(text)).toBe(expected);
  });
});

test('a very long word is read quickly', () => {
  const start = Date.now();
  expect(findSecret('a'.repeat(60000))).toBe(findSecret('a'.repeat(600)));
  expect(Date.now() - start).toBeLessThan(1500);
});
