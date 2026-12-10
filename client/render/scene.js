import * as THREE from 'three';
import { TRACK } from '../sim/config.js';

export const HORSE_COLORS = ['#b5651d', '#4a6fa5', '#7a9a3a', '#a34d8f', '#c9a227', '#3f9c9c'];
const SADDLE_COLORS = ['#e63946', '#f4d35e', '#ff8fab', '#8ecae6', '#ffffff', '#cdb4db'];

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function buildTrack(root, laneCount) {
  const scene = new THREE.Group();
  root.add(scene);
  const halfW = ((laneCount - 1) / 2) * TRACK.laneWidth + TRACK.railOffset;
  const len = TRACK.endX - TRACK.startX, midX = (TRACK.endX + TRACK.startX) / 2;

  // grass all around
  const grassTex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#5f9e3a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = `hsl(${95 + Math.random() * 20}, ${40 + Math.random() * 20}%, ${28 + Math.random() * 18}%)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping; grassTex.repeat.set(80, 30);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(400, 160), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2; grass.position.set(midX, -0.01, 0); grass.receiveShadow = true;
  scene.add(grass);

  // dirt track with mown stripes and lane lines
  const dirtTex = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#b98a5a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `rgba(${90 + Math.random() * 80},${60 + Math.random() * 50},${30 + Math.random() * 30},${0.25 + Math.random() * 0.3})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2);
    }
  });
  dirtTex.wrapS = dirtTex.wrapT = THREE.RepeatWrapping; dirtTex.repeat.set(len / 8, 1);
  const dirt = new THREE.Mesh(new THREE.PlaneGeometry(len, halfW * 2), new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.95 }));
  dirt.rotation.x = -Math.PI / 2; dirt.position.set(midX, 0.001, 0); dirt.receiveShadow = true;
  scene.add(dirt);

  const lineMat = new THREE.MeshBasicMaterial({ color: '#fff7e6', transparent: true, opacity: 0.55 });
  for (let i = 0; i <= laneCount; i++) {
    const z = (i - laneCount / 2) * TRACK.laneWidth;
    if (Math.abs(z) > halfW) continue;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.06), lineMat);
    line.rotation.x = -Math.PI / 2; line.position.set(midX, 0.004, z);
    scene.add(line);
  }

  // start line, finish line (chequered) and distance markers
  const start = new THREE.Mesh(new THREE.PlaneGeometry(0.25, halfW * 2), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  start.rotation.x = -Math.PI / 2; start.position.set(0, 0.006, 0); scene.add(start);
  const checker = canvasTexture(64, 512, (g, w, h) => {
    const s = 16;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      g.fillStyle = ((x + y) / s) % 2 ? '#111' : '#fff'; g.fillRect(x, y, s, s);
    }
  });
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(1, halfW * 2), new THREE.MeshBasicMaterial({ map: checker }));
  finish.rotation.x = -Math.PI / 2; finish.position.set(TRACK.length, 0.006, 0); scene.add(finish);

  // finish arch with banner
  const postMat = new THREE.MeshStandardMaterial({ color: '#f5f5f5', roughness: 0.5 });
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.6), postMat);
    post.position.set(TRACK.length, 2.3, s * (halfW + 0.4)); post.castShadow = true; scene.add(post);
  }
  const bannerTex = canvasTexture(1024, 128, (g, w, h) => {
    g.fillStyle = '#d62828'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = 'bold 84px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('🏁 FINISH 🏁', w / 2, h / 2 + 4);
  });
  bannerTex.wrapS = THREE.RepeatWrapping;
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex });
  // long side spans the track; the two big faces look back down the track and past the finish
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, halfW * 2 + 0.8),
    [bannerMat, bannerMat, postMat, postMat, postMat, postMat]);
  banner.position.set(TRACK.length, 4.2, 0); banner.castShadow = true;
  scene.add(banner);

  const markerTex = (n) => canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill();
    g.fillStyle = '#264653'; g.font = 'bold 60px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`${n}`, w / 2, h / 2 - 8);
    g.font = 'bold 26px system-ui, sans-serif'; g.fillText('m', w / 2, h / 2 + 34);
  });
  for (let m = 10; m < TRACK.length; m += 10) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ map: markerTex(m) }));
    sign.position.set(m, 1.6, halfW + 0.3); sign.rotation.y = Math.PI; scene.add(sign);   // far rail, facing the camera
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2), postMat);
    pole.position.set(m, 0.6, halfW + 0.3); scene.add(pole);
  }

  // white rails on both sides
  const railMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  for (const s of [-1, 1]) {
    const z = s * (halfW + 0.1);
    for (const y of [0.55, 1.0]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), railMat);
      rail.position.set(midX, y, z); rail.castShadow = true; scene.add(rail);
    }
    const postGeo = new THREE.BoxGeometry(0.1, 1.1, 0.1);
    const posts = new THREE.InstancedMesh(postGeo, railMat, Math.ceil(len / 2.5) + 1);
    const m = new THREE.Matrix4();
    for (let i = 0; i < posts.count; i++) { m.makeTranslation(TRACK.startX + i * 2.5, 0.55, z); posts.setMatrixAt(i, m); }
    posts.castShadow = true; scene.add(posts);
  }

  // grandstand with a cheering crowd behind the far rail
  const standZ = halfW + 6;
  const stand = new THREE.Mesh(new THREE.BoxGeometry(len * 0.8, 0.4, 7), new THREE.MeshStandardMaterial({ color: '#8d99ae' }));
  for (let row = 0; row < 5; row++) {
    const step = stand.clone(); step.scale.set(1, 1, 1 - row * 0.18);
    step.position.set(midX, 0.2 + row * 0.6, standZ + row * 0.65);
    scene.add(step);
  }
  const crowdGeo = new THREE.CapsuleGeometry(0.22, 0.35, 3, 6);
  const crowd = new THREE.InstancedMesh(crowdGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), 900);
  const color = new THREE.Color(); const m = new THREE.Matrix4();
  const crowdBase = [];
  for (let i = 0; i < crowd.count; i++) {
    const row = i % 5, x = midX - len * 0.4 + Math.random() * len * 0.8;
    const p = new THREE.Vector3(x, 0.4 + row * 0.6 + 0.45, standZ - 2.5 + row * 0.65 + Math.random() * 0.8);
    crowdBase.push({ p, phase: Math.random() * Math.PI * 2, speed: 4 + Math.random() * 5 });
    m.makeTranslation(p.x, p.y, p.z); crowd.setMatrixAt(i, m);
    crowd.setColorAt(i, color.setHSL(Math.random(), 0.65, 0.55));
  }
  scene.add(crowd);

  // distant hills and trees
  const hillMat = new THREE.MeshStandardMaterial({ color: '#4f7f3a', roughness: 1 });
  for (let i = 0; i < 14; i++) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(20 + Math.random() * 20, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
    hill.scale.y = 0.35; hill.position.set(-40 + i * 14 + Math.random() * 8, -1, 60 + Math.random() * 25); scene.add(hill);
  }
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4226' });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#2f6b2f', roughness: 0.9 });
  for (let i = 0; i < 40; i++) {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2), trunkMat); trunk.position.y = 1;
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(1.6, 4, 8), leafMat); leaves.position.y = 3.6;
    trunk.castShadow = leaves.castShadow = true;
    t.add(trunk, leaves);
    const side = Math.random() < 0.3 ? -1 : 1;
    t.position.set(TRACK.startX - 10 + Math.random() * (len + 20), 0, side * (side < 0 ? halfW + 6 + Math.random() * 30 : standZ + 6 + Math.random() * 20));
    t.scale.setScalar(0.7 + Math.random() * 0.8);
    scene.add(t);
  }
  return { crowd, crowdBase, group: scene };
}

// Visual dressing for each simulated part: a box plus a few decorations.
function hex(c) { return typeof c === 'string' && c !== 'rainbow' ? c : null; }

function rainbowTexture() {
  return canvasTexture(16, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    ['#e63946', '#f4a261', '#ffd166', '#06d6a0', '#118ab2', '#8b5cf6'].forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col));
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}

// index = lane number (its colours are the fallback); style = the player's look from the Stable
function buildHorse(scene, index, parts, style = {}) {
  const coatColor = hex(style.coat) ?? HORSE_COLORS[index % HORSE_COLORS.length];
  const saddleColor = hex(style.saddle) ?? SADDLE_COLORS[index % SADDLE_COLORS.length];
  const coat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.65 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: 0.8 });
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
  const saddleMat = new THREE.MeshStandardMaterial({ color: saddleColor, roughness: 0.5 });
  const maneMat = style.mane === 'rainbow'
    ? new THREE.MeshStandardMaterial({ map: rainbowTexture(), roughness: 0.7 })
    : new THREE.MeshStandardMaterial({ color: hex(style.mane) ?? '#2b1d14', roughness: 0.8 });
  const gold = new THREE.MeshStandardMaterial({ color: '#ffd166', roughness: 0.25, metalness: 0.6, emissive: '#8a5a00', emissiveIntensity: 0.25 });
  const feather = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide });
  const kind = style.kind ?? 'horse';
  const winged = kind === 'pegasus' || kind === 'alicorn';
  const horned = kind === 'unicorn' || kind === 'alicorn';
  const materials = [coat, dark, white, saddleMat, maneMat, gold, feather];
  const meshes = {};
  const wings = [];
  for (const p of parts) {
    const g = new THREE.Group();
    const r = Math.min(p.size[0], p.size[1], p.size[2]) * 0.3;
    const body = new THREE.Mesh(roundedBox(p.size[0], p.size[1], p.size[2], r), coat);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    const [sx, sy, sz] = p.size;
    if (p.name === 'torso') {
      // saddle cloth with the player number
      const numTex = canvasTexture(128, 128, (c, w, h) => {
        c.fillStyle = saddleColor; c.fillRect(0, 0, w, h);
        c.fillStyle = saddleColor === '#111111' ? '#fff' : '#111'; c.font = 'bold 96px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(index + 1), w / 2, h / 2 + 6);
      });
      const numMat = new THREE.MeshStandardMaterial({ map: numTex });
      materials.push(numMat);
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(sx * 0.42, 0.06, sz * 1.18), [saddleMat, saddleMat, saddleMat, saddleMat, numMat, numMat]);
      cloth.position.y = sy / 2 + 0.01; cloth.castShadow = true;
      const side = (s) => { const pl = new THREE.Mesh(new THREE.PlaneGeometry(sx * 0.42, sy * 0.8), numMat); pl.position.set(0, sy * 0.1, s * (sz / 2 + 0.035)); pl.rotation.y = s > 0 ? 0 : Math.PI; return pl; };
      const flap = new THREE.Mesh(new THREE.BoxGeometry(sx * 0.42, sy * 0.85, sz + 0.06), saddleMat);
      flap.position.y = sy * 0.1;
      g.add(cloth, flap, side(1), side(-1));
      // tail
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 0.8, 6), maneMat);
      tail.position.set(-sx / 2 - 0.15, 0, 0); tail.rotation.z = -0.9; tail.castShadow = true;
      g.add(tail); g.userData.tail = tail;
      if (style.extra === 'bow') {
        const bow = new THREE.Group();
        for (const sgn of [-1, 1]) { const loop = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), saddleMat); loop.scale.set(1, 0.6, 0.5); loop.position.z = sgn * 0.08; bow.add(loop); }
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), gold); bow.add(knot);
        bow.position.set(0, 0.2, 0); tail.add(bow);
      }
      if (winged) {
        // two feathered wings, hinged at the shoulders; flapped in sync()
        for (const sgn of [-1, 1]) {
          const hinge = new THREE.Group();
          hinge.position.set(sx * 0.1, sy / 2 - 0.02, sgn * (sz / 2 - 0.05));
          const shape = new THREE.Shape();
          shape.moveTo(0, 0); shape.lineTo(0.35, 0.95); shape.lineTo(0.05, 1.25); shape.lineTo(-0.55, 1.05); shape.lineTo(-0.85, 0.55); shape.lineTo(-0.5, 0.05); shape.lineTo(0, 0);
          const wing = new THREE.Mesh(new THREE.ShapeGeometry(shape), feather);
          wing.castShadow = true;
          wing.rotation.x = sgn * Math.PI / 2;                 // lie flat out to the side, tip up
          const g2 = new THREE.Group(); g2.add(wing);
          // feather lines
          for (let i = 0; i < 4; i++) {
            const line = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.5 + i * 0.15, 0.01), new THREE.MeshStandardMaterial({ color: '#e6e6e6' }));
            line.position.set(-0.1 - i * 0.16, 0.5 + i * 0.1, 0.004 * sgn); line.rotation.z = 0.35; wing.add(line);
          }
          hinge.add(g2); g.add(hinge); wings.push({ hinge, sgn });
        }
      }
      if (style.extra === 'bell') {
        const bell = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), gold);
        bell.position.set(sx / 2 - 0.05, -sy / 2 + 0.05, 0); g.add(bell);
      }
    } else if (p.name === 'neck') {
      const mane = new THREE.Mesh(new THREE.BoxGeometry(0.1, sy * 1.05, 0.08), maneMat);
      mane.position.set(-sx / 2 - 0.02, 0.02, 0); g.add(mane);
      if (style.extra === 'bandana') {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(sx, sz) * 0.62, Math.max(sx, sz) * 0.7, 0.14, 12), saddleMat);
        band.rotation.z = Math.PI / 2; band.position.set(sx * 0.3, 0, 0); g.add(band);
      }
    } else if (p.name === 'head') {
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), white);
        eye.position.set(sx * 0.12, sy * 0.18, s * (sz / 2 + 0.01));
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark);
        pupil.position.set(0.015, 0, s * 0.035); eye.add(pupil);
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), coat);
        ear.position.set(-sx * 0.38, sy / 2 + 0.06, s * sz * 0.3);
        g.add(eye, ear);
      }
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.06, sy * 0.7, sz * 0.9), dark);
      nose.position.set(sx / 2 - 0.02, -0.02, 0); g.add(nose);
      if (horned) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.42, 8), gold);
        horn.position.set(-sx * 0.1, sy / 2 + 0.2, 0); horn.rotation.z = -0.35; horn.castShadow = true;
        g.add(horn);
      }
      if (style.extra === 'sunglasses') {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, sz + 0.12), dark);
        bar.position.set(sx * 0.12, sy * 0.2, 0); g.add(bar);
        for (const s of [-1, 1]) { const lens = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.03), dark); lens.position.set(sx * 0.12, sy * 0.17, s * (sz / 2 + 0.045)); g.add(lens); }
      }
      if (style.extra === 'flower') {
        const fl = new THREE.Group();
        for (let i = 0; i < 5; i++) { const petal = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshStandardMaterial({ color: '#ff8fab' })); const a = i / 5 * Math.PI * 2; petal.position.set(Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0); fl.add(petal); }
        const mid = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), gold); fl.add(mid);
        fl.position.set(-sx * 0.3, sy / 2 + 0.08, sz / 2 - 0.02); fl.rotation.x = -0.6; g.add(fl);
      }
      const top = sy / 2 + (horned ? 0.02 : 0.02);
      const hatX = horned ? -sx * 0.32 : -sx * 0.18;
      if (style.hat === 'cowboy') {
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 16), dark);
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 12), dark);
        brim.position.set(hatX, top + 0.01, 0); crown.position.set(hatX, top + 0.12, 0);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.04, 12), saddleMat); band.position.set(hatX, top + 0.05, 0);
        g.add(brim, crown, band);
      } else if (style.hat === 'crown') {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 8, 1, true), gold); ring.position.set(hatX, top + 0.06, 0);
        for (let i = 0; i < 6; i++) { const spike = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 4), gold); const a = i / 6 * Math.PI * 2; spike.position.set(hatX + Math.cos(a) * 0.17, top + 0.16, Math.sin(a) * 0.17); g.add(spike); }
        g.add(ring);
      } else if (style.hat === 'party') {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 12), saddleMat); cone.position.set(hatX, top + 0.2, 0);
        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), gold); pom.position.set(hatX, top + 0.42, 0);
        g.add(cone, pom);
      } else if (style.hat === 'top') {
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 16), dark); brim.position.set(hatX, top + 0.01, 0);
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.36, 16), dark); tube.position.set(hatX, top + 0.2, 0);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.05, 16), saddleMat); band.position.set(hatX, top + 0.06, 0);
        g.add(brim, tube, band);
      } else if (style.hat === 'cap') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), saddleMat); dome.position.set(hatX, top, 0);
        const peak = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.3), saddleMat); peak.position.set(hatX + 0.22, top + 0.02, 0);
        g.add(dome, peak);
      }
    } else if (p.name.endsWith('_lower')) {
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(sx * 0.75, sx * 0.85, 0.12, 10), dark);
      hoof.position.y = -sy / 2 + 0.06; hoof.castShadow = true;
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(sx * 0.62, sx * 0.62, 0.14, 10), white);
      sock.position.y = -sy / 2 + 0.18;
      g.add(hoof, sock);
    }
    scene.add(g);
    meshes[p.name] = g;
  }
  return { meshes, materials, wings };
}

function roundedBox(w, h, d, r) {
  // cheap rounded look: a box with bevelled corners via a slightly scaled sphere-cube blend
  const geo = new THREE.BoxGeometry(w, h, d, 4, 4, 4);
  const pos = geo.attributes.position, v = new THREE.Vector3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const c = new THREE.Vector3(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    const n = v.clone().sub(c);
    if (n.lengthSq() > 1e-9) { n.setLength(r); v.copy(c).add(n); }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function nameTag(text, color, me) {
  const tex = canvasTexture(512, 128, (g, w, h) => {
    g.font = 'bold 56px Trebuchet MS, system-ui, sans-serif';
    const tw = Math.min(w - 20, g.measureText(text).width + 56);
    g.fillStyle = me ? '#ffd166' : 'rgba(20,33,43,.82)';
    g.beginPath(); g.roundRect((w - tw) / 2, 14, tw, h - 28, 40); g.fill();
    g.fillStyle = color; g.beginPath(); g.arc((w - tw) / 2 + 30, h / 2, 13, 0, Math.PI * 2); g.fill();
    g.fillStyle = me ? '#264653' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2 + 12, h / 2 + 3, tw - 60);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(2.4, 0.6, 1);
  sprite.renderOrder = 10;
  return sprite;
}

// horses: [{ key, color (lane number for colours), name, me, style, parts() -> parts | null, offsetZ }]
// template: one horse's parts list, for the part sizes.
export function createScene(canvas, { lanes = 1 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const skyTex = canvasTexture(16, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#3a86d6'); grad.addColorStop(0.55, '#9fd1ff'); grad.addColorStop(1, '#fff1d6');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
  scene.background = skyTex;
  scene.fog = new THREE.Fog('#cfe6ff', 70, 220);

  scene.add(new THREE.HemisphereLight('#cfe8ff', '#5a7a3a', 1.1));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  // fluffy clouds
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.3 });
  const clouds = [];
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 5; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random() * 2, 12, 8), cloudMat);
      puff.position.set(j * 2.4 - 5, Math.random() * 1.2, Math.random() * 2); c.add(puff);
    }
    c.position.set(-40 + i * 14, 28 + Math.random() * 12, 70 + Math.random() * 40);
    scene.add(c); clouds.push(c);
  }

  let track = buildTrack(scene, lanes);

  // dust puffs kicked up by hooves
  const dustGeo = new THREE.SphereGeometry(0.12, 6, 4);
  const dustMat = new THREE.MeshStandardMaterial({ color: '#d9b98c', transparent: true, opacity: 0.7, roughness: 1 });
  const dust = [];

  let horses = [];
  function setHorses(list, template) {
    for (const h of horses) { for (const g of Object.values(h.meshes)) scene.remove(g); scene.remove(h.tag); }
    horses = list.map((src) => {
      const vis = buildHorse(scene, src.color, template, src.style ?? {});
      vis.tag = nameTag(src.name ?? '', HORSE_COLORS[src.color % HORSE_COLORS.length], src.me);
      scene.add(vis.tag);
      return { ...vis, src, x: 0, shown: false };
    });
  }

  const m4 = new THREE.Matrix4(), tmp = new THREE.Vector3();
  let clock = 0, size = [innerWidth, innerHeight];
  return {
    setHorses,
    setLanes(n) { scene.remove(track.group); track = buildTrack(scene, n); },
    puff(key) {
      const h = horses.find(v => v.src.key === key); if (!h || !h.shown) return;
      const p = h.meshes.torso.position.toArray();
      for (let i = 0; i < 6; i++) {
        const d = new THREE.Mesh(dustGeo, dustMat.clone());
        d.position.set(p[0] - 0.6 + Math.random() * 1.2, 0.1, p[2] + (Math.random() - 0.5) * 1.0);
        d.userData.v = new THREE.Vector3((Math.random() - 0.7) * 1.5, 0.6 + Math.random(), (Math.random() - 0.5) * 1.2);
        d.userData.life = 0.8;
        scene.add(d); dust.push(d);
      }
    },
    sync(dt) {
      clock += dt;
      let lead = 0;
      horses.forEach((vis, i) => {
        const parts = vis.src.parts();
        vis.shown = !!parts;
        for (const g of Object.values(vis.meshes)) g.visible = vis.shown;
        vis.tag.visible = vis.shown;
        if (!parts) return;
        const dz = vis.src.offsetZ ?? 0;
        for (const p of parts) {
          const g = vis.meshes[p.name]; if (!g) continue;
          if (!Number.isFinite(p.position[0])) continue;
          g.position.set(p.position[0], p.position[1], p.position[2] + dz);
          g.quaternion.set(p.quaternion[0], p.quaternion[1], p.quaternion[2], p.quaternion[3]);
        }
        const t = vis.meshes.torso.position;
        vis.x = t.x; lead = Math.max(lead, t.x);
        vis.tag.position.set(t.x, Math.max(t.y, 0.6) + 1.45, t.z);
        const tail = vis.meshes.torso.userData.tail;
        if (tail) tail.rotation.x = Math.sin(clock * 6 + i) * 0.25;
        // wings flap faster the faster the horse goes
        for (const w of vis.wings) w.hinge.rotation.x = w.sgn * (0.35 + Math.sin(clock * 9 + i) * 0.55);
      });
      // crowd bounces, more when someone is close to the finish
      const { crowd, crowdBase } = track;
      const excite = Math.min(1, Math.max(0.15, lead / 100));
      for (let i = 0; i < crowd.count; i++) {
        const c = crowdBase[i];
        m4.makeTranslation(c.p.x, c.p.y + Math.max(0, Math.sin(clock * c.speed + c.phase)) * 0.25 * excite, c.p.z);
        crowd.setMatrixAt(i, m4);
      }
      crowd.instanceMatrix.needsUpdate = true;
      for (let i = dust.length - 1; i >= 0; i--) {
        const d = dust[i];
        d.userData.life -= dt;
        d.position.addScaledVector(d.userData.v, dt);
        d.scale.setScalar(1 + (0.8 - d.userData.life) * 3);
        d.material.opacity = Math.max(0, d.userData.life);
        if (d.userData.life <= 0) { scene.remove(d); d.material.dispose(); dust.splice(i, 1); }
      }
      for (const c of clouds) { c.position.x += dt * 0.6; if (c.position.x > 190) c.position.x = -50; }
    },
    render(camera) {
      // keep the shadow camera on the action
      tmp.set(camera.position.x + 2, 0, 0);
      sun.position.set(tmp.x - 8, 20, -12); sun.target.position.copy(tmp);
      renderer.render(scene, camera);
    },
    resize(w, h) { size = [w, h]; renderer.setSize(w, h, false); },
    // 2 = full, 1 = no soft shadows and fewer pixels, 0 = no shadows, half pixels
    setQuality(level) {
      // never draw smaller than the screen and stretch it back up: that looks like motion blur.
      // slow machines lose the extra-sharp "retina" doubling and the shadows instead.
      renderer.setPixelRatio(level >= 2 ? Math.min(window.devicePixelRatio, 2) : level === 1 ? Math.min(window.devicePixelRatio, 1.5) : 1);
      renderer.shadowMap.enabled = level >= 1;
      sun.castShadow = level >= 1;
      if (level === 1) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      renderer.setSize(size[0], size[1], false);
      scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    },
  };
}
