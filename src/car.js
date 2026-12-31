import * as THREE from 'three';
import { ROAD_WIDTH, WALL_OFFSET, getClosestTrackSample } from './track.js';

export const F1_DRIVERS = [
  {
    id: 'max_v',
    number: '1',
    name: 'Max V.',
    team: 'Red Bull',
    color: '#1e293b',
    accent: '#ef4444',
    helmet: '#facc15',
    carClass: 'speedster',
  },
  {
    id: 'lewis_h',
    number: '44',
    name: 'Lewis H.',
    team: 'Rosso',
    color: '#dc2626',
    accent: '#f8fafc',
    helmet: '#eab308',
    carClass: 'hyper',
  },
  {
    id: 'lando_n',
    number: '4',
    name: 'Lando N.',
    team: 'Papaya',
    color: '#f97316',
    accent: '#18181b',
    helmet: '#a3e635',
    carClass: 'drift',
  },
  {
    id: 'george_r',
    number: '63',
    name: 'George R.',
    team: 'Silver',
    color: '#94a3b8',
    accent: '#06b6d4',
    helmet: '#38bdf8',
    carClass: 'speedster',
  },
  {
    id: 'fernando_a',
    number: '14',
    name: 'Fernando A.',
    team: 'Emerald',
    color: '#059669',
    accent: '#bef264',
    helmet: '#3b82f6',
    carClass: 'drift',
  },
  {
    id: 'pierre_g',
    number: '10',
    name: 'Pierre G.',
    team: 'Alpine',
    color: '#2563eb',
    accent: '#ec4899',
    helmet: '#f8fafc',
    carClass: 'hyper',
  },
];

export const CAR_CLASSES = {
  speedster: {
    id: 'speedster',
    name: 'Apex V8',
    maxSpeed: 69,
    accel: 36,
    turnMult: 1.0,
    driftGrip: 2.8,
    nitroDrain: 25,
    nitroRegen: 7.5,
  },
  drift: {
    id: 'drift',
    name: 'Drift King',
    maxSpeed: 63,
    accel: 38,
    turnMult: 1.18,
    driftGrip: 2.1,
    nitroDrain: 24,
    nitroRegen: 9.5,
  },
  hyper: {
    id: 'hyper',
    name: 'Nitro Hyper',
    maxSpeed: 66,
    accel: 40,
    turnMult: 1.06,
    driftGrip: 2.6,
    nitroDrain: 18,
    nitroRegen: 12.0,
  },
};

/**
 * Builds an open-wheel 3D Formula 1 car with front/rear wings, Halo, driver helmet,
 * sidepods, suspension wishbones, and exposed F1 slick tires.
 */
export function createCarMesh(colorHex = '#dc2626', accentHex = '#f8fafc', helmetHex = '#facc15') {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: 0.6,
    roughness: 0.22,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.45,
    roughness: 0.28,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.4,
    roughness: 0.5,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: helmetHex,
    metalness: 0.5,
    roughness: 0.2,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    metalness: 0.9,
    roughness: 0.08,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.7,
  });
  const underglowMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.38,
  });

  // Flat carbon floor plank
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 4.15), carbonMat);
  floor.position.set(0, 0.16, -0.15);
  floor.castShadow = true;
  bodyGroup.add(floor);

  // Central monocoque tub
  const tub = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 2.55), bodyMat);
  tub.position.set(0, 0.42, 0.05);
  tub.castShadow = true;
  bodyGroup.add(tub);

  // Tapered F1 Nose Cone
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 1.55), bodyMat);
  nose.position.set(0, 0.34, 1.85);
  nose.rotation.x = 0.08;
  nose.castShadow = true;
  bodyGroup.add(nose);

  const noseTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.45), accentMat);
  noseTip.position.set(0, 0.26, 2.65);
  bodyGroup.add(noseTip);

  // Wide Multi-Element Front Wing + Endplates
  const frontWingMain = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.07, 0.52), carbonMat);
  frontWingMain.position.set(0, 0.17, 2.48);
  frontWingMain.castShadow = true;
  const frontWingFlap = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.05, 0.24), accentMat);
  frontWingFlap.position.set(0, 0.22, 2.34);
  frontWingFlap.rotation.x = 0.22;
  const fwEndGeo = new THREE.BoxGeometry(0.06, 0.28, 0.62);
  const fwEndL = new THREE.Mesh(fwEndGeo, bodyMat);
  fwEndL.position.set(-1.14, 0.26, 2.46);
  const fwEndR = fwEndL.clone();
  fwEndR.position.x = 1.14;
  bodyGroup.add(frontWingMain, frontWingFlap, fwEndL, fwEndR);

  // Sculpted Sidepods & Radiators
  const sidepodGeo = new THREE.BoxGeometry(0.5, 0.36, 1.65);
  const sidepodL = new THREE.Mesh(sidepodGeo, bodyMat);
  sidepodL.position.set(-0.62, 0.38, -0.32);
  sidepodL.castShadow = true;
  const sidepodR = sidepodL.clone();
  sidepodR.position.x = 0.62;
  const intakeGeo = new THREE.BoxGeometry(0.42, 0.26, 0.08);
  const intakeL = new THREE.Mesh(intakeGeo, carbonMat);
  intakeL.position.set(-0.62, 0.4, 0.52);
  const intakeR = intakeL.clone();
  intakeR.position.x = 0.62;
  bodyGroup.add(sidepodL, sidepodR, intakeL, intakeR);

  // Engine Cover, Overhead Airbox & Shark Fin
  const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.85), bodyMat);
  airbox.position.set(0, 0.76, -0.58);
  airbox.castShadow = true;
  const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 1.15), accentMat);
  sharkFin.position.set(0, 0.78, -1.25);
  const engineTail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 1.2), bodyMat);
  engineTail.position.set(0, 0.46, -1.45);
  engineTail.castShadow = true;
  bodyGroup.add(airbox, sharkFin, engineTail);

  // Open Cockpit + Driver Helmet + Halo
  const cockpitRecess = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.78), carbonMat);
  cockpitRecess.position.set(0, 0.62, 0.15);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), helmetMat);
  helmet.position.set(0, 0.78, 0.06);
  helmet.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.22), visorMat);
  visor.position.set(0, 0.8, 0.18);

  // Halo protection bar
  const haloPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.08), carbonMat);
  haloPillar.position.set(0, 0.74, 0.56);
  haloPillar.rotation.x = -0.35;
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 8, 16, Math.PI * 1.15), carbonMat);
  haloRing.rotation.x = Math.PI / 2;
  haloRing.rotation.z = -Math.PI * 0.075;
  haloRing.position.set(0, 0.84, 0.18);
  bodyGroup.add(cockpitRecess, helmet, visor, haloPillar, haloRing);

  // High F1 Rear Wing + DRS Flap + Endplates + Rain Light
  const rwPillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.18), carbonMat);
  rwPillar.position.set(0, 0.78, -2.02);
  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 0.42), bodyMat);
  rwMain.position.set(0, 1.04, -2.08);
  rwMain.castShadow = true;
  const rwDrs = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.06, 0.22), accentMat);
  rwDrs.position.set(0, 1.14, -2.18);
  rwDrs.rotation.x = 0.28;
  const rwEndGeo = new THREE.BoxGeometry(0.06, 0.62, 0.54);
  const rwEndL = new THREE.Mesh(rwEndGeo, carbonMat);
  rwEndL.position.set(-0.88, 0.92, -2.1);
  const rwEndR = rwEndL.clone();
  rwEndR.position.x = 0.88;

  const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.08), brakeLightMat);
  rainLight.position.set(0, 0.34, -2.26);
  bodyGroup.add(rwPillar, rwMain, rwDrs, rwEndL, rwEndR, rainLight);

  // Central F1 Exhaust & Nitro Flame
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.24, 10), carbonMat);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0, 0.44, -2.14);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const flameGeo = new THREE.ConeGeometry(0.18, 1.15, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameC = new THREE.Mesh(flameGeo, flameMat);
  flameC.position.set(0, 0.44, -2.72);
  flameC.visible = false;
  bodyGroup.add(exhaust, flameC);

  // Suspension Wishbones connecting chassis to exposed wheels
  const axleGeo = new THREE.BoxGeometry(1.98, 0.05, 0.12);
  const frontAxle = new THREE.Mesh(axleGeo, carbonMat);
  frontAxle.position.set(0, 0.36, 1.48);
  const rearAxle = new THREE.Mesh(axleGeo, carbonMat);
  rearAxle.position.set(0, 0.38, -1.42);
  root.add(frontAxle, rearAxle);

  // Underglow strip
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 3.6), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(0, 0.06, 0);
  root.add(underglow);

  // Plasma Shield Dome
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28,
    wireframe: true,
  });
  const shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(2.65, 16, 12), shieldMat);
  shieldMesh.position.y = 0.85;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // Exposed Wide F1 Slick Tires with colored sidewall ring
  const frontTireGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.36, 18);
  frontTireGeo.rotateZ(Math.PI / 2);
  const rearTireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.46, 18);
  rearTireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.48, 12);
  rimGeo.rotateZ(Math.PI / 2);

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.85, roughness: 0.2 });

  const wheelPositions = [
    [-1.02, 0.39, 1.48, true],
    [1.02, 0.39, 1.48, true],
    [-1.04, 0.42, -1.42, false],
    [1.04, 0.42, -1.42, false],
  ];

  const wheels = [];
  const frontWheelPivots = [];

  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);

    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(isFront ? frontTireGeo : rearTireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.scale.y = isFront ? 0.78 : 1.0;
    wheelGroup.add(tire, rim);

    pivot.add(wheelGroup);
    root.add(pivot);

    wheels.push(wheelGroup);
    if (isFront) frontWheelPivots.push(pivot);
  }

  return {
    mesh: root,
    bodyGroup,
    bodyMat,
    accentMat,
    helmetMat,
    brakeLightMat,
    underglowMat,
    shieldMesh,
    flames: [flameC],
    wheels,
    frontWheelPivots,
  };
}

/**
 * Builds a 3D MotoGP Superbike mesh with rider, fairing, windscreen, and twin tires.
 */
export function createBikeMesh(colorHex = '#dc2626', accentHex = '#f8fafc', helmetHex = '#facc15') {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.6, roughness: 0.22 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, metalness: 0.45, roughness: 0.28 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.4, roughness: 0.5 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: helmetHex, metalness: 0.5, roughness: 0.2 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x090d16, metalness: 0.9, roughness: 0.08 });
  const brakeLightMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.7 });
  const underglowMat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.35 });

  // Main bike frame & fairing
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 1.85), bodyMat);
  frame.position.set(0, 0.58, 0.0);
  frame.castShadow = true;
  bodyGroup.add(frame);

  // Front nose fairing & windscreen
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.75), accentMat);
  nose.position.set(0, 0.76, 0.85);
  nose.rotation.x = 0.25;
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.32), visorMat);
  screen.position.set(0, 1.0, 0.8);
  screen.rotation.x = -0.55;
  bodyGroup.add(nose, screen);

  // Fuel tank & tail
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.65), bodyMat);
  tank.position.set(0, 0.88, 0.22);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.7), accentMat);
  tail.position.set(0, 0.86, -0.78);
  tail.rotation.x = -0.18;
  bodyGroup.add(tank, tail);

  // Handlebars
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.08), carbonMat);
  bars.position.set(0, 0.96, 0.62);
  bodyGroup.add(bars);

  // Rider torso + helmet (tucked racing posture)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.62), bodyMat);
  torso.position.set(0, 1.14, -0.08);
  torso.rotation.x = 0.65;
  torso.castShadow = true;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), helmetMat);
  helmet.position.set(0, 1.4, 0.25);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.2), visorMat);
  visor.position.set(0, 1.41, 0.37);
  bodyGroup.add(torso, helmet, visor);

  // Taillight & exhaust flame
  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.08), brakeLightMat);
  tailLight.position.set(0, 0.82, -1.12);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const flameGeo = new THREE.ConeGeometry(0.14, 0.95, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameC = new THREE.Mesh(flameGeo, flameMat);
  flameC.position.set(0, 0.5, -1.45);
  flameC.visible = false;
  bodyGroup.add(tailLight, flameC);

  // Underglow & shield
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.5), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(0, 0.06, 0);
  root.add(underglow);

  const shieldMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, wireframe: true });
  const shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(2.0, 14, 10), shieldMat);
  shieldMesh.position.y = 0.85;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // Two wide motorcycle tires
  const tireGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.24, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.26, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe4e4e7, metalness: 0.85, roughness: 0.2 });

  const wheels = [];
  const frontWheelPivots = [];
  for (const [wz, isFront] of [[1.05, true], [-0.95, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.4, wz);
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wheelGroup.add(tire, rim);
    pivot.add(wheelGroup);
    bodyGroup.add(pivot);
    wheels.push(wheelGroup);
    if (isFront) frontWheelPivots.push(pivot);
  }

  return {
    mesh: root,
    bodyGroup,
    bodyMat,
    accentMat,
    helmetMat,
    brakeLightMat,
    underglowMat,
    shieldMesh,
    flames: [flameC],
    wheels,
    frontWheelPivots,
  };
}

/**
 * Arcade-sim car physics with Drift Mini-Turbo, Slipstream, and Suspension Roll.
 */
export class Racer {
  constructor({ id, name, color, accent = '#f8fafc', helmet = '#facc15', carClass = 'speedster', vehicleType = 'f1', isPlayer = false, trackData, startIndex = 0, lateralOffset = 0, aiSkill = 1.0 }) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.accent = accent;
    this.helmet = helmet;
    this.vehicleType = vehicleType;
    this.carClass = CAR_CLASSES[carClass] || CAR_CLASSES.speedster;
    this.isPlayer = isPlayer;
    this.trackData = trackData;
    this.aiSkill = aiSkill;

    this.visual = vehicleType === 'bike'
      ? createBikeMesh(color, accent, helmet)
      : createCarMesh(color, accent, helmet);
    this.mesh = this.visual.mesh;

    // Physics state
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.steerAngle = 0;
    this.speed = 0;
    this.nitro = 100;
    this.isBoosting = false;
    this.isDrifting = false;
    this.isBraking = false;
    this.hitWall = false;
    this.onCurb = false;
    this.hitBoostPad = false;
    this.boostPadCooldown = 0;

    // Drift Mini-Turbo, Slipstream & Power-Ups
    this.driftCharge = 0;
    this.miniTurboTimer = 0;
    this.justTriggeredDriftTurbo = false;
    this.isSlipstreaming = false;
    this.powerup = null;
    this.shieldTimer = 0;
    this.empSlowTimer = 0;
    this.score = 0;
    this.eliminated = false;
    this.hasCrown = false;

    // Race progress state
    this.trackIndex = startIndex;
    this.lap = 1;
    this.maxSectorReached = 0;
    this.finished = false;
    this.finishTime = 0;
    this.totalProgress = 0;
    this.lapStartTime = 0;
    this.bestLapTime = Infinity;

    this.aiTargetOffset = lateralOffset;
    this.aiOffsetTimer = Math.random() * 4;

    this.reset(startIndex, lateralOffset);
  }

  applyLivery({ color, accent, helmet, carClass }) {
    this.color = color;
    this.accent = accent || '#f8fafc';
    this.helmet = helmet || '#facc15';
    if (carClass && CAR_CLASSES[carClass]) {
      this.carClass = CAR_CLASSES[carClass];
    }
    this.visual.bodyMat.color.set(this.color);
    this.visual.accentMat.color.set(this.accent);
    this.visual.helmetMat.color.set(this.helmet);
    this.visual.underglowMat.color.set(this.accent);
  }

  reset(startIndex, lateralOffset) {
    const { samples } = this.trackData;
    const s = samples[startIndex % samples.length];
    this.position.copy(s.point).addScaledVector(s.right, lateralOffset);
    this.position.y = 0;
    this.heading = Math.atan2(s.tangent.x, s.tangent.z);
    this.velocity.set(0, 0, 0);
    this.steerAngle = 0;
    this.speed = 0;
    this.nitro = 100;
    this.isBoosting = false;
    this.isDrifting = false;
    this.isBraking = false;
    this.driftCharge = 0;
    this.miniTurboTimer = 0;
    this.justTriggeredDriftTurbo = false;
    this.isSlipstreaming = false;
    this.powerup = null;
    this.shieldTimer = 0;
    this.empSlowTimer = 0;
    this.score = 0;
    this.eliminated = false;
    this.hasCrown = false;
    this.mesh.visible = true;

    this.trackIndex = startIndex % samples.length;
    this.lap = 1;
    this.maxSectorReached = 0;
    this.finished = false;
    this.finishTime = 0;
    this.totalProgress = 0;
    this.lapStartTime = 0;
    this.bestLapTime = Infinity;

    this.syncMesh();
  }

  syncMesh() {
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.heading;
  }

  update(dt, input, raceElapsed, totalLaps, onLapComplete, allRacers = [], isRain = false) {
    this.hitWall = false;
    this.hitBoostPad = false;
    this.justTriggeredDriftTurbo = false;
    if (this.boostPadCooldown > 0) this.boostPadCooldown -= dt;
    if (this.miniTurboTimer > 0) this.miniTurboTimer -= dt;
    if (this.shieldTimer > 0) this.shieldTimer -= dt;
    if (this.empSlowTimer > 0) this.empSlowTimer -= dt;

    const maxSpeed = this.carClass.maxSpeed;
    const boostBonus = 16;
    const accelRate = this.carClass.accel;
    const brakeRate = 48;
    const reverseMax = -18;

    this.isSlipstreaming = false;
    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    if (this.speed > 25 && allRacers.length > 1) {
      for (const other of allRacers) {
        if (other === this) continue;
        const toOther = new THREE.Vector3().subVectors(other.position, this.position);
        const dist = toOther.length();
        if (dist > 3 && dist < 19) {
          toOther.normalize();
          if (toOther.dot(forward) > 0.92) {
            this.isSlipstreaming = true;
            break;
          }
        }
      }
    }

    const manualBoost = input.boost && this.nitro > 2 && input.throttle > 0 && !this.finished;
    if (manualBoost) {
      this.nitro = Math.max(0, this.nitro - dt * this.carClass.nitroDrain);
    } else {
      this.nitro = Math.min(100, this.nitro + dt * this.carClass.nitroRegen);
    }
    this.isBoosting = manualBoost || this.miniTurboTimer > 0;

    const right = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
    let forwardSpeed = this.velocity.dot(forward);
    let lateralSpeed = this.velocity.dot(right);

    const proj = getClosestTrackSample(this.trackData, this.position, this.trackIndex);
    const prevIndex = this.trackIndex;
    this.trackIndex = proj.index;

    const offRoad = Math.abs(proj.lateral) > ROAD_WIDTH / 2 + 0.6;
    this.onCurb = Math.abs(proj.lateral) >= ROAD_WIDTH / 2 - 0.1 && Math.abs(proj.lateral) <= ROAD_WIDTH / 2 + 1.5;

    if (this.boostPadCooldown <= 0 && this.trackData.boostPads) {
      for (const bp of this.trackData.boostPads) {
        const dx = this.position.x - bp.position.x;
        const dz = this.position.z - bp.position.z;
        if (dx * dx + dz * dz < 11.5) {
          this.nitro = Math.min(100, this.nitro + 35);
          this.miniTurboTimer = Math.max(this.miniTurboTimer, 0.85);
          forwardSpeed = Math.max(forwardSpeed + 14, maxSpeed + boostBonus);
          this.boostPadCooldown = 1.2;
          this.hitBoostPad = true;
          break;
        }
      }
    }

    const slipBonus = this.isSlipstreaming ? 6 : 0;
    const empMult = this.empSlowTimer > 0 ? 0.58 : 1.0;
    const effectiveMaxSpeed = (this.isBoosting ? maxSpeed + boostBonus : maxSpeed + slipBonus) * (offRoad ? 0.68 : 1.0) * empMult;

    this.isBraking = false;
    if (input.throttle > 0) {
      const boostMult = (this.isBoosting ? 1.58 : 1.0) * (this.isSlipstreaming ? 1.15 : 1.0);
      if (forwardSpeed < effectiveMaxSpeed) {
        forwardSpeed += accelRate * boostMult * input.throttle * dt;
      }
    } else if (input.throttle < 0) {
      if (forwardSpeed > 1) {
        forwardSpeed -= brakeRate * dt;
        this.isBraking = true;
      } else {
        forwardSpeed = Math.max(reverseMax, forwardSpeed - 22 * dt);
      }
    } else {
      forwardSpeed *= Math.max(0, 1 - 0.85 * dt);
    }

    if (offRoad) {
      forwardSpeed *= Math.max(0, 1 - 1.25 * dt);
    }

    const wasDrifting = this.isDrifting;
    this.isDrifting = input.drift && Math.abs(forwardSpeed) > 14 && Math.abs(input.steer) > 0.1;
    if (this.isDrifting) {
      this.driftCharge = Math.min(2.2, this.driftCharge + dt);
    } else if (wasDrifting && this.driftCharge >= 0.75) {
      this.miniTurboTimer = this.driftCharge >= 1.5 ? 1.15 : 0.7;
      this.nitro = Math.min(100, this.nitro + (this.driftCharge >= 1.5 ? 24 : 14));
      this.justTriggeredDriftTurbo = true;
      this.driftCharge = 0;
    } else if (!this.isDrifting) {
      this.driftCharge = 0;
    }

    const targetSteer = input.steer * 0.55;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 12);

    const speedFactor = Math.min(1, Math.abs(forwardSpeed) / 14);
    const steerDir = forwardSpeed >= -0.5 ? 1 : -1;
    const turnRate = (this.isDrifting ? 2.9 : 2.18) * this.carClass.turnMult * speedFactor * steerDir;
    this.heading += input.steer * turnRate * dt;

    const newForward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    const newRight = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));

    const rainGripMult = isRain ? 0.78 : 1.0;
    const lateralGrip = (this.isDrifting ? this.carClass.driftGrip : 9.6) * rainGripMult;
    lateralSpeed *= Math.max(0, 1 - lateralGrip * dt);

    this.velocity.copy(newForward).multiplyScalar(forwardSpeed).addScaledVector(newRight, lateralSpeed);
    this.position.addScaledVector(this.velocity, dt);
    this.speed = forwardSpeed;

    const postProj = getClosestTrackSample(this.trackData, this.position, this.trackIndex);
    const maxLat = WALL_OFFSET - 1.25;
    if (Math.abs(postProj.lateral) > maxLat) {
      const sign = Math.sign(postProj.lateral);
      this.position.copy(postProj.sample.point).addScaledVector(postProj.sample.right, sign * maxLat);

      const normal = postProj.sample.right.clone().multiplyScalar(-sign);
      const vn = this.velocity.dot(normal);
      if (vn < 0) {
        this.velocity.addScaledVector(normal, -1.35 * vn);
        this.velocity.multiplyScalar(0.84);
        this.hitWall = true;
      }
    }

    const { sampleCount } = this.trackData;
    const sector = Math.floor((this.trackIndex / sampleCount) * 4);
    if (sector === this.maxSectorReached + 1) {
      this.maxSectorReached = sector;
    }

    if (prevIndex > sampleCount * 0.85 && this.trackIndex < sampleCount * 0.15 && this.maxSectorReached >= 3) {
      const lapTime = raceElapsed - this.lapStartTime;
      if (lapTime < this.bestLapTime && this.lap >= 1) {
        this.bestLapTime = lapTime;
      }
      this.lapStartTime = raceElapsed;
      this.maxSectorReached = 0;

      if (!this.finished) {
        if (this.lap >= totalLaps) {
          this.finished = true;
          this.finishTime = raceElapsed;
          if (onLapComplete) onLapComplete(this, true);
        } else {
          this.lap += 1;
          if (onLapComplete) onLapComplete(this, false);
        }
      }
    }

    this.totalProgress = (this.lap - 1) + this.trackIndex / sampleCount;

    this.syncMesh();
    const maxRoll = this.vehicleType === 'bike' ? 0.48 : 0.075;
    const targetRoll = -input.steer * Math.min(1, Math.abs(this.speed) / 36) * maxRoll;
    const targetPitch = this.isBraking ? 0.04 : (this.isBoosting ? -0.045 : 0);
    this.visual.bodyGroup.rotation.z += (targetRoll - this.visual.bodyGroup.rotation.z) * Math.min(1, dt * 10);
    this.visual.bodyGroup.rotation.x += (targetPitch - this.visual.bodyGroup.rotation.x) * Math.min(1, dt * 10);

    const wheelSpin = this.speed * dt * 2.4;
    for (const w of this.visual.wheels) {
      w.rotation.x += wheelSpin;
    }
    for (const p of this.visual.frontWheelPivots) {
      p.rotation.y = this.steerAngle * 0.7;
    }
    this.visual.brakeLightMat.emissiveIntensity = this.isBraking ? 3.5 : 0.7;
    this.visual.shieldMesh.visible = this.shieldTimer > 0;
    if (this.shieldTimer > 0) {
      this.visual.shieldMesh.rotation.y += dt * 2.5;
    }
    for (const f of this.visual.flames) {
      f.visible = this.isBoosting;
      if (this.isBoosting) {
        f.scale.set(1, 1, 0.8 + Math.random() * 0.7);
      }
    }
  }
}

export function computeAIInput(racer, dt, playerProgress) {
  const { samples, sampleCount } = racer.trackData;

  racer.aiOffsetTimer -= dt;
  if (racer.aiOffsetTimer <= 0) {
    racer.aiOffsetTimer = 2.5 + Math.random() * 3.0;
    racer.aiTargetOffset = (Math.random() - 0.5) * (ROAD_WIDTH * 0.55);
  }

  const lookAheadSteps = 14;
  const targetIdx = (racer.trackIndex + lookAheadSteps) % sampleCount;
  const targetSample = samples[targetIdx];
  const targetPos = targetSample.point.clone().addScaledVector(targetSample.right, racer.aiTargetOffset);

  const farIdx = (racer.trackIndex + 28) % sampleCount;
  const cornerDot = samples[racer.trackIndex].tangent.dot(samples[farIdx].tangent);

  const toTarget = targetPos.sub(racer.position);
  const desiredHeading = Math.atan2(toTarget.x, toTarget.z);
  let angleDiff = desiredHeading - racer.heading;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  const steer = Math.max(-1, Math.min(1, angleDiff * 2.2));
  const gap = playerProgress - racer.totalProgress;
  const rubberBand = Math.max(0.9, Math.min(1.12, 1.0 + gap * 0.35));

  let throttle = 0.96 * racer.aiSkill * rubberBand;
  if (cornerDot < 0.72 && racer.speed > 36) {
    throttle = 0.35;
  }

  const boost = cornerDot > 0.96 && racer.nitro > 45 && gap > 0.04;

  return {
    throttle: Math.min(1, throttle),
    steer,
    drift: Math.abs(angleDiff) > 0.45 && racer.speed > 35,
    boost,
  };
}
