export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.--';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hundredths = Math.floor((seconds * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export class HUDController {
  constructor(trackData) {
    this.trackData = trackData;

    this.hudEl = document.getElementById('hud');
    this.posEl = document.getElementById('hud-position');
    this.lapEl = document.getElementById('hud-lap');
    this.timeEl = document.getElementById('hud-time');
    this.bestEl = document.getElementById('hud-best');
    this.gearEl = document.getElementById('hud-gear');
    this.speedEl = document.getElementById('hud-speed');
    this.nitroPctEl = document.getElementById('hud-nitro-pct');
    this.nitroFillEl = document.getElementById('hud-nitro-fill');
    this.rpmFillEl = document.getElementById('hud-rpm-fill');
    this.statusPillEl = document.getElementById('hud-status-pill');
    this.speedLinesEl = document.getElementById('speed-lines');
    this.nitroBlurEl = document.getElementById('nitro-blur');
    this.powerupCardEl = document.getElementById('hud-powerup');
    this.powerupNameEl = document.getElementById('hud-powerup-name');
    this.proxLeftEl = document.getElementById('prox-left');
    this.proxRightEl = document.getElementById('prox-right');
    this.touchPowerupEl = document.getElementById('t-powerup');
    this.modePillEl = document.getElementById('hud-mode-pill');

    this.countdownOverlay = document.getElementById('countdown-overlay');
    this.countdownText = document.getElementById('countdown-text');
    this.lapBanner = document.getElementById('lap-banner');

    this.minimap = document.getElementById('minimap');
    this.mmCtx = this.minimap.getContext('2d');
    this.computeMinimapBounds();
  }

  computeMinimapBounds() {
    const { samples } = this.trackData;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const s of samples) {
      if (s.point.x < minX) minX = s.point.x;
      if (s.point.x > maxX) maxX = s.point.x;
      if (s.point.z < minZ) minZ = s.point.z;
      if (s.point.z > maxZ) maxZ = s.point.z;
    }
    const pad = 20;
    const w = this.minimap.width - pad * 2;
    const h = this.minimap.height - pad * 2;
    const scale = Math.min(w / (maxX - minX), h / (maxZ - minZ));
    this.mm = {
      minX,
      minZ,
      scale,
      offsetX: (this.minimap.width - (maxX - minX) * scale) / 2,
      offsetY: (this.minimap.height - (maxZ - minZ) * scale) / 2,
    };
  }

  toMap(x, z) {
    return [
      this.mm.offsetX + (x - this.mm.minX) * this.mm.scale,
      this.mm.offsetY + (z - this.mm.minZ) * this.mm.scale,
    ];
  }

  showHUD(visible) {
    this.hudEl.classList.toggle('hidden', !visible);
  }

  showCountdown(text) {
    if (!text) {
      this.countdownOverlay.classList.add('hidden');
      return;
    }
    this.countdownOverlay.classList.remove('hidden');
    if (this.countdownText.textContent !== text) {
      this.countdownText.textContent = text;
      // Retrigger pop animation
      this.countdownText.style.animation = 'none';
      void this.countdownText.offsetWidth;
      this.countdownText.style.animation = 'popIn 0.35s ease-out';
    }
  }

  flashLapBanner(text) {
    this.lapBanner.textContent = text;
    this.lapBanner.classList.remove('hidden');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      this.lapBanner.classList.add('hidden');
    }, 1800);
  }

  update(player, racers, rank, totalLaps, elapsed, modeInfo = null) {
    const kmh = Math.round(Math.abs(player.speed) * 3.6);
    this.speedEl.textContent = String(kmh);

    let gear = '1';
    if (player.speed < -1) gear = 'R';
    else if (kmh > 210) gear = '6';
    else if (kmh > 165) gear = '5';
    else if (kmh > 120) gear = '4';
    else if (kmh > 75) gear = '3';
    else if (kmh > 35) gear = '2';
    this.gearEl.textContent = gear;

    const nitroInt = Math.round(player.nitro);
    this.nitroPctEl.textContent = `${nitroInt}%`;
    this.nitroFillEl.style.width = `${nitroInt}%`;

    // RPM bar & Speed lines
    const gearMin = gear === '1' || gear === 'R' ? 0 : (Number(gear) - 1) * 40;
    const rpmPct = Math.min(100, Math.max(12, ((kmh - gearMin + 12) / 55) * 100));
    this.rpmFillEl.style.width = `${rpmPct}%`;

    const speedLineOpacity = player.isBoosting ? 0.78 : Math.max(0, (kmh - 190) / 110) * 0.45;
    this.speedLinesEl.style.opacity = String(speedLineOpacity.toFixed(2));
    this.nitroBlurEl.style.opacity = player.isBoosting ? '1' : '0';

    // Status pill (Drift Charge / Slipstream)
    if (player.isDrifting && player.driftCharge >= 0.4) {
      this.statusPillEl.classList.remove('hidden');
      if (player.driftCharge >= 1.5) {
        this.statusPillEl.textContent = 'ULTRA DRIFT!';
        this.statusPillEl.style.background = 'linear-gradient(90deg, #a855f7, #ec4899)';
      } else if (player.driftCharge >= 0.75) {
        this.statusPillEl.textContent = 'SUPER DRIFT!';
        this.statusPillEl.style.background = 'linear-gradient(90deg, #f97316, #eab308)';
      } else {
        this.statusPillEl.textContent = 'DRIFTING...';
        this.statusPillEl.style.background = 'linear-gradient(90deg, #06b6d4, #3b82f6)';
      }
    } else if (player.isSlipstreaming) {
      this.statusPillEl.classList.remove('hidden');
      this.statusPillEl.textContent = 'SLIPSTREAM +SPEED';
      this.statusPillEl.style.background = 'linear-gradient(90deg, #06b6d4, #38bdf8)';
    } else {
      this.statusPillEl.classList.add('hidden');
    }

    this.posEl.innerHTML = `${rank}<small>/${racers.length}</small>`;
    this.lapEl.innerHTML = `${Math.min(player.lap, totalLaps)}<small>/${totalLaps}</small>`;
    this.timeEl.textContent = formatTime(elapsed);
    this.bestEl.textContent = formatTime(player.bestLapTime);

    if (modeInfo && modeInfo.text) {
      this.modePillEl.classList.remove('hidden');
      this.modePillEl.textContent = modeInfo.text;
    } else {
      this.modePillEl.classList.add('hidden');
    }

    // Power-up display
    if (player.powerup) {
      this.powerupCardEl.classList.remove('hidden');
      this.powerupNameEl.textContent = player.powerup.replace('_', ' ');
      this.touchPowerupEl?.classList.remove('hidden');
    } else {
      this.powerupCardEl.classList.add('hidden');
      this.touchPowerupEl?.classList.add('hidden');
    }

    // Proximity warning arrows when a rival is within 14m behind/beside
    let nearLeft = false;
    let nearRight = false;
    const rightX = Math.cos(player.heading);
    const rightZ = -Math.sin(player.heading);
    for (const r of racers) {
      if (r === player) continue;
      const dx = r.position.x - player.position.x;
      const dz = r.position.z - player.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < 196) {
        const side = dx * rightX + dz * rightZ;
        if (side < -0.5) nearLeft = true;
        else if (side > 0.5) nearRight = true;
      }
    }
    this.proxLeftEl.classList.toggle('hidden', !nearLeft);
    this.proxRightEl.classList.toggle('hidden', !nearRight);

    this.drawMinimap(racers);
  }

  drawMinimap(racers) {
    const ctx = this.mmCtx;
    const { width, height } = this.minimap;
    ctx.clearRect(0, 0, width, height);

    const { samples } = this.trackData;
    ctx.beginPath();
    for (let i = 0; i < samples.length; i += 3) {
      const [mx, my] = this.toMap(samples[i].point.x, samples[i].point.z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Start line marker
    const [sx, sy] = this.toMap(samples[0].point.x, samples[0].point.z);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);

    // Draw racers (AI first, player on top)
    for (const r of racers) {
      if (r.isPlayer) continue;
      const [rx, ry] = this.toMap(r.position.x, r.position.z);
      ctx.beginPath();
      ctx.arc(rx, ry, 4, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();
    }

    const player = racers.find((r) => r.isPlayer);
    if (player) {
      const [px, py] = this.toMap(player.position.x, player.position.z);
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = player.color;
      ctx.stroke();
    }
  }
}
