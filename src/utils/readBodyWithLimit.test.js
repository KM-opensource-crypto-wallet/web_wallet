import {readBodyWithLimit} from './readBodyWithLimit';

// A pull stream of `count` chunks of `size` bytes that records how far it was
// read and whether the reader cancelled it.
const chunkedStream = (count, size) => {
  const state = {pulled: 0, cancelled: false};
  const stream = new ReadableStream({
    pull(controller) {
      if (state.pulled === count) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(size).fill(state.pulled + 1));
      state.pulled += 1;
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return {stream, state};
};

describe('readBodyWithLimit', () => {
  it('joins the chunks of a body under the limit', async () => {
    const {stream} = chunkedStream(3, 4);
    const body = await readBodyWithLimit(stream, 100);
    expect(Array.from(body)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
  });

  it('keeps a body exactly at the limit', async () => {
    const {stream} = chunkedStream(2, 5);
    expect((await readBodyWithLimit(stream, 10)).byteLength).toBe(10);
  });

  it('stops reading and cancels the stream once the limit is passed', async () => {
    const {stream, state} = chunkedStream(1000, 10);
    expect(await readBodyWithLimit(stream, 25)).toBeNull();
    expect(state.cancelled).toBe(true);
    expect(state.pulled).toBeLessThan(10);
  });

  it('treats a missing body as empty', async () => {
    expect((await readBodyWithLimit(null, 10)).byteLength).toBe(0);
  });
});
