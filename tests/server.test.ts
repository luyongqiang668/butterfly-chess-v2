import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { AddressInfo } from 'node:net';
import { ButterflyServerInstance, createButterflyServer } from '../server/index';

describe('Butterfly Chess v2 Backend & Admin APIs', () => {
  let instance: ButterflyServerInstance;
  let baseUrl = '';
  let dbFile = '';
  let adminToken = '';
  let createdPlayerId = '';

  before(async () => {
    process.env.NO_AUTO_LISTEN = '1';
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'butterfly-chess-test-'));
    dbFile = path.join(tmpDir, 'test.sqlite');
    instance = createButterflyServer({ dbPath: dbFile });
    await new Promise<void>((resolve) => {
      instance.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = instance.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await instance.close();
    if (dbFile && fs.existsSync(dbFile)) {
      fs.rmSync(path.dirname(dbFile), { recursive: true, force: true });
    }
  });

  it('serves health check and default V1.0 zero-ad remote config', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; players: number; matches: number };
    assert.equal(health.ok, true);
    assert.ok(health.players >= 6, 'should seed initial players for operations overview');
    assert.ok(health.matches >= 10, 'should seed initial match records');

    const cfgRes = await fetch(`${baseUrl}/api/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = (await cfgRes.json()) as {
      ok: boolean;
      config: { ad_enabled: boolean; remote_phase: string };
      announcements: unknown[];
    };
    assert.equal(cfg.ok, true);
    assert.equal(cfg.config.ad_enabled, false);
    assert.equal(cfg.config.remote_phase, 'V1_GROWTH_NO_AD');
    assert.ok(Array.isArray(cfg.announcements));
  });

  it('registers player, syncs profile, records match, analytics, leaderboard and friend rooms', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: 'qa_client_001', nickname: '测试棋王', province: '浙江' }),
    });
    assert.equal(loginRes.status, 200);
    const login = (await loginRes.json()) as { ok: boolean; playerId: string };
    assert.equal(login.ok, true);
    assert.ok(login.playerId.startsWith('p_'));
    createdPlayerId = login.playerId;

    // Sync profile
    const syncRes = await fetch(`${baseUrl}/api/player/${encodeURIComponent(createdPlayerId)}/sync`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile: {
          nickname: '测试棋王',
          province: '浙江',
          coins: 980,
          rating: 1350,
          wins: 12,
          losses: 3,
          draws: 1,
          maxCombo: 4,
          highestClearedLevel: 15,
          puzzleStars: { 1: 3, 2: 3, 15: 2 },
          endgameStars: { 1: 3, 2: 2 },
          selectedTheme: 'guochao',
          unlockedThemes: ['fruit', 'guochao'],
          undoCards: 6,
          hintCards: 5,
          passXp: 320,
          weeklyClears: 15,
          provinceTodayCount: 5,
        },
      }),
    });
    assert.equal(syncRes.status, 200);
    const synced = (await syncRes.json()) as { ok: boolean; player: { coins: number; total_campaign_stars: number } };
    assert.equal(synced.ok, true);
    assert.equal(synced.player.coins, 980);
    assert.equal(synced.player.total_campaign_stars, 8);

    // Report match
    const matchRes = await fetch(`${baseUrl}/api/matches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: createdPlayerId,
        nickname: '测试棋王',
        mode: 'campaign',
        levelId: 15,
        result: 'win',
        stars: 3,
        turns: 18,
        captures: 9,
        maxCombo: 4,
        durationSec: 65,
        coinsEarned: 180,
        skinId: 'guochao',
      }),
    });
    assert.equal(matchRes.status, 201);

    // Report PRD 5.1 analytics
    const evRes = await fetch(`${baseUrl}/api/analytics/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: createdPlayerId,
        events: [
          { id: 'game_start', params: { mode: 'campaign', level_id: 15 } },
          { id: 'combo_jump', params: { combo_count: 4 } },
          { id: 'game_end', params: { result: 'win', stars: 3 } },
        ],
      }),
    });
    assert.equal(evRes.status, 201);
    const evJson = (await evRes.json()) as { ok: boolean; ingested: number };
    assert.equal(evJson.ingested, 3);

    // Leaderboard
    const lbRes = await fetch(`${baseUrl}/api/leaderboard?type=province`);
    assert.equal(lbRes.status, 200);
    const lb = (await lbRes.json()) as { ok: boolean; list: { province: string; totalClears: number }[] };
    assert.equal(lb.ok, true);
    assert.ok(lb.list.length >= 10);

    // Friend Room create & join
    const roomCreate = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode: '6789',
        hostId: createdPlayerId,
        hostName: '测试棋王',
        rulePreset: 'timed90',
        starterChoice: 'random',
        themeId: 'guochao',
      }),
    });
    assert.equal(roomCreate.status, 201);

    const roomJoin = await fetch(`${baseUrl}/api/rooms/6789/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guestId: 'p_friend_99', guestName: '微信老友' }),
    });
    assert.equal(roomJoin.status, 200);
    const joined = (await roomJoin.json()) as { ok: boolean; room: { status: string; guest_name: string } };
    assert.equal(joined.room.status, 'ready');
    assert.equal(joined.room.guest_name, '微信老友');
  });

  it('enforces admin authentication and supports full operations management workflow', async () => {
    // Reject unauthorized admin request
    const unauth = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(unauth.status, 401);

    // Login as default admin
    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_PASSWORD || 'butterfly2026' }),
    });
    assert.equal(loginRes.status, 200);
    const login = (await loginRes.json()) as { ok: boolean; token: string };
    assert.equal(login.ok, true);
    assert.ok(login.token.includes('.'));
    adminToken = login.token;

    const authHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    };

    // Overview KPIs
    const ovRes = await fetch(`${baseUrl}/api/admin/overview`, { headers: authHeaders });
    assert.equal(ovRes.status, 200);
    const ov = (await ovRes.json()) as {
      ok: boolean;
      kpis: { totalPlayers: number; totalMatches: number };
      trend: unknown[];
      funnel: unknown[];
    };
    assert.equal(ov.ok, true);
    assert.ok(ov.kpis.totalPlayers >= 7);
    assert.equal(ov.trend.length, 7);
    assert.ok(ov.funnel.length >= 6);

    // Grant coins & unlock skin for player
    const patchRes = await fetch(`${baseUrl}/api/admin/players/${encodeURIComponent(createdPlayerId)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        coinsDelta: 500,
        undoCards: 8,
        unlockTheme: 'pet',
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as {
      ok: boolean;
      player: { coins: number; undo_cards: number; unlocked_themes_json: string };
    };
    assert.equal(patched.player.coins, 1480);
    assert.equal(patched.player.undo_cards, 8);
    assert.ok(patched.player.unlocked_themes_json.includes('pet'));

    // Hot-toggle remote config V1 -> V2 and verify public /api/config reflects it immediately
    const cfgPut = await fetch(`${baseUrl}/api/admin/config`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        remote_phase: 'V2_MONETIZATION_AD',
        ad_enabled: true,
        daily_ad_limit: 20,
      }),
    });
    assert.equal(cfgPut.status, 200);

    const publicCfg = (await (await fetch(`${baseUrl}/api/config`)).json()) as {
      config: { ad_enabled: boolean; daily_ad_limit: number };
    };
    assert.equal(publicCfg.config.ad_enabled, true);
    assert.equal(publicCfg.config.daily_ad_limit, 20);

    // Create & delete announcement
    const annCreate = await fetch(`${baseUrl}/api/admin/announcements`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ title: '测试维护公告', content: '新版本已上线，欢迎体验30关完整冲关！' }),
    });
    assert.equal(annCreate.status, 201);
    const annJson = (await annCreate.json()) as { ok: boolean; id: number };
    assert.ok(annJson.id > 0);

    const annDel = await fetch(`${baseUrl}/api/admin/announcements/${annJson.id}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert.equal(annDel.status, 200);

    // CSV export
    const csvRes = await fetch(`${baseUrl}/api/admin/export/players.csv`, { headers: authHeaders });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('测试棋王'));

    // Audit log recorded actions
    const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs`, { headers: authHeaders });
    assert.equal(auditRes.status, 200);
    const audit = (await auditRes.json()) as { ok: boolean; logs: { action: string }[] };
    assert.ok(audit.logs.some((l) => l.action === 'update_player'));
    assert.ok(audit.logs.some((l) => l.action === 'update_remote_config'));

    // Admin dashboard HTML is served cleanly at /admin
    const adminHtmlRes = await fetch(`${baseUrl}/admin`);
    assert.equal(adminHtmlRes.status, 200);
    const html = await adminHtmlRes.text();
    assert.ok(html.includes('蝴蝶棋 2.0'));
  });
});
