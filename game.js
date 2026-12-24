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
const ARMS = [
  { name: 'Rayon', dmg: 12, wait: .15, cost: 5, n: 1, spread: .012, size: .035 },
  { name: 'Éventail', dmg: 11, wait: .65, cost: 18, n: 6, spread: .085, size: .025 },
  { name: 'Lance', dmg: 60, wait: 1.05, cost: 30, n: 1, spread: 0, size: .1 },
];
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
const armTone = (i, vol) => {
  [() => { tone(760, 140, .1, 'sawtooth', vol * .4); noise(5200, .11, vol * 1.6); },
   () => { tone(260, 50, .22, 'square', vol * .5); noise(3000, .3, vol * 2.6); },
   () => { tone(150, 38, .4, 'sawtooth', vol * .9); noise(7000, .4, vol * 2.2); }][i]();
};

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
const wearTex = paint(256, 256, (g, w) => { // métal brossé, rayures et traces
  g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 1500; i++) { const v = 150 + Math.random() * 105 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(Math.random() * w, Math.random() * w, 20 + Math.random() * 90, 1); }
  for (let i = 0; i < 26; i++) { g.strokeStyle = Math.random() < .5 ? 'rgba(255,255,255,.6)' : 'rgba(60,60,60,.5)'; g.lineWidth = .6; const x = Math.random() * w, y = Math.random() * w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 40 - 20, y + Math.random() * 40 - 20); g.stroke(); }
});
wearTex.wrapS = wearTex.wrapT = THREE.RepeatWrapping; wearTex.repeat.set(3, 3);
const std = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, envMap: env, ...extra });
const worn = { map: wearTex, roughnessMap: wearTex, bumpMap: wearTex, bumpScale: .0012 };
const STEEL = std(0x3d454b, .95, .5, worn), ALU = std(0xc9ced0, .95, .42, worn), BRASS = std(0xc79a4e, 1, .35, worn), RUBBER = std(0x17191b, 0, .8), PAINT = std(0x27414a, .35, .5, worn);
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
const LENS = std(0x9fd8e0, .1, .05, { transparent: true, opacity: .35 });
const guns = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
{
  // Profil vu de côté (avant, hauteur), extrudé avec arêtes adoucies
  const side = (g, pts, w, mat, bevel = .005) => {
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: w - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    geo.translate(0, 0, bevel - w / 2); geo.rotateY(Math.PI / 2); return mesh(geo, mat, 0, 0, 0, g);
  };
  const tube = (g, r1, r2, from, to, y, mat, x = 0, open = false) => { const geo = new THREE.CylinderGeometry(r2, r1, to - from, 28, 1, open); geo.rotateX(-Math.PI / 2); return mesh(geo, mat, x, y, -(from + to) / 2, g); };
  const ring = (g, r, k, at, y, mat) => mesh(new THREE.TorusGeometry(r, k, 8, 28), mat, 0, y, -at, g);
  const screw = (g, at, y, w) => { for (const s of [-1, 1]) { const m = mesh(new THREE.CylinderGeometry(.007, .007, .004, 6), ALU, s * w / 2, y, -at, g); m.rotation.z = Math.PI / 2; } };
  const base = (g, w, body) => {
    side(g, [[-.2, .035], [-.2, -.03], [-.12, -.045], [.2, -.045], [.24, -.02], [.24, .035], [.2, .055], [-.16, .055]], w, body, .008);
    side(g, [[-.13, -.04], [-.05, -.04], [-.075, -.2], [-.16, -.2]], w * .72, RUBBER, .012);
    for (let i = 0; i < 5; i++) side(g, [[-.135 - i * .005, -.075 - i * .023], [-.055 - i * .004, -.075 - i * .023], [-.057 - i * .004, -.083 - i * .023], [-.137 - i * .005, -.083 - i * .023]], w * .8, STEEL, .002);
    const guard = mesh(new THREE.TorusGeometry(.038, .005, 6, 18, Math.PI), STEEL, 0, -.045, -.0, g); guard.rotation.set(0, Math.PI / 2, 0); guard.rotation.z = Math.PI;
    side(g, [[-.01, -.045], [.008, -.045], [.002, -.075], [-.006, -.075]], .012, ALU, .002);
    for (let i = 0; i < 11; i++) mesh(new THREE.BoxGeometry(w * .42, .01, .014), STEEL, 0, .066, .13 - i * .028, g);
    mesh(new THREE.BoxGeometry(w * .3, .008, .33), STEEL, 0, .06, -.01, g);
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(.006, .026, .012), STEEL, s * .014, .084, .13, g); // hausse
    for (const [a, y] of [[-.15, .02], [.19, .02], [.17, -.028], [-.09, -.028]]) screw(g, a, y, w);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(.003, .034, .006), RUBBER, s * w / 2, .008, .1 - i * .015, g); // ouïes
  };
  // Rayon : tube lumineux sous un manchon à anneaux
  let g = guns[0]; base(g, .072, PAINT);
  tube(g, .021, .021, .22, .53, .008, GLOW); tube(g, .03, .03, .23, .52, .008, LENS, 0, true);
  for (let i = 0; i < 6; i++) ring(g, .034, .0065, .26 + i * .047, .008, STEEL);
  for (const [x, y] of [[-.036, .008], [.036, .008], [0, -.028]]) tube(g, .006, .006, .22, .53, y, ALU, x);
  tube(g, .038, .042, .52, .575, .008, STEEL, 0, true); ring(g, .04, .006, .575, .008, ALU); tube(g, .03, .03, .55, .56, .008, HOT);
  tube(g, .026, .026, -.09, .13, -.004, BRASS, .035); tube(g, .012, .012, -.06, .1, .014, GLOW, .056);
  mesh(new THREE.BoxGeometry(.006, .03, .01), STEEL, 0, .062, -.5, g); g.tip = .58;
  // Éventail : court, large, six lentilles
  g = guns[1]; base(g, .092, STEEL);
  tube(g, .045, .05, .22, .36, .004, PAINT); tube(g, .05, .088, .35, .47, .004, STEEL); tube(g, .088, .092, .47, .5, .004, ALU, 0, true); ring(g, .09, .007, .5, .004, BRASS);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, x = Math.cos(a) * .054, y = .004 + Math.sin(a) * .054; tube(g, .021, .021, .465, .482, y, GLOW, x); const t = mesh(new THREE.TorusGeometry(.022, .004, 6, 18), STEEL, x, y, -.484, g); t.scale.z = .6; }
  tube(g, .012, .012, .46, .485, .004, HOT);
  side(g, [[.1, -.05], [.34, -.05], [.32, -.09], [.13, -.09]], .07, RUBBER, .012);
  for (let i = 0; i < 5; i++) ring(g, .05, .004, .24 + i * .024, .004, ALU);
  for (const x of [-.05, .05]) tube(g, .011, .011, -.1, .16, .02, GLOW, x); g.tip = .52;
  // Lance : longs rails, bobines de cuivre et cœur brûlant
  g = guns[2]; base(g, .066, ALU);
  for (const y of [.036, -.024]) side(g, [[.2, y], [.72, y], [.76, y + (y > 0 ? .004 : .014)], [.76, y + .012], [.7, y + .02], [.2, y + .02]], .034, STEEL, .004);
  tube(g, .01, .01, .2, .74, .016, HOT); tube(g, .017, .017, .2, .74, .016, LENS, 0, true);
  for (let i = 0; i < 9; i++) ring(g, .031, .0055, .27 + i * .05, .016, i % 3 ? BRASS : STEEL);
  tube(g, .024, .024, -.02, .2, .1, RUBBER); tube(g, .03, .024, .2, .25, .1, STEEL); tube(g, .021, .021, .249, .252, .1, LENS); tube(g, .024, .029, -.06, -.02, .1, STEEL); tube(g, .02, .02, -.061, -.059, .1, GLOW);
  for (const at of [.03, .15]) side(g, [[at - .012, .055], [at + .012, .055], [at + .012, .085], [at - .012, .085]], .022, STEEL, .003);
  g.tip = .77;
  guns.forEach(x => hand.add(x));
}
hand.tint = c => GLOW.color.setHex(c);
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
  Object.assign(m, { t: 0, dist: Math.max(.1, a.distanceTo(b)), size, color, hit, k, visible: true });
  m.halo.material.color.setHex(color); m.halo.scale.setScalar(size * 13); m.halo.visible = true; m.lookAt(b);
};
function flyBolts(dt) {
  for (const m of bolts) if (m.visible) {
    m.t += dt * 38; const len = Math.min(.9, m.dist * .3), u = Math.min(1, m.t / m.dist);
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

/* ---------- Partie ---------- */
let rules = { mode: 0, map: 0, time: 0, cam: 0 }, panelOpen = false;
let state = 'menu', ents = [], me = null, clock = 0, cast = [];
const input = { x: 0, z: 0, fire: false, keys: {} };
let fingered = matchMedia('(pointer:coarse)').matches;
const setFingered = v => { fingered = v; document.body.classList.toggle('fingered', v); };
setFingered(fingered);

const clearEnts = () => { ents.forEach(e => e.mesh && scene.remove(e.mesh)); ents = []; cast.forEach(m => scene.remove(m)); cast = []; };

function showMenu() {
  stopCam(); document.body.classList.remove('cam', 'duel'); camMenu(); status('');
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
  Object.assign(e, best, { tx: best.x, tz: best.z, hp: 100, en: 100, alive: true, shield: 2, cool: 0, goal: -1, foe: null, yaw: Math.atan2(best.x, best.z), tyaw: Math.atan2(best.x, best.z), pitch: 0 });
  if (e.mesh) e.mesh.visible = true;
}

// roster : liste des joueurs. go : message reçu de l'hôte, quand on est invité
function start(go) {
  if (net.role === 'guest' && !go) return;
  closeEdit(false); setScope(false);
  let roster;
  if (go) { rules = go.rules; roster = go.roster; }
  else {
    const cam = net.role === 'host' ? net.cam : prefs.cam;
    rules = { mode: cam ? 0 : prefs.mode, map: prefs.map, time: prefs.time, cam };
    const list = net.role === 'host' ? net.players : [{ id: 0, name: myName() }, ...NAMES.slice(0, rules.mode ? 5 : 3).map((name, i) => ({ id: i + 1, name, bot: true }))];
    roster = list.map((p, i) => ({ id: p.id, name: p.name, bot: !!p.bot, team: rules.mode ? i % 2 : rules.cam && i ? 1 : i }));
  }
  clearEnts();
  if (rules.cam) { scene.remove(world); blooms = []; grid = new Array(N * N).fill(false); scene.fog = null; }
  else { stopCam(); buildWorld(MAPS[rules.map]); }
  document.body.classList.toggle('cam', !!rules.cam); document.body.classList.toggle('duel', !!rules.cam && net.role !== 'solo');
  roster.forEach((p, i) => {
    const color = COLORS[p.bot ? i : p.team], mine = p.id === net.id;
    const e = { id: p.id, name: p.name, bot: p.bot, remote: !mine && !p.bot, team: p.team, color, score: 0, outs: 0, arm: p.bot ? i % 3 : 0, bob: Math.random() * 6, alive: false, react: 0, side: 1, sideT: 0 };
    if (mine) { me = e; hand.tint(color); } else { e.mesh = lantern(color); e.mesh.sh.visible = !rules.cam; if (!rules.cam || p.bot) scene.add(e.mesh); }
    ents.push(e);
  });
  if (go) ents.forEach((e, i) => place(e, { x: go.at[i][0], z: go.at[i][1] }));
  else ents.forEach(e => spawn(e, true));
  if (net.role === 'host') cast_({ t: 'go', rules, roster, at: ents.map(e => [e.x, e.z]) });
  clock = [120, 240][prefs.time];
  hand.visible = true; input.fire = false; input.keys = {}; input.x = input.z = 0;
  document.body.classList.add('playing');
  $('menu').hidden = $('panel').hidden = $('lobby').hidden = true; panelOpen = false; $('hud').hidden = false; $('feed').textContent = '';
  pickArm(0); state = 'play'; say('À vos lampes !', 1.4); resize(); hudScores(); applyLayout(); lock();
}

const label = e => e === me ? 'Vous' : e.name;
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const myName = () => (prefs.name || 'Lampyre').slice(0, 12);
const teamScore = t => ents.reduce((s, e) => s + (e.team === t ? e.score : 0), 0);
const hudScores = () => {
  const row = rules.mode ? TEAMS.map((n, t) => [n, COLORS[t], teamScore(t)]) : ents.map(e => [label(e), e.color, e.score]);
  $('scores').innerHTML = row.map(([n, c, s]) => `<span><i style="background:#${c.toString(16).padStart(6, '0')}"></i>${esc(n)} ${s}</span>`).join('');
};
let msgT = 0;
const say = (t, s) => { $('msg').textContent = t; msgT = s; };
const feed = t => { const d = document.createElement('div'); d.textContent = t; $('feed').prepend(d); while ($('feed').children.length > 4) $('feed').lastChild.remove(); setTimeout(() => d.remove(), 5000); };
const pickArm = i => { if (!me || backTo) return; me.arm = i; $('arms').querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', k === i)); guns.forEach((g, k) => { g.visible = k === i; }); flash.position.set(0, .008, -guns[i].tip); };

function board() {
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
  if (e.cool > 0 || e.en < a.cost || !e.alive) return;
  e.cool = a.wait; e.en -= a.cost; e.shield = 0;
  const o = V(e.x, EYE, e.z), r = () => (Math.random() + Math.random() - 1);
  const f = dirOf(e.yaw, e.pitch), right = V(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
  if (e === me) cam.updateMatrixWorld();
  const duel = rules.cam && net.role !== 'solo', shots = [];
  const muzzle = e === me ? hand.localToWorld(V(0, .008, -guns[e.arm].tip)) : V(e.x, .87, e.z).addScaledVector(right, .62).addScaledVector(f, .6);
  const hits = new Map(), ends = [];
  for (let i = 0; i < a.n; i++) {
    const d = dirOf(e.yaw + r() * (a.spread + err), e.pitch + r() * (a.spread + err) * .7);
    let t = reach(o, d), hit = null;
    for (const x of ents) {
      if (x === e || !x.alive || x.team === e.team) continue;
      const c = V(x.x - o.x, 1 + (x.fly || 0) - o.y, x.z - o.z), k = c.dot(d);
      if (k > 0 && k < t && c.addScaledVector(d, -k).length() < (e === me && fingered ? 1 : .75)) { t = k; hit = x; }
    }
    const end = o.clone().addScaledVector(d, t);
    ends.push([end.x, end.y, end.z].map(v => Math.round(v * 100) / 100));
    shots.push([end, hit]);
    if (hit) hits.set(hit, (hits.get(hit) || 0) + 1);
  }
  if (e === me) { hand.kick = e.arm === 1 ? 1.5 : e.arm === 2 ? 1.8 : .8; hand.flash = 1; flash.material.rotation = Math.random() * 6; flashLight.color.setHex(e.color); armTone(e.arm, .12); } else armTone(e.arm, .05 / (1 + Math.hypot(e.x - me.x, e.z - me.z) / 8));
  if (duel) { // duel réel : touché si une personne est dans le viseur
    hits.clear(); const foe = ents.find(x => x !== e), on = foe && foe.alive && onTarget();
    if (on) hits.set(foe, a.n);
    else if (e === me && foe && foe.alive && msgT <= 0) say('Mettez votre ami dans le viseur', .8);
    // L'impact est posé sur le corps détecté, sinon au loin dans la pièce
    shots.forEach(s => { s[1] = on ? foe : null; s[0] = on ? foePoint(.35) : o.clone().addScaledVector(s[0].sub(o).normalize(), 7); });
  }
  shots.forEach(([end, hit]) => { bolt(muzzle, end, e.color, a.size, !!hit, duel ? .8 : 1); if (e.arm === 2) beam(muzzle, end, e.color, .05); });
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
    armTone(m.arm, .08);
    const from = foePoint(.12), aim = cam.position.clone();
    for (let i = 0; i < a.n; i++) bolt(from, aim.clone().add(V(Math.random() * .6 - .3, Math.random() * .5 - .25, Math.random() * .6 - .3)), e.color, a.size, null, 1);
    wave(from, starTex, e.color, .6, 1.1, .14, 1); return;
  }
  const muzzle = V(e.x + Math.cos(e.yaw) * .62, .87, e.z - Math.sin(e.yaw) * .62);
  for (const p of m.ends.slice(0, a.n)) { if (!p.every(Number.isFinite)) return; const end = V(...p); const hit = ents.some(x => x !== e && x !== me && x.alive && Math.hypot(x.x - end.x, x.z - end.z) < 1.1); bolt(muzzle, end, e.color, a.size, hit, 1); if (m.arm === 2) beam(muzzle, end, e.color, .05); }
  armTone(m.arm, .05 / (1 + Math.hypot(e.x - me.x, e.z - me.z) / 8));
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
    bolt(V(e.x, 1 + e.fly, e.z), V(me.x, EYE - .1, me.z), e.color, .06, null, 1); wave(V(e.x, 1 + e.fly, e.z), starTex, e.color, 1, 2, .16, 1); armTone(2, .05); hurt(me, 20, e);
  }
}

function tick(dt) {
  clock = Math.max(0, clock - dt);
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
      if (input.fire || k.Space) shoot(e);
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
const showZoom = () => { if (!(prefs.zoom in ZOOMS)) prefs.zoom = 1; $('zoom').textContent = '×' + ZOOMS[prefs.zoom]; };
$('zoom').onclick = e => { prefs.zoom = (prefs.zoom + 1) % ZOOMS.length; save(); showZoom(); e.currentTarget.blur(); };
$('scope').addEventListener('pointerdown', e => { if (state === 'play' && !panelOpen) { e.preventDefault(); setScope(!scoped); } });
showZoom();
// Grossit la 3D et l'image de la caméra du même facteur
function applyZoom(dt) {
  if (scoped && !me.alive) setScope(false);
  const to = scoped ? ZOOMS[prefs.zoom] : 1; if (cam.zoom === to) return;
  cam.zoom = Math.abs(to - cam.zoom) < .02 || calm ? to : cam.zoom + (to - cam.zoom) * Math.min(1, dt * 16);
  cam.updateProjectionMatrix(); video.style.transform = cam.zoom === 1 ? '' : `scale(${cam.zoom})`;
}

/* ---------- Emplacement des commandes ----------
   Position du centre en fraction d'écran + taille, séparément en portrait et en paysage. */
const MOVABLE = ['fire', 'scope', 'arms', 'bars'];
const LABELS = { fire: 'Tirer', scope: 'Loupe', arms: 'Prismes', bars: 'Flamme et prisme' };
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
  k /= cam.zoom; // visée plus fine dans la loupe
  if (gyro.on && rules.cam) { gyro.off -= dx * k * prefs.sens; return; }
  me.yaw -= dx * k * prefs.sens; me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch - dy * k * prefs.sens));
};
document.addEventListener('mousemove', e => { if (locked()) look(e.movementX, e.movementY, .0022); });
document.addEventListener('mouseup', e => { if (e.button === 2) setScope(false); else input.fire = false; });

const fingers = new Map(), stick = $('stick'), knob = stick.firstElementChild;
const endTouches = () => { fingers.clear(); input.x = input.z = 0; stick.style.display = 'none'; };
const down = (e, fire) => {
  if (state !== 'play' || panelOpen) return;
  if (e.pointerType === 'mouse') { if (fire !== true) { if (!locked()) lock(); if (e.button === 0) input.fire = true; if (e.button === 2) setScope(true); fingers.set(e.pointerId, { kind: 'look', x: e.clientX, y: e.clientY }); return; } }
  else if (!fingered) setFingered(true);
  e.preventDefault();
  const kind = fire === true ? 'fire' : !rules.cam && e.clientX < innerWidth / 2 && ![...fingers.values()].some(f => f.kind === 'move') ? 'move' : 'look';
  fingers.set(e.pointerId, { kind, x: e.clientX, y: e.clientY });
  if (kind === 'fire') input.fire = true;
  if (kind === 'move') { stick.style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; knob.style.transform = ''; }
  try { e.target.setPointerCapture(e.pointerId); } catch (x) {}
};
pad.addEventListener('pointerdown', down);
$('fire').addEventListener('pointerdown', e => down(e, true));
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
};
document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
document.addEventListener('contextmenu', e => { if (state === 'play') e.preventDefault(); });

document.addEventListener('keydown', e => {
  if (state === 'play' && !panelOpen) {
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    input.keys[e.code] = true;
    const d = /^(?:Digit|Numpad)([123])$/.exec(e.code); if (d) pickArm(d[1] - 1);
    if (e.code === 'KeyF' && !e.repeat) setScope(!scoped);
    if (e.code === 'KeyP' || e.code === 'Escape') pause();
  } else if (state === 'pause' && e.code === 'KeyP') resume();
});
document.addEventListener('keyup', e => { delete input.keys[e.code]; });
addEventListener('blur', () => { if (net.role === 'solo') pause(); else { input.keys = {}; input.fire = false; } });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function resume() { if (state === 'over') { if (net.role === 'host' && (net.players.length < 2 || (net.cam && net.players.some(p => !net.ready.has(p.id))))) { $('ptitle').textContent = 'Il manque un ami'; return; } return start(); } $('panel').hidden = true; panelOpen = false; state = 'play'; lock(); }
$('solo').onclick = async () => {
  leave(); askMotion();
  if (prefs.cam) { status('Ouverture de la caméra…'); const bad = await openCam(false); if (bad) return status(bad); status(''); }
  start();
}; $('pause').onclick = pause; $('resume').onclick = resume; $('quit').onclick = $('exit').onclick = () => { leave(); showMenu(); };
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
const camMenu = () => $('menu').classList.toggle('withcam', !!prefs.cam);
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
  const k = scoped ? 1 / ZOOMS[prefs.zoom] : wide ? 1 : .5, z = { x: (1 - k) / 2, y: (1 - k) / 2, k };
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
  x *= cam.zoom; y *= cam.zoom;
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
const VERSION = 3, PREFIX = 'lampyres-arene-', MAX = 6;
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
    hand.position.set(Math.min(.21, hw * .62) + sway, -hh * .5 + Math.sin(me.bob) * .006 + Math.sin(t * 1.6) * .002, -.5 + kk * .045);
    hand.rotation.set(.03 + kk * .07, .1 + sway, sway * .8); hand.visible = me.alive && cam.zoom < 1.3;
    $('lens').className = $('cross').className;
    flash.material.opacity = hand.flash; flash.scale.setScalar(.2 + hand.flash * .28); flashLight.intensity = hand.flash * 3;
    if (rules.cam && net.role !== 'solo') { const foe = ents.find(e => e !== me); if (foe) { $('fname').textContent = foe.name; $('fhp').style.transform = `scaleX(${foe.alive ? foe.hp / 100 : 0})`; } }
    const c = Math.ceil(clock); $('clock').textContent = `${c / 60 | 0}:${String(c % 60).padStart(2, '0')}`;
    $('hp').style.transform = `scaleX(${me.hp / 100})`; $('en').style.transform = `scaleX(${me.en / 100})`;
    hitT -= dt; $('cross').classList.toggle('hit', hitT > 0);
    if (msgT > 0 && (msgT -= dt) <= 0) $('msg').textContent = '';
    if (frame % 5 === 0 && !(rules.cam && net.role !== 'solo')) drawRadar();
  }
  gl.render(scene, cam);
}
showMenu(); requestAnimationFrame(loop);
if (/^#[A-Z0-9]{5}$/i.test(location.hash)) $('code').value = location.hash.slice(1).toUpperCase();

// Accès pour les tests automatiques
window.lampyres = { get state() { return state; }, get ents() { return ents; }, get grid() { return grid; }, tick, MAPS, buildGrid, pickArm, get zoom() { return cam.zoom; }, get ratio() { return ratio; }, get clock() { return clock; }, set clock(v) { clock = v; } };
}}
}
