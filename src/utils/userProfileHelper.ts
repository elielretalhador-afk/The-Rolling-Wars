import { UserProfile } from '../types';
import { INITIAL_PLAYER_PROGRESSION, INITIAL_EQUIPPED_COSMETICS } from '../data/mockData';

/**
 * Cria uma estrutura de perfil de jogador completamente limpa e única para um novo usuário.
 * Isso garante isolamento estrito entre contas, sem herdar avatares, bios ou conquistas de outros jogadores.
 */
export function createNewPlayerProfile(
  uid: string, 
  data?: {
    email?: string;
    name?: string;
    nickname?: string;
    avatar?: string;
    bio?: string;
    level?: number;
    xp?: number;
    totalXP?: number;
    coins?: number;
    gems?: number;
    totalKm?: number;
    clanId?: string;
    clanTag?: string;
    clanRole?: any;
    crew?: string;
    streakDays?: number;
  }
): UserProfile {
  const shortId = uid ? uid.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() : '0000';
  const displayName = data?.name || data?.nickname || 'Patinador';
  const displayNickname = data?.nickname || (data?.name ? data.name.toLowerCase().replace(/\s+/g, '_') : `patinador_${shortId.toLowerCase()}`);
  
  // Avatar único gerado pelo seed do UID caso não tenha avatar personalizado
  const defaultAvatar = `https://api.dicebear.com/7.x/bottts/svg?seed=${uid || shortId}`;

  return {
    id: uid,
    authId: uid,
    name: displayName,
    nickname: displayNickname,
    email: data?.email || undefined,
    tag: `#${shortId}`,
    avatar: data?.avatar || defaultAvatar,
    bio: data?.bio !== undefined ? data.bio : 'Patinador urbano explorando a cidade e conquistando zonas!',
    level: data?.level || 1,
    xp: data?.xp || 0,
    nextLevelXp: 1000,
    totalXP: data?.totalXP || (data?.xp || 0),
    globalRank: 999,
    weeklyRank: 999,
    monthlyRank: 999,
    weeklyXp: 0,
    monthlyXp: 0,
    weeklyKm: 0,
    monthlyKm: 0,
    weeklyChallengesCount: 0,
    weeklyChallengeWins: 0,
    monthlyChallengesCount: 0,
    monthlyChallengeWins: 0,
    controlledZonesCount: 0,
    totalKm: data?.totalKm || 0,
    currentSpeedKmH: 0,
    streakDays: data?.streakDays !== undefined ? data.streakDays : 1,
    crew: data?.crew,
    clanId: data?.clanId,
    clanTag: data?.clanTag,
    clanRole: data?.clanRole,
    activeTitle: 'Iniciante',
    activeTitleId: 'tit_01',
    unlockedAchievementsCount: 0,
    unlockedMedalsCount: 0,
    unlockedTitlesCount: 1,
    coins: data?.coins !== undefined ? data.coins : 100,
    progression: {
      ...INITIAL_PLAYER_PROGRESSION,
      level: data?.level || 1,
      currentXP: data?.xp || 0,
    },
    equippedCosmetics: INITIAL_EQUIPPED_COSMETICS,
    skateSetup: {
      model: 'Patinete / Inline Standard',
      wheels: '80mm 85A',
      bearings: 'ABEC 7',
    },
  };
}
