import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3001;

const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function send(ws, type, payload = {}) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type, ...payload }));
  }
}

function broadcastRoom(room, type, payload = {}, excludeId = null) {
  for (const player of room.players.values()) {
    if (player.id !== excludeId) {
      send(player.ws, type, payload);
    }
  }
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    trackId: room.trackId,
    gameType: room.gameType || 'f1',
    gameMode: room.gameMode || 'race',
    weather: room.weather,
    fillAi: room.fillAi,
    state: room.state,
    players: Array.from(room.players.values()).map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      accent: p.accent || '#f8fafc',
      helmet: p.helmet || '#facc15',
      carClass: p.carClass || 'speedster',
      slot: idx,
    })),
  };
}

// Serve static dist/ in production
const distDir = path.join(__dirname, 'dist');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }

  if (fs.existsSync(distDir)) {
    const cleanUrl = (req.url || '/').split('?')[0];
    const relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
    const filePath = path.resolve(distDir, relPath);

    if (filePath.startsWith(distDir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // SPA fallback to index.html
    const indexFile = path.join(distDir, 'index.html');
    if (fs.existsSync(indexFile)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(indexFile).pipe(res);
      return;
    }
  }

  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('APEX TURBO Multiplayer WebSocket Server (run "npm run build" to serve UI)');
});

const wss = new WebSocketServer({ server, path: '/ws' });

// Heartbeat to keep WebSocket connections alive behind cloud proxies (Render, Railway, Fly)
const heartbeatInterval = setInterval(() => {
  for (const client of wss.clients) {
    if (client.isAlive === false) {
      client.terminate();
      continue;
    }
    client.isAlive = false;
    client.ping();
  }
}, 25000);

wss.on('close', () => clearInterval(heartbeatInterval));

let nextPlayerId = 1;

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  const playerId = `p${nextPlayerId++}`;
  let currentRoom = null;

  send(ws, 'connected', { playerId });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const { type } = msg;

    if (type === 'create_room') {
      leaveCurrentRoom();
      const code = generateRoomCode();
      const room = {
        code,
        hostId: playerId,
        trackId: msg.trackId || 'grand_prix',
        gameType: msg.gameType || 'f1',
        gameMode: msg.gameMode || 'race',
        weather: msg.weather || 'clear',
        fillAi: msg.fillAi !== undefined ? Boolean(msg.fillAi) : true,
        state: 'lobby',
        players: new Map(),
      };
      room.players.set(playerId, {
        id: playerId,
        name: String(msg.name || 'Driver').slice(0, 16),
        color: msg.color || '#1e293b',
        accent: msg.accent || '#ef4444',
        helmet: msg.helmet || '#facc15',
        carClass: msg.carClass || 'speedster',
        ws,
      });
      rooms.set(code, room);
      currentRoom = room;
      send(ws, 'room_joined', { room: serializeRoom(room), playerId });
    } else if (type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        send(ws, 'error', { message: `Room "${code}" not found.` });
        return;
      }
      if (room.players.size >= 6) {
        send(ws, 'error', { message: 'Room is full (max 6 players).' });
        return;
      }
      if (room.state === 'racing') {
        send(ws, 'error', { message: 'Race already in progress in that room.' });
        return;
      }
      leaveCurrentRoom();
      room.players.set(playerId, {
        id: playerId,
        name: String(msg.name || 'Driver').slice(0, 16),
        color: msg.color || '#3b82f6',
        accent: msg.accent || '#f8fafc',
        helmet: msg.helmet || '#facc15',
        carClass: msg.carClass || 'speedster',
        ws,
      });
      currentRoom = room;
      send(ws, 'room_joined', { room: serializeRoom(room), playerId });
      broadcastRoom(room, 'room_state', { room: serializeRoom(room) }, playerId);
    } else if (type === 'update_player') {
      if (!currentRoom) return;
      const p = currentRoom.players.get(playerId);
      if (p) {
        if (msg.name) p.name = String(msg.name).slice(0, 16);
        if (msg.color) p.color = msg.color;
        broadcastRoom(currentRoom, 'room_state', { room: serializeRoom(currentRoom) });
      }
    } else if (type === 'update_track') {
      if (!currentRoom || currentRoom.hostId !== playerId) return;
      currentRoom.trackId = msg.trackId || 'grand_prix';
      broadcastRoom(currentRoom, 'room_state', { room: serializeRoom(currentRoom) });
    } else if (type === 'update_room_options') {
      if (!currentRoom || currentRoom.hostId !== playerId) return;
      if (msg.weather) currentRoom.weather = msg.weather;
      if (msg.gameType) currentRoom.gameType = msg.gameType;
      if (msg.gameMode) currentRoom.gameMode = msg.gameMode;
      if (typeof msg.fillAi === 'boolean') currentRoom.fillAi = msg.fillAi;
      broadcastRoom(currentRoom, 'room_state', { room: serializeRoom(currentRoom) });
    } else if (type === 'arena_event') {
      if (!currentRoom) return;
      broadcastRoom(currentRoom, 'arena_event', { id: playerId, event: msg.event }, playerId);
    } else if (type === 'mode_event') {
      if (!currentRoom) return;
      broadcastRoom(currentRoom, 'mode_event', { id: playerId, event: msg.event }, playerId);
    } else if (type === 'chat') {
      if (!currentRoom) return;
      const p = currentRoom.players.get(playerId);
      const text = String(msg.text || '').trim().slice(0, 60);
      if (p && text) {
        broadcastRoom(currentRoom, 'chat', { id: playerId, name: p.name, text });
      }
    } else if (type === 'powerup_event') {
      if (!currentRoom) return;
      broadcastRoom(currentRoom, 'powerup_event', { id: playerId, event: msg.event }, playerId);
    } else if (type === 'start_race') {
      if (!currentRoom || currentRoom.hostId !== playerId) return;
      currentRoom.state = 'racing';
      broadcastRoom(currentRoom, 'race_start', { room: serializeRoom(currentRoom) });
    } else if (type === 'return_lobby') {
      if (!currentRoom || currentRoom.hostId !== playerId) return;
      currentRoom.state = 'lobby';
      broadcastRoom(currentRoom, 'back_to_lobby', { room: serializeRoom(currentRoom) });
    } else if (type === 'state') {
      if (!currentRoom) return;
      broadcastRoom(
        currentRoom,
        'player_state',
        {
          id: playerId,
          state: msg.state,
        },
        playerId
      );
    } else if (type === 'leave_room') {
      leaveCurrentRoom();
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom();
  });

  function leaveCurrentRoom() {
    if (!currentRoom) return;
    currentRoom.players.delete(playerId);
    if (currentRoom.players.size === 0) {
      rooms.delete(currentRoom.code);
    } else {
      if (currentRoom.hostId === playerId) {
        const nextHost = currentRoom.players.values().next().value;
        currentRoom.hostId = nextHost.id;
      }
      broadcastRoom(currentRoom, 'room_state', { room: serializeRoom(currentRoom) });
    }
    currentRoom = null;
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`APEX TURBO multiplayer server listening on http://localhost:${PORT}`);
});
