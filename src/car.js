import * as THREE from 'three';
import { ROAD_WIDTH, WALL_OFFSET, getClosestTrackSample } from './track.js';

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
 * Builds a sculpted 3D supercar mesh with underglow, twin exhausts,
 * sloped cockpit, rear diffuser, and suspension body group.
 */
export function createCarMesh(colorHex = '#ef4444') {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group(); // Tilts for suspension roll & pitch
  root.add(bodyGroup);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: 0.65,
    roughness: 0.2,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.45,
    roughness: 0.45,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    metalness: 0.9,
    roughness: 0.08,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 1.8,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.7,
  });
  const underglowMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.45,
  });

  // Main sculpted lower body
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.48, 4.45), bodyMat);
  chassis.position.y = 0.52;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // Sloped front nose
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.28, 1.35), bodyMat);
  nose.position.set(0, 0.62, 1.48);
  nose.rotation.x = 0.14;
  nose.castShadow = true;
  bodyGroup.add(nose);

  // Side skirts / aero pods
  const podGeo = new THREE.BoxGeometry(0.18, 0.26, 2.5);
  const podL = new THREE.Mesh(podGeo, carbonMat);
  podL.position.set(-1.05, 0.36, -0.05);
  const podR = podL.clone();
  podR.position.x = 1.05;
  bodyGroup.add(podL, podR);

  // Front carbon splitter & rear diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.1, 0.55), carbonMat);
  splitter.position.set(0, 0.26, 2.12);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.22, 0.45), carbonMat);
  diffuser.position.set(0, 0.3, -2.14);
  bodyGroup.add(splitter, diffuser);

  // Cockpit / canopy
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.46, 2.15), glassMat);
  cabin.position.set(0, 0.98, -0.22);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 1.35), bodyMat);
  roof.position.set(0, 1.23, -0.3);
  bodyGroup.add(roof);

  // Racing stripe
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.2 });
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 4.3), stripeMat);
  stripe.position.set(0, 0.77, 0.05);
  bodyGroup.add(stripe);

  // GT Rear Wing
  const wingSupportL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.28), carbonMat);
  wingSupportL.position.set(-0.62, 0.96, -1.94);
  const wingSupportR = wingSupportL.clone();
  wingSupportR.position.x = 0.62;
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.09, 0.48), bodyMat);
  wingBlade.position.set(0, 1.2, -1.98);
  wingBlade.castShadow = true;
  const endplateGeo = new THREE.BoxGeometry(0.06, 0.26, 0.52);
  const endL = new THREE.Mesh(endplateGeo, carbonMat);
  endL.position.set(-1.06, 1.18, -1.98);
  const endR = endL.clone();
  endR.position.x = 1.06;
  bodyGroup.add(wingSupportL, wingSupportR, wingBlade, endL, endR);

  // Headlights & Taillight bar
  const hlGeo = new THREE.BoxGeometry(0.46, 0.14, 0.1);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-0.68, 0.56, 2.22);
  const hlR = hlL.clone();
  hlR.position.x = 0.68;
  bodyGroup.add(hlL, hlR);

  const blBar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.12, 0.08), brakeLightMat);
  blBar.position.set(0, 0.62, -2.23);
  bodyGroup.add(blBar);

  // Twin exhausts & Nitro flames
  const exhaustGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.25, 10);
  exhaustGeo.rotateX(Math.PI / 2);
  const exL = new THREE.Mesh(exhaustGeo, carbonMat);
  exL.position.set(-0.42, 0.36, -2.25);
  const exR = exL.clone();
  exR.position.x = 0.42;
  bodyGroup.add(exL, exR);

  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const flameGeo = new THREE.ConeGeometry(0.16, 1.0, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameL = new THREE.Mesh(flameGeo, flameMat);
  flameL.position.set(-0.42, 0.36, -2.7);
  flameL.visible = false;
  const flameR = flameL.clone();
  flameR.position.x = 0.42;
  bodyGroup.add(flameL, flameR);

  // Underglow strip
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 3.8), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(0, 0.06, 0);
  root.add(underglow);

  // Plasma Shield Dome (visible when shield powerup active)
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

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.32, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.34, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe4e4e7, metalness: 0.85, roughness: 0.18 });

  const wheelPositions = [
    [-1.04, 0.38, 1.38, true],
    [1.04, 0.38, 1.38, true],
    [-1.04, 0.38, -1.35, false],
    [1.04, 0.38, -1.35, false],
  ];

  const wheels = [];
  const frontWheelPivots = [];

  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);

    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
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
    brakeLightMat,
    underglowMat,
    shieldMesh,
    flames: [flameL, flameR],
    wheels,
    frontWheelPivots,
  };
}

/**
 * Arcade-sim car physics with Drift Mini-Turbo, Slipstream, and Suspension Roll.
 */
export class Racer {
  constructor({ id, name, color, carClass = 'speedster', isPlayer = false, trackData, startIndex = 0, lateralOffset = 0, aiSkill = 1.0 }) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.carClass = CAR_CLASSES[carClass] || CAR_CLASSES.speedster;
    this.isPlayer = isPlayer;
    this.trackData = trackData;
    this.aiSkill = aiSkill;

    this.visual = createCarMesh(color);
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

    // Race progress state
    this.trackIndex = startIndex;
    this.lap = 1;
    this.maxSectorReached = 0;
    this.finished = false;
    this.finishTime = 0;
    this.totalProgress = 0;
    this.lapStartTime = 0;
    this.bestLapTime = Infinity;

    // AI parameters
    this.aiTargetOffset = lateralOffset;
    this.aiOffsetTimer = Math.random() * 4;

    this.reset(startIndex, lateralOffset);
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

    // Check Slipstream (drafting within 18m behind another car)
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

    // Nitro handling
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

    // Boost pad detection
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

    // Acceleration & Braking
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

    // Drift & Mini-Turbo Charge
    const wasDrifting = this.isDrifting;
    this.isDrifting = input.drift && Math.abs(forwardSpeed) > 14 && Math.abs(input.steer) > 0.1;
    if (this.isDrifting) {
      this.driftCharge = Math.min(2.2, this.driftCharge + dt);
    } else if (wasDrifting && this.driftCharge >= 0.75) {
      // Release drift -> Mini-Turbo!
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

    // Guardrail collision & clamping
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

    // Sector & Lap tracking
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

    // Visual animations & suspension body roll/pitch
    this.syncMesh();
    const targetRoll = -input.steer * Math.min(1, Math.abs(this.speed) / 40) * 0.075;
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
