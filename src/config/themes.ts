export type ThemeId = 'fruit' | 'pet' | 'guochao' | 'dessert';

export interface ThemeUnlockRule {
  type: 'free' | 'ad_or_invite' | 'vip_or_pass' | 'pass_or_coins';
  adsRequired?: number;
  invitesRequired?: number;
  priceYuan?: number;
  coinsPrice?: number;
  passLevelRequired?: number;
  tag: string;
  unlockHint: string;
}

export interface SkinTheme {
  id: ThemeId;
  code: string;
  name: string;
  subtitle: string;
  tier: 'L1 免费经典' | 'L2 潮玩爆款' | 'L3 国潮珍稀' | 'L2 季限高颜';
  topName: string; // Player 2 (Top camp)
  bottomName: string; // Player 1 (Bottom camp)
  topAssetKey: string;
  bottomAssetKey: string;
  topRingColor: string;
  bottomRingColor: string;
  particleTopColors: string[];
  particleBottomColors: string[];
  captureSoundStyle: 'splash' | 'pop' | 'jade' | 'chime';
  unlock: ThemeUnlockRule;
  palette: {
    pageBgTop: string;
    pageBgBottom: string;
    boardSurfaceTop: string;
    boardSurfaceBottom: string;
    boardFrameOuter: string;
    boardFrameInner: string;
    woodGrainColor: string;
    grooveOuter: string;
    grooveInner: string;
    grooveHighlight: string;
    slotRecessTop: string;
    slotRecessBottom: string;
    slotRim: string;
    hubRing: string;
    hubStar: string;
    hubGlow: string;
    validDot: string;
    jumpPath: string;
    captureWarn: string;
    textPrimary: string;
    textSecondary: string;
    accent: string;
    cardBg: string;
  };
}

export const THEMES: readonly SkinTheme[] = [
  {
    id: 'fruit',
    code: '01',
    name: '经典水果',
    subtitle: '红草莓 VS 绿猕猴桃 · 温润原木果盘',
    tier: 'L1 免费经典',
    topName: '红草莓',
    bottomName: '绿猕猴桃',
    topAssetKey: 'fruit_top',
    bottomAssetKey: 'fruit_bottom',
    topRingColor: '#E8534A',
    bottomRingColor: '#3BA96B',
    particleTopColors: ['#FF5252', '#FF8A80', '#FFD54F', '#66BB6A'],
    particleBottomColors: ['#66BB6A', '#A5D6A7', '#DCE775', '#FFFFFF'],
    captureSoundStyle: 'splash',
    unlock: {
      type: 'free',
      tag: '默认免费',
      unlockHint: '全年龄默认免费皮肤',
    },
    palette: {
      pageBgTop: '#FBF5EC',
      pageBgBottom: '#F1E2CC',
      boardSurfaceTop: '#F3DCBA',
      boardSurfaceBottom: '#E4C192',
      boardFrameOuter: '#B88450',
      boardFrameInner: '#FDF2E2',
      woodGrainColor: 'rgba(148, 98, 52, 0.08)',
      grooveOuter: '#9A693C',
      grooveInner: '#B98553',
      grooveHighlight: 'rgba(255, 246, 232, 0.65)',
      slotRecessTop: '#C99B68',
      slotRecessBottom: '#EBD0AA',
      slotRim: 'rgba(122, 78, 40, 0.45)',
      hubRing: '#D98E2B',
      hubStar: '#F2B84B',
      hubGlow: 'rgba(242, 184, 75, 0.35)',
      validDot: '#2EA866',
      jumpPath: '#E8613C',
      captureWarn: '#E63946',
      textPrimary: '#4A2F1B',
      textSecondary: '#866244',
      accent: '#E25B3B',
      cardBg: 'rgba(255, 251, 244, 0.94)',
    },
  },
  {
    id: 'pet',
    code: '02',
    name: '萌宠潮玩',
    subtitle: '卡皮巴拉 VS 呆萌小鳄鱼 · 森林微缩木盘',
    tier: 'L2 潮玩爆款',
    topName: '卡皮巴拉',
    bottomName: '呆萌小鳄鱼',
    topAssetKey: 'pet_top',
    bottomAssetKey: 'pet_bottom',
    topRingColor: '#DF7A4B',
    bottomRingColor: '#3E9D90',
    particleTopColors: ['#FF9F43', '#EE7744', '#FFD166', '#8BC34A'],
    particleBottomColors: ['#45B7A8', '#7AD7C7', '#A8E6CF', '#FFF59D'],
    captureSoundStyle: 'pop',
    unlock: {
      type: 'ad_or_invite',
      adsRequired: 3,
      invitesRequired: 2,
      coinsPrice: 600,
      tag: '广告/裂变解锁',
      unlockHint: '看 3 次激励视频、邀 2 位好友或 600 金币解锁',
    },
    palette: {
      pageBgTop: '#EEF6EE',
      pageBgBottom: '#D6E8D8',
      boardSurfaceTop: '#EEDBBE',
      boardSurfaceBottom: '#DEC096',
      boardFrameOuter: '#799968',
      boardFrameInner: '#F6EFE0',
      woodGrainColor: 'rgba(120, 92, 56, 0.08)',
      grooveOuter: '#7D6344',
      grooveInner: '#A88961',
      grooveHighlight: 'rgba(255, 250, 238, 0.6)',
      slotRecessTop: '#BC9A6E',
      slotRecessBottom: '#E6D0AD',
      slotRim: 'rgba(84, 114, 72, 0.42)',
      hubRing: '#D9822B',
      hubStar: '#F5A623',
      hubGlow: 'rgba(245, 166, 35, 0.34)',
      validDot: '#2B9D8F',
      jumpPath: '#E76F51',
      captureWarn: '#D94343',
      textPrimary: '#2D4334',
      textSecondary: '#5F7A67',
      accent: '#E07A48',
      cardBg: 'rgba(250, 253, 249, 0.94)',
    },
  },
  {
    id: 'guochao',
    code: '03',
    name: '国潮福运',
    subtitle: '柿柿如意 VS 步步高升 · 宫廷红木雕漆盘',
    tier: 'L3 国潮珍稀',
    topName: '柿柿如意',
    bottomName: '步步高升',
    topAssetKey: 'guochao_top',
    bottomAssetKey: 'guochao_bottom',
    topRingColor: '#D94E2A',
    bottomRingColor: '#2E8B57',
    particleTopColors: ['#F4C44E', '#E85A34', '#FFE082', '#C62828'],
    particleBottomColors: ['#43A047', '#F4C44E', '#A5D6A7', '#FFF8E1'],
    captureSoundStyle: 'jade',
    unlock: {
      type: 'vip_or_pass',
      priceYuan: 18,
      coinsPrice: 1200,
      passLevelRequired: 5,
      tag: '¥18 珍稀/战令',
      unlockHint: '¥18 限时直购、1200 金币或战令 Lv.5 领取',
    },
    palette: {
      pageBgTop: '#F8EFE6',
      pageBgBottom: '#EAD8C7',
      boardSurfaceTop: '#7B231E',
      boardSurfaceBottom: '#571513',
      boardFrameOuter: '#C69745',
      boardFrameInner: '#9E342C',
      woodGrainColor: 'rgba(244, 196, 78, 0.06)',
      grooveOuter: '#3B0D0B',
      grooveInner: '#B8893D',
      grooveHighlight: 'rgba(255, 224, 138, 0.45)',
      slotRecessTop: '#3E0E0C',
      slotRecessBottom: '#6D201B',
      slotRim: 'rgba(229, 184, 92, 0.55)',
      hubRing: '#F0C45C',
      hubStar: '#FFE08A',
      hubGlow: 'rgba(240, 196, 92, 0.45)',
      validDot: '#52D681',
      jumpPath: '#FFD166',
      captureWarn: '#FF595E',
      textPrimary: '#4A1B17',
      textSecondary: '#8A5243',
      accent: '#C43828',
      cardBg: 'rgba(255, 250, 242, 0.95)',
    },
  },
  {
    id: 'dessert',
    code: '04',
    name: '夏日甜品',
    subtitle: '草莓冰淇淋 VS 抹茶大福 · 马卡龙瓷盘',
    tier: 'L2 季限高颜',
    topName: '草莓冰淇淋',
    bottomName: '抹茶大福',
    topAssetKey: 'dessert_top',
    bottomAssetKey: 'dessert_bottom',
    topRingColor: '#EA7A96',
    bottomRingColor: '#67AC78',
    particleTopColors: ['#FF9EB5', '#FFD6E0', '#FFF3B0', '#FFFFFF'],
    particleBottomColors: ['#8CD19D', '#C5E8CC', '#FFF9DB', '#FFFFFF'],
    captureSoundStyle: 'chime',
    unlock: {
      type: 'pass_or_coins',
      passLevelRequired: 3,
      adsRequired: 3,
      coinsPrice: 800,
      tag: '夏日通行证限定',
      unlockHint: '夏日战令 Lv.3 解锁，或 800 金币 / 3 次广告试用解锁',
    },
    palette: {
      pageBgTop: '#FFF5F7',
      pageBgBottom: '#EDF7EE',
      boardSurfaceTop: '#FFF8F4',
      boardSurfaceBottom: '#F6E8E2',
      boardFrameOuter: '#E5A3B2',
      boardFrameInner: '#FFFFFF',
      woodGrainColor: 'rgba(229, 163, 178, 0.07)',
      grooveOuter: '#D9B1B8',
      grooveInner: '#E7C8CE',
      grooveHighlight: 'rgba(255, 255, 255, 0.85)',
      slotRecessTop: '#E8CFD4',
      slotRecessBottom: '#FDF4F5',
      slotRim: 'rgba(204, 142, 156, 0.42)',
      hubRing: '#E4829C',
      hubStar: '#F6B1C3',
      hubGlow: 'rgba(234, 122, 150, 0.34)',
      validDot: '#58B474',
      jumpPath: '#E86C8D',
      captureWarn: '#E63956',
      textPrimary: '#52343D',
      textSecondary: '#906B76',
      accent: '#E56B8B',
      cardBg: 'rgba(255, 255, 255, 0.94)',
    },
  },
];

export function getThemeById(id: ThemeId): SkinTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
