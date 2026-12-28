/**
 * A copied private key is taken off the clipboard after a minute. The one copy
 * function knows that something else was copied since then; a page that writes
 * to the clipboard itself would have its text emptied.
 *
 *   npx jest copyEverywhere
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '..');
const ALLOWED = ['utils/copyToClipboard.js', 'utils/copySecret.js'];

it('writes to the clipboard in one place only', () => {
  const direct = fs
    .readdirSync(ROOT, {recursive: true})
    .map(String)
    .filter(name => /\.jsx?$/.test(name) && !/\.test\./.test(name))
    .filter(name =>
      /clipboard\??\.write/.test(
        fs.readFileSync(path.join(ROOT, name), 'utf8'),
      ),
    );
  expect(direct.sort()).toEqual([...ALLOWED].sort());
});
