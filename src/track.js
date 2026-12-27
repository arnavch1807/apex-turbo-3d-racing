import * as THREE from 'three';

export const ROAD_WIDTH = 16;
export const CURB_WIDTH = 1.4;
export const WALL_OFFSET = ROAD_WIDTH / 2 + CURB_WIDTH + 2.2;

export const TRACK_PRESETS = {
  grand_prix: {
    id: 'grand_prix',
    name: 'Emerald GP',
    subtitle: 'Balanced technical circuit • Daylight',
    skyColor: 0x7dd3fc,
    fogColor: 0x93c5fd,
    fogDensity: 0.0018,
    sunColor: 0xfffbeb,
    sunIntensity: 1.85,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x2d5a27,
    grassColor: '#2d5a27',
    grassTint: [38, 75, 34],
    curbColorA: '#dc2626',
    curbColorB: '#f8fafc',
    roadColor: '#252932',
    isNight: false,
    points: [
      [0, 0], [0, -95], [40, -170], [125, -190], [200, -135],
      [215, -45], [160, 15], [180, 100], [125, 170], [45, 160],
      [-35, 120], [-120, 150], [-180, 95], [-160, 15], [-90, -20],
      [-45, 35], [-10, 65],
    ],
  },
  sunset_canyon: {
    id: 'sunset_canyon',
    name: 'Sunset Speedway',
    subtitle: 'High-speed sweeping oval-GP • Golden Hour',
    skyColor: 0xfb923c,
    fogColor: 0xfdba74,
    fogDensity: 0.0021,
    sunColor: 0xfed7aa,
    sunIntensity: 2.0,
    hemiSky: 0xffedd5,
    hemiGround: 0x7c2d12,
    grassColor: '#854d27',
    grassTint: [120, 68, 34],
    curbColorA: '#f59e0b',
    curbColorB: '#1e293b',
    roadColor: '#27272a',
    isNight: false,
    points: [
      [0, 0], [0, -110], [60, -210], [180, -220], [260, -140],
      [250, -20], [185, 65], [220, 155], [140, 220], [20, 200],
      [-90, 175], [-180, 110], [-195, 10], [-125, -75], [-60, -15],
      [-20, 60],
    ],
  },
  neon_night: {
    id: 'neon_night',
    name: 'Neon Cyber',
    subtitle: 'Tight chicanes & glowing apexes • Night',
    skyColor: 0x050816,
    fogColor: 0x090d24,
    fogDensity: 0.0028,
    sunColor: 0x818cf8,
    sunIntensity: 0.75,
    hemiSky: 0x312e81,
    hemiGround: 0x090d16,
    grassColor: '#0f172a',
    grassTint: [15, 24, 48],
    curbColorA: '#06b6d4',
    curbColorB: '#ec4899',
    roadColor: '#111827',
    isNight: true,
    points: [
      [0, 0], [0, -90], [45, -155], [115, -130], [155, -190],
      [225, -135], [195, -40], [125, -10], [160, 75], [110, 155],
      [20, 135], [-50, 185], [-140, 150], [-170, 65], [-105, 10],
      [-135, -70], [-65, -90], [-20, 55],
    ],
  },
};

/**
 * Generates track spline, samples, and boost pad positions for a preset.
 */
export function createTrackData(presetId = 'grand_prix') {
  const preset = TRACK_PRESETS[presetId] || TRACK_PRESETS.grand_prix;
  const controlPoints = preset.points.map(([x, z]) => new THREE.Vector3(x, 0, z));

  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
  const sampleCount = 640;
  const samples = [];

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    samples.push({ t, point, tangent, right });
  }

  const boostPads = [
    { index: Math.floor(sampleCount * 0.14), lateral: -2.6 },
    { index: Math.floor(sampleCount * 0.39), lateral: 2.6 },
    { index: Math.floor(sampleCount * 0.64), lateral: -2.2 },
    { index: Math.floor(sampleCount * 0.86), lateral: 2.4 },
  ].map((bp) => {
    const s = samples[bp.index];
    const pos = s.point.clone().addScaledVector(s.right, bp.lateral);
    return { ...bp, position: pos, sample: s };
  });

  return {
    preset,
    curve,
    samples,
    sampleCount,
    totalLength: curve.getLength(),
    boostPads,
  };
}

export function getClosestTrackSample(trackData, pos, hintIndex = null) {
  const { samples, sampleCount } = trackData;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== null) {
    const window = 38;
    for (let offset = -window; offset <= window; offset++) {
      const idx = (hintIndex + offset + sampleCount) % sampleCount;
      const dx = pos.x - samples[idx].point.x;
      const dz = pos.z - samples[idx].point.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    if (bestDistSq < 1800) {
      const sample = samples[bestIdx];
      const lateral = (pos.x - sample.point.x) * sample.right.x + (pos.z - sample.point.z) * sample.right.z;
      return { index: bestIdx, sample, distSq: bestDistSq, lateral };
    }
  }

  for (let i = 0; i < sampleCount; i++) {
    const dx = pos.x - samples[i].point.x;
    const dz = pos.z - samples[i].point.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }

  const sample = samples[bestIdx];
  const lateral = (pos.x - sample.point.x) * sample.right.x + (pos.z - sample.point.z) * sample.right.z;
  return { index: bestIdx, sample, distSq: bestDistSq, lateral };
}

function createRoadTexture(roadColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = roadColor;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 22 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);

  ctx.fillStyle = 'rgba(255, 215, 70, 0.85)';
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(252, y, 8, 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 58);
  tex.anisotropy = 8;
  return tex;
}

function createCurbTexture(colorA, colorB) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = colorA;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = colorB;
  ctx.fillRect(0, 64, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 150);
  return tex;
}

function createGrassTexture(grassColor, [r, g, b]) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = grassColor;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 3000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const delta = Math.floor(Math.random() * 26) - 10;
    ctx.fillStyle = `rgb(${Math.max(0, r + delta)}, ${Math.max(0, g + delta)}, ${Math.max(0, b + delta)})`;
    ctx.fillRect(x, y, 3, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(70, 70);
  return tex;
}

function buildRibbonGeometry(samples, innerOffset, outerOffset, yOffset) {
  const count = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    const pInner = s.point.clone().addScaledVector(s.right, innerOffset);
    const pOuter = s.point.clone().addScaledVector(s.right, outerOffset);

    positions.push(pInner.x, yOffset, pInner.z);
    positions.push(pOuter.x, yOffset, pOuter.z);

    const v = i / count;
    uvs.push(0, v);
    uvs.push(1, v);
  }

  for (let i = 0; i < count; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, b, c);
    indices.push(b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBarrierGeometry(samples, offset, height = 1.15) {
  const count = samples.length;
  const positions = [];
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    const p = s.point.clone().addScaledVector(s.right, offset);
    positions.push(p.x, -0.05, p.z);
    positions.push(p.x, height, p.z);
  }

  for (let i = 0; i < count; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, c, b);
    indices.push(b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds all 3D track meshes, boost pads, animated crowd, rich trackside landscape, and landmarks.
 */
export function buildTrackScene(scene, trackData) {
  const group = new THREE.Group();
  const { samples, preset, boostPads } = trackData;
  const crowdMembers = [];
  const boostPadMeshes = [];

  // Ground plane well below road to prevent Z-fighting
  const groundGeo = new THREE.PlaneGeometry(1800, 1800);
  const groundMat = new THREE.MeshStandardMaterial({
    map: createGrassTexture(preset.grassColor, preset.grassTint),
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.18;
  ground.receiveShadow = true;
  group.add(ground);

  // Main asphalt road
  const roadGeo = buildRibbonGeometry(samples, -ROAD_WIDTH / 2, ROAD_WIDTH / 2, 0.0);
  const roadMat = new THREE.MeshStandardMaterial({
    map: createRoadTexture(preset.roadColor),
    roughness: 0.78,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.receiveShadow = true;
  group.add(road);

  // Curbs (elevated cleanly above road)
  const curbMat = new THREE.MeshStandardMaterial({
    map: createCurbTexture(preset.curbColorA, preset.curbColorB),
    roughness: 0.7,
    emissive: preset.isNight ? new THREE.Color(0x0ea5e9) : new THREE.Color(0x000000),
    emissiveIntensity: preset.isNight ? 0.25 : 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const leftCurb = new THREE.Mesh(
    buildRibbonGeometry(samples, -ROAD_WIDTH / 2 - CURB_WIDTH, -ROAD_WIDTH / 2, 0.03),
    curbMat
  );
  const rightCurb = new THREE.Mesh(
    buildRibbonGeometry(samples, ROAD_WIDTH / 2, ROAD_WIDTH / 2 + CURB_WIDTH, 0.03),
    curbMat
  );
  leftCurb.receiveShadow = true;
  rightCurb.receiveShadow = true;
  group.add(leftCurb, rightCurb);

  // Guardrails
  const barrierMat = new THREE.MeshStandardMaterial({
    color: preset.isNight ? 0x334155 : 0xcbd5e1,
    metalness: 0.55,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });
  const leftBarrier = new THREE.Mesh(buildBarrierGeometry(samples, -WALL_OFFSET), barrierMat);
  const rightBarrier = new THREE.Mesh(buildBarrierGeometry(samples, WALL_OFFSET), barrierMat);
  leftBarrier.castShadow = true;
  rightBarrier.castShadow = true;
  group.add(leftBarrier, rightBarrier);

  // Nitro Boost Pads
  const padTex = createBoostPadTexture();
  const padMat = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, opacity: 0.95, depthWrite: false });
  const padGeo = new THREE.PlaneGeometry(3.4, 5.2);
  for (const bp of boostPads) {
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(bp.position.x, 0.09, bp.position.z);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = -Math.atan2(bp.sample.tangent.x, bp.sample.tangent.z);
    group.add(pad);
    boostPadMeshes.push(pad);
  }

  // Start / Finish Gantry with 5 F1 Countdown Lights
  const { gantry, startLights } = createStartGantry(samples[0]);
  group.add(gantry);

  // Gradient Sky Dome & Distant Skyline
  group.add(createSkyDome(preset));
  group.add(createHorizonSkyline(preset));

  // Racing Arches
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(samples.length * (0.2 + i * 0.22));
    group.add(createRacingArch(samples[idx], preset.isNight, preset.curbColorA));
  }

  // Sharp Corner Chevron Signs
  for (let i = 20; i < samples.length - 20; i += 14) {
    const ahead = samples[(i + 16) % samples.length];
    const dot = samples[i].tangent.dot(ahead.tangent);
    if (dot < 0.72) {
      const crossY = samples[i].tangent.x * ahead.tangent.z - samples[i].tangent.z * ahead.tangent.x;
      const outsideSide = crossY > 0 ? -1 : 1;
      group.add(createChevronSign(samples[(i + 8) % samples.length], outsideSide));
    }
  }

  // Grandstands with animated crowd
  const standIndices = [16, Math.floor(samples.length * 0.48), Math.floor(samples.length * 0.94)];
  for (let i = 0; i < standIndices.length; i++) {
    const s = samples[standIndices[i]];
    const side = i % 2 === 0 ? 1 : -1;
    const { stand, spectators } = createGrandstandWithCrowd(preset.curbColorA);
    const standPos = s.point.clone().addScaledVector(s.right, side * (WALL_OFFSET + 11.5));
    stand.position.copy(standPos);
    stand.rotation.y = Math.atan2(s.tangent.x, s.tangent.z) + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    group.add(stand);
    crowdMembers.push(...spectators);
  }

  // Trackside Billboards
  const billboardTexts = ['APEX TURBO', 'NITRO X', 'GRAND PRIX', 'DRIFT PRO'];
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(samples.length * (0.1 + i * 0.24));
    const s = samples[idx];
    const side = i % 2 === 0 ? -1 : 1;
    const board = createBillboard(billboardTexts[i], preset.isNight);
    const bPos = s.point.clone().addScaledVector(s.right, side * (WALL_OFFSET + 3.5));
    board.position.set(bPos.x, 0, bPos.z);
    board.rotation.y = Math.atan2(s.tangent.x, s.tangent.z) + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    group.add(board);
  }

  // Rich trackside landscape (hills, lakes/mesas/cyber towers, dense trees & bushes)
  addScenery(group, trackData);

  scene.add(group);
  return { group, crowdMembers, boostPadMeshes, startLights };
}

function createBoostPadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(6, 182, 212, 0.26)';
  ctx.fillRect(0, 0, 128, 192);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 10;
  for (let y = 40; y <= 150; y += 52) {
    ctx.beginPath();
    ctx.moveTo(22, y + 26);
    ctx.lineTo(64, y);
    ctx.lineTo(106, y + 26);
    ctx.stroke();
  }

  return new THREE.CanvasTexture(canvas);
}

function createBillboard(text, isNight) {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.5 });
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.5, 0.35), postMat);
  postL.position.set(-4.5, 2.25, 0);
  const postR = postL.clone();
  postR.position.x = 4.5;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 148);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 62px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 82);

  const tex = new THREE.CanvasTexture(canvas);
  const boardMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: isNight ? new THREE.Color(0x38bdf8) : new THREE.Color(0x000000),
    emissiveMap: tex,
    emissiveIntensity: isNight ? 0.65 : 0,
  });
  const board = new THREE.Mesh(new THREE.BoxGeometry(11, 3.4, 0.3), boardMat);
  board.position.set(0, 4.5, 0);
  board.castShadow = true;

  group.add(postL, postR, board);
  return group;
}

function createStartGantry(sample) {
  const gantry = new THREE.Group();
  gantry.position.copy(sample.point);
  gantry.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 });
  const pillarGeo = new THREE.BoxGeometry(1.1, 8.5, 1.1);

  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-ROAD_WIDTH / 2 - 1.5, 4.25, 0);
  leftPillar.castShadow = true;

  const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
  rightPillar.position.set(ROAD_WIDTH / 2 + 1.5, 4.25, 0);
  rightPillar.castShadow = true;

  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 512;
  bannerCanvas.height = 128;
  const ctx = bannerCanvas.getContext('2d');
  const sq = 32;
  for (let y = 0; y < 128; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#ffffff' : '#0f172a';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const bannerTex = new THREE.CanvasTexture(bannerCanvas);
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.5 });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 4, 2.2, 0.8), bannerMat);
  banner.position.set(0, 7.6, 0);
  banner.castShadow = true;

  const lineMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.85 });
  const startLine = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 2.4), lineMat);
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.06, 0);

  const startLights = [];
  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 1.0, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.4 })
  );
  housing.position.set(0, 6.2, 0.2);
  gantry.add(housing);

  for (let i = 0; i < 5; i++) {
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0x3f0a0a,
      emissive: 0xef4444,
      emissiveIntensity: 0.1,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), lightMat);
    bulb.position.set(-2.4 + i * 1.2, 6.2, 0.65);
    gantry.add(bulb);
    startLights.push(lightMat);
  }

  gantry.add(leftPillar, rightPillar, banner, startLine);
  return { gantry, startLights };
}

function createSkyDome(preset) {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);

  if (preset.isNight) {
    grad.addColorStop(0, '#020617');
    grad.addColorStop(0.55, '#0f172a');
    grad.addColorStop(1, '#1e1b4b');
  } else if (preset.id === 'sunset_canyon') {
    grad.addColorStop(0, '#1e1b4b');
    grad.addColorStop(0.45, '#be185d');
    grad.addColorStop(0.75, '#f97316');
    grad.addColorStop(1, '#fde047');
  } else {
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(0.55, '#38bdf8');
    grad.addColorStop(1, '#e0f2fe');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);

  const tex = new THREE.CanvasTexture(canvas);
  return new THREE.Mesh(
    new THREE.SphereGeometry(1250, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
  );
}

function createHorizonSkyline(preset) {
  const group = new THREE.Group();
  const radius = 580;
  const count = 52;

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    if (preset.isNight) {
      const h = 40 + Math.random() * 90;
      const w = 18 + Math.random() * 22;
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, w),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: i % 3 === 0 ? 0x06b6d4 : 0x6366f1,
          emissiveIntensity: 0.28,
          roughness: 0.7,
        })
      );
      bldg.position.set(x, h / 2 - 5, z);
      bldg.lookAt(0, h / 2 - 5, 0);
      group.add(bldg);
    } else {
      const h = 50 + Math.random() * 80;
      const r = 48 + Math.random() * 38;
      const peak = new THREE.Mesh(
        new THREE.ConeGeometry(r, h, 5),
        new THREE.MeshStandardMaterial({
          color: preset.id === 'sunset_canyon' ? 0x7c2d12 : 0x334155,
          roughness: 0.95,
        })
      );
      peak.position.set(x, h / 2 - 6, z);
      peak.rotation.y = Math.random() * Math.PI;
      group.add(peak);
    }
  }
  return group;
}

function createRacingArch(sample, isNight, accentColor) {
  const arch = new THREE.Group();
  arch.position.copy(sample.point);
  arch.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);

  const mat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x0f172a : 0x1e293b,
    emissive: isNight ? new THREE.Color(accentColor) : new THREE.Color(0x000000),
    emissiveIntensity: isNight ? 0.9 : 0,
    metalness: 0.5,
    roughness: 0.35,
  });

  const span = ROAD_WIDTH + CURB_WIDTH * 2 + 2;
  const legGeo = new THREE.BoxGeometry(0.7, 7.2, 0.7);
  const legL = new THREE.Mesh(legGeo, mat);
  legL.position.set(-span / 2, 3.6, 0);
  const legR = legL.clone();
  legR.position.x = span / 2;

  const top = new THREE.Mesh(new THREE.BoxGeometry(span + 0.7, 0.7, 0.7), mat);
  top.position.set(0, 7.2, 0);

  arch.add(legL, legR, top);
  return arch;
}

function createChevronSign(sample, side) {
  const sign = new THREE.Group();
  const pos = sample.point.clone().addScaledVector(sample.right, side * (WALL_OFFSET + 1.5));
  sign.position.set(pos.x, 0, pos.z);
  sign.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);

  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 2.4, 6),
    new THREE.MeshStandardMaterial({ color: 0x475569 })
  );
  post.position.y = 1.2;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  for (let x = 22; x <= 86; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x + 20, 32);
    ctx.lineTo(x, 52);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 1.2, 0.15),
    new THREE.MeshStandardMaterial({ map: tex, emissive: 0xfacc15, emissiveMap: tex, emissiveIntensity: 0.4 })
  );
  board.position.y = 2.4;
  sign.add(post, board);
  return sign;
}

function createGrandstandWithCrowd(accentColor) {
  const stand = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
  const roofMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.5 });

  for (let tier = 0; tier < 4; tier++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(36, 1.2, 2.4), baseMat);
    step.position.set(0, 0.6 + tier * 1.2, tier * 2.1);
    step.castShadow = true;
    step.receiveShadow = true;
    stand.add(step);
  }

  const roof = new THREE.Mesh(new THREE.BoxGeometry(37, 0.5, 10), roofMat);
  roof.position.set(0, 7.6, 3.5);
  roof.castShadow = true;
  stand.add(roof);

  const crowdColors = [0xef4444, 0x3b82f6, 0xfacc15, 0x10b981, 0xf8fafc, 0xf97316, 0xa855f7];
  const bodyGeo = new THREE.BoxGeometry(0.55, 0.85, 0.4);
  const headGeo = new THREE.SphereGeometry(0.22, 6, 6);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.8 });
  const spectators = [];

  for (let tier = 0; tier < 4; tier++) {
    for (let x = -16; x <= 16; x += 1.65) {
      if (Math.random() < 0.14) continue;
      const person = new THREE.Group();
      const shirtMat = new THREE.MeshStandardMaterial({
        color: crowdColors[Math.floor(Math.random() * crowdColors.length)],
        roughness: 0.8,
      });
      const torso = new THREE.Mesh(bodyGeo, shirtMat);
      torso.position.y = 0.42;
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 1.05;
      person.add(torso, head);

      const baseY = 1.2 + tier * 1.2;
      person.position.set(x + (Math.random() - 0.5) * 0.3, baseY, tier * 2.1 - 0.2);
      person.userData = { baseY, phase: Math.random() * Math.PI * 2, speed: 3.5 + Math.random() * 2.5 };
      stand.add(person);
      spectators.push(person);
    }
  }

  return { stand, spectators };
}

function addScenery(group, trackData) {
  const { samples, sampleCount, preset } = trackData;

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.4 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: preset.isNight ? 0x38bdf8 : 0xfef08a,
    emissive: preset.isNight ? 0x38bdf8 : 0xfde047,
    emissiveIntensity: preset.isNight ? 1.6 : 0.85,
  });

  // Light poles
  for (let i = 10; i < sampleCount; i += 24) {
    const s = samples[i];
    const side = i % 48 === 10 ? 1 : -1;
    const pos = s.point.clone().addScaledVector(s.right, side * (WALL_OFFSET + 1.2));

    const poleGroup = new THREE.Group();
    poleGroup.position.set(pos.x, 0, pos.z);
    poleGroup.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 7.5, 6), poleMat);
    post.position.y = 3.75;
    post.castShadow = true;

    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.16), poleMat);
    arm.position.set(-side * 1.0, 7.4, 0);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.15, 0.4), lampMat);
    lamp.position.set(-side * 1.8, 7.25, 0);

    poleGroup.add(post, arm, lamp);
    group.add(poleGroup);
  }

  const isDesert = preset.id === 'sunset_canyon';
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const foliageMat1 = new THREE.MeshStandardMaterial({ color: preset.isNight ? 0x0f3d2e : 0x1e6b34, roughness: 0.85 });
  const foliageMat2 = new THREE.MeshStandardMaterial({ color: preset.isNight ? 0x134e4a : 0x267f3d, roughness: 0.85 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.92 });
  const hillMat = new THREE.MeshStandardMaterial({
    color: isDesert ? 0x9a3412 : (preset.isNight ? 0x1e1b4b : 0x244c20),
    roughness: 0.95,
  });

  // Trackside rolling hills, mesas, or cyber monoliths right along the circuit
  for (let i = 6; i < sampleCount; i += 18) {
    const s = samples[i];
    const side = i % 36 === 6 ? 1 : -1;
    const offset = WALL_OFFSET + 24 + Math.random() * 24;
    const candidate = s.point.clone().addScaledVector(s.right, side * offset);
    const closest = getClosestTrackSample(trackData, candidate);
    if (closest.distSq < (WALL_OFFSET + 16) ** 2) continue;

    if (preset.isNight) {
      // Glowing cyber towers near track
      const h = 14 + Math.random() * 24;
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(6 + Math.random() * 5, h, 6 + Math.random() * 5),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: i % 2 === 0 ? 0x06b6d4 : 0xec4899,
          emissiveIntensity: 0.35,
          roughness: 0.5,
        })
      );
      tower.position.set(candidate.x, h / 2 - 0.5, candidate.z);
      group.add(tower);
    } else if (isDesert) {
      // Flat-topped desert mesas
      const h = 7 + Math.random() * 14;
      const r = 8 + Math.random() * 10;
      const mesa = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r, h, 7), rockMat);
      mesa.position.set(candidate.x, h / 2 - 0.5, candidate.z);
      mesa.castShadow = true;
      mesa.receiveShadow = true;
      group.add(mesa);
    } else {
      // Lush rolling hills
      const r = 14 + Math.random() * 14;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), hillMat);
      hill.scale.set(1.3, 0.38, 1.1);
      hill.position.set(candidate.x, -r * 0.14, candidate.z);
      hill.receiveShadow = true;
      group.add(hill);
    }
  }

  // Trackside scenic lake on Emerald GP
  if (preset.id === 'grand_prix') {
    const lakePos = samples[Math.floor(sampleCount * 0.32)].point.clone().addScaledVector(
      samples[Math.floor(sampleCount * 0.32)].right,
      -(WALL_OFFSET + 32)
    );
    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(24, 24),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.15, metalness: 0.6 })
    );
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(lakePos.x, -0.1, lakePos.z);
    group.add(lake);
  }

  // Dense trees & boulders lined along both sides of the track
  for (let i = 0; i < sampleCount; i += 4) {
    const s = samples[i];
    for (const side of [-1, 1]) {
      if (Math.random() < 0.35) continue;
      const dist = WALL_OFFSET + 5 + Math.random() * 26;
      const candidate = s.point.clone().addScaledVector(s.right, side * dist);
      const closest = getClosestTrackSample(trackData, candidate);
      if (closest.distSq < (WALL_OFFSET + 4.5) ** 2) continue;

      const scale = 0.8 + Math.random() * 0.85;
      if (isDesert) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.4 * scale, 0), rockMat);
        rock.position.set(candidate.x, 1.0 * scale, candidate.z);
        rock.scale.set(1.2, 0.75 + Math.random() * 0.6, 1.0);
        rock.castShadow = true;
        group.add(rock);
      } else {
        const tree = new THREE.Group();
        tree.position.set(candidate.x, -0.1, candidate.z);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.48 * scale, 2.5 * scale, 6), trunkMat);
        trunk.position.y = 1.25 * scale;
        trunk.castShadow = true;
        const crown = new THREE.Mesh(
          new THREE.ConeGeometry(2.3 * scale, 6.0 * scale, 7),
          (i + (side > 0 ? 1 : 0)) % 2 === 0 ? foliageMat1 : foliageMat2
        );
        crown.position.y = 4.6 * scale;
        crown.castShadow = true;
        tree.add(trunk, crown);
        group.add(tree);
      }
    }
  }
}
