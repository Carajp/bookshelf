/* Kindle to EPUB, off the main thread. mobi.wasm is libmobi (see converter-source/). */
const ERRORS = { 1: 'That file could not be read.', 2: 'This copy is DRM-protected, so it cannot be converted.',
  3: 'This is a Print Replica (really a PDF), so there is no EPUB to make.', 4: 'The converter could not make sense of this one.', 5: 'Ran out of room building the EPUB.' };
let wasm;
async function load() {
  let mem;
  const view = () => new DataView(mem.buffer);
  const shim = {
    fd_close: () => 0, fd_seek: () => 70, fd_fdstat_get: () => 0,
    clock_time_get: (id, precision, out) => { view().setBigUint64(out, BigInt(Date.now()) * 1000000n, true); return 0; },
    fd_write: (fd, iov, n, out) => { let t = 0; for (let i = 0; i < n; i++) t += view().getUint32(iov + i * 8 + 4, true); view().setUint32(out, t, true); return 0; }
  };
  const bytes = await (await fetch('vendor/mobi.wasm')).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, { wasi_snapshot_preview1: shim });
  mem = instance.exports.memory; instance.exports._initialize?.();
  return instance.exports;
}
onmessage = async ({ data }) => {
  try {
    wasm = wasm || await load();
    const src = new Uint8Array(data), ptr = wasm.alloc(src.length);
    new Uint8Array(wasm.memory.buffer).set(src, ptr);
    const rc = wasm.convert(ptr, src.length);
    wasm.release(ptr);
    if (rc) return postMessage({ error: ERRORS[rc] });
    const out = new Uint8Array(wasm.memory.buffer, wasm.out_ptr(), wasm.out_len()).slice();
    postMessage({ epub: out.buffer }, [out.buffer]);
  } catch (e) { wasm = null; postMessage({ error: 'Conversion failed: ' + e.message }); }
};
