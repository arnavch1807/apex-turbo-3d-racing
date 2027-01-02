import * as THREE from 'three';
import { createTrackData, buildTrackScene } from './track.js';
import { Racer, computeAIInput, F1_DRIVERS } from './car.js';
import { SoundEngine } from './audio.js';
import { HUDController, formatTime } from './hud.js';
import { ParticleSystem, SkidMarkSystem } from './particles.js';
import { NetworkClient, RemoteRacer } from './network.js';
import { RaceExtrasManager, GhostCar, CrownObject, POWERUP_LABELS } from './extras.js';
import { buildArenaScene, createArenaAvatar, resolveArenaMovement, pointHitsObstacle, ARENA_HALF } from './arena.js';

const TOTAL_LAPS = 3;

const AI_ROSTER = [
  { id: 'ai-1', name: 'Vortex', color: '#3b82f6', aiSkill: 0.98, carClass: 'speedster' },
  { id: 'ai-2', name: 'Apex-R', color: '#f59e0b', aiSkill: 0.94, carClass: 'drift' },
  { id: 'ai-3', name: 'Specter', color: '#a855f7', aiSkill: 0.90, carClass: 'hyper' },
];

class RacingGame {
  constructor() {
    this.container = document.getElementById('game-container');
    this.state = 'menu'; // menu | lobby | countdown | racing | paused | finished
    this.gameMode = 'solo'; // solo | timetrial | multi
    this.gameType = 'f1'; // f1 | bike | shooter | hideseek
    this.raceType = 'race'; // race | elimination | crown | drift
    this.selectedDriver = F1_DRIVERS[0];
    this.playerColor = this.selectedDriver.color;
    this.playerClass = this.selectedDriver.carClass;
    this.selectedTrackId = 'grand_prix';
    this.weather = 'clear';
    this.cameraMode = 0;

    this.isMultiplayer = false;
    this.room = null;
    this.remoteRacers = new Map();
    this.netSyncAccum = 0;

    this.keys = new Set();
    this.touch = { left: false, right: false, gas: false, brake: false, nitro: false };
    this.touchEnabled = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

    this.raceElapsed = 0;
    this.countdownTimer = 0;
    this.lastCountdownDigit = null;
    this.lastGear = 1;
    this.speedTrapTriggered = false;

    this.initThree();

    this.sound = new SoundEngine();
    this.particles = new ParticleSystem(this.scene);
    this.skidMarks = new SkidMarkSystem(this.scene);
    this.ghostCar = new GhostCar(this.scene);
    this.crown = null;
    this.extras = null;
    this.koTimer = 25;
    this.modeDuration = 90;

    this.trackGroup = null;
    this.arenaGroup = null;
    this.arenaObstacles = [];
    this.arenaActors = [];
    this.projectiles = [];
    this.fireCooldown = 0;
    this.crowdMembers = [];
    this.startLights = [];
    this.racers = [];
    this.player = null;
    this.camShake = 0;

    this.initNetwork();
    this.loadTrack(this.selectedTrackId);
    this.bindUI();
    this.bindInput();
    this.bindTouchControls();

    this.clock = new THREE.Clock();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initThree() {
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.8, 1600);
    this.camPos = new THREE.Vector3(0, 6, -12);
    this.camLook = new THREE.Vector3(0, 1, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x2d5a27, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.sunLight.position.set(140, 210, 90);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 550;
    const d = 260;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  initNetwork() {
    this.net = new NetworkClient({
      onRoomJoined: (room) => {
        this.isMultiplayer = true;
        this.room = room;
        this.state = 'lobby';
        document.getElementById('start-screen').classList.add('hidden');
        document.getElementById('lobby-screen').classList.remove('hidden');
        document.getElementById('lobby-chat-log').innerHTML = '';
        this.renderLobby(room);
      },
      onRoomState: (room) => {
        this.room = room;
        if (room.trackId !== this.selectedTrackId) {
          this.loadTrack(room.trackId);
        }
        if (room.weather && room.weather !== this.weather) {
          this.setWeather(room.weather);
        }
        if (room.gameMode) {
          this.raceType = room.gameMode;
        }
        if (room.gameType) {
          this.gameType = room.gameType;
        }
        this.renderLobby(room);
      },
      onRaceStart: (room) => {
        this.room = room;
        this.raceType = room.gameMode || 'race';
        this.gameType = room.gameType || 'f1';
        this.sound.init();
        document.getElementById('lobby-screen').classList.add('hidden');
        document.getElementById('finish-screen').classList.add('hidden');
        document.getElementById('pause-screen').classList.add('hidden');
        if (room.trackId !== this.selectedTrackId) {
          this.loadTrack(room.trackId);
        }
        this.setWeather(room.weather || 'clear');
        this.beginRace();
      },
      onBackToLobby: (room) => {
        this.room = room;
        this.state = 'lobby';
        this.hud.showHUD(false);
        this.hud.showCountdown(null);
        document.getElementById('finish-screen').classList.add('hidden');
        document.getElementById('pause-screen').classList.add('hidden');
        document.getElementById('lobby-screen').classList.remove('hidden');
        this.sound.updateEngine(0, false, false, false, false, false);
        this.renderLobby(room);
      },
      onPlayerState: (id, st) => {
        if (this.gameType === 'shooter' || this.gameType === 'hideseek') {
          const actor = this.arenaActors.find((a) => a.id === id);
          if (actor) {
            actor.targetPos.set(st.x, 0, st.z);
            actor.targetHeading = st.heading;
            actor.hp = st.hp ?? actor.hp;
            actor.kills = st.kills ?? actor.kills;
            actor.caught = Boolean(st.caught);
            actor.mesh.visible = !actor.caught && actor.hp > 0;
          }
        } else {
          const remote = this.remoteRacers.get(id);
          if (remote) remote.applyNetworkState(st);
        }
      },
      onChat: ({ name, text }) => {
        const log = document.getElementById('lobby-chat-log');
        const line = document.createElement('div');
        line.innerHTML = `<strong>${name}:</strong> ${text}`;
        log.appendChild(line);
        log.scrollTop = log.scrollHeight;
      },
      onPowerupEvent: (id, ev) => {
        if (!this.extras) return;
        if (ev.kind === 'OIL') {
          this.extras.spawnOilSlick(new THREE.Vector3(ev.x, 0, ev.z));
        } else if (ev.kind === 'EMP') {
          const origin = new THREE.Vector3(ev.x, 0, ev.z);
          this.extras.spawnShockwave(origin);
          if (this.player && this.player.shieldTimer <= 0 && this.player.position.distanceTo(origin) < 22) {
            this.player.empSlowTimer = 2.5;
            this.hud.flashLapBanner('EMP HIT!');
            this.camShake = 0.4;
          }
        }
      },
      onModeEvent: (id, ev) => {
        if (ev.kind === 'crown_holder' && this.crown) {
          this.crown.holderId = ev.holderId;
          this.crown.stealCooldown = 1.2;
          if (ev.holderId === this.player?.id) {
            this.hud.flashLapBanner('YOU GOT CROWN!');
            this.sound.playLapChime();
          }
        } else if (ev.kind === 'eliminate') {
          const target = this.racers.find((r) => r.id === ev.targetId);
          if (target && !target.eliminated) {
            target.eliminated = true;
            target.mesh.visible = false;
            this.particles.emitFireworks(target.position);
            if (target === this.player) {
              this.hud.flashLapBanner('ELIMINATED!');
              this.finishRace();
            } else {
              this.hud.flashLapBanner(`${target.name} KO!`);
            }
          }
        }
      },
      onArenaEvent: (id, ev) => {
        if (ev.kind === 'shoot') {
          this.spawnProjectile(ev.x, ev.z, ev.heading, id, ev.color || '#38bdf8');
        } else if (ev.kind === 'hit' && ev.targetId === this.player?.id) {
          const me = this.arenaActors.find((a) => a.isPlayer);
          if (me && me.respawnTimer <= 0) {
            me.hp -= ev.dmg || 25;
            this.camShake = 0.35;
            this.sound.playCollision();
            if (me.hp <= 0) {
              me.hp = 0;
              me.respawnTimer = 2.0;
              this.hud.flashLapBanner('ELIMINATED!');
              this.net.sendArenaEvent({ kind: 'kill_credit', killerId: id });
            }
          }
        } else if (ev.kind === 'kill_credit' && ev.killerId === this.player?.id) {
          const me = this.arenaActors.find((a) => a.isPlayer);
          if (me) me.kills += 1;
        } else if (ev.kind === 'caught') {
          const target = this.arenaActors.find((a) => a.id === ev.targetId);
          if (target && !target.caught) {
            target.caught = true;
            target.mesh.visible = false;
            this.particles.emitFireworks(target.position);
            if (target.isPlayer) this.hud.flashLapBanner('CAUGHT!');
          }
        }
      },
      onError: (message) => {
        const errEl = document.getElementById('mp-error');
        errEl.textContent = message;
        errEl.classList.remove('hidden');
      },
      onDisconnect: () => {
        if (this.isMultiplayer && this.state === 'lobby') {
          const errEl = document.getElementById('mp-error');
          errEl.textContent = 'Disconnected from multiplayer server.';
          errEl.classList.remove('hidden');
        }
      },
    });
  }

  renderLobby(room) {
    const isHost = room.hostId === this.net.playerId;
    document.getElementById('lobby-code').textContent = room.code;
    document.getElementById('lobby-track-note').textContent = isHost ? '(You select)' : '(Host selects)';
    document.getElementById('lobby-mode-note').textContent = isHost ? '(You select)' : '(Host selects)';
    document.getElementById('lobby-gametype-note').textContent = isHost ? '(You select)' : '(Host selects)';

    const gType = room.gameType || 'f1';
    document.querySelectorAll('#lobby-game-selector .track-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gametype === gType);
      btn.disabled = !isHost;
      btn.style.opacity = isHost ? '1' : '0.7';
    });
    document.getElementById('lobby-racing-only').classList.toggle('hidden', gType === 'shooter' || gType === 'hideseek');

    document.querySelectorAll('#lobby-mode-selector .track-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gamemode === (room.gameMode || 'race'));
      btn.disabled = !isHost;
      btn.style.opacity = isHost ? '1' : '0.7';
    });

    const trackBtns = document.querySelectorAll('#lobby-track-selector .track-btn');
    trackBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.track === room.trackId);
      btn.disabled = !isHost;
      btn.style.opacity = isHost ? '1' : '0.7';
    });

    const fillAiCb = document.getElementById('lobby-fill-ai');
    fillAiCb.checked = room.fillAi !== false;
    fillAiCb.disabled = !isHost;

    const weatherBtn = document.getElementById('lobby-weather-btn');
    weatherBtn.textContent = room.weather === 'rain' ? '🌧 Rain' : '☀ Clear';
    weatherBtn.disabled = !isHost;

    const playersList = document.getElementById('lobby-players');
    playersList.innerHTML = '';
    for (const p of room.players) {
      const row = document.createElement('div');
      row.className = 'lobby-player-row';
      const isMe = p.id === this.net.playerId;
      const isRoomHost = p.id === room.hostId;
      row.innerHTML = `
        <div class="lobby-player-left">
          <span class="color-dot" style="background:${p.color}"></span>
          <span>${p.name}${isMe ? ' (You)' : ''}</span>
        </div>
        ${isRoomHost ? '<span class="host-tag">HOST</span>' : ''}
      `;
      playersList.appendChild(row);
    }

    document.getElementById('lobby-start-btn').classList.toggle('hidden', !isHost);
    document.getElementById('lobby-wait-msg').classList.toggle('hidden', isHost);
  }

  setWeather(weather) {
    this.weather = weather;
    if (this.extras) {
      this.extras.setRainEnabled(weather === 'rain');
    }
    if (this.trackData) {
      const { preset } = this.trackData;
      this.sunLight.intensity = weather === 'rain' ? preset.sunIntensity * 0.55 : preset.sunIntensity;
    }
  }

  loadTrack(trackId) {
    this.selectedTrackId = trackId;
    if (this.trackGroup) this.scene.remove(this.trackGroup);
    if (this.extras) this.extras.dispose();
    if (this.crown) this.scene.remove(this.crown.mesh);

    this.trackData = createTrackData(trackId);
    const { preset } = this.trackData;

    this.scene.background = new THREE.Color(preset.skyColor);
    this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.sunLight.color.setHex(preset.sunColor);

    const built = buildTrackScene(this.scene, this.trackData);
    this.trackGroup = built.group;
    this.crowdMembers = built.crowdMembers;
    this.startLights = built.startLights || [];

    this.extras = new RaceExtrasManager(this.scene, this.trackData);
    this.crown = new CrownObject(this.scene, this.trackData);
    this.setWeather(this.weather);

    this.hud = new HUDController(this.trackData);
    this.setupRacers();
  }

  getGridSlot(slotIndex) {
    const n = this.trackData.sampleCount;
    const row = Math.floor(slotIndex / 2);
    const col = slotIndex % 2;
    return {
      idx: (n - 6 - row * 6) % n,
      lat: col === 0 ? -4.4 : 4.4,
    };
  }

  setupRacers() {
    for (const r of this.racers) {
      this.scene.remove(r.mesh);
    }
    this.racers = [];
    this.remoteRacers.clear();

    const aiDrivers = F1_DRIVERS.filter((d) => d.id !== this.selectedDriver.id);
    const vType = this.gameType === 'bike' ? 'bike' : 'f1';

    if (this.isMultiplayer && this.room) {
      const myInfo = this.room.players.find((p) => p.id === this.net.playerId) || {
        id: this.net.playerId,
        name: this.selectedDriver.name,
        color: this.selectedDriver.color,
        accent: this.selectedDriver.accent,
        helmet: this.selectedDriver.helmet,
        carClass: this.selectedDriver.carClass,
        slot: 0,
      };
      const mySlot = this.getGridSlot(myInfo.slot);

      this.player = new Racer({
        id: myInfo.id,
        name: myInfo.name,
        color: myInfo.color,
        accent: myInfo.accent,
        helmet: myInfo.helmet,
        carClass: myInfo.carClass || this.playerClass,
        vehicleType: vType,
        isPlayer: true,
        trackData: this.trackData,
        startIndex: mySlot.idx,
        lateralOffset: mySlot.lat,
      });
      this.attachHeadlights(this.player);
      this.scene.add(this.player.mesh);
      this.racers.push(this.player);

      for (const p of this.room.players) {
        if (p.id === this.net.playerId) continue;
        const slot = this.getGridSlot(p.slot);
        const remote = new RemoteRacer({
          id: p.id,
          name: p.name,
          color: p.color,
          accent: p.accent,
          helmet: p.helmet,
          vehicleType: vType,
          trackData: this.trackData,
          startIndex: slot.idx,
          lateralOffset: slot.lat,
        });
        this.scene.add(remote.mesh);
        this.racers.push(remote);
        this.remoteRacers.set(p.id, remote);
      }

      if (this.room.fillAi) {
        const needed = Math.max(0, 4 - this.room.players.length);
        for (let i = 0; i < needed; i++) {
          const drv = aiDrivers[i % aiDrivers.length];
          const slot = this.getGridSlot(this.room.players.length + i);
          const bot = new Racer({
            id: `mp-ai-${i}`,
            name: `${drv.name} (AI)`,
            color: drv.color,
            accent: drv.accent,
            helmet: drv.helmet,
            carClass: drv.carClass,
            vehicleType: vType,
            isPlayer: false,
            trackData: this.trackData,
            startIndex: slot.idx,
            lateralOffset: slot.lat,
            aiSkill: 0.96 - i * 0.03,
          });
          this.scene.add(bot.mesh);
          this.racers.push(bot);
        }
      }
    } else if (this.gameMode === 'timetrial') {
      const slot = this.getGridSlot(0);
      this.player = new Racer({
        id: 'player',
        name: this.selectedDriver.name,
        color: this.selectedDriver.color,
        accent: this.selectedDriver.accent,
        helmet: this.selectedDriver.helmet,
        carClass: this.selectedDriver.carClass,
        vehicleType: vType,
        isPlayer: true,
        trackData: this.trackData,
        startIndex: slot.idx,
        lateralOffset: 0,
      });
      this.attachHeadlights(this.player);
      this.scene.add(this.player.mesh);
      this.racers.push(this.player);
    } else {
      const playerSlot = this.getGridSlot(3);
      this.player = new Racer({
        id: 'player',
        name: `${this.selectedDriver.name} (You)`,
        color: this.selectedDriver.color,
        accent: this.selectedDriver.accent,
        helmet: this.selectedDriver.helmet,
        carClass: this.selectedDriver.carClass,
        vehicleType: vType,
        isPlayer: true,
        trackData: this.trackData,
        startIndex: playerSlot.idx,
        lateralOffset: playerSlot.lat,
      });
      this.attachHeadlights(this.player);
      this.scene.add(this.player.mesh);
      this.racers.push(this.player);

      for (let i = 0; i < 3; i++) {
        const drv = aiDrivers[i];
        const slot = this.getGridSlot(i);
        const racer = new Racer({
          id: drv.id,
          name: drv.name,
          color: drv.color,
          accent: drv.accent,
          helmet: drv.helmet,
          carClass: drv.carClass,
          vehicleType: vType,
          isPlayer: false,
          trackData: this.trackData,
          startIndex: slot.idx,
          lateralOffset: slot.lat,
          aiSkill: 0.98 - i * 0.035,
        });
        this.scene.add(racer.mesh);
        this.racers.push(racer);
      }
    }

    this.snapCameraToPlayer();
  }

  snapCameraToPlayer() {
    const forward = new THREE.Vector3(Math.sin(this.player.heading), 0, Math.cos(this.player.heading));
    this.camPos.copy(this.player.position).addScaledVector(forward, -9).add(new THREE.Vector3(0, 4.2, 0));
    this.camLook.copy(this.player.position).addScaledVector(forward, 8);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  bindUI() {
    const homeScreen = document.getElementById('home-screen');
    const startScreen = document.getElementById('start-screen');
    const lobbyScreen = document.getElementById('lobby-screen');
    const pauseScreen = document.getElementById('pause-screen');
    const finishScreen = document.getElementById('finish-screen');
    const mpError = document.getElementById('mp-error');

    const tabSolo = document.getElementById('tab-solo');
    const tabTT = document.getElementById('tab-timetrial');
    const tabMulti = document.getElementById('tab-multi');
    const soloControls = document.getElementById('solo-controls');
    const multiControls = document.getElementById('multi-controls');
    const startBtn = document.getElementById('start-btn');

    const setModeTab = (mode) => {
      this.gameMode = mode;
      this.isMultiplayer = mode === 'multi';
      tabSolo.classList.toggle('active', mode === 'solo');
      tabTT.classList.toggle('active', mode === 'timetrial');
      tabMulti.classList.toggle('active', mode === 'multi');
      soloControls.classList.toggle('hidden', mode === 'multi');
      multiControls.classList.toggle('hidden', mode !== 'multi');
      startBtn.classList.toggle('hidden', mode === 'multi');
      startBtn.textContent = mode === 'timetrial' ? 'START TIME TRIAL' : 'START RACE';
      mpError.classList.add('hidden');
    };

    tabSolo.addEventListener('click', () => setModeTab('solo'));
    tabTT.addEventListener('click', () => setModeTab('timetrial'));
    tabMulti.addEventListener('click', () => setModeTab('multi'));

    const gameTitles = {
      f1: ['F1 RACING', '3-Lap Grand Prix • High-Speed Drift & Nitro Circuit'],
      bike: ['BIKE RACE', 'MotoGP Superbikes • Lean & Nitro Circuit'],
      shooter: ['ARENA SHOOTER', '3D Blaster Battle • First to 10 Kills Wins'],
      hideseek: ['HIDE & SEEK', '10s to Hide • Survive 80s Against the Seeker'],
    };

    // Homepage: Pick game -> open setup screen
    document.querySelectorAll('#home-game-selector .home-game-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.gameType = btn.dataset.gametype;
        const isArena = this.gameType === 'shooter' || this.gameType === 'hideseek';
        const [badgeText, subText] = gameTitles[this.gameType] || gameTitles.f1;
        document.getElementById('selected-game-badge').textContent = badgeText;
        document.getElementById('setup-subtitle').textContent = subText;
        document.getElementById('racing-only-options').classList.toggle('hidden', isArena);
        homeScreen.classList.add('hidden');
        startScreen.classList.remove('hidden');
        this.setupRacers();
      });
    });

    document.getElementById('back-to-home-btn').addEventListener('click', () => {
      startScreen.classList.add('hidden');
      homeScreen.classList.remove('hidden');
    });

    // Lobby Game Type selector (host only)
    document.querySelectorAll('#lobby-game-selector .track-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.room && this.room.hostId === this.net.playerId) {
          this.net.updateRoomOptions({ gameType: btn.dataset.gametype });
        }
      });
    });

    // Solo game mode selector
    document.querySelectorAll('#solo-mode-selector .track-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#solo-mode-selector .track-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.raceType = btn.dataset.gamemode;
      });
    });

    // Lobby game mode selector (host only)
    document.querySelectorAll('#lobby-mode-selector .track-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.room && this.room.hostId === this.net.playerId) {
          this.net.updateRoomOptions({ gameMode: btn.dataset.gamemode });
        }
      });
    });

    // Track selector
    document.querySelectorAll('#track-selector .track-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#track-selector .track-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.loadTrack(btn.dataset.track);
      });
    });

    // Weather selector
    document.querySelectorAll('#weather-selector .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#weather-selector .pill-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.setWeather(btn.dataset.weather);
      });
    });

    // F1 Driver selector
    document.querySelectorAll('#driver-selector .driver-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#driver-selector .driver-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const drv = F1_DRIVERS.find((d) => d.id === btn.dataset.driver) || F1_DRIVERS[0];
        this.selectedDriver = drv;
        this.playerColor = drv.color;
        this.playerClass = drv.carClass;
        if (this.player) {
          this.player.applyLivery(drv);
        }
      });
    });

    // Lobby controls
    document.querySelectorAll('#lobby-track-selector .track-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.room && this.room.hostId === this.net.playerId) {
          this.net.updateTrack(btn.dataset.track);
        }
      });
    });

    document.getElementById('lobby-fill-ai').addEventListener('change', (e) => {
      if (this.room && this.room.hostId === this.net.playerId) {
        this.net.updateRoomOptions({ fillAi: e.target.checked });
      }
    });

    document.getElementById('lobby-weather-btn').addEventListener('click', () => {
      if (this.room && this.room.hostId === this.net.playerId) {
        const nextWeather = this.room.weather === 'rain' ? 'clear' : 'rain';
        this.net.updateRoomOptions({ weather: nextWeather });
      }
    });

    document.querySelectorAll('.qc-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.net.sendChat(btn.dataset.msg);
      });
    });

    const getDriverName = () => document.getElementById('player-name-input').value.trim() || this.selectedDriver.name;

    const showConnectError = async () => {
      try {
        const res = await fetch('/health');
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          mpError.textContent = 'Server is online, but WebSocket (/ws) connection was blocked or failed.';
        } else {
          mpError.textContent = 'This host is serving static files only (no Node WebSocket server). Deploy as a Node Web Service (e.g. Render / Railway) with "npm start".';
        }
      } catch {
        mpError.textContent = 'Could not reach multiplayer server. Make sure the Node server is running.';
      }
      mpError.classList.remove('hidden');
    };

    document.getElementById('create-room-btn').addEventListener('click', async () => {
      mpError.classList.add('hidden');
      try {
        await this.net.connect();
        this.net.createRoom(
          getDriverName(),
          this.selectedDriver.color,
          this.selectedTrackId,
          this.selectedDriver.carClass,
          this.weather,
          true,
          this.selectedDriver.accent,
          this.selectedDriver.helmet,
          this.gameType
        );
      } catch {
        await showConnectError();
      }
    });

    document.getElementById('join-room-btn').addEventListener('click', async () => {
      mpError.classList.add('hidden');
      const code = document.getElementById('room-code-input').value.trim().toUpperCase();
      if (!code) {
        mpError.textContent = 'Please enter a room code.';
        mpError.classList.remove('hidden');
        return;
      }
      try {
        await this.net.connect();
        this.net.joinRoom(
          code,
          getDriverName(),
          this.selectedDriver.color,
          this.selectedDriver.carClass,
          this.selectedDriver.accent,
          this.selectedDriver.helmet
        );
      } catch {
        await showConnectError();
      }
    });

    document.getElementById('copy-code-btn').addEventListener('click', () => {
      if (this.room) {
        navigator.clipboard?.writeText(this.room.code);
        const btn = document.getElementById('copy-code-btn');
        btn.textContent = 'COPIED!';
        setTimeout(() => { btn.textContent = 'COPY'; }, 1400);
      }
    });

    document.getElementById('lobby-start-btn').addEventListener('click', () => this.net.startRace());

    document.getElementById('leave-room-btn').addEventListener('click', () => {
      this.net.leaveRoom();
      this.isMultiplayer = false;
      this.room = null;
      this.state = 'menu';
      lobbyScreen.classList.add('hidden');
      startScreen.classList.remove('hidden');
      this.setupRacers();
    });

    const startSoloRace = () => {
      this.isMultiplayer = false;
      this.sound.init();
      startScreen.classList.add('hidden');
      pauseScreen.classList.add('hidden');
      finishScreen.classList.add('hidden');
      this.beginRace();
    };

    startBtn.addEventListener('click', startSoloRace);
    document.getElementById('play-again-btn').addEventListener('click', () => {
      if (this.isMultiplayer && this.room) {
        if (this.room.hostId === this.net.playerId) {
          this.net.returnToLobby();
        } else {
          finishScreen.classList.add('hidden');
          lobbyScreen.classList.remove('hidden');
          this.state = 'lobby';
        }
      } else {
        startSoloRace();
      }
    });
    document.getElementById('restart-btn').addEventListener('click', startSoloRace);
    document.getElementById('resume-btn').addEventListener('click', () => this.togglePause());

    const goMenu = () => {
      if (this.isMultiplayer) {
        this.net.leaveRoom();
        this.isMultiplayer = false;
        this.room = null;
      }
      this.clearArena();
      if (this.trackGroup) this.trackGroup.visible = true;
      this.state = 'menu';
      this.hud.showHUD(false);
      this.hud.showCountdown(null);
      document.getElementById('touch-controls').classList.add('hidden');
      document.getElementById('mobile-pause-btn').classList.add('hidden');
      pauseScreen.classList.add('hidden');
      finishScreen.classList.add('hidden');
      lobbyScreen.classList.add('hidden');
      startScreen.classList.remove('hidden');
      this.sound.updateEngine(0, false, false, false, false, false);
      this.setupRacers();
    };

    document.getElementById('quit-btn').addEventListener('click', goMenu);
    document.getElementById('finish-menu-btn').addEventListener('click', goMenu);
  }

  bindInput() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);

      if (e.code === 'KeyC' && (this.state === 'racing' || this.state === 'countdown')) {
        this.cameraMode = (this.cameraMode + 1) % 3;
      }
      if (e.code === 'KeyE' && this.state === 'racing') {
        this.activatePlayerPowerup();
      }
      if (e.code === 'KeyT' && this.state === 'racing') {
        this.touchEnabled = !this.touchEnabled;
        document.getElementById('touch-controls').classList.toggle('hidden', !this.touchEnabled);
      }
      if (e.code === 'KeyM') {
        this.sound.toggleMute();
      }
      if ((e.code === 'Escape' || e.code === 'KeyP') && !this.isMultiplayer && (this.state === 'racing' || this.state === 'paused')) {
        this.togglePause();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  bindTouchControls() {
    // Unlock Web Audio on first tap anywhere (for mobile browsers)
    window.addEventListener('pointerdown', () => {
      if (this.sound && !this.sound.initialized) {
        this.sound.init();
      } else if (this.sound?.ctx?.state === 'suspended') {
        this.sound.ctx.resume();
      }
    }, { passive: true });

    document.getElementById('mobile-pause-btn')?.addEventListener('click', () => {
      this.togglePause();
    });

    const bindHold = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const down = (e) => { e.preventDefault(); this.touch[key] = true; };
      const up = (e) => { e.preventDefault(); this.touch[key] = false; };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('pointercancel', up);
    };
    bindHold('t-left', 'left');
    bindHold('t-right', 'right');
    bindHold('t-gas', 'gas');
    bindHold('t-brake', 'brake');
    bindHold('t-nitro', 'nitro');

    document.getElementById('t-powerup')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.state === 'racing') this.activatePlayerPowerup();
    });

    document.getElementById('t-fire')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.touch.fire = true;
    });
    document.getElementById('t-fire')?.addEventListener('pointerup', () => { this.touch.fire = false; });
    document.getElementById('t-fire')?.addEventListener('pointerleave', () => { this.touch.fire = false; });

    this.renderer.domElement.addEventListener('pointerdown', () => {
      if (this.state === 'racing' && this.gameType === 'shooter' && !this.touchEnabled) {
        this.touch.fire = true;
      }
    });
    window.addEventListener('pointerup', () => {
      if (!this.touchEnabled) this.touch.fire = false;
    });
  }

  activatePlayerPowerup() {
    const type = this.player?.powerup;
    if (!type) return;
    this.player.powerup = null;

    if (type === 'MEGA_NITRO') {
      this.player.nitro = 100;
      this.player.miniTurboTimer = 2.2;
      this.sound.playBoostPad();
      this.hud.flashLapBanner('MEGA NITRO!');
    } else if (type === 'SHIELD') {
      this.player.shieldTimer = 5.5;
      this.sound.playLapChime();
      this.hud.flashLapBanner('SHIELD ACTIVE!');
    } else if (type === 'OIL') {
      const forward = new THREE.Vector3(Math.sin(this.player.heading), 0, Math.cos(this.player.heading));
      const dropPos = this.player.position.clone().addScaledVector(forward, -3.5);
      this.extras.spawnOilSlick(dropPos);
      this.sound.playGearShift();
      if (this.isMultiplayer) {
        this.net.sendPowerupEvent({ kind: 'OIL', x: dropPos.x, z: dropPos.z });
      }
    } else if (type === 'EMP') {
      this.extras.spawnShockwave(this.player.position);
      this.sound.playBoostPad();
      this.hud.flashLapBanner('EMP BLAST!');
      for (const r of this.racers) {
        if (r === this.player || r.isRemote || r.shieldTimer > 0) continue;
        if (r.position.distanceTo(this.player.position) < 22) {
          r.empSlowTimer = 2.5;
        }
      }
      if (this.isMultiplayer) {
        this.net.sendPowerupEvent({ kind: 'EMP', x: this.player.position.x, z: this.player.position.z });
      }
    }
  }

  togglePause() {
    if (this.isMultiplayer) return;
    const pauseScreen = document.getElementById('pause-screen');
    if (this.state === 'racing') {
      this.state = 'paused';
      pauseScreen.classList.remove('hidden');
      this.sound.updateEngine(0, false, false, false, false, false);
    } else if (this.state === 'paused') {
      this.state = 'racing';
      pauseScreen.classList.add('hidden');
    }
  }

  clearArena() {
    if (this.arenaGroup) {
      this.scene.remove(this.arenaGroup);
      this.arenaGroup = null;
    }
    for (const a of this.arenaActors) this.scene.remove(a.mesh);
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.arenaActors = [];
    this.projectiles = [];
    this.arenaObstacles = [];
  }

  setupArenaMode() {
    this.clearArena();
    if (this.trackGroup) this.trackGroup.visible = false;
    for (const r of this.racers) r.mesh.visible = false;

    const isHideSeek = this.gameType === 'hideseek';
    const built = buildArenaScene(this.scene, isHideSeek);
    this.arenaGroup = built.group;
    this.arenaObstacles = built.obstacles;

    const spawns = [
      [-48, -48], [48, 48], [-48, 48], [48, -48], [0, -52], [0, 52],
    ];

    const addActor = ({ id, name, color, isPlayer, isRemote, isSeeker, slot }) => {
      const [sx, sz] = spawns[slot % spawns.length];
      const av = createArenaAvatar(color, name, isSeeker);
      av.mesh.position.set(sx, 0, sz);
      this.scene.add(av.mesh);
      this.arenaActors.push({
        id,
        name,
        color,
        isPlayer,
        isRemote,
        isSeeker,
        mesh: av.mesh,
        position: av.mesh.position,
        targetPos: av.mesh.position.clone(),
        heading: Math.atan2(-sx, -sz),
        targetHeading: Math.atan2(-sx, -sz),
        hp: 100,
        kills: 0,
        respawnTimer: 0,
        caught: false,
        aiTimer: 0,
        aiTurn: 0,
      });
    };

    if (this.isMultiplayer && this.room) {
      this.room.players.forEach((p, idx) => {
        const isMe = p.id === this.net.playerId;
        addActor({
          id: p.id,
          name: p.name,
          color: p.color,
          isPlayer: isMe,
          isRemote: !isMe,
          isSeeker: isHideSeek && idx === 0,
          slot: idx,
        });
      });
      if (this.room.fillAi) {
        const needed = Math.max(0, 4 - this.room.players.length);
        for (let i = 0; i < needed; i++) {
          const drv = F1_DRIVERS[(i + 1) % F1_DRIVERS.length];
          addActor({
            id: `arena-ai-${i}`,
            name: `${drv.name} (AI)`,
            color: drv.accent,
            isPlayer: false,
            isRemote: false,
            isSeeker: false,
            slot: this.room.players.length + i,
          });
        }
      }
    } else {
      // Solo: in Hide & Seek, Bot 0 is the Seeker and Player is a Hider!
      addActor({
        id: 'player',
        name: this.selectedDriver.name,
        color: this.selectedDriver.accent,
        isPlayer: true,
        isRemote: false,
        isSeeker: false,
        slot: 1,
      });
      for (let i = 0; i < 3; i++) {
        const drv = F1_DRIVERS[(i + 1) % F1_DRIVERS.length];
        addActor({
          id: `arena-ai-${i}`,
          name: i === 0 && isHideSeek ? 'SEEKER BOT' : drv.name,
          color: i === 0 && isHideSeek ? '#ef4444' : drv.accent,
          isPlayer: false,
          isRemote: false,
          isSeeker: isHideSeek && i === 0,
          slot: i === 0 ? 0 : i + 1,
        });
      }
    }

    this.player = this.arenaActors.find((a) => a.isPlayer) || this.arenaActors[0];
    this.fireCooldown = 0;
    this.snapCameraToPlayer();
  }

  spawnProjectile(x, z, heading, ownerId, colorHex = '#38bdf8') {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 8),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    mesh.position.set(x + Math.sin(heading) * 1.4, 1.4, z + Math.cos(heading) * 1.4);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      vx: Math.sin(heading) * 56,
      vz: Math.cos(heading) * 56,
      ownerId,
      life: 1.8,
    });
  }

  beginRace() {
    this.clearArena();
    const isArena = this.gameType === 'shooter' || this.gameType === 'hideseek';
    if (this.trackGroup) this.trackGroup.visible = !isArena;

    if (isArena) {
      this.setupArenaMode();
      this.raceElapsed = 0;
      this.countdownTimer = 2.2;
      this.lastCountdownDigit = null;
      this.modeDuration = 90;
      this.state = 'countdown';
      this.hud.showHUD(true);
      document.getElementById('touch-controls').classList.toggle('hidden', !this.touchEnabled);
      document.getElementById('t-fire')?.classList.toggle('hidden', this.gameType !== 'shooter');
      document.getElementById('t-nitro')?.classList.toggle('hidden', isArena);
      document.getElementById('mobile-pause-btn').classList.toggle('hidden', !this.touchEnabled || this.isMultiplayer);
      return;
    }

    document.getElementById('t-fire')?.classList.add('hidden');
    document.getElementById('t-nitro')?.classList.remove('hidden');
    this.setupRacers();
    this.ghostCar.resetRecording();
    this.raceElapsed = 0;
    this.countdownTimer = 3.2;
    this.lastCountdownDigit = null;
    this.lastGear = 1;
    this.speedTrapTriggered = false;
    this.koTimer = 25;
    this.modeDuration = 90;
    if (this.crown) {
      this.crown.reset(this.raceType === 'crown' && this.gameMode !== 'timetrial');
    }
    this.state = 'countdown';
    this.hud.showHUD(true);
    document.getElementById('touch-controls').classList.toggle('hidden', !this.touchEnabled);
    document.getElementById('mobile-pause-btn').classList.toggle('hidden', !this.touchEnabled || this.isMultiplayer);
    this.hud.update(this.player, this.racers, this.racers.length, TOTAL_LAPS, 0);
  }

  getPlayerInput() {
    let throttle = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touch.gas) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake) throttle -= 1;

    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.left) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.right) steer -= 1;

    return {
      throttle,
      steer,
      drift: this.keys.has('Space'),
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.nitro,
    };
  }

  resolveCarCollisions() {
    const minDist = 2.6;
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i];
        const b = this.racers[j];
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const distSq = dx * dx + dz * dz;

        if (distSq > 0.001 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.5;

          if (!a.isRemote) {
            a.position.x -= nx * overlap;
            a.position.z -= nz * overlap;
          }
          if (!b.isRemote) {
            b.position.x += nx * overlap;
            b.position.z += nz * overlap;
          }

          const rvx = b.velocity.x - a.velocity.x;
          const rvz = b.velocity.z - a.velocity.z;
          const velAlongNormal = rvx * nx + rvz * nz;
          if (velAlongNormal < 0) {
            const impulse = -0.8 * velAlongNormal;
            if (!a.isRemote) {
              a.velocity.x -= impulse * nx;
              a.velocity.z -= impulse * nz;
            }
            if (!b.isRemote) {
              b.velocity.x += impulse * nx;
              b.velocity.z += impulse * nz;
            }
            if ((a.isPlayer || b.isPlayer) && Math.abs(velAlongNormal) > 4) {
              this.sound.playCollision();
            }
          }

          // Crown Tag steal on collision
          if (this.raceType === 'crown' && this.crown && this.crown.stealCooldown <= 0) {
            let newHolder = null;
            if (this.crown.holderId === a.id && !b.isRemote) newHolder = b;
            else if (this.crown.holderId === b.id && !a.isRemote) newHolder = a;
            if (newHolder) {
              this.crown.holderId = newHolder.id;
              this.crown.stealCooldown = 1.2;
              this.sound.playLapChime();
              if (newHolder.isPlayer) this.hud.flashLapBanner('STOLE CROWN!');
              if (this.isMultiplayer) {
                this.net.sendModeEvent({ kind: 'crown_holder', holderId: newHolder.id });
              }
            }
          }
        }
      }
    }
  }

  getSortedStandings() {
    if (this.raceType === 'crown' || this.raceType === 'drift') {
      return [...this.racers].sort((a, b) => b.score - a.score);
    }
    if (this.raceType === 'elimination') {
      return [...this.racers].sort((a, b) => {
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        return b.totalProgress - a.totalProgress;
      });
    }
    return [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
  }

  finishRace() {
    this.state = 'finished';
    this.sound.updateEngine(0, false, false, false, false, false);
    this.sound.playFinishFanfare();
    this.particles.emitFireworks(this.trackData.samples[0].point);
    this.hud.showHUD(false);
    document.getElementById('touch-controls').classList.add('hidden');

    if (this.isMultiplayer) {
      this.sendPlayerNetworkState();
    }

    const standings = this.getSortedStandings();
    const rank = standings.indexOf(this.player) + 1;
    const ordinals = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];

    document.getElementById('finish-title').textContent =
      this.gameMode === 'timetrial' ? 'TIME TRIAL COMPLETE!' : `${ordinals[rank - 1] || `${rank}TH`} PLACE!`;
    document.getElementById('finish-total-time').textContent = formatTime(this.player.finishTime);
    document.getElementById('finish-best-lap').textContent = formatTime(this.player.bestLapTime);

    const playAgainBtn = document.getElementById('play-again-btn');
    playAgainBtn.textContent = this.isMultiplayer ? 'BACK TO LOBBY' : 'RACE AGAIN';

    const list = document.getElementById('standings-list');
    list.innerHTML = '';
    standings.forEach((r, idx) => {
      const row = document.createElement('div');
      row.className = `standing-row${r.isPlayer ? ' player' : ''}`;
      let rightText = r.finished ? formatTime(r.finishTime) : 'Racing';
      if (this.raceType === 'crown' || this.raceType === 'drift') {
        rightText = `${Math.round(r.score)} PTS`;
      } else if (this.raceType === 'elimination') {
        rightText = r.eliminated ? 'KO' : 'SURVIVED';
      }
      row.innerHTML = `<span>#${idx + 1} &nbsp; ${r.name}</span><span class="mono">${rightText}</span>`;
      list.appendChild(row);
    });

    document.getElementById('finish-screen').classList.remove('hidden');
  }

  sendPlayerNetworkState() {
    if (!this.isMultiplayer || !this.net.connected) return;
    this.net.sendState({
      x: this.player.position.x,
      z: this.player.position.z,
      heading: this.player.heading,
      speed: this.player.speed,
      steerAngle: this.player.steerAngle,
      isBoosting: this.player.isBoosting,
      isDrifting: this.player.isDrifting,
      isBraking: this.player.isBraking,
      lap: this.player.lap,
      trackIndex: this.player.trackIndex,
      totalProgress: this.player.totalProgress,
      finished: this.player.finished,
      finishTime: this.player.finishTime,
      score: this.player.score,
      eliminated: this.player.eliminated,
      hasCrown: this.crown?.holderId === this.player.id,
    });
  }

  attachHeadlights(racer) {
    if (!this.trackData?.preset?.isNight) return;
    const beam = new THREE.SpotLight(0xfef9c3, 4.5, 95, Math.PI / 5, 0.45, 1.2);
    beam.position.set(0, 1.1, 2.0);
    const target = new THREE.Object3D();
    target.position.set(0, 0, 26);
    racer.mesh.add(target);
    beam.target = target;
    racer.mesh.add(beam);
  }

  emitCarParticles(racer) {
    if (!racer.isDrifting && !racer.isBoosting) return;
    const forward = new THREE.Vector3(Math.sin(racer.heading), 0, Math.cos(racer.heading));
    const right = new THREE.Vector3(Math.cos(racer.heading), 0, -Math.sin(racer.heading));

    if (racer.isDrifting && Math.abs(racer.speed) > 15 && Math.random() < 0.75) {
      const sparkColor = racer.driftCharge >= 1.5 ? 0xc084fc : (racer.driftCharge >= 0.75 ? 0xf97316 : 0xe2e8f0);
      for (const side of [-0.95, 0.95]) {
        const p = racer.position.clone().addScaledVector(forward, -1.5).addScaledVector(right, side);
        p.y = 0.25;
        this.particles.emit(p, new THREE.Vector3((Math.random() - 0.5) * 2.4, 1.3, (Math.random() - 0.5) * 2.4), sparkColor, 0.42, 1.05);
        if (Math.random() < 0.65) this.skidMarks.addMark(p, racer.heading);
      }
    }

    if (racer.isBoosting && Math.random() < 0.9) {
      const p = racer.position.clone().addScaledVector(forward, -2.4);
      p.y = 0.4;
      const sparkVel = forward.clone().multiplyScalar(-6).add(new THREE.Vector3((Math.random() - 0.5) * 2, 0.8, (Math.random() - 0.5) * 2));
      this.particles.emit(p, sparkVel, 0x38bdf8, 0.25, 0.75);

      if (racer.isPlayer) {
        const streakPos = racer.position.clone()
          .addScaledVector(forward, 12 + Math.random() * 8)
          .addScaledVector(right, (Math.random() - 0.5) * 14);
        streakPos.y = 0.8 + Math.random() * 3.5;
        this.particles.emit(streakPos, forward.clone().multiplyScalar(-28), 0xe0f2fe, 0.22, 0.45);
      }
    }
  }

  animateCrowd(timeSec) {
    for (const person of this.crowdMembers) {
      const { baseY, phase, speed } = person.userData;
      person.position.y = baseY + Math.max(0, Math.sin(timeSec * speed + phase)) * 0.28;
    }
  }

  updateCamera(dt) {
    if (!this.player) return;
    const forward = new THREE.Vector3(Math.sin(this.player.heading), 0, Math.cos(this.player.heading));
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    const isArena = this.gameType === 'shooter' || this.gameType === 'hideseek';

    if (isArena) {
      targetPos.copy(this.player.position).addScaledVector(forward, -10.5).add(new THREE.Vector3(0, 6.8, 0));
      targetLook.copy(this.player.position).addScaledVector(forward, 8).add(new THREE.Vector3(0, 1.4, 0));
    } else if (this.cameraMode === 0) {
      targetPos.copy(this.player.position).addScaledVector(forward, -8.8).add(new THREE.Vector3(0, 4.0, 0));
      targetLook.copy(this.player.position).addScaledVector(forward, 10).add(new THREE.Vector3(0, 1.1, 0));
    } else if (this.cameraMode === 1) {
      targetPos.copy(this.player.position).addScaledVector(forward, -13.5).add(new THREE.Vector3(0, 6.2, 0));
      targetLook.copy(this.player.position).addScaledVector(forward, 12).add(new THREE.Vector3(0, 1.0, 0));
    } else {
      targetPos.copy(this.player.position).addScaledVector(forward, 0.9).add(new THREE.Vector3(0, 1.55, 0));
      targetLook.copy(this.player.position).addScaledVector(forward, 22).add(new THREE.Vector3(0, 1.2, 0));
    }

    const posLerp = this.cameraMode === 2 && !isArena ? 1 : 1 - Math.exp(-9 * dt);
    const lookLerp = this.cameraMode === 2 && !isArena ? 1 : 1 - Math.exp(-12 * dt);

    this.camPos.lerp(targetPos, posLerp);
    this.camLook.lerp(targetLook, lookLerp);

    if (this.camShake > 0.001) {
      this.camera.position.set(
        this.camPos.x + (Math.random() - 0.5) * this.camShake,
        this.camPos.y + (Math.random() - 0.5) * this.camShake,
        this.camPos.z + (Math.random() - 0.5) * this.camShake
      );
      this.camShake *= Math.max(0, 1 - 10 * dt);
    } else {
      this.camera.position.copy(this.camPos);
    }
    this.camera.lookAt(this.camLook);

    const safeSpeed = Number.isFinite(this.player.speed) ? this.player.speed : 0;
    const speedRatio = Math.min(1, Math.abs(safeSpeed) / 70);
    const targetFov = 62 + speedRatio * 14 + (this.player.isBoosting ? 9 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
    this.camera.updateProjectionMatrix();
  }

  updateArenaLoop(dt) {
    const me = this.player;
    const isHideSeek = this.gameType === 'hideseek';
    const hidePhase = isHideSeek && this.raceElapsed < 10;

    if (this.fireCooldown > 0) this.fireCooldown -= dt;

    // Local player movement
    if (me.respawnTimer > 0) {
      me.respawnTimer -= dt;
      me.mesh.visible = false;
      if (me.respawnTimer <= 0) {
        me.hp = 100;
        me.position.set((Math.random() - 0.5) * 80, 0, (Math.random() - 0.5) * 80);
        resolveArenaMovement(me.position, 1.1, this.arenaObstacles);
        me.mesh.visible = true;
      }
    } else if (!me.caught && !(isHideSeek && me.isSeeker && hidePhase)) {
      const inp = this.getPlayerInput();
      me.heading += inp.steer * 3.0 * dt;
      const moveSpeed = isHideSeek ? (me.isSeeker ? 18.5 : 15.5) : 17.5;
      me.position.x += Math.sin(me.heading) * inp.throttle * moveSpeed * dt;
      me.position.z += Math.cos(me.heading) * inp.throttle * moveSpeed * dt;
      resolveArenaMovement(me.position, 1.05, this.arenaObstacles);
      me.mesh.rotation.y = me.heading;

      // Shoot in Shooter mode
      const wantsFire = this.keys.has('Space') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.fire;
      if (!isHideSeek && wantsFire && this.fireCooldown <= 0) {
        this.fireCooldown = 0.28;
        this.spawnProjectile(me.position.x, me.position.z, me.heading, me.id, me.color);
        this.sound.playGearShift();
        if (this.isMultiplayer) {
          this.net.sendArenaEvent({ kind: 'shoot', x: me.position.x, z: me.position.z, heading: me.heading, color: me.color });
        }
      }
    }

    // Update remote & AI actors
    for (const actor of this.arenaActors) {
      if (actor.isPlayer) continue;
      if (actor.isRemote) {
        actor.position.lerp(actor.targetPos, 1 - Math.exp(-14 * dt));
        let d = actor.targetHeading - actor.heading;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        actor.heading += d * (1 - Math.exp(-14 * dt));
        actor.mesh.rotation.y = actor.heading;
        continue;
      }

      // AI Bot
      if (actor.caught) continue;
      if (actor.respawnTimer > 0) {
        actor.respawnTimer -= dt;
        actor.mesh.visible = false;
        if (actor.respawnTimer <= 0) {
          actor.hp = 100;
          actor.position.set((Math.random() - 0.5) * 80, 0, (Math.random() - 0.5) * 80);
          resolveArenaMovement(actor.position, 1.1, this.arenaObstacles);
          actor.mesh.visible = true;
        }
        continue;
      }

      if (isHideSeek && actor.isSeeker && hidePhase) continue;

      actor.aiTimer -= dt;
      if (actor.aiTimer <= 0) {
        actor.aiTimer = 1.0 + Math.random() * 1.5;
        actor.aiTurn = (Math.random() - 0.5) * 2.2;
      }

      // Target nearest opponent in Shooter or Hider in Hide&Seek
      let target = null;
      let bestDist = Infinity;
      for (const other of this.arenaActors) {
        if (other === actor || other.caught || other.hp <= 0) continue;
        if (isHideSeek && actor.isSeeker && other.isSeeker) continue;
        if (isHideSeek && !actor.isSeeker && !other.isSeeker) continue;
        const d = actor.position.distanceTo(other.position);
        if (d < bestDist) {
          bestDist = d;
          target = other;
        }
      }

      if (target) {
        const dx = target.position.x - actor.position.x;
        const dz = target.position.z - actor.position.z;
        const desired = isHideSeek && !actor.isSeeker ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz);
        let diff = desired - actor.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        actor.heading += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));

        if (!isHideSeek && Math.abs(diff) < 0.25 && bestDist < 42 && actor.aiTimer < 0.2) {
          actor.aiTimer = 0.75;
          this.spawnProjectile(actor.position.x, actor.position.z, actor.heading, actor.id, actor.color);
        }
      } else {
        actor.heading += actor.aiTurn * dt;
      }

      const spd = isHideSeek ? (actor.isSeeker ? 16.5 : 13.5) : 12.5;
      actor.position.x += Math.sin(actor.heading) * spd * dt;
      actor.position.z += Math.cos(actor.heading) * spd * dt;
      resolveArenaMovement(actor.position, 1.05, this.arenaObstacles);
      actor.mesh.rotation.y = actor.heading;
    }

    // Update projectiles in Shooter mode
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.z += p.vz * dt;

      if (p.life <= 0 || pointHitsObstacle(p.mesh.position.x, p.mesh.position.z, this.arenaObstacles)) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      let hit = false;
      for (const actor of this.arenaActors) {
        if (actor.id === p.ownerId || actor.hp <= 0 || actor.respawnTimer > 0) continue;
        const dx = actor.position.x - p.mesh.position.x;
        const dz = actor.position.z - p.mesh.position.z;
        if (dx * dx + dz * dz < 1.8) {
          hit = true;
          this.particles.emit(p.mesh.position, new THREE.Vector3(0, 4, 0), 0x38bdf8, 0.25, 1.2);
          if (!actor.isRemote) {
            actor.hp -= 25;
            if (actor.isPlayer) {
              this.camShake = 0.35;
              this.sound.playCollision();
            }
            if (actor.hp <= 0) {
              actor.hp = 0;
              actor.respawnTimer = 2.0;
              const killer = this.arenaActors.find((a) => a.id === p.ownerId);
              if (killer && !killer.isRemote) killer.kills += 1;
            }
          } else if (p.ownerId === me.id && this.isMultiplayer) {
            this.net.sendArenaEvent({ kind: 'hit', targetId: actor.id, dmg: 25 });
          }
          break;
        }
      }
      if (hit) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Hide & Seek tag check
    let modeInfo = null;
    const remaining = Math.max(0, Math.ceil(this.modeDuration - this.raceElapsed));
    if (isHideSeek) {
      const seeker = this.arenaActors.find((a) => a.isSeeker);
      if (seeker && !hidePhase && (!seeker.isRemote || !this.isMultiplayer)) {
        for (const hider of this.arenaActors) {
          if (hider.isSeeker || hider.caught) continue;
          if (seeker.position.distanceTo(hider.position) < 3.2) {
            hider.caught = true;
            hider.mesh.visible = false;
            this.particles.emitFireworks(hider.position);
            this.sound.playLapChime();
            if (this.isMultiplayer) {
              this.net.sendArenaEvent({ kind: 'caught', targetId: hider.id });
            }
            if (hider.isPlayer) this.hud.flashLapBanner('CAUGHT!');
            else this.hud.flashLapBanner(`CAUGHT ${hider.name}!`);
          }
        }
      }
      const hidersLeft = this.arenaActors.filter((a) => !a.isSeeker && !a.caught).length;
      const roleLabel = me.isSeeker ? (hidePhase ? `WAIT ${Math.ceil(10 - this.raceElapsed)}s` : 'SEEKER') : (hidePhase ? `HIDE! ${Math.ceil(10 - this.raceElapsed)}s` : 'HIDER');
      modeInfo = { text: `${roleLabel} • ${hidersLeft} LEFT • ${remaining}s` };

      if (hidersLeft === 0) {
        this.finishArenaMatch(me.isSeeker ? 'SEEKER WINS!' : 'SEEKER CAUGHT ALL!');
        return;
      }
      if (this.raceElapsed >= this.modeDuration) {
        this.finishArenaMatch(!me.isSeeker ? 'HIDERS WIN!' : 'TIME UP — HIDERS WIN!');
        return;
      }
    } else {
      modeInfo = { text: `HP: ${me.hp} • KILLS: ${me.kills} • ${remaining}s` };
      const topKiller = [...this.arenaActors].sort((a, b) => b.kills - a.kills)[0];
      if (topKiller.kills >= 10 || this.raceElapsed >= this.modeDuration) {
        this.finishArenaMatch(`${topKiller.name} WINS!`);
        return;
      }
    }

    if (this.isMultiplayer) {
      this.netSyncAccum += dt;
      if (this.netSyncAccum >= 0.04) {
        this.netSyncAccum = 0;
        this.net.sendState({
          x: me.position.x,
          z: me.position.z,
          heading: me.heading,
          hp: me.hp,
          kills: me.kills,
          caught: me.caught,
          isSeeker: me.isSeeker,
        });
      }
    }

    this.hud.update(
      { ...me, speed: 0, nitro: me.hp, bestLapTime: Infinity, lap: 1, isBoosting: false, isDrifting: false, driftCharge: 0, isSlipstreaming: false },
      this.arenaActors,
      1,
      1,
      this.raceElapsed,
      modeInfo
    );
    this.updateCamera(dt);
  }

  finishArenaMatch(titleText) {
    this.state = 'finished';
    this.sound.playFinishFanfare();
    this.hud.showHUD(false);
    document.getElementById('touch-controls').classList.add('hidden');
    document.getElementById('t-fire')?.classList.add('hidden');

    document.getElementById('finish-title').textContent = titleText;
    document.getElementById('finish-total-time').textContent = formatTime(this.raceElapsed);
    document.getElementById('finish-best-lap').textContent = this.gameType === 'shooter' ? `${this.player.kills} KILLS` : (this.player.caught ? 'CAUGHT' : 'SURVIVED');

    const playAgainBtn = document.getElementById('play-again-btn');
    playAgainBtn.textContent = this.isMultiplayer ? 'BACK TO LOBBY' : 'PLAY AGAIN';

    const list = document.getElementById('standings-list');
    list.innerHTML = '';
    const sorted = [...this.arenaActors].sort((a, b) => b.kills - a.kills);
    sorted.forEach((a, idx) => {
      const row = document.createElement('div');
      row.className = `standing-row${a.isPlayer ? ' player' : ''}`;
      const stat = this.gameType === 'shooter' ? `${a.kills} KILLS` : (a.isSeeker ? 'SEEKER' : (a.caught ? 'CAUGHT' : 'HIDDEN'));
      row.innerHTML = `<span>#${idx + 1} &nbsp; ${a.name}</span><span class="mono">${stat}</span>`;
      list.appendChild(row);
    });

    document.getElementById('finish-screen').classList.remove('hidden');
  }

  animate() {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const nowSec = performance.now() * 0.001;

    this.animateCrowd(nowSec);
    this.particles.update(dt);
    this.skidMarks.update(dt);

    if (this.state === 'menu' || this.state === 'lobby') {
      const t = nowSec * 0.25;
      this.camera.position.set(
        this.player.position.x + Math.cos(t) * 16,
        6.5,
        this.player.position.z + Math.sin(t) * 16
      );
      this.camera.lookAt(this.player.position.x, 1.2, this.player.position.z);
    } else if (this.state === 'countdown') {
      this.countdownTimer -= dt;
      const digit = this.countdownTimer > 0.6 ? String(Math.ceil(this.countdownTimer - 0.5)) : 'GO!';
      if (digit !== this.lastCountdownDigit) {
        this.lastCountdownDigit = digit;
        this.sound.playCountdown(digit === 'GO!');
      }
      const litCount = digit === 'GO!' ? 0 : Math.min(5, Math.ceil((3.2 - this.countdownTimer) * 2));
      this.startLights.forEach((mat, i) => {
        mat.emissiveIntensity = i < litCount ? 3.5 : 0.1;
      });
      this.hud.showCountdown(digit);
      this.updateCamera(dt);

      if (this.countdownTimer <= 0) {
        this.state = 'racing';
        this.hud.showCountdown(null);
      }
    } else if (this.state === 'racing') {
      this.raceElapsed += dt;

      if (this.gameType === 'shooter' || this.gameType === 'hideseek') {
        this.updateArenaLoop(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      const isRain = this.weather === 'rain';

      const playerInput = this.getPlayerInput();
      this.player.update(
        dt,
        playerInput,
        this.raceElapsed,
        TOTAL_LAPS,
        (racer, finished) => {
          if (this.gameMode === 'timetrial') {
            this.ghostCar.commitBestLap();
          }
          if (finished) {
            this.finishRace();
          } else {
            this.sound.playLapChime();
            this.speedTrapTriggered = false;
            this.hud.flashLapBanner(racer.lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${racer.lap}`);
          }
        },
        this.racers,
        isRain
      );

      if (this.gameMode === 'timetrial') {
        this.ghostCar.record(dt, this.player.position, this.player.heading);
        this.ghostCar.updatePlayback(this.raceElapsed - this.player.lapStartTime);
      }

      // Speed Trap Camera check at 10% of track
      const trapIdx = Math.floor(this.trackData.sampleCount * 0.1);
      if (!this.speedTrapTriggered && Math.abs(this.player.trackIndex - trapIdx) < 4) {
        this.speedTrapTriggered = true;
        const kmh = Math.round(Math.abs(this.player.speed) * 3.6);
        this.hud.flashLapBanner(`SPEED TRAP: ${kmh} KM/H!`);
      }

      if (this.player.hitWall) {
        this.sound.playCollision();
        this.camShake = 0.45;
      }
      if (this.player.hitBoostPad) {
        this.sound.playBoostPad();
        this.hud.flashLapBanner('NITRO BOOST!');
        this.camShake = 0.28;
      }
      if (this.player.justTriggeredDriftTurbo) {
        this.sound.playBoostPad();
        this.hud.flashLapBanner('DRIFT TURBO!');
      }
      if (this.player.isBoosting) {
        this.camShake = Math.max(this.camShake, 0.08);
      }

      const kmh = Math.abs(this.player.speed) * 3.6;
      const gear = kmh > 210 ? 6 : kmh > 165 ? 5 : kmh > 120 ? 4 : kmh > 75 ? 3 : kmh > 35 ? 2 : 1;
      if (gear > this.lastGear) this.sound.playGearShift();
      this.lastGear = gear;

      this.emitCarParticles(this.player);

      for (const racer of this.racers) {
        if (racer.isPlayer || racer.eliminated) continue;
        if (racer.isRemote) {
          racer.update(dt);
        } else {
          const aiInput = computeAIInput(racer, dt, this.player.totalProgress);
          racer.update(dt, aiInput, this.raceElapsed, TOTAL_LAPS, null, this.racers, isRain);
        }
        this.emitCarParticles(racer);
      }

      // Game Mode Updates (Knockout / Crown Tag / Drift Battle)
      let modeInfo = null;
      const isAuthority = !this.isMultiplayer || (this.room && this.room.hostId === this.net.playerId);

      if (this.gameMode !== 'timetrial' && this.raceType === 'elimination') {
        this.koTimer -= dt;
        const alive = this.racers.filter((r) => !r.eliminated);
        modeInfo = { text: `KO IN ${Math.max(0, Math.ceil(this.koTimer))}s` };
        if (this.koTimer <= 0 && alive.length > 1 && isAuthority) {
          this.koTimer = 25;
          const sortedAlive = [...alive].sort((a, b) => a.totalProgress - b.totalProgress);
          const victim = sortedAlive[0];
          victim.eliminated = true;
          victim.mesh.visible = false;
          this.particles.emitFireworks(victim.position);
          if (this.isMultiplayer) {
            this.net.sendModeEvent({ kind: 'eliminate', targetId: victim.id });
          }
          if (victim === this.player) {
            this.hud.flashLapBanner('ELIMINATED!');
            this.finishRace();
            return;
          } else {
            this.hud.flashLapBanner(`${victim.name} KO!`);
          }
        }
        if (this.racers.filter((r) => !r.eliminated).length <= 1) {
          this.player.finishTime = this.raceElapsed;
          this.finishRace();
          return;
        }
      } else if (this.gameMode !== 'timetrial' && this.raceType === 'crown' && this.crown) {
        this.crown.update(dt, nowSec, this.racers);
        if (!this.crown.holderId) {
          for (const r of this.racers) {
            if (r.isRemote || r.eliminated) continue;
            if (r.position.distanceTo(this.crown.spawnPos) < 5.5) {
              this.crown.holderId = r.id;
              this.crown.stealCooldown = 1.2;
              if (r.isPlayer) {
                this.sound.playLapChime();
                this.hud.flashLapBanner('GOT CROWN!');
              }
              if (this.isMultiplayer) {
                this.net.sendModeEvent({ kind: 'crown_holder', holderId: r.id });
              }
              break;
            }
          }
        }
        if (this.crown.holderId === this.player.id) {
          this.player.score += dt * 15;
        } else {
          for (const r of this.racers) {
            if (!r.isRemote && r.id === this.crown.holderId) r.score += dt * 15;
          }
        }
        const remaining = Math.max(0, Math.ceil(this.modeDuration - this.raceElapsed));
        modeInfo = { text: `CROWN: ${Math.round(this.player.score)}/300 • ${remaining}s` };
        if (this.player.score >= 300 || this.racers.some((r) => r.score >= 300) || this.raceElapsed >= this.modeDuration) {
          this.player.finishTime = this.raceElapsed;
          this.finishRace();
          return;
        }
      } else if (this.gameMode !== 'timetrial' && this.raceType === 'drift') {
        if (this.player.isDrifting) {
          this.player.score += Math.abs(this.player.speed) * dt * 2.5;
        }
        for (const r of this.racers) {
          if (!r.isPlayer && !r.isRemote && r.isDrifting) {
            r.score += Math.abs(r.speed) * dt * 2.5;
          }
        }
        const remaining = Math.max(0, Math.ceil(this.modeDuration - this.raceElapsed));
        modeInfo = { text: `DRIFT: ${Math.round(this.player.score)} PTS • ${remaining}s` };
        if (this.raceElapsed >= this.modeDuration) {
          this.player.finishTime = this.raceElapsed;
          this.finishRace();
          return;
        }
      }

      this.extras.update(
        dt,
        nowSec,
        this.racers,
        this.player.position,
        (type) => {
          this.sound.playLapChime();
          const shortLabels = { EMP: 'EMP', SHIELD: 'SHIELD', OIL: 'OIL', MEGA_NITRO: 'NITRO' };
          this.hud.flashLapBanner(`+ ${shortLabels[type] || type}`);
        },
        () => {
          this.sound.playCollision();
          this.hud.flashLapBanner('OIL SLIP!');
          this.camShake = 0.35;
        }
      );

      this.resolveCarCollisions();

      if (this.isMultiplayer) {
        this.netSyncAccum += dt;
        if (this.netSyncAccum >= 0.04) {
          this.netSyncAccum = 0;
          this.sendPlayerNetworkState();
        }
      }

      const nearCrowd = this.player.trackIndex < 35 || this.player.trackIndex > this.trackData.sampleCount - 35;
      this.sound.updateEngine(
        this.player.speed,
        this.player.isBoosting,
        this.player.isDrifting,
        this.player.onCurb,
        nearCrowd,
        true
      );

      const standings = this.getSortedStandings();
      const rank = standings.indexOf(this.player) + 1;
      this.hud.update(this.player, this.racers, rank, TOTAL_LAPS, this.raceElapsed, modeInfo);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

new RacingGame();
