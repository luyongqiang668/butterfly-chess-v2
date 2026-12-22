import { ButterflyChessApp } from './App';
import { WebAdapter } from './platform/WebAdapter';
import { THEMES } from './config/themes';

declare global {
  interface Window {
    __BUTTERFLY_APP__?: ButterflyChessApp;
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('#game-canvas element not found');

  const fpsEl = document.getElementById('dev-fps');
  const logList = document.getElementById('dev-log-list');
  const phaseBadge = document.getElementById('dev-phase-badge');
  const cloudBadge = document.getElementById('dev-cloud-badge');
  const adminLink = document.getElementById('dev-admin-link') as HTMLAnchorElement | null;
  const toggleAdBtn = document.getElementById('qa-toggle-ad');
  const kpiStart = document.getElementById('kpi-game_start');
  const kpiAd = document.getElementById('kpi-ad_show');
  const kpiCombo = document.getElementById('kpi-combo_jump');
  const kpiUnlock = document.getElementById('kpi-skin_unlock');
  const kpiEnd = document.getElementById('kpi-game_end');

  const adapter = new WebAdapter(canvas);
  let refreshPhaseUI = () => {};
  const app = new ButterflyChessApp(adapter, {
    onFpsUpdate: (fps) => {
      if (fpsEl) fpsEl.textContent = `${fps} FPS`;
    },
    onConfigSync: () => refreshPhaseUI(),
  });
  window.__BUTTERFLY_APP__ = app;

  refreshPhaseUI = () => {
    const on = app.adManager.isAdEnabled();
    if (phaseBadge) {
      phaseBadge.textContent = on ? 'V2.0 ad_enabled=true' : 'V1.0 ad_enabled=false';
      phaseBadge.style.background = on ? 'rgba(217, 83, 51, 0.14)' : 'rgba(43, 150, 94, 0.14)';
      phaseBadge.style.color = on ? '#D95333' : '#2B965E';
    }
    if (toggleAdBtn) {
      toggleAdBtn.textContent = on ? '切回 V1.0 零广告' : '热切 V2.0 广告态';
    }
  };

  app.apiClient.onStatusChange(({ connected, playerId, baseUrl }) => {
    if (cloudBadge) {
      if (connected) {
        cloudBadge.textContent = `云端已同步${playerId ? ` (${playerId.slice(0, 8)})` : ''}`;
        cloudBadge.style.background = 'rgba(43, 150, 94, 0.14)';
        cloudBadge.style.color = '#2B965E';
      } else {
        cloudBadge.textContent = '本地离线模式';
        cloudBadge.style.background = 'rgba(124, 95, 71, 0.12)';
        cloudBadge.style.color = '#7C5F47';
      }
    }
    if (adminLink) {
      if (connected) {
        adminLink.href = `${baseUrl || ''}/admin`;
        adminLink.style.display = 'inline-flex';
      } else {
        adminLink.style.display = 'none';
      }
    }
  });

  const refreshKpis = () => {
    const s = app.analytics.getSummary();
    if (kpiStart) kpiStart.textContent = String(s.game_start);
    if (kpiAd) kpiAd.textContent = String(s.ad_show);
    if (kpiCombo) kpiCombo.textContent = String(s.combo_jump);
    if (kpiUnlock) kpiUnlock.textContent = String(s.skin_unlock);
    if (kpiEnd) kpiEnd.textContent = String(s.game_end);
  };

  const appendLog = (time: string, tag: string, detail: string) => {
    if (!logList) return;
    const item = document.createElement('div');
    item.className = 'log-item';
    item.innerHTML = `<span class="log-time">${time}</span><span class="log-tag">${tag}</span><span class="log-detail">${detail}</span>`;
    logList.prepend(item);
    while (logList.children.length > 35) {
      logList.removeChild(logList.lastChild!);
    }
  };

  adapter.onApiLog((entry) => {
    appendLog(entry.time, entry.api, entry.detail);
  });

  app.analytics.onEvent(() => refreshKpis());
  refreshKpis();
  refreshPhaseUI();

  toggleAdBtn?.addEventListener('click', () => {
    const next = !app.adManager.isAdEnabled();
    app.adManager.setAdEnabled(next);
    refreshPhaseUI();
    app.scenes.showToast(next ? '已热切至 V2.0 (ad_enabled=true)' : '已切回 V1.0 零广告 (ad_enabled=false)');
  });

  document.getElementById('qa-open-puzzle')?.addEventListener('click', () => {
    app.scenes.navigate('puzzles');
  });

  document.getElementById('qa-open-room')?.addEventListener('click', () => {
    app.scenes.navigate('room');
  });

  document.getElementById('qa-open-endgame')?.addEventListener('click', () => {
    app.scenes.navigate('endgames');
  });

  document.getElementById('qa-open-profile')?.addEventListener('click', () => {
    app.scenes.navigate('profile');
  });

  document.getElementById('qa-open-lb')?.addEventListener('click', () => {
    app.scenes.navigate('leaderboard');
  });

  document.getElementById('qa-unlock-all')?.addEventListener('click', () => {
    THEMES.forEach((th) => app.store.unlockTheme(th.id, 'coins'));
    app.scenes.showToast('QA 快捷：已解锁全部 4 套主题皮肤');
  });

  document.getElementById('qa-sim-ad-err')?.addEventListener('click', () => {
    app.adManager.setAdEnabled(true);
    app.adManager.setSimulateAdErrorOnce(true);
    refreshPhaseUI();
    app.scenes.showToast('已模拟 V2.0 无广告填充：下次触发广告将直接兜底发奖');
  });

  document.getElementById('qa-reset')?.addEventListener('click', () => {
    localStorage.clear();
    location.reload();
  });

  app.start();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
