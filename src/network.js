import * as THREE from 'three';
import { createCarMesh, createBikeMesh } from './car.js';

/**
 * WebSocket client for room creation, joining, lobby sync, and race state relay.
 */
export class NetworkClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.ws = null;
    this.playerId = null;
    this.connected = false;
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return Promise.resolve();
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const primaryUrl = `${protocol}//${window.location.host}/ws`;
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.');

    return this._tryConnect(primaryUrl, 8000).catch((err) => {
      if (isLocal && window.location.port !== '3001') {
        const fallbackUrl = `${protocol}//${host}:3001/ws`;
        return this._tryConnect(fallbackUrl, 4000);
      }
      throw err;
    });
  }

  _tryConnect(url, timeoutMs) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch {}
          reject(new Error('Connection timeout'));
        }
      }, timeoutMs);

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.ws = ws;
        this.connected = true;
        resolve();
      };

      ws.onerror = (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.connected = false;
          reject(err);
        }
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.connected = false;
          if (this.handlers.onDisconnect) this.handlers.onDisconnect();
        }
      };

      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'connected') {
          this.playerId = msg.playerId;
        } else if (msg.type === 'room_joined') {
          this.playerId = msg.playerId;
          this.handlers.onRoomJoined?.(msg.room, msg.playerId);
        } else if (msg.type === 'room_state') {
          this.handlers.onRoomState?.(msg.room);
        } else if (msg.type === 'race_start') {
          this.handlers.onRaceStart?.(msg.room);
        } else if (msg.type === 'back_to_lobby') {
          this.handlers.onBackToLobby?.(msg.room);
        } else if (msg.type === 'player_state') {
          this.handlers.onPlayerState?.(msg.id, msg.state);
        } else if (msg.type === 'chat') {
          this.handlers.onChat?.(msg);
        } else if (msg.type === 'powerup_event') {
          this.handlers.onPowerupEvent?.(msg.id, msg.event);
        } else if (msg.type === 'mode_event') {
          this.handlers.onModeEvent?.(msg.id, msg.event);
        } else if (msg.type === 'arena_event') {
          this.handlers.onArenaEvent?.(msg.id, msg.event);
        } else if (msg.type === 'error') {
          this.handlers.onError?.(msg.message);
        }
      };
    });
  }

  send(type, payload = {}) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, ...payload }));
    }
  }

  createRoom(name, color, trackId, carClass, weather, fillAi, accent, helmet, gameType = 'f1') {
    this.send('create_room', { name, color, trackId, carClass, weather, fillAi, accent, helmet, gameType });
  }

  joinRoom(code, name, color, carClass, accent, helmet) {
    this.send('join_room', { code, name, color, carClass, accent, helmet });
  }

  updatePlayer(name, color) {
    this.send('update_player', { name, color });
  }

  updateTrack(trackId) {
    this.send('update_track', { trackId });
  }

  updateRoomOptions(options) {
    this.send('update_room_options', options);
  }

  sendChat(text) {
    this.send('chat', { text });
  }

  sendPowerupEvent(event) {
    this.send('powerup_event', { event });
  }

  sendModeEvent(event) {
    this.send('mode_event', { event });
  }

  sendArenaEvent(event) {
    this.send('arena_event', { event });
  }

  startRace() {
    this.send('start_race');
  }

  returnToLobby() {
    this.send('return_lobby');
  }

  leaveRoom() {
    this.send('leave_room');
  }

  sendState(state) {
    this.send('state', { state });
  }
}

/**
 * Smoothly interpolated 3D representation of a remote multiplayer car.
 */
export class RemoteRacer {
  constructor({ id, name, color, accent = '#f8fafc', helmet = '#facc15', vehicleType = 'f1', trackData, startIndex, lateralOffset }) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.isPlayer = false;
    this.isRemote = true;
    this.trackData = trackData;

    this.visual = vehicleType === 'bike'
      ? createBikeMesh(color, accent, helmet)
      : createCarMesh(color, accent, helmet);
    this.mesh = this.visual.mesh;

    // Floating name badge above car
    const label = createNameSprite(name, color);
    label.position.set(0, 2.55, 0);
    this.mesh.add(label);

    const s = trackData.samples[startIndex % trackData.samples.length];
    this.position = s.point.clone().addScaledVector(s.right, lateralOffset);
    this.position.y = 0;
    this.heading = Math.atan2(s.tangent.x, s.tangent.z);
    this.velocity = new THREE.Vector3();

    this.targetPos = this.position.clone();
    this.targetHeading = this.heading;
    this.speed = 0;
    this.steerAngle = 0;
    this.isBoosting = false;
    this.isDrifting = false;
    this.isBraking = false;

    this.lap = 1;
    this.trackIndex = startIndex;
    this.totalProgress = 0;
    this.finished = false;
    this.finishTime = 0;
    this.score = 0;
    this.eliminated = false;
    this.hasCrown = false;

    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.heading;
  }

  applyNetworkState(st) {
    this.targetPos.set(st.x, 0, st.z);
    this.targetHeading = st.heading;
    this.speed = st.speed || 0;
    this.steerAngle = st.steerAngle || 0;
    this.isBoosting = Boolean(st.isBoosting);
    this.isDrifting = Boolean(st.isDrifting);
    this.isBraking = Boolean(st.isBraking);
    this.lap = st.lap || 1;
    this.trackIndex = st.trackIndex || 0;
    this.totalProgress = st.totalProgress || 0;
    this.finished = Boolean(st.finished);
    this.finishTime = st.finishTime || 0;
    this.score = st.score || 0;
    this.eliminated = Boolean(st.eliminated);
    this.hasCrown = Boolean(st.hasCrown);
    this.mesh.visible = !this.eliminated;
  }

  update(dt) {
    const t = 1 - Math.exp(-14 * dt);
    this.position.lerp(this.targetPos, t);

    let diff = this.targetHeading - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.heading += diff * t;

    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.velocity.copy(forward).multiplyScalar(this.speed);

    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.heading;

    const wheelSpin = this.speed * dt * 2.4;
    for (const w of this.visual.wheels) {
      w.rotation.x += wheelSpin;
    }
    for (const p of this.visual.frontWheelPivots) {
      p.rotation.y = this.steerAngle * 0.7;
    }
    this.visual.brakeLightMat.emissiveIntensity = this.isBraking ? 3.2 : 0.6;
    for (const f of this.visual.flames) {
      f.visible = this.isBoosting;
      if (this.isBoosting) {
        f.scale.set(1, 1, 0.8 + Math.random() * 0.6);
      }
    }
  }
}

function createNameSprite(name, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.beginPath();
  ctx.roundRect(16, 10, 224, 44, 12);
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.8, 0.95, 1);
  return sprite;
}
