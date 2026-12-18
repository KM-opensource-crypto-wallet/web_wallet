/**
 * The IndexedDB key-value wrapper, with fake-indexeddb.
 *   npx jest src/redux/storage/idb.test.js
 */
import 'fake-indexeddb/auto';
import {IDBFactory} from 'fake-indexeddb';
import {
  __resumeDatabasesForTests,
  openKvDatabase,
  stopDatabases,
} from 'redux/storage/idb';

describe('stopDatabases', () => {
  beforeEach(() => {
    global.indexedDB = new IDBFactory();
    __resumeDatabasesForTests();
  });
  afterEach(() => __resumeDatabasesForTests());

  it('stops a write that was waiting for the database to open', async () => {
    const database = openKvDatabase('stop-test', ['kv']);
    const writing = database.store('kv').set('key', 'value');
    stopDatabases();
    await expect(writing).rejects.toThrow('All data is being deleted');

    __resumeDatabasesForTests();
    expect(await database.store('kv').get('key')).toBeNull();
    await database.close();
  });
});
