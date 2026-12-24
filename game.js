// Lampyres : jeu original. Tout le décor, les personnages et les sons sont générés ici.
{
const $ = id => document.getElementById(id);
const fail = () => { $('fail').hidden = false; };

/* ---------- Réglages ---------- */
// Chaque arène est un quart de plan (10 x 10), reflété pour former 19 x 19 cases. # = mur
const MAPS = [
  { name: 'Verger', wall: 0x2f8f63, ground: 0x1b5a4c, sky: ['#04222f', '#1f7f80'], q: ['##########', '#.........', '#.##..#...', '#.#......#', '#....##...', '#..#......', '#..#..#.#.', '#.......#.', '#..##.....', '#......#..'] },
  { name: 'Canaux', wall: 0x3b87a8, ground: 0x15506a, sky: ['#071d3a', '#2c88a8'], q: ['##########', '#.........', '#.###.##..', '#.#....#..', '#...#.....', '#.#.##.##.', '#.#.......', '#...##.#.#', '#.#....#..', '#...#.....'] },
  { name: 'Cloître', wall: 0xc06a4e, ground: 0x6b3a3c, sky: ['#2a1230', '#d2694f'], q: ['##########', '#.........', '#.####.###', '#.#.......', '#.#.##.#..', '#.....#...', '#.##.....#', '#.....##..', '#.#.#.....', '#.........'] },
];
// mag : balles par chargeur, load : secondes pour recharger (cost : seulement pour les bots)
// spread : dispersion à la hanche, aimed : en visant, semi : un tir par appui
const ARMS = [
  { name: 'Pistolet', dmg: 20, wait: .2, cost: 7, n: 1, spread: .014, aimed: .002, size: .032, semi: true, kick: 1.15, mag: 12, load: 1.3 },
  { name: 'Rafale', dmg: 9, wait: .09, cost: 3, n: 1, spread: .026, aimed: .009, size: .026, kick: .55, mag: 30, load: 2 },
  { name: 'Sniper', dmg: 75, wait: 1.3, cost: 34, n: 1, spread: .045, aimed: 0, size: .08, kick: 1.8, mag: 5, load: 2.5 },
];
const PISTOL = 0, BURST = 1, SNIPER = 2;
const LEVELS = [
  { name: 'Doux', err: .13, react: .75, turn: 2.6, speed: 3.6 },
  { name: 'Vifs', err: .075, react: .42, turn: 4.2, speed: 4.5 },
  { name: 'Féroces', err: .04, react: .2, turn: 7, speed: 5.2 },
];
const COLORS = [0xffe45c, 0xff6352, 0x6df0c2, 0xff9ad5, 0x5cc8ff, 0xffffff];
const TEAMS = ['Citron', 'Corail'];
const NAMES = ['Mèche', 'Braise', 'Tison', 'Falot', 'Quinquet'];
const OPTS = {
  cam: ['Arène virtuelle', 'Avec la caméra'],
  mode: ['Chacun pour soi', 'Équipes'],
  map: MAPS.map(m => m.name),
  time: ['2 min', '4 min'],
};
const N = 19, C = 4, WALL_H = 3.6, EYE = 1.5;

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
let prefs = { cam: 1, mode: 0, map: 0, name: '', time: 0, zoom: 1, pos: {}, sens: 1, sound: true, wins: 0, best: 0 };
try { prefs = Object.assign(prefs, JSON.parse(localStorage.getItem('lampyres') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('lampyres', JSON.stringify(prefs)); } catch (e) {} };

/* ---------- Grille ---------- */
let grid = [];
const buildGrid = q => {
  grid = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++)
    grid.push(q[z < 10 ? z : 18 - z][x < 10 ? x : 18 - x] === '#');
};
const cell = v => Math.round(v / C) + 9;
const pos = c => (c - 9) * C;
const wallAt = (x, z) => { const a = cell(x), b = cell(z); return a < 0 || b < 0 || a >= N || b >= N || grid[b * N + a]; };
const blocked = (x, z, r) => wallAt(x - r, z - r) || wallAt(x + r, z - r) || wallAt(x - r, z + r) || wallAt(x + r, z + r);
// Distance parcourue par un rayon avant un mur ou le sol
const reach = (o, d, max = 70) => {
  if (d.y < 0) max = Math.min(max, -o.y / d.y);
  for (let t = 0; t < max; t += .12) {
    if (o.y + d.y * t < WALL_H && wallAt(o.x + d.x * t, o.z + d.z * t)) return t;
  }
  return max;
};
const sees = (a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  for (let t = 0; t < l; t += .4) if (wallAt(a.x + dx / l * t, a.z + dz / l * t)) return false;
  return true;
};
// Prochaine case vers le but : parcours en largeur depuis le but
const step = (from, to) => {
  if (from === to) return to;
  const seen = new Uint8Array(N * N), q = [to]; seen[to] = 1;
  for (let i = 0; i < q.length; i++) for (const d of [1, -1, N, -N]) {
    const n = q[i] + d;
    if (n === from) return q[i];
    if (n >= 0 && n < N * N && !seen[n] && !grid[n]) { seen[n] = 1; q.push(n); }
  }
  return from;
};
const cellOf = e => cell(e.z) * N + cell(e.x);

/* ---------- Son ---------- */
let ac;
const tone = (f, to, len, type = 'triangle', vol = .12) => {
  if (!prefs.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
  } catch (e) {}
};
// Souffle filtré : claquement des tirs et des impacts
let hiss;
const noise = (f, len, vol) => {
  if (!prefs.sound || !ac) return;
  if (!hiss) { hiss = ac.createBuffer(1, ac.sampleRate * .5, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = hiss; q.type = 'lowpass'; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(120, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  s.connect(q).connect(g).connect(ac.destination); s.start(t); s.stop(t + len);
};
/* Détonations fabriquées ici, échantillon par échantillon :
   claquement (aigu, très bref) + souffle grave + traîne et échos du lieu + pièces métalliques */
const SHOTS = [
  { len: .75, crack: 1, crackT: .006, body: 1.3, bodyT: .045, cut: 2600, thump: .9, f: [210, 70], thumpT: .05, tail: .2, tailT: .16, echo: [[.055, .16], [.11, .09]], clank: .1 },
  { len: .6, crack: 1.1, crackT: .0045, body: 1, bodyT: .034, cut: 3400, thump: .7, f: [170, 62], thumpT: .042, tail: .17, tailT: .13, echo: [[.05, .13], [.095, .07]], clank: .16 },
  { len: 2, crack: 1.3, crackT: .009, body: 1.7, bodyT: .1, cut: 1900, thump: 1.5, f: [130, 34], thumpT: .15, tail: .42, tailT: .5, echo: [[.13, .3], [.29, .2], [.52, .12]], clank: .06 },
  { len: 2.1, crack: .5, crackT: .012, body: 2, bodyT: .2, cut: 900, thump: 2, f: [95, 26], thumpT: .3, tail: .6, tailT: .55, echo: [[.16, .25], [.36, .15]], clank: 0 }, // grenade
];
const CLANKS = [[[1900, 3130, 4720], .035, .5], [[1240, 2210, 3890, 5600], .05, 1], [[1560, 2740, 4310], .04, .8]]; // chargeur sorti, inséré, culasse
let bank = null, bus = null;
function peak(d, to) { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= to / (m || 1); return d; }
function makeShot(q, sr) {
  const n = Math.ceil(q.len * sr), d = new Float32Array(n), rnd = () => Math.random() * 2 - 1; let last = 0, b1 = 0, b2 = 0, t1 = 0, t2 = 0, ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, w = rnd(), hp = w - last; last = w;
    const kb = 1 - Math.exp(-6.283 * (180 + q.cut * Math.exp(-t / (q.bodyT * 1.6))) / sr); b1 += (w - b1) * kb; b2 += (b1 - b2) * kb;
    const kt = 1 - Math.exp(-6.283 * (160 + 1100 * Math.exp(-t / q.tailT)) / sr); t1 += (rnd() - t1) * kt; t2 += (t1 - t2) * kt;
    ph += 6.283 * (q.f[1] + (q.f[0] - q.f[1]) * Math.exp(-t / (q.thumpT * .5))) / sr;
    let v = hp * .6 * q.crack * Math.exp(-t / q.crackT) + b2 * 2.4 * q.body * Math.exp(-t / q.bodyT) + Math.sin(ph) * q.thump * Math.exp(-t / q.thumpT) + t2 * 5 * q.tail * (1 - Math.exp(-t / .015)) * Math.exp(-t / q.tailT);
    if (q.clank && t > .028) v += q.clank * Math.exp(-(t - .028) / .02) * (Math.sin(t * 14200) + Math.sin(t * 21900) * .7 + w * .5);
    d[i] = Math.tanh(v * 1.5);
  }
  const dry = d.slice(); // échos : copies assourdies
  for (const [at, g] of q.echo) { let l = 0; const o = Math.round(at * sr); for (let i = o; i < n; i++) { l += (dry[i - o] - l) * .16; d[i] += l * g * 2; } }
  for (let i = 0, k = Math.round(.04 * sr); i < k; i++) d[n - 1 - i] *= i / k; // fin sans clic
  return peak(d, .95);
}
function makeClank([fs, T, g], sr) {
  const d = new Float32Array(Math.ceil(.22 * sr)); let l = 0;
  for (const [at, k] of [[0, .6], [.045, 1]]) for (let i = Math.round(at * sr); i < d.length; i++) {
    const t = i / sr - at, w = Math.random() * 2 - 1; l += (w - l) * .5;
    d[i] += k * (fs.reduce((a, f, j) => a + Math.sin(6.283 * f * t + j) / (j + 1.5), 0) * Math.exp(-t / T) * .5 + l * Math.exp(-t / .007) + Math.sin(6.283 * 190 * t) * Math.exp(-t / .02) * .6);
  }
  return peak(d, .9 * g);
}
function wakeAudio() {
  if (!prefs.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
    if (bank) return;
    bus = ac.createDynamicsCompressor(); bus.threshold.value = -14; bus.ratio.value = 6; bus.attack.value = .002; bus.release.value = .12; bus.connect(ac.destination);
    const buf = d => { const b = ac.createBuffer(1, d.length, ac.sampleRate); b.copyToChannel(d, 0); return b; };
    bank = { shots: SHOTS.map(q => buf(makeShot(q, ac.sampleRate))), clanks: CLANKS.map(q => buf(makeClank(q, ac.sampleRate))) };
  } catch (e) {}
}
// far : 0 tout près, 1 loin (plus sourd)
function play(b, vol, far = 0) {
  if (!prefs.sound || !b) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = .96 + Math.random() * .08; g.gain.value = Math.min(1, vol);
  if (far) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 7000 - far * 5200; s.connect(f).connect(g); } else s.connect(g);
  g.connect(bus); s.start();
}
const armTone = (i, vol, far = 0) => { wakeAudio(); if (bank) play(bank.shots[i], vol * 6.5, far); };
const clank = i => { wakeAudio(); if (bank) play(bank.clanks[i], .5); };
addEventListener('pointerdown', wakeAudio);

/* ---------- Rendu ---------- */
if (!window.THREE) fail(); else {
let gl;
try { gl = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true }); } catch (e) { fail(); }
if (gl) {
let ratio = Math.min(devicePixelRatio || 1, 1.5); gl.setPixelRatio(ratio);
gl.outputEncoding = THREE.sRGBEncoding;
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(72, 1, .05, 220);
cam.rotation.order = 'YXZ';
scene.add(cam);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const paint = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
};
const glowTex = paint(64, 64, g => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(.3, 'rgba(255,255,255,.3)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
});
// Feuillage / pierre : larges touches claires et sombres, teintées par la couleur de l'arène
const leafTex = paint(256, 256, (g, w) => {
  g.fillStyle = '#a5a5a5'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 520; i++) {
    const s = 110 + Math.random() * 145 | 0;
    g.fillStyle = `rgb(${s},${s},${s})`;
    g.save(); g.translate(Math.random() * w, Math.random() * w); g.rotate(Math.random() * 6.3);
    g.beginPath(); g.ellipse(0, 0, 13, 5, 0, 0, 7); g.fill(); g.restore();
  }
});
const glow = (color, size, op = .8) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.set(size, size, 1); return s;
};
const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; };
const lam = (color, emissive = 0, k = 1) => new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity: k });

const hemi = new THREE.HemisphereLight(0xbfeef0, 0x1b3a3a, .85);
const moonLight = new THREE.DirectionalLight(0xfff1cf, .75);
moonLight.position.set(-30, 50, 20);
scene.add(hemi, moonLight);

let world = new THREE.Group(), blooms = [];
// Petit studio lumineux, seulement pour les reflets du métal
const env = (() => {
  const sc = new THREE.Scene(), pan = (w, h, x, y, z, k, c = 0xffffff) => { const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }), x, y, z, sc); m.lookAt(0, 0, 0); };
  mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 0x1c2a2e, side: THREE.BackSide }), 0, 0, 0, sc);
  pan(9, 3, 0, 9, 0, 9); pan(2, 9, -9, 2, -3, 5, 0xbfe6ff); pan(1.2, 9, 9, 1, 2, 6, 0xffe2b8); pan(10, 1, 0, 1, 9, 2.5); pan(10, 4, 0, -9, 0, .5, 0x5f7f72);
  const g = new THREE.PMREMGenerator(gl), t = g.fromScene(sc, .03).texture; g.dispose(); return t;
})();
// Grain fin, traces de doigts et micro-rayures d'une surface traitée
const wearTex = paint(512, 512, (g, w) => {
  g.fillStyle = '#d2d2d2'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = Math.random() * w, R = 30 + Math.random() * 90, q = g.createRadialGradient(x, y, 0, x, y, R), v = Math.random() < .5 ? '255,255,255' : '70,70,70'; q.addColorStop(0, `rgba(${v},.16)`); q.addColorStop(1, `rgba(${v},0)`); g.fillStyle = q; g.fillRect(0, 0, w, w); }
  for (let i = 0; i < 24000; i++) { const v = 130 + Math.random() * 125 | 0; g.fillStyle = `rgba(${v},${v},${v},.4)`; g.fillRect(Math.random() * w, Math.random() * w, 1.4, 1.4); }
  for (let i = 0; i < 46; i++) { g.strokeStyle = `rgba(255,255,255,${.12 + Math.random() * .3})`; g.lineWidth = .5; const x = Math.random() * w, y = Math.random() * w, a = Math.random() * 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34); g.stroke(); }
});
wearTex.wrapS = wearTex.wrapT = THREE.RepeatWrapping;
const std = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, envMap: env, ...extra });
const worn = { map: wearTex, roughnessMap: wearTex, bumpMap: wearTex, bumpScale: .0006 };
const STEEL = std(0x2b2f33, .9, .5, worn), ALU = std(0xa9afb2, .95, .4, worn), BRASS = std(0xb98a45, 1, .36, worn), PAINT = std(0x3a3e3f, .55, .62, worn);
const foldTex = paint(256, 256, (g, w) => {
  g.fillStyle = '#8f938c'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 34; i++) { const y = Math.random() * w, h = 5 + Math.random() * 15, a = Math.random() * 14 - 7; for (const [o, c] of [[0, 'rgba(20,24,20,.5)'], [h * .6, 'rgba(235,240,225,.3)']]) { g.strokeStyle = c; g.lineWidth = h * .5; g.beginPath(); g.moveTo(-10, y + o); g.bezierCurveTo(w * .3, y + a + o, w * .6, y - a + o, w + 10, y + o); g.stroke(); } }
  for (let i = 0; i < w; i += 2) { g.fillStyle = i % 4 ? 'rgba(0,0,0,.13)' : 'rgba(255,255,255,.07)'; g.fillRect(i, 0, 1, w); g.fillRect(0, i, w, 1); }
});
foldTex.wrapS = foldTex.wrapT = THREE.RepeatWrapping;
const SAND = std(0x8a7a5e, .05, .82, worn), RUBBER = std(0x141617, 0, .9, worn), EDGE = std(0x868d91, 1, .34, worn), CLOTH = new THREE.MeshLambertMaterial({ color: 0x4a5240, map: foldTex }), GLOVE = std(0x191b1c, 0, .85, { ...worn, envMapIntensity: .55 }), PAD = std(0x3b3f3e, 0, .7, worn);
const DARK = std(0x0d2b33, .55, .45), DARK2 = std(0x55676c, .95, .35);
const bloomGeo = new THREE.SphereGeometry(.3, 12, 9), petalGeo = new THREE.SphereGeometry(.34, 10, 7);
petalGeo.scale(.4, .14, .7); petalGeo.translate(0, 0, .3);

function buildWorld(m) {
  scene.remove(world);
  world.traverse(o => { if (o.userData.own) { o.geometry.dispose(); o.material.dispose(); if (o.material.map && o.material.map !== leafTex) o.material.map.dispose(); } });
  world = new THREE.Group(); scene.add(world); blooms = [];
  buildGrid(m.q);
  const own = o => { o.userData.own = true; world.add(o); return o; };
  scene.fog = new THREE.Fog(m.sky[1], 18, 88);

  const sky = own(mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.MeshBasicMaterial({
    side: THREE.BackSide, fog: false, map: paint(1024, 512, (g, w, h) => {
      const r = g.createLinearGradient(0, 0, 0, h * .54); r.addColorStop(0, m.sky[0]); r.addColorStop(1, m.sky[1]);
      g.fillStyle = r; g.fillRect(0, 0, w, h); g.fillStyle = '#fff';
      for (let i = 0; i < 240; i++) { g.globalAlpha = .25 + Math.random() * .7; const s = Math.random() * 1.5 + .4; g.fillRect(Math.random() * w, Math.random() * h * .42, s, s); }
      g.globalAlpha = .55; g.fillStyle = m.sky[0];
      g.beginPath(); g.moveTo(0, h * .52);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (.462 + .022 * Math.sin(x * Math.PI * 6 / w) + .012 * Math.sin(x * Math.PI * 22 / w)));
      g.lineTo(w, h * .52); g.fill();
    }),
  })));
  sky.rotation.y = 1;
  const moon = mesh(new THREE.CircleGeometry(9, 40), new THREE.MeshBasicMaterial({ color: 0xfff3c9, fog: false }), 28, 46, -118); own(moon); moon.lookAt(0, 0, 0);
  const halo = glow(0xfff3c9, 64, .4); halo.material.fog = false; halo.position.set(28.6, 47, -121); world.add(halo);

  const gt = leafTex.clone(); gt.needsUpdate = true; gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(26, 26);
  const floor = own(mesh(new THREE.PlaneGeometry(N * C, N * C), new THREE.MeshLambertMaterial({ color: m.ground, map: gt })));
  floor.rotation.x = -Math.PI / 2;

  const walls = []; grid.forEach((w, i) => w && walls.push([pos(i % N), pos(i / N | 0)]));
  const M = new THREE.Matrix4();
  const many = (geo, mat, list, y) => {
    const im = own(new THREE.InstancedMesh(geo, mat, list.length));
    list.forEach(([x, z, s = 1, r = 0], i) => { M.makeRotationY(r).scale(V(s, s, s)).setPosition(x, y, z); im.setMatrixAt(i, M); });
    im.frustumCulled = false;
  };
  many(new THREE.BoxGeometry(C, WALL_H, C), new THREE.MeshLambertMaterial({ color: m.wall, map: leafTex }), walls, WALL_H / 2);
  many(new THREE.BoxGeometry(C + .16, .3, C + .16), lam(m.ground, m.ground, .4), walls, .15);
  many(new THREE.BoxGeometry(C + .1, .14, C + .1), new THREE.MeshBasicMaterial({ color: m.sky[1] }), walls, WALL_H);

  const tufts = [];
  grid.forEach((w, i) => { if (!w) for (let k = 0; k < 3; k++) tufts.push([pos(i % N) + Math.random() * 3.6 - 1.8, pos(i / N | 0) + Math.random() * 3.6 - 1.8, .5 + Math.random() * .7, Math.random() * 6]); });
  many(new THREE.ConeGeometry(.16, .5, 4), lam(m.wall, m.wall, .25), tufts, .2);

  // Fleurs de lumière : au centre et dans chaque quart
  if (m.bare) return;
  for (const [x, z] of [[9, 9], [5, 5], [13, 5], [5, 13], [13, 13]]) {
    let best = 0, bd = 99;
    grid.forEach((w, i) => { const d = Math.hypot(i % N - x, (i / N | 0) - z); if (!w && d < bd) { bd = d; best = i; } });
    const g = new THREE.Group(); g.position.set(pos(best % N), 0, pos(best / N | 0));
    mesh(new THREE.CylinderGeometry(.05, .08, .8, 6), lam(0x3da06b), 0, .4, 0, g);
    const head = new THREE.Group(); head.position.y = .95; g.add(head);
    const pm = lam(0xff8d7e, 0xff6352, .35);
    for (let k = 0; k < 7; k++) { const p = mesh(petalGeo, pm, 0, 0, 0, head); p.rotation.y = k * Math.PI * 2 / 7; }
    mesh(bloomGeo, new THREE.MeshBasicMaterial({ color: 0xfff6c4 }), 0, .1, 0, head);
    const gg = glow(0xffd98a, 3.2, .6); head.add(gg);
    world.add(g); blooms.push({ x: g.position.x, z: g.position.z, cell: best, head, wait: 0 });
  }
}

const paperTex = paint(256, 128, (g, w, h) => { // papier de riz : fibres et baleines
  g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) { g.strokeStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '120,95,60'},.22)`; g.lineWidth = .7; const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 8, y + Math.random() * 14 - 7, x + Math.random() * 24, y + Math.random() * 16 - 8); g.stroke(); }
  for (let x = 0; x < w; x += 16) { const l = g.createLinearGradient(x, 0, x + 16, 0); l.addColorStop(0, 'rgba(70,50,30,.42)'); l.addColorStop(.18, 'rgba(70,50,30,0)'); l.addColorStop(1, 'rgba(70,50,30,.12)'); g.fillStyle = l; g.fillRect(x, 0, 16, h); }
});
/* Une lanterne vivante : corps en papier lumineux, chapeau, yeux, lampe-canon */
const bodyGeo = new THREE.LatheGeometry([[.02, 0], [.36, .02], [.56, .25], [.62, .52], [.56, .8], [.36, 1.03], [.02, 1.05]].map(p => new THREE.Vector2(...p)), 20);
const ribGeo = new THREE.TorusGeometry(.6, .022, 5, 24);
const hatGeo = new THREE.ConeGeometry(.56, .38, 20), knobGeo = new THREE.SphereGeometry(.09, 10, 8);
const footGeo = new THREE.SphereGeometry(.17, 10, 8), eyeGeo = new THREE.SphereGeometry(.095, 10, 8), pupGeo = new THREE.SphereGeometry(.035, 6, 6);
const gunGeo = new THREE.CylinderGeometry(.09, .13, .6, 10); gunGeo.rotateX(Math.PI / 2);
const lensGeo = new THREE.SphereGeometry(.1, 10, 8), shadeGeo = new THREE.CircleGeometry(.75, 20);
const shadeMat = new THREE.MeshBasicMaterial({ color: 0x021418, transparent: true, opacity: .45, depthWrite: false });
function lantern(color) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const mat = lam(color, color, .3); mat.map = paperTex;
  mesh(bodyGeo, mat, 0, .42, 0, body);
  for (const [y, s] of [[.67, .93], [.94, 1.03], [1.22, .93]]) { const r = mesh(ribGeo, DARK2, 0, y, 0, body); r.rotation.x = Math.PI / 2; r.scale.set(s, s, 1); }
  mesh(hatGeo, DARK, 0, 1.6, 0, body); mesh(knobGeo, mat, 0, 1.84, 0, body);
  for (const x of [-.2, .2]) { mesh(eyeGeo, DARK, x, 1.08, -.54, body).scale.y = 1.35; mesh(pupGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), x + .03, 1.13, -.625, body); }
  const gun = new THREE.Group(); gun.position.set(.62, .85, -.25); body.add(gun);
  mesh(gunGeo, DARK2, 0, 0, 0, gun); mesh(lensGeo, new THREE.MeshBasicMaterial({ color }), 0, 0, -.32, gun);
  const feet = [-.24, .24].map(x => mesh(footGeo, DARK, x, .17, 0, g));
  const halo = glow(color, 3.4, .45); halo.position.y = .95; g.add(halo);
  const sh = mesh(shadeGeo, shadeMat, 0, .03, 0, g); sh.rotation.x = -Math.PI / 2;
  return Object.assign(g, { body, feet, mat, halo, sh });
}

// Projecteurs tenus par le joueur : trois modèles originaux, avant = -z
const hand = new THREE.Group(); cam.add(hand);
const GLOW = new THREE.MeshBasicMaterial({ color: 0xffe45c }), HOT = new THREE.MeshBasicMaterial({ color: 0xffffff });
const LENS = std(0x9fd8e0, .1, .05, { transparent: true, opacity: .3 });
const guns = [0, 1, 2].map(() => { const g = new THREE.Group(); g.mag = new THREE.Group(); g.left = new THREE.Group(); return g; });
// Réunit les pièces d'une arme par matière : beaucoup de détails, peu de travail pour le téléphone
function weld(g) {
  g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), bins = new Map(), keep = [];
  const A = V(0, 0, 0), B = V(0, 0, 0), D = V(0, 0, 0), n = V(0, 0, 0);
  g.traverse(o => {
    if (!o.isMesh) return; if (o.userData.decal) { keep.push(o); return; }
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), raw = geo.attributes.normal.array.slice();
    geo.applyMatrix4(inv.clone().multiply(o.matrixWorld)); const P = geo.attributes.position, Q = geo.attributes.normal;
    for (let i = 0; i < P.count; i += 3) {
      // Arêtes biseautées : métal poli par l'usure
      const k = Math.abs(raw[i * 3 + 2]), mat = o.userData.edge && k > .2 && k < .95 ? EDGE : o.material;
      if (!bins.has(mat)) bins.set(mat, { p: [], n: [], u: [] }); const b = bins.get(mat);
      A.fromBufferAttribute(P, i); B.fromBufferAttribute(P, i + 1); D.fromBufferAttribute(P, i + 2); n.copy(B).sub(A).cross(D.sub(A));
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      for (let j = i; j < i + 3; j++) { const x = P.getX(j), y = P.getY(j), z = P.getZ(j); b.p.push(x, y, z); b.n.push(Q.getX(j), Q.getY(j), Q.getZ(j)); if (ax >= ay && ax >= az) b.u.push(z * 7, y * 7); else if (ay >= az) b.u.push(z * 7, x * 7); else b.u.push(x * 7, y * 7); }
    }
  });
  g.clear(); keep.forEach(o => g.add(o));
  bins.forEach((b, mat) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); mesh(geo, mat, 0, 0, 0, g); });
}
const lathe = (pts, mat, parent, seg = 56) => mesh(new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), seg).rotateX(Math.PI / 2), mat, 0, 0, 0, parent);
{
  const ext = (pts, w, bevel) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(q => new THREE.Vector2(...q))), { depth: Math.max(.0005, w - bevel * 2), bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2 }).translate(0, 0, bevel);
  // side : profil vu de côté (avant, hauteur) ; bar : section vue de face (largeur, hauteur) étirée vers l'avant
  const side = (g, pts, w, mat, bevel = .003, x = 0) => { const m = mesh(ext(pts, w, bevel).translate(0, 0, -w / 2).rotateY(Math.PI / 2), mat, x, 0, 0, g); m.userData.edge = mat !== RUBBER && mat !== SAND; return m; };
  const bar = (g, pts, from, to, mat, bevel = .003) => { const m = mesh(ext(pts, to - from, bevel), mat, 0, 0, -to, g); m.userData.edge = mat !== RUBBER && mat !== SAND; return m; };
  const oct = (w, lo, hi, c) => [[-w + c, lo], [w - c, lo], [w, lo + c], [w, hi - c], [w - c, hi], [-w + c, hi], [-w, hi - c], [-w, lo + c]];
  const tube = (g, r1, r2, from, to, y, mat, x = 0, open = false) => mesh(new THREE.CylinderGeometry(r2, r1, to - from, 30, 1, open).rotateX(-Math.PI / 2), mat, x, y, -(from + to) / 2, g);
  const ring = (g, r, k, at, y, mat, x = 0) => mesh(new THREE.TorusGeometry(r, k, 8, 30), mat, x, y, -at, g);
  const box = (g, w, h, d, x, y, at, mat) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, -at, g);
  const bolt = (g, at, y, w, k = .0048) => { for (const q of [-1, 1]) { mesh(new THREE.CylinderGeometry(k, k, .003, 16).rotateZ(Math.PI / 2), EDGE, q * w, y, -at, g); mesh(new THREE.CylinderGeometry(k * .5, k * .5, .0034, 6).rotateZ(Math.PI / 2), RUBBER, q * w, y, -at, g); } };
  const rail = (g, from, to, y) => { box(g, .013, .007, to - from, 0, y, (from + to) / 2, STEEL); for (let f = from + .005; f < to; f += .0105) bar(g, [[-.0085, y + .002], [.0085, y + .002], [.0105, y + .005], [.0075, y + .009], [-.0075, y + .009], [-.0105, y + .005]], f, f + .0058, STEEL, .0008); };
  const limb = (g, pts, k, mat) => { const c = new THREE.CatmullRomCurve3(pts.map(q => V(...q))); mesh(new THREE.TubeGeometry(c, 14, k, 12), mat, 0, 0, 0, g); for (const q of [pts[0], pts[pts.length - 1]]) mesh(new THREE.SphereGeometry(k, 12, 9), mat, ...q, g); };
  // Manche : tube froissé, plus large vers le coude
  const sleeve = (g, pts, k0, k1) => {
    const c = new THREE.CatmullRomCurve3(pts.map(q => V(...q))), N1 = 44, N2 = 22, geo = new THREE.TubeGeometry(c, N1, 1, N2), P = geo.attributes.position, o = V(0, 0, 0), v = V(0, 0, 0);
    for (let i = 0; i <= N1; i++) { const u = i / N1; c.getPointAt(u, o); for (let j = 0; j <= N2; j++) { const q = i * (N2 + 1) + j, a = j / N2 * 6.2832; v.fromBufferAttribute(P, q).sub(o).multiplyScalar(k0 + (k1 - k0) * u + .0024 * Math.sin(u * 46 + Math.sin(a * 2) * 2.2) + .0017 * Math.sin(u * 83 + a * 3)).add(o); P.setXYZ(q, v.x, v.y, v.z); } }
    geo.computeVertexNormals(); mesh(geo, CLOTH, 0, 0, 0, g);
  };
  const mark = (g, lines, x, y, at, w, h) => { // gravure
    const t = paint(256, 64, c => { c.fillStyle = 'rgba(225,230,228,.8)'; c.font = '600 25px sans-serif'; c.fillText(lines[0], 4, 27); c.font = '17px sans-serif'; c.fillText(lines[1], 4, 52); });
    const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }), x, y, -at, g); m.rotation.y = -Math.PI / 2; m.userData.decal = true;
  };
  // Mains gantées : doigts, phalanges renforcées, manche
  const hands = (gun, at, y, w) => {
    const g = gun.left; gun.reach = V(0, -.1 - y, at - (gun === guns[PISTOL] ? -.066 : .09)); // trajet de la main jusqu'au chargeur
    const m = mesh(new THREE.SphereGeometry(1, 20, 14), GLOVE, -.006, y - .025, -at + .004, g); m.scale.set(w + .012, .02, .046);
    limb(g, [[-w * .6, y - .03, -at + .03], [-w - .012, y - .012, -at + .012], [-w - .012, y + .014, -at - .016], [-w - .006, y + .025, -at - .036]], .0105, GLOVE);
    for (let i = 0; i < 4; i++) { const z = -at + .03 - i * .0215; limb(g, [[-.006, y - .033, z], [w * .8, y - .03, z], [w + .012, y - .008, z], [w + .006, y + .015, z - .002]], .0098, GLOVE); }
    limb(g, [[-.012, y - .036, -at + .03], [-.05, y - .062, -at + .085]], .026, GLOVE); limb(g, [[-.052, y - .064, -at + .088], [-.066, y - .073, -at + .102]], .031, PAD); sleeve(g, [[-.058, y - .067, -at + .094], [-.12, y - .13, -at + .2], [-.2, y - .22, -at + .34]], .034, .05);
  };
  const grip = g => {
    const b = mesh(new THREE.SphereGeometry(1, 18, 12), GLOVE, .004, -.085, .112, g); b.scale.set(.029, .044, .024);
    for (let i = 0; i < 3; i++) limb(g, [[.026, -.078 - i * .021, .1 + i * .005], [.026, -.08 - i * .021, .06 + i * .005], [0, -.082 - i * .021, .037 + i * .005], [-.023, -.082 - i * .021, .058 + i * .005]], .0098, GLOVE);
    limb(g, [[.026, -.052, .1], [.03, -.046, .05], [.026, -.044, .012]], .0092, GLOVE); limb(g, [[-.012, -.05, .125], [-.028, -.043, .095], [-.028, -.04, .058]], .0105, GLOVE);
    limb(g, [[.004, -.1, .125], [.012, -.125, .165]], .027, GLOVE); limb(g, [[.012, -.127, .168], [.016, -.137, .182]], .032, PAD); sleeve(g, [[.015, -.133, .176], [.03, -.17, .25], [.05, -.21, .33]], .035, .046);
  };
  const base = (g, w, body, furn, name) => {
    bar(g, oct(w, -.012, .046, .01), -.2, .235, body); // boîtier supérieur
    side(g, [[-.19, -.008], [.2, -.008], [.2, -.03], [.13, -.05], [.03, -.05], [.01, -.036], [-.09, -.036], [-.13, -.05], [-.19, -.03]], w * 1.62, STEEL);
    side(g, [[-.125, -.034], [-.052, -.034], [-.062, -.085], [-.078, -.142], [-.135, -.142], [-.14, -.09], [-.128, -.06]], w * 1.3, RUBBER, .009);
    side(g, [[-.05, -.036], [.03, -.036], [.024, -.074], [-.04, -.074], [-.052, -.06], [-.046, -.058], [-.037, -.069], [.019, -.069], [.024, -.04], [-.05, -.04]].slice(0, 5), .001, STEEL, .0002).visible = true;
    side(g, [[-.012, -.036], [-.002, -.036], [-.006, -.052], [-.001, -.064], [-.007, -.065], [-.013, -.052]], .008, ALU, .0015);
    side(g.mag, [[.045, -.045], [.115, -.045], [.13, -.15], [.066, -.158]], w * 1.18, furn, .004); // cellule d'énergie
    for (let i = 0; i < 6; i++) side(g.mag, [[.055 + i * .002, -.068 - i * .013], [.113 + i * .0018, -.066 - i * .013], [.1135 + i * .0018, -.071 - i * .013], [.0555 + i * .002, -.073 - i * .013]], w * 1.26, furn, .001);
    for (const q of [-1, 1]) { const h = mesh(new THREE.BoxGeometry(.001, .05, .007), GLOW, q * w * .635, -.105, -.082, g.mag); h.rotation.x = .1; }
    // fenêtre, levier, sélecteur, joints, vis
    box(g, .002, .02, .07, w - .0002, .022, .06, RUBBER); box(g, .0024, .013, .062, w, .022, .06, BRASS); box(g, .003, .004, .078, w + .0005, .009, .06, EDGE);
    side(g, [[-.17, .03], [-.12, .03], [-.12, .037], [-.165, .037]], w * 2.5, STEEL, .0015);
    for (const q of [-1, 1]) { mesh(new THREE.CylinderGeometry(.008, .008, .004, 18).rotateZ(Math.PI / 2), STEEL, q * (w * .83), -.022, .1, g); const l = box(g, .004, .006, .024, q * (w * .86), -.02, -.088, EDGE); l.rotation.x = .5; box(g, .0006, .0012, .4, q * (w + .0001), -.006, .02, RUBBER); for (const f of [-.06, .17]) box(g, .0006, .048, .0012, q * (w + .0001), .018, f, RUBBER); }
    for (const [f, y] of [[-.165, -.02], [-.03, -.022], [.155, -.022]]) bolt(g, f, y, w * .82); for (const f of [-.18, .205]) bolt(g, f, .018, w + .0005, .0036);
    tube(g, .016, .016, -.36, -.2, .012, STEEL); side(g, [[-.4, .035], [-.24, .035], [-.24, .012], [-.33, -.01], [-.37, -.09], [-.4, -.09]], w * 1.35, furn, .006); // crosse
    rail(g, -.19, .23, .05); mark(g, name, -w - .0012, .017, -.105, .075, .019);
  };
  const muzzle = (g, k, from, to, y) => { tube(g, k * .86, k, from, from + .012, y, STEEL); tube(g, k, k, from + .012, to, y, STEEL, 0, true); ring(g, k * .9, k * .14, to, y, EDGE); for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { const a = j * Math.PI / 3 + .5; const h = box(g, k * .5, k * .12, .006, Math.cos(a) * k, y + Math.sin(a) * k, from + .024 + i * .012, RUBBER); h.rotation.z = a + Math.PI / 2; } };
  const optic = (g, y, k = 1) => { const o = new THREE.Group(); o.position.set(0, y, 0); g.add(o); lathe([[.013, -.09], [.0135, -.03], [.0135, .035], [.018, .055], [.019, .1], [.0165, .102], [.0155, .09]].map(([a, b]) => [a * k, b * k]), STEEL, o, 36); lathe([[.0135, -.03], [.0135, -.085], [.0225, -.125], [.023, -.17], [.02, -.171], [.0195, -.16]].map(([a, b]) => [a * k, b * k]), STEEL, o, 36);
    mesh(new THREE.CircleGeometry(.0165 * k, 28), std(0x17373d, .9, .06), 0, 0, .092 * k, o); mesh(new THREE.CylinderGeometry(.0095 * k, .0095 * k, .016 * k, 22), RUBBER, 0, .02 * k, .004, o); mesh(new THREE.CylinderGeometry(.0095 * k, .0095 * k, .014 * k, 22).rotateZ(Math.PI / 2), RUBBER, .02 * k, 0, .004, o); ring(o, .0188 * k, .0009, -.07 * k, 0, BRASS);
    for (const f of [-.032, .036]) { ring(o, .0145 * k, .003, f * k, 0, STEEL).scale.z = 2.2; bar(o, [[-.009, -.028], [.009, -.028], [.007, -.012 * k], [-.007, -.012 * k]], f * k - .007, f * k + .007, STEEL, .001); } };
  // Viseur à point rouge : cadre ouvert et vitre légèrement teintée
  const dotSight = (g, at, y) => {
    const o = new THREE.Shape(oct(.021, y - .019, y + .02, .007).map(q => new THREE.Vector2(...q))); o.holes.push(new THREE.Path(oct(.0175, y - .015, y + .0165, .0055).map(q => new THREE.Vector2(...q))));
    const m = mesh(new THREE.ExtrudeGeometry(o, { depth: .03, bevelSize: .0008, bevelThickness: .0008, bevelSegments: 2 }), STEEL, 0, 0, -at - .015, g); m.userData.edge = true;
    bar(g, oct(.017, .056, y - .018, .003), at - .032, at + .034, STEEL, .002); mesh(new THREE.PlaneGeometry(.035, .032), LENS, 0, y, -at - .006, g);
    mesh(new THREE.CylinderGeometry(.0065, .0065, .008, 20).rotateZ(Math.PI / 2), RUBBER, .022, y - .012, -at, g); bolt(g, at - .02, .065, .017, .0032); bolt(g, at + .022, .065, .017, .0032);
  };
  // Pistolet : culasse mobile, carcasse polymère, hausse et guidon
  let g = guns[PISTOL];
  bar(g, oct(.0145, .004, .038, .0045), -.075, .125, STEEL, .002); bar(g, [[-.0125, -.012], [.0125, -.012], [.0135, .003], [-.0135, .003]], -.07, .115, PAINT, .002);
  for (const q of [-1, 1]) { for (let i = 0; i < 6; i++) { const l = box(g, .0012, .026, .0028, q * .0146, .021, -.064 + i * .0062, RUBBER); l.rotation.x = -.22; } for (let i = 0; i < 4; i++) { const l = box(g, .0012, .02, .0028, q * .0146, .02, .088 + i * .0062, RUBBER); l.rotation.x = -.22; } box(g, .003, .005, .026, q * .0138, -.002, -.022, EDGE); }
  box(g, .012, .001, .038, .005, .0382, .03, BRASS); box(g, .0014, .012, .036, .0145, .029, .03, BRASS);
  tube(g, .0072, .0072, .11, .131, .02, ALU, 0, true); tube(g, .0058, .0058, .122, .127, .02, GLOW); tube(g, .004, .004, .115, .128, .0, STEEL);
  side(g, [[-.074, .0], [-.018, .0], [-.03, -.045], [-.043, -.108], [-.093, -.108], [-.088, -.06], [-.078, -.025]], .027, PAINT, .005); side(g, [[-.08, -.03], [-.034, -.03], [-.047, -.098], [-.09, -.098]], .031, RUBBER, .005); side(g.mag, [[-.076, -.03], [-.036, -.03], [-.048, -.106], [-.09, -.106]], .02, BRASS, .002); side(g.mag, [[-.041, -.106], [-.041, -.114], [-.096, -.114], [-.096, -.106]], .03, STEEL, .002);
  limb(g, [[0, -.01, -.045], [0, -.034, -.042], [0, -.042, -.02], [0, -.038, .012]], .0032, PAINT); side(g, [[.008, -.01], [.017, -.01], [.011, -.026], [.014, -.035], [.008, -.034], [.005, -.024]], .007, ALU, .0012);
  for (let i = 0; i < 4; i++) box(g, .02, .003, .005, 0, -.013, .064 + i * .012, STEEL); bolt(g, .05, -.004, .0128, .0028); mark(g, ['LMP-9', 'PRISME COURT · 00231'], -.0158, .014, .03, .046, .0115);
  for (const q of [-1, 1]) { box(g, .0072, .0085, .009, q * .0068, .0425, -.062, STEEL); mesh(new THREE.SphereGeometry(.0013, 10, 8), HOT, q * .0066, .0435, .067, g); } box(g, .021, .003, .01, 0, .0385, -.062, STEEL); // hausse
  box(g, .0034, .009, .008, 0, .0423, .112, STEEL); mesh(new THREE.SphereGeometry(.0015, 10, 8), GLOW, 0, .0435, -.1075, g); // guidon
  { const h = new THREE.Group(); h.position.set(0, .024, -.05); g.add(h); grip(h); } hands(g, -.05, -.035, .021); g.tip = .13; g.lift = -.028; g.eye = [.0445, .4];
  // Rafale : carabine automatique, cœur lumineux visible par les fentes du garde-main
  g = guns[BURST]; base(g, .026, PAINT, SAND, ['LMP-30 RAFALE', 'PRISME 30 · N° 00417']);
  tube(g, .012, .012, .22, .5, .016, GLOW); tube(g, .0075, .0075, .49, .56, .016, ALU);
  for (const [a, b] of [[-.012, .001], [.031, .046]]) bar(g, [[-.0255, a], [.0255, a], [.0255, b], [-.0255, b]].map(([x, y]) => [y > .03 || y < -.005 ? x * .72 : x, y]), .238, .5, SAND, .002);
  for (const q of [-1, 1]) for (let i = 0; i < 6; i++) box(g, .005, .032, .012, q * .0235, .016, .247 + i * .048, SAND);
  bar(g, oct(.027, -.014, .047, .012), .236, .252, STEEL); bar(g, oct(.027, -.014, .047, .012), .488, .5, STEEL);
  rail(g, .255, .485, .05); muzzle(g, .014, .53, .6, .016); dotSight(g, .05, .096); hands(g, .36, .002, .027); grip(g); g.tip = .61; g.eye = [.0965, .17];
  // Sniper : longue portée, bobines de cuivre, bipied replié, grande lunette
  g = guns[SNIPER]; base(g, .025, SAND, SAND, ['LMP-75 SNIPER', 'PRISME LONG · N° 00008']);
  bar(g, oct(.024, -.018, .036, .01), .236, .47, SAND, .004); for (const q of [-1, 1]) for (let i = 0; i < 4; i++) box(g, .002, .012, .036, q * .0238, .01, .272 + i * .052, RUBBER);
  tube(g, .0125, .0095, .46, .86, .014, STEEL); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const f = box(g, .003, .003, .3, Math.cos(a) * .0112, .014 + Math.sin(a) * .0112, .64, RUBBER); f.rotation.z = a; }
  for (let i = 0; i < 7; i++) ring(g, .0155, .003, .5 + i * .017, .014, BRASS); for (const f of [.485, .617]) tube(g, .019, .019, f, f + .008, .014, STEEL); tube(g, .0125, .0125, .625, .64, .014, GLOW);
  muzzle(g, .017, .84, .92, .014); for (const q of [-1, 1]) { limb(g, [[q * .018, -.022, -.44], [q * .022, -.03, -.27]], .0042, ALU); mesh(new THREE.SphereGeometry(.007, 12, 8), RUBBER, q * .022, -.03, -.265, g); }
  optic(g, .1, 1.25); hands(g, .32, -.004, .025); grip(g); g.tip = .93;
  guns.forEach(x => { for (const q of [x, x.mag, x.left]) weld(q); x.add(x.mag, x.left); hand.add(x); });
}
hand.tint = c => GLOW.color.setHex(c);
/* Lunette réelle : la scène autour reste normale, seul le verre grossit (deuxième rendu) */
const rig = new THREE.Group(); rig.visible = false; cam.add(rig);
const rigGuns = guns.map(g => { const c = g.clone(); c.scale.setScalar(13); c.position.set(0, -2.45, -1.95); rig.add(c); return c; });
const LENS_R = .4; // rayon du verre, en part du petit côté de l'écran
const lensRT = new (gl.capabilities.isWebGL2 ? THREE.WebGLMultisampleRenderTarget : THREE.WebGLRenderTarget)(matchMedia('(pointer:coarse)').matches ? 560 : 900, matchMedia('(pointer:coarse)').matches ? 560 : 900); lensRT.texture.encoding = THREE.sRGBEncoding;
const lensCam = new THREE.PerspectiveCamera(20, 1, .05, 220);
const lensMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: lensRT.texture }, px: { value: .006 }, aim: { value: 0 }, hit: { value: 0 }, eye: { value: new THREE.Vector2() }, turn: { value: 0 } },
  vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D t; uniform float px, aim, hit, turn; uniform vec2 eye; varying vec2 p;
    float line(float d, float w){ return 1. - smoothstep(w, w + px, abs(d)); }
    void main(){
      float r = length(p), b = r * r * r * r;
      vec2 q = p * (1. + b * .05), k = p * b * .012; // légère distorsion et franges colorées au bord
      vec3 c = vec3(texture2D(t, (q + k) * .5 + .5).r, texture2D(t, q * .5 + .5).g, texture2D(t, (q - k) * .5 + .5).b);
      c = mix(c, c * vec3(.93, 1.02, .98), .8);
      vec2 a = abs(p); float hair = max(line(p.x, px * .45), line(p.y, px * .45));
      float post = max(line(p.y, .011) * step(.56, a.x), line(p.x, .011) * step(.56, a.y) * step(p.y, 0.));
      vec2 m = abs(fract(p / .1 + .5) - .5) * .1; float in_ = step(a.x + a.y, .53) * step(.05, a.x + a.y);
      float tick = max(line(m.x, px * .45) * step(a.y, .018), line(m.y, px * .45) * step(a.x, .018)) * in_;
      c = mix(c, mix(vec3(.01, .015, .015), vec3(.95, .12, .05), hit), max(max(hair * .85, post), tick * .9));
      float d = 1. - smoothstep(.013 + aim * .008, .013 + aim * .008 + px * 1.5, r); c = mix(c, vec3(1., .16, .06), d); c += vec3(1., .1, .03) * exp(-r * 42.) * (.35 + aim * .5);
      c *= 1. - smoothstep(.8, 1.0, length(p - eye)) * .97;               // ombre de l'oculaire, suit le mouvement
      float g = atan(p.y, p.x) + turn; float rim = smoothstep(.8, .95, r) * (1. - smoothstep(.95, 1., r));
      c += rim * (vec3(.10, .55, .62) * pow(max(0., cos(g - 2.3)), 14.) + vec3(.75, .42, .12) * pow(max(0., cos(g + .7)), 22.)) * .8; // reflets du traitement
      gl_FragColor = vec4(c, 1.);
    }`,
});
mesh(new THREE.CircleGeometry(1.01, 72), lensMat, 0, 0, -.04, rig);
{
  const GLOSS = std(0x0b0d0e, .75, .24, {}), BODY = std(0x202427, .85, .42, worn), SHINE = std(0x15181a, .9, .27, { bumpMap: wearTex, bumpScale: .0004 });
  lathe([[1.0, -.05], [1.015, .1], [1.05, .26]], GLOSS, rig, 96).material.side = THREE.DoubleSide; // paroi intérieure
  lathe([[1.05, .26], [1.062, .285], [1.075, .26]], BRASS, rig, 96);
  lathe([[1.072, .25], [1.08, .33], [1.1, .365], [1.135, .365], [1.16, .33], [1.17, .24], [1.17, .06]], SHINE, rig, 96);
  lathe([[1.17, .06], [1.19, .04], [1.19, -.3], [1.14, -.36], [1.1, -1], [.8, -1.7], [.74, -3.4], [.8, -3.6], [1.2, -4.6], [1.22, -5.4]], BODY, rig, 96);
  const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(.03, .035, .3), RUBBER, 72), M = new THREE.Matrix4(); // bague crantée
  for (let i = 0; i < 72; i++) { const a = i * Math.PI / 36; M.makeRotationZ(a).setPosition(Math.cos(a) * 1.195, Math.sin(a) * 1.195, -.13); ribs.setMatrixAt(i, M); } rig.add(ribs);
  const knob = (x, y, rot) => { const g = new THREE.Group(); g.position.set(x, y, -1.9); g.rotation.z = rot; rig.add(g); mesh(new THREE.CylinderGeometry(.5, .56, 1.5, 40), BODY, 0, .9, 0, g); mesh(new THREE.CylinderGeometry(.6, .6, .6, 40), RUBBER, 0, 1.85, 0, g); mesh(new THREE.CylinderGeometry(.61, .61, .05, 40), BRASS, 0, 1.52, 0, g); for (let i = 0; i < 30; i++) { const a = i * Math.PI / 15; mesh(new THREE.BoxGeometry(.05, .5, .05), RUBBER, Math.cos(a) * .6, 1.85, Math.sin(a) * .6, g); } weld(g); };
  knob(0, .1, 0); knob(.1, 0, -Math.PI / 2);
  mesh(new THREE.BoxGeometry(.7, 1.3, .7), BODY, 0, -1.25, -1.5, rig);
}
const vidScene = new THREE.Scene(), vidCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2); let vidTex = null;
const vidMat = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, fog: false }); mesh(new THREE.PlaneGeometry(2, 2), vidMat, 0, 0, -1, vidScene);
let aimK = 0;
function drawLens(yawing, t) {
  const W = innerWidth, H = innerHeight, tan = Math.tan(cam.fov * Math.PI / 360) * Math.min(1, W / H) * LENS_R * 2, M = ZOOMS[prefs.zoom], kick = hand.kick * hand.kick;
  // La lunette est mise à l'échelle pour que son verre couvre toujours la même part de l'écran
  const s_ = .36 * tan, rise = Math.min(1, Math.max(0, aimK * 2 - 1)), up = 1 - rise * (2 - rise); rig.scale.setScalar(s_); rig.position.set(0, -up * .52 - kick * .0015, -.36 + kick * .012); rig.rotation.set(kick * .012, 0, up * -.25);
  rigGuns.forEach((g, i) => { g.visible = i === me.arm; });
  lensMat.uniforms.px.value = 1.1 / (Math.min(W, H) * LENS_R * ratio); lensMat.uniforms.eye.value.set(-yawing * 1.6 + Math.sin(t * .9) * .012, Math.sin(t * 1.3) * .012 - kick * .06 - up * .8); lensMat.uniforms.turn.value = Math.sin(me.yaw * 2) * .5;
  lensMat.uniforms.aim.value = $('cross').classList.contains('aim') ? 1 : 0; lensMat.uniforms.hit.value = hitT > 0 ? 1 : 0;
  lensCam.fov = Math.atan(tan / M) * 360 / Math.PI; lensCam.updateProjectionMatrix(); lensCam.position.copy(cam.position); lensCam.quaternion.copy(cam.quaternion);
  rig.visible = false; const hv = hand.visible; hand.visible = false;
  gl.setRenderTarget(lensRT); gl.autoClear = false; gl.clear();
  if (rules.cam && camOn && video.videoWidth) {
    if (!vidTex) { vidTex = new THREE.VideoTexture(video); vidTex.encoding = THREE.sRGBEncoding; vidMat.map = vidTex; }
    const half = Math.min(W, H) * LENS_R / (Math.max(W / video.videoWidth, H / video.videoHeight) * M);
    vidTex.repeat.set(2 * half / video.videoWidth, 2 * half / video.videoHeight); vidTex.offset.set(.5 - vidTex.repeat.x / 2, .5 - vidTex.repeat.y / 2);
    gl.render(vidScene, vidCam);
  }
  gl.render(scene, lensCam); gl.setRenderTarget(null); gl.autoClear = true; rig.visible = true; hand.visible = hv;
}
// Point rouge : toujours au centre de la vue, comme un vrai viseur collimaté
const dot = mesh(new THREE.PlaneGeometry(.022, .022), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, map: paint(128, 128, g => {
  const q = g.createRadialGradient(64, 64, 0, 64, 64, 22); q.addColorStop(0, '#ff5a3c'); q.addColorStop(.5, '#ff1e08'); q.addColorStop(1, 'rgba(255,30,8,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ff1e08'; g.lineWidth = 6; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(64, 64, 50, i * 1.5708 + .3, i * 1.5708 + 1.27); g.stroke(); }
}) }), 0, 0, -.5, cam); dot.renderOrder = 9; dot.visible = false;
const starTex = paint(128, 128, g => {
  g.translate(64, 64); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) { g.save(); g.rotate(i * .698 + Math.random() * .4); const l = 34 + Math.random() * 28, q = g.createLinearGradient(0, 0, l, 0); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -7); g.lineTo(l, 0); g.lineTo(0, 7); g.fill(); g.restore(); }
});
const flash = glow(0xffffff, .3, 0); flash.material.map = starTex; hand.add(flash);
const flashLight = new THREE.PointLight(0xffe45c, 0, 9, 2); flashLight.position.set(.1, 0, -1.1); cam.add(flashLight);

// Rayons et étincelles réutilisés
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 7, 1, true); beamGeo.rotateX(Math.PI / 2);
const beams = Array.from({ length: 48 }, () => {
  const m = mesh(beamGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0, 0, 0, scene);
  m.visible = false; m.life = 0; m.frustumCulled = false; return m;
});
const sparks = Array.from({ length: 70 }, () => { const s = glow(0xffffff, .4, 1); s.visible = false; s.life = 0; s.v = V(0, 0, 0); scene.add(s); return s; });
let bi = 0, si = 0;
const beam = (a, b, color, size) => {
  const m = beams[bi++ % beams.length]; m.position.copy(a).lerp(b, .5); m.lookAt(b);
  m.size = size; m.scale.set(size, size, a.distanceTo(b)); m.material.color.setHex(color); m.life = .16; m.visible = true;
};
const burst = (p, color, n, k = 3) => {
  for (; n--;) { const s = sparks[si++ % sparks.length]; s.position.copy(p); s.material.color.setHex(color); s.life = .5; s.visible = true; s.v.set(Math.random() - .5, Math.random() * .8, Math.random() - .5).multiplyScalar(k * 2); }
};

// Projectiles visibles : un trait brûlant qui voyage, puis éclate à l'arrivée
const ringTex = paint(128, 128, g => { g.lineWidth = 7; g.strokeStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 12; g.beginPath(); g.arc(64, 64, 46, 0, 7); g.stroke(); });
const puffTex = paint(64, 64, g => { for (let i = 0; i < 16; i++) { const x = 20 + Math.random() * 24, y = 20 + Math.random() * 24, q = g.createRadialGradient(x, y, 0, x, y, 17); q.addColorStop(0, 'rgba(225,230,230,.16)'); q.addColorStop(1, 'rgba(225,230,230,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); } });
const bolts = Array.from({ length: 28 }, () => {
  const m = mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 0, 0, 0, scene); m.visible = false; m.frustumCulled = false;
  m.halo = glow(0xffffff, .5, 1); m.halo.visible = false; scene.add(m.halo); m.a = V(0, 0, 0); m.b = V(0, 0, 0); return m;
});
const waves = Array.from({ length: 30 }, () => { const s = glow(0xffffff, 1, 0); s.visible = false; s.life = 0; scene.add(s); return s; });
let oi = 0, wi = 0;
const wave = (p, map, color, from, to, len, op, add = true) => {
  const s = waves[wi++ % waves.length], m = s.material; m.map = map; m.color.setHex(color); m.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending; m.needsUpdate = true; m.rotation = Math.random() * 6;
  s.position.copy(p); Object.assign(s, { from, to, len, op, life: len, rise: add ? 0 : .5, visible: true });
};
// size : 1 pour un mur, plus gros quand quelqu'un est touché
const impact = (p, color, hit, k = 1) => {
  wave(p, starTex, 0xffffff, .5 * k, .9 * k, .12, 1); burst(p, color, hit ? 6 : 2, hit ? 2.4 : 1.4);
  if (hit) { wave(p, ringTex, color, .15 * k, 1.5 * k, .38, 1); wave(p, glowTex, color, 1.5 * k, .8 * k, .3, .9); }
  wave(p, puffTex, 0xffffff, .3 * k, 1.1 * k, .8, .8, false);
};
const bolt = (a, b, color, size, hit, k) => {
  const m = bolts[oi++ % bolts.length]; m.a.copy(a); m.b.copy(b);
  Object.assign(m, { t: 0, speed: Math.max(38, a.distanceTo(b) / .16), dist: Math.max(.1, a.distanceTo(b)), size, color, hit, k, visible: true });
  m.halo.material.color.setHex(color); m.halo.scale.setScalar(size * 13); m.halo.visible = true; m.lookAt(b);
};
function flyBolts(dt) {
  for (const m of bolts) if (m.visible) {
    m.t += dt * m.speed; const len = Math.min(.9, m.dist * .3), u = Math.min(1, m.t / m.dist);
    m.position.copy(m.a).lerp(m.b, u); m.halo.position.copy(m.position); m.scale.set(m.size, m.size, len);
    if (u >= 1) { m.visible = m.halo.visible = false; if (m.hit !== null) impact(m.b, m.color, m.hit, m.k); }
  }
  for (const s of waves) if (s.visible) {
    s.life -= dt; const k = 1 - Math.max(0, s.life) / s.len; s.scale.setScalar(s.from + (s.to - s.from) * Math.sqrt(k)); s.material.opacity = s.op * (1 - k); s.position.y += s.rise * dt; if (s.life <= 0) s.visible = false;
  }
}
// Dégâts affichés à l'endroit touché
const pops = Array.from({ length: 8 }, () => { const d = document.createElement('b'); d.className = 'pop'; $('hud').append(d); return d; });
let pi = 0;
function pop(p, text) {
  const q = p.clone().project(cam); if (q.z > 1) return;
  if (mag() > 1) { q.x *= mag(); q.y *= mag(); const l = Math.hypot(q.x * cam.aspect, q.y), m = LENS_R * 1.5 * Math.min(1, cam.aspect); if (l > m) { q.x *= m / l; q.y *= m / l; } }
  const d = pops[pi++ % pops.length]; d.textContent = text; d.style.left = (q.x + 1) * 50 + '%'; d.style.top = (1 - q.y) * 50 + '%';
  d.classList.remove('on'); void d.offsetWidth; d.classList.add('on');
}
// Vitre fendue quand on est touché
const crack = $('crack'), cg = crack.getContext('2d');
let crackT = 0, shake = 0;
function crackScreen() {
  if (crackT < .2) { crack.width = innerWidth; crack.height = innerHeight; }
  crackT = 1.4; shake = 1;
  const x = innerWidth * (.2 + Math.random() * .6), y = innerHeight * (.2 + Math.random() * .5), R = Math.min(innerWidth, innerHeight) * .34, n = 11, arms = [];
  const h = cg.createRadialGradient(x, y, 0, x, y, R * .3); h.addColorStop(0, 'rgba(255,255,255,.75)'); h.addColorStop(1, 'rgba(255,255,255,0)'); cg.fillStyle = h; cg.fillRect(x - R, y - R, R * 2, R * 2);
  for (let i = 0; i < n; i++) { let a = (i + Math.random() * .7) * 6.283 / n; const l = R * (.5 + Math.random() * .5), pts = [[x, y]]; for (let k = 1; k < 6; k++) { a += Math.random() * .24 - .12; pts.push([x + Math.cos(a) * l * k / 5, y + Math.sin(a) * l * k / 5]); } arms.push(pts); }
  for (const [c, w, o] of [['rgba(0,20,25,.55)', 2.6, 1.2], ['rgba(255,255,255,.9)', 1.1, 0]]) {
    cg.strokeStyle = c; cg.lineWidth = w; cg.beginPath();
    arms.forEach((p, i) => { p.forEach(([u, v], k) => k ? cg.lineTo(u + o, v + o) : cg.moveTo(u + o, v + o)); const q = arms[(i + 1) % n]; for (const k of [1, 2, 4]) if ((i + k) % 3) { cg.moveTo(p[k][0] + o, p[k][1] + o); cg.lineTo(q[k][0] + o, q[k][1] + o); } });
    cg.stroke();
  }
}

/* ---------- Terrain d'entraînement ----------
   Stand en plein air : cibles fixes de 10 à 50 m, cibles sur rail et cibles surprises. */
const RANGE = { name: 'Stand', wall: 0x5f7f52, ground: 0xa07c50, sky: ['#23425e', '#e39a6c'], bare: true, q: ['##########', ...Array(9).fill('#.........')] };
const LINE = 24, FACE = .55, outside = [], indoor = [], tally = [];
let targets = outside; // cibles du stand virtuel, ou de la pièce filmée
let field = null, lastHit = '';
const wood = new THREE.MeshLambertMaterial({ map: paint(256, 128, (g, w, h) => { for (let i = 0; i < 4; i++) { g.fillStyle = ['#a9794c', '#9a6b41', '#b38456', '#a07046'][i]; g.fillRect(0, i * 32, w, 32); g.fillStyle = '#4a3019'; g.fillRect(0, i * 32, w, 1.5); } for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(60,35,15,.16)'; g.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 70, 1); } }) });
const face = paint(512, 512, g => {
  for (const [R, c] of [[256, '#f5efe0'], [205, '#1f6f78'], [154, '#6fd0c4'], [102, '#ff6352'], [51, '#ffe45c']]) { g.fillStyle = c; g.beginPath(); g.arc(256, 256, R, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; for (let i = 1; i < 10; i++) { g.beginPath(); g.arc(256, 256, i * 25.6, 0, 7); g.stroke(); }
  g.fillStyle = '#20100a'; g.fillRect(250, 255, 12, 2); g.fillRect(255, 250, 2, 12);
});
const faceMat = new THREE.MeshLambertMaterial({ map: face, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: .25 }), faceGeo = new THREE.CircleGeometry(FACE, 48), rimGeo = new THREE.CylinderGeometry(FACE + .04, FACE + .04, .07, 40).rotateX(Math.PI / 2);
// cy : hauteur du centre dans la cible ; y : hauteur réelle ; yaw : orientation ; size : échelle
const makeTarget = (list, o) => { const t = { up: o.kind === 'surprise' ? 0 : 1, wait: 1 + Math.random() * 3, jolt: 0, holes: [], yaw: 0, size: 1, cy: 1.4, y: 1.4, ...o }; list.push(t); return t; };
const disc = (tilt, cy) => { mesh(rimGeo, wood, 0, cy, -.045, tilt); mesh(faceGeo, faceMat, 0, cy, 0, tilt); };
function buildField() {
  field = new THREE.Group(); scene.add(field);
  const box = (w, h, d, x, y, z, m = wood) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, field);
  box(30, .09, .8, 0, .98, LINE); box(30, .8, .08, 0, .5, LINE - .3); for (let x = -15; x <= 15; x += 5) box(.14, 1, .6, x, .5, LINE);
  for (const x of [-15, -5, 5, 15]) { box(.16, 3.4, .16, x, 1.7, LINE - .3); mesh(new THREE.SphereGeometry(.2, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }), x, 3.2, LINE - .05, field); const h = glow(0xffc873, 2.4, .5); h.position.set(x, 3.2, LINE); field.add(h); }
  box(31, .16, 1.6, 0, 3.5, LINE + .1);
  for (const d of [10, 20, 30, 40, 50]) { // lignes de distance
    const z = LINE - d; box(38, .03, .14, 0, .02, z, new THREE.MeshLambertMaterial({ color: 0xf3e9d2 }));
    const sign = paint(256, 128, g => { g.fillStyle = '#143c46'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#ffe45c'; g.font = '400 84px "Lilita One",sans-serif'; g.textAlign = 'center'; g.fillText(d + ' m', 128, 94); });
    for (const x of [-17, 17]) { box(.12, 1.5, .12, x, .75, z); mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshBasicMaterial({ map: sign }), x, 1.9, z + .08, field); }
  }
  const add = (kind, x, d, span = 0, pace = 0) => {
    const g = new THREE.Group(), tilt = new THREE.Group(); g.position.set(x, 0, LINE - d); g.add(tilt); field.add(g);
    mesh(new THREE.BoxGeometry(.1, 1.3, .08), wood, 0, .65, -.09, tilt); disc(tilt, 1.4); mesh(new THREE.BoxGeometry(.8, .1, .5), wood, 0, .05, -.05, g);
    if (span) box(span * 2 + 1, .07, .1, x, .04, LINE - d - .35, STEEL);
    makeTarget(outside, { kind, g, tilt, x0: x, span, pace, x, z: LINE - d, d });
  };
  add('fixe', -4, 10); add('fixe', 4, 20); add('fixe', -7, 30); add('fixe', 2, 40); add('fixe', -2, 50);
  add('mobile', 0, 15, 8, .8); add('mobile', 3, 35, 11, .55);
  add('surprise', 9, 12); add('surprise', -10, 25); add('surprise', 11, 30); add('surprise', -12, 45);
}
/* Avec la caméra : les cibles flottent autour du joueur, qui reste sur place et se tourne */
let room = null, front = 0, frontOk = false;
const facing = () => { const d = V(0, 0, -1).applyQuaternion(gyro.q()); return Math.atan2(-d.x, -d.z); };
function hang(t, az, y, d) { // az : angle depuis l'avant du joueur
  t.az = az; t.y = y; t.d = d; t.yaw = front + az; t.x = -Math.sin(t.yaw) * d; t.z = -Math.cos(t.yaw) * d;
  t.g.position.set(t.x, y, t.z); t.g.rotation.y = t.yaw;
}
const hide = t => hang(t, (Math.random() - .5) * 2.4, 1 + Math.random() * 1.2, 3 + Math.round(Math.random() * 5));
function buildRoom() {
  room = new THREE.Group(); scene.add(room);
  const add = (kind, az, y, d, span = 0, pace = 0) => {
    const g = new THREE.Group(), tilt = new THREE.Group(), size = .62; g.scale.setScalar(size); g.add(tilt); room.add(g); disc(tilt, 0);
    const h = glow(0xffd98a, 2, .35); h.position.z = -.12; tilt.add(h);
    makeTarget(indoor, { kind, g, tilt, size, cy: 0, az0: az, y, d, span, pace });
  };
  add('fixe', -.12, 1.5, 3); add('fixe', .3, 1.8, 5); add('fixe', -.6, 1.3, 7); add('fixe', .8, 1.6, 9);
  add('mobile', 0, 2.15, 5, .5, .7); add('mobile', -.2, 1.1, 8, .8, .45);
  for (let i = 0; i < 3; i++) add('surprise', 0, 1.5, 4);
}
// Replace toutes les cibles devant le joueur
function aimRoom() {
  frontOk = gyro.on; front = gyro.on ? facing() : me.yaw;
  for (const t of indoor) if (t.kind === 'surprise') hide(t); else hang(t, t.az0, t.y, t.d);
}
const holeGeo = new THREE.CircleGeometry(.018, 12), holeMat = new THREE.MeshBasicMaterial({ color: 0x120a06 });
function resetRange() { tally.length = 0; for (let i = 0; i <= ARMS.length; i++) tally.push({ shots: 0, hits: 0, points: 0 }); lastHit = ''; targets.forEach(t => { t.holes.forEach(h => t.tilt.remove(h)); t.holes = []; }); }
// Cible traversée par le tir : distance et écart au centre, dans le plan de la cible
function rangeRay(o, d, max) {
  let best = null;
  for (const t of targets) {
    const nx = Math.sin(t.yaw), nz = Math.cos(t.yaw), run = d.x * nx + d.z * nz; if (t.up < .9 || run >= 0) continue;
    const k = ((t.x - o.x) * nx + (t.z - o.z) * nz) / run; if (k <= 0 || k >= max) continue;
    const dx = ((o.x + d.x * k - t.x) * nz - (o.z + d.z * k - t.z) * nx) / t.size, dy = (o.y + d.y * k - t.y) / t.size;
    if (Math.hypot(dx, dy) < FACE) { max = k; best = { t, k, dx, dy }; }
  }
  return best;
}
function rangeHit(h, p, arm) {
  const pts = Math.max(1, 10 - Math.floor(Math.hypot(h.dx, h.dy) / FACE * 10)), t = h.t; tally[arm].hits++; tally[arm].points += pts;
  lastHit = `${pts} pts à ${t.d} m`; t.jolt = 1; hitT = .16; pop(p, pts); tone(pts === 10 ? 1500 : 900, pts === 10 ? 2100 : 760, .16, 'sine', .1); noise(1500, .1, .16);
  const m = mesh(holeGeo, holeMat, h.dx, t.cy + h.dy, .006, t.tilt); t.holes.push(m); if (t.holes.length > 14) t.tilt.remove(t.holes.shift());
  if (t.kind === 'surprise') t.wait = Math.min(t.wait, .35);
}
function tickRange(dt) {
  me.en = me.hp = 100;
  if (!rules.cam) me.z = Math.max(LINE + 1, me.z);
  else if (!frontOk && gyro.on) aimRoom(); // premier signal d'orientation reçu après le départ
  for (const t of targets) {
    if (t.kind === 'mobile') { t.ph = (t.ph || 0) + dt * t.pace; if (rules.cam) hang(t, t.az0 + Math.sin(t.ph) * t.span, t.y, t.d); else t.x = t.g.position.x = t.x0 + Math.sin(t.ph) * t.span; }
    if (t.kind === 'surprise') { t.wait -= dt; if (t.wait < 0) { t.open = !t.open; if (t.open && rules.cam) hide(t); t.wait = t.open ? 2.8 : 1.5 + Math.random() * 3.5; } t.up += ((t.open ? 1 : 0) - t.up) * Math.min(1, dt * 14); }
    t.jolt = Math.max(0, t.jolt - dt * 3); if (rules.cam) t.tilt.scale.setScalar(Math.max(.001, t.up));
    t.tilt.rotation.x = (rules.cam ? 0 : -(1 - t.up) * 1.5) - Math.sin(t.jolt * 14) * t.jolt * .07;
  }
}

/* ---------- Graine de lumière (grenade) ----------
   Maintenir : la trajectoire s'affiche. Relâcher : elle part, rebondit et éclate. */
const NADE = { fuse: 1.7, radius: 4.6, dmg: 85, max: 2, refill: 11, fly: .95 };
const nades = []; let nading = false, nadeT = 0;
const podBody = new THREE.LatheGeometry([[.001, -.062], [.03, -.052], [.05, -.02], [.052, .012], [.036, .044], [.014, .058], [.001, .06]].map(q => new THREE.Vector2(...q)), 9);
const podRib = new THREE.TorusGeometry(.056, .0055, 6, 18, Math.PI * .84), podLeaf = new THREE.SphereGeometry(.03, 10, 7).scale(.42, .1, 1).translate(0, 0, .026);
function pod(color) {
  const g = new THREE.Group(); g.core = std(color, .1, .28, { emissive: color, emissiveIntensity: .35 });
  mesh(podBody, g.core, 0, 0, 0, g);
  for (let i = 0; i < 5; i++) { const q = new THREE.Group(); q.rotation.y = i * Math.PI * .4; g.add(q); const m = mesh(podRib, BRASS, 0, 0, 0, q); m.rotation.z = -Math.PI * .42; const l = mesh(podLeaf, PAINT, 0, .062, 0, q); l.rotation.x = .5; }
  mesh(new THREE.CylinderGeometry(.006, .009, .035, 8), STEEL, 0, .078, 0, g); g.halo = glow(color, .6, .6); g.add(g.halo); return g;
}
const held = pod(0xffe45c); held.scale.setScalar(.62); held.halo.visible = false; held.visible = false; cam.add(held);
const arc = new THREE.InstancedMesh(new THREE.SphereGeometry(.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe45c, transparent: true, opacity: .85, fog: false }), 30); arc.frustumCulled = false; arc.visible = false; scene.add(arc);
const duelling = () => rules.cam && net.role !== 'solo';
// Même calcul pour l'aperçu et pour tous les téléphones
function podStep(p, v, h) {
  v.y -= 9.8 * h; const low = p.y < WALL_H;
  if (low && wallAt(p.x + v.x * h, p.z)) v.x *= -.5; else p.x += v.x * h;
  if (low && wallAt(p.x, p.z + v.z * h)) v.z *= -.5; else p.z += v.z * h;
  p.y += v.y * h; if (p.y < .08) { p.y = .08; if (v.y < 0) { v.y *= -.42; v.x *= .68; v.z *= .68; return true; } }
}
// Vitesse pour atteindre un point précis en NADE.fly secondes (duel réel)
const lob = (o, to) => to.clone().sub(o).multiplyScalar(1 / NADE.fly).add(V(0, 4.9 * NADE.fly, 0));
function aimPod() {
  cam.updateMatrixWorld(); const o = cam.localToWorld(V(-.14, -.12, -.4));
  return { o, v: duelling() ? lob(o, foePoint(0)) : dirOf(me.yaw, me.pitch).multiplyScalar(12.5).add(V(0, 3.2, 0)) };
}
function launch(by, o, v) {
  const m = pod(by.color); m.position.copy(o); scene.add(m);
  nades.push({ m, p: o.clone(), v: v.clone(), t: duelling() ? NADE.fly : NADE.fuse, by, acc: 0, spin: Math.random() * 6 }); tone(300, 620, .16, 'sine', .06);
}
function throwPod() {
  nading = false; if (state !== 'play' || panelOpen || !me.alive) return;
  if (me.nades < 1) return say('Grenade en recharge', .8);
  const { o, v } = aimPod(); if (!rules.range) me.nades--; else { tally[3].shots++; hudScores(); }
  me.shield = 0; launch(me, o, v); const m = { t: 'g', id: me.id, o: o.toArray(), v: v.toArray() };
  if (net.role === 'guest') net.host.send(m); else if (net.role === 'host') cast_(m);
}
// Lancer venu d'un autre téléphone
function incoming(e, m) {
  if (!duelling()) return launch(e, V(...m.o), V(...m.v));
  cam.updateMatrixWorld(); const from = foePoint(.05); launch(e, from, lob(from, cam.localToWorld(V(.1, -.35, -2.2)))); say('Grenade !', .9);
}
function burstPod(n) {
  const p = n.p, c = n.by.color, far = p.distanceTo(cam.position);
  wave(p, starTex, 0xffffff, 2.5, 5, .22, 1); wave(p, glowTex, c, 7, 3, .45, 1); wave(p, ringTex, c, .5, NADE.radius * 2, .5, 1); wave(p, ringTex, 0xffffff, .3, NADE.radius * 1.3, .32, .8);
  for (let i = 0; i < 4; i++) wave(p.clone().add(V(Math.random() * 1.6 - .8, Math.random(), Math.random() * 1.6 - .8)), puffTex, 0xffffff, 1.2, 3.6, 1.3, .8, false);
  burst(p, c, 22, 5); const near = Math.max(0, 1 - far / 16); shake = Math.max(shake, near * 1.6);
  armTone(3, .04 + near * .11, 1 - near);
  if (rules.range) {
    const hit = targets.filter(t => t.up > .9 && p.distanceTo(V(t.x, t.y, t.z)) < NADE.radius);
    hit.forEach(t => { t.jolt = 1; if (t.kind === 'surprise') t.wait = Math.min(t.wait, .35); });
    if (hit.length) { tally[3].hits++; tally[3].points += hit.length * 5; lastHit = `${hit.length} cible${hit.length > 1 ? 's' : ''} à la grenade`; hitT = .16; pop(p, hit.length * 5); }
    hudScores(); return;
  }
  if (duelling()) { // seul le téléphone du lanceur sait si l'ami est dans l'image
    if (n.by !== me) return; const foe = ents.find(x => x !== me);
    if (!foe || !box || performance.now() - boxAt > Math.max(900, took * 2 + 300)) return;
    const near = Math.hypot(box.x - .5, box.y - .5) < .3; mark(foe, near ? 70 : 40, p);
    if (net.role === 'host') hurt(foe, near ? 70 : 40, me); else net.host.send({ t: 'gb', near }); return;
  }
  for (const x of [...ents]) {
    if (!x.alive || x.team === n.by.team) continue; const d = p.distanceTo(V(x.x, 1 + (x.fly || 0), x.z));
    if (d > NADE.radius || (!rules.cam && !sees(p, x))) continue; const dmg = Math.round(NADE.dmg * (1 - d / NADE.radius * .7));
    if (n.by === me) mark(x, dmg, V(x.x, 1.2 + (x.fly || 0), x.z)); if (net.role !== 'guest') hurt(x, dmg, n.by);
  }
}
const clearPods = () => { nades.forEach(n => scene.remove(n.m)); nades.length = 0; nading = false; };
function tickPods(dt) {
  if (rules.range) me.nades = NADE.max;
  else if (me.nades < NADE.max && (nadeT += dt) > NADE.refill) { nadeT = 0; me.nades++; }
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i]; n.t -= dt; n.acc += dt;
    while (n.acc >= 1 / 60) { n.acc -= 1 / 60; const vy = n.v.y; if (podStep(n.p, n.v, 1 / 60) && vy < -1.5) tone(700, 420, .05, 'triangle', .05); }
    n.m.position.copy(n.p); n.m.rotation.set(n.spin + n.t * 9, n.t * 5, 0);
    const k = .5 + .5 * Math.sin(24 / Math.max(.25, n.t + .2)); n.m.core.emissiveIntensity = .3 + k * 1.1; n.m.halo.scale.setScalar(.6 + k * .8);
    if (n.t <= 0) { nades.splice(i, 1); scene.remove(n.m); burstPod(n); }
  }
}
const arcM = new THREE.Matrix4();
function drawArc() {
  const on = nading && state === 'play' && !panelOpen && me.alive && me.nades > 0; arc.visible = held.visible = on;
  $('nades').textContent = me.nades; $('nade').classList.toggle('empty', me.nades < 1); if (!on) return;
  const hh = Math.tan(cam.fov * Math.PI / 360) * .5; held.position.set(-Math.min(.17, hh * cam.aspect * .55), -hh * .3 + Math.sin(performance.now() / 300) * .003, -.5); held.rotation.set(.25, performance.now() / 1400, -.2);
  held.core.color.setHex(me.color); held.core.emissive.setHex(me.color);
  const { o, v } = aimPod(), end = duelling() ? NADE.fly : NADE.fuse, steps = Math.round(end * 60);
  for (let i = 0, j = 0; i <= steps && j < 30; i++) { if (i % Math.ceil(steps / 29) === 0 || i === steps) { const far = o.distanceTo(cam.position); if (far < .9 && i !== steps) { podStep(o, v, 1 / 60); continue; } const k = Math.min(1.6, far * .16) * (i === steps ? 2.6 : 1); arcM.makeScale(k, k, k).setPosition(o); arc.setMatrixAt(j++, arcM); arc.count = j; } podStep(o, v, 1 / 60); }
  arc.instanceMatrix.needsUpdate = true;
}

/* ---------- Partie ---------- */
let rules = { mode: 0, map: 0, time: 0, cam: 0 }, panelOpen = false;
let state = 'menu', ents = [], me = null, clock = 0, cast = [];
const input = { x: 0, z: 0, fire: false, keys: {} };
let fingered = matchMedia('(pointer:coarse)').matches;
const setFingered = v => { fingered = v; document.body.classList.toggle('fingered', v); };
setFingered(fingered);

const clearEnts = () => { clearPods(); arc.visible = held.visible = false; ents.forEach(e => e.mesh && scene.remove(e.mesh)); ents = []; cast.forEach(m => scene.remove(m)); cast = []; };

function showMenu() {
  stopCam(); document.body.classList.remove('cam', 'duel', 'range'); if (field) field.visible = false; if (room) room.visible = false; rules.range = 0; camMenu(); status('');
  closeEdit(false); state = 'menu'; setScope(false); clearEnts(); buildWorld(MAPS[prefs.map]);
  cast = [1, 0, 2].map((c, i) => { const m = lantern(COLORS[c]); m.position.set((i - 1) * 1.75, 0, i === 1 ? .5 : -.5); m.rotation.y = Math.PI + (1 - i) * .3; scene.add(m); return m; });
  blooms[0].head.parent.visible = false;
  hand.visible = false; document.body.classList.remove('playing');
  $('menu').hidden = false; $('hud').hidden = $('panel').hidden = $('lobby').hidden = true; panelOpen = false;
  $('record').textContent = prefs.best ? `Record : ${prefs.best} lanternes éteintes, ${prefs.wins} victoire${prefs.wins > 1 ? 's' : ''}` : '';
  resize();
}

function spawn(e, first) {
  // Point libre le plus loin des adversaires, côté équipe au départ
  if (rules.cam) { // autour du joueur, plutôt devant lui
    if (e.bot) { e.az = me.yaw + (Math.random() - .5) * 4; e.far = 4 + Math.random() * 3.5; e.fly = Math.random() * 1.1; e.react = 3 + Math.random() * 4; }
    const yaw = e.yaw || 0, at = e.bot ? { x: -Math.sin(e.az) * e.far, z: -Math.cos(e.az) * e.far } : { x: 0, z: 0 };
    place(e, at); if (e === me) e.yaw = yaw;
    if (e.bot) e.shield = .4;
    if (net.role === 'host' && !first) cast_({ t: 'sp', id: e.id, x: 0, z: 0 });
    return;
  }
  let best, bs = -1e9;
  grid.forEach((w, i) => {
    const gx = i % N, gz = i / N | 0;
    if (w || (gz > 3 && gz < 15)) return;
    const x = pos(gx), z = pos(gz);
    let s = Math.random() * 9;
    if (first && rules.mode) s += (gz < 9) === (e.team === 1) ? 200 : 0;
    let near = 60;
    for (const o of ents) if (o !== e && o.alive) { const d = Math.hypot(o.x - x, o.z - z); if (o.team !== e.team) near = Math.min(near, d); if (d < 3) s -= 500; }
    s += near;
    if (s > bs) { bs = s; best = { x, z }; }
  });
  place(e, best);
  if (net.role === 'host' && !first) cast_({ t: 'sp', id: e.id, x: e.x, z: e.z });
}
function place(e, best) {
  Object.assign(e, best, { tx: best.x, tz: best.z, hp: 100, en: 100, nades: NADE.max, mag: ARMS.map(a => a.mag), load: 0, alive: true, shield: 2, cool: 0, goal: -1, foe: null, yaw: Math.atan2(best.x, best.z), tyaw: Math.atan2(best.x, best.z), pitch: 0 });
  if (e.mesh) e.mesh.visible = true;
}

// roster : liste des joueurs. go : message reçu de l'hôte, quand on est invité
function start(go, range) {
  if (net.role === 'guest' && !go) return;
  closeEdit(false); setScope(false);
  let roster;
  if (go) { rules = go.rules; roster = go.roster; }
  else {
    const cam = net.role === 'host' ? net.cam : prefs.cam;
    if (range) rules = { mode: 0, map: 0, time: 0, cam: range === 'cam' ? 1 : 0, range: 1 };
    else rules = { mode: cam ? 0 : prefs.mode, map: prefs.map, time: prefs.time, cam };
    const list = range ? [{ id: 0, name: myName() }] : net.role === 'host' ? net.players : [{ id: 0, name: myName() }, ...NAMES.slice(0, rules.mode ? 5 : 3).map((name, i) => ({ id: i + 1, name, bot: true }))];
    roster = list.map((p, i) => ({ id: p.id, name: p.name, bot: !!p.bot, team: rules.mode ? i % 2 : rules.cam && i ? 1 : i }));
  }
  clearEnts();
  if (rules.cam) { scene.remove(world); blooms = []; grid = new Array(N * N).fill(false); scene.fog = null; }
  else { stopCam(); buildWorld(rules.range ? RANGE : MAPS[rules.map]); }
  if (rules.range) {
    if (rules.cam) { if (!room) buildRoom(); } else if (!field) buildField();
    targets = rules.cam ? indoor : outside; resetRange();
  }
  if (field) field.visible = !!rules.range && !rules.cam; if (room) room.visible = !!rules.range && !!rules.cam;
  document.body.classList.toggle('range', !!rules.range);
  document.body.classList.toggle('cam', !!rules.cam); document.body.classList.toggle('duel', !!rules.cam && net.role !== 'solo');
  roster.forEach((p, i) => {
    const color = COLORS[p.bot ? i : p.team], mine = p.id === net.id;
    const e = { id: p.id, name: p.name, bot: p.bot, remote: !mine && !p.bot, team: p.team, color, score: 0, outs: 0, arm: p.bot ? i % 3 : 0, bob: Math.random() * 6, alive: false, react: 0, side: 1, sideT: 0 };
    if (mine) { me = e; hand.tint(color); } else { e.mesh = lantern(color); e.mesh.sh.visible = !rules.cam; if (!rules.cam || p.bot) scene.add(e.mesh); }
    ents.push(e);
  });
  if (go) ents.forEach((e, i) => place(e, { x: go.at[i][0], z: go.at[i][1] }));
  else ents.forEach(e => spawn(e, true));
  if (rules.range) { place(me, { x: 0, z: rules.cam ? 0 : LINE + 2.5 }); me.yaw = 0; if (rules.cam) aimRoom(); }
  if (net.role === 'host') cast_({ t: 'go', rules, roster, at: ents.map(e => [e.x, e.z]) });
  clock = [120, 240][prefs.time];
  hand.visible = true; input.fire = input.tap = false; input.keys = {}; input.x = input.z = 0;
  document.body.classList.add('playing');
  $('menu').hidden = $('panel').hidden = $('lobby').hidden = true; panelOpen = false; $('hud').hidden = false; $('feed').textContent = '';
  pickArm(BURST); state = 'play'; say(rules.range ? rules.cam ? 'Tournez-vous pour trouver les cibles' : 'Tir libre' : 'À vos lampes !', rules.range ? 2.4 : 1.4); resize(); hudScores(); applyLayout(); lock();
}

const label = e => e === me ? 'Vous' : e.name;
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const myName = () => (prefs.name || 'Lampyre').slice(0, 12);
const teamScore = t => ents.reduce((s, e) => s + (e.team === t ? e.score : 0), 0);
const hudScores = () => {
  if (rules.range) {
    const n = tally.reduce((a, t) => a + t.shots, 0), h = tally.reduce((a, t) => a + t.hits, 0);
    $('scores').innerHTML = [`Tirs ${n}`, `Précision ${n ? Math.round(h / n * 100) : 0} %`, lastHit].filter(Boolean).map(t => `<span>${t}</span>`).join(''); return;
  }
  const row = rules.mode ? TEAMS.map((n, t) => [n, COLORS[t], teamScore(t)]) : ents.map(e => [label(e), e.color, e.score]);
  $('scores').innerHTML = row.map(([n, c, s]) => `<span><i style="background:#${c.toString(16).padStart(6, '0')}"></i>${esc(n)} ${s}</span>`).join('');
};
let msgT = 0;
const say = (t, s) => { $('msg').textContent = t; msgT = s; };
const feed = t => { const d = document.createElement('div'); d.textContent = t; $('feed').prepend(d); while ($('feed').children.length > 4) $('feed').lastChild.remove(); setTimeout(() => d.remove(), 5000); };
const pickArm = i => { if (!me || backTo) return; if (i !== me.arm) { aimK = 0; me.load = 0; } me.arm = i; $('arms').querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', k === i)); guns.forEach((g, k) => { g.visible = k === i; }); document.body.classList.toggle('sniper', i === SNIPER); flash.position.set(0, .016, -guns[i].tip); };

function board() {
  $('again').hidden = !rules.range;
  if (rules.range) {
    $('board').innerHTML = '<tr><th>Arme</th><th>Tirs</th><th>Précision</th><th>Points par tir</th></tr>' + tally.map((t, i) => `<tr><td>${ARMS[i] ? ARMS[i].name : 'Grenade'}</td><td>${t.shots}</td><td>${t.shots ? Math.round(t.hits / t.shots * 100) + ' %' : '-'}</td><td>${t.shots ? (t.points / t.shots).toFixed(1).replace('.', ',') : '-'}</td></tr>`).join(''); return;
  }
  const l = [...ents].sort((a, b) => b.score - a.score || a.outs - b.outs);
  $('board').innerHTML = '<tr><th>Lanterne</th><th>Éteintes</th><th>Chutes</th></tr>' + l.map(e => `<tr class="${e === me ? 'me' : ''}"><td>${esc(label(e))}${rules.mode ? ' (' + TEAMS[e.team] + ')' : ''}</td><td>${e.score}</td><td>${e.outs}</td></tr>`).join('');
}
function pause() {
  if (state !== 'play') return;
  if (net.role === 'solo') state = 'pause'; // entre amis, la partie continue
  setScope(false); panelOpen = true; input.fire = false; input.keys = {}; endTouches(); unlock();
  $('ptitle').textContent = net.role === 'solo' ? 'Pause' : 'La partie continue'; $('resume').hidden = false; $('resume').textContent = 'Reprendre'; board(); $('panel').hidden = false; $('resume').focus();
}
function finish() {
  if (net.role === 'host') { sendState(); cast_({ t: 'over' }); }
  closeEdit(false); setScope(false); state = 'over'; panelOpen = true; input.fire = false; endTouches(); unlock();
  const mine = rules.mode ? teamScore(me.team) : me.score;
  const other = rules.mode ? teamScore(1 - me.team) : Math.max(0, ...ents.filter(e => e !== me).map(e => e.score));
  const win = mine > other;
  if (win) prefs.wins++;
  prefs.best = Math.max(prefs.best, me.score); save();
  $('ptitle').textContent = win ? 'Victoire !' : mine === other ? 'Égalité' : 'Défaite';
  $('resume').textContent = 'Rejouer'; $('resume').hidden = net.role === 'guest'; board(); $('panel').hidden = false; $('resume').focus();
  tone(win ? 440 : 300, win ? 880 : 120, .7);
}

function dirOf(yaw, pitch) { const c = Math.cos(pitch); return V(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c); }

function shoot(e, err = 0) {
  const a = ARMS[e.arm];
  if (e.cool > 0 || !e.alive || (e.bot && e.en < a.cost)) return;
  if (e === me) { if (loading()) return; if (!e.mag[e.arm]) return reload(); e.mag[e.arm]--; }
  e.cool = a.wait * (e.bot ? 1.7 : 1); if (e.bot) e.en -= a.cost; e.shield = 0; e.shots = (e.shots || 0) + 1;
  const wide_ = (e === me && scoped ? a.aimed : a.spread) + err;
  const o = V(e.x, EYE, e.z), r = () => (Math.random() + Math.random() - 1);
  const f = dirOf(e.yaw, e.pitch), right = V(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
  if (e === me) cam.updateMatrixWorld();
  const duel = rules.cam && net.role !== 'solo', shots = [];
  const muzzle = e === me ? (mag() > 1 ? cam.localToWorld(V(0, -.16, -1.3)) : hand.localToWorld(V(0, .016, -guns[e.arm].tip))) : V(e.x, .87, e.z).addScaledVector(right, .62).addScaledVector(f, .6);
  const hits = new Map(), ends = [];
  for (let i = 0; i < a.n; i++) {
    const d = dirOf(e.yaw + r() * wide_, e.pitch + r() * wide_ * .7);
    let t = reach(o, d), hit = null;
    for (const x of ents) {
      if (x === e || !x.alive || x.team === e.team) continue;
      const c = V(x.x - o.x, 1 + (x.fly || 0) - o.y, x.z - o.z), k = c.dot(d);
      if (k > 0 && k < t && c.addScaledVector(d, -k).length() < (e === me && fingered ? 1 : .75)) { t = k; hit = x; }
    }
    const plate = rules.range && rangeRay(o, d, t); if (plate) { t = plate.k; hit = plate; }
    const end = o.clone().addScaledVector(d, t);
    ends.push([end.x, end.y, end.z].map(v => Math.round(v * 100) / 100));
    shots.push([end, hit]);
    if (rules.range) { tally[e.arm].shots++; if (plate) rangeHit(plate, end, e.arm); hudScores(); }
    else if (hit) hits.set(hit, (hits.get(hit) || 0) + 1);
  }
  if (e === me) { hand.kick = a.kick; hand.flash = 1; flash.material.rotation = Math.random() * 6; flashLight.color.setHex(e.color); armTone(e.arm, .12); } else armTone(e.arm, .07 / (1 + Math.hypot(e.x - me.x, e.z - me.z) / 10), Math.min(1, .25 + Math.hypot(e.x - me.x, e.z - me.z) / 40));
  if (duel) { // duel réel : touché si une personne est dans le viseur
    hits.clear(); const foe = ents.find(x => x !== e), on = foe && foe.alive && onTarget();
    if (on) hits.set(foe, a.n);
    else if (e === me && foe && foe.alive && msgT <= 0) say('Mettez votre ami dans le viseur', .8);
    // L'impact est posé sur le corps détecté, sinon au loin dans la pièce
    shots.forEach(s => { s[1] = on ? foe : null; s[0] = on ? foePoint(.35) : o.clone().addScaledVector(s[0].sub(o).normalize(), 7); });
  }
  shots.forEach(([end, hit]) => { bolt(muzzle, end, e.color, a.size, !!hit, duel ? .8 : 1); if (e.arm === SNIPER) beam(muzzle, end, e.color, .05); });
  if (e === me) hits.forEach((n, x) => mark(x, n * a.dmg, shots.find(s => s[1] === x)[0]));
  const msg = { t: 's', id: e.id, arm: e.arm, ends };
  if (net.role === 'guest') { msg.hits = [...hits].map(([x, n]) => [x.id, n]); net.host.send(msg); return; }
  if (net.role === 'host') cast_(msg);
  hits.forEach((n, x) => hurt(x, n * a.dmg, e));
}
// Tir d'un autre téléphone : on ne montre que les rayons
function showShot(e, m) {
  const a = ARMS[m.arm]; if (!a || !Array.isArray(m.ends)) return;
  e.shield = 0;
  if (rules.cam) { // tir de l'ami : il part de son corps à l'écran et passe tout près de nous
    armTone(m.arm, .09, .3);
    const from = foePoint(.12), aim = cam.position.clone();
    for (let i = 0; i < a.n; i++) bolt(from, aim.clone().add(V(Math.random() * .6 - .3, Math.random() * .5 - .25, Math.random() * .6 - .3)), e.color, a.size, null, 1);
    wave(from, starTex, e.color, .6, 1.1, .14, 1); return;
  }
  const muzzle = V(e.x + Math.cos(e.yaw) * .62, .87, e.z - Math.sin(e.yaw) * .62);
  for (const p of m.ends.slice(0, a.n)) { if (!p.every(Number.isFinite)) return; const end = V(...p); const hit = ents.some(x => x !== e && x !== me && x.alive && Math.hypot(x.x - end.x, x.z - end.z) < 1.1); bolt(muzzle, end, e.color, a.size, hit, 1); if (m.arm === SNIPER) beam(muzzle, end, e.color, .05); }
  armTone(m.arm, .07 / (1 + Math.hypot(e.x - me.x, e.z - me.z) / 10), Math.min(1, .25 + Math.hypot(e.x - me.x, e.z - me.z) / 40));
}

/* Chargeurs : recharges illimitées, mais il faut le temps de recharger */
function reload() {
  if (state !== 'play' || panelOpen || !me || !me.alive || me.load > 0 || me.mag[me.arm] >= ARMS[me.arm].mag) return;
  me.load = ARMS[me.arm].load; me.loadU = 0;
}
const loading = () => !!me && me.load > 0;
function tickLoad(dt) {
  if (!me.alive) { me.load = 0; return; }
  const a = ARMS[me.arm];
  if (!me.load) { if (!me.mag[me.arm] && (me.cool <= 0 || me.cool < a.wait - .3)) reload(); return; } // chargeur vide : automatique
  const u0 = me.loadU; me.load = Math.max(0, me.load - dt); const u = me.loadU = 1 - me.load / a.load, at = k => u0 < k && u >= k;
  if (at(.2)) clank(0);
  if (at(.7)) { clank(1); me.mag[me.arm] = a.mag; }
  if (at(.86)) { clank(2); hand.kick = .5; }
}
// Geste : l'arme s'incline, la main sort le chargeur, en remet un, puis reprend sa place
function poseLoad() {
  const ease = (a, b, u) => { const k = Math.min(1, Math.max(0, (u - a) / (b - a))); return k * k * (3 - 2 * k); };
  guns.forEach((g, i) => {
    const u = i === me.arm && me.load > 0 ? me.loadU : 0, grab = ease(0, .18, u) - ease(.74, .9, u), drop = ease(.2, .42, u) - ease(.5, .7, u), tilt = ease(0, .2, u) - ease(.84, 1, u);
    g.mag.position.set(-drop * .07, -drop * .3, drop * .05); g.left.position.copy(g.reach).multiplyScalar(grab).add(g.mag.position);
    if (i === me.arm) { const small = i === PISTOL; hand.rotation.z -= tilt * .38; hand.rotation.x += tilt * (small ? .42 : .3); hand.rotation.y += tilt * (small ? .75 : .55); hand.position.x -= tilt * (small ? .05 : .01); hand.position.y += tilt * (small ? .1 : .12); hand.position.z -= tilt * (small ? 0 : .1); }
  });
}

let hitT = 0;
// Retour immédiat pour le tireur, sans attendre la réponse de l'hôte
function mark(x, dmg, p) {
  if (!x.alive) return;
  if (x.shield > 0) return pop(p, 'Bouclier');
  hitT = .16; pop(p, dmg); tone(1300, 1700, .06, 'sine', .1); noise(1800, .16, .22);
  if (x.mesh) x.jolt = 1;
}
function hurt(x, dmg, by) {
  if (x.shield > 0 || !x.alive || x.team === by.team) return;
  x.hp = Math.max(0, x.hp - dmg);
  const dead = !x.hp;
  if (dead) { x.outs++; by.score++; }
  if (net.role === 'host') cast_({ t: 'hurt', id: x.id, by: by.id, dead, hp: x.hp, outs: x.outs, score: by.score });
  struck(x, by, dead);
}
function struck(x, by, dead) {
  if (x === me) { $('hurt').style.opacity = .75; setTimeout(() => $('hurt').style.opacity = 0, 90); tone(170, 50, .2, 'square', .07); noise(1200, .3, .35); crackScreen(); if (navigator.vibrate) navigator.vibrate(dead ? [90, 50, 160] : 55); }
  else if (x.bot && rules.cam) x.react = Math.max(x.react, 2.5); // toucher un bot interrompt son tir
  else if (x.bot && !x.foe) { x.foe = by; x.react = .15; }
  if (!dead) return;
  x.alive = false; x.back = 3;
  if (x.mesh) burst(V(x.x, 1 + (x.fly || 0), x.z), x.color, 16, 4);
  if (x.mesh) x.mesh.visible = false;
  feed(`${label(by)} ${by === me ? 'éteignez' : 'éteint'} ${x === me ? 'votre flamme' : x.name}`);
  if (by === me) { say(`${x.name} est éteint`, 1); tone(520, 1040, .25); }
  else if (!x.mesh || !x.mesh.parent) impact(foePoint(.1), x.color, true, 1.6);
  if (x === me) tone(400, 60, .6, 'sawtooth', .07);
  hudScores();
}

const move = (e, vx, vz, dt) => {
  const nx = e.x + vx * dt, nz = e.z + vz * dt;
  if (!blocked(nx, e.z, .5)) e.x = nx;
  if (!blocked(e.x, nz, .5)) e.z = nz;
  e.pace = Math.hypot(vx, vz);
};
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function think(e, dt) {
  const L = LEVELS[0];
  let foe = null, fd = 34;
  for (const o of ents) if (o.alive && o.team !== e.team) { const d = Math.hypot(o.x - e.x, o.z - e.z); if (d < fd && sees(e, o)) { fd = d; foe = o; } }
  if (foe !== e.foe) { e.foe = foe; e.react = L.react * (.7 + Math.random() * .6); }
  let want = e.yaw, vx = 0, vz = 0;
  e.sideT -= dt;
  if (e.sideT < 0) { e.sideT = .6 + Math.random() * 1.2; e.side = -e.side; if (Math.random() < .3) e.arm = fd < 9 ? 1 : fd > 18 ? 2 : 0; }
  // Trajet : fleur si la flamme baisse, sinon un adversaire
  const needy = e.hp < 45;
  if (!foe || needy) {
    const c = cellOf(e);
    if (e.goal < 0 || c === e.goal || (e.goalT -= dt) < 0) {
      const ready = blooms.filter(b => !b.wait).sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z));
      const prey = ents.filter(o => o.alive && o.team !== e.team);
      e.goal = needy && ready.length ? ready[0].cell : prey.length ? cellOf(prey[Math.random() * prey.length | 0]) : c;
      e.goalT = 4;
    }
    const n = step(c, e.goal), dx = pos(n % N) - e.x, dz = pos(n / N | 0) - e.z, l = Math.hypot(dx, dz);
    if (l > .1) { vx = dx / l * L.speed; vz = dz / l * L.speed; want = Math.atan2(-dx, -dz); }
  }
  if (foe) {
    want = Math.atan2(e.x - foe.x, e.z - foe.z);
    e.pitch = Math.atan2(-.45, fd);
    if (!needy) {
      const k = fd > 11 ? .7 : fd < 5 ? -.6 : 0, s = Math.sin(want), c = Math.cos(want);
      vx = (-s * k + c * e.side * .7) * L.speed; vz = (-c * k - s * e.side * .7) * L.speed;
    }
    e.react -= dt;
    if (e.react <= 0 && Math.abs(wrap(want - e.yaw)) < .25 && e.en > 15) shoot(e, L.err);
  }
  e.yaw += Math.max(-L.turn * dt, Math.min(L.turn * dt, wrap(want - e.yaw)));
  move(e, vx, vz, dt);
}

// Bot en mode caméra : il flotte, se charge (halo qui gonfle) puis tire
function floatBot(e, dt) {
  e.sideT -= dt; if (e.sideT < 0) { e.sideT = 1 + Math.random() * 2; e.side = Math.random() * 2 - 1; }
  e.az += e.side * .45 * dt; e.bob += dt * 2;
  e.x = -Math.sin(e.az) * e.far; e.z = -Math.cos(e.az) * e.far; e.yaw = e.az + Math.PI;
  if (!me.alive) { e.react = Math.max(e.react, 2.5); return; }
  e.react -= dt;
  if (e.react < 0) {
    e.react = 3.5 + Math.random() * 4;
    bolt(V(e.x, 1 + e.fly, e.z), V(me.x, EYE - .1, me.z), e.color, .06, null, 1); wave(V(e.x, 1 + e.fly, e.z), starTex, e.color, 1, 2, .16, 1); armTone(PISTOL, .07, .4); hurt(me, 20, e);
  }
}

function tick(dt) {
  tickPods(dt); tickLoad(dt);
  if (rules.range) tickRange(dt); else clock = Math.max(0, clock - dt);
  const boss = net.role !== 'guest';
  if (!clock && boss) { finish(); return; }
  const k = input.keys, on = (...c) => c.some(x => k[x]) ? 1 : 0;
  let ix = input.x + on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), iz = input.z + on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp');
  const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
  for (const e of ents) {
    if (!e.alive) { if ((e.back -= dt) <= 0) { if (boss) spawn(e); } else if (e === me) say(`Rallumage dans ${Math.ceil(e.back)}`, .1); continue; }
    e.cool -= dt; e.shield -= dt; e.en = Math.min(100, e.en + 21 * dt);
    if (e === me) {
      const s = Math.sin(e.yaw), c = Math.cos(e.yaw);
      if (!rules.cam) move(e, (ix * c + iz * s) * 6, (iz * c - ix * s) * 6, dt);
      else e.hp = Math.min(100, e.hp + 2 * dt);
      if (input.tap) e.held = false;
      if (!input.fire && !k.Space && !input.tap) e.held = false;
      else if (!e.held) { const was = e.shots; shoot(e); if (ARMS[e.arm].semi && e.shots !== was) e.held = true; }
      if (e.cool <= 0 || e.shots !== e.seen) input.tap = false; e.seen = e.shots; // pistolet : relâcher avant de retirer
    } else if (e.bot) (rules.cam ? floatBot : think)(e, dt);
    else if (rules.cam) { if (boss) e.hp = Math.min(100, e.hp + 2 * dt); }
    else { // autre téléphone : on glisse vers sa dernière position connue
      const f = Math.min(1, dt * 18); e.x += (e.tx - e.x) * f; e.z += (e.tz - e.z) * f; e.yaw += wrap(e.tyaw - e.yaw) * f;
    }
    if (!boss) continue;
    for (const b of blooms) if (!b.wait && e.hp < 100 && Math.hypot(b.x - e.x, b.z - e.z) < 1.3) {
      e.hp = Math.min(100, e.hp + 45); b.wait = 12; burst(V(b.x, 1, b.z), 0xffd98a, 6);
      if (e === me) tone(600, 1200, .3, 'sine');
      if (net.role === 'host') cast_({ t: 'heal', id: e.id, hp: e.hp });
    }
  }
}

/* ---------- Loupe ---------- */
const ZOOMS = [2, 3, 5];
let scoped = false;
function setScope(v) {
  scoped = !!(v && state === 'play' && me && me.alive);
  document.body.classList.toggle('scoped', scoped); $('scope').setAttribute('aria-pressed', scoped);
}
const mag = () => scoped && !loading() && me.arm === SNIPER ? ZOOMS[prefs.zoom] : 1;
const showZoom = () => { if (!(prefs.zoom in ZOOMS)) prefs.zoom = 1; $('zoom').textContent = '×' + ZOOMS[prefs.zoom]; };
$('zoom').onclick = e => { prefs.zoom = (prefs.zoom + 1) % ZOOMS.length; save(); showZoom(); e.currentTarget.blur(); };
showZoom();
// Épauler : la lunette monte devant l'œil
function applyZoom(dt) {
  if (scoped && !me.alive) setScope(false);
  // Doigt resté sur le bouton pendant le rallumage : la loupe revient
  if (!scoped && state === 'play' && !panelOpen && me.alive && [...fingers.values()].some(f => f.kind === 'scope')) setScope(true);
  const to = scoped && !loading() ? 1 : 0, rate = dt * (me && me.arm === SNIPER ? 4.4 : 7);
  aimK = calm ? to : to > aimK ? Math.min(to, aimK + rate) : Math.max(to, aimK - rate);
  if (!me || state === 'menu') aimK = 0;
  // Sniper : première moitié, l'arme descend ; seconde moitié, la lunette monte. Jamais les deux ensemble
  rig.visible = aimK > .5 && me.arm === SNIPER;
  document.body.classList.toggle('sighted', aimK > .3);
}

/* ---------- Emplacement des commandes ----------
   Position du centre en fraction d'écran + taille, séparément en portrait et en paysage. */
const MOVABLE = ['fire', 'scope', 'nade', 'load', 'arms', 'bars'];
const LABELS = { fire: 'Tirer', scope: 'Viser', nade: 'Grenade', load: 'Recharger', arms: 'Armes', bars: 'Flamme et balles' };
let picked = 'fire', dragging = null, backTo = null;
const layout = () => { const k = innerWidth < innerHeight ? 'portrait' : 'paysage'; if (!prefs.pos || typeof prefs.pos !== 'object') prefs.pos = {}; return prefs.pos[k] = prefs.pos[k] || {}; };
function applyLayout() {
  const l = layout(), W = innerWidth, H = innerHeight;
  for (const id of MOVABLE) {
    const el = $(id), q = l[id]; el.style.cssText = '';
    if (!q || !document.body.classList.contains('fingered')) continue;
    // On garde toujours la commande entière à l'écran
    const w = el.offsetWidth * q[2] / 2 + 4, h = el.offsetHeight * q[2] / 2 + 4, fit = (v, a, max) => Math.max(Math.min(a, max / 2), Math.min(max - Math.min(a, max / 2), v));
    el.style.cssText = `left:${fit(q[0] * W, w, W)}px;top:${fit(q[1] * H, h, H)}px;right:auto;bottom:auto;transform:translate(-50%,-50%) scale(${q[2]})`;
  }
}
function placeNow(id) { // position actuelle, même si elle vient du style par défaut
  const l = layout(); if (!l[id]) { const b = $(id).getBoundingClientRect(); l[id] = [(b.left + b.width / 2) / innerWidth, (b.top + b.height / 2) / innerHeight, 1]; }
  return l[id];
}
function pickCtl(id) {
  picked = id; MOVABLE.forEach(k => $(k).classList.toggle('picked', k === id));
  $('ctl').textContent = LABELS[id]; $('size').value = (layout()[id] || [0, 0, 1])[2];
}
function openEdit() {
  backTo = $('menu').hidden ? 'panel' : 'menu'; $(backTo).hidden = true; $('hud').hidden = false; $('edit').hidden = false;
  document.body.classList.add('editing', 'fingered'); applyLayout(); pickCtl('fire');
}
function closeEdit(back) {
  if (!backTo) return;
  if (back) { $(backTo).hidden = false; if (backTo === 'menu') $('hud').hidden = true; }
  backTo = dragging = null; $('edit').hidden = true; document.body.classList.remove('editing'); setFingered(fingered); applyLayout(); save();
}
$('hud').addEventListener('pointerdown', e => {
  if (!backTo) return; const el = e.target.closest(MOVABLE.map(i => '#' + i).join()); if (!el) return;
  e.preventDefault(); e.stopPropagation(); pickCtl(el.id);
  const q = placeNow(el.id); dragging = { id: e.pointerId, q, dx: q[0] * innerWidth - e.clientX, dy: q[1] * innerHeight - e.clientY };
}, true);
document.addEventListener('pointermove', e => {
  if (!dragging || e.pointerId !== dragging.id) return;
  dragging.q[0] = Math.max(0, Math.min(1, (e.clientX + dragging.dx) / innerWidth)); dragging.q[1] = Math.max(0, Math.min(1, (e.clientY + dragging.dy) / innerHeight)); applyLayout();
});
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, e => { if (dragging && e.pointerId === dragging.id) { dragging = null; save(); } });
$('size').oninput = e => { placeNow(picked)[2] = +e.target.value; applyLayout(); save(); };
$('reset').onclick = () => { const l = layout(); MOVABLE.forEach(k => delete l[k]); applyLayout(); pickCtl(picked); save(); };
$('done').onclick = () => closeEdit(true); $('place1').onclick = $('place2').onclick = openEdit;

/* ---------- Commandes ---------- */
const view = $('view'), pad = $('touch');
const locked = () => document.pointerLockElement === pad;
function lock() { if (fingered || rules.cam || !pad.requestPointerLock) return; try { const p = pad.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
function unlock() { if (locked()) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => { if (!locked()) pause(); });
const look = (dx, dy, k) => {
  if (state !== 'play' || panelOpen || !me.alive) return;
  k /= mag(); // visée plus fine dans la loupe
  if (gyro.on && rules.cam) { gyro.off -= dx * k * prefs.sens; return; }
  me.yaw -= dx * k * prefs.sens; me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch - dy * k * prefs.sens));
};
document.addEventListener('mousemove', e => { if (locked()) look(e.movementX, e.movementY, .0022); });
document.addEventListener('mouseup', e => { if (e.button === 2) setScope(false); else input.fire = false; });

const fingers = new Map(), stick = $('stick'), knob = stick.firstElementChild;
const endTouches = () => { fingers.clear(); input.tap = nading = false; input.x = input.z = 0; stick.style.display = 'none'; };
const down = (e, fire) => {
  if (state !== 'play' || panelOpen) return;
  if (e.pointerType === 'mouse') { if (!fire) { if (!locked()) lock(); if (e.button === 0) input.fire = input.tap = true; if (e.button === 2) setScope(true); fingers.set(e.pointerId, { kind: 'look', x: e.clientX, y: e.clientY }); return; } }
  else if (!fingered) setFingered(true);
  e.preventDefault();
  const kind = fire === true ? 'fire' : typeof fire === 'string' ? fire : !rules.cam && e.clientX < innerWidth / 2 && ![...fingers.values()].some(f => f.kind === 'move') ? 'move' : 'look';
  fingers.set(e.pointerId, { kind, x: e.clientX, y: e.clientY });
  if (kind === 'fire') input.fire = input.tap = true; // tap : garde l'appui même s'il finit avant l'image suivante
  if (kind === 'scope') setScope(true);
  if (kind === 'nade') nading = true;
  if (kind === 'move') { stick.style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; knob.style.transform = ''; }
  try { e.target.setPointerCapture(e.pointerId); } catch (x) {}
};
pad.addEventListener('pointerdown', down);
$('fire').addEventListener('pointerdown', e => down(e, true));
$('load').addEventListener('pointerdown', e => { if (state === 'play' && !panelOpen) { e.preventDefault(); reload(); } });
$('nade').addEventListener('pointerdown', e => down(e, 'nade'));
$('scope').addEventListener('pointerdown', e => down(e, 'scope')); // maintenir pour viser, glisser pour ajuster
document.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f || locked()) return;
  const dx = e.clientX - f.x, dy = e.clientY - f.y;
  if (f.kind === 'move') {
    const l = Math.hypot(dx, dy), k = l > 48 ? 48 / l : 1;
    input.x = dx * k / 48; input.z = dy * k / 48; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  } else { look(dx, dy, .0055); f.x = e.clientX; f.y = e.clientY; }
});
const up = e => {
  const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(e.pointerId);
  if (f.kind === 'move') { input.x = input.z = 0; stick.style.display = 'none'; }
  if (f.kind === 'fire') input.fire = false;
  if (f.kind === 'scope') setScope(false);
  if (f.kind === 'nade') { if (e.type === 'pointerup') throwPod(); else nading = false; }
};
document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
document.addEventListener('contextmenu', e => { if (state === 'play') e.preventDefault(); });

document.addEventListener('keydown', e => {
  if (state === 'play' && !panelOpen) {
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    input.keys[e.code] = true;
    const d = /^(?:Digit|Numpad)([123])$/.exec(e.code); if (d) pickArm(d[1] - 1);
    if (e.code === 'KeyF' && !e.repeat) setScope(true);
    if (e.code === 'KeyG' && !e.repeat) nading = true;
    if (e.code === 'KeyR') reload();
    if (e.code === 'KeyP' || e.code === 'Escape') pause();
  } else if (state === 'pause' && e.code === 'KeyP') resume();
});
document.addEventListener('keyup', e => { delete input.keys[e.code]; if (e.code === 'KeyF') setScope(false); if (e.code === 'KeyG' && nading) throwPod(); });
addEventListener('blur', () => { if (net.role === 'solo') pause(); else { input.keys = {}; input.fire = false; endTouches(); setScope(false); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function resume() { if (state === 'over') { if (net.role === 'host' && (net.players.length < 2 || (net.cam && net.players.some(p => !net.ready.has(p.id))))) { $('ptitle').textContent = 'Il manque un ami'; return; } return start(); } $('panel').hidden = true; panelOpen = false; state = 'play'; lock(); }
$('solo').onclick = async () => {
  leave(); askMotion();
  if (prefs.cam) { status('Ouverture de la caméra…'); const bad = await openCam(false); if (bad) return status(bad); status(''); }
  start();
}; $('pause').onclick = pause; $('train').onclick = async () => {
  leave(); askMotion();
  if (prefs.cam) { status('Ouverture de la caméra…'); const bad = await openCam(false); if (bad) return status(bad); status(''); }
  start(null, prefs.cam ? 'cam' : true);
};
$('again').onclick = () => start(null, rules.cam ? 'cam' : true); $('resume').onclick = resume; $('quit').onclick = $('exit').onclick = () => { leave(); showMenu(); };
$('sens').value = prefs.sens; $('snd').checked = prefs.sound;
$('sens').oninput = e => { prefs.sens = +e.target.value; save(); };
$('snd').onchange = e => { prefs.sound = e.target.checked; save(); };
$('arms').innerHTML = ARMS.map((a, i) => `<button data-i="${i}">${a.name}</button>`).join('');
$('arms').onclick = e => { const b = e.target.closest('button'); if (b) { pickArm(+b.dataset.i); b.blur(); } };
document.querySelectorAll('fieldset').forEach(f => {
  const key = f.dataset.opt; if (!(prefs[key] in OPTS[key])) prefs[key] = 0;
  f.insertAdjacentHTML('beforeend', OPTS[key].map((o, i) => `<button data-i="${i}" aria-pressed="${prefs[key] === i}">${o}</button>`).join(''));
  f.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    prefs[key] = +b.dataset.i; save(); f.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    if (key === 'map') showMenu();
    if (key === 'cam') camMenu();
  };
});

/* ---------- Caméra ----------
   L'image reste sur le téléphone : elle n'est ni enregistrée ni envoyée. */
const video = $('video');
let detector = null, seenAt = -1e9, camOn = false, lastTry = 0;
let took = 100; // durée moyenne d'une analyse : un téléphone lent garde sa cible plus longtemps
const onTarget = () => performance.now() - seenAt < Math.min(1500, Math.max(400, took * 2 + 200));
const camMenu = () => { $('menu').classList.toggle('withcam', !!prefs.cam); $('train').textContent = prefs.cam ? 'Entraînement avec la caméra' : "Terrain d'entraînement"; };
function stopCam() { camOn = false; if (video.srcObject) { video.srcObject.getTracks().forEach(t => t.stop()); video.srcObject = null; } }
// Renvoie un message d'erreur, ou rien si tout est prêt
async function openCam(people) {
  if (!navigator.mediaDevices) return 'La caméra exige une adresse https (Vercel par exemple).';
  try {
    if (!camOn) {
      video.srcObject = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 } } });
      await video.play(); camOn = true;
    }
  } catch (e) { stopCam(); return e.name === 'NotAllowedError' ? 'Autorisez la caméra pour jouer dans ce mode.' : 'Aucune caméra disponible.'; }
  if (people && !detector) {
    try { detector = await loadDetector(); } catch (e) { console.warn(e); stopCam(); return "La détection des joueurs n'a pas pu se charger. Réessayez."; }
  }
}
const loadDetector = () => new Promise((ok, ko) => {
  const w = new Worker('vision/worker.js');
  const stop = e => { clearTimeout(late); w.terminate(); ko(e); };
  const late = setTimeout(() => stop('délai dépassé'), 90000);
  w.onerror = e => stop(e.message);
  w.onmessage = ({ data }) => {
    if (data.error && !data.boxes) return stop(data.error);
    if (data.ready) { clearTimeout(late); w.onerror = () => { bad = 9; busy = false; }; return ok(w); }
    if (detector !== w) return;
    busy = false; took += (performance.now() - sentAt - took) * .3;
    if (data.error) { bad++; console.warn('détection', data.error); } else { bad = 0; found(data.boxes, view_); }
  };
  w.postMessage({ init: true });
});
// Secours : si le fil séparé échoue, on analyse dans la page, moins souvent
let spare = null, sparing = false;
async function useSpare() {
  if (sparing) return; sparing = true;
  if (detector && detector.terminate) detector.terminate();
  detector = null; box = null;
  try {
    const { ObjectDetector, FilesetResolver } = await import('./vision/vision_bundle.mjs');
    spare = await ObjectDetector.createFromOptions(await FilesetResolver.forVisionTasks('./vision/wasm'), {
      baseOptions: { modelAssetPath: './vision/personne.tflite' }, runningMode: 'VIDEO', categoryAllowlist: ['person'], scoreThreshold: .35, maxResults: 4,
    });
  } catch (e) { console.warn(e); say('La détection ne marche pas sur ce téléphone', 5); }
}
// Personne visée : la plus proche du centre de l'image
let busy = false, bad = 0, sentAt = 0, view_ = null, wide = true, box = null, boxAt = -1e9;
function found(boxes, z) {
  // z : zone analysée (tout ou centre agrandi), ramenée à l'image entière
  boxes = boxes.map(b => ({ x: z.x + b.x * z.k, y: z.y + b.y * z.k, w: b.w * z.k, h: b.h * z.k }));
  const now = performance.now(), off = b => Math.hypot(b.x - .5, b.y - .5);
  const b = boxes.sort((a, c) => off(a) - off(c))[0]; if (!b) return;
  box = b; boxAt = now;
  if (boxes.some(q => Math.abs(q.x - .5) < q.w / 2 + .03 * z.k && Math.abs(q.y - .5) < q.h / 2 + .03 * z.k)) seenAt = now;
}
function watch(now) {
  if (!camOn || video.readyState < 2) return;
  const W = video.videoWidth, H = video.videoHeight;
  if (spare) {
    if (now - lastTry < Math.max(250, took * 3)) return;
    lastTry = now; const t = performance.now();
    try { found(spare.detectForVideo(video, t).detections.map(({ boundingBox: b }) => ({ x: (b.originX + b.width / 2) / W, y: (b.originY + b.height / 2) / H, w: b.width / W, h: b.height / H })), { x: 0, y: 0, k: 1 }); } catch (e) {}
    took = performance.now() - t; return;
  }
  if (!detector) return;
  if (bad > 4 || (busy && now - lastTry > 6000)) return void useSpare();
  if (busy || now - lastTry < 70) return;
  // Personne en vue : une image sur deux, on agrandit le centre pour repérer un ami plus loin
  wide = performance.now() - boxAt < 900 ? (box ? box.h > .45 : true) : !wide;
  const k = mag() > 1 ? 1 / mag() : wide ? 1 : .5, z = { x: (1 - k) / 2, y: (1 - k) / 2, k };
  lastTry = now; busy = true; view_ = z; sentAt = performance.now();
  const w = 320, h = Math.round(320 * H / W);
  createImageBitmap(video, W * z.x, H * z.y, W * k, H * k, { resizeWidth: w, resizeHeight: h })
    .then(frame => { if (detector) detector.postMessage({ frame }, [frame]); }).catch(() => { busy = false; bad++; });
}
// Point 3D sur le corps de l'ami vu par la caméra ; à défaut, droit devant
function foePoint(spread) {
  const W = innerWidth, H = innerHeight, b = performance.now() - boxAt < 700 && box;
  const f = () => (Math.random() - .5) * spread;
  let x = 0, y = 0, d = 5;
  if (b) {
    const k = Math.max(W / video.videoWidth, H / video.videoHeight);
    let u = b.x + f() * b.w, v = b.y - b.h * .12 + f() * b.h;
    if (onTarget()) { u = .5 + f() * b.w * .5; v = .5 + f() * b.h * .4; } // touché : là où l'on vise
    x = (u - .5) * video.videoWidth * k / W * 2; y = -(v - .5) * video.videoHeight * k / H * 2;
    d = Math.max(1.6, Math.min(9, 1.7 / (2 * Math.tan(cam.fov * Math.PI / 360) * b.h * video.videoHeight * k / H)));
  }
  cam.updateMatrixWorld();
  return V(x, y, .5).unproject(cam).sub(cam.position).normalize().multiplyScalar(d).add(cam.position);
}
// Orientation du téléphone
const gyro = { on: false, a: 0, b: 0, g: 0, off: 0, q() {
  const R = Math.PI / 180, scr = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * R;
  return new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.off)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.b * R, this.a * R, -this.g * R, 'YXZ')))
    .multiply(new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2))
    .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -scr));
} };
addEventListener('deviceorientation', e => { if (e.alpha === null || e.beta === null) return; Object.assign(gyro, { on: true, a: e.alpha, b: e.beta, g: e.gamma }); });
const askMotion = () => { try { const D = window.DeviceOrientationEvent; if (D && D.requestPermission) D.requestPermission().catch(() => {}); } catch (e) {} };

/* ---------- Partie entre amis ----------
   L'hôte arbitre (chrono, dégâts, fleurs, scores). Chaque téléphone déplace sa propre lanterne.
   PeerJS sert à se trouver avec un code ; ensuite les téléphones se parlent directement. */
const VERSION = 5, PREFIX = 'lampyres-arene-', MAX = 6;
const net = { cam: 0, ready: new Set(), role: 'solo', id: 0, peer: null, host: null, players: [], links: new Map() };
const cast_ = m => net.links.forEach(c => { if (c.open) c.send(m); });
const status = t => { $('status').textContent = t; };
const byId = id => ents.find(e => e.id === id);
const num = Number.isFinite;

function leave() {
  const p = net.peer; Object.assign(net, { role: 'solo', id: 0, peer: null, host: null, players: [] }); net.links.clear(); net.ready.clear();
  if (p) p.destroy();
}
function sendState() {
  if (net.role === 'guest') { if (me.alive) net.host.send({ t: 'p', x: me.x, z: me.z, yaw: me.yaw, pitch: me.pitch, pace: me.pace || 0 }); }
  else cast_({ t: 'st', clock, b: blooms.map(b => b.wait), e: ents.map(e => [e.id, e.x, e.z, e.yaw, e.pace || 0, e.hp, e.alive, Math.max(0, e.shield), e.score, e.outs]) });
}
let lobbyCam = false;
function lobby() {
  $('menu').hidden = true; $('lobby').hidden = false;
  const host = net.role === 'host';
  $('who').innerHTML = net.players.map(p => `<li>${esc(p.name)}${p.id === net.id ? ' (vous)' : ''}</li>`).join('');
  $('go').hidden = !host; $('go').disabled = net.players.length < 2 || (net.cam && net.players.some(p => !net.ready.has(p.id)));
  $('wait').textContent = host ? (net.players.length < 2 ? "En attente d'un ami…" : $('go').disabled ? 'Préparation des caméras…' : 'Tout le monde est là ? Lancez !') : "L'hôte va lancer la partie.";
  if (net.cam && !lobbyCam) {
    const peer = net.peer; lobbyCam = true;
    openCam(true).then(bad => {
      if (net.peer !== peer) return;
      if (bad) { leave(); showMenu(); return status(bad); }
      net.ready.add(net.id); if (net.role === 'guest') net.host.send({ t: 'ready' }); else if (state === 'menu') lobby();
    });
  }
}
const showCode = code => { $('big').textContent = code; $('link').textContent = location.href.split('#')[0] + '#' + code; };
const netFail = (peer, e) => {
  if (net.peer !== peer) return;
  // Le serveur de rendez-vous peut couper en pleine partie sans gêner les téléphones déjà reliés
  if (state !== 'menu' && /network|server|socket/.test(e.type)) return;
  leave(); showMenu();
  status(e.type === 'peer-unavailable' ? 'Aucune partie avec ce code.' : e.type === 'browser-incompatible' ? 'Ce navigateur ne permet pas le jeu entre téléphones. Essayez Chrome.' : 'Connexion impossible. Vérifiez Internet puis réessayez.');
};
function host(tries = 0) {
  if (!window.Peer) return status('Le module multijoueur ne se charge pas.');
  leave(); lobbyCam = false; askMotion(); status('Création de la partie…');
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', code = Array.from({ length: 5 }, () => abc[Math.random() * abc.length | 0]).join('');
  const peer = net.peer = new Peer(PREFIX + code);
  peer.on('open', () => {
    if (net.peer !== peer || net.role === 'host') return;
    status(''); net.role = 'host'; net.cam = prefs.cam; net.players = [{ id: 0, name: myName() }]; showCode(code); lobby();
  });
  peer.on('disconnected', () => { if (net.peer === peer && !peer.destroyed) setTimeout(() => { if (net.peer === peer && peer.disconnected) peer.reconnect(); }, 2000); });
  peer.on('error', e => { if (e.type === 'unavailable-id' && tries < 3 && net.role !== 'host') host(tries + 1); else if (e.type !== 'webrtc') netFail(peer, e); });
  peer.on('connection', c => {
    let id = -1;
    c.on('data', m => {
      if (!m || net.peer !== peer) return;
      if (m.t === 'hi' && id < 0) {
        if (m.v !== VERSION) { c.send({ t: 'no', why: 'Versions différentes : rechargez la page sur les deux téléphones.' }); return; }
        if (state === 'play' || net.players.length >= (net.cam ? 2 : MAX)) { c.send({ t: 'no', why: state === 'play' ? 'Partie en cours. Réessayez à la fin.' : 'La partie est complète.' }); return; }
        id = 1; while (net.players.some(p => p.id === id)) id++;
        net.players.push({ id, name: String(m.name || 'Lampyre').slice(0, 12) }); net.links.set(id, c);
        net.links.forEach((l, i) => l.send({ t: 'lobby', v: VERSION, id: i, cam: net.cam, players: net.players }));
        if (state === 'menu') lobby();
        return;
      }
      if (m.t === 'ready' && id > 0) { net.ready.add(id); if (state === 'menu') lobby(); return; }
      const e = state === 'play' && byId(id); if (!e || !e.alive) return;
      if (m.t === 'p' && [m.x, m.z, m.yaw, m.pitch, m.pace].every(num) && !wallAt(m.x, m.z)) { e.tx = m.x; e.tz = m.z; e.tyaw = m.yaw; e.pitch = m.pitch; e.pace = m.pace; }
      if (m.t === 'g' && Array.isArray(m.o) && Array.isArray(m.v) && m.o.length === 3 && m.v.length === 3 && [...m.o, ...m.v].every(num)) {
        const now = performance.now(); if (now - (e.podAt || -1e9) < 400 || Math.hypot(m.o[0] - e.x, m.o[2] - e.z) > 4 || Math.hypot(...m.v) > 25) return;
        e.podAt = now; e.owed = true; incoming(e, m); net.links.forEach((l, i) => { if (i !== id) l.send({ t: 'g', id, o: m.o, v: m.v }); });
      }
      if (m.t === 'gb' && duelling() && e.owed && performance.now() - e.podAt < 5000) { e.owed = false; const foe = ents.find(x => x !== e); if (foe) hurt(foe, m.near ? 70 : 40, e); }
      if (m.t === 's' && ARMS[m.arm] && Array.isArray(m.hits)) {
        showShot(e, m); net.links.forEach((l, i) => { if (i !== id) l.send({ t: 's', id, arm: m.arm, ends: m.ends }); });
        let left = ARMS[m.arm].n;
        for (const h of m.hits) { const x = byId(h[0]), n = Math.min(left, h[1] | 0); if (x && x !== e && n > 0) { left -= n; hurt(x, n * ARMS[m.arm].dmg, e); } }
      }
    });
    const gone = () => {
      if (id < 0 || net.peer !== peer || !net.links.has(id)) return;
      net.links.delete(id); net.ready.delete(id); net.players = net.players.filter(p => p.id !== id);
      if (state === 'menu') { cast_({ t: 'lobby', v: VERSION, players: net.players }); lobby(); } else { cast_({ t: 'left', id }); drop(id); }
    };
    c.on('close', gone); c.on('error', gone);
    c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') gone(); });
  });
}
function drop(id) {
  const e = byId(id); if (!e) return;
  if (e.mesh) scene.remove(e.mesh); ents = ents.filter(x => x !== e); feed(`${e.name} est parti`); hudScores();
}
function join() {
  const code = $('code').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) return status('Entrez le code à 5 caractères de votre ami.');
  if (!window.Peer) return status('Le module multijoueur ne se charge pas.');
  leave(); lobbyCam = false; askMotion(); status('Connexion…');
  const peer = net.peer = new Peer();
  const lost = t => { if (net.peer !== peer) return; leave(); showMenu(); status(t); };
  peer.on('error', e => netFail(peer, e));
  peer.on('open', () => {
    if (net.peer !== peer || net.host) return;
    const c = net.host = peer.connect(PREFIX + code, { reliable: true });
    setTimeout(() => { if (net.role !== 'guest') lost("L'autre téléphone ne répond pas. Mettez-vous sur le même Wi-Fi."); }, 15000);
    c.on('open', () => c.send({ t: 'hi', v: VERSION, name: myName() }));
    c.on('close', () => lost("L'hôte a quitté la partie."));
    c.on('iceStateChanged', s => { if (s === 'failed') lost('Connexion perdue.'); });
    c.on('data', m => { if (m && net.peer === peer) fromHost(m, code, lost); });
  });
}
function fromHost(m, code, lost) {
  if (m.t === 'no') return lost(String(m.why));
  if (m.t === 'lobby' && m.v !== VERSION) return lost('Versions différentes : rechargez la page sur les deux téléphones.');
  if (m.t === 'lobby') { net.role = 'guest'; if (num(m.cam)) net.cam = m.cam; if (num(m.id)) net.id = m.id; net.players = m.players; if (state === 'menu') { status(''); showCode(code); lobby(); } return; }
  if (m.t === 'go') return start(m);
  if (state === 'menu') return;
  const e = byId(m.id);
  if (m.t === 'st') {
    clock = m.clock; m.b.forEach((w, i) => { if (blooms[i]) blooms[i].wait = w; });
    for (const [id, x, z, yaw, pace, hp, alive, shield, score, outs] of m.e) {
      const o = byId(id); if (!o) continue;
      Object.assign(o, { hp, shield, score, outs });
      if (o !== me) { Object.assign(o, { tx: x, tz: z, tyaw: yaw, pace }); }
    }
  }
  if (m.t === 'over' && state === 'play') finish();
  if (m.t === 'left') drop(m.id);
  if (!e) return;
  if (m.t === 'sp') place(e, { x: m.x, z: m.z });
  if (m.t === 's') showShot(e, m);
  if (m.t === 'g') incoming(e, m);
  if (m.t === 'heal') { e.hp = m.hp; if (e === me) tone(600, 1200, .3, 'sine'); }
  if (m.t === 'hurt') { const by = byId(m.by); if (by) { e.hp = m.hp; e.outs = m.outs; by.score = m.score; struck(e, by, m.dead); } }
}
$('host').onclick = () => host(); $('join').onsubmit = e => { e.preventDefault(); join(); };
$('go').onclick = () => start();
$('name').value = prefs.name; $('name').oninput = e => { prefs.name = e.target.value.trim(); save(); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('link').textContent); $('copy').textContent = 'Lien copié'; } catch (e) { $('copy').textContent = 'Copiez le lien ci-dessus'; } };
// Garder l'écran allumé pendant la partie (si le navigateur le permet)
const awake = () => { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').catch(() => {}); };
document.addEventListener('click', awake); document.addEventListener('visibilitychange', awake);

// Écran de l'hôte masqué : l'affichage s'arrête, mais l'arbitre doit continuer pour l'invité
let hiddenAt = 0;
setInterval(() => {
  const now = performance.now();
  if (!document.hidden || net.role !== 'host' || state !== 'play') { hiddenAt = now; return; }
  for (let left = Math.min(3, (now - hiddenAt) / 1000); left > 0 && state === 'play'; left -= .05) tick(Math.min(.05, left));
  hiddenAt = now; if (state === 'play') sendState();
}, 250);

// Après un glissement rapide, Chrome mobile n'envoie pas le « click » suivant : on réagit au doigt levé
for (const id of ['reset', 'done', 'pause', 'zoom', 'arms']) $(id).addEventListener('touchend', e => {
  const q = e.changedTouches[0], b = $(id).getBoundingClientRect();
  if (backTo && id === 'arms') return;
  e.preventDefault(); // pas de second déclenchement par le click
  if (q.clientX >= b.left && q.clientX <= b.right && q.clientY >= b.top && q.clientY <= b.bottom) $(id).onclick(e);
}, { passive: false });

/* ---------- Boucle ---------- */
function resize() {
  const w = innerWidth, h = innerHeight; gl.setSize(w, h, false); cam.aspect = w / h; cam.clearViewOffset();
  cam.fov = w < h ? 82 : 68;
  // Dans le menu, on décale la vue pour laisser les personnages à côté du panneau
  if (state !== 'menu' && rules.cam) cam.fov = w < h ? 66 : 46;
  if (state === 'menu') { cam.fov = 48; if (w > 640) cam.setViewOffset(w, h, -Math.min(400, w) / 2, 0, w, h); else if (h > w) { cam.fov = 78; cam.setViewOffset(w, h, 0, h * .3, w, h); } }
  cam.updateProjectionMatrix();
}
addEventListener('resize', () => { resize(); applyLayout(); if (backTo) pickCtl(picked); });

const radar = $('radar').getContext('2d');
function drawRadar() {
  const s = 132 / N; radar.clearRect(0, 0, 132, 132); radar.fillStyle = '#042028d9'; radar.fillRect(0, 0, 132, 132);
  radar.fillStyle = '#3f7f88'; if (!rules.cam) grid.forEach((w, i) => w && radar.fillRect((i % N) * s, (i / N | 0) * s, s + .3, s + .3));
  const at = v => rules.cam ? 66 + v * 7 : (v / C + 9.5) * s;
  const dot = (o, c, r) => { radar.fillStyle = c; radar.beginPath(); radar.arc(at(o.x), at(o.z), r, 0, 7); radar.fill(); };
  if (rules.range) targets.forEach(t => t.up > .5 && dot(t, t.kind === 'fixe' ? '#6fd0c4' : t.kind === 'mobile' ? '#ffe45c' : '#ff6352', 4));
  blooms.forEach(b => b.wait || dot(b, '#fff', 2));
  ents.forEach(e => { if (e.alive && e !== me && (e.team === me.team || sees(me, e))) dot(e, '#' + e.color.toString(16).padStart(6, '0'), 4); });
  radar.save(); radar.translate(at(me.x), at(me.z)); radar.rotate(-me.yaw); radar.fillStyle = '#ffe45c';
  radar.beginPath(); radar.moveTo(0, -8); radar.lineTo(5, 5); radar.lineTo(-5, 5); radar.fill(); radar.restore();
}

const WHITE = new THREE.Color(0xffffff);
let last = 0, frame = 0, sendT = 0, slowT = 0, slowN = 0, sway = 0, lastYaw = 0;
// Si le téléphone peine, on baisse la finesse de l'image plutôt que la fluidité
function adapt(dt) {
  slowT += dt; if (++slowN < 45) return;
  if (slowT / slowN > .023 && ratio > .65) { ratio = Math.max(.65, ratio * .82); gl.setPixelRatio(ratio); resize(); }
  slowT = slowN = 0;
}
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (now - last) / 1000 || 0), t = now / 1000; last = now; frame++;
  if (state === 'play' && rules.cam && net.role !== 'solo') watch(now);
  if (state === 'play') { tick(dt); if (net.role !== 'solo' && (sendT += dt) > .032 && state === 'play') { sendT = 0; sendState(); } }
  if (state === 'play') adapt(dt);
  applyZoom(dt);
  if (state !== 'pause') {
    flyBolts(dt);
    for (const b of beams) if (b.visible) { b.life -= dt; const k = Math.max(0, b.life / .16); b.material.opacity = k; b.scale.x = b.scale.y = b.size * (.4 + k * .6); if (!k) b.visible = false; }
    for (const s of sparks) if (s.visible) { s.life -= dt; s.v.y -= 7 * dt; s.position.addScaledVector(s.v, dt); s.material.opacity = Math.max(0, s.life * 2); if (s.life <= 0) s.visible = false; }
    for (const b of blooms) { if (b.wait && state === 'play') b.wait = Math.max(0, b.wait - dt); b.head.scale.setScalar(b.wait ? .25 : 1); if (!calm) b.head.rotation.y = t * .5; }
  }
  if (state === 'menu') {
    cam.position.set(calm ? 0 : Math.sin(t * .3) * .5, 1.5, 5.7); cam.lookAt(0, 1.15, 0);
    if (!calm) cast.forEach((m, i) => { m.body.position.y = Math.abs(Math.sin(t * 2 + i)) * .12; m.body.rotation.z = Math.sin(t * 1.3 + i * 2) * .06; });
  } else if (me) {
    for (const e of ents) if (e.mesh && e.alive) {
      const m = e.mesh; m.position.set(e.x, (e.fly || 0) + (rules.cam ? Math.sin(e.bob) * .08 : 0), e.z); m.rotation.y = e.yaw;
      e.bob += dt * (e.pace || 0) * 2.2; const s = Math.sin(e.bob);
      e.jolt = Math.max(0, (e.jolt || 0) - dt * 5); m.body.rotation.x = e.jolt * .35; m.mat.color.setHex(e.color).lerp(WHITE, e.jolt);
      m.body.position.y = Math.abs(s) * .1; m.body.rotation.z = s * .05;
      m.feet[0].position.z = s * .2; m.feet[1].position.z = -s * .2;
      m.mat.emissiveIntensity = .05 + e.hp / 100 * .3; m.halo.material.opacity = e.shield > 0 ? .85 : .1 + e.hp / 100 * .35;
      if (rules.cam) { const k = Math.max(0, 1.6 - e.react); m.halo.scale.setScalar(3.4 + k * 2.2); m.halo.material.opacity += k * .35; }
    }
    if (state === 'play') me.bob += dt * (me.pace || 0) * 1.6;
    cam.position.set(me.x, me.alive ? EYE + (calm ? 0 : Math.sin(me.bob) * .035) : .5, me.z);
    if (rules.cam && gyro.on) {
      cam.quaternion.copy(gyro.q()); const d = V(0, 0, -1).applyQuaternion(cam.quaternion);
      me.yaw = Math.atan2(-d.x, -d.z); me.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    } else cam.rotation.set(me.pitch, me.yaw, 0);
    $('cross').classList.toggle('aim', !!rules.cam && net.role !== 'solo' && onTarget());
    if (shake > 0) { shake = Math.max(0, shake - dt * 4); if (!calm) cam.rotateZ(Math.sin(t * 60) * shake * .02); }
    if (crackT > 0) { crackT -= dt; crack.style.opacity = Math.max(0, Math.min(1, crackT)); if (crackT <= 0) cg.clearRect(0, 0, crack.width, crack.height); }
    hand.kick = Math.max(0, (hand.kick || 0) - dt * 6.5); hand.flash = Math.max(0, (hand.flash || 0) - dt * 14);
    sway += (Math.max(-.06, Math.min(.06, wrap(me.yaw - lastYaw) * 1.2)) - sway) * Math.min(1, dt * 9); lastYaw = me.yaw;
    const hh = Math.tan(cam.fov * Math.PI / 360) * .55, hw = hh * cam.aspect, kk = hand.kick * hand.kick;
    const gun = guns[me.arm], ads = gun.eye ? aimK * aimK * (3 - 2 * aimK) : 0, mix = (a, b) => a + (b - a) * ads;
    const bobY = Math.sin(me.bob) * .006 + Math.sin(t * 1.6) * .002, soft = 1 - ads * .8;
    hand.position.set(mix(Math.min(.21, hw * .62) + sway, sway * .12), mix(-hh * .5 + (gun.lift || 0) * -1, gun.eye ? -gun.eye[0] : 0) + bobY * soft, mix(-.5, gun.eye ? -gun.eye[1] : 0) + kk * .045 * (1 - ads * .55));
    hand.rotation.set(mix(.03, 0) + kk * .07 * (1 - ads * .75), mix(.1, 0) + sway * soft, sway * .8 * soft); hand.visible = me.alive && !(me.arm === SNIPER && aimK >= .5);
    if (me.arm === SNIPER) { const low = Math.min(1, aimK * 2), k = low * low; hand.position.y -= k * .42; hand.rotation.x -= k * .35; }
    poseLoad();
    dot.visible = me.alive && me.arm === BURST && aimK > .8; dot.scale.setScalar(onTarget() && document.body.classList.contains('duel') ? 1.35 : 1);
    flash.material.opacity = hand.flash; flash.scale.setScalar(.2 + hand.flash * .28); flashLight.intensity = hand.flash * 3;
    if (rules.cam && net.role !== 'solo') { const foe = ents.find(e => e !== me); if (foe) { $('fname').textContent = foe.name; $('fhp').style.transform = `scaleX(${foe.alive ? foe.hp / 100 : 0})`; } }
    const c = Math.ceil(clock); $('clock').textContent = rules.range ? 'Libre' : `${c / 60 | 0}:${String(c % 60).padStart(2, '0')}`;
    $('hp').style.transform = `scaleX(${me.hp / 100})`; const full = ARMS[me.arm].mag, left = me.mag[me.arm]; $('en').style.transform = `scaleX(${loading() ? me.loadU : left / full})`;
    $('ammo').textContent = `${left}/${full}`; $('load').classList.toggle('low', left <= full * .2); $('load').classList.toggle('busy', loading()); $('load').style.setProperty('--u', loading() ? me.loadU * 360 + 'deg' : '0deg');
    hitT -= dt; $('cross').classList.toggle('hit', hitT > 0);
    drawArc();
    if (msgT > 0 && (msgT -= dt) <= 0) $('msg').textContent = '';
    if (frame % 5 === 0 && (!rules.range || rules.cam) && !(rules.cam && net.role !== 'solo')) drawRadar();
  }
  if (rig.visible && me) drawLens(sway, t);
  gl.render(scene, cam);
}
showMenu(); requestAnimationFrame(loop);
if (/^#[A-Z0-9]{5}$/i.test(location.hash)) $('code').value = location.hash.slice(1).toUpperCase();

// Accès pour les tests automatiques
window.lampyres = { get bank() { return bank; }, get state() { return state; }, get ents() { return ents; }, get grid() { return grid; }, tick, MAPS, buildGrid, pickArm, get zoom() { return aimK < .5 ? 1 : mag(); }, get aim() { return aimK; }, nades, get arc() { return arc.visible; }, get targets() { return targets; }, tally, pose: () => [rig.visible, hand.visible, +aimK.toFixed(2)], get ratio() { return ratio; }, get clock() { return clock; }, set clock(v) { clock = v; } };
}}
}
