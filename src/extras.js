import * as THREE from 'three';

export const POWERUP_TYPES = ['EMP', 'SHIELD', 'OIL', 'MEGA_NITRO'];

export const POWERUP_LABELS = {
  EMP: 'EMP SHOCKWAVE',
  SHIELD: 'PLASMA SHIELD',
  OIL: 'OIL SLICK',
  MEGA_NITRO: 'MEGA NITRO',
};

/**
 * Manages 3D Mystery Boxes, Oil Slicks, EMP Shockwaves, and Ghost Car playback.
 */
export class RaceExtrasManager {
  constructor(scene, trackData) {
    this.scene = scene;
    this.trackData = trackData;
    this.boxes = [];
    this.oilSlicks = [];
    this.shockwaves = [];
    this.rainSystem = null;

    this.spawnMysteryBoxes();
  }

  spawnMysteryBoxes() {
    const { samples, sampleCount } = this.trackData;
    const boxGeo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      metalness: 0.4,
      roughness: 0.25,
    });

    const indices = [
      Math.floor(sampleCount * 0.22),
      Math.floor(sampleCount * 0.46),
      Math.floor(sampleCount * 0.72),
      Math.floor(sampleCount * 0.91),
    ];

    for (const idx of indices) {
      const s = samples[idx];
      for (const lat of [-5.5, 5.5]) {
        const mesh = new THREE.Mesh(boxGeo, boxMat);
        const pos = s.point.clone().addScaledVector(s.right, lat);
        mesh.position.set(pos.x, 1.15, pos.z);
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.boxes.push({ mesh, position: pos, active: true, respawnTimer: 0 });
      }
    }
  }

  spawnOilSlick(pos) {
    const geo = new THREE.CircleGeometry(2.2, 16);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x090d16,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.06, pos.z);
    this.scene.add(mesh);
    this.oilSlicks.push({ mesh, mat, position: pos.clone(), life: 14 });
  }

  spawnShockwave(pos) {
    const geo = new THREE.RingGeometry(1.2, 2.2, 28);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.35, pos.z);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, mat, life: 0.65, maxLife: 0.65 });
  }

  setRainEnabled(enabled) {
    if (enabled && !this.rainSystem) {
      const count = 900;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 140;
        positions[i * 3 + 1] = Math.random() * 45;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xbae6fd,
        size: 0.35,
        transparent: true,
        opacity: 0.65,
      });
      this.rainSystem = new THREE.Points(geo, mat);
      this.scene.add(this.rainSystem);
    } else if (!enabled && this.rainSystem) {
      this.scene.remove(this.rainSystem);
      this.rainSystem.geometry.dispose();
      this.rainSystem.material.dispose();
      this.rainSystem = null;
    }
  }

  update(dt, timeSec, racers, playerPos, onBoxPickup, onOilHit) {
    // Animate & check mystery boxes
    for (const b of this.boxes) {
      if (!b.active) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          b.active = true;
          b.mesh.visible = true;
        }
        continue;
      }
      b.mesh.rotation.y += dt * 2.2;
      b.mesh.rotation.x = Math.sin(timeSec * 2) * 0.25;
      b.mesh.position.y = 1.15 + Math.sin(timeSec * 3.2) * 0.22;

      for (const r of racers) {
        if (r.isRemote || r.powerup) continue;
        const dx = r.position.x - b.position.x;
        const dz = r.position.z - b.position.z;
        if (dx * dx + dz * dz < 6.5) {
          b.active = false;
          b.mesh.visible = false;
          b.respawnTimer = 8;
          const type = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
          r.powerup = type;
          if (r.isPlayer && onBoxPickup) onBoxPickup(type);
          break;
        }
      }
    }

    // Oil slicks
    for (let i = this.oilSlicks.length - 1; i >= 0; i--) {
      const oil = this.oilSlicks[i];
      oil.life -= dt;
      if (oil.life <= 0) {
        this.scene.remove(oil.mesh);
        oil.mat.dispose();
        this.oilSlicks.splice(i, 1);
        continue;
      }
      if (oil.life < 2) oil.mat.opacity = (oil.life / 2) * 0.85;

      for (const r of racers) {
        if (r.isRemote || r.shieldTimer > 0) continue;
        const dx = r.position.x - oil.position.x;
        const dz = r.position.z - oil.position.z;
        if (dx * dx + dz * dz < 5.5) {
          r.velocity.multiplyScalar(0.55);
          r.heading += (Math.random() > 0.5 ? 1 : -1) * 0.45;
          this.scene.remove(oil.mesh);
          oil.mat.dispose();
          this.oilSlicks.splice(i, 1);
          if (r.isPlayer && onOilHit) onOilHit();
          break;
        }
      }
    }

    // Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.scene.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      sw.mesh.scale.setScalar(1 + p * 14);
      sw.mat.opacity = (1 - p) * 0.9;
    }

    // Rain animation centered around player
    if (this.rainSystem && playerPos) {
      this.rainSystem.position.set(playerPos.x, 0, playerPos.z);
      const posAttr = this.rainSystem.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - dt * 42;
        if (y < 0) y = 45;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }
  }

  dispose() {
    this.setRainEnabled(false);
    for (const b of this.boxes) this.scene.remove(b.mesh);
    for (const o of this.oilSlicks) this.scene.remove(o.mesh);
    for (const s of this.shockwaves) this.scene.remove(s.mesh);
    this.boxes = [];
    this.oilSlicks = [];
    this.shockwaves = [];
  }
}

/**
 * Records and replays a translucent Ghost Car for Time Trial mode.
 */
export class GhostCar {
  constructor(scene) {
    this.scene = scene;
    this.recording = [];
    this.bestLap = [];
    this.recordTimer = 0;

    const geo = new THREE.BoxGeometry(2.0, 0.75, 4.3);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.32,
      wireframe: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.visible = false;
    this.scene.add(this.mesh);
  }

  resetRecording() {
    this.recording = [];
    this.recordTimer = 0;
  }

  commitBestLap() {
    if (this.recording.length > 10) {
      this.bestLap = [...this.recording];
    }
    this.resetRecording();
  }

  record(dt, pos, heading) {
    this.recordTimer += dt;
    if (this.recordTimer >= 0.05) {
      this.recordTimer = 0;
      this.recording.push({ x: pos.x, z: pos.z, heading });
    }
  }

  updatePlayback(lapElapsed) {
    if (this.bestLap.length < 2) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    const exactIdx = lapElapsed / 0.05;
    const i0 = Math.min(this.bestLap.length - 1, Math.floor(exactIdx));
    const i1 = Math.min(this.bestLap.length - 1, i0 + 1);
    const alpha = exactIdx - i0;
    const a = this.bestLap[i0];
    const b = this.bestLap[i1];

    this.mesh.position.set(
      a.x + (b.x - a.x) * alpha,
      0.45,
      a.z + (b.z - a.z) * alpha
    );
    this.mesh.rotation.y = a.heading + (b.heading - a.heading) * alpha;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * 3D Golden Crown for Crown Tag mode (floats on track or above the current holder).
 */
export class CrownObject {
  constructor(scene, trackData) {
    this.scene = scene;
    this.trackData = trackData;
    this.holderId = null;
    this.stealCooldown = 0;

    const group = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      metalness: 0.7,
      roughness: 0.2,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.52, 0.45, 8), goldMat);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    gem.position.y = 0.4;
    group.add(base, gem);

    this.mesh = group;
    this.mesh.visible = false;
    this.scene.add(this.mesh);

    const spawnSample = trackData.samples[Math.floor(trackData.sampleCount * 0.06)];
    this.spawnPos = spawnSample.point.clone();
  }

  reset(visible) {
    this.holderId = null;
    this.stealCooldown = 0;
    this.mesh.visible = visible;
    this.mesh.position.set(this.spawnPos.x, 1.5, this.spawnPos.z);
  }

  update(dt, timeSec, racers) {
    if (!this.mesh.visible) return;
    if (this.stealCooldown > 0) this.stealCooldown -= dt;
    this.mesh.rotation.y += dt * 2.6;

    const holder = this.holderId ? racers.find((r) => r.id === this.holderId && !r.eliminated) : null;
    if (holder) {
      this.mesh.position.set(holder.position.x, 2.25 + Math.sin(timeSec * 4) * 0.18, holder.position.z);
    } else {
      this.holderId = null;
      this.mesh.position.set(this.spawnPos.x, 1.45 + Math.sin(timeSec * 3.5) * 0.25, this.spawnPos.z);
    }
  }
}
