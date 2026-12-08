import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { chooseBotAction, isBotTurn } from '../shared/bot';
import { applyAction, createInitialGameState, sanitizeStateForPlayer } from '../shared/engine';
import { ClientAction, Color, GameSettings, GameState } from '../shared/types';

interface PlayerSeat {
  token: string;
  name: string;
  ws: WebSocket | null;
  connected: boolean;
}

interface Room {
  id: string;
  settings: GameSettings;
  seats: Record<Color, PlayerSeat | null>;
  spectators: Set<WebSocket>;
  state: GameState;
  rematchVotes: Set<Color>;
  lastActivity: number;
  isBotRoom: boolean;
  botColor: Color | null;
  botTimer: ReturnType<typeof setTimeout> | null;
}

const PORT = Number(process.env.PORT || 3001);
const app = express();
app.use(express.json());

const rooms = new Map<string, Room>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function generateToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

function broadcastRoom(room: Room) {
  const seatsInfo = {
    w: room.seats.w ? { name: room.seats.w.name, connected: room.seats.w.connected } : null,
    b: room.seats.b ? { name: room.seats.b.name, connected: room.seats.b.connected } : null,
  };

  for (const color of ['w', 'b'] as Color[]) {
    const seat = room.seats[color];
    if (seat?.ws && seat.ws.readyState === WebSocket.OPEN) {
      seat.ws.send(
        JSON.stringify({
          type: 'state',
          roomId: room.id,
          isBotRoom: room.isBotRoom,
          seats: seatsInfo,
          rematchVotes: Array.from(room.rematchVotes),
          state: sanitizeStateForPlayer(room.state, color),
        })
      );
    }
  }

  for (const spec of room.spectators) {
    if (spec.readyState === WebSocket.OPEN) {
      spec.send(
        JSON.stringify({
          type: 'state',
          roomId: room.id,
          isBotRoom: room.isBotRoom,
          seats: seatsInfo,
          rematchVotes: Array.from(room.rematchVotes),
          state: sanitizeStateForPlayer(room.state, 'spectator'),
        })
      );
    }
  }
}

function scheduleBotTurn(room: Room) {
  if (!room.isBotRoom || !room.botColor) return;
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  const botColor = room.botColor;
  if (!isBotTurn(room.state, botColor)) return;

  // Ack showdown immediately so human can inspect cards at their own pace
  if (room.state.phase === 'showdown_pause') {
    applyAction(room.state, botColor, { type: 'ack_showdown' });
    broadcastRoom(room);
    return;
  }

  const delay = room.state.phase === 'conflict' ? 700 : 500;
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (!isBotTurn(room.state, botColor)) return;
    const action = chooseBotAction(room.state, botColor);
    if (action) {
      applyAction(room.state, botColor, action);
      broadcastRoom(room);
      scheduleBotTurn(room);
    }
  }, delay);
}

function sendError(ws: WebSocket, message: string) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'error', message }));
  }
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

// Serve static built client if present
const clientDist = path.resolve(process.cwd(), 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientMeta {
  roomId: string | null;
  color: Color | 'spectator' | null;
  token: string | null;
}

const clientMeta = new WeakMap<WebSocket, ClientMeta>();

wss.on('connection', (ws) => {
  clientMeta.set(ws, { roomId: null, color: null, token: null });

  ws.on('message', (raw) => {
    let msg: any;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      sendError(ws, 'Некорректный формат сообщения.');
      return;
    }

    const meta = clientMeta.get(ws)!;

    if (msg.type === 'create_room') {
      const mode = msg.mode === '6x6' ? '6x6' : '8x8';
      const queenBonus = msg.queenBonus !== false;
      const preferredColor: 'w' | 'b' | 'random' =
        msg.color === 'w' || msg.color === 'b' ? msg.color : 'random';
      const assignedColor: Color =
        preferredColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : preferredColor;
      const name = String(msg.name || 'Игрок 1').trim().slice(0, 20) || 'Игрок 1';

      const settings: GameSettings = {
        mode,
        queenBonus,
        startingStack: 1000,
        ante: 10,
      };
      const roomId = generateRoomCode();
      const token = generateToken();
      const room: Room = {
        id: roomId,
        settings,
        seats: { w: null, b: null },
        spectators: new Set(),
        state: createInitialGameState(settings),
        rematchVotes: new Set(),
        lastActivity: Date.now(),
        isBotRoom: false,
        botColor: null,
        botTimer: null,
      };
      room.seats[assignedColor] = { token, name, ws, connected: true };
      rooms.set(roomId, room);

      meta.roomId = roomId;
      meta.color = assignedColor;
      meta.token = token;

      ws.send(JSON.stringify({ type: 'joined', roomId, color: assignedColor, token }));
      broadcastRoom(room);
      return;
    }

    if (msg.type === 'create_bot_room') {
      const mode = msg.mode === '6x6' ? '6x6' : '8x8';
      const queenBonus = msg.queenBonus !== false;
      const preferredColor: 'w' | 'b' | 'random' =
        msg.color === 'w' || msg.color === 'b' ? msg.color : 'random';
      const humanColor: Color =
        preferredColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : preferredColor;
      const botColor: Color = humanColor === 'w' ? 'b' : 'w';
      const name = String(msg.name || 'Игрок').trim().slice(0, 20) || 'Игрок';

      const settings: GameSettings = {
        mode,
        queenBonus,
        startingStack: 1000,
        ante: 10,
      };
      const roomId = generateRoomCode();
      const token = generateToken();
      const room: Room = {
        id: roomId,
        settings,
        seats: { w: null, b: null },
        spectators: new Set(),
        state: createInitialGameState(settings),
        rematchVotes: new Set(),
        lastActivity: Date.now(),
        isBotRoom: true,
        botColor,
        botTimer: null,
      };
      room.seats[humanColor] = { token, name, ws, connected: true };
      room.seats[botColor] = { token: 'BOT', name: 'Бот 🤖', ws: null, connected: true };
      rooms.set(roomId, room);

      meta.roomId = roomId;
      meta.color = humanColor;
      meta.token = token;

      ws.send(JSON.stringify({ type: 'joined', roomId, color: humanColor, token }));
      broadcastRoom(room);
      scheduleBotTurn(room);
      return;
    }

    if (msg.type === 'join_room') {
      const roomId = String(msg.roomId || '').trim().toUpperCase();
      const room = rooms.get(roomId);
      if (!room) {
        sendError(ws, `Комната ${roomId} не найдена.`);
        return;
      }
      room.lastActivity = Date.now();
      const providedToken = typeof msg.token === 'string' ? msg.token : null;
      const name = String(msg.name || 'Игрок 2').trim().slice(0, 20) || 'Игрок 2';

      // Reconnect by token
      if (providedToken) {
        for (const c of ['w', 'b'] as Color[]) {
          const seat = room.seats[c];
          if (seat && seat.token === providedToken) {
            seat.ws = ws;
            seat.connected = true;
            meta.roomId = roomId;
            meta.color = c;
            meta.token = providedToken;
            ws.send(JSON.stringify({ type: 'joined', roomId, color: c, token: providedToken }));
            broadcastRoom(room);
            return;
          }
        }
      }

      // Take open seat
      const openColor: Color | null = !room.seats.w ? 'w' : !room.seats.b ? 'b' : null;
      if (openColor) {
        const token = generateToken();
        room.seats[openColor] = { token, name, ws, connected: true };
        meta.roomId = roomId;
        meta.color = openColor;
        meta.token = token;
        ws.send(JSON.stringify({ type: 'joined', roomId, color: openColor, token }));
        broadcastRoom(room);
        return;
      }

      // Join as spectator
      room.spectators.add(ws);
      meta.roomId = roomId;
      meta.color = 'spectator';
      meta.token = null;
      ws.send(JSON.stringify({ type: 'joined', roomId, color: 'spectator', token: null }));
      broadcastRoom(room);
      return;
    }

    // Actions inside a room
    if (!meta.roomId) {
      sendError(ws, 'Вы не находитесь в комнате.');
      return;
    }
    const room = rooms.get(meta.roomId);
    if (!room) {
      sendError(ws, 'Комната больше не существует.');
      return;
    }
    room.lastActivity = Date.now();

    if (msg.type === 'action') {
      if (meta.color !== 'w' && meta.color !== 'b') {
        sendError(ws, 'Наблюдатели не могут делать ходы.');
        return;
      }
      if (!room.seats.w || !room.seats.b) {
        sendError(ws, 'Ожидаем подключения второго игрока.');
        return;
      }
      const action = msg.action as ClientAction;
      const result = applyAction(room.state, meta.color, action);
      if (!result.ok) {
        sendError(ws, result.error || 'Недопустимое действие.');
        return;
      }
      broadcastRoom(room);
      scheduleBotTurn(room);
      return;
    }

    if (msg.type === 'rematch') {
      if (meta.color !== 'w' && meta.color !== 'b') return;
      if (room.state.phase !== 'game_over') return;
      room.rematchVotes.add(meta.color);
      if (room.isBotRoom && room.botColor) {
        room.rematchVotes.add(room.botColor);
      }
      if (room.rematchVotes.has('w') && room.rematchVotes.has('b')) {
        // Swap colors for fairness
        const oldW = room.seats.w;
        const oldB = room.seats.b;
        room.seats.w = oldB;
        room.seats.b = oldW;
        if (room.isBotRoom && room.botColor) {
          room.botColor = room.botColor === 'w' ? 'b' : 'w';
        }
        room.rematchVotes.clear();
        room.state = createInitialGameState(room.settings);

        for (const c of ['w', 'b'] as Color[]) {
          const seat = room.seats[c];
          if (seat?.ws && seat.ws.readyState === WebSocket.OPEN) {
            const seatMeta = clientMeta.get(seat.ws);
            if (seatMeta) seatMeta.color = c;
            seat.ws.send(
              JSON.stringify({ type: 'joined', roomId: room.id, color: c, token: seat.token })
            );
          }
        }
      }
      broadcastRoom(room);
      scheduleBotTurn(room);
      return;
    }
  });

  ws.on('close', () => {
    const meta = clientMeta.get(ws);
    if (!meta?.roomId) return;
    const room = rooms.get(meta.roomId);
    if (!room) return;

    if (meta.color === 'w' || meta.color === 'b') {
      const seat = room.seats[meta.color];
      if (seat && seat.ws === ws) {
        seat.connected = false;
        seat.ws = null;
      }
    } else {
      room.spectators.delete(ws);
    }
    broadcastRoom(room);
  });
});

// Cleanup inactive rooms older than 3 hours
setInterval(() => {
  const cutoff = Date.now() - 3 * 60 * 60 * 1000;
  for (const [id, room] of rooms.entries()) {
    if (room.lastActivity < cutoff) {
      rooms.delete(id);
    }
  }
}, 15 * 60 * 1000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Shahoker server listening on http://localhost:${PORT}`);
});
