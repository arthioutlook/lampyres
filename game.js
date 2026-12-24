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

let prefs = { cam: 1, mode: 0, map: 0, name: '', time: 0, sens: 1, sound: true, wins: 0, best: 0 };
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
const armTone = (i, vol) => [() => tone(980, 320, .11, 'triangle', vol), () => tone(520, 130, .2, 'square', vol * .5), () => tone(240, 1500, .28, 'sawtooth', vol * .5)][i]();

/* ---------- Rendu ---------- */
if (!window.THREE) fail(); else {
let gl;
try { gl = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true }); } catch (e) { fail(); }
if (gl) {
gl.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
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
const DARK = lam(0x0a2930), DARK2 = lam(0x14444d);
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
  const mat = lam(color, color, .3);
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

// Lampe tenue par le joueur
const hand = new THREE.Group(); cam.add(hand);
{
  const g1 = mesh(gunGeo, DARK2, 0, 0, 0, hand); g1.scale.set(.9, .9, 1.1);
  const r1 = mesh(new THREE.TorusGeometry(.1, .025, 6, 16), lam(0xffe45c, 0xffe45c, .5), 0, 0, -.2, hand);
  const l1 = mesh(lensGeo, new THREE.MeshBasicMaterial({ color: 0xffe45c }), 0, 0, -.34, hand); l1.scale.setScalar(.8);
  hand.tint = c => { for (const m of [r1.material, l1.material]) { m.color.setHex(c); if (m.emissive) m.emissive.setHex(c); } };
  mesh(new THREE.BoxGeometry(.09, .26, .12), DARK, 0, -.16, .14, hand);
}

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
  state = 'menu'; clearEnts(); buildWorld(MAPS[prefs.map]);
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
  pickArm(0); state = 'play'; say('À vos lampes !', 1.4); resize(); hudScores(); lock();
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
const pickArm = i => { if (!me) return; me.arm = i; $('arms').querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', k === i)); };

function board() {
  const l = [...ents].sort((a, b) => b.score - a.score || a.outs - b.outs);
  $('board').innerHTML = '<tr><th>Lanterne</th><th>Éteintes</th><th>Chutes</th></tr>' + l.map(e => `<tr class="${e === me ? 'me' : ''}"><td>${esc(label(e))}${rules.mode ? ' (' + TEAMS[e.team] + ')' : ''}</td><td>${e.score}</td><td>${e.outs}</td></tr>`).join('');
}
function pause() {
  if (state !== 'play') return;
  if (net.role === 'solo') state = 'pause'; // entre amis, la partie continue
  panelOpen = true; input.fire = false; input.keys = {}; endTouches(); unlock();
  $('ptitle').textContent = net.role === 'solo' ? 'Pause' : 'La partie continue'; $('resume').hidden = false; $('resume').textContent = 'Reprendre'; board(); $('panel').hidden = false; $('resume').focus();
}
function finish() {
  if (net.role === 'host') { sendState(); cast_({ t: 'over' }); }
  state = 'over'; panelOpen = true; input.fire = false; endTouches(); unlock();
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
  const muzzle = e === me ? o.clone().addScaledVector(f, .75).addScaledVector(right, .26).add(V(0, -.2, 0)) : V(e.x, .87, e.z).addScaledVector(right, .62).addScaledVector(f, .6);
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
    beam(muzzle, end, e.color, a.size); burst(end, e.color, hit ? 3 : 1, 1.5);
    if (hit) hits.set(hit, (hits.get(hit) || 0) + 1);
  }
  if (e === me) { hand.kick = 1; armTone(e.arm, .12); } else armTone(e.arm, .05 / (1 + Math.hypot(e.x - me.x, e.z - me.z) / 8));
  if (rules.cam && net.role !== 'solo') { // duel réel : touché si une personne est dans le viseur
    hits.clear(); const foe = ents.find(x => x !== e);
    if (foe && foe.alive && onTarget()) hits.set(foe, a.n);
  }
  const msg = { t: 's', id: e.id, arm: e.arm, ends };
  if (net.role === 'guest') { msg.hits = [...hits].map(([x, n]) => [x.id, n]); net.host.send(msg); return; }
  if (net.role === 'host') cast_(msg);
  hits.forEach((n, x) => hurt(x, n * a.dmg, e));
}
// Tir d'un autre téléphone : on ne montre que les rayons
function showShot(e, m) {
  const a = ARMS[m.arm]; if (!a || !Array.isArray(m.ends)) return;
  e.shield = 0;
  if (rules.cam) return armTone(m.arm, .05);
  const muzzle = V(e.x + Math.cos(e.yaw) * .62, .87, e.z - Math.sin(e.yaw) * .62);
  for (const p of m.ends.slice(0, a.n)) { if (!p.every(Number.isFinite)) return; const end = V(...p); beam(muzzle, end, e.color, a.size); burst(end, e.color, 1, 1.5); }
  armTone(m.arm, .05 / (1 + Math.hypot(e.x - me.x, e.z - me.z) / 8));
}

let hitT = 0;
function hurt(x, dmg, by) {
  if (x.shield > 0 || !x.alive || x.team === by.team) return;
  x.hp = Math.max(0, x.hp - dmg);
  const dead = !x.hp;
  if (dead) { x.outs++; by.score++; }
  if (net.role === 'host') cast_({ t: 'hurt', id: x.id, by: by.id, dead, hp: x.hp, outs: x.outs, score: by.score });
  struck(x, by, dead);
}
function struck(x, by, dead) {
  if (by === me) { hitT = .12; tone(1300, 1700, .06, 'sine', .1); }
  if (x === me) { $('hurt').style.opacity = .75; setTimeout(() => $('hurt').style.opacity = 0, 90); tone(170, 70, .16, 'square', .07); }
  else if (x.bot && rules.cam) x.react = Math.max(x.react, 2.5); // toucher un bot interrompt son tir
  else if (x.bot && !x.foe) { x.foe = by; x.react = .15; }
  if (!dead) return;
  x.alive = false; x.back = 3;
  if (x.mesh) burst(V(x.x, 1 + (x.fly || 0), x.z), x.color, 16, 4);
  if (x.mesh) x.mesh.visible = false;
  feed(`${label(by)} ${by === me ? 'éteignez' : 'éteint'} ${x === me ? 'votre flamme' : x.name}`);
  if (by === me) { say(`${x.name} est éteint`, 1); tone(520, 1040, .25); }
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
    beam(V(e.x, 1 + e.fly, e.z), V(me.x, EYE - .4, me.z), e.color, .05); armTone(2, .05); hurt(me, 20, e);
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
      const f = Math.min(1, dt * 14); e.x += (e.tx - e.x) * f; e.z += (e.tz - e.z) * f; e.yaw += wrap(e.tyaw - e.yaw) * f;
    }
    if (!boss) continue;
    for (const b of blooms) if (!b.wait && e.hp < 100 && Math.hypot(b.x - e.x, b.z - e.z) < 1.3) {
      e.hp = Math.min(100, e.hp + 45); b.wait = 12; burst(V(b.x, 1, b.z), 0xffd98a, 6);
      if (e === me) tone(600, 1200, .3, 'sine');
      if (net.role === 'host') cast_({ t: 'heal', id: e.id, hp: e.hp });
    }
  }
}

/* ---------- Commandes ---------- */
const view = $('view'), pad = $('touch');
const locked = () => document.pointerLockElement === pad;
function lock() { if (fingered || rules.cam || !pad.requestPointerLock) return; try { const p = pad.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
function unlock() { if (locked()) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => { if (!locked()) pause(); });
const look = (dx, dy, k) => {
  if (state !== 'play' || panelOpen || !me.alive) return;
  if (gyro.on && rules.cam) { gyro.off -= dx * k * prefs.sens; return; }
  me.yaw -= dx * k * prefs.sens; me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch - dy * k * prefs.sens));
};
document.addEventListener('mousemove', e => { if (locked()) look(e.movementX, e.movementY, .0022); });
document.addEventListener('mouseup', () => { input.fire = false; });

const fingers = new Map(), stick = $('stick'), knob = stick.firstElementChild;
const endTouches = () => { fingers.clear(); input.x = input.z = 0; stick.style.display = 'none'; };
const down = (e, fire) => {
  if (state !== 'play' || panelOpen) return;
  if (e.pointerType === 'mouse') { if (fire !== true) { if (!locked()) lock(); if (e.button === 0) input.fire = true; fingers.set(e.pointerId, { kind: 'look', x: e.clientX, y: e.clientY }); return; } }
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
const onTarget = () => performance.now() - seenAt < 350;
const camMenu = () => $('menu').classList.toggle('withcam', !!prefs.cam);
function stopCam() { camOn = false; if (video.srcObject) { video.srcObject.getTracks().forEach(t => t.stop()); video.srcObject = null; } }
// Renvoie un message d'erreur, ou rien si tout est prêt
async function openCam(people) {
  if (!navigator.mediaDevices) return 'La caméra exige une adresse https (Vercel par exemple).';
  try {
    if (!camOn) {
      video.srcObject = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      await video.play(); camOn = true;
    }
  } catch (e) { stopCam(); return e.name === 'NotAllowedError' ? 'Autorisez la caméra pour jouer dans ce mode.' : 'Aucune caméra disponible.'; }
  if (people && !detector) {
    try {
      const { ObjectDetector, FilesetResolver } = await import('./vision/vision_bundle.mjs');
      detector = await ObjectDetector.createFromOptions(await FilesetResolver.forVisionTasks('./vision/wasm'), {
        baseOptions: { modelAssetPath: './vision/personne.tflite' }, runningMode: 'VIDEO', categoryAllowlist: ['person'], scoreThreshold: .4, maxResults: 4,
      });
      detector.detectForVideo(video, performance.now());
    } catch (e) { console.warn(e); stopCam(); return "La détection des joueurs n'a pas pu se charger. Réessayez."; }
  }
}
// Une personne est-elle au centre de l'image ?
function watch(now) {
  if (!detector || !camOn || now - lastTry < 130 || video.readyState < 2) return;
  lastTry = now;
  const X = video.videoWidth / 2, Y = video.videoHeight / 2, pad = X * .03;
  try {
    if (detector.detectForVideo(video, now).detections.some(({ boundingBox: b }) => X > b.originX - pad && X < b.originX + b.width + pad && Y > b.originY - pad && Y < b.originY + b.height + pad)) seenAt = performance.now();
  } catch (e) {}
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
const PREFIX = 'lampyres-arene-', MAX = 6;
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
        if (state === 'play' || net.players.length >= (net.cam ? 2 : MAX)) { c.send({ t: 'no', why: state === 'play' ? 'Partie en cours. Réessayez à la fin.' : 'La partie est complète.' }); return; }
        id = 1; while (net.players.some(p => p.id === id)) id++;
        net.players.push({ id, name: String(m.name || 'Lampyre').slice(0, 12) }); net.links.set(id, c);
        net.links.forEach((l, i) => l.send({ t: 'lobby', id: i, cam: net.cam, players: net.players }));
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
      if (state === 'menu') { cast_({ t: 'lobby', players: net.players }); lobby(); } else { cast_({ t: 'left', id }); drop(id); }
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
    c.on('open', () => c.send({ t: 'hi', name: myName() }));
    c.on('close', () => lost("L'hôte a quitté la partie."));
    c.on('iceStateChanged', s => { if (s === 'failed') lost('Connexion perdue.'); });
    c.on('data', m => { if (m && net.peer === peer) fromHost(m, code, lost); });
  });
}
function fromHost(m, code, lost) {
  if (m.t === 'no') return lost(String(m.why));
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

/* ---------- Boucle ---------- */
function resize() {
  const w = innerWidth, h = innerHeight; gl.setSize(w, h, false); cam.aspect = w / h; cam.clearViewOffset();
  cam.fov = w < h ? 82 : 68;
  // Dans le menu, on décale la vue pour laisser les personnages à côté du panneau
  if (state !== 'menu' && rules.cam) cam.fov = w < h ? 66 : 46;
  if (state === 'menu') { cam.fov = 48; if (w > 640) cam.setViewOffset(w, h, -Math.min(400, w) / 2, 0, w, h); else if (h > w) { cam.fov = 78; cam.setViewOffset(w, h, 0, h * .3, w, h); } }
  cam.updateProjectionMatrix();
}
addEventListener('resize', resize);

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

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
let last = 0, frame = 0, sendT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (now - last) / 1000 || 0), t = now / 1000; last = now; frame++;
  if (state === 'play' && rules.cam && net.role !== 'solo') watch(now);
  if (state === 'play') { tick(dt); if (net.role !== 'solo' && (sendT += dt) > .05 && state === 'play') { sendT = 0; sendState(); } }
  if (state !== 'pause') {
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
    hand.kick = Math.max(0, (hand.kick || 0) - dt * 7);
    hand.position.set(.27, -.24 + Math.sin(me.bob) * .008, -.6 + hand.kick * .09); hand.visible = me.alive;
    const c = Math.ceil(clock); $('clock').textContent = `${c / 60 | 0}:${String(c % 60).padStart(2, '0')}`;
    $('hp').style.transform = `scaleX(${me.hp / 100})`; $('en').style.transform = `scaleX(${me.en / 100})`;
    hitT -= dt; $('cross').classList.toggle('hit', hitT > 0);
    if (msgT > 0 && (msgT -= dt) <= 0) $('msg').textContent = '';
    if (frame % 4 === 0) drawRadar();
  }
  gl.render(scene, cam);
}
showMenu(); requestAnimationFrame(loop);
if (/^#[A-Z0-9]{5}$/i.test(location.hash)) $('code').value = location.hash.slice(1).toUpperCase();

// Accès pour les tests automatiques
window.lampyres = { get state() { return state; }, get ents() { return ents; }, get grid() { return grid; }, tick, MAPS, buildGrid, get clock() { return clock; }, set clock(v) { clock = v; } };
}}
}
