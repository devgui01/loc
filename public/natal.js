/* ════════════════════════════════════════════════════════════════
   Feliz Natal — cena 3D em Three.js (sem dependências externas além
   do three.module.min.js local em ./vendor/)
   ════════════════════════════════════════════════════════════════ */
import * as THREE from './vendor/three.module.min.js';

const canvas = document.getElementById('scene');
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const PARADO = new URLSearchParams(location.search).has('parado');   // ?parado=1 deixa a câmera fixa

let renderer;
try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (err) {
    document.getElementById('semWebgl').style.display = 'block';
    throw err;
}
window.__natalReady = true;
const semWebglEl = document.getElementById('semWebgl');
if (semWebglEl) semWebglEl.style.display = 'none';
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a1230, 0.016);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 300);
const CAM_DIST = 12.6;
const target = new THREE.Vector3(0, 2.35, 0);
let az = 0.0;          // azimute (giro horizontal)
let phi = 1.40;        // polar (inclinação)
let velAz = 0;
let dragging = false;

const world = new THREE.Group();
scene.add(world);

/* ───────────────────────── texturas procedural ───────────────────────── */
function glowTexture(size = 128) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0.00, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.25)');
    g.addColorStop(0.70, 'rgba(255,255,255,0.06)');
    g.addColorStop(1.00, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
function flakeTexture(size = 64) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0.00, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.80, 'rgba(255,255,255,0.15)');
    g.addColorStop(1.00, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
function snowGroundTexture(size = 512) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    x.fillStyle = '#d7e3fb'; x.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
        const r = 12 + Math.random() * 46;
        const px = Math.random() * size, py = Math.random() * size;
        const bright = Math.random() > 0.45;
        const g = x.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, bright ? 'rgba(255,255,255,0.30)' : 'rgba(160,186,235,0.22)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 7);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
function shadowTexture(size = 128) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(4,8,22,0.62)');
    g.addColorStop(0.55, 'rgba(4,8,22,0.32)');
    g.addColorStop(1, 'rgba(4,8,22,0)');
    x.fillStyle = g; x.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
}
const TEX_GLOW = glowTexture();
const TEX_FLAKE = flakeTexture();
const TEX_SHADOW = shadowTexture();

const M = (color, o = {}) => new THREE.MeshStandardMaterial({
    color,
    roughness: o.r ?? 0.78,
    metalness: o.m ?? 0.0,
    emissive: o.e ?? 0x000000,
    emissiveIntensity: o.ei ?? 0.0,
    flatShading: !!o.flat
});
const SH = (r, w = 24, h = 16) => new THREE.SphereGeometry(r, w, h);

/* sombra falsa no chão (mancha escura suave) */
function blob(x, z, sx, sz, op = 0.9) {
    const m = new THREE.Mesh(
        new THREE.PlaneGeometry(sx, sz),
        new THREE.MeshBasicMaterial({ map: TEX_SHADOW, transparent: true, opacity: op, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z);
    world.add(m);
}
/* halo aditivo (luz/brilho) */
function halo(x, y, z, size, color, op = 0.85) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: TEX_GLOW, color, transparent: true, opacity: op,
        blending: THREE.AdditiveBlending, depthWrite: false
    }));
    s.position.set(x, y, z); s.scale.set(size, size, 1);
    return s;
}

/* ───────────────────────────── luzes ───────────────────────────── */
world.add(new THREE.HemisphereLight(0x9fb9ff, 0x1b2547, 0.85));

const moonLight = new THREE.DirectionalLight(0xc6d8ff, 1.9);
moonLight.position.set(-7, 12, 8);
world.add(moonLight);

const rimLight = new THREE.DirectionalLight(0x7fa8ff, 0.9);
rimLight.position.set(7, 5, -9);
world.add(rimLight);

/* ───────────────────────────── céu / lua ───────────────────────────── */
const moon = new THREE.Mesh(SH(2.6, 40, 24), new THREE.MeshBasicMaterial({ color: 0xeaf1ff, toneMapped: false }));
moon.position.set(-14, 11.5, -32);
world.add(moon);
moon.add(halo(0, 0, 0, 8.5, 0xdfe9ff, 0.85));
moon.add(halo(0, 0, 0, 22, 0x8fb0ff, 0.35));

// estrelas
let starsMat;
(function stars() {
    const N = 900, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
        const r = 70 + Math.random() * 60;
        const th = Math.random() * Math.PI * 2;
        const ph = Math.random() * Math.PI * 0.46;      // só acima do horizonte
        pos[i * 3] = Math.cos(th) * Math.cos(ph) * r;
        pos[i * 3 + 1] = Math.sin(ph) * r + 4;
        pos[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
        size: 1.5, map: TEX_GLOW, transparent: true, opacity: 0.95,
        depthWrite: false, blending: THREE.AdditiveBlending, color: 0xd8e6ff, sizeAttenuation: true
    });
    const p = new THREE.Points(g, mat);
    p.userData.mat = mat;
    world.add(p);
    starsMat = mat;
})();

/* ───────────────────────────── chão de neve ───────────────────────────── */
const ground = new THREE.Mesh(
    new THREE.CircleGeometry(70, 72),
    new THREE.MeshStandardMaterial({ map: snowGroundTexture(), color: 0xffffff, roughness: 0.95, metalness: 0.0 })
);
ground.rotation.x = -Math.PI / 2;
world.add(ground);

// montinhos de neve ao redor
[[-6, -3, 2.6, 0.55], [5.5, -4, 3.2, 0.6], [8, 1, 2.4, 0.5], [-8, 2, 2.8, 0.5], [0, -7, 4.2, 0.7]]
    .forEach(([x, z, r, h]) => {
        const m = new THREE.Mesh(SH(1, 20, 12), M(0xe4edff, { r: 0.98 }));
        m.position.set(x, 0, z); m.scale.set(r, h, r); world.add(m);
    });

/* ───────────────────────────── árvore de Natal ───────────────────────────── */
const tree = new THREE.Group();
tree.position.set(-2.25, 0, -0.45);
world.add(tree);

const greens = [0x0f5f37, 0x0e6a3c, 0x12804a, 0x0f5f37, 0x0e6a3c];
const layers = [
    { r: 1.18, h: 1.12, y: 0.68 },
    { r: 0.98, h: 1.02, y: 1.42 },
    { r: 0.77, h: 0.94, y: 2.08 },
    { r: 0.56, h: 0.86, y: 2.70 },
    { r: 0.36, h: 0.78, y: 3.28 }
];
// tronco
const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 0.85, 12), M(0x5a3a1f, { r: 0.95 }));
trunk.position.y = 0.42; tree.add(trunk);

layers.forEach((L, i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(L.r, L.h, 20), M(greens[i], { r: 0.88, flat: false }));
    cone.position.y = L.y + L.h / 2;
    cone.rotation.y = i * 0.5;
    tree.add(cone);
});

// saia vermelha na base
const skirt = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.42, 0.06, 36), M(0xb01f2b, { r: 0.85 }));
skirt.position.y = 0.03; tree.add(skirt);
const skirtRim = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.055, 8, 44), M(0xf7f9ff, { r: 0.9 }));
skirtRim.rotation.x = Math.PI / 2; skirtRim.position.y = 0.035; tree.add(skirtRim);

// topo da árvore (para posicionar enfeites)
const treeTop = 3.28 + 0.78;

function radiusAt(y) {
    for (let i = layers.length - 1; i >= 0; i--) {
        const L = layers[i];
        if (y >= L.y && y <= L.y + L.h) return L.r * (1 - (y - L.y) / L.h);
    }
    return 0;
}

/* estrela do topo */
const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.30, 0), M(0xffe08a, { r: 0.25, m: 0.7, e: 0xffc24d, ei: 2.4 }));
star.position.y = treeTop + 0.30;
star.scale.set(1, 1.25, 1);
tree.add(star);
const starHalo = halo(0, treeTop + 0.30, 0, 2.4, 0xffcf7a, 0.95);
tree.add(starHalo);
const starLight = new THREE.PointLight(0xffc66b, 26, 11, 2);
starLight.position.set(0, treeTop + 0.30, 0.4);
tree.add(starLight);

/* guirlanda metálica em espiral */
(function tinsel() {
    const pts = [];
    for (let i = 0; i <= 140; i++) {
        const y = 0.85 + (i / 140) * (treeTop - 0.95);
        const a = (i / 140) * Math.PI * 9.5;
        const r = radiusAt(y) + 0.035;
        if (r > 0.05) pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const m = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 220, 0.022, 5, false),
        M(0xf0c66b, { r: 0.28, m: 0.9, e: 0x6b4b10, ei: 0.35 })
    );
    tree.add(m);
})();

/* enfeites (bolas) + luzinhas piscando */
const bulbs = [];
const baubles = [];
const palette = [0xe63946, 0xffc94d, 0xf7f9ff, 0x4aa3ff, 0x39d353, 0xff7ab0];
const ballGeo = new THREE.SphereGeometry(1, 18, 14);

for (let i = 0; i < 54; i++) {
    const y = 0.95 + Math.random() * (treeTop - 1.25);
    const rAt = radiusAt(y);
    if (rAt < 0.08) continue;
    const a = Math.random() * Math.PI * 2;
    const r = rAt + 0.04;
    const col = palette[i % palette.length];
    const size = 0.085 + Math.random() * 0.05;
    const mat = M(col, { r: 0.22, m: 0.45, e: col, ei: 0.45 });
    const b = new THREE.Mesh(ballGeo, mat);
    b.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    b.scale.setScalar(size);
    tree.add(b);
    baubles.push({ mat, phase: Math.random() * Math.PI * 2, base: 0.35 + Math.random() * 0.3 });
}

for (let i = 0; i < 40; i++) {
    const t = (i + 0.5) / 40;
    const y = 0.9 + t * (treeTop - 1.0);
    const a = t * Math.PI * 9.5 + Math.PI * 0.35;
    const r = radiusAt(y) + 0.06;
    if (r < 0.07) continue;
    const warm = i % 3 === 0;
    const col = warm ? 0xffd479 : (i % 3 === 1 ? 0xfff1c9 : 0xffb347);
    const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.6, roughness: 0.4, toneMapped: false });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mat);
    b.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    tree.add(b);
    bulbs.push({ mat, phase: Math.random() * Math.PI * 2 });
}
blob(-2.25, -0.45, 4.2, 4.2, 0.85);

/* ────────────────────────────── Papai Noel ────────────────────────────── */
const santa = new THREE.Group();
santa.position.set(0.35, 0.0, 1.05);
santa.rotation.y = 0.10;
world.add(santa);

const cRed = M(0xd22f35, { r: 0.62 });
const cRedDark = M(0xa81f26, { r: 0.66 });
const cWhite = M(0xf8faff, { r: 0.9 });
const cSkin = M(0xf2c39c, { r: 0.75 });
const cBlack = M(0x14161d, { r: 0.5 });
const cGold = M(0xffc94d, { r: 0.28, m: 0.85, e: 0x7a5410, ei: 0.35 });
const cPink = M(0xf29494, { r: 0.8 });

(function buildSanta() {
    // pernas + botas
    [-0.23, 0.23].forEach((x) => {
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.26, 6, 16), cBlack);
        leg.position.set(x, 0.30, 0); santa.add(leg);
        const boot = new THREE.Mesh(SH(0.165), cBlack);
        boot.scale.set(1.05, 0.82, 1.55); boot.position.set(x, 0.13, 0.09); santa.add(boot);
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.05, 8, 20), cWhite);
        cuff.rotation.x = Math.PI / 2; cuff.position.set(x, 0.47, 0); santa.add(cuff);
    });

    // corpo (casaco)
    const body = new THREE.Mesh(SH(0.62, 32, 22), cRed);
    body.scale.set(1, 1.05, 0.94); body.position.y = 0.98; santa.add(body);

    // barra branca do casaco
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.512, 0.065, 10, 28), cWhite);
    hem.rotation.x = Math.PI / 2; hem.scale.set(1, 1, 0.94); hem.position.y = 0.585; santa.add(hem);

    // cinto + fivela
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.618, 0.062, 10, 32), cBlack);
    belt.rotation.x = Math.PI / 2; belt.scale.set(1, 1, 0.94); belt.position.y = 0.90; santa.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.17, 0.06), cGold);
    buckle.position.set(0, 0.90, 0.645); santa.add(buckle);
    const buckleIn = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.08, 0.03), cBlack);
    buckleIn.position.set(0, 0.90, 0.678); santa.add(buckleIn);

    // braços (pivô no ombro)
    function arm(side) {
        const g = new THREE.Group();
        g.position.set(side * 0.55, 1.24, 0.02);
        const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.38, 6, 16), cRed);
        upper.position.y = -0.34; g.add(upper);
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.05, 8, 20), cWhite);
        cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.57; g.add(cuff);
        const hand = new THREE.Mesh(SH(0.155, 18, 14), cWhite);
        hand.position.y = -0.70; g.add(hand);
        santa.add(g);
        return g;
    }
    var armR = arm(1);
    var armL = arm(-1);
    armL.rotation.z = -0.32;
    armL.rotation.x = -0.10;
    armR.rotation.z = 2.15;
    santa.userData.armR = armR;
    santa.userData.armL = armL;

    // cabeça
    const head = new THREE.Mesh(SH(0.36, 32, 22), cSkin);
    head.position.y = 1.77; santa.add(head);
    // orelhas
    [-0.35, 0.35].forEach((x) => {
        const ear = new THREE.Mesh(SH(0.085, 14, 10), cSkin);
        ear.position.set(x, 1.76, 0.02); ear.scale.set(0.7, 1, 0.9); santa.add(ear);
    });
    // olhos
    [-0.12, 0.12].forEach((x) => {
        const eye = new THREE.Mesh(SH(0.048, 14, 10), cBlack);
        eye.position.set(x, 1.845, 0.305); santa.add(eye);
        const glint = new THREE.Mesh(SH(0.016, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        glint.position.set(x + 0.016, 1.862, 0.345); santa.add(glint);
        const brow = new THREE.Mesh(SH(1, 12, 8), cWhite);
        brow.scale.set(0.1, 0.038, 0.045); brow.position.set(x, 1.925, 0.295);
        brow.rotation.z = x > 0 ? -0.18 : 0.18; santa.add(brow);
    });
    // bochechas, nariz
    [-0.2, 0.2].forEach((x) => {
        const ch = new THREE.Mesh(SH(0.08, 12, 8), cPink);
        ch.scale.set(1, 0.8, 0.45); ch.position.set(x, 1.715, 0.27); santa.add(ch);
    });
    const nose = new THREE.Mesh(SH(0.085, 16, 12), M(0xef8f86, { r: 0.6 }));
    nose.position.set(0, 1.745, 0.35); santa.add(nose);

    // barba (blocos sobrepostos = fofinha)
    const beardMain = new THREE.Mesh(SH(0.37, 28, 20), cWhite);
    beardMain.scale.set(1.02, 1.05, 0.86); beardMain.position.set(0, 1.545, 0.135); santa.add(beardMain);
    [[-0.22, 1.48, 0.2, 0.2], [0.22, 1.48, 0.2, 0.2], [0, 1.33, 0.24, 0.23], [-0.11, 1.42, 0.31, 0.17], [0.11, 1.42, 0.31, 0.17]]
        .forEach(([x, y, z, r]) => {
            const b = new THREE.Mesh(SH(r, 18, 14), cWhite);
            b.position.set(x, y, z); santa.add(b);
        });
    // bigode
    [-1, 1].forEach((s) => {
        const m = new THREE.Mesh(SH(0.108, 16, 12), cWhite);
        m.scale.set(1.2, 0.52, 0.62); m.position.set(s * 0.105, 1.675, 0.335);
        m.rotation.z = s * -0.36; santa.add(m);
    });

    // chapéu (grupo para inclinar)
    const hat = new THREE.Group();
    hat.position.set(0, 2.02, 0.0);
    hat.rotation.set(-0.12, 0, -0.20);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.355, 0.62, 22), cRed);
    cone.position.y = 0.31; hat.add(cone);
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.085, 10, 28), cWhite);
    brim.rotation.x = Math.PI / 2; brim.position.y = 0.02; hat.add(brim);
    const pom = new THREE.Mesh(SH(0.115, 18, 14), cWhite);
    pom.position.y = 0.62; hat.add(pom);
    santa.add(hat);
    santa.userData.hat = hat;

    // saco de presentes nas costas
    const sack = new THREE.Mesh(SH(0.44, 24, 18), M(0x8a5a2f, { r: 0.95 }));
    sack.position.set(-0.62, 0.46, -0.5); sack.scale.set(1, 1.05, 1); santa.add(sack);
    const sackTie = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 8, 18), cWhite);
    sackTie.position.set(-0.55, 0.85, -0.42); sackTie.rotation.x = 0.5; santa.add(sackTie);
})();

// luz quente suave em cima do Papai Noel
const santaLight = new THREE.PointLight(0xffd9a8, 16, 9, 2);
santaLight.position.set(0.9, 2.9, 3.0);
world.add(santaLight);

blob(0.35, 1.05, 2.1, 1.9, 0.9);

/* ────────────────────────────── presentes ────────────────────────────── */
function gift(w, h, d, color, ribbon = 0xffd479) {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(color, { r: 0.55 }));
    box.position.y = h / 2; g.add(box);
    const rb = M(ribbon, { r: 0.35, m: 0.35, e: 0x4a3208, ei: 0.25 });
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, h + 0.012, 0.085), rb); r1.position.y = h / 2; g.add(r1);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.085, h + 0.012, d + 0.012), rb); r2.position.y = h / 2; g.add(r2);
    const bow1 = new THREE.Mesh(SH(0.07, 14, 10), rb); bow1.scale.set(1.1, 0.7, 0.7);
    bow1.position.set(-0.075, h + 0.045, 0); bow1.rotation.z = 0.5; g.add(bow1);
    const bow2 = bow1.clone(); bow2.position.x = 0.075; bow2.rotation.z = -0.5; g.add(bow2);
    const knot = new THREE.Mesh(SH(0.045, 12, 8), rb); knot.position.y = h + 0.035; g.add(knot);
    return g;
}
const giftsGroup = new THREE.Group();
world.add(giftsGroup);

const g1 = gift(0.62, 0.56, 0.62, 0xc62a35); g1.position.set(1.82, 0, 0.62); g1.rotation.y = 0.3; giftsGroup.add(g1);
const g2 = gift(0.5, 0.46, 0.5, 0x1f7a48, 0xf7f9ff); g2.position.set(2.42, 0, 0.16); g2.rotation.y = -0.35; giftsGroup.add(g2);
const g3 = gift(0.42, 0.38, 0.42, 0x2c5fa8, 0xffd479); g3.position.set(1.42, 0, -0.28); g3.rotation.y = 0.7; giftsGroup.add(g3);
const g4 = gift(0.34, 0.3, 0.34, 0xf0b63c, 0xc62a35); g4.position.set(2.06, 0, 1.02); g4.rotation.y = 0.15; giftsGroup.add(g4);
const g5 = gift(0.38, 0.34, 0.38, 0x8e2a8e, 0xffd479); g5.position.set(1.86, 0.56, 0.62); g5.rotation.y = -0.6; giftsGroup.add(g5);
blob(1.95, 0.55, 2.5, 2.2, 0.75);

/* ────────────────────────────── boneco de neve ────────────────────────────── */
(function snowman() {
    const sm = new THREE.Group();
    sm.position.set(-1.15, 0, 1.65);
    sm.rotation.y = 0.35;
    world.add(sm);
    const snow = M(0xf3f7ff, { r: 0.95 });
    const b1 = new THREE.Mesh(SH(0.44, 28, 20), snow); b1.position.y = 0.42; sm.add(b1);
    const b2 = new THREE.Mesh(SH(0.32, 26, 18), snow); b2.position.y = 1.02; sm.add(b2);
    const b3 = new THREE.Mesh(SH(0.235, 24, 18), snow); b3.position.y = 1.44; sm.add(b3);
    // olhos
    [-0.085, 0.085].forEach((x) => {
        const e = new THREE.Mesh(SH(0.032, 10, 8), M(0x15171d, { r: 0.4 }));
        e.position.set(x, 1.50, 0.202); sm.add(e);
    });
    // nariz cenoura
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 12), M(0xf28b28, { r: 0.6 }));
    nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.44, 0.33); sm.add(nose);
    // botões
    [1.12, 0.96, 0.78].forEach((y) => {
        const bt = new THREE.Mesh(SH(0.036, 10, 8), M(0x15171d, { r: 0.4 }));
        bt.position.set(0, y, 0.30); sm.add(bt);
    });
    // cartola
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.26, 20), M(0x15171d, { r: 0.5 }));
    hatTop.position.y = 1.76; sm.add(hatTop);
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.045, 24), M(0x15171d, { r: 0.5 }));
    hatBrim.position.y = 1.635; sm.add(hatBrim);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.172, 0.07, 20), M(0xc62a35, { r: 0.7 }));
    band.position.y = 1.69; sm.add(band);
    // cachecol
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 10, 24), M(0xc62a35, { r: 0.85 }));
    scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.26; sm.add(scarf);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.06), M(0xc62a35, { r: 0.85 }));
    tail.position.set(0.24, 1.06, 0.2); tail.rotation.z = 0.15; sm.add(tail);
    // braços
    [-1, 1].forEach((s) => {
        const a = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.72, 8), M(0x5a3a1f, { r: 0.9 }));
        a.position.set(s * 0.44, 1.10, 0); a.rotation.z = s * -0.95; sm.add(a);
    });
    blob(-1.15, 1.65, 1.7, 1.6, 0.8);
})();

/* ────────────────────────────── pinheiros ao fundo ────────────────────────────── */
(function distantPines() {
    const dark = M(0x0a2f21, { r: 0.95 });
    const snowM = M(0x9fb4da, { r: 0.95 });
    const spots = [[-10, -9, 1.5], [-7.5, -13, 1.7], [8, -10, 1.6], [11.5, -7, 1.4], [-13, -5, 1.3], [4.5, -15, 1.9], [-4.5, -16, 2.0], [15, -13, 1.7], [-16, -12, 1.6], [0.5, -20, 2.1], [-20, -16, 1.8], [20, -17, 1.9]];
    spots.forEach(([x, z, s], i) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z); g.rotation.y = i * 1.1;
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s * 0.4, 0.16 * s * 0.4, 1.0 * s * 0.4, 8), M(0x3f2b18, { r: 0.95 }));
        tr.position.y = 0.2 * s; g.add(tr);
        for (let k = 0; k < 3; k++) {
            const c = new THREE.Mesh(new THREE.ConeGeometry((1.0 - k * 0.24) * s * 0.55, (1.1 - k * 0.16) * s, 10), dark);
            c.position.y = s * (0.55 + k * 0.5); g.add(c);
            const cap = new THREE.Mesh(new THREE.ConeGeometry((1.0 - k * 0.24) * s * 0.56, (1.1 - k * 0.16) * s * 0.28, 10), snowM);
            cap.position.y = s * (0.55 + k * 0.5) + (1.1 - k * 0.16) * s * 0.36; g.add(cap);
        }
        world.add(g);
    });
})();

/* ────────────────────────────── neve caindo ────────────────────────────── */
function makeSnow(count, sizeMin, sizeMax, volume) {
    const pos = new Float32Array(count * 3);
    const data = new Float32Array(count * 4); // speed, amp, phase, radius
    for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * volume.w;
        pos[i * 3 + 1] = Math.random() * volume.h;
        pos[i * 3 + 2] = volume.z0 + Math.random() * volume.d;
        data[i * 4] = 1.0 + Math.random() * 1.9;
        data[i * 4 + 1] = 0.25 + Math.random() * 0.85;
        data[i * 4 + 2] = Math.random() * Math.PI * 2;
        data[i * 4 + 3] = 0.5 + Math.random() * 0.8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
        size: 0.17, map: TEX_FLAKE, transparent: true, opacity: 0.92,
        depthWrite: false, color: 0xffffff, sizeAttenuation: true, alphaTest: 0.01
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    world.add(points);
    return { points, pos, data, count, volume, mat, sizeMin, sizeMax };
}
const SNOW_VOL = { w: 34, h: 22, z0: -14, d: 20 };
const snowA = makeSnow(REDUCED ? 500 : 1900, 0.06, 0.14, SNOW_VOL);
const snowB = makeSnow(REDUCED ? 300 : 1300, 0.07, 0.18, SNOW_VOL);
snowB.mat.opacity = 0;
snowB.points.visible = false;

let gust = 0;                 // rajada ao clicar
let snowHeavy = false;

function updateSnow(S, dt, t, gustAmt) {
    const p = S.pos, d = S.data, v = S.volume;
    for (let i = 0; i < S.count; i++) {
        const i3 = i * 3, i4 = i * 4;
        const speed = d[i4], amp = d[i4 + 1], phase = d[i4 + 2];
        p[i3 + 1] -= speed * dt * (1 + gustAmt * 1.4);
        p[i3] += (Math.sin(t * 0.9 + phase) * 0.35 * amp + gustAmt * 2.6 * amp) * dt;
        if (p[i3 + 1] < 0.02) {
            p[i3 + 1] = v.h;
            p[i3] = (Math.random() - 0.5) * v.w;
            p[i3 + 2] = v.z0 + Math.random() * v.d;
        }
        if (p[i3] > v.w / 2) p[i3] -= v.w;
        if (p[i3] < -v.w / 2) p[i3] += v.w;
    }
    S.points.geometry.attributes.position.needsUpdate = true;
}

/* ────────────────────────────── câmera / resize ────────────────────────────── */
let fitScale = 1;
function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const H = 2 * CAM_DIST * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const W = H * camera.aspect;
    const retrato = camera.aspect < 0.85;
    fitScale = Math.min(1, W / (retrato ? 8.2 : 6.9));
    fitScale = Math.max(fitScale, 0.5);
    world.scale.setScalar(fitScale);
    // telas largas e baixas: desce um pouco a cena para não encostar no texto
    const extra = camera.aspect >= 1.7 ? 0.5 : 0;
    target.set((retrato ? -0.42 : -0.15) * fitScale, (2.62 + extra) * fitScale, 0);
}
window.addEventListener('resize', resize);
resize();

function updateCamera(dt) {
    const sp = Math.sin(phi), cp = Math.cos(phi);
    camera.position.set(
        target.x + CAM_DIST * sp * Math.sin(az),
        target.y + CAM_DIST * cp,
        target.z + CAM_DIST * sp * Math.cos(az)
    );
    camera.lookAt(target);
}

/* ────────────────────────────── interação ────────────────────────────── */
let idle = 0, downX = 0, downY = 0, moved = 0, lastX = 0, lastY = 0;
let balancoDir = 1;

canvas.addEventListener('pointerdown', (e) => {
    dragging = true; moved = 0; idle = 0;
    downX = lastX = e.clientX; downY = lastY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
});
window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    az -= dx * 0.0062;
    phi = Math.max(1.05, Math.min(1.62, phi - dy * 0.0038));
    velAz = -dx * 0.05;
    idle = 0;
    esconderDica();
});
function soltar() {
    if (!dragging) return;
    dragging = false;
    if (moved < 6) { gust = 1; }      // clique = rajada de neve
}
window.addEventListener('pointerup', soltar);
window.addEventListener('pointercancel', () => { dragging = false; });
canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    phi = Math.max(1.05, Math.min(1.62, phi + e.deltaY * 0.0008));
}, { passive: false });

const dicaEl = document.getElementById('dica');
if (dicaEl && window.matchMedia('(pointer: coarse)').matches) {
    dicaEl.textContent = 'arraste para girar · toque para nevar';
}
let dicaOk = false;
function esconderDica() {
    if (dicaOk) return;
    dicaOk = true;
    if (dicaEl) dicaEl.classList.add('some');
}
setTimeout(esconderDica, 9000);

const btnNeve = document.getElementById('btnNeve');
if (btnNeve) {
    btnNeve.addEventListener('click', () => {
        snowHeavy = !snowHeavy;
        snowB.points.visible = snowHeavy;
        snowB.mat.opacity = snowHeavy ? 0.92 : 0;
        btnNeve.classList.toggle('on', snowHeavy);
        gust = 0.6;
    });
}

/* ────────────────────────────── música (Jingle Bells sintetizado) ────────────────────────────── */
const btnMusica = document.getElementById('btnMusica');
let audioCtx = null, musicaOn = false, timerMusica = null, noIdx = 0, proximoNo = 0;
const FREQ = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33, G3: 196.0, C3: 130.81 };
const BPM = 132, BEAT = 60 / BPM;
const MELODIA = [
    ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
    ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5],
    ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 1],
    ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1],
    ['D4', 2], ['G4', 2],

    ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
    ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5],
    ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 1],
    ['E4', 1], ['G4', 1], ['G4', 1], ['F4', 1],
    ['D4', 2], ['C4', 2]
];

function tocarNota(freq, quando, dur) {
    const ctx = audioCtx;
    const g = ctx.createGain();
    g.connect(ctx.destination);
    const pico = 0.16;
    g.gain.setValueAtTime(0.0001, quando);
    g.gain.exponentialRampToValueAtTime(pico, quando + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, quando + Math.max(0.12, dur * 1.05));

    // corpo (triangle) + brilho (sine 2x) = som de sininho/sino suave
    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.01;
    const g2 = ctx.createGain(); g2.gain.value = 0.22;
    o1.connect(g); o2.connect(g2); g2.connect(g);
    o1.start(quando); o2.start(quando);
    o1.stop(quando + dur * 1.2 + 0.05); o2.stop(quando + dur * 1.2 + 0.05);
}

function agendarMusica() {
    if (!musicaOn || !audioCtx) return;
    const lookahead = audioCtx.currentTime + 0.35;
    while (proximoNo < lookahead) {
        const [nota, dur] = MELODIA[noIdx % MELODIA.length];
        tocarNota(FREQ[nota] || 440, proximoNo, dur * BEAT);
        proximoNo += dur * BEAT;
        noIdx++;
    }
}

function alternarMusica() {
    if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
    }
    musicaOn = !musicaOn;
    if (musicaOn) {
        audioCtx.resume();
        proximoNo = audioCtx.currentTime + 0.12;
        agendarMusica();
        timerMusica = setInterval(agendarMusica, 120);
    } else {
        clearInterval(timerMusica);
    }
    if (btnMusica) {
        btnMusica.textContent = musicaOn ? '♪ Pausar música' : '♪ Tocar música';
        btnMusica.classList.toggle('on', musicaOn);
        btnMusica.setAttribute('aria-pressed', String(musicaOn));
    }
}
if (btnMusica) btnMusica.addEventListener('click', alternarMusica);

/* ────────────────────────────── loop de animação ────────────────────────────── */
const clock = new THREE.Clock();
let tempo = 0;
function tick() {
    requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);
    tempo += dt;
    const t = tempo;

    // Papai Noel: respiração + aceno
    santa.position.y = Math.sin(t * 1.55) * 0.035;
    santa.rotation.y = 0.10 + Math.sin(t * 0.55) * 0.07;
    const armR = santa.userData.armR, hat = santa.userData.hat;
    if (armR) armR.rotation.z = 2.15 + Math.sin(t * 4.4) * 0.30;
    if (hat) hat.rotation.z = -0.20 + Math.sin(t * 2.1) * 0.05;

    // estrela girando + pulsando
    star.rotation.y = t * 0.7;
    const pulso = 0.5 + 0.5 * Math.sin(t * 2.2);
    star.material.emissiveIntensity = 2.0 + pulso * 1.1;
    starHalo.material.opacity = 0.75 + pulso * 0.25;
    starHalo.scale.setScalar(2.2 + pulso * 0.45);
    starLight.intensity = 22 + pulso * 12;

    // bolas e luzinhas da árvore
    for (let i = 0; i < baubles.length; i++) {
        const b = baubles[i];
        b.mat.emissiveIntensity = b.base + 0.45 * Math.sin(t * 1.7 + b.phase);
    }
    for (let i = 0; i < bulbs.length; i++) {
        const b = bulbs[i];
        b.mat.emissiveIntensity = 1.0 + 1.5 * (0.5 + 0.5 * Math.sin(t * 2.6 + b.phase));
    }

    // estrelas do céu piscando devagar
    if (starsMat) starsMat.opacity = 0.78 + 0.18 * Math.sin(t * 0.8);

    // neve
    gust = Math.max(0, gust - dt * 0.75);
    updateSnow(snowA, dt, t, gust);
    if (snowHeavy) updateSnow(snowB, dt, t + 4.2, gust);

    // câmera
    if (!dragging) {
        idle += dt;
        az += velAz * dt * 6;
        velAz *= Math.pow(0.02, dt);
        // balanço suave para os lados (mantém sempre uma boa composição)
        if (idle > 2.5 && !REDUCED && !PARADO) {
            let dir = balancoDir;
            if (az > 0.45) dir = -1; else if (az < -0.45) dir = 1;
            balancoDir = dir;
            az += dir * 0.06 * dt;
        }
    }
    updateCamera(dt);

    renderer.render(scene, camera);
}
resize();
updateCamera(0);
tick();

// sinaliza que a cena carregou por completo
window.__natalReady = true;
if (semWebglEl) semWebglEl.style.display = 'none';
