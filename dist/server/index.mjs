// server/index.ts
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import http from "node:http";
import path2 from "node:path";
import { fileURLToPath } from "node:url";

// src/core/topology.ts
var LINES = [
  // Horizontal crossbars
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [10, 11, 12],
  [13, 14, 15],
  [16, 17, 18],
  // Radiating lines through center hub (9)
  [0, 3, 6, 9, 12, 15, 18],
  // Top-left wing edge -> Center -> Bottom-right wing edge
  [1, 4, 7, 9, 11, 14, 17],
  // Center vertical spine
  [2, 5, 8, 9, 10, 13, 16]
  // Top-right wing edge -> Center -> Bottom-left wing edge
];
var OUTER_EDGE_KEYS = /* @__PURE__ */ new Set([
  "0-1",
  "1-2",
  "16-17",
  "17-18",
  "0-3",
  "3-6",
  "6-9",
  "9-12",
  "12-15",
  "15-18",
  "2-5",
  "5-8",
  "8-9",
  "9-10",
  "10-13",
  "13-16"
]);
function edgeKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}
var ADJACENTS = (() => {
  const map = Array.from({ length: 19 }, () => /* @__PURE__ */ new Set());
  for (const line of LINES) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      map[a].add(b);
      map[b].add(a);
    }
  }
  return map.map((s) => Array.from(s).sort((x, y) => x - y));
})();
var JUMPS = (() => {
  const map = Array.from({ length: 19 }, () => []);
  const seen = /* @__PURE__ */ new Set();
  for (const line of LINES) {
    for (let i = 0; i < line.length - 2; i++) {
      const a = line[i];
      const mid = line[i + 1];
      const c = line[i + 2];
      const k1 = `${a}-${mid}-${c}`;
      if (!seen.has(k1)) {
        seen.add(k1);
        map[a].push({ over: mid, to: c });
      }
      const k2 = `${c}-${mid}-${a}`;
      if (!seen.has(k2)) {
        seen.add(k2);
        map[c].push({ over: mid, to: a });
      }
    }
  }
  return map;
})();
var EDGES = (() => {
  const seen = /* @__PURE__ */ new Set();
  const edges = [];
  for (const line of LINES) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      const k = edgeKey(a, b);
      if (!seen.has(k)) {
        seen.add(k);
        edges.push({ a, b, isOuter: OUTER_EDGE_KEYS.has(k) });
      }
    }
  }
  return edges;
})();

// src/core/rules.ts
var DRAW_NO_CAPTURE_LIMIT = 30;
function opponentOf(p) {
  return p === 1 ? 2 : 1;
}
function createInitialBoard() {
  const board = new Array(19).fill(0);
  for (let i = 0; i <= 8; i++) board[i] = 2;
  board[9] = 0;
  for (let i = 10; i <= 18; i++) board[i] = 1;
  return board;
}
function boardHash(board, player) {
  return `${player}:${board.join("")}`;
}
function createInitialState(startingPlayer = 1, customBoard) {
  const board = customBoard ? [...customBoard] : createInitialBoard();
  const initialHash = boardHash(board, startingPlayer);
  const state = {
    board,
    currentPlayer: startingPlayer,
    comboPiece: null,
    comboCount: 0,
    turnCount: 0,
    movesSinceCapture: 0,
    p1Captured: 0,
    p2Captured: 0,
    positionHistory: { [initialHash]: 1 },
    status: "playing",
    lastMove: null
  };
  state.status = evaluateStatus(state);
  return state;
}
function cloneState(s) {
  return {
    ...s,
    board: [...s.board],
    positionHistory: { ...s.positionHistory },
    lastMove: s.lastMove ? { ...s.lastMove } : null
  };
}
function countPieces(board, player) {
  let count = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === player) count++;
  }
  return count;
}
function getJumpMovesFrom(board, from, player) {
  if (board[from] !== player) return [];
  const enemy = opponentOf(player);
  const res = [];
  for (const j of JUMPS[from]) {
    if (board[j.over] === enemy && board[j.to] === 0) {
      res.push({ from, to: j.to, captured: j.over });
    }
  }
  return res;
}
function getSimpleMovesFrom(board, from, player) {
  if (board[from] !== player) return [];
  const res = [];
  for (const to of ADJACENTS[from]) {
    if (board[to] === 0) {
      res.push({ from, to });
    }
  }
  return res;
}
function getLegalMovesForPiece(state, from) {
  if (state.status !== "playing") return [];
  if (state.board[from] !== state.currentPlayer) return [];
  if (state.comboPiece !== null) {
    if (from !== state.comboPiece) return [];
    return getJumpMovesFrom(state.board, from, state.currentPlayer);
  }
  const jumps = getJumpMovesFrom(state.board, from, state.currentPlayer);
  const simples = getSimpleMovesFrom(state.board, from, state.currentPlayer);
  return [...jumps, ...simples];
}
function evaluateStatus(state) {
  const p1Count = countPieces(state.board, 1);
  const p2Count = countPieces(state.board, 2);
  if (p2Count === 0) return "p1_win_annihilation";
  if (p1Count === 0) return "p2_win_annihilation";
  if (state.comboPiece === null) {
    let hasMove = false;
    for (let i = 0; i < 19; i++) {
      if (state.board[i] === state.currentPlayer) {
        if (getJumpMovesFrom(state.board, i, state.currentPlayer).length > 0 || getSimpleMovesFrom(state.board, i, state.currentPlayer).length > 0) {
          hasMove = true;
          break;
        }
      }
    }
    if (!hasMove) {
      return state.currentPlayer === 1 ? "p2_win_stalemate" : "p1_win_stalemate";
    }
    if (state.movesSinceCapture >= DRAW_NO_CAPTURE_LIMIT * 2) {
      return "draw_30_moves";
    }
    const h = boardHash(state.board, state.currentPlayer);
    if ((state.positionHistory[h] ?? 0) >= 3) {
      return "draw_repetition";
    }
  }
  return "playing";
}
function applyMove(state, action) {
  const legal = getLegalMovesForPiece(state, action.from).find(
    (m) => m.to === action.to && m.captured === action.captured
  );
  if (!legal) {
    throw new Error(`Illegal move from ${action.from} to ${action.to}`);
  }
  const next = cloneState(state);
  const player = state.currentPlayer;
  next.board[action.from] = 0;
  next.board[action.to] = player;
  next.lastMove = { ...action };
  const wasCapture = action.captured !== void 0;
  let comboContinued = false;
  let totalCombo = state.comboCount;
  if (wasCapture) {
    next.board[action.captured] = 0;
    next.movesSinceCapture = 0;
    totalCombo = state.comboCount + 1;
    if (player === 1) next.p1Captured += 1;
    else next.p2Captured += 1;
    const enemyLeft = countPieces(next.board, opponentOf(player));
    const furtherJumps = enemyLeft > 0 ? getJumpMovesFrom(next.board, action.to, player) : [];
    if (furtherJumps.length > 0) {
      next.comboPiece = action.to;
      next.comboCount = totalCombo;
      comboContinued = true;
    } else {
      next.comboPiece = null;
      next.comboCount = 0;
      next.turnCount += 1;
      next.currentPlayer = opponentOf(player);
      const h = boardHash(next.board, next.currentPlayer);
      next.positionHistory[h] = (next.positionHistory[h] ?? 0) + 1;
    }
  } else {
    next.comboPiece = null;
    next.comboCount = 0;
    next.turnCount += 1;
    next.movesSinceCapture += 1;
    next.currentPlayer = opponentOf(player);
    const h = boardHash(next.board, next.currentPlayer);
    next.positionHistory[h] = (next.positionHistory[h] ?? 0) + 1;
  }
  next.status = evaluateStatus(next);
  return {
    nextState: next,
    wasCapture,
    comboContinued,
    comboCount: totalCombo
  };
}
function getWinner(status) {
  switch (status) {
    case "p1_win_annihilation":
    case "p1_win_stalemate":
      return 1;
    case "p2_win_annihilation":
    case "p2_win_stalemate":
      return 2;
    case "draw_30_moves":
    case "draw_repetition":
      return "draw";
    default:
      return null;
  }
}

// server/db.ts
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
var DEFAULT_REMOTE_CONFIG = {
  app_version: "1.0.0",
  remote_phase: "V1_GROWTH_NO_AD",
  ad_enabled: false,
  daily_ad_limit: 15,
  maintenance_mode: false,
  notice_banner: "\u6B22\u8FCE\u4F53\u9A8C\u300A\u8774\u8776\u68CB 2.0\u300B\u5B8C\u6574\u7248 30 \u5173\u51B2\u5173\u4E0E 12 \u5173\u6B8B\u5C40\u6311\u6218\uFF0C\u9080\u597D\u53CB\u7EC4\u5C40\u53CC\u500D\u5F00\u5FC3\uFF01",
  ad_unit_ids: {
    SL_SETTLEMENT_ROULETTE: "adunit-butterfly-roulette-reserved",
    SL_IN_GAME_HINT: "adunit-butterfly-hint-reserved",
    SL_IN_GAME_UNDO: "adunit-butterfly-undo-reserved",
    SL_BOSS_SKIP_OR_REVIVE: "adunit-butterfly-boss-reserved"
  }
};
function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString("hex");
}
function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = hashPassword(password, salt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(candidate, "hex"));
}
var GameDatabase = class {
  constructor(dbPath) {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
    this.seedDefaults();
  }
  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        openid TEXT UNIQUE NOT NULL,
        nickname TEXT NOT NULL,
        province TEXT NOT NULL DEFAULT '\u5E7F\u4E1C',
        coins INTEGER NOT NULL DEFAULT 420,
        rating INTEGER NOT NULL DEFAULT 1120,
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        draws INTEGER NOT NULL DEFAULT 0,
        max_combo INTEGER NOT NULL DEFAULT 0,
        highest_cleared_level INTEGER NOT NULL DEFAULT 0,
        total_campaign_stars INTEGER NOT NULL DEFAULT 0,
        cleared_endgames INTEGER NOT NULL DEFAULT 0,
        total_endgame_stars INTEGER NOT NULL DEFAULT 0,
        selected_theme TEXT NOT NULL DEFAULT 'fruit',
        unlocked_themes_json TEXT NOT NULL DEFAULT '["fruit"]',
        undo_cards INTEGER NOT NULL DEFAULT 3,
        hint_cards INTEGER NOT NULL DEFAULT 3,
        pass_xp INTEGER NOT NULL DEFAULT 35,
        weekly_clears INTEGER NOT NULL DEFAULT 0,
        province_today_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        profile_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS match_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id TEXT NOT NULL,
        player_nickname TEXT NOT NULL DEFAULT '\u8774\u8776\u68CB\u624B',
        mode TEXT NOT NULL,
        level_id INTEGER NOT NULL DEFAULT 0,
        result TEXT NOT NULL,
        stars INTEGER NOT NULL DEFAULT 0,
        turns INTEGER NOT NULL DEFAULT 0,
        captures INTEGER NOT NULL DEFAULT 0,
        max_combo INTEGER NOT NULL DEFAULT 0,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        coins_earned INTEGER NOT NULL DEFAULT 0,
        skin_id TEXT NOT NULL DEFAULT 'fruit',
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_matches_created ON match_records(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_matches_mode ON match_records(mode);

      CREATE TABLE IF NOT EXISTS analytics_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id TEXT NOT NULL DEFAULT 'anonymous',
        event_id TEXT NOT NULL,
        params_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_analytics_event ON analytics_events(event_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS rooms (
        room_code TEXT PRIMARY KEY,
        host_id TEXT NOT NULL,
        host_name TEXT NOT NULL,
        guest_id TEXT,
        guest_name TEXT,
        rule_preset TEXT NOT NULL DEFAULT 'classic',
        starter_choice TEXT NOT NULL DEFAULT 'host',
        theme_id TEXT NOT NULL DEFAULT 'fruit',
        status TEXT NOT NULL DEFAULT 'waiting',
        board_json TEXT NOT NULL DEFAULT '[]',
        current_player INTEGER NOT NULL DEFAULT 1,
        combo_piece INTEGER,
        combo_count INTEGER NOT NULL DEFAULT 0,
        turn_count INTEGER NOT NULL DEFAULT 0,
        moves_since_capture INTEGER NOT NULL DEFAULT 0,
        p1_captured INTEGER NOT NULL DEFAULT 0,
        p2_captured INTEGER NOT NULL DEFAULT 0,
        game_status TEXT NOT NULL DEFAULT 'playing',
        winner INTEGER,
        win_reason TEXT NOT NULL DEFAULT '',
        move_seq INTEGER NOT NULL DEFAULT 0,
        last_move_json TEXT,
        emote_json TEXT,
        match_started_at INTEGER NOT NULL DEFAULT 0,
        time_limit_sec INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS remote_config (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_users (
        username TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'superadmin',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admin_user TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL DEFAULT '',
        detail TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      );
    `);
    const existingCols = new Set(
      this.db.prepare("PRAGMA table_info(rooms)").all().map((c) => c.name)
    );
    const migrations = [
      ["board_json", "TEXT NOT NULL DEFAULT '[]'"],
      ["current_player", "INTEGER NOT NULL DEFAULT 1"],
      ["combo_piece", "INTEGER"],
      ["combo_count", "INTEGER NOT NULL DEFAULT 0"],
      ["turn_count", "INTEGER NOT NULL DEFAULT 0"],
      ["moves_since_capture", "INTEGER NOT NULL DEFAULT 0"],
      ["p1_captured", "INTEGER NOT NULL DEFAULT 0"],
      ["p2_captured", "INTEGER NOT NULL DEFAULT 0"],
      ["game_status", "TEXT NOT NULL DEFAULT 'playing'"],
      ["winner", "INTEGER"],
      ["win_reason", "TEXT NOT NULL DEFAULT ''"],
      ["move_seq", "INTEGER NOT NULL DEFAULT 0"],
      ["last_move_json", "TEXT"],
      ["emote_json", "TEXT"],
      ["match_started_at", "INTEGER NOT NULL DEFAULT 0"],
      ["time_limit_sec", "INTEGER NOT NULL DEFAULT 0"]
    ];
    for (const [col, def] of migrations) {
      if (!existingCols.has(col)) {
        this.db.exec(`ALTER TABLE rooms ADD COLUMN ${col} ${def}`);
      }
    }
  }
  seedDefaults() {
    const now = Date.now();
    const adminUser = process.env.ADMIN_USER || process.env.ADMIN_USERNAME || "admin";
    const adminPass = process.env.ADMIN_PASS || process.env.ADMIN_PASSWORD || "butterfly2026";
    const existingAdmin = this.db.prepare("SELECT username FROM admin_users WHERE username = ?").get(adminUser);
    if (!existingAdmin) {
      const salt = crypto.randomBytes(12).toString("hex");
      const stored = `${salt}:${hashPassword(adminPass, salt)}`;
      this.db.prepare("INSERT INTO admin_users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)").run(adminUser, stored, "superadmin", now);
    }
    const existingCfg = this.db.prepare("SELECT key FROM remote_config WHERE key = ?").get("app_config");
    if (!existingCfg) {
      this.db.prepare("INSERT INTO remote_config (key, value_json, updated_at) VALUES (?, ?, ?)").run("app_config", JSON.stringify(DEFAULT_REMOTE_CONFIG), now);
    }
    const annCount = this.db.prepare("SELECT COUNT(*) as c FROM announcements").get().c;
    if (annCount === 0) {
      this.db.prepare("INSERT INTO announcements (title, content, active, created_at) VALUES (?, ?, 1, ?)").run(
        "\u8774\u8776\u68CB 2.0 \u5B8C\u6574\u7248\u51B2\u5173\u4E0A\u7EBF",
        "\u5168\u65B0 30 \u5173\u5B8C\u6574 9v9 \u51B2\u5173\u6A21\u5F0F + 12 \u5173\u6B8B\u5C40\u6311\u6218 + \u597D\u53CB\u7EA6\u6218\u623F\u95F4\u5DF2\u5F00\u542F\uFF0C\u901A\u5173\u7B2C 10 \u5173\u9886\u5361\u76AE\u5DF4\u62C9\u8BD5\u7528\uFF01",
        now
      );
    }
    const playerCount = this.db.prepare("SELECT COUNT(*) as c FROM players").get().c;
    if (playerCount === 0 && process.env.SKIP_SEED !== "1") {
      const seeds = [
        { id: "p_seed_1", name: "\u68CB\u5723\u8001\u5468", prov: "\u5E7F\u4E1C", coins: 1850, rating: 1580, wins: 42, losses: 8, combo: 5, lv: 26, stars: 74, eg: 11, egStars: 31, theme: "guochao", themes: ["fruit", "pet", "guochao"], weekly: 19 },
        { id: "p_seed_2", name: "\u62B9\u8336\u5927\u798F\u9171", prov: "\u6D59\u6C5F", coins: 1320, rating: 1410, wins: 31, losses: 11, combo: 4, lv: 20, stars: 55, eg: 9, egStars: 25, theme: "dessert", themes: ["fruit", "pet", "dessert"], weekly: 15 },
        { id: "p_seed_3", name: "\u963F\u6770\u7231\u4E0B\u68CB", prov: "\u6C5F\u82CF", coins: 960, rating: 1290, wins: 24, losses: 9, combo: 3, lv: 15, stars: 41, eg: 7, egStars: 19, theme: "pet", themes: ["fruit", "pet"], weekly: 12 },
        { id: "p_seed_4", name: "\u4F5B\u7CFB\u5361\u76AE", prov: "\u56DB\u5DDD", coins: 740, rating: 1210, wins: 17, losses: 7, combo: 3, lv: 10, stars: 27, eg: 5, egStars: 13, theme: "pet", themes: ["fruit", "pet"], weekly: 9 },
        { id: "p_seed_5", name: "\u8349\u8393\u5976\u76D6", prov: "\u4E0A\u6D77", coins: 580, rating: 1165, wins: 11, losses: 6, combo: 2, lv: 5, stars: 14, eg: 3, egStars: 8, theme: "fruit", themes: ["fruit"], weekly: 6 },
        { id: "p_seed_6", name: "\u5C0F\u6A58\u5B50\u963F\u6797", prov: "\u5317\u4EAC", coins: 490, rating: 1135, wins: 6, losses: 4, combo: 2, lv: 2, stars: 6, eg: 1, egStars: 3, theme: "fruit", themes: ["fruit"], weekly: 3 }
      ];
      const insPlayer = this.db.prepare(`
        INSERT INTO players (
          id, openid, nickname, province, coins, rating, wins, losses, draws, max_combo,
          highest_cleared_level, total_campaign_stars, cleared_endgames, total_endgame_stars,
          selected_theme, unlocked_themes_json, undo_cards, hint_cards, pass_xp,
          weekly_clears, province_today_count, status, profile_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 4, 3, ?, ?, ?, 'active', '{}', ?, ?)
      `);
      const insMatch = this.db.prepare(`
        INSERT INTO match_records (
          player_id, player_nickname, mode, level_id, result, stars, turns, captures,
          max_combo, duration_sec, coins_earned, skin_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insEvent = this.db.prepare(`
        INSERT INTO analytics_events (player_id, event_id, params_json, created_at)
        VALUES (?, ?, ?, ?)
      `);
      const dayMs = 24 * 3600 * 1e3;
      seeds.forEach((s, idx) => {
        const created = now - (6 - idx) * dayMs;
        insPlayer.run(
          s.id,
          `wx_openid_${s.id}`,
          s.name,
          s.prov,
          s.coins,
          s.rating,
          s.wins,
          s.losses,
          s.combo,
          s.lv,
          s.stars,
          s.eg,
          s.egStars,
          s.theme,
          JSON.stringify(s.themes),
          s.wins * 35,
          s.weekly,
          Math.max(1, Math.floor(s.weekly / 3)),
          created,
          now - idx * 1800 * 1e3
        );
        const modes = ["campaign", "campaign", "endgame", "ranked", "ai"];
        for (let d = 0; d < 7; d++) {
          const ts = now - d * dayMs - idx * 6e5;
          const mode = modes[(d + idx) % modes.length];
          const lv = mode === "campaign" ? Math.max(1, Math.min(s.lv, 1 + (d + idx) % 10)) : mode === "endgame" ? 1 + d % 6 : 0;
          const res = (d + idx) % 4 === 0 ? "loss" : "win";
          const combo = res === "win" ? 1 + (d + idx) % 3 : 1;
          insMatch.run(
            s.id,
            s.name,
            mode,
            lv,
            res,
            res === "win" ? 2 + (d + idx) % 2 : 0,
            6 + (d * 3 + idx) % 14,
            res === "win" ? 4 + d % 5 : 2,
            combo,
            32 + (d * 11 + idx * 7) % 65,
            res === "win" ? 120 + lv * 10 : 25,
            s.theme,
            ts
          );
          insEvent.run(s.id, "game_start", JSON.stringify({ mode, skin_id: s.theme, puzzle_id: lv }), ts - 45e3);
          if (combo >= 2) {
            insEvent.run(s.id, "combo_jump", JSON.stringify({ combo_count: combo, player: 1, skin_id: s.theme }), ts - 15e3);
          }
          insEvent.run(s.id, "game_end", JSON.stringify({ mode, result: res, max_combo: combo, skin_id: s.theme }), ts);
        }
      });
      this.db.prepare(`
          INSERT INTO rooms (room_code, host_id, host_name, guest_id, guest_name, rule_preset, starter_choice, theme_id, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run("8492", "p_seed_1", "\u68CB\u5723\u8001\u5468", "p_seed_2", "\u62B9\u8336\u5927\u798F\u9171", "classic", "host", "guochao", "playing", now - 42e4, now - 6e4);
      this.db.prepare(`
          INSERT INTO rooms (room_code, host_id, host_name, guest_id, guest_name, rule_preset, starter_choice, theme_id, status, created_at, updated_at)
          VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?)
        `).run("5208", "p_seed_5", "\u8349\u8393\u5976\u76D6", "timed90", "random", "fruit", "waiting", now - 18e4, now - 18e4);
    }
  }
  getRemoteConfig() {
    const row = this.db.prepare("SELECT value_json FROM remote_config WHERE key = ?").get("app_config");
    if (!row) return { ...DEFAULT_REMOTE_CONFIG };
    try {
      return { ...DEFAULT_REMOTE_CONFIG, ...JSON.parse(row.value_json) };
    } catch {
      return { ...DEFAULT_REMOTE_CONFIG };
    }
  }
  saveRemoteConfig(patch) {
    const cur = this.getRemoteConfig();
    const next = {
      ...cur,
      ...patch,
      ad_unit_ids: {
        ...cur.ad_unit_ids,
        ...patch.ad_unit_ids ?? {}
      },
      remote_phase: patch.ad_enabled !== void 0 ? patch.ad_enabled ? "V2_AD_MONETIZATION" : "V1_GROWTH_NO_AD" : cur.remote_phase
    };
    this.db.prepare(
      "INSERT INTO remote_config (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at"
    ).run("app_config", JSON.stringify(next), Date.now());
    return next;
  }
  logAdminAction(adminUser, action, target, detail) {
    this.db.prepare("INSERT INTO admin_audit_logs (admin_user, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)").run(adminUser, action, target, detail, Date.now());
  }
  close() {
    this.db.close();
  }
};

// server/index.ts
var __dirname = path2.dirname(fileURLToPath(import.meta.url));
function resolveProjectRoot() {
  const candidates = [
    process.cwd(),
    path2.resolve(__dirname, ".."),
    path2.resolve(__dirname, "..", "..")
  ];
  for (const dir of candidates) {
    if (fs2.existsSync(path2.join(dir, "admin", "index.html"))) {
      return dir;
    }
  }
  return path2.resolve(__dirname, "..");
}
var PROJECT_ROOT = resolveProjectRoot();
var MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};
var PROVINCE_BASE_SCORES = {
  \u5E7F\u4E1C: 128450,
  \u6D59\u6C5F: 124920,
  \u6C5F\u82CF: 121680,
  \u56DB\u5DDD: 116340,
  \u5317\u4EAC: 109820,
  \u4E0A\u6D77: 108410,
  \u5C71\u4E1C: 104290,
  \u798F\u5EFA: 99860,
  \u6E56\u5317: 96430,
  \u6E56\u5357: 93710
};
var SESSION_SECRET = process.env.ADMIN_JWT_SECRET || "butterfly-chess-v2-admin-secret-change-in-prod";
function signAdminToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + 24 * 3600 * 1e3 })
  ).toString("base64url");
  const sig = crypto2.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function verifyAdminToken(token) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto2.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto2.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed.u || parsed.exp < Date.now()) return null;
    return { username: parsed.u };
  } catch {
    return null;
  }
}
function sendJson(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Cache-Control": "no-store"
  });
  res.end(json);
}
async function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > 1024 * 512) {
        reject(new Error("Payload too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolve(parsed && typeof parsed === "object" ? parsed : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}
function serveStaticFile(res, filePath) {
  if (!fs2.existsSync(filePath) || fs2.statSync(filePath).isDirectory()) return false;
  const ext = path2.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=300"
  });
  fs2.createReadStream(filePath).pipe(res);
  return true;
}
function createButterflyServer(opts) {
  const dbPath = opts?.dbPath ?? process.env.DB_PATH ?? path2.join(PROJECT_ROOT, "server", "data", "butterfly_chess.sqlite");
  const staticWebDir = opts?.staticWebDir ?? path2.join(PROJECT_ROOT, "docs");
  const adminDir = opts?.adminDir ?? path2.join(PROJECT_ROOT, "admin");
  const db = new GameDatabase(dbPath);
  const startTime = Date.now();
  const roomStreams = /* @__PURE__ */ new Map();
  const formatRoomSnapshot = (row) => {
    let board = [];
    try {
      const parsed = JSON.parse(row.board_json);
      if (Array.isArray(parsed) && parsed.length === 19) board = parsed;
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
      server_now: Date.now()
    };
  };
  const getRoomRow = (code) => db.db.prepare("SELECT * FROM rooms WHERE room_code = ?").get(code);
  const broadcastRoom = (code) => {
    const subs = roomStreams.get(code);
    if (!subs || subs.size === 0) return;
    const row = getRoomRow(code);
    if (!row) {
      for (const s of subs) {
        try {
          s.write(`event: room_closed
data: ${JSON.stringify({ room_code: code })}

`);
          s.end();
        } catch {
        }
      }
      roomStreams.delete(code);
      return;
    }
    const payload = `event: room_state
data: ${JSON.stringify(formatRoomSnapshot(row))}

`;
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
          s.write(": ping\n\n");
        } catch {
          subs.delete(s);
        }
      }
    }
  }, 2e4);
  if (typeof sseHeartbeat.unref === "function") sseHeartbeat.unref();
  const rowToGameState = (row) => {
    const snap = formatRoomSnapshot(row);
    return {
      board: [...snap.board],
      currentPlayer: row.current_player === 2 ? 2 : 1,
      comboPiece: row.combo_piece === null || row.combo_piece === void 0 ? null : Number(row.combo_piece),
      comboCount: Number(row.combo_count || 0),
      turnCount: Number(row.turn_count || 0),
      movesSinceCapture: Number(row.moves_since_capture || 0),
      p1Captured: Number(row.p1_captured || 0),
      p2Captured: Number(row.p2_captured || 0),
      status: row.game_status || "playing",
      lastMove: snap.last_move ? {
        from: snap.last_move.from,
        to: snap.last_move.to,
        captured: snap.last_move.captured ?? void 0
      } : null,
      positionHistory: {}
    };
  };
  const recordOnlineMatchSummary = (row, winnerSeat) => {
    const now = Date.now();
    const durationSec = row.match_started_at > 0 ? Math.max(1, Math.round((now - row.match_started_at) / 1e3)) : 1;
    const ins = db.db.prepare(`
      INSERT INTO match_records (
        player_id, player_nickname, mode, level_id, result, stars, turns, captures,
        max_combo, duration_sec, coins_earned, skin_id, created_at
      ) VALUES (?, ?, 'online_pvp', 0, ?, 0, ?, ?, ?, ?, ?, ?, ?)
    `);
    const p1Res = winnerSeat === 1 ? "win" : winnerSeat === 2 ? "loss" : "draw";
    const p2Res = winnerSeat === 2 ? "win" : winnerSeat === 1 ? "loss" : "draw";
    ins.run(row.host_id, row.host_name, p1Res, row.turn_count, row.p1_captured, Math.max(1, row.combo_count), durationSec, p1Res === "win" ? 120 : 45, row.theme_id, now);
    if (row.guest_id && row.guest_name) {
      ins.run(row.guest_id, row.guest_name, p2Res, row.turn_count, row.p2_captured, Math.max(1, row.combo_count), durationSec, p2Res === "win" ? 120 : 45, row.theme_id, now);
    }
  };
  const requireAdmin = (req, res) => {
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const user = verifyAdminToken(token);
    if (!user) {
      sendJson(res, 401, { ok: false, error: "\u672A\u767B\u5F55\u6216\u4F1A\u8BDD\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55\u7BA1\u7406\u540E\u53F0" });
      return null;
    }
    return user;
  };
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        });
        res.end();
        return;
      }
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const pathname = url.pathname;
      const method = req.method || "GET";
      if (method === "GET" && pathname === "/api/health") {
        const players = db.db.prepare("SELECT COUNT(*) as c FROM players").get().c;
        const matches = db.db.prepare("SELECT COUNT(*) as c FROM match_records").get().c;
        sendJson(res, 200, {
          ok: true,
          service: "butterfly-chess-v2-server",
          uptimeSec: Math.round((Date.now() - startTime) / 1e3),
          players,
          matches
        });
        return;
      }
      if (method === "GET" && pathname === "/api/config") {
        const cfg = db.getRemoteConfig();
        const announcements = db.db.prepare("SELECT id, title, content, created_at FROM announcements WHERE active = 1 ORDER BY id DESC LIMIT 5").all();
        sendJson(res, 200, { ok: true, config: cfg, announcements });
        return;
      }
      if (method === "POST" && pathname === "/api/auth/login") {
        const body = await readBody(req);
        const nickname = String(body.nickname || "\u8774\u8776\u68CB\u624B").slice(0, 20);
        const province = String(body.province || "\u5E7F\u4E1C").slice(0, 12);
        const clientId = String(body.clientId || "").trim();
        const wxCode = String(body.wxCode || "").trim();
        let openid = clientId ? `guest_${clientId}` : `guest_${crypto2.randomBytes(6).toString("hex")}`;
        if (wxCode && process.env.WECHAT_APPID && process.env.WECHAT_APPSECRET) {
          try {
            const wxUrl = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(
              process.env.WECHAT_APPID
            )}&secret=${encodeURIComponent(process.env.WECHAT_APPSECRET)}&js_code=${encodeURIComponent(
              wxCode
            )}&grant_type=authorization_code`;
            const wxRes = await fetch(wxUrl);
            const wxJson = await wxRes.json();
            if (wxJson.openid) openid = wxJson.openid;
          } catch {
          }
        }
        const now = Date.now();
        let row = db.db.prepare("SELECT * FROM players WHERE openid = ?").get(openid);
        if (!row) {
          const newId = `p_${crypto2.randomBytes(6).toString("hex")}`;
          db.db.prepare(`
              INSERT INTO players (id, openid, nickname, province, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)
            `).run(newId, openid, nickname, province, now, now);
          row = db.db.prepare("SELECT * FROM players WHERE id = ?").get(newId);
        }
        if (row.status === "banned") {
          sendJson(res, 403, { ok: false, error: "\u8BE5\u8D26\u53F7\u5DF2\u88AB\u7BA1\u7406\u5458\u5C01\u7981\uFF0C\u8BF7\u8054\u7CFB\u5BA2\u670D" });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          playerId: row.id,
          player: row,
          config: db.getRemoteConfig()
        });
        return;
      }
      const syncMatch = pathname.match(/^\/api\/player\/([^/]+)\/sync$/);
      if (method === "PUT" && syncMatch) {
        const playerId = decodeURIComponent(syncMatch[1]);
        const body = await readBody(req);
        const now = Date.now();
        const existing = db.db.prepare("SELECT * FROM players WHERE id = ?").get(playerId);
        const profile = body.profile || body;
        const puzzleStarsObj = profile.puzzleStars || {};
        const endgameStarsObj = profile.endgameStars || {};
        const totalCampaignStars = Object.values(puzzleStarsObj).reduce((a, b) => a + Number(b || 0), 0);
        const totalEndgameStars = Object.values(endgameStarsObj).reduce((a, b) => a + Number(b || 0), 0);
        const clearedEndgames = Object.values(endgameStarsObj).filter((v) => Number(v || 0) > 0).length;
        const unlockedThemes = Array.isArray(profile.unlockedThemes) ? profile.unlockedThemes : ["fruit"];
        if (!existing) {
          db.db.prepare(`
              INSERT INTO players (
                id, openid, nickname, province, coins, rating, wins, losses, draws, max_combo,
                highest_cleared_level, total_campaign_stars, cleared_endgames, total_endgame_stars,
                selected_theme, unlocked_themes_json, undo_cards, hint_cards, pass_xp,
                weekly_clears, province_today_count, profile_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
            playerId,
            `sync_${playerId}`,
            String(profile.nickname || "\u8774\u8776\u68CB\u624B").slice(0, 20),
            String(profile.province || "\u5E7F\u4E1C").slice(0, 12),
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
            String(profile.selectedTheme || "fruit"),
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
          if (existing.status === "banned") {
            sendJson(res, 403, { ok: false, error: "\u8D26\u53F7\u5DF2\u5C01\u7981" });
            return;
          }
          db.db.prepare(`
              UPDATE players SET
                nickname = ?, province = ?, coins = ?, rating = ?, wins = ?, losses = ?, draws = ?,
                max_combo = ?, highest_cleared_level = ?, total_campaign_stars = ?,
                cleared_endgames = ?, total_endgame_stars = ?, selected_theme = ?,
                unlocked_themes_json = ?, undo_cards = ?, hint_cards = ?, pass_xp = ?,
                weekly_clears = ?, province_today_count = ?, profile_json = ?, updated_at = ?
              WHERE id = ?
            `).run(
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
        const updated = db.db.prepare("SELECT * FROM players WHERE id = ?").get(playerId);
        sendJson(res, 200, { ok: true, player: updated });
        return;
      }
      const getPlayerMatch = pathname.match(/^\/api\/player\/([^/]+)$/);
      if (method === "GET" && getPlayerMatch) {
        const playerId = decodeURIComponent(getPlayerMatch[1]);
        const row = db.db.prepare("SELECT * FROM players WHERE id = ?").get(playerId);
        if (!row) {
          sendJson(res, 404, { ok: false, error: "Player not found" });
          return;
        }
        sendJson(res, 200, { ok: true, player: row });
        return;
      }
      if (method === "POST" && pathname === "/api/matches") {
        const body = await readBody(req);
        const now = Date.now();
        const playerId = String(body.playerId || "anonymous");
        const nickname = String(body.nickname || "\u8774\u8776\u68CB\u624B").slice(0, 20);
        const info = db.db.prepare(`
            INSERT INTO match_records (
              player_id, player_nickname, mode, level_id, result, stars, turns, captures,
              max_combo, duration_sec, coins_earned, skin_id, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
          playerId,
          nickname,
          String(body.mode || "campaign"),
          Number(body.levelId ?? 0),
          String(body.result || "win"),
          Number(body.stars ?? 0),
          Number(body.turns ?? 0),
          Number(body.captures ?? 0),
          Number(body.maxCombo ?? 0),
          Number(body.durationSec ?? 0),
          Number(body.coinsEarned ?? 0),
          String(body.skinId || "fruit"),
          now
        );
        sendJson(res, 201, { ok: true, id: Number(info.lastInsertRowid) });
        return;
      }
      if (method === "POST" && pathname === "/api/analytics/events") {
        const body = await readBody(req);
        const playerId = String(body.playerId || "anonymous");
        const list = Array.isArray(body.events) ? body.events : body.id ? [{ id: String(body.id), params: body.params || {}, timestamp: Number(body.timestamp || Date.now()) }] : [];
        const ins = db.db.prepare(
          "INSERT INTO analytics_events (player_id, event_id, params_json, created_at) VALUES (?, ?, ?, ?)"
        );
        for (const ev of list.slice(0, 50)) {
          ins.run(playerId, String(ev.id), JSON.stringify(ev.params || {}), Number(ev.timestamp || Date.now()));
        }
        sendJson(res, 201, { ok: true, ingested: list.length });
        return;
      }
      if (method === "GET" && pathname === "/api/leaderboard") {
        const type = url.searchParams.get("type") || "province";
        if (type === "province") {
          const rows = db.db.prepare(`
              SELECT province, SUM(province_today_count) as extra_clears, COUNT(*) as player_count
              FROM players WHERE status = 'active' GROUP BY province
            `).all();
          const extraMap = new Map(rows.map((r) => [r.province, r.extra_clears || 0]));
          const list = Object.entries(PROVINCE_BASE_SCORES).map(([province, base]) => ({
            province,
            totalClears: base + (extraMap.get(province) ?? 0)
          })).sort((a, b) => b.totalClears - a.totalClears).map((r, i) => ({ ...r, rank: i + 1 }));
          sendJson(res, 200, { ok: true, type: "province", list });
          return;
        }
        const topPlayers = db.db.prepare(`
            SELECT id, nickname, province, highest_cleared_level, total_campaign_stars, weekly_clears, rating
            FROM players WHERE status = 'active'
            ORDER BY ${type === "weekly" ? "weekly_clears DESC, highest_cleared_level DESC" : "highest_cleared_level DESC, total_campaign_stars DESC"}
            LIMIT 30
          `).all();
        sendJson(res, 200, { ok: true, type, list: topPlayers });
        return;
      }
      if (method === "POST" && pathname === "/api/rooms") {
        const body = await readBody(req);
        const now = Date.now();
        const roomCode = String(body.roomCode || 1e3 + Math.floor(Math.random() * 9e3)).slice(0, 8);
        const hostId = String(body.hostId || "host_guest");
        const hostName = String(body.hostName || "\u8774\u8776\u68CB\u624B").slice(0, 20);
        const rulePreset = String(body.rulePreset || "classic");
        const starterChoice = String(body.starterChoice || "host");
        const themeId = String(body.themeId || "fruit");
        const existing = getRoomRow(roomCode);
        if (existing && existing.host_id === hostId && (existing.status === "waiting" || existing.status === "ready")) {
          db.db.prepare(`
              UPDATE rooms SET
                host_name = ?, rule_preset = ?, starter_choice = ?, theme_id = ?,
                move_seq = move_seq + 1, updated_at = ?
              WHERE room_code = ?
            `).run(hostName, rulePreset, starterChoice, themeId, now, roomCode);
        } else {
          const initBoard = JSON.stringify(createInitialState(1).board);
          db.db.prepare(`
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
            `).run(roomCode, hostId, hostName, rulePreset, starterChoice, themeId, initBoard, now, now);
        }
        const room = getRoomRow(roomCode);
        broadcastRoom(roomCode);
        sendJson(res, 201, { ok: true, mySeat: 1, room: formatRoomSnapshot(room) });
        return;
      }
      const roomJoinMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/join$/);
      if (method === "POST" && roomJoinMatch) {
        const code = decodeURIComponent(roomJoinMatch[1]);
        const body = await readBody(req);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: "\u623F\u95F4\u4E0D\u5B58\u5728\u6216\u5DF2\u5173\u95ED" });
          return;
        }
        const guestId = String(body.guestId || `guest_${Date.now()}`);
        const guestName = String(body.guestName || "\u5FAE\u4FE1\u597D\u53CB").slice(0, 20);
        if (guestId === room.host_id) {
          sendJson(res, 200, { ok: true, mySeat: 1, room: formatRoomSnapshot(room) });
          return;
        }
        if (room.guest_id && room.guest_id !== guestId && (room.status === "playing" || room.status === "ready")) {
          sendJson(res, 409, { ok: false, error: "\u8BE5\u623F\u95F4\u5DF2\u6709\u4E24\u4F4D\u68CB\u624B\u5BF9\u5F08\u4E2D\uFF0C\u8BF7\u6362\u4E2A\u623F\u95F4" });
          return;
        }
        const nextStatus = room.status === "playing" ? "playing" : "ready";
        db.db.prepare(
          "UPDATE rooms SET guest_id = ?, guest_name = ?, status = ?, move_seq = move_seq + 1, updated_at = ? WHERE room_code = ?"
        ).run(guestId, guestName, nextStatus, Date.now(), code);
        const updated = getRoomRow(code);
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, mySeat: 2, room: formatRoomSnapshot(updated) });
        return;
      }
      const roomStartMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/start$/);
      if (method === "POST" && roomStartMatch) {
        const code = decodeURIComponent(roomStartMatch[1]);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: "\u623F\u95F4\u4E0D\u5B58\u5728\u6216\u5DF2\u5173\u95ED" });
          return;
        }
        if (!room.guest_id) {
          sendJson(res, 400, { ok: false, error: "\u9700\u7B49\u5F85\u53D7\u9080\u597D\u53CB\u5165\u5EA7\u540E\u65B9\u53EF\u5F00\u59CB\u8054\u673A\u5BF9\u5C40" });
          return;
        }
        if (room.status === "playing") {
          sendJson(res, 200, { ok: true, room: formatRoomSnapshot(room) });
          return;
        }
        const starter = room.starter_choice === "guest" ? 2 : room.starter_choice === "random" ? Math.random() < 0.5 ? 1 : 2 : 1;
        const initState = createInitialState(starter);
        const now = Date.now();
        const timeLimitSec = room.rule_preset === "timed90" ? 90 : 0;
        db.db.prepare(`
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
          `).run(JSON.stringify(initState.board), starter, now, timeLimitSec, now, code);
        const updated = getRoomRow(code);
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }
      const roomMoveMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/move$/);
      if (method === "POST" && roomMoveMatch) {
        const code = decodeURIComponent(roomMoveMatch[1]);
        const body = await readBody(req);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: "\u623F\u95F4\u4E0D\u5B58\u5728\u6216\u5DF2\u5173\u95ED" });
          return;
        }
        if (room.status !== "playing") {
          sendJson(res, 409, { ok: false, error: "\u5F53\u524D\u5BF9\u5C40\u5C1A\u672A\u5F00\u59CB\u6216\u5DF2\u7ED3\u675F", room: formatRoomSnapshot(room) });
          return;
        }
        const playerId = String(body.playerId || "");
        const seat = playerId === room.host_id ? 1 : playerId === room.guest_id ? 2 : 0;
        if (seat === 0) {
          sendJson(res, 403, { ok: false, error: "\u4F60\u4E0D\u662F\u8BE5\u623F\u95F4\u7684\u5BF9\u5F08\u6210\u5458" });
          return;
        }
        if (seat !== room.current_player) {
          sendJson(res, 409, { ok: false, error: "\u8FD8\u6CA1\u8F6E\u5230\u4F60\u843D\u5B50", room: formatRoomSnapshot(room) });
          return;
        }
        const from = Number(body.from);
        const to = Number(body.to);
        const state = rowToGameState(room);
        const legal = getLegalMovesForPiece(state, from).find((m) => m.to === to);
        if (!legal) {
          sendJson(res, 400, { ok: false, error: "\u8BE5\u6B65\u843D\u5B50\u4E0D\u7B26\u5408\u89C4\u5219\uFF0C\u5DF2\u540C\u6B65\u6700\u65B0\u68CB\u76D8", room: formatRoomSnapshot(room) });
          return;
        }
        const resMove = applyMove(state, legal);
        const next = resMove.nextState;
        const now = Date.now();
        const nextSeq = room.move_seq + 1;
        let nextRoomStatus = "playing";
        let winnerSeat = null;
        let winReason = "";
        if (room.rule_preset === "capture5" && !resMove.comboContinued) {
          if (next.p1Captured >= 5) {
            nextRoomStatus = "finished";
            winnerSeat = 1;
            winReason = `\u5148\u5403 5 \u5B50 \xB7 ${room.host_name} \u80DC\u51FA\uFF01`;
          } else if (next.p2Captured >= 5) {
            nextRoomStatus = "finished";
            winnerSeat = 2;
            winReason = `\u5148\u5403 5 \u5B50 \xB7 ${room.guest_name || "\u53D7\u9080\u597D\u53CB"} \u80DC\u51FA\uFF01`;
          }
        }
        if (nextRoomStatus === "playing" && room.time_limit_sec > 0 && room.match_started_at > 0 && now - room.match_started_at >= room.time_limit_sec * 1e3) {
          nextRoomStatus = "finished";
          if (next.p1Captured > next.p2Captured) {
            winnerSeat = 1;
            winReason = `90 \u79D2\u9650\u65F6\u7ED3\u7B97 \xB7 ${room.host_name} \u5403\u5B50\u9886\u5148\u83B7\u80DC\uFF01`;
          } else if (next.p2Captured > next.p1Captured) {
            winnerSeat = 2;
            winReason = `90 \u79D2\u9650\u65F6\u7ED3\u7B97 \xB7 ${room.guest_name || "\u53D7\u9080\u597D\u53CB"} \u5403\u5B50\u9886\u5148\u83B7\u80DC\uFF01`;
          } else {
            winnerSeat = 0;
            winReason = "90 \u79D2\u65F6\u95F4\u5230 \xB7 \u53CC\u65B9\u5E73\u5C40\uFF01";
          }
        }
        if (nextRoomStatus === "playing" && next.status !== "playing") {
          nextRoomStatus = "finished";
          const w = getWinner(next.status);
          if (w === 1) {
            winnerSeat = 1;
            winReason = next.status === "p1_win_stalemate" ? `${room.host_name} \u56F4\u5835\u56F0\u6BD9\u83B7\u80DC\uFF01` : `${room.host_name} \u5168\u6B7C\u83B7\u80DC\uFF01`;
          } else if (w === 2) {
            winnerSeat = 2;
            winReason = next.status === "p2_win_stalemate" ? `${room.guest_name || "\u53D7\u9080\u597D\u53CB"} \u56F4\u5835\u56F0\u6BD9\u83B7\u80DC\uFF01` : `${room.guest_name || "\u53D7\u9080\u597D\u53CB"} \u5168\u6B7C\u83B7\u80DC\uFF01`;
          } else {
            winnerSeat = 0;
            winReason = "\u53CC\u65B9\u548C\u68CB\uFF01";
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
          ts: now
        };
        db.db.prepare(`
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
          `).run(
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
        const updated = getRoomRow(code);
        if (nextRoomStatus === "finished" && winnerSeat !== null) {
          recordOnlineMatchSummary(updated, winnerSeat);
        }
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }
      const roomEmoteMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/emote$/);
      if (method === "POST" && roomEmoteMatch) {
        const code = decodeURIComponent(roomEmoteMatch[1]);
        const body = await readBody(req);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: "\u623F\u95F4\u4E0D\u5B58\u5728" });
          return;
        }
        const playerId = String(body.playerId || "");
        const seat = playerId === room.host_id ? 1 : playerId === room.guest_id ? 2 : 0;
        if (seat === 0) {
          sendJson(res, 403, { ok: false, error: "\u65E0\u6743\u53D1\u9001\u623F\u95F4\u8868\u60C5" });
          return;
        }
        const text = String(body.text || "").trim().slice(0, 24);
        if (!text) {
          sendJson(res, 400, { ok: false, error: "\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A" });
          return;
        }
        const now = Date.now();
        const emoteObj = { seq: now, player: seat, text, ts: now };
        db.db.prepare("UPDATE rooms SET emote_json = ?, updated_at = ? WHERE room_code = ?").run(JSON.stringify(emoteObj), now, code);
        const updated = getRoomRow(code);
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }
      const roomResignMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/resign$/);
      if (method === "POST" && roomResignMatch) {
        const code = decodeURIComponent(roomResignMatch[1]);
        const body = await readBody(req);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: "\u623F\u95F4\u4E0D\u5B58\u5728" });
          return;
        }
        const playerId = String(body.playerId || "");
        const seat = playerId === room.host_id ? 1 : playerId === room.guest_id ? 2 : 0;
        if (seat === 0) {
          sendJson(res, 403, { ok: false, error: "\u65E0\u6743\u64CD\u4F5C\u8BE5\u623F\u95F4" });
          return;
        }
        if (room.status === "finished") {
          sendJson(res, 200, { ok: true, room: formatRoomSnapshot(room) });
          return;
        }
        const winnerSeat = seat === 1 ? 2 : 1;
        const loserName = seat === 1 ? room.host_name : room.guest_name || "\u53D7\u9080\u597D\u53CB";
        const winReason = `${loserName} \u8BA4\u8F93 \xB7 \u5BF9\u624B\u83B7\u80DC\uFF01`;
        db.db.prepare(`
            UPDATE rooms SET status = 'finished', winner = ?, win_reason = ?, move_seq = move_seq + 1, updated_at = ?
            WHERE room_code = ?
          `).run(winnerSeat, winReason, Date.now(), code);
        const updated = getRoomRow(code);
        recordOnlineMatchSummary(updated, winnerSeat);
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }
      const roomRematchMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/rematch$/);
      if (method === "POST" && roomRematchMatch) {
        const code = decodeURIComponent(roomRematchMatch[1]);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: "\u623F\u95F4\u4E0D\u5B58\u5728" });
          return;
        }
        if (!room.guest_id) {
          sendJson(res, 400, { ok: false, error: "\u597D\u53CB\u5C1A\u672A\u5165\u5EA7" });
          return;
        }
        const starter = room.starter_choice === "guest" ? 2 : room.starter_choice === "random" ? Math.random() < 0.5 ? 1 : 2 : 1;
        const initState = createInitialState(starter);
        const now = Date.now();
        const timeLimitSec = room.rule_preset === "timed90" ? 90 : 0;
        db.db.prepare(`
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
          `).run(JSON.stringify(initState.board), starter, now, timeLimitSec, now, code);
        const updated = getRoomRow(code);
        broadcastRoom(code);
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(updated) });
        return;
      }
      const roomStreamMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/stream$/);
      if (method === "GET" && roomStreamMatch) {
        const code = decodeURIComponent(roomStreamMatch[1]);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: "\u623F\u95F4\u4E0D\u5B58\u5728" });
          return;
        }
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "Access-Control-Allow-Origin": "*",
          "X-Accel-Buffering": "no"
        });
        res.write(`event: room_state
data: ${JSON.stringify(formatRoomSnapshot(room))}

`);
        let set = roomStreams.get(code);
        if (!set) {
          set = /* @__PURE__ */ new Set();
          roomStreams.set(code, set);
        }
        set.add(res);
        req.on("close", () => {
          set?.delete(res);
          if (set && set.size === 0) roomStreams.delete(code);
        });
        return;
      }
      const roomGetMatch = pathname.match(/^\/api\/rooms\/([^/]+)$/);
      if (method === "GET" && roomGetMatch) {
        const code = decodeURIComponent(roomGetMatch[1]);
        const room = getRoomRow(code);
        if (!room) {
          sendJson(res, 404, { ok: false, error: "\u623F\u95F4\u4E0D\u5B58\u5728" });
          return;
        }
        sendJson(res, 200, { ok: true, room: formatRoomSnapshot(room) });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/login") {
        const body = await readBody(req);
        const username = String(body.username || "").trim();
        const password = String(body.password || "");
        const row = db.db.prepare("SELECT username, password_hash, role FROM admin_users WHERE username = ?").get(username);
        if (!row || !verifyPassword(password, row.password_hash)) {
          sendJson(res, 401, { ok: false, error: "\u7BA1\u7406\u5458\u8D26\u53F7\u6216\u5BC6\u7801\u9519\u8BEF" });
          return;
        }
        const token = signAdminToken(row.username);
        db.logAdminAction(row.username, "admin_login", row.username, "\u767B\u5F55\u8FD0\u8425\u7BA1\u7406\u540E\u53F0");
        sendJson(res, 200, { ok: true, token, admin: { username: row.username, role: row.role } });
        return;
      }
      if (pathname.startsWith("/api/admin/")) {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        if (method === "GET" && pathname === "/api/admin/overview") {
          const dayAgo = Date.now() - 24 * 3600 * 1e3;
          const totalPlayers = db.db.prepare("SELECT COUNT(*) as c FROM players").get().c;
          const activeToday = db.db.prepare("SELECT COUNT(*) as c FROM players WHERE updated_at >= ?").get(dayAgo).c;
          const totalMatches = db.db.prepare("SELECT COUNT(*) as c FROM match_records").get().c;
          const totalWins = db.db.prepare("SELECT COUNT(*) as c FROM match_records WHERE result = 'win'").get().c;
          const adEvents = db.db.prepare("SELECT COUNT(*) as c FROM analytics_events WHERE event_id = 'ad_show'").get().c;
          const comboEvents = db.db.prepare("SELECT COUNT(*) as c FROM analytics_events WHERE event_id = 'combo_jump'").get().c;
          const activeRooms = db.db.prepare("SELECT COUNT(*) as c FROM rooms WHERE status != 'finished'").get().c;
          const trend = [];
          const nowDate = /* @__PURE__ */ new Date();
          for (let d = 6; d >= 0; d--) {
            const start = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - d).getTime();
            const end = start + 24 * 3600 * 1e3;
            const r = db.db.prepare(`
                SELECT COUNT(*) as m, SUM(CASE WHEN result = 'win' THEN 1 ELSE 0 END) as w
                FROM match_records WHERE created_at >= ? AND created_at < ?
              `).get(start, end);
            const dt = new Date(start);
            trend.push({
              date: `${dt.getMonth() + 1}/${dt.getDate()}`,
              matches: r.m || 0,
              wins: r.w || 0
            });
          }
          const modeMix = db.db.prepare("SELECT mode, COUNT(*) as count FROM match_records GROUP BY mode ORDER BY count DESC").all();
          const milestones = [1, 3, 5, 10, 15, 20, 25, 30];
          const funnel = milestones.map((lv) => {
            const c = db.db.prepare("SELECT COUNT(*) as c FROM players WHERE highest_cleared_level >= ?").get(lv).c;
            return { level: lv, players: c, pct: totalPlayers > 0 ? Math.round(c / totalPlayers * 100) : 0 };
          });
          const eventSummaryRows = db.db.prepare("SELECT event_id, COUNT(*) as count FROM analytics_events GROUP BY event_id").all();
          const eventSummary = {
            game_start: 0,
            ad_show: 0,
            combo_jump: 0,
            skin_unlock: 0,
            game_end: 0
          };
          for (const er of eventSummaryRows) eventSummary[er.event_id] = er.count;
          sendJson(res, 200, {
            ok: true,
            kpis: {
              totalPlayers,
              activeToday,
              totalMatches,
              winRatePct: totalMatches > 0 ? Math.round(totalWins / totalMatches * 100) : 0,
              adEvents,
              comboEvents,
              activeRooms
            },
            trend,
            modeMix,
            funnel,
            eventSummary,
            config: db.getRemoteConfig()
          });
          return;
        }
        if (method === "GET" && pathname === "/api/admin/export/players.csv") {
          const rows = db.db.prepare("SELECT id, nickname, province, coins, rating, highest_cleared_level, total_campaign_stars, cleared_endgames, wins, losses, status FROM players ORDER BY updated_at DESC").all();
          const headers = ["ID", "\u6635\u79F0", "\u7701\u4EFD", "\u91D1\u5E01", "\u6392\u4F4D\u79EF\u5206", "\u51B2\u5173\u6700\u9AD8\u5173", "\u51B2\u5173\u661F\u6570", "\u6B8B\u5C40\u901A\u5173", "\u80DC\u573A", "\u8D1F\u573A", "\u72B6\u6001"];
          const keys = ["id", "nickname", "province", "coins", "rating", "highest_cleared_level", "total_campaign_stars", "cleared_endgames", "wins", "losses", "status"];
          const lines = [
            headers.join(","),
            ...rows.map((r) => keys.map((k) => `"${String(r[k] ?? "").replace(/"/g, '""')}"`).join(","))
          ];
          res.writeHead(200, {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="butterfly_chess_players.csv"'
          });
          res.end("\uFEFF" + lines.join("\n"));
          return;
        }
        if (method === "GET" && pathname === "/api/admin/players") {
          const q = (url.searchParams.get("q") || "").trim();
          const status = (url.searchParams.get("status") || "").trim();
          const clauses = [];
          const params = [];
          if (q) {
            clauses.push("(nickname LIKE ? OR id LIKE ? OR province LIKE ?)");
            const like = `%${q}%`;
            params.push(like, like, like);
          }
          if (status === "active" || status === "banned") {
            clauses.push("status = ?");
            params.push(status);
          }
          const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
          const rows = db.db.prepare(`SELECT * FROM players ${where} ORDER BY updated_at DESC LIMIT 100`).all(...params);
          sendJson(res, 200, { ok: true, players: rows });
          return;
        }
        const adminPlayerMatch = pathname.match(/^\/api\/admin\/players\/([^/]+)$/);
        if (method === "PATCH" && adminPlayerMatch) {
          const playerId = decodeURIComponent(adminPlayerMatch[1]);
          const existing = db.db.prepare("SELECT * FROM players WHERE id = ?").get(playerId);
          if (!existing) {
            sendJson(res, 404, { ok: false, error: "\u73A9\u5BB6\u4E0D\u5B58\u5728" });
            return;
          }
          const body = await readBody(req);
          const nextCoins = body.coinsDelta !== void 0 ? Math.max(0, existing.coins + Number(body.coinsDelta)) : body.coins !== void 0 ? Math.max(0, Number(body.coins)) : existing.coins;
          const nextUndo = body.undoCards !== void 0 ? Math.max(0, Number(body.undoCards)) : existing.undo_cards;
          const nextHint = body.hintCards !== void 0 ? Math.max(0, Number(body.hintCards)) : existing.hint_cards;
          const nextStatus = body.status === "banned" || body.status === "active" ? body.status : existing.status;
          const nextProvince = body.province ? String(body.province).slice(0, 12) : existing.province;
          let themes = [];
          try {
            themes = JSON.parse(existing.unlocked_themes_json);
          } catch {
            themes = ["fruit"];
          }
          if (body.unlockTheme && typeof body.unlockTheme === "string" && !themes.includes(body.unlockTheme)) {
            themes.push(body.unlockTheme);
          }
          db.db.prepare(`
              UPDATE players SET coins = ?, undo_cards = ?, hint_cards = ?, status = ?, province = ?, unlocked_themes_json = ?, updated_at = ?
              WHERE id = ?
            `).run(nextCoins, nextUndo, nextHint, nextStatus, nextProvince, JSON.stringify(themes), Date.now(), playerId);
          db.logAdminAction(
            admin.username,
            "update_player",
            `${existing.nickname} (${playerId})`,
            `\u91D1\u5E01:${existing.coins}->${nextCoins}, \u72B6\u6001:${nextStatus}${body.unlockTheme ? `, \u89E3\u9501\u76AE\u80A4:${body.unlockTheme}` : ""}`
          );
          const updated = db.db.prepare("SELECT * FROM players WHERE id = ?").get(playerId);
          sendJson(res, 200, { ok: true, player: updated });
          return;
        }
        if (method === "GET" && pathname === "/api/admin/matches") {
          const mode = (url.searchParams.get("mode") || "").trim();
          const limit = Math.min(200, Math.max(10, Number(url.searchParams.get("limit") || 60)));
          const rows = mode ? db.db.prepare("SELECT * FROM match_records WHERE mode = ? ORDER BY created_at DESC LIMIT ?").all(mode, limit) : db.db.prepare("SELECT * FROM match_records ORDER BY created_at DESC LIMIT ?").all(limit);
          sendJson(res, 200, { ok: true, matches: rows });
          return;
        }
        if (method === "GET" && pathname === "/api/admin/rooms") {
          const rooms = db.db.prepare("SELECT * FROM rooms ORDER BY updated_at DESC LIMIT 50").all();
          sendJson(res, 200, { ok: true, rooms });
          return;
        }
        const adminRoomDel = pathname.match(/^\/api\/admin\/rooms\/([^/]+)$/);
        if (method === "DELETE" && adminRoomDel) {
          const code = decodeURIComponent(adminRoomDel[1]);
          db.db.prepare("DELETE FROM rooms WHERE room_code = ?").run(code);
          broadcastRoom(code);
          db.logAdminAction(admin.username, "close_room", `#${code}`, "\u7BA1\u7406\u5458\u5F3A\u5236\u89E3\u6563\u7EA6\u6218\u623F\u95F4");
          sendJson(res, 200, { ok: true });
          return;
        }
        if (method === "GET" && pathname === "/api/admin/analytics") {
          const eventId = (url.searchParams.get("eventId") || "").trim();
          const limit = Math.min(200, Math.max(10, Number(url.searchParams.get("limit") || 80)));
          const rows = eventId ? db.db.prepare("SELECT * FROM analytics_events WHERE event_id = ? ORDER BY created_at DESC LIMIT ?").all(eventId, limit) : db.db.prepare("SELECT * FROM analytics_events ORDER BY created_at DESC LIMIT ?").all(limit);
          const summaryRows = db.db.prepare("SELECT event_id, COUNT(*) as count FROM analytics_events GROUP BY event_id").all();
          sendJson(res, 200, { ok: true, events: rows, summary: summaryRows });
          return;
        }
        if (method === "GET" && pathname === "/api/admin/config") {
          sendJson(res, 200, { ok: true, config: db.getRemoteConfig() });
          return;
        }
        if (method === "PUT" && pathname === "/api/admin/config") {
          const body = await readBody(req);
          const saved = db.saveRemoteConfig(body);
          db.logAdminAction(
            admin.username,
            "update_remote_config",
            "app_config",
            `ad_enabled=${saved.ad_enabled}, daily_ad_limit=${saved.daily_ad_limit}, maintenance=${saved.maintenance_mode}`
          );
          sendJson(res, 200, { ok: true, config: saved });
          return;
        }
        if (method === "GET" && pathname === "/api/admin/announcements") {
          const list = db.db.prepare("SELECT * FROM announcements ORDER BY id DESC LIMIT 30").all();
          sendJson(res, 200, { ok: true, announcements: list });
          return;
        }
        if (method === "POST" && pathname === "/api/admin/announcements") {
          const body = await readBody(req);
          const title = String(body.title || "").trim();
          const content = String(body.content || "").trim();
          if (!title || !content) {
            sendJson(res, 400, { ok: false, error: "\u516C\u544A\u6807\u9898\u4E0E\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A" });
            return;
          }
          const info = db.db.prepare("INSERT INTO announcements (title, content, active, created_at) VALUES (?, ?, 1, ?)").run(title, content, Date.now());
          db.logAdminAction(admin.username, "create_announcement", title, content.slice(0, 60));
          sendJson(res, 201, { ok: true, id: Number(info.lastInsertRowid) });
          return;
        }
        const annDel = pathname.match(/^\/api\/admin\/announcements\/(\d+)$/);
        if (method === "DELETE" && annDel) {
          const id = Number(annDel[1]);
          db.db.prepare("DELETE FROM announcements WHERE id = ?").run(id);
          db.logAdminAction(admin.username, "delete_announcement", `#${id}`, "\u5220\u9664\u516C\u544A");
          sendJson(res, 200, { ok: true });
          return;
        }
        if (method === "GET" && pathname === "/api/admin/audit-logs") {
          const logs = db.db.prepare("SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 80").all();
          sendJson(res, 200, { ok: true, logs });
          return;
        }
        sendJson(res, 404, { ok: false, error: "Admin API endpoint not found" });
        return;
      }
      if (pathname === "/admin" || pathname === "/admin/") {
        if (serveStaticFile(res, path2.join(adminDir, "index.html"))) return;
      }
      if (pathname.startsWith("/admin/")) {
        const rel = pathname.slice("/admin/".length);
        const safePath = path2.resolve(adminDir, rel);
        if (safePath.startsWith(adminDir) && serveStaticFile(res, safePath)) return;
      }
      const relWeb = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const webFile = path2.resolve(staticWebDir, relWeb);
      if (webFile.startsWith(staticWebDir) && serveStaticFile(res, webFile)) return;
      sendJson(res, 404, { ok: false, error: "Not Found" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Internal Server Error";
      sendJson(res, 500, { ok: false, error: msg });
    }
  });
  return {
    server,
    db,
    close: () => new Promise((resolve) => {
      clearInterval(sseHeartbeat);
      for (const subs of roomStreams.values()) {
        for (const s of subs) {
          try {
            s.end();
          } catch {
          }
        }
      }
      roomStreams.clear();
      server.close(() => {
        db.close();
        resolve();
      });
    })
  };
}
var entryBase = process.argv[1] ? path2.basename(process.argv[1]) : "";
var isDirectRun = Boolean(process.argv[1]) && !entryBase.includes(".test.") && path2.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun && process.env.NO_AUTO_LISTEN !== "1") {
  const port = Number(process.env.PORT || 3200);
  const host = process.env.HOST || "0.0.0.0";
  const app = createButterflyServer();
  app.server.listen(port, host, () => {
    console.log(`[butterfly-chess-server] Running on http://${host}:${port}`);
    console.log(`  - H5 Game Preview:     http://localhost:${port}/`);
    console.log(`  - Admin Dashboard:     http://localhost:${port}/admin`);
    console.log(`  - Health Endpoint:     http://localhost:${port}/api/health`);
  });
}
export {
  createButterflyServer
};
