import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface RemoteAppConfigRecord {
  app_version: string;
  remote_phase: string;
  ad_enabled: boolean;
  daily_ad_limit: number;
  maintenance_mode: boolean;
  notice_banner: string;
  ad_unit_ids: {
    SL_SETTLEMENT_ROULETTE: string;
    SL_IN_GAME_HINT: string;
    SL_IN_GAME_UNDO: string;
    SL_BOSS_SKIP_OR_REVIVE: string;
  };
}

export interface PlayerRow {
  id: string;
  openid: string;
  nickname: string;
  province: string;
  coins: number;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  max_combo: number;
  highest_cleared_level: number;
  total_campaign_stars: number;
  cleared_endgames: number;
  total_endgame_stars: number;
  selected_theme: string;
  unlocked_themes_json: string;
  undo_cards: number;
  hint_cards: number;
  pass_xp: number;
  weekly_clears: number;
  province_today_count: number;
  status: 'active' | 'banned';
  profile_json: string;
  created_at: number;
  updated_at: number;
}

export interface RoomRow {
  room_code: string;
  host_id: string;
  host_name: string;
  guest_id: string | null;
  guest_name: string | null;
  rule_preset: string;
  starter_choice: string;
  theme_id: string;
  status: 'waiting' | 'ready' | 'playing' | 'finished';
  board_json: string;
  current_player: number;
  combo_piece: number | null;
  combo_count: number;
  turn_count: number;
  moves_since_capture: number;
  p1_captured: number;
  p2_captured: number;
  game_status: string;
  winner: number | null;
  win_reason: string;
  move_seq: number;
  last_move_json: string | null;
  emote_json: string | null;
  match_started_at: number;
  time_limit_sec: number;
  created_at: number;
  updated_at: number;
}

export const DEFAULT_REMOTE_CONFIG: RemoteAppConfigRecord = {
  app_version: '1.0.0',
  remote_phase: 'V1_GROWTH_NO_AD',
  ad_enabled: false,
  daily_ad_limit: 15,
  maintenance_mode: false,
  notice_banner: '欢迎体验《蝴蝶棋 2.0》完整版 30 关冲关与 12 关残局挑战，邀好友组局双倍开心！',
  ad_unit_ids: {
    SL_SETTLEMENT_ROULETTE: 'adunit-butterfly-roulette-reserved',
    SL_IN_GAME_HINT: 'adunit-butterfly-hint-reserved',
    SL_IN_GAME_UNDO: 'adunit-butterfly-undo-reserved',
    SL_BOSS_SKIP_OR_REVIVE: 'adunit-butterfly-boss-reserved',
  },
};

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = hashPassword(password, salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
}

export class GameDatabase {
  public readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedDefaults();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        openid TEXT UNIQUE NOT NULL,
        nickname TEXT NOT NULL,
        province TEXT NOT NULL DEFAULT '广东',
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
        player_nickname TEXT NOT NULL DEFAULT '蝴蝶棋手',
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

    // Safe migration for pre-existing SQLite databases created before online PvP columns
    const existingCols = new Set(
      (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name)
    );
    const migrations: [string, string][] = [
      ['board_json', "TEXT NOT NULL DEFAULT '[]'"],
      ['current_player', 'INTEGER NOT NULL DEFAULT 1'],
      ['combo_piece', 'INTEGER'],
      ['combo_count', 'INTEGER NOT NULL DEFAULT 0'],
      ['turn_count', 'INTEGER NOT NULL DEFAULT 0'],
      ['moves_since_capture', 'INTEGER NOT NULL DEFAULT 0'],
      ['p1_captured', 'INTEGER NOT NULL DEFAULT 0'],
      ['p2_captured', 'INTEGER NOT NULL DEFAULT 0'],
      ['game_status', "TEXT NOT NULL DEFAULT 'playing'"],
      ['winner', 'INTEGER'],
      ['win_reason', "TEXT NOT NULL DEFAULT ''"],
      ['move_seq', 'INTEGER NOT NULL DEFAULT 0'],
      ['last_move_json', 'TEXT'],
      ['emote_json', 'TEXT'],
      ['match_started_at', 'INTEGER NOT NULL DEFAULT 0'],
      ['time_limit_sec', 'INTEGER NOT NULL DEFAULT 0'],
    ];
    for (const [col, def] of migrations) {
      if (!existingCols.has(col)) {
        this.db.exec(`ALTER TABLE rooms ADD COLUMN ${col} ${def}`);
      }
    }
  }

  private seedDefaults(): void {
    const now = Date.now();

    // 1. Default admin account (override with ADMIN_USER/ADMIN_USERNAME & ADMIN_PASS/ADMIN_PASSWORD env vars)
    const adminUser = process.env.ADMIN_USER || process.env.ADMIN_USERNAME || 'admin';
    const adminPass = process.env.ADMIN_PASS || process.env.ADMIN_PASSWORD || 'butterfly2026';
    const existingAdmin = this.db
      .prepare('SELECT username FROM admin_users WHERE username = ?')
      .get(adminUser);
    if (!existingAdmin) {
      const salt = crypto.randomBytes(12).toString('hex');
      const stored = `${salt}:${hashPassword(adminPass, salt)}`;
      this.db
        .prepare('INSERT INTO admin_users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)')
        .run(adminUser, stored, 'superadmin', now);
    }

    // 2. Default remote config
    const existingCfg = this.db
      .prepare('SELECT key FROM remote_config WHERE key = ?')
      .get('app_config');
    if (!existingCfg) {
      this.db
        .prepare('INSERT INTO remote_config (key, value_json, updated_at) VALUES (?, ?, ?)')
        .run('app_config', JSON.stringify(DEFAULT_REMOTE_CONFIG), now);
    }

    // 3. Default announcement
    const annCount = (this.db.prepare('SELECT COUNT(*) as c FROM announcements').get() as { c: number }).c;
    if (annCount === 0) {
      this.db
        .prepare('INSERT INTO announcements (title, content, active, created_at) VALUES (?, ?, 1, ?)')
        .run(
          '蝴蝶棋 2.0 完整版冲关上线',
          '全新 30 关完整 9v9 冲关模式 + 12 关残局挑战 + 好友约战房间已开启，通关第 10 关领卡皮巴拉试用！',
          now
        );
    }

    // 4. Seed realistic demo players & match history ONLY when database is brand new (non-test or initial run)
    const playerCount = (this.db.prepare('SELECT COUNT(*) as c FROM players').get() as { c: number }).c;
    if (playerCount === 0 && process.env.SKIP_SEED !== '1') {
      const seeds = [
        { id: 'p_seed_1', name: '棋圣老周', prov: '广东', coins: 1850, rating: 1580, wins: 42, losses: 8, combo: 5, lv: 26, stars: 74, eg: 11, egStars: 31, theme: 'guochao', themes: ['fruit', 'pet', 'guochao'], weekly: 19 },
        { id: 'p_seed_2', name: '抹茶大福酱', prov: '浙江', coins: 1320, rating: 1410, wins: 31, losses: 11, combo: 4, lv: 20, stars: 55, eg: 9, egStars: 25, theme: 'dessert', themes: ['fruit', 'pet', 'dessert'], weekly: 15 },
        { id: 'p_seed_3', name: '阿杰爱下棋', prov: '江苏', coins: 960, rating: 1290, wins: 24, losses: 9, combo: 3, lv: 15, stars: 41, eg: 7, egStars: 19, theme: 'pet', themes: ['fruit', 'pet'], weekly: 12 },
        { id: 'p_seed_4', name: '佛系卡皮', prov: '四川', coins: 740, rating: 1210, wins: 17, losses: 7, combo: 3, lv: 10, stars: 27, eg: 5, egStars: 13, theme: 'pet', themes: ['fruit', 'pet'], weekly: 9 },
        { id: 'p_seed_5', name: '草莓奶盖', prov: '上海', coins: 580, rating: 1165, wins: 11, losses: 6, combo: 2, lv: 5, stars: 14, eg: 3, egStars: 8, theme: 'fruit', themes: ['fruit'], weekly: 6 },
        { id: 'p_seed_6', name: '小橘子阿林', prov: '北京', coins: 490, rating: 1135, wins: 6, losses: 4, combo: 2, lv: 2, stars: 6, eg: 1, egStars: 3, theme: 'fruit', themes: ['fruit'], weekly: 3 },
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

      const dayMs = 24 * 3600 * 1000;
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
          now - idx * 1800 * 1000
        );

        // Seed 7 days of match & telemetry data for rich dashboard charts
        const modes = ['campaign', 'campaign', 'endgame', 'ranked', 'ai'];
        for (let d = 0; d < 7; d++) {
          const ts = now - d * dayMs - idx * 600_000;
          const mode = modes[(d + idx) % modes.length];
          const lv = mode === 'campaign' ? Math.max(1, Math.min(s.lv, 1 + ((d + idx) % 10))) : mode === 'endgame' ? 1 + (d % 6) : 0;
          const res = (d + idx) % 4 === 0 ? 'loss' : 'win';
          const combo = res === 'win' ? 1 + ((d + idx) % 3) : 1;
          insMatch.run(
            s.id,
            s.name,
            mode,
            lv,
            res,
            res === 'win' ? 2 + ((d + idx) % 2) : 0,
            6 + ((d * 3 + idx) % 14),
            res === 'win' ? 4 + (d % 5) : 2,
            combo,
            32 + ((d * 11 + idx * 7) % 65),
            res === 'win' ? 120 + lv * 10 : 25,
            s.theme,
            ts
          );
          insEvent.run(s.id, 'game_start', JSON.stringify({ mode, skin_id: s.theme, puzzle_id: lv }), ts - 45_000);
          if (combo >= 2) {
            insEvent.run(s.id, 'combo_jump', JSON.stringify({ combo_count: combo, player: 1, skin_id: s.theme }), ts - 15_000);
          }
          insEvent.run(s.id, 'game_end', JSON.stringify({ mode, result: res, max_combo: combo, skin_id: s.theme }), ts);
        }
      });

      // Seed 2 live demo Friend Team-Up rooms
      this.db
        .prepare(`
          INSERT INTO rooms (room_code, host_id, host_name, guest_id, guest_name, rule_preset, starter_choice, theme_id, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run('8492', 'p_seed_1', '棋圣老周', 'p_seed_2', '抹茶大福酱', 'classic', 'host', 'guochao', 'playing', now - 420_000, now - 60_000);
      this.db
        .prepare(`
          INSERT INTO rooms (room_code, host_id, host_name, guest_id, guest_name, rule_preset, starter_choice, theme_id, status, created_at, updated_at)
          VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?)
        `)
        .run('5208', 'p_seed_5', '草莓奶盖', 'timed90', 'random', 'fruit', 'waiting', now - 180_000, now - 180_000);
    }
  }

  getRemoteConfig(): RemoteAppConfigRecord {
    const row = this.db
      .prepare('SELECT value_json FROM remote_config WHERE key = ?')
      .get('app_config') as { value_json: string } | undefined;
    if (!row) return { ...DEFAULT_REMOTE_CONFIG };
    try {
      return { ...DEFAULT_REMOTE_CONFIG, ...JSON.parse(row.value_json) };
    } catch {
      return { ...DEFAULT_REMOTE_CONFIG };
    }
  }

  saveRemoteConfig(patch: Partial<RemoteAppConfigRecord>): RemoteAppConfigRecord {
    const cur = this.getRemoteConfig();
    const next: RemoteAppConfigRecord = {
      ...cur,
      ...patch,
      ad_unit_ids: {
        ...cur.ad_unit_ids,
        ...(patch.ad_unit_ids ?? {}),
      },
      remote_phase:
        patch.ad_enabled !== undefined
          ? patch.ad_enabled
            ? 'V2_AD_MONETIZATION'
            : 'V1_GROWTH_NO_AD'
          : cur.remote_phase,
    };
    this.db
      .prepare(
        'INSERT INTO remote_config (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
      )
      .run('app_config', JSON.stringify(next), Date.now());
    return next;
  }

  logAdminAction(adminUser: string, action: string, target: string, detail: string): void {
    this.db
      .prepare('INSERT INTO admin_audit_logs (admin_user, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(adminUser, action, target, detail, Date.now());
  }

  close(): void {
    this.db.close();
  }
}
