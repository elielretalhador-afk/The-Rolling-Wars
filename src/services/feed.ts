import { Activity, ActivityType, ActivityVisibility, UserProfile, SkateSession, PaginatedResult, SocialReactionType, ActivityComment } from '../types';

const ACTIVITIES_DB_KEY = 'urbanozeiro_activities';
const COMMENTS_DB_KEY = 'urbanozeiro_feed_comments';
const REACTIONS_DB_KEY = 'urbanozeiro_feed_reactions';

export const FeedService = {
  getActivitiesDB(): Activity[] {
    try {
      const data = localStorage.getItem(ACTIVITIES_DB_KEY);
      if (!data) return [];
      const activities: Activity[] = JSON.parse(data);

      const cleaned = activities.filter((act) => {
        if (!act || !act.id) return false;
        if (act.id.startsWith('act_mock_') || act.id.startsWith('mock_')) return false;
        if (act.type === 'SESSION_COMPLETED') {
          const dist = act.metadata?.distanceKm;
          const desc = act.description || '';
          if (
            dist === 0 ||
            dist === 0.0 ||
            (dist === undefined && (desc.includes('0.0 km') || desc.includes('0 km')))
          ) {
            return false;
          }
        }
        return true;
      });

      if (cleaned.length !== activities.length) {
        localStorage.setItem(ACTIVITIES_DB_KEY, JSON.stringify(cleaned));
      }
      return cleaned;
    } catch (e) {
      return [];
    }
  },

  saveActivitiesDB(db: Activity[]) {
    localStorage.setItem(ACTIVITIES_DB_KEY, JSON.stringify(db));
  },

  getCommentsDB(): Record<string, ActivityComment[]> {
    try {
      const data = localStorage.getItem(COMMENTS_DB_KEY);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  },

  saveCommentsDB(db: Record<string, ActivityComment[]>) {
    localStorage.setItem(COMMENTS_DB_KEY, JSON.stringify(db));
  },

  getUserReactionsDB(): Record<string, Record<string, SocialReactionType>> {
    // Structure: { [activityId]: { [userId]: 'curtir' | 'fogo' | ... } }
    try {
      const data = localStorage.getItem(REACTIONS_DB_KEY);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  },

  saveUserReactionsDB(db: Record<string, Record<string, SocialReactionType>>) {
    localStorage.setItem(REACTIONS_DB_KEY, JSON.stringify(db));
  },

  createActivity(activity: Omit<Activity, 'id' | 'createdAt' | 'likesCount' | 'commentsCount'>): Activity {
    const db = this.getActivitiesDB();
    const newActivity: Activity = {
      ...activity,
      id: `act_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      createdAt: new Date().toISOString(),
      likesCount: 0,
      hasLiked: false,
      commentsCount: 0,
      reactions: { fogo: 0, riso: 0, deboche: 0, trofeu: 0, uau: 0, raiva: 0 },
    };
    db.unshift(newActivity); // Add to beginning (most recent)
    this.saveActivitiesDB(db);
    return newActivity;
  },

  createSkateSessionActivity(session: SkateSession, user: UserProfile): Activity | null {
    // Validação rígida FASE 5.9C: Sessões de 0.0 km ou sem deslocamento não geram atividade pública
    if (!session || session.distanceKm < 0.05) {
      return null;
    }

    // Idempotência FASE 5.9C: Evita posts duplicados para a mesma sessão
    const existing = this.getActivitiesDB();
    const duplicate = existing.find((a) => a.relatedId === session.id);
    if (duplicate) {
      return duplicate;
    }

    return this.createActivity({
      playerId: user.id,
      authId: user.authId,
      playerNickname: user.nickname,
      playerAvatar: user.avatar,
      playerTag: user.tag,
      playerLevel: user.level,
      type: 'SESSION_COMPLETED',
      visibility: 'PUBLIC',
      title: 'Sessão Concluída',
      description: `${user.nickname} completou uma sessão de patinação de ${session.distanceKm.toFixed(1)} km.`,
      metadata: {
        distanceKm: session.distanceKm,
        durationSeconds: session.durationSeconds,
        maxSpeedKmH: session.maxSpeedKmH,
        avgSpeedKmH: session.avgSpeedKmH,
        xpEarned: session.xpEarned,
        zonesConqueredCount: session.zonesConquered?.length || 0,
        trackPreview: session.track,
      },
      relatedId: session.id,
      isOwnActivity: true,
    });
  },

  createChallengeActivity(challenge: any, user: UserProfile, isWinner: boolean): Activity {
    const oppName = challenge.loser?.nickname || 'Adversário';
    const wonText = isWinner ? 'venceu' : 'participou de';
    const typeText = isWinner ? 'CHALLENGE_WON' : 'CHALLENGE_COMPLETED';
    
    return this.createActivity({
      playerId: user.id,
      authId: user.authId,
      playerNickname: user.nickname,
      playerAvatar: user.avatar,
      playerTag: user.tag,
      playerLevel: user.level,
      type: typeText,
      visibility: 'PUBLIC',
      title: 'Desafio',
      description: `${user.nickname} ${wonText} um duelo contra ${oppName} em ${challenge.routeName}.`,
      metadata: {
        opponentNickname: oppName,
        challengeType: 'X1',
        rewardXP: isWinner ? (challenge.xpReward || 350) : 0,
        distanceKm: challenge.routeDistanceKm,
        trackPreview: challenge.routePath,
      },
      relatedId: challenge.id,
      isOwnActivity: true,
    });
  },

  createZoneConqueredActivity(zoneName: string, zoneId: string, user: UserProfile, dominancePercent: number): Activity {
    return this.createActivity({
      playerId: user.id,
      authId: user.authId,
      playerNickname: user.nickname,
      playerAvatar: user.avatar,
      playerTag: user.tag,
      playerLevel: user.level,
      type: 'ZONE_CONQUERED',
      visibility: 'PUBLIC',
      title: 'Zona Conquistada',
      description: `${user.nickname} dominou a zona ${zoneName}!`,
      metadata: {
        zoneName,
        zoneId,
        dominancePercent,
      },
      relatedId: zoneId,
      isOwnActivity: true,
    });
  },

  getFeed(currentUserId: string, followingIds: string[], friendIds: string[] = []): Activity[] {
    const db = this.getActivitiesDB();
    const commentsDB = this.getCommentsDB();
    const userReactionsDB = this.getUserReactionsDB();
    
    // Tag activities contextually and attach comments & user reactions
    return db.map(act => {
      const actReactions = userReactionsDB[act.id] || {};
      const userReaction = actReactions[currentUserId];
      const comments = commentsDB[act.id] || [];

      // Compute total reaction counts if available
      const counts: Record<string, number> = { fogo: 0, riso: 0, deboche: 0, trofeu: 0, uau: 0, raiva: 0, curtir: 0, patins: 0 };
      Object.values(actReactions).forEach(r => {
        if (counts[r] !== undefined) counts[r]++;
      });
      const totalReactions = Object.values(counts).reduce((a, b) => a + b, 0);

      return {
        ...act,
        isOwnActivity: act.playerId === currentUserId,
        isFollowing: followingIds.includes(act.playerId),
        isFriend: friendIds.includes(act.playerId),
        reactions: totalReactions > 0 ? counts : (act.reactions || counts),
        userReaction: userReaction,
        hasLiked: !!userReaction || act.hasLiked,
        likesCount: totalReactions > 0 ? totalReactions : (act.likesCount || 0),
        commentsCount: comments.length > 0 ? comments.length : (act.commentsCount || 0),
        commentsList: comments,
      };
    });
  },
  
  getFollowingFeed(currentUserId: string, followingIds: string[], friendIds: string[] = []): Activity[] {
    return this.getFeed(currentUserId, followingIds, friendIds).filter(
      act => act.isOwnActivity || act.isFollowing
    );
  },

  getFriendsOnlyFeed(currentUserId: string, followingIds: string[], friendIds: string[]): Activity[] {
    return this.getFeed(currentUserId, followingIds, friendIds).filter(
      act => act.isOwnActivity || act.isFriend
    );
  },

  setReaction(activityId: string, userId: string, reactionType: SocialReactionType | null): { userReaction: SocialReactionType | null; counts: Record<string, number> } {
    const db = this.getActivitiesDB();
    const act = db.find(a => a.id === activityId);
    const userReactionsDB = this.getUserReactionsDB();
    if (!userReactionsDB[activityId]) {
      userReactionsDB[activityId] = {};
    }

    if (reactionType === null) {
      delete userReactionsDB[activityId][userId];
    } else {
      userReactionsDB[activityId][userId] = reactionType;
    }
    this.saveUserReactionsDB(userReactionsDB);

    // Recompute counts
    const counts: Record<string, number> = { fogo: 0, riso: 0, deboche: 0, trofeu: 0, uau: 0, raiva: 0, curtir: 0, patins: 0 };
    Object.values(userReactionsDB[activityId]).forEach(r => {
      if (counts[r] !== undefined) counts[r]++;
    });
    const totalLikes = Object.values(counts).reduce((a, b) => a + b, 0);

    if (act) {
      act.reactions = counts;
      act.likesCount = totalLikes;
      act.hasLiked = !!userReactionsDB[activityId][userId];
      this.saveActivitiesDB(db);
    }

    return {
      userReaction: reactionType,
      counts
    };
  },

  addComment(activityId: string, comment: Omit<ActivityComment, 'id' | 'createdAt' | 'reactions'>): ActivityComment {
    const commentsDB = this.getCommentsDB();
    if (!commentsDB[activityId]) {
      commentsDB[activityId] = [];
    }

    const newComment: ActivityComment = {
      ...comment,
      id: `comm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      reactions: { fogo: 0, riso: 0 },
      replies: [],
    };

    if (comment.parentId) {
      // Find parent comment and append to its replies
      const parent = commentsDB[activityId].find(c => c.id === comment.parentId);
      if (parent) {
        if (!parent.replies) parent.replies = [];
        parent.replies.push(newComment);
      } else {
        commentsDB[activityId].push(newComment);
      }
    } else {
      commentsDB[activityId].push(newComment);
    }

    this.saveCommentsDB(commentsDB);

    // Update activity commentsCount
    const db = this.getActivitiesDB();
    const act = db.find(a => a.id === activityId);
    if (act) {
      act.commentsCount = (act.commentsCount || 0) + 1;
      this.saveActivitiesDB(db);
    }

    return newComment;
  },

  reactToComment(activityId: string, commentId: string, userId: string, reactionType: SocialReactionType): ActivityComment | null {
    const commentsDB = this.getCommentsDB();
    const list = commentsDB[activityId] || [];

    const findAndReact = (items: ActivityComment[]): ActivityComment | null => {
      for (const item of items) {
        if (item.id === commentId) {
          if (!item.reactions) item.reactions = {};
          if (item.userReaction === reactionType) {
            // Remove reaction
            item.reactions[reactionType] = Math.max(0, (item.reactions[reactionType] || 1) - 1);
            item.userReaction = undefined;
          } else {
            // Add or replace reaction
            if (item.userReaction && item.reactions[item.userReaction]) {
              item.reactions[item.userReaction] = Math.max(0, item.reactions[item.userReaction] - 1);
            }
            item.reactions[reactionType] = (item.reactions[reactionType] || 0) + 1;
            item.userReaction = reactionType;
          }
          return item;
        }
        if (item.replies && item.replies.length > 0) {
          const found = findAndReact(item.replies);
          if (found) return found;
        }
      }
      return null;
    };

    const updated = findAndReact(list);
    if (updated) {
      this.saveCommentsDB(commentsDB);
    }
    return updated;
  },

  

  // ============================================================================
  // MÉTODOS OTIMIZADOS E PAGINADOS (Preparação para Firestore)
  // ============================================================================
  
  /**
   * Obtém o feed principal com paginação
   */
  async getFeedPaginated(
    currentUserId: string, 
    followingIds: string[], 
    pageSize: number = 10, 
    lastDocId?: string
  ): Promise<PaginatedResult<Activity>> {
    // Simulando latência de rede
    await new Promise(resolve => setTimeout(resolve, 300));
    
    let allActivities = this.getFeed(currentUserId, followingIds);
    
    // Simula ordenação do Firestore por 'createdAt' DESC
    allActivities.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    
    let startIndex = 0;
    if (lastDocId) {
      const lastIndex = allActivities.findIndex(act => act.id === lastDocId);
      if (lastIndex !== -1) {
        startIndex = lastIndex + 1;
      }
    }
    
    const paginatedSlice = allActivities.slice(startIndex, startIndex + pageSize);
    const hasMore = startIndex + pageSize < allActivities.length;
    
    return {
      data: paginatedSlice,
      lastDocId: paginatedSlice.length > 0 ? paginatedSlice[paginatedSlice.length - 1].id : undefined,
      hasMore
    };
  },
  
  /**
   * Obtém feed de quem o usuário segue, com paginação
   */
  async getFollowingFeedPaginated(
    currentUserId: string, 
    followingIds: string[], 
    pageSize: number = 10, 
    lastDocId?: string
  ): Promise<PaginatedResult<Activity>> {
    await new Promise(resolve => setTimeout(resolve, 300));
    
    let allActivities = this.getFollowingFeed(currentUserId, followingIds);
    allActivities.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    
    let startIndex = 0;
    if (lastDocId) {
      const lastIndex = allActivities.findIndex(act => act.id === lastDocId);
      if (lastIndex !== -1) {
        startIndex = lastIndex + 1;
      }
    }
    
    const paginatedSlice = allActivities.slice(startIndex, startIndex + pageSize);
    const hasMore = startIndex + pageSize < allActivities.length;
    
    return {
      data: paginatedSlice,
      lastDocId: paginatedSlice.length > 0 ? paginatedSlice[paginatedSlice.length - 1].id : undefined,
      hasMore
    };
  },

  seedMockActivitiesIfEmpty(user: UserProfile) {
    // Desativado na FASE 5.9C: não injetar mais publicações mock ou artificiais.
    // Preserva feed limpo e transparente para interações e postagens reais dos usuários.
    return;
  },

  toggleLike(activityId: string): boolean {
    const db = this.getActivitiesDB();
    const act = db.find(a => a.id === activityId);
    if (!act) return false;
    act.hasLiked = !act.hasLiked;
    act.likesCount = Math.max(0, (act.likesCount || 0) + (act.hasLiked ? 1 : -1));
    this.saveActivitiesDB(db);
    return act.hasLiked;
  }
};
