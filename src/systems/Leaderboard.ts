import { FriendCloudEntry, PlatformAdapter } from '../platform/PlatformAdapter';
import { Store } from './Store';

export interface FriendRankRow extends FriendCloudEntry {
  isSelf: boolean;
  rank: number;
}

export interface ProvinceRankRow {
  province: string;
  totalClears: number;
  isSelfProvince: boolean;
  rank: number;
}

export interface WeeklyGroupRow {
  id: string;
  nickname: string;
  avatarColor: string;
  avatarChar: string;
  weeklyClears: number;
  isSelf: boolean;
  rank: number;
  prizeText?: string;
}

export const PROVINCE_LIST = [
  '广东',
  '浙江',
  '江苏',
  '四川',
  '北京',
  '上海',
  '山东',
  '福建',
  '湖北',
  '湖南',
] as const;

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

const WEEKLY_GROUP_SEEDS: readonly { name: string; color: string; clears: number }[] = [
  { name: '南风不竞', color: '#D95333', clears: 24 },
  { name: '草莓汽水', color: '#E56B8B', clears: 21 },
  { name: '竹林听雨', color: '#2E9D64', clears: 18 },
  { name: '橘猫连跳', color: '#E88A25', clears: 15 },
  { name: '抹茶团子', color: '#58A66A', clears: 13 },
  { name: '棋坛小白', color: '#4A8FE2', clears: 11 },
  { name: '卡皮巴拉王', color: '#DF7A4B', clears: 10 },
  { name: '青瓷月影', color: '#3E9D90', clears: 9 },
  { name: '闪电五连', color: '#7D5BA6', clears: 8 },
  { name: '柿柿顺心', color: '#C84B31', clears: 7 },
  { name: '鳄鱼爱吃糖', color: '#38A394', clears: 6 },
  { name: '松鼠棋客', color: '#B07D56', clears: 5 },
  { name: '星芒旅人', color: '#4B74D9', clears: 4 },
  { name: '大福糯米', color: '#67AC78', clears: 4 },
  { name: '午后红茶', color: '#C68B45', clears: 3 },
  { name: '微风清浅', color: '#5D8AA8', clears: 3 },
  { name: '云端落子', color: '#8A6BBE', clears: 2 },
  { name: '小满胜万全', color: '#D99B26', clears: 2 },
  { name: '西瓜冰沙', color: '#E8534A', clears: 2 },
  { name: '桃子乌龙', color: '#EA7A96', clears: 2 },
  { name: '阿明下班局', color: '#3E8E9E', clears: 1 },
  { name: '清风徐来', color: '#649568', clears: 1 },
  { name: '海盐芝士', color: '#5C92C2', clears: 1 },
  { name: '蓝莓松饼', color: '#6A67CE', clears: 1 },
  { name: '开心果仁', color: '#84A94C', clears: 1 },
  { name: '糯米糍', color: '#D9825B', clears: 1 },
  { name: '北冥有鱼', color: '#467599', clears: 0 },
  { name: '晚风轻拂', color: '#A37A74', clears: 0 },
  { name: '初夏微凉', color: '#58B474', clears: 0 },
];

export class LeaderboardManager {
  private platform: PlatformAdapter;
  private store: Store;
  private friends: FriendCloudEntry[] = [];
  private loaded = false;

  constructor(platform: PlatformAdapter, store: Store) {
    this.platform = platform;
    this.store = store;
  }

  async refreshFriends(): Promise<void> {
    const list = await this.platform.getFriendCloudStorage();
    if (list.length > 0) {
      this.friends = list;
    } else if (!this.loaded) {
      // Fallback preview list when WeChat OpenDataContext has no friends yet
      this.friends = [
        { id: 'f1', nickname: '小橘子阿林', avatarColor: '#E86B4A', avatarChar: '林', clearedLevel: 2, totalStars: 6 },
        { id: 'f2', nickname: '草莓奶盖', avatarColor: '#E56B8B', avatarChar: '莓', clearedLevel: 5, totalStars: 14 },
        { id: 'f3', nickname: '佛系卡皮', avatarColor: '#D98E2B', avatarChar: '皮', clearedLevel: 10, totalStars: 27 },
        { id: 'f4', nickname: '阿杰爱下棋', avatarColor: '#3E9D90', avatarChar: '杰', clearedLevel: 15, totalStars: 41 },
        { id: 'f5', nickname: '抹茶大福酱', avatarColor: '#58A66A', avatarChar: '茶', clearedLevel: 20, totalStars: 55 },
        { id: 'f6', nickname: '棋圣老周', avatarColor: '#4B74D9', avatarChar: '周', clearedLevel: 26, totalStars: 74 },
      ];
    }
    this.loaded = true;
  }

  /**
   * Layer 1: WeChat Friend Rankings (微信好友榜)
   */
  getFriendRankings(): FriendRankRow[] {
    const p = this.store.profile;
    const rows: Omit<FriendRankRow, 'rank'>[] = this.friends.map((f) => ({
      ...f,
      isSelf: false,
    }));
    rows.push({
      id: 'self',
      nickname: `${p.nickname}（我）`,
      avatarColor: '#E25B3B',
      avatarChar: p.nickname.slice(0, 1) || '我',
      clearedLevel: p.highestClearedLevel,
      totalStars: this.store.getTotalPuzzleStars(),
      isSelf: true,
    });
    rows.sort((a, b) => b.clearedLevel - a.clearedLevel || b.totalStars - a.totalStars);
    return rows.map((r, i) => ({ ...r, rank: i + 1 }));
  }

  /**
   * Friends parked at a specific level on the 30-level path map (地图插旗).
   */
  getFriendsAtLevel(levelId: number): FriendCloudEntry[] {
    return this.friends.filter((f) => f.clearedLevel === levelId);
  }

  /**
   * Detect if advancing from prevLevel -> newLevel overtook a WeChat friend!
   */
  detectOvertakenFriend(prevLevel: number, newLevel: number): FriendCloudEntry | null {
    if (newLevel <= prevLevel) return null;
    const overtaken = this.friends.filter(
      (f) => f.clearedLevel >= prevLevel && f.clearedLevel < newLevel
    );
    if (overtaken.length === 0) return null;
    overtaken.sort((a, b) => b.clearedLevel - a.clearedLevel);
    return overtaken[0];
  }

  /**
   * Layer 2: Province / Regional Leaderboard (地域/省份榜)
   */
  getProvinceRankings(): ProvinceRankRow[] {
    const selfProv = this.store.profile.province || '广东';
    const contrib = this.store.profile.provinceTodayCount || 0;
    const rows = PROVINCE_LIST.map((prov) => ({
      province: prov,
      totalClears: (PROVINCE_BASE_SCORES[prov] ?? 90000) + (prov === selfProv ? contrib : 0),
      isSelfProvince: prov === selfProv,
      rank: 0,
    }));
    rows.sort((a, b) => b.totalClears - a.totalClears);
    return rows.map((r, i) => ({ ...r, rank: i + 1 }));
  }

  /**
   * Layer 3: Weekly 30-Player Group League (每周冲关小组赛)
   */
  getWeeklyGroupRankings(): WeeklyGroupRow[] {
    const p = this.store.profile;
    const rows: Omit<WeeklyGroupRow, 'rank'>[] = WEEKLY_GROUP_SEEDS.map((s, idx) => ({
      id: `wg_${idx}`,
      nickname: s.name,
      avatarColor: s.color,
      avatarChar: s.name.slice(0, 1),
      weeklyClears: s.clears,
      isSelf: false,
    }));
    rows.push({
      id: 'self',
      nickname: `${p.nickname}（我）`,
      avatarColor: '#E25B3B',
      avatarChar: p.nickname.slice(0, 1) || '我',
      weeklyClears: p.weeklyClears,
      isSelf: true,
    });
    rows.sort((a, b) => b.weeklyClears - a.weeklyClears || (a.isSelf ? -1 : 1));
    const prizes = ['冠军：800币+周赛徽章', '亚军：500金币', '季军：300金币'];
    return rows.map((r, i) => ({
      ...r,
      rank: i + 1,
      prizeText: i < 3 ? prizes[i] : undefined,
    }));
  }

  getWeeklyCountdownText(): string {
    const now = new Date();
    const day = now.getDay(); // 0=Sun..6=Sat
    const daysLeft = day === 0 ? 0 : 7 - day;
    const hoursLeft = 23 - now.getHours();
    return `距本周重置 ${daysLeft}天 ${hoursLeft}小时`;
  }
}
