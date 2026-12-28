// Set by the import pages on the way to the page that makes the wallet.
export const IMPORT_PARAM = 'import';

/** The query of the import page with the mark of an import. */
export const withImportMark = searchParams => {
  const query = new URLSearchParams(searchParams ?? undefined);
  query.set(IMPORT_PARAM, '1');
  return `?${query}`;
};

/** The query for a page that is no import, '' when nothing is left. */
export const withoutImportMark = searchParams => {
  const query = new URLSearchParams(searchParams ?? undefined);
  query.delete(IMPORT_PARAM);
  const text = query.toString();
  return text && `?${text}`;
};
