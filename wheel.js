// Roda 3D procedural: pneu, roda de liga, disco perfurado e pinça.
// Three.js r160 local, sem CDN.
import * as THREE from './assets/three.module.min.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------- Ambiente de estúdio (tipo RoomEnvironment, feito à mão) ---------- */
function buildEnvironment(renderer) {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(24, 12, 24),
    new THREE.MeshBasicMaterial({ color: 0x1d1f21, side: THREE.BackSide })
  );
  env.add(room);
  const strip = (w, h, d, x, y, z, c, k) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })
    );
    m.position.set(x, y, z);
    env.add(m);
  };
  // fitas de LED no teto, quentes como na foto da oficina
  for (let i = -2; i <= 2; i++) strip(16, 0.12, 0.35, 0, 5.8, i * 3.2, 0xffd9a8, 9);
  // softbox grande à esquerda (luz principal) e outra fria e fraca atrás
  strip(0.2, 5, 8, -11.5, 1.5, 2, 0xfff3e2, 6);
  strip(6, 3, 0.2, 4, 1, -11.5, 0xe9eef2, 2.2);
  // faixa laranja baixa, reflexo da pinça no piso
  strip(10, 0.15, 0.15, 3, -4.5, 6, 0xff7a2e, 5);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  return tex;
}

/* ---------- Texturas de canvas ---------- */
function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)');
  grd.addColorStop(0.35, 'rgba(0,0,0,0.5)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sidewallTexture() {
  const s = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.clearRect(0, 0, s, s);
  g.translate(s / 2, s / 2);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const labels = [
    { t: 'PISTÃO SPORT', size: 46, at: -Math.PI / 2 },
    { t: '195/55 R16 87V', size: 34, at: Math.PI / 2 },
    { t: 'TUBELESS', size: 26, at: Math.PI * 0.08 },
    { t: 'RADIAL', size: 26, at: Math.PI * 1.08 },
  ];
  const r = s * 0.445;
  labels.forEach(({ t, size, at }) => {
    g.font = `700 ${size}px Anton, "Archivo Black", Impact, sans-serif`;
    const chars = [...t];
    const spacing = size * 0.72 / r;
    const total = spacing * (chars.length - 1);
    const bottom = Math.sin(at) > 0.5; // texto de baixo lido da esquerda p/ direita
    chars.forEach((ch, i) => {
      const a = bottom ? at + total / 2 - i * spacing : at - total / 2 + i * spacing;
      g.save();
      g.rotate(a);
      g.translate(r, 0);
      g.rotate(bottom ? -Math.PI / 2 : Math.PI / 2);
      g.fillText(ch, 0, 0);
      g.restore();
    });
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function caliperBadgeTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const g = c.getContext('2d');
  g.translate(64, 256);
  g.rotate(-Math.PI / 2);
  g.fillStyle = '#f4efe6';
  g.font = '700 84px Anton, "Archivo Black", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('PISTÃO', 0, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- Peças ---------- */
function buildTire(mat, treadMat, sideTex) {
  const g = new THREE.Group();
  // perfil fechado (raio, eixo), revolvido com Lathe
  const P = [
    [0.80, -0.235], [0.84, -0.252], [0.90, -0.262], [0.945, -0.256], [0.972, -0.236], [0.984, -0.205],
    [0.984, -0.118], [0.972, -0.112], [0.972, -0.098], [0.984, -0.092],
    [0.984, -0.012], [0.970, -0.008], [0.970, 0.008], [0.984, 0.012],
    [0.984, 0.092], [0.972, 0.098], [0.972, 0.112], [0.984, 0.118],
    [0.984, 0.205], [0.972, 0.236], [0.945, 0.256], [0.90, 0.262], [0.84, 0.252], [0.80, 0.235],
    [0.785, 0.20], [0.785, -0.20], [0.80, -0.235],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const lathe = new THREE.LatheGeometry(P, 160);
  lathe.rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(lathe, mat));

  // blocos da banda de rodagem (InstancedMesh): os vãos viram os sulcos
  const cols = [
    { z: -0.158, w: 0.074, off: 0.5, skew: 0.18 },
    { z: -0.052, w: 0.072, off: 0, skew: 0.32 },
    { z: 0.052, w: 0.072, off: 0, skew: -0.32 },
    { z: 0.158, w: 0.074, off: 0.5, skew: -0.18 },
  ];
  const N = 76;
  const box = new THREE.BoxGeometry(0.026, 0.066, 1, 1, 1, 1);
  const inst = new THREE.InstancedMesh(box, treadMat, N * cols.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const p = new THREE.Vector3(), sc = new THREE.Vector3();
  let k = 0;
  cols.forEach((c) => {
    for (let i = 0; i < N; i++) {
      const a = ((i + c.off) / N) * Math.PI * 2;
      p.set(Math.cos(a) * 0.991, Math.sin(a) * 0.991, c.z);
      e.set(c.skew, 0, a, 'ZYX');
      q.setFromEuler(e);
      sc.set(1, 1, c.w);
      m.compose(p, q, sc);
      inst.setMatrixAt(k++, m);
    }
  });
  g.add(inst);

  // inscrições em relevo baixo no flanco externo
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.80, 0.985, 160, 1),
    new THREE.MeshStandardMaterial({ map: sideTex, transparent: true, roughness: 0.75, metalness: 0, color: 0x6d6d6d, depthWrite: false })
  );
  // mapeia UV planar: o anel usa UV em XY do próprio plano
  const uv = ring.geometry.attributes.uv, pos = ring.geometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 2.0 + 0.5, pos.getY(i) / 2.0 + 0.5);
  ring.position.z = 0.2635;
  ring.scale.setScalar(1.0);
  g.add(ring);
  return g;
}

function buildRim(mats) {
  const g = new THREE.Group();
  // aba polida (lip)
  const lipP = [[0.742, 0.205], [0.808, 0.215], [0.822, 0.236], [0.806, 0.258], [0.752, 0.258], [0.736, 0.236], [0.742, 0.205]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const lip = new THREE.LatheGeometry(lipP, 128);
  lip.rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(lip, mats.lip));

  // tambor interno
  const barrel = new THREE.CylinderGeometry(0.772, 0.772, 0.46, 96, 1, true);
  barrel.rotateX(Math.PI / 2);
  const bm = new THREE.Mesh(barrel, mats.barrel);
  bm.position.z = -0.02;
  g.add(bm);
  const flangeP = [[0.77, -0.25], [0.80, -0.252], [0.80, -0.228], [0.77, -0.22]].map(([r, y]) => new THREE.Vector2(r, y));
  const flange = new THREE.LatheGeometry(flangeP, 96);
  flange.rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(flange, mats.barrel));

  // face interna da aba, onde os raios encostam
  const faceRing = new THREE.Mesh(new THREE.RingGeometry(0.70, 0.765, 128), mats.spoke);
  faceRing.position.z = 0.215;
  g.add(faceRing);
  // 10 raios finos, côncavos, levemente torcidos (estilo forjado)
  const s = new THREE.Shape();
  s.moveTo(0.13, -0.046);
  s.quadraticCurveTo(0.42, -0.034, 0.735, -0.03);
  s.lineTo(0.735, 0.03);
  s.quadraticCurveTo(0.42, 0.026, 0.13, 0.046);
  s.closePath();
  const spokeGeo = new THREE.ExtrudeGeometry(s, {
    depth: 0.034, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 3, curveSegments: 12,
  });
  spokeGeo.translate(0, 0, -0.017);
  for (let i = 0; i < 10; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const sp = new THREE.Mesh(spokeGeo, mats.spoke);
    sp.rotation.order = 'YXZ';
    sp.rotation.y = -0.19;
    sp.rotation.x = 0.45; // torção: a face do raio vira para a luz
    sp.position.z = 0.085;
    pivot.add(sp);
    g.add(pivot);
  }
  // cubo, porcas e calota
  const hub = new THREE.CylinderGeometry(0.19, 0.2, 0.08, 64);
  hub.rotateX(Math.PI / 2);
  const hm = new THREE.Mesh(hub, mats.spoke);
  hm.position.z = 0.07;
  g.add(hm);
  const nutGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.05, 6);
  nutGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const n = new THREE.Mesh(nutGeo, mats.chrome);
    n.position.set(Math.cos(a) * 0.118, Math.sin(a) * 0.118, 0.12);
    g.add(n);
  }
  const cap = new THREE.CylinderGeometry(0.062, 0.066, 0.03, 48);
  cap.rotateX(Math.PI / 2);
  const cm = new THREE.Mesh(cap, mats.barrel);
  cm.position.z = 0.125;
  g.add(cm);
  const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.006, 8, 48), mats.accent);
  capRing.position.z = 0.141;
  g.add(capRing);
  return g;
}

function buildDisc(mats) {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  const RO = 0.64, RI = 0.31, seg = 160;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const x = Math.cos(a) * RO, y = Math.sin(a) * RO;
    i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y);
  }
  const inner = new THREE.Path();
  for (let i = 0; i <= seg; i++) {
    const a = -(i / seg) * Math.PI * 2;
    const x = Math.cos(a) * RI, y = Math.sin(a) * RI;
    i === 0 ? inner.moveTo(x, y) : inner.lineTo(x, y);
  }
  shape.holes.push(inner);
  // furação em espiral: 3 anéis x 18 furos
  const rows = [0.40, 0.48, 0.565];
  for (let i = 0; i < 18; i++) {
    rows.forEach((r, j) => {
      const a = (i / 18) * Math.PI * 2 + j * 0.11;
      const h = new THREE.Path();
      h.absarc(Math.cos(a) * r, Math.sin(a) * r, 0.0135, 0, Math.PI * 2, true);
      shape.holes.push(h);
    });
  }
  const discGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.064, bevelEnabled: false, curveSegments: 10 });
  discGeo.translate(0, 0, -0.032);
  const disc = new THREE.Mesh(discGeo, mats.iron);
  disc.position.z = -0.07;
  g.add(disc);
  // sino (chapéu) do disco
  const hat = new THREE.CylinderGeometry(0.315, 0.315, 0.11, 72, 1, true);
  hat.rotateX(Math.PI / 2);
  const hm = new THREE.Mesh(hat, mats.hat);
  hm.position.z = -0.02;
  g.add(hm);
  const face = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.316, 72), mats.hat);
  face.position.z = 0.035;
  g.add(face);
  const boltGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.02, 16);
  boltGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const b = new THREE.Mesh(boltGeo, mats.chrome);
    b.position.set(Math.cos(a) * 0.28, Math.sin(a) * 0.28, -0.035);
    g.add(b);
  }
  return g;
}

function buildCaliper(mats, badgeTex) {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  const r0 = 0.495, r1 = 0.715, a0 = -0.62, a1 = 0.62;
  s.absarc(0, 0, r1, a0, a1, false);
  s.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0);
  s.absarc(0, 0, r0, a1, a0, true);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.19, bevelEnabled: true, bevelThickness: 0.026, bevelSize: 0.022, bevelSegments: 4, curveSegments: 40,
  });
  geo.translate(0, 0, -0.095);
  const body = new THREE.Mesh(geo, mats.caliper);
  body.position.z = -0.07;
  g.add(body);
  const badge = new THREE.Mesh(
    new THREE.PlaneGeometry(0.075, 0.30),
    new THREE.MeshStandardMaterial({ map: badgeTex, transparent: true, roughness: 0.5, depthWrite: false })
  );
  badge.position.set(0.605, 0, -0.07 + 0.095 + 0.0265);
  g.add(badge);
  // parafusos de fixação
  const bolt = new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6);
  bolt.rotateX(Math.PI / 2);
  [-0.46, 0.46].forEach((a) => {
    const b = new THREE.Mesh(bolt, mats.chrome);
    b.position.set(Math.cos(a) * 0.68, Math.sin(a) * 0.68, -0.07 + 0.125);
    g.add(b);
  });
  return g;
}

/* ---------- Cena ---------- */
export function createWheel(canvas, opts = {}) {
  const reduced = !!opts.reducedMotion;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.environment = buildEnvironment(renderer);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0.95, 6.3);
  camera.lookAt(0, 0, 0);

  // luzes de estúdio
  scene.add(new THREE.HemisphereLight(0xfff1e0, 0x1a1714, 0.35));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
  key.position.set(-4, 5, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff8a3d, 2.2);
  rim.position.set(5, 1.5, -4);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xdfe6ea, 0.45);
  fill.position.set(3, -2, 4);
  scene.add(fill);

  const mats = {
    tire: new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.88, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.6 }),
    tread: new THREE.MeshStandardMaterial({ color: 0x171718, roughness: 0.95, metalness: 0, envMapIntensity: 0.4 }),
    lip: new THREE.MeshPhysicalMaterial({ color: 0xd6d4d0, metalness: 1, roughness: 0.14, side: THREE.DoubleSide }),
    spoke: new THREE.MeshPhysicalMaterial({ color: 0x55595d, metalness: 0.92, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2, side: THREE.DoubleSide }),
    barrel: new THREE.MeshStandardMaterial({ color: 0x2a2c2e, metalness: 0.85, roughness: 0.45, side: THREE.DoubleSide }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe6e6e6, metalness: 1, roughness: 0.18 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x86847f, metalness: 1, roughness: 0.3, side: THREE.DoubleSide }),
    hat: new THREE.MeshStandardMaterial({ color: 0x303234, metalness: 0.8, roughness: 0.38, side: THREE.DoubleSide }),
    caliper: new THREE.MeshPhysicalMaterial({ color: 0xd2531b, metalness: 0.15, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xd2531b, metalness: 0.3, roughness: 0.35 }),
  };

  const root = new THREE.Group();     // layout (posição/escala) + paralaxe
  const assembly = new THREE.Group(); // orientação do eixo
  root.add(assembly);
  scene.add(root);

  const tire = new THREE.Group(); tire.add(buildTire(mats.tire, mats.tread, sidewallTexture()));
  const rimG = new THREE.Group(); rimG.add(buildRim(mats));
  const disc = new THREE.Group(); disc.add(buildDisc(mats));
  const caliper = buildCaliper(mats, caliperBadgeTexture());
  caliper.rotation.z = 0.18;
  assembly.add(tire, rimG, disc, caliper);

  // linha do eixo (aparece na vista explodida)
  const axleMat = new THREE.MeshBasicMaterial({ color: 0xe0661f, transparent: true, opacity: 0, depthWrite: false });
  const axleGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 3.6, 8);
  axleGeo.rotateX(Math.PI / 2);
  const axle = new THREE.Mesh(axleGeo, axleMat);
  assembly.add(axle);

  // sombra de contato
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.9 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.02;
  root.add(shadow);

  // posições explodidas (ao longo do eixo local Z; + = lado de fora)
  const EX = { tire: 1.05, rim: 0.32, disc: -0.38, caliper: -0.98 };
  const parts = { tire, rim: rimG, disc, caliper };
  const anchors = {
    tire: new THREE.Vector3(0, 1.0, 0),
    rim: new THREE.Vector3(0, 0.79, 0.22),
    disc: new THREE.Vector3(0, 0.64, -0.07),
    caliper: new THREE.Vector3(0.42, 0.45, 0.0),
  };

  // layouts por proporção de tela
  const layouts = {
    wide: {
      hero: { x: 1.32, y: 0.02, s: 1.0, yaw: -0.42, spread: 1 },
      explode: { x: -0.72, y: 0.1, s: 0.72, yaw: -1.02, spread: 1 },
      final: { x: -0.95, y: 0.02, s: 0.96, yaw: -0.5, spread: 1 },
    },
    tall: {
      hero: { x: 0.56, y: -0.14, s: 0.58, yaw: -0.38, spread: 0.8 },
      explode: { x: -0.1, y: 0.7, s: 0.45, yaw: -1.12, spread: 0.85 },
      final: { x: 0.12, y: 0.55, s: 0.62, yaw: -0.55, spread: 0.85 },
    },
  };
  let L = layouts.wide;

  const state = { target: 0, p: 0, mx: 0, my: 0, smx: 0, smy: 0, spin: 0, t: 0 };
  const tmp = new THREE.Vector3();
  let width = 1, height = 1;

  function resize() {
    const r = canvas.getBoundingClientRect();
    width = Math.max(1, r.width); height = Math.max(1, r.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    L = camera.aspect < 0.9 ? layouts.tall : layouts.wide;
  }

  function mixLayout(p) {
    const a = smooth(0.06, 0.24, p);
    const b = smooth(0.87, 0.97, p);
    const out = {};
    for (const k of Object.keys(L.hero)) {
      out[k] = lerp(lerp(L.hero[k], L.explode[k], a), L.final[k], b);
    }
    return out;
  }

  function stepFocus(p) {
    // parte em destaque durante a explosão: desloca o conjunto suavemente
    const marks = [0.32, 0.45, 0.58, 0.71, 0.86];
    const keys = ['tire', 'rim', 'disc', 'caliper'];
    let f = 0;
    for (let i = 0; i < 4; i++) {
      const w = smooth(marks[i] - 0.04, marks[i] + 0.02, p) * (1 - smooth(marks[i + 1] - 0.04, marks[i + 1] + 0.02, p));
      f += EX[keys[i]] * w;
    }
    return f;
  }

  function update(dt) {
    const p = state.p;
    const lay = mixLayout(p);
    const ex = smooth(0.2, 0.33, p) * (1 - smooth(0.86, 0.95, p));
    root.position.set(lay.x, lay.y, 0);
    root.scale.setScalar(lay.s);
    assembly.rotation.y = lay.yaw + state.smx * 0.14;
    assembly.rotation.x = state.smy * 0.06;
    const focus = stepFocus(p) * 0.22 * lay.spread;
    for (const k of Object.keys(parts)) {
      parts[k].position.z = (EX[k] * lay.spread * ex) - focus * ex;
    }
    caliper.position.y = 0.14 * ex;
    axle.position.z = -focus * ex + 0.05;
    axleMat.opacity = 0.55 * ex;
    // giro: segue o scroll; no hero gira devagar sozinho
    if (!reduced) state.spin += dt * 0.22 * (1 - smooth(0.05, 0.2, p));
    const rot = -(state.spin + p * 9.5);
    tire.rotation.z = rot; rimG.rotation.z = rot; disc.rotation.z = rot;
    // sombra acompanha o eixo em perspectiva
    shadow.rotation.z = -assembly.rotation.y;
    const len = 0.7 + ex * 2.2 * lay.spread;
    shadow.scale.set(2.3, len, 1);
    shadow.position.x = Math.sin(assembly.rotation.y) * (0.03 - focus * ex);
    shadow.position.z = Math.cos(assembly.rotation.y) * (0.03 - focus * ex);
    return ex;
  }

  function project(key) {
    const a = anchors[key];
    tmp.set(a.x, a.y + (key === 'caliper' ? parts.caliper.position.y : 0), a.z + parts[key].position.z);
    assembly.localToWorld(tmp);
    tmp.project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * width, y: (-tmp.y * 0.5 + 0.5) * height };
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (reduced) { state.p = state.target; state.smx = state.smy = 0; }
    else {
      const k = 1 - Math.exp(-dt * 7);
      state.p += (state.target - state.p) * k;
      state.smx += (state.mx - state.smx) * (1 - Math.exp(-dt * 3));
      state.smy += (state.my - state.smy) * (1 - Math.exp(-dt * 3));
    }
    const ex = update(dt);
    // matrizes atualizadas antes de projetar as legendas
    scene.updateMatrixWorld();
    renderer.render(scene, camera);
    return ex;
  }

  resize();
  return {
    setProgress(v) { state.target = clamp(v, 0, 1); },
    setPointer(x, y) { state.mx = x; state.my = y; },
    getProgress() { return state.p; },
    resize,
    frame,
    project,
    renderer,
  };
}
