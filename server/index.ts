import crypto from 'node:crypto';
import fs from 'node:fs';
import http, { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMove, createInitialState, GameState, GameStatus, getLegalMovesForPiece, getWinner } from '../src/core/rules';
import { Cell, Player } from '../src/core/topology';
import { GameDatabase, PlayerRow, RemoteAppConfigRecord, RoomRow, verifyPassword } from './db';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
function resolveProjectRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '..', '..'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'admin', 'index.html'))) {
      return dir;
    }
  }
  return path.resolve(__dirname, '..');
}
const PROJECT_ROOT = resolveProjectRoot();

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const PROVINCE_BASE_SCORES: Record<string, number> = {
  广东: 128450,
  浙江: 124920,
  江苏: 121680,
  四川: 116340,
  北京: 109820,
  上海: 108410,
  山东: 104290,
  福建: 99860,
  湖北: 96430,
  湖南: 93710,
};

const SESSION_SECRET = process.env.ADMIN_JWT_SECRET || 'butterfly-chess-v2-admin-secret-change-in-prod';

function signAdminToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + 24 * 3600 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string | undefined): { username: string } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { u: string; exp: number };
    if (!parsed.u || parsed.exp < Date.now()) return null;
    return { username: parsed.u };
  } catch {
    return null;
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Cache-Control': 'no-store',
  });
  res.end(json);
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 1024 * 512) {
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res: ServerResponse, filePath: string): boolean {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return false;
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

export interface ButterflyServerInstance {
  server: http.Server;
  db: GameDatabase;
  close(): Promise<void>;
}

export function createButterflyServer(opts?: {
  dbPath?: string;
  staticWebDir?: string;
  adminDir?: string;
}): ButterflyServerInstance {
  const dbPath = opts?.dbPath ?? process.env.DB_PATH ?? path.join(PROJECT_ROOT, 'server', 'data', 'butterfly_chess.sqlite');
  const staticWebDir = opts?.staticWebDir ?? path.join(PROJECT_ROOT, 'docs');
  const adminDir = opts?.adminDir ?? path.join(PROJECT_ROOT, 'admin');
  const db = new GameDatabase(dbPath);
  const startTime = Date.now();

  // Real-time SSE room subscribers for <20ms online move/join/emote push
  const roomStreams = new Map<string, Set<ServerResponse>>();

  const formatRoomSnapshot = (row: RoomRow) => {
    let board: Cell[] = [];
    try {
      const parsed = JSON.parse(row.board_json);
      if (Array.isArray(parsed) && parsed.length === 19) board = parsed as Cell[];
    } catch {
      board = [];
    }
    if (board.length !== 19) {
      board = [...createInitialState(1).board];
    }
    let lastMove = null;
    if (row.last_move_json) {
      try {
        lastMove = JSON.parse(row.last_move_json);
      } catch {
        lastMove = null;
      }
    }
    let emote = null;
    if (row.emote_json) {
      try {
        emote = JSON.parse(row.emote_json);
      } catch {
        emote = null;
      }
    }
    return {
      ...row,
      board,
      last_move: lastMove,
      emote,
      server_now: Date.now(),
    };
  };

  const getRoomRow = (code: string): RoomRow | undefined =>
    db.db.prepare('SELECT * FROM rooms WHERE room_code = ?').get(code) as RoomRow | undefined;

  const broadcastRoom = (code: string): void => {
    const subs = roomStreams.get(code);
    if (!subs || subs.size === 0) return;
    const row = getRoomRow(code);
    if (!row) {
      for (const s of subs) {
        try {
          s.write(`event: room_closed\ndata: ${JSON.stringify({ room_code: code })}\n\n`);
          s.end();
        } catch {
          // ignore
        }
      }
      roomStreams.delete(code);
      return;
    }
    const payload = `event: room_state\ndata: ${JSON.stringify(formatRoomSnapshot(row))}\n\n`;
    for (const s of subs) {
      try {
        s.write(payload);
      } catch {
        subs.delete(s);
      }
    }
  };

  const sseHeartbeat = setInterval(() => {
    for (const subs of roomStreams.values()) {
      for (const s of subs) {
        try {
          s.write(': ping\n\n');
        } catch {
          subs.delete(s);
        }
      }
    }
  }, 20000);
  if (typeof sseHeartbeat.unref === 'function') sseHeartbeat.unref();

  const rowToGameState = (row: RoomRow): GameState => {
    const snap = formatRoomSnapshot(row);
    return {
      board: [...snap.board],
      currentPlayer: (row.current_player === 2 ? 2 : 1) as Player,
      comboPiece: row.combo_piece === null || row.combo_piece === undefined ? null : Number(row.combo_piece),
      comboCount: Number(row.combo_count || 0),
      turnCount: Number(row.turn_count || 0),
      movesSinceCapture: Number(row.moves_since_capture || 0),
      p1Captured: Number(row.p1_captured || 0),
      p2Captured: Number(row.p2_captured || 0),
      status: (row.game_status || 'playing') as GameStatus,
      lastMove: snap.last_move
        ? {
            from: snap.last_move.from,
            to: snap.last_move.to,
            captured: snap.last_move.captured ?? undefined,
          }
        : null,
      positionHistory: {},
    };
  };

  const recordOnlineMatchSummary = (row: RoomRow, winnerSeat: 0 | 1 | 2): void => {
    const now = Date.now();
    const durationSec = row.match_started_at > 0 ? Math.max(1, Math.round((now - row.match_started_at) / 1000)) : 1;
    const ins = db.db.prepare(`
      INSERT INTO match_records (
        player_id, player_nickname, mode, level_id, result, stars, turns, captures,
        max_combo, duration_sec, coins_earned, skin_id, created_at
      ) VALUES (?, ?, 'online_pvp', 0, ?, 0, ?, ?, ?, ?, ?, ?, ?)
    `);
    const p1Res = winnerSeat === 1 ? 'win' : winnerSeat === 2 ? 'loss' : 'draw';
    const p2Res = winnerSeat === 2 ? 'win' : winnerSeat === 1 ? 'loss' : 'draw';
    ins.run(row.host_id, row.host_name, p1Res, row.turn_count, row.p1_captured, Math.max(1, row.combo_count), durationSec, p1Res === 'win' ? 120 : 45, row.theme_id, now);
    if (row.guest_id && row.guest_name) {
      ins.run(row.guest_id, row.guest_name, p2Res, row.turn_count, row.p2_captured, Math.max(1, row.combo_count), durationSec, p2Res === 'win' ? 120 : 45, row.theme_id, now);
    }
  };

  const requireAdmin = (req: IncomingMessage, res: ServerResponse): { username: string } | null => {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const user = verifyAdminToken(token);
    if (!user) {
      sendJson(res, 401, { ok: false, error: '未登录或会话已过期，请重新登录管理后台' });
      return null;
    }
    return user;
  };

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        });
        res.end();
        return;
      }

      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;
      const method = req.method || 'GET';

      // ===================== PUBLIC GAME APIs =====================

      if (method === 'GET' && pathname === '/api/health') {
        const players = (db.db.prepare('SELECT COUNT(*) as c FROM players').get() as { c: number }).c;
        const matches = (db.db.prepare('SELECT COUNT(*) as c FROM match_records').get() as { c: number }).c;
        sendJson(res, 200, {
          ok: true,
          service: 'butterfly-chess-v2-server',
          uptimeSec: Math.round((Date.now() - startTime) / 1000),
          players,
          matches,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/config') {
        const cfg = db.getRemoteConfig();
        const announcements = db.db
          .prepare('SELECT id, title, content, created_at FROM announcements WHERE active = 1 ORDER BY id DESC LIMIT 5')
          .all();
        sendJson(res, 200, { ok: true, config: cfg, announcements });
        return;
      }

      // Login / Register Player (supports real wx.login code exchange when WECHAT_APPID/SECRET configured, or H5 guest id)
      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readBody(req);
        const nickname = String(body.nickname || '蝴蝶棋手').slice(0, 20);
        const province = String(body.province || '广东').slice(0, 12);
        const clientId = String(body.clientId || '').trim();
        const wxCode = String(body.wxCode || '').trim();

        let openid = clientId ? `guest_${clientId}` : `guest_${crypto.randomBytes(6).toString('hex')}`;

        // Real WeChat jscode2session exchange if production credentials are configured
        if (wxCode && process.env.WECHAT_APPID && process.env.WECHAT_APPSECRET) {
          try {
            const wxUrl = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(
              process.env.WECHAT_APPID
            )}&secret=${encodeURIComponent(process.env.WECHAT_APPSECRET)}&js_code=${encodeURIComponent(
              wxCode
            )}&grant_type=authorization_code`;
            const wxRes = await fetch(wxUrl);
            const wxJson = (await wxRes.json()) as { openid?: string };
            if (wxJson.openid) openid = wxJson.openid;
          } catch {
            // fallback to guest openid if offline
          }
        }

        const now = Date.now();
        let row = db.db.prepare('SELECT * FROM players WHERE openid = ?').get(openid) as PlayerRow | undefined;
        if (!row) {
          const newId = `p_${crypto.randomBytes(6).toString('hex')}`;
          db.db
            .prepare(`
              INSERT INTO players (id, openid, nickname, province, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)
            `)
            .run(newId, openid, nickname, province, now, now);
          row = db.db.prepare('SELECT * FROM players WHERE id = ?').get(newId) as PlayerRow;
        }

        if (row.status === 'banned') {
          sendJson(res, 403, { ok: false, error: '该账号已被管理员封禁，请联系客服' });
          return;
        }

        sendJson(res, 200, {
          ok: true,
          playerId: row.id,
          player: row,
          config: db.getRemoteConfig(),
        });
        return;
      }

      // Sync full player profile from client -> DB
      const syncMatch = pathname.match(/^\/api\/player\/([^/]+)\/sync$/);
      if (method === 'PUT' && syncMatch) {
        const playerId = decodeURIComponent(syncMatch[1]);
        const body = await readBody(req);
        const now = Date.now();
        const existing = db.db.prepare('SELECT * FROM players WHERE id = ?').get(playerId) as PlayerRow | undefined;

        const profile = (body.profile as Record<string, unknown>) || body;
        const puzzleStarsObj = (profile.puzzleStars as Record<string, number>) || {};
        const endgameStarsObj = (profile.endgameStars as Record<string, number>) || {};
        const totalCampaignStars = Object.values(puzzleStarsObj).reduce((a, b) => a + Number(b || 0), 0);
        const totalEndgameStars = Object.values(endgameStarsObj).reduce((a, b) => a + Number(b || 0), 0);
        const clearedEndgames = Object.values(endgameStarsObj).filter((v) => Number(v || 0) > 0).length;
        const unlockedThemes = Array.isArray(profile.unlockedThemes) ? profile.unlockedThemes : ['fruit'];

        if (!existing) {
          db.db
            .prepare(`
              INSERT INTO players (
                id, openid, nickname, province, coins, rating, wins, losses, draws, max_combo,
                highest_cleared_level, total_campaign_stars, cleared_endgames, total_endgame_stars,
                selected_theme, unlocked_themes_json, undo_cards, hint_cards, pass_xp,
                weekly_clears, province_today_count, profile_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              playerId,
              `sync_${playerId}`,
              String(profile.nickname || '蝴蝶棋手').slice(0, 20),
              String(profile.province || '广东').slice(0, 12),
              Number(profile.coins ?? 420),
              Number(profile.rating ?? 1120),
              Number(profile.wins ?? 0),
              Number(profile.losses ?? 0),
              Number(profile.draws ?? 0),
              Number(profile.maxCombo ?? 0),
              Number(profile.highestClearedLevel ?? 0),
              totalCampaignStars,
              clearedEndgames,
              totalEndgameStars,
              String(profile.selectedTheme || 'fruit'),
              JSON.stringify(unlockedThemes),
              Number(profile.undoCards ?? 3),
              Number(profile.hintCards ?? 3),
              Number(profile.passXp ?? 35),
              Number(profile.weeklyClears ?? 0),
              Number(profile.provinceTodayCount ?? 0),
              JSON.stringify(profile),
              now,
              now
            );
        } else {
          if (existing.status === 'banned') {
            sendJson(res, 403, { ok: false, error: '账号已封禁' });
            return;
          }
          db.db
            .prepare(`
              UPDATE players SET
                nickname = ?, province = ?, coins = ?, rating = ?, wins = ?, losses = ?, draws = ?,
                max_combo = ?, highest_cleared_level = ?, total_campaign_stars = ?,
                cleared_endgames = ?, total_endgame_stars = ?, selected_theme = ?,
                unlocked_themes_json = ?, undo_cards = ?, hint_cards = ?, pass_xp = ?,
                weekly_clears = ?, province_today_count = ?, profile_json = ?, updated_at = ?
              WHERE id = ?
            `)
            .run(
              String(profile.nickname || existing.nickname).slice(0, 20),
              String(profile.province || existing.province).slice(0, 12),
              Number(profile.coins ?? existing.coins),
              Number(profile.rating ?? existing.rating),
              Number(profile.wins ?? existing.wins),
              Number(profile.losses ?? existing.losses),
              Number(profile.draws ?? existing.draws),
              Number(profile.maxCombo ?? existing.max_combo),
              Number(profile.highestClearedLevel ?? existing.highest_cleared_level),
              totalCampaignStars,
              clearedEndgames,
              totalEndgameStars,
              String(profile.selectedTheme || existing.selected_theme),
              JSON.stringify(unlockedThemes),
              Number(profile.undoCards ?? existing.undo_cards),
              Number(profile.hintCards ?? existing.hint_cards),
              Number(profile.passXp ?? existing.pass_xp),
              Number(profile.weeklyClears ?? existing.weekly_clears),
              Number(profile.provinceTodayCount ?? existing.province_today_count),
              JSON.stringify(profile),
              now,
              playerId
            );
        }

        const updated = db.db.prepare('SELECT * FROM players WHERE id = ?').get(playerId) as PlayerRow;
        sendJson(res, 200, { ok: true, player: updated });
        return;
      }

      // Get player profile
      const getPlayerMatch = pathname.match(/^\/api\/player\/([^/]+)$/);
      if (method === 'GET' && getPlayerMatch) {
        const playerId = decodeURIComponent(getPlayerMatch[1]);
        const row = db.db.prepare('SELECT * FROM players WHERE id = ?').get(playerId) as PlayerRow | undefined;
        if (!row) {
          sendJson(res, 404, { ok: false, error: 'Player not found' });
          return;
        }
        sendJson(res, 200, { ok: true, player: row });
        return;
      }

      // Record match completion
      if (method === 'POST' && pathname === '/api/matches') {
        const body = await readBody(req);
        const now = Date.now();
        const playerId = String(body.playerId || 'anonymous');
        const nickname = String(body.nickname || '蝴蝶棋手').slice(0, 20);
        const info = db.db
          .prepare(`
            INSERT INTO match_records (
              player_id, player_nickname, mode, level_id, result, stars, turns, captures,
              max_combo, duration_sec, coins_earned, skin_id, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            playerId,
            nickname,
            String(body.mode || 'campaign'),
            Number(body.levelId ?? 0),
            String(body.result || 'win'),
            Number(body.stars ?? 0),
            Number(body.turns ?? 0),
            Number(body.captures ?? 0),
            Number(body.maxCombo ?? 0),
            Number(body.durationSec ?? 0),
            Number(body.coinsEarned ?? 0),
            String(body.skinId || 'fruit'),
            now
          );
        sendJson(res, 201, { ok: true, id: Number(info.lastInsertRowid) });
        return;
      }

      // PRD 5.1 Analytics ingestion
      if (method === 'POST' && pathname === '/api/analytics/events') {
        const body = await readBody(req);
        const playerId = String(body.playerId || 'anonymous');
        const list = Array.isArray(body.events)
          ? (body.events as { id: string; params?: Record<string, unknown>; timestamp?: number }[])
          : body.id
            ? [{ id: String(body.id), params: (body.params as Record<string, unknown>) || {}, timestamp: Number(body.timestamp || Date.now()) }]
            : [];
        const ins = db.db.prepare(
          'INSERT INTO analytics_events (player_id, event_id, params_json, created_at) VALUES (?, ?, ?, ?)'
        );
        for (const ev of list.slice(0, 50)) {
          ins.run(playerId, String(ev.id), JSON.stringify(ev.params || {}), Number(ev.timestamp || Date.now()));
        }
        sendJson(res, 201, { ok: true, ingested: list.length });
        return;
      }

      // Real aggregated Leaderboards (province / weekly / top)
      if (method === 'GET' && pathname === '/api/leaderboard') {
        const type = url.searchParams.get('type') || 'province';
        if (type === 'province') {
          const rows = db.db
            .prepare(`
              SELECT province, SUM(province_today_count) as extra_clears, COUNT(*) as player_count
              FROM players WHERE status = 'active' GROUP BY province
            `)
            .all() as { province: string; extra_clears: number; player_count: number }[];
          const extraMap = new Map(rows.map((r) => [r.province, r.extra_clears || 0]));
          const list = Object.entries(PROVINCE_BASE_SCORES)
            .map(([province, base]) => ({
              province,
              totalClears: base + (extraMap.get(province) ?? 0),
            }))
            .sort((a, b) => b.totalClears - a.totalClears)
            .map((r, i) => ({ ...r, rank: i + 1 }));
          sendJson(res, 200, { ok: true, type: 'province', list });
          return;
        }

        const topPlayers = db.db
          .prepare(`
            SELECT id, nickname, province, highest_cleared_level, total_campaign_stars, weekly_clears, rating
            FROM players WHERE status = 'active'
            ORDER BY ${type === 'weekly' ? 'weekly_clears DESC, highest_cleared_level DESC' : 'highest_cleared_level DESC, total_campaign_stars DESC'}
            LIMIT 30
          `)
          .all();
        sendJson(res, 200, { ok: true, type, list: topPlayers });
        return;
      }

      // Friend Team-Up & Real-Time Online PvP Rooms API
      if (method === 'POST' && pathname === '/api/rooms') {
        const body = await readBody(req);
        const now = Date.now();
        const roomCode = String(body.roomCode || (1000 + Math.floor(Math.random() * 9000))).slice(0, 8);
        const hostId = String(body.hostId || 'host_guest');
        const hostName = String(body.hostName || '蝴蝶棋手').slice(0, 20);
        const rulePreset = String(body.rulePreset || 'classic');
        const starterChoice = String(body.starterChoice || 'host');
        const themeId = String(body.themeId || 'fruit');
        const existing = getRoomRow(roomCode);

        if (existing && existing.host_id === hostId && (existing.status === 'waiting' || existing.status === 'ready')) {
          // Host updated room rule/starter/theme while keeping any seated guest intact!
          db.db
            .prepare(`
              UPDATE rooms SET
                host_name = ?, rule_preset = ?, starter_choice = ?, theme_id = ?,
                move_seq = move_seq + 1, updated_at = ?
              WHERE room_code = ?
            `)
            .run(hostName, rulePreset, starterChoice, themeId, now, roomCode);
        } else {
          const initBoard = JSON.stringify(createInitialState(1).board);
          db.db
            .prepare(`
              INSERT INTO rooms (
                room_code, host_id, host_name, guest_id, guest_name, rule_preset, starter_choice, theme_id,
                status, board_json, current_player, combo_piece, combo_count, turn_count, moves_since_capture,
                p1_captured, p2_captured, game_status, winner, win_reason, move_seq, last_move_json, emote_json,
                match_started_at, time_limit_sec, created_at, updated_at
              ) VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, 'waiting', ?, 1, NULL, 0, 0, 0, 0, 0, 'playing', NULL, '', 1, NULL, NULL, 0, 0, ?, ?)
              ON CONFLICT(room_code) DO UPDATE SET
                host_id = excluded.host_id,
                host_name = excluded.host_name,
                guest_id = NULL,
                guest_name = NULL,
                rule_preset = excluded.rule_preset,
                starter_choice = excluded.starter_choice,
                theme_id = excluded.theme_id,
                status = 'waiting',
                board_json = excluded.board_json,
                current_player = 1,
                combo_piece = NULL,
                combo_count = 0,
                turn_count = 0,
                moves_since_capture = 0,
                p1_captured = 0,
                p2_captured = 0,
                game_status = 'playing',
                winner = NULL,
                win_reason = '',
                move_seq = rooms.move_seq + 1,
                last_move_json = NULL,
                emote_json = NULL,
                match_started_at = 0,
                time_limit_sec = 0,
                updated_at = excluded.updated_at
            `)
            .run(roomCode, hostId, hostName, rulePreset, starterChoice, themeId, initBoard, now, now);
        }

        const room = getRoomRow(roomCode)!;
        broadcastRoom(roomCode);
        sendJson(res, 201, { ok: true, mySeat: 1, room: formatRoomSnapshot(room) });
        return;
      }

      const roomJoinMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/join$/);
      if (method === 'POST' && roomJoinMatch) {
        const code = decodeURIComponent(roomJoinMatch[1]);
        const body = await readBody(req);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: '房间不存在或已关闭' });
          return;
        }
        const guestId = String(body.guestId || `guest_${Date.now()}`);
        const guestName = String(body.guestName || '微信好友').slice(0, 20);

        if (guestId === room.host_id) {
          sendJson(res, 200, { ok: true, mySeat: 1, room: formatRoomSnapshot(room) });
          return;
        }
        if (room.guest_id && room.guest_id !== guestId && (room.status === 'playing' || room.status === 'ready')) {
          sendJson(res, 409, { ok: false, error: '该房间已有两位棋手对弈中，请换个房间' });
          return;
        }

        const nextStatus = room.status === 'playing' ? 'playing' : 'ready';
        db.db
          .prepare(
            'UPDATE rooms SET guest_id = ?, guest_name = ?, status = ?, move_seq = move_seq + 1, updated_at = ? WHERE room_code = ?'
          )
          .run(guestId, guestName, nextStatus, Date.now(), code);
        const updated = getRoomRow(code)!;
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, mySeat: 2, room: formatRoomSnapshot(updated) });
        return;
      }

      const roomStartMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/start$/);
      if (method === 'POST' && roomStartMatch) {
        const code = decodeURIComponent(roomStartMatch[1]);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: '房间不存在或已关闭' });
          return;
        }
        if (!room.guest_id) {
          sendJson(res, 400, { ok: false, error: '需等待受邀好友入座后方可开始联机对局' });
          return;
        }
        if (room.status === 'playing') {
          sendJson(res, 200, { ok: true, room: formatRoomSnapshot(room) });
          return;
        }

        const starter: Player =
          room.starter_choice === 'guest'
            ? 2
            : room.starter_choice === 'random'
              ? Math.random() < 0.5
                ? 1
                : 2
              : 1;
        const initState = createInitialState(starter);
        const now = Date.now();
        const timeLimitSec = room.rule_preset === 'timed90' ? 90 : 0;

        db.db
          .prepare(`
            UPDATE rooms SET
              status = 'playing',
              board_json = ?,
              current_player = ?,
              combo_piece = NULL,
              combo_count = 0,
              turn_count = 0,
              moves_since_capture = 0,
              p1_captured = 0,
              p2_captured = 0,
              game_status = 'playing',
              winner = NULL,
              win_reason = '',
              move_seq = move_seq + 1,
              last_move_json = NULL,
              match_started_at = ?,
              time_limit_sec = ?,
              updated_at = ?
            WHERE room_code = ?
          `)
          .run(JSON.stringify(initState.board), starter, now, timeLimitSec, now, code);

        const updated = getRoomRow(code)!;
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }

      const roomMoveMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/move$/);
      if (method === 'POST' && roomMoveMatch) {
        const code = decodeURIComponent(roomMoveMatch[1]);
        const body = await readBody(req);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: '房间不存在或已关闭' });
          return;
        }
        if (room.status !== 'playing') {
          sendJson(res, 409, { ok: false, error: '当前对局尚未开始或已结束', room: formatRoomSnapshot(room) });
          return;
        }

        const playerId = String(body.playerId || '');
        const seat: Player | 0 = playerId === room.host_id ? 1 : playerId === room.guest_id ? 2 : 0;
        if (seat === 0) {
          sendJson(res, 403, { ok: false, error: '你不是该房间的对弈成员' });
          return;
        }
        if (seat !== room.current_player) {
          sendJson(res, 409, { ok: false, error: '还没轮到你落子', room: formatRoomSnapshot(room) });
          return;
        }

        const from = Number(body.from);
        const to = Number(body.to);
        const state = rowToGameState(room);
        const legal = getLegalMovesForPiece(state, from).find((m) => m.to === to);
        if (!legal) {
          sendJson(res, 400, { ok: false, error: '该步落子不符合规则，已同步最新棋盘', room: formatRoomSnapshot(room) });
          return;
        }

        const resMove = applyMove(state, legal);
        const next = resMove.nextState;
        const now = Date.now();
        const nextSeq = room.move_seq + 1;

        let nextRoomStatus: 'playing' | 'finished' = 'playing';
        let winnerSeat: number | null = null;
        let winReason = '';

        // 1. Check room preset: capture5
        if (room.rule_preset === 'capture5' && !resMove.comboContinued) {
          if (next.p1Captured >= 5) {
            nextRoomStatus = 'finished';
            winnerSeat = 1;
            winReason = `先吃 5 子 · ${room.host_name} 胜出！`;
          } else if (next.p2Captured >= 5) {
            nextRoomStatus = 'finished';
            winnerSeat = 2;
            winReason = `先吃 5 子 · ${room.guest_name || '受邀好友'} 胜出！`;
          }
        }

        // 2. Check room preset: timed90 expiration
        if (
          nextRoomStatus === 'playing' &&
          room.time_limit_sec > 0 &&
          room.match_started_at > 0 &&
          now - room.match_started_at >= room.time_limit_sec * 1000
        ) {
          nextRoomStatus = 'finished';
          if (next.p1Captured > next.p2Captured) {
            winnerSeat = 1;
            winReason = `90 秒限时结算 · ${room.host_name} 吃子领先获胜！`;
          } else if (next.p2Captured > next.p1Captured) {
            winnerSeat = 2;
            winReason = `90 秒限时结算 · ${room.guest_name || '受邀好友'} 吃子领先获胜！`;
          } else {
            winnerSeat = 0;
            winReason = '90 秒时间到 · 双方平局！';
          }
        }

        // 3. Check standard board win / stalemate / draw
        if (nextRoomStatus === 'playing' && next.status !== 'playing') {
          nextRoomStatus = 'finished';
          const w = getWinner(next.status);
          if (w === 1) {
            winnerSeat = 1;
            winReason = next.status === 'p1_win_stalemate' ? `${room.host_name} 围堵困毙获胜！` : `${room.host_name} 全歼获胜！`;
          } else if (w === 2) {
            winnerSeat = 2;
            winReason = next.status === 'p2_win_stalemate' ? `${room.guest_name || '受邀好友'} 围堵困毙获胜！` : `${room.guest_name || '受邀好友'} 全歼获胜！`;
          } else {
            winnerSeat = 0;
            winReason = '双方和棋！';
          }
        }

        const lastMovePayload = {
          seq: nextSeq,
          player: seat,
          from: legal.from,
          to: legal.to,
          captured: legal.captured ?? null,
          comboContinued: resMove.comboContinued,
          comboCount: resMove.comboCount,
          ts: now,
        };

        db.db
          .prepare(`
            UPDATE rooms SET
              status = ?,
              board_json = ?,
              current_player = ?,
              combo_piece = ?,
              combo_count = ?,
              turn_count = ?,
              moves_since_capture = ?,
              p1_captured = ?,
              p2_captured = ?,
              game_status = ?,
              winner = ?,
              win_reason = ?,
              move_seq = ?,
              last_move_json = ?,
              updated_at = ?
            WHERE room_code = ?
          `)
          .run(
            nextRoomStatus,
            JSON.stringify(next.board),
            next.currentPlayer,
            next.comboPiece,
            next.comboCount,
            next.turnCount,
            next.movesSinceCapture,
            next.p1Captured,
            next.p2Captured,
            next.status,
            winnerSeat,
            winReason,
            nextSeq,
            JSON.stringify(lastMovePayload),
            now,
            code
          );

        const updated = getRoomRow(code)!;
        if (nextRoomStatus === 'finished' && winnerSeat !== null) {
          recordOnlineMatchSummary(updated, winnerSeat as 0 | 1 | 2);
        }
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }

      const roomEmoteMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/emote$/);
      if (method === 'POST' && roomEmoteMatch) {
        const code = decodeURIComponent(roomEmoteMatch[1]);
        const body = await readBody(req);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: '房间不存在' });
          return;
        }
        const playerId = String(body.playerId || '');
        const seat: Player | 0 = playerId === room.host_id ? 1 : playerId === room.guest_id ? 2 : 0;
        if (seat === 0) {
          sendJson(res, 403, { ok: false, error: '无权发送房间表情' });
          return;
        }
        const text = String(body.text || '').trim().slice(0, 24);
        if (!text) {
          sendJson(res, 400, { ok: false, error: '内容不能为空' });
          return;
        }
        const now = Date.now();
        const emoteObj = { seq: now, player: seat, text, ts: now };
        db.db
          .prepare('UPDATE rooms SET emote_json = ?, updated_at = ? WHERE room_code = ?')
          .run(JSON.stringify(emoteObj), now, code);
        const updated = getRoomRow(code)!;
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }

      const roomResignMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/resign$/);
      if (method === 'POST' && roomResignMatch) {
        const code = decodeURIComponent(roomResignMatch[1]);
        const body = await readBody(req);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: '房间不存在' });
          return;
        }
        const playerId = String(body.playerId || '');
        const seat: Player | 0 = playerId === room.host_id ? 1 : playerId === room.guest_id ? 2 : 0;
        if (seat === 0) {
          sendJson(res, 403, { ok: false, error: '无权操作该房间' });
          return;
        }
        if (room.status === 'finished') {
          sendJson(res, 200, { ok: true, room: formatRoomSnapshot(room) });
          return;
        }
        const winnerSeat: Player = seat === 1 ? 2 : 1;
        const loserName = seat === 1 ? room.host_name : room.guest_name || '受邀好友';
        const winReason = `${loserName} 认输 · 对手获胜！`;
        db.db
          .prepare(`
            UPDATE rooms SET status = 'finished', winner = ?, win_reason = ?, move_seq = move_seq + 1, updated_at = ?
            WHERE room_code = ?
          `)
          .run(winnerSeat, winReason, Date.now(), code);
        const updated = getRoomRow(code)!;
        recordOnlineMatchSummary(updated, winnerSeat);
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }

      const roomRematchMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/rematch$/);
      if (method === 'POST' && roomRematchMatch) {
        const code = decodeURIComponent(roomRematchMatch[1]);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: '房间不存在' });
          return;
        }
        if (!room.guest_id) {
          sendJson(res, 400, { ok: false, error: '好友尚未入座' });
          return;
        }
        const starter: Player =
          room.starter_choice === 'guest'
            ? 2
            : room.starter_choice === 'random'
              ? Math.random() < 0.5
                ? 1
                : 2
              : 1;
        const initState = createInitialState(starter);
        const now = Date.now();
        const timeLimitSec = room.rule_preset === 'timed90' ? 90 : 0;
        db.db
          .prepare(`
            UPDATE rooms SET
              status = 'playing',
              board_json = ?,
              current_player = ?,
              combo_piece = NULL,
              combo_count = 0,
              turn_count = 0,
              moves_since_capture = 0,
              p1_captured = 0,
              p2_captured = 0,
              game_status = 'playing',
              winner = NULL,
              win_reason = '',
              move_seq = move_seq + 1,
              last_move_json = NULL,
              match_started_at = ?,
              time_limit_sec = ?,
              updated_at = ?
            WHERE room_code = ?
          `)
          .run(JSON.stringify(initState.board), starter, now, timeLimitSec, now, code);
        const updated = getRoomRow(code)!;
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }

      const roomStreamMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/stream$/);
      if (method === 'GET' && roomStreamMatch) {
        const code = decodeURIComponent(roomStreamMatch[1]);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: '房间不存在' });
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': '*',
          'X-Accel-Buffering': 'no',
        });
        res.write(`event: room_state\ndata: ${JSON.stringify(formatRoomSnapshot(room))}\n\n`);
        let set = roomStreams.get(code);
        if (!set) {
          set = new Set();
          roomStreams.set(code, set);
        }
        set.add(res);
        req.on('close', () => {
          set?.delete(res);
          if (set && set.size === 0) roomStreams.delete(code);
        });
        return;
      }

      const roomGetMatch = pathname.match(/^\/api\/rooms\/([^/]+)$/);
      if (method === 'GET' && roomGetMatch) {
        const code = decodeURIComponent(roomGetMatch[1]);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: '房间不存在' });
          return;
        }
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(room) });
        return;
      }

      // ===================== ADMIN MANAGEMENT APIs =====================

      if (method === 'POST' && pathname === '/api/admin/login') {
        const body = await readBody(req);
        const username = String(body.username || '').trim();
        const password = String(body.password || '');
        const row = db.db
          .prepare('SELECT username, password_hash, role FROM admin_users WHERE username = ?')
          .get(username) as { username: string; password_hash: string; role: string } | undefined;

        if (!row || !verifyPassword(password, row.password_hash)) {
          sendJson(res, 401, { ok: false, error: '管理员账号或密码错误' });
          return;
        }

        const token = signAdminToken(row.username);
        db.logAdminAction(row.username, 'admin_login', row.username, '登录运营管理后台');
        sendJson(res, 200, { ok: true, token, admin: { username: row.username, role: row.role } });
        return;
      }

      if (pathname.startsWith('/api/admin/')) {
        const admin = requireAdmin(req, res);
        if (!admin) return;

        // 1. Dashboard Overview KPIs, 7-day trend, mode mix & level funnel
        if (method === 'GET' && pathname === '/api/admin/overview') {
          const dayAgo = Date.now() - 24 * 3600 * 1000;
          const totalPlayers = (db.db.prepare('SELECT COUNT(*) as c FROM players').get() as { c: number }).c;
          const activeToday = (db.db.prepare('SELECT COUNT(*) as c FROM players WHERE updated_at >= ?').get(dayAgo) as { c: number }).c;
          const totalMatches = (db.db.prepare('SELECT COUNT(*) as c FROM match_records').get() as { c: number }).c;
          const totalWins = (db.db.prepare("SELECT COUNT(*) as c FROM match_records WHERE result = 'win'").get() as { c: number }).c;
          const adEvents = (db.db.prepare("SELECT COUNT(*) as c FROM analytics_events WHERE event_id = 'ad_show'").get() as { c: number }).c;
          const comboEvents = (db.db.prepare("SELECT COUNT(*) as c FROM analytics_events WHERE event_id = 'combo_jump'").get() as { c: number }).c;
          const activeRooms = (db.db.prepare("SELECT COUNT(*) as c FROM rooms WHERE status != 'finished'").get() as { c: number }).c;

          // 7-day match trend
          const trend: { date: string; matches: number; wins: number }[] = [];
          const nowDate = new Date();
          for (let d = 6; d >= 0; d--) {
            const start = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - d).getTime();
            const end = start + 24 * 3600 * 1000;
            const r = db.db
              .prepare(`
                SELECT COUNT(*) as m, SUM(CASE WHEN result = 'win' THEN 1 ELSE 0 END) as w
                FROM match_records WHERE created_at >= ? AND created_at < ?
              `)
              .get(start, end) as { m: number; w: number | null };
            const dt = new Date(start);
            trend.push({
              date: `${dt.getMonth() + 1}/${dt.getDate()}`,
              matches: r.m || 0,
              wins: r.w || 0,
            });
          }

          const modeMix = db.db
            .prepare('SELECT mode, COUNT(*) as count FROM match_records GROUP BY mode ORDER BY count DESC')
            .all();

          // Level progression funnel (Lv.1, 3, 5, 10, 15, 20, 25, 30)
          const milestones = [1, 3, 5, 10, 15, 20, 25, 30];
          const funnel = milestones.map((lv) => {
            const c = (
              db.db
                .prepare('SELECT COUNT(*) as c FROM players WHERE highest_cleared_level >= ?')
                .get(lv) as { c: number }
            ).c;
            return { level: lv, players: c, pct: totalPlayers > 0 ? Math.round((c / totalPlayers) * 100) : 0 };
          });

          const eventSummaryRows = db.db
            .prepare('SELECT event_id, COUNT(*) as count FROM analytics_events GROUP BY event_id')
            .all() as { event_id: string; count: number }[];
          const eventSummary: Record<string, number> = {
            game_start: 0,
            ad_show: 0,
            combo_jump: 0,
            skin_unlock: 0,
            game_end: 0,
          };
          for (const er of eventSummaryRows) eventSummary[er.event_id] = er.count;

          sendJson(res, 200, {
            ok: true,
            kpis: {
              totalPlayers,
              activeToday,
              totalMatches,
              winRatePct: totalMatches > 0 ? Math.round((totalWins / totalMatches) * 100) : 0,
              adEvents,
              comboEvents,
              activeRooms,
            },
            trend,
            modeMix,
            funnel,
            eventSummary,
            config: db.getRemoteConfig(),
          });
          return;
        }

        // 2. Players Directory + Search + CSV Export + Edit/Grant/Ban
        if (method === 'GET' && pathname === '/api/admin/export/players.csv') {
          const rows = db.db
            .prepare('SELECT id, nickname, province, coins, rating, highest_cleared_level, total_campaign_stars, cleared_endgames, wins, losses, status FROM players ORDER BY updated_at DESC')
            .all() as Record<string, unknown>[];
          const headers = ['ID', '昵称', '省份', '金币', '排位积分', '冲关最高关', '冲关星数', '残局通关', '胜场', '负场', '状态'];
          const keys = ['id', 'nickname', 'province', 'coins', 'rating', 'highest_cleared_level', 'total_campaign_stars', 'cleared_endgames', 'wins', 'losses', 'status'];
          const lines = [
            headers.join(','),
            ...rows.map((r) => keys.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(',')),
          ];
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="butterfly_chess_players.csv"',
          });
          res.end('\uFEFF' + lines.join('\n'));
          return;
        }

        if (method === 'GET' && pathname === '/api/admin/players') {
          const q = (url.searchParams.get('q') || '').trim();
          const status = (url.searchParams.get('status') || '').trim();
          const clauses: string[] = [];
          const params: (string | number)[] = [];
          if (q) {
            clauses.push('(nickname LIKE ? OR id LIKE ? OR province LIKE ?)');
            const like = `%${q}%`;
            params.push(like, like, like);
          }
          if (status === 'active' || status === 'banned') {
            clauses.push('status = ?');
            params.push(status);
          }
          const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
          const rows = db.db
            .prepare(`SELECT * FROM players ${where} ORDER BY updated_at DESC LIMIT 100`)
            .all(...params);
          sendJson(res, 200, { ok: true, players: rows });
          return;
        }

        const adminPlayerMatch = pathname.match(/^\/api\/admin\/players\/([^/]+)$/);
        if (method === 'PATCH' && adminPlayerMatch) {
          const playerId = decodeURIComponent(adminPlayerMatch[1]);
          const existing = db.db.prepare('SELECT * FROM players WHERE id = ?').get(playerId) as PlayerRow | undefined;
          if (!existing) {
            sendJson(res, 404, { ok: false, error: '玩家不存在' });
            return;
          }
          const body = await readBody(req);
          const nextCoins = body.coinsDelta !== undefined ? Math.max(0, existing.coins + Number(body.coinsDelta)) : body.coins !== undefined ? Math.max(0, Number(body.coins)) : existing.coins;
          const nextUndo = body.undoCards !== undefined ? Math.max(0, Number(body.undoCards)) : existing.undo_cards;
          const nextHint = body.hintCards !== undefined ? Math.max(0, Number(body.hintCards)) : existing.hint_cards;
          const nextStatus = body.status === 'banned' || body.status === 'active' ? body.status : existing.status;
          const nextProvince = body.province ? String(body.province).slice(0, 12) : existing.province;
          let themes: string[] = [];
          try {
            themes = JSON.parse(existing.unlocked_themes_json);
          } catch {
            themes = ['fruit'];
          }
          if (body.unlockTheme && typeof body.unlockTheme === 'string' && !themes.includes(body.unlockTheme)) {
            themes.push(body.unlockTheme);
          }

          db.db
            .prepare(`
              UPDATE players SET coins = ?, undo_cards = ?, hint_cards = ?, status = ?, province = ?, unlocked_themes_json = ?, updated_at = ?
              WHERE id = ?
            `)
            .run(nextCoins, nextUndo, nextHint, nextStatus, nextProvince, JSON.stringify(themes), Date.now(), playerId);

          db.logAdminAction(
            admin.username,
            'update_player',
            `${existing.nickname} (${playerId})`,
            `金币:${existing.coins}->${nextCoins}, 状态:${nextStatus}${body.unlockTheme ? `, 解锁皮肤:${body.unlockTheme}` : ''}`
          );
          const updated = db.db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
          sendJson(res, 200, { ok: true, player: updated });
          return;
        }

        // 3. Match records & Rooms monitor
        if (method === 'GET' && pathname === '/api/admin/matches') {
          const mode = (url.searchParams.get('mode') || '').trim();
          const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit') || 60)));
          const rows = mode
            ? db.db.prepare('SELECT * FROM match_records WHERE mode = ? ORDER BY created_at DESC LIMIT ?').all(mode, limit)
            : db.db.prepare('SELECT * FROM match_records ORDER BY created_at DESC LIMIT ?').all(limit);
          sendJson(res, 200, { ok: true, matches: rows });
          return;
        }

        if (method === 'GET' && pathname === '/api/admin/rooms') {
          const rooms = db.db.prepare('SELECT * FROM rooms ORDER BY updated_at DESC LIMIT 50').all();
          sendJson(res, 200, { ok: true, rooms });
          return;
        }

        const adminRoomDel = pathname.match(/^\/api\/admin\/rooms\/([^/]+)$/);
        if (method === 'DELETE' && adminRoomDel) {
          const code = decodeURIComponent(adminRoomDel[1]);
          db.db.prepare('DELETE FROM rooms WHERE room_code = ?').run(code);
          broadcastRoom(code);
          db.logAdminAction(admin.username, 'close_room', `#${code}`, '管理员强制解散约战房间');
          sendJson(res, 200, { ok: true });
          return;
        }

        // 4. Analytics event stream
        if (method === 'GET' && pathname === '/api/admin/analytics') {
          const eventId = (url.searchParams.get('eventId') || '').trim();
          const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit') || 80)));
          const rows = eventId
            ? db.db.prepare('SELECT * FROM analytics_events WHERE event_id = ? ORDER BY created_at DESC LIMIT ?').all(eventId, limit)
            : db.db.prepare('SELECT * FROM analytics_events ORDER BY created_at DESC LIMIT ?').all(limit);
          const summaryRows = db.db
            .prepare('SELECT event_id, COUNT(*) as count FROM analytics_events GROUP BY event_id')
            .all() as { event_id: string; count: number }[];
          sendJson(res, 200, { ok: true, events: rows, summary: summaryRows });
          return;
        }

        // 5. Remote Config & Announcements
        if (method === 'GET' && pathname === '/api/admin/config') {
          sendJson(res, 200, { ok: true, config: db.getRemoteConfig() });
          return;
        }

        if (method === 'PUT' && pathname === '/api/admin/config') {
          const body = await readBody(req);
          const saved = db.saveRemoteConfig(body as Partial<RemoteAppConfigRecord>);
          db.logAdminAction(
            admin.username,
            'update_remote_config',
            'app_config',
            `ad_enabled=${saved.ad_enabled}, daily_ad_limit=${saved.daily_ad_limit}, maintenance=${saved.maintenance_mode}`
          );
          sendJson(res, 200, { ok: true, config: saved });
          return;
        }

        if (method === 'GET' && pathname === '/api/admin/announcements') {
          const list = db.db.prepare('SELECT * FROM announcements ORDER BY id DESC LIMIT 30').all();
          sendJson(res, 200, { ok: true, announcements: list });
          return;
        }

        if (method === 'POST' && pathname === '/api/admin/announcements') {
          const body = await readBody(req);
          const title = String(body.title || '').trim();
          const content = String(body.content || '').trim();
          if (!title || !content) {
            sendJson(res, 400, { ok: false, error: '公告标题与内容不能为空' });
            return;
          }
          const info = db.db
            .prepare('INSERT INTO announcements (title, content, active, created_at) VALUES (?, ?, 1, ?)')
            .run(title, content, Date.now());
          db.logAdminAction(admin.username, 'create_announcement', title, content.slice(0, 60));
          sendJson(res, 201, { ok: true, id: Number(info.lastInsertRowid) });
          return;
        }

        const annDel = pathname.match(/^\/api\/admin\/announcements\/(\d+)$/);
        if (method === 'DELETE' && annDel) {
          const id = Number(annDel[1]);
          db.db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
          db.logAdminAction(admin.username, 'delete_announcement', `#${id}`, '删除公告');
          sendJson(res, 200, { ok: true });
          return;
        }

        // 6. Admin Audit Logs
        if (method === 'GET' && pathname === '/api/admin/audit-logs') {
          const logs = db.db.prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 80').all();
          sendJson(res, 200, { ok: true, logs });
          return;
        }

        sendJson(res, 404, { ok: false, error: 'Admin API endpoint not found' });
        return;
      }

      // ===================== STATIC ADMIN DASHBOARD & GAME H5 =====================

      if (pathname === '/admin' || pathname === '/admin/') {
        if (serveStaticFile(res, path.join(adminDir, 'index.html'))) return;
      }
      if (pathname.startsWith('/admin/')) {
        const rel = pathname.slice('/admin/'.length);
        const safePath = path.resolve(adminDir, rel);
        if (safePath.startsWith(adminDir) && serveStaticFile(res, safePath)) return;
      }

      // Serve game H5 at /
      const relWeb = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const webFile = path.resolve(staticWebDir, relWeb);
      if (webFile.startsWith(staticWebDir) && serveStaticFile(res, webFile)) return;

      sendJson(res, 404, { ok: false, error: 'Not Found' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal Server Error';
      sendJson(res, 500, { ok: false, error: msg });
    }
  });

  return {
    server,
    db,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(sseHeartbeat);
        for (const subs of roomStreams.values()) {
          for (const s of subs) {
            try {
              s.end();
            } catch {
              // ignore
            }
          }
        }
        roomStreams.clear();
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

// Run directly when executed as main entry point (skip when bundled into tests or NO_AUTO_LISTEN=1)
const entryBase = process.argv[1] ? path.basename(process.argv[1]) : '';
const isDirectRun =
  Boolean(process.argv[1]) &&
  !entryBase.includes('.test.') &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun && process.env.NO_AUTO_LISTEN !== '1') {
  const port = Number(process.env.PORT || 3200);
  const host = process.env.HOST || '0.0.0.0';
  const app = createButterflyServer();
  app.server.listen(port, host, () => {
    console.log(`[butterfly-chess-server] Running on http://${host}:${port}`);
    console.log(`  - H5 Game Preview:     http://localhost:${port}/`);
    console.log(`  - Admin Dashboard:     http://localhost:${port}/admin`);
    console.log(`  - Health Endpoint:     http://localhost:${port}/api/health`);
  });
}
