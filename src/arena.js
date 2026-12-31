import * as THREE from 'three';

export const ARENA_HALF = 62;

/**
 * Builds an enclosed 3D Battle & Hide-and-Seek Arena with cover obstacles.
 */
export function buildArenaScene(scene, isHideSeek = false) {
  const group = new THREE.Group();
  const obstacles = [];

  // Floor texture
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = isHideSeek ? '#1e3a2f' : '#111827';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = isHideSeek ? 'rgba(110, 231, 183, 0.16)' : 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 256, 256);
  const floorTex = new THREE.CanvasTexture(canvas);
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(24, 24);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Outer perimeter walls
  const wallMat = new THREE.MeshStandardMaterial({
    color: isHideSeek ? 0x334155 : 0x1e293b,
    roughness: 0.6,
    metalness: 0.2,
  });
  const wallThick = 2;
  const wallH = 6.5;
  const walls = [
    [0, -ARENA_HALF - 1, ARENA_HALF * 2 + 4, wallThick],
    [0, ARENA_HALF + 1, ARENA_HALF * 2 + 4, wallThick],
    [-ARENA_HALF - 1, 0, wallThick, ARENA_HALF * 2 + 4],
    [ARENA_HALF + 1, 0, wallThick, ARENA_HALF * 2 + 4],
  ];
  for (const [wx, wz, ww, wd] of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(ww, wallH, wd), wallMat);
    m.position.set(wx, wallH / 2, wz);
    m.receiveShadow = true;
    group.add(m);
  }

  // Symmetrical cover blocks, crates & buildings
  const blockDefs = [
    [0, 0, 10, 5.5, 10, 0x0ea5e9],
    [-22, -22, 12, 4.5, 4, 0x475569],
    [22, -22, 12, 4.5, 4, 0x475569],
    [-22, 22, 12, 4.5, 4, 0x475569],
    [22, 22, 12, 4.5, 4, 0x475569],
    [-36, 0, 5, 5, 14, 0x6366f1],
    [36, 0, 5, 5, 14, 0x6366f1],
    [0, -36, 14, 5, 5, 0x6366f1],
    [0, 36, 14, 5, 5, 0x6366f1],
    [-44, -40, 8, 4, 8, 0xf59e0b],
    [44, -40, 8, 4, 8, 0xf59e0b],
    [-44, 40, 8, 4, 8, 0xf59e0b],
    [44, 40, 8, 4, 8, 0xf59e0b],
    [-16, 0, 4, 3.2, 4, 0x10b981],
    [16, 0, 4, 3.2, 4, 0x10b981],
  ];

  for (const [x, z, w, h, d, col] of blockDefs) {
    const mat = new THREE.MeshStandardMaterial({
      color: isHideSeek ? 0x334155 : 0x1e293b,
      emissive: col,
      emissiveIntensity: isHideSeek ? 0.08 : 0.22,
      roughness: 0.55,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    obstacles.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  }

  scene.add(group);
  return { group, obstacles };
}

/**
 * Stylized 3D Runner/Shooter character with visor, blaster, and optional Seeker aura.
 */
export function createArenaAvatar(colorHex = '#ef4444', name = 'Player', isSeeker = false) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.3 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: isSeeker ? 0xef4444 : 0x38bdf8,
    emissive: isSeeker ? 0xef4444 : 0x38bdf8,
    emissiveIntensity: 0.8,
  });

  // Legs/base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.9, 10), darkMat);
  base.position.y = 0.45;
  base.castShadow = true;

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.05, 0.75), bodyMat);
  torso.position.y = 1.4;
  torso.castShadow = true;

  // Head + Visor
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, 0.75), bodyMat);
  head.position.y = 2.3;
  head.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.14), visorMat);
  visor.position.set(0, 2.34, 0.36);

  // Blaster cannon on right arm
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 1.15), darkMat);
  gun.position.set(0.68, 1.42, 0.45);

  // Seeker glowing ring
  const seekerRing = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.35, 24),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
  );
  seekerRing.rotation.x = -Math.PI / 2;
  seekerRing.position.y = 0.08;
  seekerRing.visible = isSeeker;

  root.add(base, torso, head, visor, gun, seekerRing);

  // Name sprite
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.beginPath();
  ctx.roundRect(16, 10, 224, 44, 12);
  ctx.fill();
  ctx.strokeStyle = isSeeker ? '#ef4444' : colorHex;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 33);

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false })
  );
  sprite.position.set(0, 3.25, 0);
  sprite.scale.set(3.4, 0.85, 1);
  root.add(sprite);

  return { mesh: root, visorMat, seekerRing };
}

export function resolveArenaMovement(pos, radius, obstacles) {
  const limit = ARENA_HALF - radius;
  pos.x = Math.max(-limit, Math.min(limit, pos.x));
  pos.z = Math.max(-limit, Math.min(limit, pos.z));

  for (const ob of obstacles) {
    const closestX = Math.max(ob.minX, Math.min(pos.x, ob.maxX));
    const closestZ = Math.max(ob.minZ, Math.min(pos.z, ob.maxZ));
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const push = radius - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
    }
  }
}

export function pointHitsObstacle(x, z, obstacles) {
  if (Math.abs(x) >= ARENA_HALF || Math.abs(z) >= ARENA_HALF) return true;
  for (const ob of obstacles) {
    if (x >= ob.minX && x <= ob.maxX && z >= ob.minZ && z <= ob.maxZ) return true;
  }
  return false;
}
