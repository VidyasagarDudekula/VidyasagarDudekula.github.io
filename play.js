// Noona's yard: she stands between the card and the line. A small model of her queue; the rules are hers: everybody says how much memory they need; nobody starts
// without room; the first in line keeps its place; a short job may slip past only if that makes nobody wait longer.
(() => {
const $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)');
const yard = $('yard'), card = $('card'), CARD = 12;
const KINDS = [['server', 8, 9, '#33538c'], ['fine-tune', 6, 7, '#8f6c1d'], ['notebook', 2, 5, '#1b7362'], ['training', 7, 8, '#9a4436'], ['benchmark', 3, 4, '#5d4a8a'], ['physics', 5, 6, '#2b6f86'], ['test run', 2, 3, '#1b7362'], ['batch', 9, 6, '#33538c']];
const her = $('her'), LINE = .655, SLOT = .127;
let waved = 0, jobs = [], noona = false, chose = false, next = 0, gap = 0, age = 0, finished = 0, lost = 0, last = 0, width = 0, unit = 0;
function add(gb) {
  if (jobs.filter(j => j.state === 'line').length > 39) return;
  const k = gb ? KINDS.filter(k => Math.abs(k[1] - gb) < 2)[Math.random() * KINDS.filter(k => Math.abs(k[1] - gb) < 2).length | 0] : KINDS[next++ % KINDS.length], e = document.createElement('div');
  gb ||= k[1]; e.className = 'job' + (gb < 4 ? ' low' : ''); e.style.setProperty('--color', k[3]); e.innerHTML = `<b>${k[0]}</b><em>${gb} GB</em>`; yard.append(e);
  jobs.push({ e, gb, need: k[2], did: 0, state: 'line', x: 1.12, y: 0, vy: 0, since: 0, o: 0 });
}
const inside = () => jobs.filter(j => j.state === 'run'), used = () => inside().reduce((a, j) => a + j.gb, 0);
function admit() {
  const line = jobs.filter(j => j.state === 'line' && j.since > .7);
  if (!line.length) return;
  if (!noona) { for (const j of line) enter(j); return; }
  const free = CARD - used(), head = line[0];
  if (head.gb <= free) return enter(head);
  let room = free, soon = 0;                                       // when will the first in line fit?
  for (const j of inside().sort((a, b) => a.need - a.did - b.need + b.did)) { room += j.gb; soon = j.need - j.did; if (room >= head.gb) break; }
  const small = line.slice(1).find(j => j.gb <= free && (j.need < soon - .3 || j.gb + head.gb <= room)); if (small) enter(small);
}
function enter(j) { if (noona) waved = 1.3; j.state = 'run'; j.since = 0; j.high = CARD + 1.2; j.y = Math.max(j.y, 0); }
let shownWaiting = -1, sent = false, seen = false;
function tick(now) {
  if (!seen) return; requestAnimationFrame(tick);
  const many = jobs.filter(j => j.state === 'line').length, real = Math.min(.05, (now - last) / 1000), dt = real * (many > 5 ? Math.min(2.2, 1 + (many - 5) * .12) : 1); last = now;      // a long line goes a bit faster
  if (!dt || dt < 0) return;
  if (yard.clientWidth !== width || !unit) { width = yard.clientWidth; unit = (yard.clientHeight - 46) / (CARD + 2.4); card.style.height = CARD * unit + 'px'; }
  age += dt; gap -= dt;
  if (gap < 0 && jobs.filter(j => j.state === 'line').length < (sent ? 1 : 3)) { add(); gap = noona ? 2.1 : 1.9; }
  if (!chose && !noona && age > 11) mode(true);
  admit();
  // Inside, jobs stand on each other; outside, they stand in line. Each moves to its place, and falls if there is nothing under it.
  // A long line stands closer together, like books on a shelf.
  let floor = 0, i = 0; const cw = .4, queue = jobs.filter(j => j.state === 'line').length, tight = Math.min(SLOT, (1 - LINE - SLOT + .006) / Math.max(1, queue - 1)); waved -= dt; her.classList.toggle('come', waved > 0);
  for (const j of jobs) {
    j.since += dt;
    if (j.state === 'run') {
      const over = floor + j.gb > CARD + .01;
      const home = Math.abs(j.x) < .004; j.x += (0 - j.x) * Math.min(1, dt * 9);
      if (!home && j.x > .02) j.y += (Math.max(floor + .4, j.y > floor ? j.y : floor + .4) - j.y) * Math.min(1, dt * 10);
      else { j.vy += 60 * dt; j.y -= j.vy * dt; if (j.y <= floor) { j.y = floor; j.vy = 0; if (over) { j.state = 'dead'; j.since = 0; lost++; j.e.classList.add('dead'); j.e.innerHTML = '<b>out of memory</b>'; j.e.style.setProperty('--done', 0); card.classList.add('full'); setTimeout(() => card.classList.remove('full'), 700); say(); } } }
      if (j.state === 'run') { floor += j.gb; if (j.y - floor + j.gb < .02) j.did += dt; j.e.style.setProperty('--done', Math.min(1, j.did / j.need)); if (j.did >= j.need) { j.state = 'gone'; j.since = 0; finished++; say(); } }
    } else if (j.state === 'line') { j.x += (LINE + i++ * tight - j.x) * Math.min(1, dt * 7); j.y += (0 - j.y) * Math.min(1, dt * 8); j.o = Math.min(1, j.o + dt * 4); }
    else { j.o -= dt * (j.state === 'dead' ? (j.since > .7 ? 3 : 0) : 2.2); if (j.state === 'gone') j.x -= dt * .2; else if (j.since > .5) { j.vy += 50 * dt; j.x += dt * .5; j.y -= j.vy * dt * .5; } }
    const inn = Math.max(0, Math.min(1, 1 - j.x / .5)), thin = SLOT - .018, wide = j.state === 'line' ? thin : j.state === 'run' ? thin + (cw - thin) * inn : cw;
    j.e.style.width = wide * width - (j.state === 'line' ? 0 : 4) * inn + 'px'; j.e.style.height = Math.max(4, j.gb * unit - 3) + 'px';
    j.e.style.transform = `translate(${j.x * width + 2 * inn}px, ${-Math.max(j.y, -3) * unit}px)`; j.e.style.opacity = Math.max(0, j.state === 'line' ? j.o : Math.min(1, j.o || 1));
    j.e.classList.toggle('thin', wide < .3); j.e.style.zIndex = j.state === 'line' ? Math.max(0, 39 - i) : 10 + Math.round(j.y);
  }
  const w = jobs.filter(j => j.state === 'line').length; if (w !== shownWaiting) { shownWaiting = w; $('waiting').textContent = noona && w ? `${w} waiting` : ''; }
  jobs = jobs.filter(j => { const keep = j.state === 'run' || j.state === 'line' || j.o > 0; if (!keep) j.e.remove(); return keep; });
}
function say() { $('score').innerHTML = `<b>${finished}</b> finished, <b${lost ? ' class="bad"' : ''}>${lost}</b> crashed. ${noona ? 'The first in line keeps its place; a short job may slip past if nobody waits longer for it.' : 'Everyone starts at once, and whoever finds no memory left dies.'}`; }
function mode(on) {
  noona = on; her.classList.toggle('here', on); finished = lost = 0; $('with').setAttribute('aria-pressed', on); $('without').setAttribute('aria-pressed', !on); say();
}
for (const [b, f] of [[$('ten'), () => { for (let k = 0; k < 10; k++) setTimeout(add, k * 110); }]]) b.onclick = () => { sent = true; f(); };
$('with').onclick = () => { chose = true; mode(true); }; $('without').onclick = () => { chose = true; mode(false); };
for (const b of document.querySelectorAll('[data-gb]')) b.onclick = () => { sent = true; add(+b.dataset.gb); };
say();
if (still.matches) mode(true);
new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) { last = performance.now(); requestAnimationFrame(tick); } }).observe(yard);

// BotBunk's house: two pictures of the same rooms, lamps off and lamps on, and faces that look at you.
const FACES = {'write': ['#f4e6d0', [0.15135, 0.22745], [0.22824, 0.22726], [0.1522, 0.30746]], 'review': ['#f2b843', [0.50647, 0.25975], [0.58269, 0.26557], [0.50371, 0.34182]], 'wait': ['#f4e6d0', [0.72621, 0.37425], [0.72979, 0.2946], [0.76063, 0.37694]], 'ask': ['#f2b843', [0.17295, 0.64614], [0.25578, 0.63151], [0.17856, 0.73561]], 'find': ['#f4e6d0', [0.41502, 0.65707], [0.47883, 0.65049], [0.41433, 0.73043]]};
const ROOMS = {
  write: [[[.0808, .12735], [.35863, .12943], [.36022, .47038], [.08564, .47807]], 'Writing', 'One agent does the task you gave in your own words.'],
  review: [[[.39194, .12968], [.6528, .13163], [.65113, .46224], [.39315, .46946]], 'Reviewing', 'A second one reads the change, and sends it back if it must.'],
  wait: [[[.68411, .13187], [.92949, .1337], [.92495, .45458], [.68211, .46137]], 'Waiting', 'It starts when there is something for it to do.'],
  ask: [[[.08642, .5344], [.36047, .52517], [.36202, .85733], [.09114, .87583]], 'Needs you', 'It has a question. You answer from your Mac, and it goes on.'],
  find: [[[.39335, .52406], [.65087, .51538], [.64924, .83773], [.39453, .85512]], 'Researching', 'It looks for the answer and shows its evidence, on your graphics card if you allow it.'],
  done: [[[.68179, .51434], [.92422, .50617], [.91979, .81925], [.67984, .83564]], 'Ready', 'Written, checked and reviewed. You decide when it comes in.'] };
const W = 2000, HT = 1300, house = $('house'), eye = (x, r = 5.2, h = 7.4) => `<ellipse class="lid" cx="${x}" cy="0" rx="${r}" ry="${h}"/>`;
const LOOK = { write: eye(-13, 4.4, 5) + eye(13, 4.4, 5) + '<path d="M-5 10q5 4 10 0"/>', review: eye(-13) + '<path d="M7 1h12"/><path d="M-4 11h8"/>', wait: '<path d="M-18 1q5 5 10 0M8 1q5 5 10 0M-3 10q3 2.500 6 0"/>', ask: eye(-13, 6, 8.6) + eye(13, 6, 8.6) + '<ellipse cx="0" cy="13" rx="3.600" ry="3"/>', find: eye(-13, 6.4, 6.4) + eye(13, 4.4, 5.4) + '<path d="M-5 11q5 3 10 0"/>' };
const px = p => [p[0] * W, p[1] * HT], poly = r => r.map(p => px(p).join()).join(' ');
house.innerHTML = '<img src="bunk-dark.webp?v=88f6ed73" loading="lazy" alt="A small red house with six rooms. In them, little robots write, review, sleep, raise a hand and study a graphics card; the last door is closed, with a sign on its handle.">' +
  Object.entries(ROOMS).map(([k, [r]]) => { const c = r.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]); return `<img class="lit" data-room="${k}" src="bunk-lit.webp?v=88f6ed73" loading="lazy" alt="" style="clip-path:polygon(${r.map(p => p.map((v, i) => ((c[i] + (v - c[i]) * 1.07) * 100).toFixed(2) + '%').join(' ')).join()})">`; }).join('') +
  `<svg viewBox="0 0 ${W} ${HT}">` + Object.entries(FACES).map(([k, [color, a, b, c]]) => { const [A, B, C] = [a, b, c].map(px); return `<g transform="matrix(${(B[0] - A[0]) / 60} ${(B[1] - A[1]) / 60} ${(C[0] - A[0]) / 42} ${(C[1] - A[1]) / 42} ${A[0]} ${A[1]}) translate(30 20)" fill="${color}"><g class="eyes" data-face="${k}">${LOOK[k].replaceAll('<path', `<path fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round"`)}</g></g>`; }).join('') +
  Object.entries(ROOMS).map(([k, [r, name, what]]) => `<polygon class="spot" tabindex="0" role="button" aria-label="${name}. ${what}" data-room="${k}" points="${poly(r)}"/>`).join('') + '</svg>';
const names = Object.keys(ROOMS); let over = null, tour = -1, woke = false;
// The one that needs you waves: four more pictures of that room, shown one after the other.
const box = ROOMS.ask[0], X0 = Math.min(...box.map(p => p[0])) - .01, X1 = Math.max(...box.map(p => p[0])) + .01, Y0 = Math.min(...box.map(p => p[1])) - .01, Y1 = Math.max(...box.map(p => p[1])) + .01;
const c0 = box.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]), waves = [-1, -.5, .5, 1].map(v => { const i = new Image(); i.className = 'wave'; i.loading = 'lazy'; i.alt = ''; i.src = self.WAVES?.[v] || `wave${v}.webp?v=88f6ed73`;
  i.style.cssText = `left:${X0 * 100}%;top:${Y0 * 100}%;width:${(X1 - X0) * 100}%;clip-path:polygon(${box.map(p => [((c0[0] + (p[0] - c0[0]) * 1.03) - X0) / (X1 - X0), ((c0[1] + (p[1] - c0[1]) * 1.03) - Y0) / (Y1 - Y0)].map(v => v * 100 + '%').join(' ')).join()})`; house.querySelector('svg').before(i); return [v, i]; });
const SWING = [0, .5, 1, 1, .5, 0, -.5, -1, -1, -.5]; let swing = 0;
setInterval(() => { const lit = woke && !still.matches && (over ? over === 'ask' : tour >= 3); swing = lit ? swing + 1 : 0; const p = swing % 50, v = lit && p < 30 ? SWING[p % 10] : 0; for (const [k, i] of waves) i.classList.toggle('now', k === v); }, 85);
function show() {
  const on = over || names[Math.max(tour, 0) % 6];
  for (const i of house.querySelectorAll('.lit')) { const n = names.indexOf(i.dataset.room); i.classList.toggle('on', over ? i.dataset.room === over : n <= tour); i.classList.toggle('half', !!over && i.dataset.room !== over); }
  $('room').innerHTML = `<b>${ROOMS[on][1]}</b>${ROOMS[on][2]}`;
}
function walk() { if (!woke) return; if (!over) { tour++; show(); } if (woke) setTimeout(walk, tour < 5 ? 700 : 3200); }
new IntersectionObserver(([e]) => { if (e.isIntersecting && !woke) { woke = true; if (still.matches) { tour = 5; show(); } else setTimeout(walk, 300); } else if (!e.isIntersecting) { woke = false; if (e.boundingClientRect.top > 0) { tour = -1; show(); } } }, { threshold: .3 }).observe(house);
for (const s of house.querySelectorAll('.spot')) { const go = () => { over = s.dataset.room; show(); }, off = () => { over = null; show(); }; s.addEventListener('pointerenter', go); s.addEventListener('focus', go); s.addEventListener('pointerleave', off); s.addEventListener('blur', off); s.addEventListener('click', go); }
{ const f = (cls, [a, b, c], mood) => { const P = p => [p[0] * 760, p[1] * 1240], [A, B, C] = [a, b, c].map(P); return `<g class="${cls}" transform="matrix(${(B[0] - A[0]) / 60} ${(B[1] - A[1]) / 60} ${(C[0] - A[0]) / 42} ${(C[1] - A[1]) / 42} ${A[0]} ${A[1]}) translate(30 21)" fill="#f7ead6"><g class="gaze">${eye(-12, 4.6, 6.4) + eye(12, 4.6, 6.4)}<path fill="none" stroke="#f7ead6" stroke-width="2.600" stroke-linecap="round" d="${mood}"/></g></g>`; };
  $('face').innerHTML = f('stop', [[.26163, .27268], [.59938, .28251], [.25165, .41521]], 'M-19 -12l12 3M19 -12l-12 3M-4 13h8') + f('wave', [[.23214, .28431], [.56911, .27108], [.24741, .42661]], 'M-18 -11q6 -4 11 -1M18 -11q-6 -4 -11 -1M-5 11q5 5 10 0'); }
const gazes = document.querySelectorAll('.gaze');
addEventListener('pointermove', e => {
  const n = her.getBoundingClientRect(); if (n.bottom > 0 && n.top < innerHeight) { const dx = e.clientX - n.left - n.width / 2, dy = e.clientY - n.top - n.height * .3, d = Math.hypot(dx, dy) + 60; for (const g of gazes) g.style.transform = `translate(${dx / d * 7}px, ${dy / d * 5}px)`; }
  const r = house.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
  for (const g of house.querySelectorAll('[data-face]')) { if (g.dataset.face === 'wait') continue; const f = FACES[g.dataset.face], dx = e.clientX - r.left - (f[1][0] + .04) * r.width, dy = e.clientY - r.top - (f[1][1] + .04) * r.height, d = Math.hypot(dx, dy) + 60; g.style.transform = `translate(${dx / d * 7}px, ${dy / d * 5}px)`; }
}, { passive: true });
show();

// The menu: where you are, and how far through it.
const links = [...document.querySelectorAll('#menu a')].map(a => [a, document.querySelector(a.hash)]), colors = { noona: '#0f1417', botbunk: '#170d0a' }; let queued = false;
function read() {
  queued = false; let bar = '';
  for (const [a, s] of links) { const r = s.getBoundingClientRect(), y = innerHeight * .4, here = r.top <= y && r.bottom > y; a.classList.toggle('here', here); if (here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); a.style.setProperty('--read', here ? Math.min(1, Math.max(.12, (y - r.top) / (r.height - innerHeight * .2))) : 0); if (r.top <= 30 && r.bottom > 30) bar = colors[s.id] || ''; }
  document.querySelector('header').style.setProperty('--bar', bar || '#0c0808');
}
addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(read); } }, { passive: true }); addEventListener('resize', read); read();
})();
