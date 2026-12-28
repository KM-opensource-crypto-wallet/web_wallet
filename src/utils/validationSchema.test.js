/**
 * The send form refuses an amount with more decimals than the coin has: the
 * smallest-unit conversion would round it, so the amount signed would differ
 * from the amount shown.
 */
import {
  updateTransactionValidation,
  validationSchemaOTC,
  validationSchemaSendFunds,
} from 'utils/validationSchema';

const amountError = async (schema, amount) => {
  try {
    await schema.validateAt('amount', {send: 'addr', amount, memo: ''});
    return null;
  } catch (e) {
    return e.message;
  }
};

describe('validationSchemaSendFunds decimals', () => {
  it('refuses more decimals than the coin has', async () => {
    expect(
      await amountError(validationSchemaSendFunds('10', '0', 0), '0.5'),
    ).toBe('Whole numbers only');
    expect(
      await amountError(validationSchemaSendFunds('10', '0', 1), '0.05'),
    ).toBe('Up to 1 decimal');
    expect(
      await amountError(validationSchemaSendFunds('10', '0', '6'), '1.0000001'),
    ).toBe('Up to 6 decimals');
  });

  it('accepts an amount that fits the coin', async () => {
    const schema = validationSchemaSendFunds('10', '0', 6);
    expect(await amountError(schema, '1.000001')).toBeNull();
    expect(await amountError(schema, '1.500000')).toBeNull();
  });

  it('does not check decimals when the coin has none set', async () => {
    const schema = validationSchemaSendFunds('10', '0');
    expect(await amountError(schema, '0.123456789123')).toBeNull();
  });
});

describe('the hash of a waiting payment', () => {
  const HASH = '0x' + 'aB'.repeat(32);
  const problem = tx =>
    updateTransactionValidation.validate({tx}).then(
      () => null,
      error => error.message,
    );

  it.each([HASH, ` ${HASH}\n`])('is accepted', async tx => {
    expect(await problem(tx)).toBeNull();
  });

  it.each([
    ['', 'Enter the transaction hash'],
    ['   ', 'Enter the transaction hash'],
    ['0x123', 'This is not a transaction hash'],
    ['0x' + 'aB'.repeat(20), 'This is not a transaction hash'],
    [HASH.slice(2), 'This is not a transaction hash'],
  ])('%j is refused: %s', async (tx, text) => {
    expect(await problem(tx)).toContain(text);
  });
});

it('asks for the country of the contact form by its name', async () => {
  await expect(
    validationSchemaOTC.validateAt('country', {country: ''}),
  ).rejects.toThrow('Country is required');
  // Longer than the two letters of a code.
  await expect(
    validationSchemaOTC.validateAt('country', {country: 'United Kingdom'}),
  ).resolves.toBe('United Kingdom');
});
