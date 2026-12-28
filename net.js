// The board: what brain.js did, drawn as it happened, only slower. Nothing here is made up.
// A column is a word, a chip is one layer's 768 neurons for that word, a trace is attention: from the word that is read
// to the word that reads, one track per head. The next word leaves at the top and comes back in as a new column.
(async () => {
const $ = id => document.getElementById(id), canvas = $('net'), still = matchMedia('(prefers-reduced-motion: reduce)');
const frozen = new URLSearchParams(location.search).get('at');
const L = 6, H = 6, F = 768, CX = 32, CY = 24, MOST = 72;
const PW = .84, PH = .63, GAP = .5, PY = PH + GAP, TOP = L * PY, DZ = 1.3, WIDE = 1.42, FAR = 2.7, WAY = FAR + 5 * DZ - .72;

// --- one run: what the model did with some words
let run, slowly = { cache: true };
function begin(prompt, live) {
  run = { prompt, live, id: (run?.id || 0) + 1, steps: [], P: 0, done: false, start: 0, bars: 0, first: [], wires: 0, born: 0 };
  $('story').textContent = ''; hit[3] = 0; focus = 0;
}
const when = new Float32Array(MOST * 2 + 2);                       // for each word: when it enters, and its seconds per layer
function take(m) {
  const n = m.n, s = run.steps;
  run.P = m.prompt; s[n] = m;
  if (n < m.prompt) { when[n * 2] = .5 + n * .2; when[n * 2 + 1] = .34; }
  else { const k = n - m.prompt, hop = m.cache === false ? .24 : (k < 2 ? .26 : k < 6 ? .15 : .1); when[n * 2] = out(n - 1) + back(n - 1); when[n * 2 + 1] = hop; }
  run.done = m.last;
  bars(m); wires(m); labels(m);
  if (n) { const e = document.createElement('span'); e.textContent = n === 1 ? m.word.trimStart() : m.word; e.dataset.n = n; if (n >= m.prompt) e.className = 'new'; $('story').append(e); }
  if (m.last) { const e = document.createElement('span'); e.textContent = m.next.pick.trimEnd(); e.className = 'new'; e.dataset.n = n + 1; $('story').append(e); }
}
const due = (n, l) => when[n * 2] + (l + 1) * when[n * 2 + 1], out = n => due(n, L - 1) + .3, back = n => Math.max(.28, when[n * 2 + 1] * 2);
const ends = () => run.done ? out(run.steps.length - 1) + .4 : 1e9;

// --- WebGL
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
if (!gl) document.documentElement.classList.add('plain');
const COMMON = `#version 300 es
precision highp float;
uniform mat4 view; uniform vec3 eye; uniform vec2 px; uniform float time, chosen, count, prompt, fade;
uniform vec4 hit; uniform vec2 at[${MOST + 1}];
uniform float deep, mid, redo; uniform int fine;      // deep: 0 the flat board, 1 the layers stand one behind the other; mid: the word they open around; redo: without the cache, the word that makes all others run again
const float PW = ${PW}, PH = ${PH}, GAP = ${GAP}, PY = ${PY.toFixed(4)}, TOP = ${TOP.toFixed(4)};
const vec3 BONE = vec3(.92, .80, .70), RED = vec3(1., .20, .09), EMBER = vec3(.52, .19, .11), COLD = vec3(.17, .21, .27), NIGHT = vec3(.0122, .0072, .0072);
const float DZ = ${DZ}, WIDE = ${WIDE};
float column(float n) { return mix(n, mid + (n - mid) * WIDE, deep); }
vec3 place(vec3 p, float l) { return p - deep * vec3(0., l * PY, l * DZ); }
float due(int n, float l) { return at[n].x + (l + 1.) * at[n].y; }
float mist(vec3 p) { return exp(-pow(max(distance(p, eye) - 9., 0.) * .055, 1.4)); }
float pick(float n) { return chosen < 0. ? 1. : mix(.40, 1.25, 1. - step(.5, abs(n - chosen))); }
vec4 shown(vec3 c, vec3 p) { c = mix(NIGHT, c, mist(p) * fade); return vec4(pow(c, vec3(1. / 2.2)), 1.); }
`;
const P = gl && {
// A chip: a dark plate with one small socket per neuron.
chip: program(COMMON + `
out vec2 uv; out vec3 pos; flat out vec2 who;
void main() {
  who = vec2(gl_InstanceID / ${L}, gl_InstanceID % ${L}); uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  pos = place(vec3(column(who.x) + (uv.x - .5) * (PW + .05), who.y * PY + GAP - .025 + uv.y * (PH + .05), -.004), who.y);
  gl_Position = view * vec4(pos, 1.);
}`, COMMON + `
in vec2 uv; in vec3 pos; flat in vec2 who; out vec4 o;
void main() {
  int n = int(who.x); if (deep > .5 && who.x > mid) discard;
  vec2 s = vec2(PW + .05, PH + .05), q = abs((uv - .5) * s) - s * .5 + .035;
  float edge = length(max(q, 0.)) - .035, w = fwidth(edge);
  if (edge > 0.) discard;
  if (time < at[n].x - .1 && !(n > 0 && float(n) >= prompt && time > due(n - 1, 0.) - .1)) discard;    // the next word's place opens when the guessing begins
  float age = time - due(n, who.y), on = smoothstep(0., .1, age), flash = on * exp(-age * 2.6);
  if (redo > who.x) { float a2 = time - due(int(redo), who.y); flash = max(flash, step(0., a2) * exp(-max(a2, 0.) * 3.2)); }
  vec2 c = (uv - .5) * s / vec2(PW, PH) + .5, g = c * vec2(${CX}., ${CY}.), f = abs(fract(g) - .5);
  float foot = max(fwidth(g.x), fwidth(g.y)), inside = step(0., min(min(c.x, c.y), min(1. - c.x, 1. - c.y)));
  float hole = (1. - smoothstep(.27 - foot * .6, .27 + foot * .6, max(f.x, f.y))) * inside * (1. - smoothstep(.5, 1.2, foot));
  float mine = chosen >= 0. ? 1. - step(.5, abs(who.x - chosen)) : 0.;
  vec3 plate = mix(vec3(.013, .0085, .0085), vec3(.019, .0115, .0110), on) + EMBER * flash * .22;
  plate += (COLD * (.05 + .11 * on)) * hole;
  float rim = smoothstep(-.012 - w, -.012 + w, edge);
  plate = mix(plate, mix(mix(vec3(.035, .022, .020), vec3(.15, .085, .065), on), RED, max(flash * .8, mine * .75)), rim);
  o = shown(plate * mix(1., pick(who.x), .5), pos);
}`),
// A bar: one neuron that did something. Its height is how strongly.
bar: program(COMMON + `
layout(location = 0) in vec4 who; layout(location = 1) in float v;    // word, layer, column, row
out vec3 tint; out vec3 pos;
const vec3 A[4] = vec3[4](vec3(-1, -1, 1), vec3(1, -1, 1), vec3(-1, 1, 1), vec3(1, 1, 1));
const int Q[6] = int[6](0, 1, 2, 2, 1, 3);
void main() {
  int face = gl_VertexID / 6; vec3 c = A[Q[gl_VertexID % 6]], m = vec3(0, 0, 1);
  if (face == 1) { c = vec3(c.x, 1., c.y); m = vec3(0, 1, 0); }
  if (face == 2) { float s = eye.x > column(who.x) ? 1. : -1.; c = vec3(s, c.x, c.y); m = vec3(s, 0, 0); }       // only the side one can see
  int n = int(who.x);
  float age = time - due(n, who.y) - who.w / ${CY}. * .16, up = clamp(age / .16, 0., 1.);
  up = up * (2. - up) + .35 * exp(-age * 5.) * sin(min(age, 1.) * 16.) * step(0., age);
  float m1 = abs(v), tall = (.03 + m1 * m1 * .42) * max(up, 0.);
  vec2 cell = vec2(PW / ${CX}., PH / ${CY}.);
  vec3 base = vec3(column(who.x) - PW * .5 + (who.z + .5) * cell.x, who.y * PY + GAP + (who.w + .5) * cell.y, 0.);
  base = place(base, who.y);
  float d = distance(base, hit.xyz), hand = hit.w * exp(-d * d * 26.);
  tall += hand * .10 * (.3 + m1);
  pos = base + vec3(c.xy * cell * .33, (c.z * .5 + .5) * tall);
  float flash = step(0., age) * exp(-max(age, 0.) * 1.7);
  if (redo > who.x) { float a2 = time - due(int(redo), who.y) - who.w / ${CY}. * .16; flash = max(flash, step(0., a2) * exp(-max(a2, 0.) * 2.6)); }
  vec3 col = v > 0. ? mix(EMBER, BONE * 1.15, smoothstep(.24, .62, m1)) : mix(COLD * .55, vec3(.36, .46, .58), smoothstep(.35, .95, m1));
  col = mix(col, RED * 1.25, clamp(flash * .85 + hand * .7, 0., 1.));
  float shade = m.z > .5 ? .70 + m1 * 1.3 : m.y > .5 ? .55 : .26;
  tint = col * shade * pick(who.x) * mix(.45, 1., face == 0 ? 1. : c.z * .5 + .5);
  gl_Position = up <= 0. ? vec4(2., 2., 2., 1.) : view * vec4(pos, 1.);
}`, COMMON + `in vec3 tint; in vec3 pos; out vec4 o; void main() { o = shown(tint, pos); }`),
// A trace: attention from one word to another, with 45 degree corners like on a circuit board.
wire: program(COMMON + `
layout(location = 0) in vec4 who; layout(location = 1) in float weight;   // reader, layer, head, read
out float along, side, total; flat out float kind, w, n; flat out vec2 span; out vec3 pos;
void main() {
  float d = who.x, l = who.y, h = who.z, s = who.w;
  n = d; kind = h; w = weight;
  vec3 q[6]; int N = int(d);
  if (h < 6.) {                                                    // attention, on the track of its head
    float a = column(s) + (h - 2.5) * .115, b = column(d) + (h - 2.5) * .115, y0 = l * PY + .03, y = l * PY + .085 + h * .057, y1 = l * PY + GAP - .03, z = -.02 - h * .012;
    float r = min(.05, abs(b - a) * .4);
    if (l < .5) y0 = -.03;
    q[0] = vec3(a, y0, z); q[1] = vec3(a, y - r, z); q[2] = vec3(a + sign(b - a) * r, y, z); q[3] = vec3(b - sign(b - a) * r, y, z); q[4] = vec3(b, y + r, z); q[5] = vec3(b, y1, z);
    float t = due(N, l); span = vec2(t - min(.42, at[N].y * 1.15 + .1), t);
  } else if (h < 7.) {                                             // straight up: the word itself, carried from layer to layer
    float y0 = l * PY + (l < .5 ? -.03 : .03), y1 = l * PY + GAP - .03;
    for (int i = 0; i < 6; i++) q[i] = vec3(column(d), mix(y0, y1, float(i) / 5.), -.01);
    float t = due(N, l); span = vec2(t - min(.3, at[N].y), t);
  } else {                                                         // the word it chose goes back to the start
    float x = column(d) + .5, y = TOP + .42, r = .09;
    q[0] = vec3(column(d) + .36, y, -.03); q[1] = vec3(x - r, y, -.03); q[2] = vec3(x, y - r, -.03); q[3] = vec3(x, -.34 + r, -.03); q[4] = vec3(x + r * .9, -.34, -.03); q[5] = vec3(x + r, -.34, -.03);
    float t = due(N, 5.) + .3; span = vec2(t, t + max(.28, at[N].y * 2.));
  }
  int i = gl_VertexID / 2, last = 5 * fine; side = float(gl_VertexID & 1) * 2. - 1.;
  total = 0.; along = 0.; vec3 before, after, old;
  for (int k = 0; k <= last; k++) {
    float f = float(k) / float(last); int c = min(k / fine, 4); vec3 p = mix(q[c], q[c + 1], float(k - c * fine) / float(fine));
    if (h < 7. && deep > 0.) {                                       // opened up: from one layer to the next, one height per head
      if (h < 6.) { p.x = mix(p.x, mix(column(s), column(d), smoothstep(.05, .95, f)) + (h - 2.5) * .115, deep); p.y = mix(p.y, mix(q[0].y, q[5].y, f) + sin(f * 3.1416) * ((h - 2.) * .30 + .1), deep); }
      p = place(p, l - 1. + f);
    }
    if (k > 0) { float g = distance(p, old); total += g; if (k <= i) along += g; }
    if (k == max(i - 1, 0)) before = p; if (k == i) pos = p; if (k == min(i + 1, last)) after = p;
    old = p;
  }
  vec4 A = view * vec4(pos, 1.), B = view * vec4(before, 1.), D = view * vec4(after, 1.);
  vec2 a2 = A.xy / A.w * px, u = a2 - B.xy / B.w * px, v2 = D.xy / D.w * px - a2;
  u = length(u) < 1e-3 ? v2 : u; v2 = length(v2) < 1e-3 ? u : v2; u = normalize(u); v2 = normalize(v2);
  vec2 dir = normalize(u + v2 + 1e-5), nrm = vec2(-dir.y, dir.x);
  float mine = chosen >= 0. ? 1. - step(.5, abs(d - chosen)) : 0.;
  float wide = max(1.1, px.y * .5 * (h < 6. ? .010 + .013 * weight : h < 7. ? .012 : .016) * 2.4 / A.w * 1.0) / max(dot(nrm, vec2(-u.y, u.x)), .5);
  wide = min(wide, px.y * mix(.02, .0026 + .0022 * weight, min(deep * 2., 1.)));
  A.xy += nrm * side * wide / px * 2. * A.w * .5 * (1. + mine * .4);
  if (h > 6.5 && deep > .01) A.w = 0.;
  gl_Position = time < span.x || A.w < .2 ? vec4(2., 2., 2., 1.) : A;
}`, COMMON + `
in float along, side, total; flat in float kind, w, n; flat in vec2 span; in vec3 pos; out vec4 o;
void main() {
  float k = along / total, go = (time - span.x) / (span.y - span.x);
  if (k > go) discard;
  float age = time - span.y, mine = chosen >= 0. ? 1. - step(.5, abs(n - chosen)) : 0.;
  float d = (go - k) * total;                                      // how far behind the pulse
  float head = exp(-d * 5.) * step(go, 1.6), rest = kind < 6. ? .15 + w * .42 : kind < 7. ? .16 : .55 * exp(-max(age, 0.) * 1.2) + .05;
  float fresh = exp(-max(age, 0.) * 1.1);
  float again = mine * exp(-6. * fract(time * .55 - along * .35 + kind * .17));
  vec3 c = mix(EMBER * .8, BONE * .75, .35 + .5 * w);
  float power = (rest * (chosen < 0. ? 1. : .45) + fresh * (.25 + w * .5));
  c = mix(c, RED, clamp(fresh + mine * .9 + step(6.5, kind), 0., 1.));
  power = max(power, mine * (kind < 6. ? .30 + w * .8 : .5)) + head * 1.5 + again * 1.4;
  vec3 back = NIGHT;
  o = shown(back + c * power + BONE * head * .5, pos);
  o.a = clamp(power * 3.2, 0., 1.) * (1. - smoothstep(.55, 1., abs(side)));
}`),
// Words: under each column, over the newest one, and beside it what each layer would have said.
word: program(COMMON + `
layout(location = 0) in vec4 who; layout(location = 1) in vec2 more;       // word, row, slot, strength; kind, newest
out vec2 uv; out vec3 pos; out float power, red;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); int n = int(who.x);
  float kind = more.x, slot = who.z; vec3 p; float s, mine = chosen >= 0. ? 1. - step(.5, abs(who.x - chosen)) : 0.;
  red = 0.;
  if (kind < .5) { p = place(vec3(column(who.x), -.34, .01), -.4); s = 1.; power = smoothstep(-.12, .05, time - at[n].x); red = max(step(prompt - .5, who.x) * .85, mine); if (chosen >= 0.) power *= mix(.55, 1., mine); }
  else if (kind < 1.5) {                                                    // its guess after this layer
    float t = due(n, who.y), end = due(n, 5.) + .3 + max(.28, at[n].y * 2.);
    p = place(vec3(column(who.x + 1.), who.y * PY + GAP + PH * .5, .02), who.y); s = 1.08;
    power = smoothstep(0., .12, time - t) * (1. - smoothstep(end - .15, end + .1, time)) * (.30 + .7 * who.w); if (n == int(count) - 1) power = smoothstep(0., .12, time - t) * (.30 + .7 * who.w); power *= 1. - smoothstep(0., .25, deep);
  } else { float t = due(n, 5.); p = vec3(who.x, TOP + .42, .02); s = 1.35; if (deep > .05) t = 1e6; red = 1.; power = smoothstep(.05, .25, time - t) * (n == int(count) - 1 ? 1. : 1. - smoothstep(.55, 1., (time - t - .3) / max(.28, at[n].y * 2.))); }
  pos = p + vec3((q - .5) * vec2(1., .275) * s, 0.);
  uv = (vec2(mod(slot, 16.), floor(slot / 16.)) + vec2(q.x, 1. - q.y)) / vec2(16., 37.);
  gl_Position = power < .01 ? vec4(2., 2., 2., 1.) : view * vec4(pos, 1.);
}`, COMMON + `
in vec2 uv; in vec3 pos; in float power, red; uniform sampler2D words; out vec4 o;
void main() { float a = texture(words, uv).r * power; if (a < .01) discard; o = shown(mix(BONE, RED * 1.1, red), pos); o.a = a * fade; }`) };

// --- buffers, filled as the model goes
const WORDS = document.createElement('canvas'), pen = WORDS.getContext('2d'); WORDS.width = 16 * 160; WORDS.height = 37 * 44;
let sheetDirty = false, sheetTime = 0, wordCount = 0;
const buffers = {};
if (gl) {
  for (const [k, stride, max, extra] of [['bar', 8, MOST * L * F * .5, () => gl.vertexAttribPointer(1, 1, gl.BYTE, true, 8, 4)], ['wire', 8, MOST * 460, () => gl.vertexAttribPointer(1, 1, gl.UNSIGNED_BYTE, true, 8, 4)], ['word', 24, MOST * 8, () => gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16)]]) {
    const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, stride * max, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, k === 'word' ? gl.FLOAT : gl.UNSIGNED_BYTE, false, stride, 0); gl.enableVertexAttribArray(1); extra(); gl.vertexAttribDivisor(0, 1); gl.vertexAttribDivisor(1, 1);
    buffers[k] = { vao, b, stride, max };
  }
  buffers.none = { vao: gl.createVertexArray() };
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(.047, .0335, .0335, 1);
}
function append(kind, data, from) { if (!gl) return; const u = buffers[kind]; gl.bindBuffer(gl.ARRAY_BUFFER, u.b); gl.bufferSubData(gl.ARRAY_BUFFER, from * u.stride, data); }
function bars(m) {
  const a = new Int8Array(F * L * 8); let k = 0;
  for (let l = 0; l < L; l++) for (let i = 0; i < F; i++) { const v = m.cells[l * F + i]; if (v > 26 || v < -40) { a[k] = m.n; a[k + 1] = l; a[k + 2] = i % CX; a[k + 3] = i / CX; a[k + 4] = v; k += 8; } }
  run.first[m.n] = run.bars; if (run.bars + k / 8 > MOST * L * F * .5) return;
  append('bar', a.subarray(0, k), run.bars); run.bars += k / 8;
}
function wires(m) {
  const a = []; const n = m.n;
  for (let l = 0; l < L; l++) { a.push(n, l, 6, n, 128, 0, 0, 0); for (let h = 0; h < H; h++) for (let s = 0; s <= n; s++) { let w = m.look[(l * H + h) * (n + 1) + s]; if (s === 0 && n) w *= .3; if (w > 26) a.push(n, l, h, s, w, 0, 0, 0); } }
  if (m.next && !m.last) a.push(n, 0, 7, n, 255, 0, 0, 0);
  append('wire', Uint8Array.from(a), run.wires); run.wires += a.length / 8;
}
function labels(m) {
  const n = m.n, list = [[n, 0, n ? m.word : 'start', 1, 0]];
  if (m.next) { m.mind.forEach(([w, p], l) => list.push([n, l, w, Math.min(1, Math.sqrt(p) * 1.15), 1])); list.push([n, 0, m.next.pick, 1, 2]); }
  if (!n) wordCount = 0;
  const a = [];
  for (const [i, row, w, s, kind] of list) {
    const slot = wordCount + a.length / 6, x = slot % 16 * 160, y = (slot / 16 | 0) * 44; if (slot >= 592) break;
    pen.fillStyle = '#000'; pen.fillRect(x, y, 160, 44); pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    const t = w === '\n' ? '\u21b5' : w.trim() || '\u2423'; pen.font = '560 34px "Mona Sans"'; pen.font = `560 ${34 * Math.min(1, 150 / pen.measureText(t).width)}px "Mona Sans"`; pen.fillText(t, x + 80, y + 23);
    a.push(i, row, slot, s, kind, 0);
  }
  append('word', new Float32Array(a), wordCount); wordCount += a.length / 6; sheetDirty = true;
}
function sheet(now) {
  if (!sheetDirty || now - sheetTime < 250 && !run.done) return; sheetDirty = false; sheetTime = now;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, WORDS); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
}

// --- camera: each part of the page that shows the board has its own view of it. x counts from the word in focus.
const dive = $('inside'), DIVE = { enter: 0, at: 0, k: 0, goal: 0 };
const SHOTS = { first: [[2.3, 4.6, 12.6], [-.2, 3.36, 0], 42.5], skim: [[-4.6, 4.15, 1.15], [1.2, 2.5, -.25], 46], low: [[3.4, .55, 1.5], [-2.4, 2.6, -.1], 50], end: [[-3.4, 4.6, 12.6], [-1.2, 3.3, 0], 42] };
const places = [...document.querySelectorAll('[data-shot]')], cover = [...document.querySelectorAll('[data-cover]')];
const mouse = { x: 0, y: 0, inside: false, sx: 0, sy: 0 }, hit = [0, 0, 0, 0];
let focus = 0, place = null, word = -1, width = 0, height = 0, scale = 1, slow = 0, last = 0, clock = 0, drawn = 0, order = null;
function scrolled() {
  const d = dive.getBoundingClientRect(), H1 = innerHeight; DIVE.k = Math.min(1, Math.max(0, -d.top / (d.height - H1) / .87)); DIVE.goal = Math.min(1, Math.max(0, (H1 * .92 - d.top) / (H1 * .92)), Math.max(0, (d.bottom - H1 * .35) / (H1 * .65)));
  if (d.bottom > H1) return 0;
  const y = scrollY + innerHeight / 2, c = places.map(e => { const r = e.getBoundingClientRect(); return r.top + scrollY + Math.min(r.height, innerHeight) / 2; });
  c[0] = Math.max(c[0], d.bottom + scrollY - H1 / 2); if (y <= c[0]) return 0; for (let i = 0; i + 1 < c.length; i++) if (y < c[i + 1]) return i + (y - c[i]) / (c[i + 1] - c[i]); return c.length - 1;
}
function camera(t) {
  const i = Math.min(places.length - 2, Math.floor(place)), k = place - i, s = k * k * (3 - 2 * k), A = SHOTS[places[i].dataset.shot], B = SHOTS[places[i + 1].dataset.shot], mix = (a, b) => a + (b - a) * s, calm = still.matches ? 0 : 1;
  const tall = width < 760, hero = Math.max(0, 1 - place);
  const eye = A[0].map((v, j) => mix(v, B[0][j])), to = A[1].map((v, j) => mix(v, B[1][j]));
  if (tall) { eye[2] += 2.2 * hero; }
  // Inside: you go up with the word, in the lane between its neurons on the right and those of the word before it.
  const g = DIVE.enter * DIVE.enter * (3 - 2 * DIVE.enter), z = FAR - DIVE.at * WAY;
  if (g) { const e2 = [-WIDE * .5, GAP + PH * .5 + .07, z], t2 = [-WIDE * .5 + (tall ? .12 : .1), GAP + PH * .5, z - 3]; for (let j = 0; j < 3; j++) { eye[j] += (e2[j] - eye[j]) * g; to[j] += (t2[j] - to[j]) * g; } }
  eye[0] += focus + (Math.sin(t * .13) * .35 + mouse.sx * 1.5) * calm * (1 - g * .82); to[0] += focus; eye[1] += (Math.sin(t * .19) * .15 - mouse.sy * 1.1) * calm * (1 - g * .82);
  const f = unit(sub(to, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), fov = mix(A[2], B[2]) + ((tall ? 58 : 66) - mix(A[2], B[2])) * g;
  const y = 1 / Math.tan(fov * Math.PI / 360) * (tall ? mix(.6, .9) : Math.min(1, width / height / 1.45)), x = y * height / width, near = .08, far = 60;
  const sx = tall ? 0 : (1 - g) * mix(...[i, i + 1].map(j => ({ first: .46, skim: .44, low: .2, end: .34 })[places[j].dataset.shot])) + g * .26, sy = tall ? .36 * hero * (1 - g) + g * .12 : 0;
  const a = (far + near) / (near - far), b = 2 * far * near / (near - far), row = (v, m) => [v[0] * m, v[1] * m, v[2] * m, -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]) * m], X = row(r, x), Y = row(u, y), Z = row(f, 1), m = new Float32Array(16);
  for (let j = 0; j < 4; j++) { m[j * 4] = X[j] + Z[j] * sx; m[j * 4 + 1] = Y[j] + Z[j] * sy; m[j * 4 + 2] = -a * Z[j] + (j === 3 ? b : 0); m[j * 4 + 3] = Z[j]; }
  return { m, eye, ray: (px, py) => unit([0, 1, 2].map(j => f[j] + r[j] * (px - sx) / x + u[j] * (py - sy) / y)) };
}
function touch(cam) {
  if (!mouse.inside || DIVE.enter > .02) return null;
  const d = cam.ray(mouse.x / width * 2 - 1, 1 - mouse.y / height * 2), t = -cam.eye[2] / d[2]; if (t < 0) return null;
  const x = cam.eye[0] + d[0] * t, y = cam.eye[1] + d[1] * t, n = Math.round(x), l = Math.floor(y / PY); if (n < 0 || n >= run.steps.length) return null;
  if (y > -.6 && y < 0) return { n }; if (l < 0 || l >= L) return null;
  const v = (y - l * PY - GAP) / PH, u = (x - n) / PW + .5; if (v < 0) return { n, l }; if (u < 0 || u >= 1 || v >= 1) return null;
  return { n, l, i: Math.floor(v * CY) * CX + Math.floor(u * CX), p: [x, y, 0] };
}

function frame(now) {
  if (frozen === null || ++drawn < 3) requestAnimationFrame(frame);
  const gone = Math.min(400, now - last); last = now;
  if (!run || document.hidden) return;
  clock += gone / 1000;
  const t = frozen !== null ? Math.min(+frozen, ends()) : still.matches ? ends() : clock - run.start, seen = !cover.some(c => { const r = c.getBoundingClientRect(); return r.top <= 0 && r.bottom >= innerHeight; });
  tell(t);
  if (!gl) return; if (!seen) { place = null; return; }
  // Nothing moves and nobody is looking for something: draw less often, or not at all.
  const sign = [scrollY, mouse.x, mouse.y, mouse.inside, word, canvas.clientWidth, canvas.clientHeight, sheetDirty, run.steps.length].join(); if (sign !== seenSign) { seenSign = sign; stirred = now; }
  if (still.matches ? now - stirred > 600 : now - stirred > 2500 && t > ends() + 1 && (skip = !skip)) return;
  if (gone > 26 && !(now - stirred > 2500)) slow++; else if (slow > 0) slow -= .5;
  if (slow > 40 && scale > .5) { scale *= .82; slow = 0; width = 0; }          // too much for this machine: fewer pixels
  if (canvas.clientWidth !== width || canvas.clientHeight !== height) { width = canvas.clientWidth; height = canvas.clientHeight; const dpr = Math.min(devicePixelRatio || 1, 2) * scale; canvas.width = width * dpr; canvas.height = height * dpr; gl.viewport(0, 0, canvas.width, canvas.height); }
  const quick = still.matches || frozen !== null || Math.abs(scrollY - wasY) > innerHeight * 1.6, goal = scrolled(); wasY = scrollY;       // a jump by the menu does not fly through everything
  DIVE.enter += (DIVE.goal - DIVE.enter) * (quick ? 1 : .13); DIVE.at += (DIVE.k - DIVE.at) * (quick ? 1 : .11); if (DIVE.enter < .002) DIVE.enter = 0; place = place === null || quick ? goal : place + (goal - place) * .09;
  mouse.sx += ((mouse.inside ? mouse.x / width * 2 - 1 : 0) - mouse.sx) * (quick ? 1 : .05); mouse.sy += ((mouse.inside ? mouse.y / height * 2 - 1 : 0) - mouse.sy) * (quick ? 1 : .05);
  // The view follows the word that is being worked on.
  let n = 0; const N = run.steps.length; while (n + 1 < N && t > when[n * 2 + 2] - .1) n++;
  const wide = width < 760 ? 1.4 : 2.6; let aim = n < run.P ? Math.min(Math.max(n, 0), run.P - 1) * .5 + .8 : n - wide * .55; if (n < run.P) aim = Math.min(aim, Math.max(0, run.P - 1 - wide * .5));
  const mid = run.P - 1; if (DIVE.enter > .02) aim = aim + (mid - aim) * Math.min(1, DIVE.enter * 1.6);
  if (word >= 0) aim = word; else if (goal > .3) aim = Math.max(1, Math.min(aim, N - 1) - (goal < 1.5 ? 9 : 3));
  focus += (aim - focus) * (quick ? 1 : DIVE.enter > .02 ? .14 : word >= 0 ? .07 : .035);
  const cam = camera(clock), found = word < 0 ? touch(cam) : null, idle = t > ends() + 1.2;
  if (found?.p) { hit.splice(0, 3, ...found.p); hit[3] = quick ? 1 : Math.min(1, hit[3] + .1); } else hit[3] *= .88;
  const chosen = word >= 0 ? word : found ? found.n : idle && !quick ? 1 + Math.floor((t - ends()) / 1.7) % (N - 1) : -1;
  mark(chosen); report(found); sheet(now); inside(mid);
  // Inside, scrolling is the clock: the signal reaches each layer just before you do.
  const g = DIVE.enter * DIVE.enter * (3 - 2 * DIVE.enter), step = (1.75 - FAR + DIVE.at * WAY) / DZ, T = t + (when[mid * 2] + (step + 1) * when[mid * 2 + 1] - t) * g;
  const fine = g ? 3 : 1; $('what').style.opacity = Math.max(0, 1 - DIVE.enter * 4);
  let redo = -1; if (!slowly.cache && !g) for (let i = run.P; i < N && when[i * 2] <= t; i++) redo = i;
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  // Only the bars of the words around the view; long stories stay cheap.
  const from = run.first[Math.max(0, Math.floor(focus) - 14)] ?? 0, to = run.first[Math.ceil(focus) + 12] ?? run.bars;
  const fade = still.matches || frozen !== null ? 1 : Math.min(1, (clock - run.start + .2) * 1.6);
  for (const [k, mode, verts, many] of [['chip', gl.TRIANGLE_STRIP, 4, Math.min(MOST, run.done ? N : Math.max(N, run.P)) * L], ['bar', gl.TRIANGLES, 18, to - from], ['wire', gl.TRIANGLE_STRIP, 10 * fine + 2, run.wires], ['word', gl.TRIANGLE_STRIP, 4, wordCount]]) {
    const p = P[k]; gl.useProgram(p.it); gl.bindVertexArray((buffers[k] || buffers.none).vao); const flat = k === 'wire' || k === 'word'; gl[flat ? 'enable' : 'disable'](gl.BLEND); gl.depthMask(!flat);
    gl.uniformMatrix4fv(p.u('view'), false, cam.m); gl.uniform3fv(p.u('eye'), cam.eye); gl.uniform2f(p.u('px'), canvas.width, canvas.height); gl.uniform2fv(p.u('at'), when.subarray(0, (MOST + 1) * 2));
    for (const [u, v] of [['time', T], ['deep', g], ['mid', mid], ['redo', redo], ['chosen', g > .02 ? -1 : chosen], ['count', run.done ? N : 999], ['prompt', run.P], ['fade', fade]]) gl.uniform1f(p.u(u), v); gl.uniform4fv(p.u('hit'), hit); gl.uniform1i(p.u('words'), 0); gl.uniform1i(p.u('fine'), fine);
    if (k === 'bar') { gl.bindBuffer(gl.ARRAY_BUFFER, buffers.bar.b); gl.vertexAttribPointer(0, 4, gl.UNSIGNED_BYTE, false, 8, from * 8); gl.vertexAttribPointer(1, 1, gl.BYTE, true, 8, from * 8 + 4); }
    gl.drawArraysInstanced(mode, 0, verts, many);
  }
  gl.depthMask(true);
}
// The words of the story appear when their column does.
function tell(t) {
  for (const e of $('story').children) { const n = +e.dataset.n; e.classList.toggle('on', n < run.P || t >= (n < run.steps.length ? when[n * 2] : ends()) - .1); }
  if (frozen === null && !still.matches && !touched && ready && demo < 3 && scrollY < innerHeight * .7 && t > ends() + 9) start(DEMO[++demo % DEMO.length]);
}
// What the layer in front of you would say.
let told = '';
function inside(mid) {
  const m = run.steps[mid]; if (!m || !DIVE.enter) return;
  const l = Math.min(L, Math.max(0, Math.floor((1.5 - FAR + DIVE.at * WAY) / DZ + 1))), key = run.id + '.' + l; if (key === told) return; told = key;
  $('in-word').textContent = m.word.trim() || 'start'; const [w, p] = l ? m.mind[l - 1] : ['', 0], last = l === L;
  $('in-layer').textContent = l ? `Layer ${l} of ${L}` : 'Scroll to go in'; $('in-say').textContent = l ? (last ? 'It has decided. The next word is' : 'If it stopped here, the next word would be') : 'It is about to pass through six layers of neurons.';
  $('in-guess').textContent = l ? w.trim() || '↵' : ''; $('in-sure').textContent = l ? `${Math.max(1, Math.round(p * 100))} % sure` : '';
}
let marked = -1, seenSign = '', stirred = 0, skip = false, wasY = 0;
function mark(n) { if (n === marked) return; marked = n; for (const e of $('story').children) e.classList.toggle('mine', +e.dataset.n === n); }
function report(f) {
  const tip = $('tip'); tip.classList.toggle('on', !!f?.p); if (!f?.p) return;
  const c = run.steps[f.n].cells[f.l * F + f.i], v = Math.sign(c) * (c / 127) ** 2 * 2.5;
  tip.textContent = `\u201c${(run.steps[f.n].word.trim() || 'start')}\u201d  layer ${f.l + 1}, neuron ${order ? order[f.l][f.i] : f.i}: ${Math.abs(c) === 127 ? (c > 0 ? 'over 2.5' : 'under \u22122.5') : v.toFixed(2).replace('-', '\u2212')}`;
  const right = mouse.x > innerWidth - 320; tip.style.transform = `translate(${right ? mouse.x - 16 : mouse.x + 16}px, ${mouse.y + 20}px) translateX(${right ? -100 : 0}%)`;
}

// --- the model
const DEMO = ['Once upon a time, a small robot', 'The moon was hungry', 'Why is the sky blue?', 'A tired engineer looked at the computer']; let demo = 0, touched = false, ready = false, brain = null, silent = null, waiting = null;
function start(prompt, surprise) {
  begin(prompt, true); run.start = clock; if (!touched) $('ask').value = prompt; brain.postMessage({ prompt, run: run.id, surprise, ...slowly });
}
const total = [0, 0, 0], mean = { all: [], base: 0 };
function clocked(m) {                                               // real time on this device, up to the first word
  if (!m.n) { total.fill(0); mean.all = []; }
  if (m.n >= m.prompt) {                                            // every later word: what one costs, as written and slowed down
    mean.all.push(m.ms[0] + m.ms[1] + m.ms[2]); const each = [...mean.all].sort((a, b) => a - b)[mean.all.length >> 1], f = v => `<b>${v < 10 ? v.toFixed(1) : Math.round(v)} ms</b>`; if (!each) return;
    if (m.cache) { mean.base = each; $('cost').innerHTML = `Each word after that: ${f(each)}`; } else $('cost').innerHTML = `Each word after that: ${f(each)}` + (mean.base ? `, not ${f(mean.base)}: every earlier word again` : '');
    return;
  } m.ms.forEach((v, i) => { total[i] += v; });
  if (m.n < m.prompt - 1) return;
  const all = total.reduce((a, b) => a + b), n = v => v < 10 ? v.toFixed(1) : Math.round(v); if (!all) return;
  $('ms').textContent = `${n(all)} ms`; ['look', 'fire', 'choose'].forEach((k, i) => { $('t-' + k).textContent = n(total[i]); $('b-' + k).style.flexGrow = Math.max(total[i] / all, .01); }); $('time').classList.add('on');
}
function wake() {
  if (brain) return;
  try { brain = self.BRAIN ? new Worker(URL.createObjectURL(new Blob([self.BRAIN], { type: 'text/javascript' }))) : new Worker('brain.js?v=149b0b0f'); } catch { return; }
  brain.onmessage = ({ data: m }) => {
    if (m.failed) { $('form').hidden = true; return; }
    if (m.ready) { ready = true; order = m.order; document.documentElement.classList.add('ready'); if (waiting) { const w = waiting; waiting = null; start(...w); } else { silent = -1; brain.postMessage({ prompt: DEMO[0], run: -1 }); } return; }
    if (m.run === -1) return clocked(m);                            // the opening again, on this device, only for its times
    if (m.run === run.id) { if (m.prompt) clocked(m); take(m); }
  };
  const packed = self.MODEL && Uint8Array.from(atob(self.MODEL), c => c.charCodeAt(0)).buffer;
  brain.postMessage({ model: packed || new URL('model.bin?v=149b0b0f', location.href).href });
}
let asked = '';
$('form').addEventListener('submit', e => {
  e.preventDefault(); const text = $('ask').value.trim(); if (!text) return $('ask').focus();
  touched = true; const again = text === asked; asked = text; wake(); if (ready) start(text, again); else { waiting = [text, again]; $('story').textContent = 'One moment, the model is still on its way (7 MB).'; }
  if (innerWidth < 760) $('ask').blur();
});
$('nocache').onclick = () => { slowly.cache = !slowly.cache; $('nocache').setAttribute('aria-pressed', !slowly.cache); $('nocache').textContent = slowly.cache ? 'Turn the KV cache off' : 'Turn the KV cache on again'; touched = true; wake(); if (ready) start(run.prompt); };
$('ask').addEventListener('focus', () => { touched = true; wake(); });

addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = !e.target.closest('a, button, input, .quiet, [data-cover]'); });
document.addEventListener('pointerleave', () => { mouse.inside = false; });
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => { if (e.pointerType !== 'mouse') mouse.inside = false; });
$('story').addEventListener('pointerover', e => { const n = +e.target.dataset?.n; word = n && n < run.steps.length ? n : -1; });
$('story').addEventListener('pointerleave', () => { word = -1; });
canvas.addEventListener('webglcontextlost', () => canvas.remove());
if (frozen !== null) for (const k of ['pointermove', 'scroll']) addEventListener(k, () => { drawn = 1; requestAnimationFrame(frame); });

// The opening is a recording of the same model with the same words, so nobody waits for 7 MB.
await document.fonts.load('560 34px "Mona Sans"').catch(() => {});
const packed = self.FIRST ? Uint8Array.from(atob(self.FIRST), c => c.charCodeAt(0)) : await (await fetch('first.bin?v=149b0b0f')).arrayBuffer();
const raw = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
begin(DEMO[0]); { const size = new Uint32Array(raw, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))); let at = 4 + size;
  order = head.order; for (const m of head.steps) { m.cells = new Int8Array(raw, at, L * F); at += L * F; m.look = new Uint8Array(raw, at, L * H * (m.n + 1)); at += m.look.length; take(m); } }
requestAnimationFrame(now => { last = now; run.start = clock; frame(now); canvas.classList.add('on'); });
// The model itself is 7 MB. Computers get it while nothing else is loading; phones and slow lines when somebody taps.
const line = navigator.connection; if (gl && frozen === null && !matchMedia('(pointer: coarse)').matches && !line?.saveData && !/2g|3g/.test(line?.effectiveType || '')) (self.requestIdleCallback || setTimeout)(() => setTimeout(wake, 800), { timeout: 3000 });

// --- helpers
function sub(a, b) { return a.map((v, i) => v - b[i]); }
function unit(a) { const n = Math.hypot(...a); return a.map(v => v / n); }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function program(vert, frag) {
  const it = gl.createProgram(), at = {};
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(it, s); }
  gl.linkProgram(it); if (!gl.getProgramParameter(it, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(it));
  return { it, u: k => at[k] ??= gl.getUniformLocation(it, k) };
}
})();
