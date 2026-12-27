import * as THREE from 'three';

/**
 * Lightweight 3D particle pool for drift tire smoke, drift sparks, and nitro flames.
 */
export class ParticleSystem {
  constructor(scene) {
    this.particles = [];
    this.geo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    this.scene = scene;
  }

  emit(pos, vel, colorHex, life = 0.45, scale = 1.0) {
    if (this.particles.length > 220) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.82,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);

    this.particles.push({
      mesh,
      mat,
      vel: vel.clone(),
      life,
      maxLife: life,
      startScale: scale,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.y += 1.6 * dt;
      const ratio = p.life / p.maxLife;
      p.mat.opacity = ratio * 0.78;
      p.mesh.scale.setScalar(p.startScale * (1 + (1 - ratio) * 1.4));
    }
  }

  emitFireworks(origin) {
    const colors = [0xef4444, 0xfacc15, 0x38bdf8, 0x10b981, 0xa855f7, 0xf97316];
    for (let i = 0; i < 45; i++) {
      const color = colors[i % colors.length];
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 24,
        10 + Math.random() * 18,
        (Math.random() - 0.5) * 24
      );
      const pos = origin.clone().add(new THREE.Vector3(0, 3, 0));
      this.emit(pos, vel, color, 1.4 + Math.random() * 0.6, 1.25);
    }
  }
}

/**
 * Persistent fading tire skid marks laid down on the asphalt during drifts.
 */
export class SkidMarkSystem {
  constructor(scene, maxMarks = 260) {
    this.scene = scene;
    this.maxMarks = maxMarks;
    this.marks = [];
    this.geo = new THREE.PlaneGeometry(0.42, 1.35);
    this.geo.rotateX(-Math.PI / 2);
  }

  addMark(pos, heading) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x090d16,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.position.set(pos.x, 0.05, pos.z);
    mesh.rotation.y = heading;
    this.scene.add(mesh);
    this.marks.push({ mesh, mat, life: 7.5 });

    if (this.marks.length > this.maxMarks) {
      const oldest = this.marks.shift();
      this.scene.remove(oldest.mesh);
      oldest.mat.dispose();
    }
  }

  update(dt) {
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.life -= dt;
      if (m.life <= 0) {
        this.scene.remove(m.mesh);
        m.mat.dispose();
        this.marks.splice(i, 1);
      } else if (m.life < 2.0) {
        m.mat.opacity = (m.life / 2.0) * 0.55;
      }
    }
  }
}
