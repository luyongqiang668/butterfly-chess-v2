import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADJACENTS,
  CENTER_HUB_ID,
  EDGES,
  hitTestNode,
  JUMPS,
  NODES,
} from '../src/core/topology';
import {
  applyMove,
  applyTurnPath,
  countPieces,
  createInitialState,
  getAllLegalMoves,
  getComboChainsFrom,
  getWinner,
} from '../src/core/rules';
import { chooseAIMove, computeHint } from '../src/core/ai';
import { PUZZLES } from '../src/core/puzzles';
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
    getFriendCloudStorage: async () => [
      { id: 'f1', nickname: '小橘子阿林', avatarColor: '#E86B4A', avatarChar: '林', clearedLevel: 2, totalStars: 6 },
      { id: 'f2', nickname: '草莓奶盖', avatarColor: '#E56B8B', avatarChar: '莓', clearedLevel: 5, totalStars: 14 },
    ],
    setUserCloudStorage: () => {},
    requestAnimationFrame: () => 0,
    logApiCall: () => {},
  };
}

test('Topology has 19 nodes, correct center hub degree, and anti-mistouch widened throat spacing', () => {
  assert.equal(NODES.length, 19);
  assert.equal(ADJACENTS[CENTER_HUB_ID].length, 6);
  assert.deepEqual([...ADJACENTS[CENTER_HUB_ID]], [6, 7, 8, 10, 11, 12]);
  assert.equal(EDGES.length, 30);
  assert.ok(NODES[7].x - NODES[6].x >= 110);
  assert.ok(NODES[11].x - NODES[10].x >= 110);
  for (const n of NODES) assert.equal(hitTestNode(n.x, n.y), n.id);
});

test('Initial game setup has 9 vs 9 pieces with empty center hub and 3 opening moves for P1', () => {
  const s = createInitialState(1);
  assert.equal(countPieces(s.board, 1), 9);
  assert.equal(countPieces(s.board, 2), 9);
  assert.equal(s.board[CENTER_HUB_ID], 0);
  const moves = getAllLegalMoves(s);
  assert.equal(moves.length, 3);
});

test('Multi-jump combo continues turn until no jumps remain (Level 3)', () => {
  const s0 = createInitialState(1, PUZZLES[2].board);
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

  // 1. V1.0 default -> must go strictly to onFallback()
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

  // 2. V2.0 enabled + ad error simulation -> zero crash, direct onSuccess + toast!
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

  // 3. Daily 15/day cap -> 16th call auto-downgrades to onFallback!
  for (let i = 0; i < 15; i++) {
    adMgr.showRewardedVideo('SL_IN_GAME_HINT', () => successCalled++, () => fallbackCalled++);
  }
  assert.equal(adMgr.isDailyLimitReached(), true);
  const prevFallback = fallbackCalled;
  adMgr.showRewardedVideo('SL_IN_GAME_HINT', () => successCalled++, () => fallbackCalled++);
  assert.equal(fallbackCalled, prevFallback + 1);
});

test('PRD 3.1 single-level reward formula and PRD 2.2 dynamic stamp priority rules are exact', () => {
  // Base=100, 3★ (+50%), 5-streak (+50%), Roulette ×5 => 100 * (1 + 0.5 + 0.5) * 5 = 1000
  const r = computeLevelRewardCoins({ baseCoins: 100, stars: 3, winStreak: 5, rouletteMultiplier: 5 });
  assert.equal(r.starBonus, 0.5);
  assert.equal(r.streakBonus, 0.5);
  assert.equal(r.totalCoins, 1000);

  // Base=100, 2★ (+20%), 2-streak (+10%), Roulette ×3 => 100 * 1.3 * 3 = 390
  const r2 = computeLevelRewardCoins({ baseCoins: 100, stars: 2, winStreak: 2, rouletteMultiplier: 3 });
  assert.equal(r2.totalCoins, 390);

  assert.equal(evaluateVictoryStamp({ maxCombo: 3, playerLost: 0, playerLeft: 1, durationSec: 8 }).badge, '一穿三·横扫千军');
  assert.equal(evaluateVictoryStamp({ maxCombo: 1, playerLost: 0, playerLeft: 3, durationSec: 20 }).badge, '无伤完胜·降维打击');
  assert.equal(evaluateVictoryStamp({ maxCombo: 1, playerLost: 2, playerLeft: 1, durationSec: 25 }).badge, '绝境翻盘·残局之王');
  assert.equal(evaluateVictoryStamp({ maxCombo: 1, playerLost: 1, playerLeft: 3, durationSec: 10 }).badge, '闪电快攻·手速惊人');
  assert.equal(evaluateVictoryStamp({ maxCombo: 1, playerLost: 2, playerLeft: 3, durationSec: 30 }).badge, '漂亮绝杀·步步为营');
});

test('All 30 campaign levels are valid with 6 Node Chests, 3 Bosses, and early levels verified 1-turn/fast solvable', () => {
  assert.equal(PUZZLES.length, 30);
  const chestLevels = PUZZLES.filter((p) => p.chest).map((p) => p.id);
  assert.deepEqual(chestLevels, [5, 10, 15, 20, 25, 30]);
  const bossLevels = PUZZLES.filter((p) => p.isBoss).map((p) => p.id);
  assert.deepEqual(bossLevels, [10, 20, 30]);

  for (const pz of PUZZLES) {
    assert.equal(pz.board.length, 19);
    const s0 = createInitialState(1, pz.board);
    assert.equal(s0.status, 'playing', `Level ${pz.id} (${pz.title}) must start playable`);
    assert.ok(getAllLegalMoves(s0).length > 0, `Level ${pz.id} must have legal P1 opening moves`);
  }

  // Verify teaching & combo levels (1..5, 7, 11, 12, 24) solve cleanly via computeHint
  for (const id of [1, 2, 3, 4, 5, 7, 11, 12, 24]) {
    const pz = PUZZLES[id - 1];
    let cur = createInitialState(1, pz.board);
    let turns = 0;
    while (cur.status === 'playing' && turns < pz.parTurns + 2) {
      if (cur.currentPlayer === 1) {
        const hint = computeHint(cur)!;
        cur = applyTurnPath(cur, hint);
        turns++;
      } else {
        const ai = chooseAIMove(cur, pz.aiDifficulty)!;
        cur = applyTurnPath(cur, ai);
      }
    }
    assert.equal(getWinner(cur.status), 1, `Level ${id} (${pz.title}) must be winnable by P1`);
  }
});

test('Three-tier Leaderboard detects friend overtake, increments province total, and ranks 30-player weekly group', async () => {
  const plat = createMockPlatform();
  const analytics = new Analytics(plat);
  const store = new Store(plat, analytics);
  const lb = new LeaderboardManager(plat, store);
  await lb.refreshFriends();

  assert.equal(lb.getFriendsAtLevel(2).length, 1);
  assert.equal(lb.detectOvertakenFriend(1, 3)?.nickname, '小橘子阿林');

  const beforeProv = lb.getProvinceRankings().find((p) => p.isSelfProvince)!.totalClears;
  store.recordMatchEnd({ mode: 'puzzle', result: 'win', maxCombo: 2, puzzleId: 3, puzzleStars: 3, customCoins: 100 });
  const afterProv = lb.getProvinceRankings().find((p) => p.isSelfProvince)!.totalClears;
  assert.equal(afterProv, beforeProv + 1);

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
