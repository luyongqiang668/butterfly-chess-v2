import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADJACENTS,
  CENTER_HUB_ID,
  EDGES,
  hitTestNode,
  JUMPS,
  LINES,
  NODES,
  SOCKET_RADIUS_RPX,
  TOKEN_DIAMETER_RPX,
} from '../src/core/topology';
import {
  applyTurnPath,
  countPieces,
  createInitialState,
  getAllLegalMoves,
  getComboChainsFrom,
  getWinner,
} from '../src/core/rules';
import { chooseAIMove, computeHint } from '../src/core/ai';
import {
  CAMPAIGN_LEVELS,
  computeCampaignStars,
  isCampaignGoalMet,
  isTimedCampaignLevel,
} from '../src/core/campaign';
import { ENDGAME_CHALLENGES } from '../src/core/puzzles';
import {
  APP_CONFIG,
  computeLevelRewardCoins,
  evaluateVictoryStamp,
  GAME_SYSTEMS,
} from '../src/config/gameSystems';
import { AdManager } from '../src/systems/AdManager';
import { Analytics } from '../src/systems/Analytics';
import { Store } from '../src/systems/Store';
import { LeaderboardManager } from '../src/systems/Leaderboard';
import { PlatformAdapter } from '../src/platform/PlatformAdapter';
import { WeChatAdapter } from '../src/platform/WeChatAdapter';

function createMockPlatform(): PlatformAdapter {
  const mem = new Map<string, string>();
  return {
    name: 'web',
    getCanvas: () => ({ width: 750, height: 1460, getContext: () => null }),
    getViewportSize: () => ({ width: 375, height: 730, dpr: 2 }),
    onResize: () => {},
    onPointerDown: () => {},
    onPointerMove: () => {},
    onPointerUp: () => {},
    createImage: () => ({ src: '', width: 0, height: 0, onload: null, onerror: null }),
    vibrateShort: () => {},
    getStorage: (k) => mem.get(k) ?? null,
    setStorage: (k, v) => {
      mem.set(k, v);
    },
    showRewardedVideoAd: async () => true,
    shareInvite: async () => true,
    copyToClipboard: async () => true,
    getLaunchQuery: () => ({}),
    getFriendCloudStorage: async () => [
      { id: 'f1', nickname: '小橘子阿林', avatarColor: '#E86B4A', avatarChar: '林', clearedLevel: 2, totalStars: 6 },
      { id: 'f2', nickname: '草莓奶盖', avatarColor: '#E56B8B', avatarChar: '莓', clearedLevel: 5, totalStars: 14 },
    ],
    setUserCloudStorage: () => {},
    requestAnimationFrame: () => 0,
    logApiCall: () => {},
  };
}

test('Topology has 19 strictly collinear nodes, recessed socket clearance, and anti-mistouch spacing', () => {
  assert.equal(NODES.length, 19);
  assert.equal(ADJACENTS[CENTER_HUB_ID].length, 6);
  assert.deepEqual([...ADJACENTS[CENTER_HUB_ID]], [6, 7, 8, 10, 11, 12]);
  assert.equal(EDGES.length, 30);
  assert.ok(NODES[7].x - NODES[6].x >= 110);
  assert.ok(NODES[11].x - NODES[10].x >= 110);
  assert.ok(SOCKET_RADIUS_RPX * 2 > TOKEN_DIAMETER_RPX, 'Carved sockets must frame seated pieces');

  // Every line in LINES must be 100% mathematically straight (cross product === 0)
  for (const line of LINES) {
    const a = NODES[line[0]];
    const b = NODES[line[line.length - 1]];
    for (let i = 1; i < line.length - 1; i++) {
      const p = NODES[line[i]];
      const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      assert.equal(cross, 0, `Node ${p.id} must lie strictly on line ${line[0]}-${line[line.length - 1]}`);
    }
  }

  for (const n of NODES) assert.equal(hitTestNode(n.x, n.y), n.id);
});

test('Initial full-board game setup has 9 vs 9 pieces with empty center hub and 3 opening moves for P1', () => {
  const s = createInitialState(1);
  assert.equal(countPieces(s.board, 1), 9);
  assert.equal(countPieces(s.board, 2), 9);
  assert.equal(s.board[CENTER_HUB_ID], 0);
  const moves = getAllLegalMoves(s);
  assert.equal(moves.length, 3);
  const rookieMove = chooseAIMove(s, 'rookie');
  assert.ok(rookieMove && rookieMove.steps.length > 0);
});

test('Multi-jump combo continues turn until no jumps remain (Endgame #2 蝴蝶穿心)', () => {
  const s0 = createInitialState(1, ENDGAME_CHALLENGES[1].board);
  const chains = getComboChainsFrom(s0.board, 16, 1);
  assert.equal(chains.length, 1);
  assert.equal(chains[0].steps.length, 3);
  const finalState = applyTurnPath(s0, chains[0]);
  assert.equal(finalState.status, 'p1_win_annihilation');
});

test('V1.0 default config has ad_enabled=false and AdManager handles V1 fallback, V2 error fallback & 15/day cap', () => {
  assert.equal(APP_CONFIG.ad_enabled, false);
  assert.equal(GAME_SYSTEMS.version_strategy.ad_enabled, false);
  assert.equal(GAME_SYSTEMS.version_strategy.daily_ad_limit, 15);

  const plat = createMockPlatform();
  const analytics = new Analytics(plat);
  const adMgr = new AdManager(plat, analytics);

  let fallbackCalled = 0;
  let successCalled = 0;
  adMgr.showRewardedVideo(
    'SL_SETTLEMENT_ROULETTE',
    () => successCalled++,
    () => fallbackCalled++
  );
  assert.equal(fallbackCalled, 1);
  assert.equal(successCalled, 0);
  assert.match(adMgr.getSlotLabel('SL_IN_GAME_HINT'), /分享/);

  const notices: string[] = [];
  adMgr.setCallbacks({ onNotify: (m) => notices.push(m) });
  adMgr.setAdEnabled(true);
  adMgr.setSimulateAdErrorOnce(true);
  adMgr.showRewardedVideo(
    'SL_IN_GAME_UNDO',
    () => successCalled++,
    () => fallbackCalled++
  );
  assert.equal(successCalled, 1);
  assert.ok(notices.includes('今日福利已直接为您开启'));

  for (let i = 0; i < 15; i++) {
    adMgr.showRewardedVideo('SL_IN_GAME_HINT', () => successCalled++, () => fallbackCalled++);
  }
  assert.equal(adMgr.isDailyLimitReached(), true);
  const prevFallback = fallbackCalled;
  adMgr.showRewardedVideo('SL_IN_GAME_HINT', () => successCalled++, () => fallbackCalled++);
  assert.equal(fallbackCalled, prevFallback + 1);
});

test('PRD 3.1 single-level reward formula and PRD 2.2 dynamic stamp priority rules are exact', () => {
  const r = computeLevelRewardCoins({ baseCoins: 100, stars: 3, winStreak: 5, rouletteMultiplier: 5 });
  assert.equal(r.starBonus, 0.5);
  assert.equal(r.streakBonus, 0.5);
  assert.equal(r.totalCoins, 1000);

  const r2 = computeLevelRewardCoins({ baseCoins: 100, stars: 2, winStreak: 2, rouletteMultiplier: 3 });
  assert.equal(r2.totalCoins, 390);

  assert.equal(evaluateVictoryStamp({ maxCombo: 3, playerLost: 0, playerLeft: 1, durationSec: 8 }).badge, '一穿三·横扫千军');
  assert.equal(evaluateVictoryStamp({ maxCombo: 1, playerLost: 0, playerLeft: 3, durationSec: 20 }).badge, '无伤完胜·降维打击');
  assert.equal(evaluateVictoryStamp({ maxCombo: 1, playerLost: 2, playerLeft: 1, durationSec: 25 }).badge, '绝境翻盘·残局之王');
  assert.equal(evaluateVictoryStamp({ maxCombo: 1, playerLost: 1, playerLeft: 3, durationSec: 10 }).badge, '闪电快攻·手速惊人');
  assert.equal(evaluateVictoryStamp({ maxCombo: 1, playerLost: 2, playerLeft: 3, durationSec: 30 }).badge, '漂亮绝杀·步步为营');
});

test('All 30 full-board campaign levels have valid limits, 6 Node Chests, 3 Bosses, and goal/star logic', () => {
  assert.equal(CAMPAIGN_LEVELS.length, 30);
  const chestLevels = CAMPAIGN_LEVELS.filter((l) => l.chest).map((l) => l.id);
  assert.deepEqual(chestLevels, [5, 10, 15, 20, 25, 30]);
  const bossLevels = CAMPAIGN_LEVELS.filter((l) => l.isBoss).map((l) => l.id);
  assert.deepEqual(bossLevels, [10, 20, 30]);

  for (const lv of CAMPAIGN_LEVELS) {
    if (isTimedCampaignLevel(lv)) {
      assert.ok((lv.timeLimitSec ?? 0) >= 60, `Timed level ${lv.id} must have timeLimitSec`);
    } else {
      assert.ok((lv.maxTurns ?? 0) >= 16, `Step-limited level ${lv.id} must have maxTurns`);
    }
    assert.ok(lv.star3Threshold > lv.star2Threshold, `Level ${lv.id} star3 > star2`);
  }

  // Level 1: capture 3 pieces within 16 turns
  const lv1 = CAMPAIGN_LEVELS[0];
  assert.equal(isCampaignGoalMet(lv1, { p1Captured: 2, maxCombo: 1, winner: null }), false);
  assert.equal(isCampaignGoalMet(lv1, { p1Captured: 3, maxCombo: 1, winner: null }), true);
  assert.equal(computeCampaignStars(lv1, { remainingTurns: 9, remainingSec: 0, undosUsed: 0 }), 3);
  assert.equal(computeCampaignStars(lv1, { remainingTurns: 9, remainingSec: 0, undosUsed: 1 }), 2);
  assert.equal(computeCampaignStars(lv1, { remainingTurns: 2, remainingSec: 0, undosUsed: 0 }), 1);

  // Level 4: capture 4 + 2-combo
  const lv4 = CAMPAIGN_LEVELS[3];
  assert.equal(isCampaignGoalMet(lv4, { p1Captured: 4, maxCombo: 1, winner: null }), false);
  assert.equal(isCampaignGoalMet(lv4, { p1Captured: 4, maxCombo: 2, winner: null }), true);
  // Full board win ALWAYS clears any level!
  assert.equal(isCampaignGoalMet(lv4, { p1Captured: 2, maxCombo: 1, winner: 1 }), true);
});

test('All 12 curated Endgame Challenges are playable and early/combo challenges solve cleanly via computeHint', () => {
  assert.equal(ENDGAME_CHALLENGES.length, 12);
  for (const eg of ENDGAME_CHALLENGES) {
    assert.equal(eg.board.length, 19);
    const s0 = createInitialState(1, eg.board);
    assert.equal(s0.status, 'playing', `Endgame #${eg.id} (${eg.title}) must start playable`);
    assert.ok(getAllLegalMoves(s0).length > 0, `Endgame #${eg.id} must have legal P1 opening moves`);
  }

  for (const id of [1, 2, 3, 4, 5, 6, 7, 11]) {
    const eg = ENDGAME_CHALLENGES[id - 1];
    let cur = createInitialState(1, eg.board);
    let turns = 0;
    while (cur.status === 'playing' && turns < eg.parTurns + 2) {
      if (cur.currentPlayer === 1) {
        const hint = computeHint(cur)!;
        cur = applyTurnPath(cur, hint);
        turns++;
      } else {
        const ai = chooseAIMove(cur, eg.aiDifficulty)!;
        cur = applyTurnPath(cur, ai);
      }
    }
    assert.equal(getWinner(cur.status), 1, `Endgame #${id} (${eg.title}) must be winnable by P1`);
  }
});

test('Store tracks Campaign and Endgame Challenge progress independently and Leaderboard works cleanly', async () => {
  const plat = createMockPlatform();
  const analytics = new Analytics(plat);
  const store = new Store(plat, analytics);
  const lb = new LeaderboardManager(plat, store);
  await lb.refreshFriends();

  assert.equal(lb.getFriendsAtLevel(2).length, 1);
  assert.equal(lb.detectOvertakenFriend(1, 3)?.nickname, '小橘子阿林');

  const beforeProv = lb.getProvinceRankings().find((p) => p.isSelfProvince)!.totalClears;
  store.recordMatchEnd({ mode: 'campaign', result: 'win', maxCombo: 2, puzzleId: 3, puzzleStars: 3, customCoins: 100 });
  const afterProv = lb.getProvinceRankings().find((p) => p.isSelfProvince)!.totalClears;
  assert.equal(afterProv, beforeProv + 1);
  assert.equal(store.profile.highestClearedLevel, 3);
  assert.equal(store.getTotalPuzzleStars(), 3);
  assert.equal(store.getClearedEndgameCount(), 0);

  // Endgame challenge updates endgameStars without affecting main campaign highestClearedLevel
  store.recordMatchEnd({ mode: 'endgame', result: 'win', maxCombo: 3, endgameId: 2, endgameStars: 3, customCoins: 95 });
  assert.equal(store.profile.highestClearedLevel, 3);
  assert.equal(store.getClearedEndgameCount(), 1);
  assert.equal(store.getTotalEndgameStars(), 3);

  const weekly = lb.getWeeklyGroupRankings();
  assert.equal(weekly.length, 30);
  assert.ok(weekly.some((w) => w.isSelf && w.weeklyClears === 1));
});

test('Jump lookup table is symmetric', () => {
  for (let from = 0; from < 19; from++) {
    for (const j of JUMPS[from]) {
      const reverse = JUMPS[j.to].find((r) => r.over === j.over && r.to === from);
      assert.ok(reverse);
    }
  }
});

test('AI actively advances and breaks deadlocks instead of passively turtling in back rows', () => {
  // Standoff position: P2 has safe back-row shuffles (0->1, 3->4) and active forward moves (6->9, 7->9, 8->9)
  const board = new Array(19).fill(0) as (0 | 1 | 2)[];
  for (const n of [0, 3, 6, 7, 8]) board[n] = 2;
  for (const n of [10, 11, 12, 13, 14, 17]) board[n] = 1;

  for (const diff of ['rookie', 'easy', 'medium', 'hard'] as const) {
    const s = createInitialState(2, board);
    s.movesSinceCapture = 6;
    const move = chooseAIMove(s, diff);
    assert.ok(move, `AI (${diff}) must return a legal move`);
    const fromRow = NODES[move.from].row;
    const toRow = NODES[move.finalTo].row;
    assert.ok(
      toRow > fromRow || move.capturedNodes.length > 0,
      `AI (${diff}) should break deadlock by advancing/attacking, got ${move.from}(row ${fromRow}) -> ${move.finalTo}(row ${toRow})`
    );
  }

  // Full 9v9 playtest where P1 plays cautiously: AI must still engage & trigger captures within 16 plies
  for (const diff of ['rookie', 'easy', 'medium', 'hard'] as const) {
    let cur = createInitialState(1);
    let totalCaptures = 0;
    for (let ply = 0; ply < 18 && cur.status === 'playing'; ply++) {
      const m = chooseAIMove(cur, cur.currentPlayer === 2 ? diff : 'medium')!;
      assert.ok(m, `Ply ${ply} on ${diff} must have a move`);
      cur = applyTurnPath(cur, m);
      totalCaptures = cur.p1Captured + cur.p2Captured;
    }
    assert.ok(
      totalCaptures >= 2,
      `Full 9v9 game vs AI (${diff}) should engage actively (expected >=2 captures within 18 plies, got ${totalCaptures})`
    );
    assert.notEqual(cur.status, 'draw_repetition', `AI (${diff}) must not stall into repetition draw`);
  }
});

test('WeChat invite entry point registers share menus, passes room query, copies clipboard, and parses cold/warm launch invites', async () => {
  const calls: { api: string; payload: unknown }[] = [];
  let onShowHandler: ((res: { query?: Record<string, unknown> }) => void) | null = null;
  let shareMenuRegistered = false;
  let onShareCallback: (() => { title: string; imageUrl: string }) | null = null;

  const mockWx = {
    getWindowInfo: () => ({ pixelRatio: 2, windowWidth: 390, windowHeight: 844 }),
    createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
    showShareMenu: (opts: unknown) => {
      shareMenuRegistered = true;
      calls.push({ api: 'showShareMenu', payload: opts });
    },
    onShareAppMessage: (fn: () => { title: string; imageUrl: string }) => {
      onShareCallback = fn;
    },
    onShareTimeline: () => {},
    shareAppMessage: (payload: unknown) => {
      calls.push({ api: 'shareAppMessage', payload });
    },
    setClipboardData: (opts: { data: string; success?: () => void }) => {
      calls.push({ api: 'setClipboardData', payload: opts.data });
      opts.success?.();
    },
    getLaunchOptionsSync: () => ({
      query: { room: '8899', host: '棋圣老周', rule: 'timed90', starter: 'guest' },
    }),
    onShow: (fn: (res: { query?: Record<string, unknown> }) => void) => {
      onShowHandler = fn;
    },
  };

  (globalThis as unknown as { wx?: unknown }).wx = mockWx;
  try {
    const adapter = new WeChatAdapter();
    assert.equal(shareMenuRegistered, true);
    assert.ok(onShareCallback, 'must register wx.onShareAppMessage');
    const passiveShare = (onShareCallback as () => { title: string; imageUrl: string })();
    assert.equal(passiveShare.imageUrl, 'assets/share_cover.png');

    // Outgoing room invite carries query payload + share cover image
    const ok = await adapter.shareInvite('房间 #4321｜来和我组局', 'room=4321&host=测试&rule=classic');
    assert.equal(ok, true);
    const shareCall = calls.find((c) => c.api === 'shareAppMessage')?.payload as {
      title: string;
      imageUrl: string;
      query: string;
    };
    assert.ok(shareCall, 'wx.shareAppMessage must be invoked');
    assert.equal(shareCall.imageUrl, 'assets/share_cover.png');
    assert.equal(shareCall.query, 'room=4321&host=测试&rule=classic');

    // Clipboard copy works via wx.setClipboardData
    const copied = await adapter.copyToClipboard('【蝴蝶棋 2.0 好友约战】房间号 #4321');
    assert.equal(copied, true);
    assert.equal(calls.find((c) => c.api === 'setClipboardData')?.payload, '【蝴蝶棋 2.0 好友约战】房间号 #4321');

    // Cold launch invite query parsed from wx.getLaunchOptionsSync
    const launchQ = adapter.getLaunchQuery();
    assert.equal(launchQ.room, '8899');
    assert.equal(launchQ.host, '棋圣老周');
    assert.equal(launchQ.rule, 'timed90');

    // Warm resume invite query parsed from wx.onShow
    let receivedWarm: Record<string, string> | null = null;
    adapter.onShowQuery((q) => {
      receivedWarm = q;
    });
    assert.ok(onShowHandler, 'must subscribe to wx.onShow');
    (onShowHandler as (res: { query?: Record<string, unknown> }) => void)({
      query: { room: '7766', host: '阿杰爱下棋', rule: 'capture5' },
    });
    assert.deepEqual(receivedWarm, { room: '7766', host: '阿杰爱下棋', rule: 'capture5' });
  } finally {
    delete (globalThis as unknown as { wx?: unknown }).wx;
  }
});


