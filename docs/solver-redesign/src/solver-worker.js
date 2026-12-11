// Web Worker wrapper so solving never blocks the UI.
// Usage (main thread):
//   const w = new Worker(new URL('./solver-worker.js', import.meta.url), { type: 'module' });
//   w.onmessage = (e) => { if (e.data.ok) showSolution(e.data.moves); else showError(e.data.error); };
//   w.postMessage({ board });
import { solve } from './solver-core.js';

self.onmessage = (e) => {
  try {
    const { moves } = solve(e.data.board, { maxMs: e.data.maxMs ?? 60000 });
    self.postMessage({ ok: true, moves });
  } catch (err) {
    self.postMessage({ ok: false, error: String(err.message || err) });
  }
};
