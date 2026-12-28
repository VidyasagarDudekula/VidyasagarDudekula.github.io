// A language model that runs right here: stories15M by Andrej Karpathy (MIT licence), cut down to the
// 7517 words it uses: 8.1 million weights,
// 6 layers, 6 heads, the same design as Llama. Packed by pack.py. No library, no server; this file is the whole engine.
const L = 6, H = 6, D = 288, F = 768, K = D / H, MOST = 72;
let W, words, score, index, order, keys, values;

function unpack(raw) {
  const [headLength, V] = new Uint32Array(raw, 0, 2), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, headLength)));
  words = head.words; score = head.score; index = new Map(words.map((w, i) => [w, i]).reverse());
  const shapes = [[V, D, 8]];
  for (let l = 0; l < L; l++) shapes.push([D, D, 8], [D, D, 8], [D, D, 8], [D, D, 8], [F, D, 4], [D, F, 4], [F, D, 4]);
  let at = 8 + headLength;
  const take = (T, n) => { const a = new T(raw.slice(at, at + n * T.BYTES_PER_ELEMENT)); at += a.byteLength; return a; };
  const scales = shapes.map(([r, c]) => take(Float32Array, r * c / 32)), norms = Array.from({ length: 2 * L + 1 }, () => take(Float32Array, D));
  order = Array.from({ length: L }, () => take(Uint16Array, F));
  const full = shapes.map(([r, c, bits], k) => {
    const n = r * c, out = new Float32Array(n), s = scales[k];
    if (bits === 8) { const q = take(Int8Array, n); for (let i = 0; i < n; i++) out[i] = q[i] * s[i >> 5]; }
    else { const q = take(Uint8Array, n / 2); for (let i = 0; i < n; i++) out[i] = ((q[i >> 1] >> (i & 1) * 4 & 15) - 8) * s[i >> 5]; }
    return out;
  });
  W = { word: full[0], end: norms[2 * L], layers: Array.from({ length: L }, (_, l) => {
    const [q, k, v, o, up, down, gate] = full.slice(1 + 7 * l, 8 + 7 * l);
    return { q, k, v, o, up, down, gate, before: norms[2 * l], between: norms[2 * l + 1] };
  }) };
  keys = Array.from({ length: L }, () => new Float32Array(MOST * D)); values = Array.from({ length: L }, () => new Float32Array(MOST * D));
}

function times(m, x, out) {                                     // out = m x; four rows at once, the loop everything waits for
  const n = x.length, rows = out.length;
  let r = 0;
  for (; r + 3 < rows; r += 4) {
    let a = 0, b = 0, c = 0, d = 0, i = r * n, j = i + n, k = j + n, l = k + n;
    for (let t = 0; t < n; t++) { const v = x[t]; a += m[i++] * v; b += m[j++] * v; c += m[k++] * v; d += m[l++] * v; }
    out[r] = a; out[r + 1] = b; out[r + 2] = c; out[r + 3] = d;
  }
  for (; r < rows; r++) { let a = 0; for (let t = 0, i = r * n; t < n; t++) a += m[i++] * x[t]; out[r] = a; }
  return out;
}
function norm(x, w, out) {
  let s = 0; for (let i = 0; i < D; i++) s += x[i] * x[i];
  s = 1 / Math.sqrt(s / D + 1e-5); for (let i = 0; i < D; i++) out[i] = x[i] * s * w[i];
  return out;
}
function turn(v, pos) {                                         // rotary position
  for (let h = 0; h < H; h++) for (let i = 0; i < K; i += 2) {
    const a = pos / 10000 ** (i / K), c = Math.cos(a), s = Math.sin(a), j = h * K + i, x = v[j], y = v[j + 1];
    v[j] = x * c - y * s; v[j + 1] = x * s + y * c;
  }
}
const h1 = new Float32Array(D), q = new Float32Array(D), k1 = new Float32Array(D), v1 = new Float32Array(D), mixd = new Float32Array(D), add = new Float32Array(D);
const up = new Float32Array(F), gate = new Float32Array(F);
let logits, guess;

// One word through all six layers. Everything the picture shows is collected on the way, outside the timed parts.
function step(id, pos, wantsAnswer) {
  const x = W.word.slice(id * D, id * D + D), fired = new Float32Array(L * F), look = new Uint8Array(L * H * (pos + 1)), after = [], ms = [0, 0, 0];
  for (let l = 0; l < L; l++) {
    const w = W.layers[l], kk = keys[l], vv = values[l];
    let t = performance.now();
    norm(x, w.before, h1); times(w.q, h1, q); times(w.k, h1, k1); times(w.v, h1, v1); turn(q, pos); turn(k1, pos);
    kk.set(k1, pos * D); vv.set(v1, pos * D); mixd.fill(0);
    for (let h = 0; h < H; h++) {
      const p = new Float32Array(pos + 1); let most = -1e9, sum = 0;
      for (let s = 0; s <= pos; s++) { let a = 0; for (let i = h * K, j = s * D + i, e = i + K; i < e; i++, j++) a += q[i] * kk[j]; p[s] = a / Math.sqrt(K); most = Math.max(most, p[s]); }
      for (let s = 0; s <= pos; s++) sum += p[s] = Math.exp(p[s] - most);
      for (let s = 0; s <= pos; s++) { const a = p[s] / sum; look[(l * H + h) * (pos + 1) + s] = a * 255; for (let i = h * K, j = s * D + i, e = i + K; i < e; i++, j++) mixd[i] += a * vv[j]; }
    }
    times(w.o, mixd, add); for (let i = 0; i < D; i++) x[i] += add[i];
    let u = performance.now(); ms[0] += u - t; t = u;
    norm(x, w.between, h1); times(w.up, h1, up); times(w.gate, h1, gate);
    for (let i = 0; i < F; i++) up[i] = up[i] / (1 + Math.exp(-up[i])) * gate[i];
    times(w.down, up, add); for (let i = 0; i < D; i++) x[i] += add[i];
    ms[1] += performance.now() - t;
    fired.set(up, l * F);
    if (wantsAnswer && l < L - 1) after.push(x.slice());
  }
  if (wantsAnswer) { const t = performance.now(); answer(x); ms[2] = performance.now() - t; }
  return { fired, look, after, ms };
}
function answer(x) { return times(W.word, norm(x, W.end, h1), logits ??= new Float32Array(words.length)); }
// What it would have said after each layer. Worked out when the real word is already chosen, so it costs that word nothing.
const minds = after => after.map(x => best(times(W.word, norm(x, W.end, h1), guess ??= new Float32Array(words.length)), 1)[0]);
function best(z, n) {
  let m = -1e9, s = 0; for (const v of z) if (v > m) m = v; for (const v of z) s += Math.exp(v - m);
  const top = []; for (let i = 0; i < z.length; i++) if (top.length < n || z[i] > top[n - 1][1]) { top.push([i, z[i]]); top.sort((a, b) => b[1] - a[1]); top.length = Math.min(top.length, n); }
  return top.map(([i, v]) => [i, Math.exp(v - m) / s]);
}

const bytes = s => String.fromCharCode(...new TextEncoder().encode(s)), said = i => i > 2 && i < 259 ? String.fromCharCode(i - 3) : words[i];
const text = i => { try { return new TextDecoder().decode(Uint8Array.from(said(i), c => c.charCodeAt(0))); } catch { return ''; } };
function tokens(s) {
  const ids = [1];
  for (const w of (' ' + s.trim()).match(/\s?\S+/g) || []) {
    let a = [...w].flatMap(c => index.has(bytes(c)) ? [index.get(bytes(c))] : [...bytes(c)].map(b => b.charCodeAt(0) + 3));
    for (;;) {
      let top = -Infinity, at = -1, id;
      for (let i = 0; i + 1 < a.length; i++) { const j = index.get(words[a[i]] + words[a[i + 1]]); if (j !== undefined && score[j] > top) { top = score[j]; at = i; id = j; } }
      if (at < 0) break; a.splice(at, 2, id);
    }
    ids.push(...a);
  }
  return ids;
}

function think({ prompt, run, surprise, cache = true }) {
  const ids = tokens(prompt).slice(0, 25), P = ids.length, layers = [];
  const end = Math.min(MOST, P + (cache ? 40 : 18));
  for (let n = 0; n < end; n++) {
    const again = [0, 0]; if (!cache && n >= P) for (let s = 0; s < n; s++) { const { ms } = step(ids[s], s, false); again[0] += ms[0]; again[1] += ms[1]; }      // without the cache, all earlier words once more
    const r = step(ids[n], n, n >= P - 1); r.ms[0] += again[0]; r.ms[1] += again[1];
    const max = r.fired.reduce((m, v) => Math.max(m, Math.abs(v)), 0), cells = new Int8Array(L * F);
    for (let l = 0; l < L; l++) for (let i = 0; i < F; i++) { const v = r.fired[l * F + order[l][i]]; cells[l * F + i] = Math.sign(v) * Math.sqrt(Math.min(1, Math.abs(v) / 2.5)) * 127; }
    let next = null, mind = [];
    if (n >= P - 1) {
      const top = best(logits, 5); let pick = top[0][0];
      if (surprise) { const w = top.map(([, p]) => p ** 1.4), s = w.reduce((a, b) => a + b); let d = Math.random() * s; pick = top[w.findIndex(v => (d -= v) <= 0)]?.[0] ?? pick; }
      next = { top: top.map(([i, p]) => [text(i), p]), pick: text(pick) }; ids.push(pick);
      mind = [...minds(r.after), top[0]];
    }
    const last = next && (ids[n + 1] < 3 || n >= P + 16 && /[.!?"]$/.test(next.pick)) || n === end - 1;
    postMessage({ run, n, prompt: P, word: n ? text(ids[n]) : '', cells, look: r.look, cache, mind: mind.map(([i, p]) => [text(i), p]), ms: r.ms, next, last, max }, [cells.buffer, r.look.buffer]);
    if (last) break;
  }
}

if (typeof WorkerGlobalScope !== 'undefined') onmessage = async ({ data }) => {
  if (data.model) {
    try { unpack(await (typeof data.model === 'string' ? await fetch(data.model) : new Response(data.model)).arrayBuffer());
      const t0 = performance.now(); let i = 0;                      // let the browser compile the loops first, or the clock measures that
      do step(1, 0, true); while (++i < 200 && performance.now() - t0 < 700);
      think({ prompt: 'Once upon a time, a small robot', run: -2 });     // and one whole rehearsal, which the page ignores
      postMessage({ ready: true, order }); }
    catch (e) { postMessage({ failed: String(e) }); }
  } else think(data);
};
