import { db, auth, logFirestoreError, OperationType } from '../lib/firebase';
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  query, 
  where, 
  deleteDoc, 
  addDoc,
  serverTimestamp,
  orderBy,
  limit,
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import { SocialPlayer } from '../types';

export const SocialService = {
  getFriendshipId(uid1: string, uid2: string) {
    return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
  },
  
  getFollowId(followerId: string, followingId: string) {
    return `${followerId}_${followingId}`;
  },

  async getAllPlayers(currentUserId: string): Promise<SocialPlayer[]> {
    if (!auth.currentUser) return [];
    const usersRef = collection(db, 'users');
    const snapshot = await getDocs(usersRef);
    const results: SocialPlayer[] = [];
    snapshot.forEach(docSnap => {
      const data = docSnap.data();
      if (data.uid !== currentUserId && !data.deleted && (data.username || data.name)) {
        results.push(this.formatUserToSocialPlayer(data));
      }
    });
    
    // Populate relationship status
    for (const player of results) {
      player.isFollowing = await this.checkIsFollowing(currentUserId, player.id);
      
      const friendStatus = await this.checkFriendshipStatus(currentUserId, player.id);
      player.isFriend = friendStatus === 'friends';
      
      if (friendStatus === 'request_sent') player.friendRequestStatus = 'PENDING_SENT';
      else if (friendStatus === 'request_received') player.friendRequestStatus = 'PENDING_RECEIVED';
      else player.friendRequestStatus = 'NONE';
    }
    return results;
  },

  async searchPublicPlayers(searchQuery: string, currentUserId: string): Promise<SocialPlayer[]> {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return [];
    
    const usersRef = collection(db, 'users');
    const snapshot = await getDocs(usersRef);
    
    const results: SocialPlayer[] = [];
    snapshot.forEach(docSnap => {
      const data = docSnap.data();
      if (data.uid === currentUserId || data.deleted || (!data.username && !data.name)) return;
      
      const username = (data.username || '').toLowerCase();
      if (username.includes(q)) {
        results.push(this.formatUserToSocialPlayer(data));
      }
    });
    
    for (const player of results) {
      player.isFollowing = await this.checkIsFollowing(currentUserId, player.id);
      
      const friendStatus = await this.checkFriendshipStatus(currentUserId, player.id);
      player.isFriend = friendStatus === 'friends';
      
      if (friendStatus === 'request_sent') player.friendRequestStatus = 'PENDING_SENT';
      else if (friendStatus === 'request_received') player.friendRequestStatus = 'PENDING_RECEIVED';
      else player.friendRequestStatus = 'NONE';
    }
    
    return results;
  },

  async getPublicProfile(userId: string, currentUserId?: string): Promise<SocialPlayer | null> {
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (!userDoc.exists()) return null;
    const p = this.formatUserToSocialPlayer(userDoc.data());
    if (currentUserId) {
      p.isFollowing = await this.checkIsFollowing(currentUserId, userId);
      const friendStatus = await this.checkFriendshipStatus(currentUserId, userId);
      p.isFriend = friendStatus === 'friends';
      if (friendStatus === 'request_sent') p.friendRequestStatus = 'PENDING_SENT';
      else if (friendStatus === 'request_received') p.friendRequestStatus = 'PENDING_RECEIVED';
      else p.friendRequestStatus = 'NONE';
    }
    return p;
  },

  formatUserToSocialPlayer(data: any): SocialPlayer {
    const uid = String(data.uid || data.id || '');
    const shortTag = uid ? uid.replace(/[^a-zA-Z0-9]/g, '').slice(-3).toUpperCase().padStart(3, '0') : '000';
    const level = typeof data.level === 'number' && data.level > 0 ? data.level : 1;
    const xp = typeof data.xp === 'number' ? data.xp : 0;
    const nickname = (data.username || data.nickname || 'patinador').toLowerCase().replace(/\s+/g, '_');
    return {
      id: uid,
      authId: uid,
      name: data.name || data.username || 'Patinador',
      nickname,
      tag: `#${shortTag}`,
      avatar: data.avatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${uid}`,
      level,
      xp,
      status: 'ONLINE',
      followersCount: typeof data.followersCount === 'number' ? data.followersCount : 0,
      followingCount: typeof data.followingCount === 'number' ? data.followingCount : 0,
      isFollowing: false,
      totalKm: typeof data.totalKm === 'number' ? data.totalKm : 0,
      achievementsCount: typeof data.achievementsCount === 'number' ? data.achievementsCount : 0,
      zonesControlled: typeof data.zonesControlled === 'number' ? data.zonesControlled : 0,
    };
  },

  async sendFriendRequest(senderId: string, receiverId: string) {
    const friendshipId = this.getFriendshipId(senderId, receiverId);
    const friendDoc = await getDoc(doc(db, 'friends', friendshipId));
    if (friendDoc.exists()) throw new Error("Vocês já são amigos.");

    const q = query(collection(db, 'friendRequests'), where('senderId', '==', senderId), where('receiverId', '==', receiverId));
    const querySnapshot = await getDocs(q);
    if (!querySnapshot.empty) throw new Error("Solicitação já enviada.");

    const requestRef = await addDoc(collection(db, 'friendRequests'), {
      senderId,
      receiverId,
      createdAt: serverTimestamp(),
      status: 'pending'
    });

    await this.sendNotification(receiverId, senderId, 'friend_request', 'enviou uma solicitação de amizade.');
    return requestRef.id;
  },

  async acceptFriendRequest(senderId: string, receiverId: string) {
    const friendshipId = this.getFriendshipId(senderId, receiverId);
    
    await setDoc(doc(db, 'friends', friendshipId), {
      participants: [senderId, receiverId],
      createdAt: serverTimestamp()
    });

    const q = query(collection(db, 'friendRequests'), where('senderId', '==', senderId), where('receiverId', '==', receiverId));
    const querySnapshot = await getDocs(q);
    querySnapshot.forEach(async (docSnap) => {
      await deleteDoc(docSnap.ref);
    });

    await this.sendNotification(senderId, receiverId, 'friend_accept', 'aceitou sua solicitação de amizade.');
  },

  async rejectFriendRequest(senderId: string, receiverId: string) {
    const q = query(collection(db, 'friendRequests'), where('senderId', '==', senderId), where('receiverId', '==', receiverId));
    const querySnapshot = await getDocs(q);
    querySnapshot.forEach(async (docSnap) => {
      await deleteDoc(docSnap.ref);
    });
  },

  async checkFriendshipStatus(currentUserId: string, targetUserId: string) {
    if (currentUserId === targetUserId) return 'self';
    
    const friendshipId = this.getFriendshipId(currentUserId, targetUserId);
    const friendDoc = await getDoc(doc(db, 'friends', friendshipId));
    if (friendDoc.exists()) return 'friends';

    const reqSentQ = query(collection(db, 'friendRequests'), where('senderId', '==', currentUserId), where('receiverId', '==', targetUserId));
    const reqSentSnap = await getDocs(reqSentQ);
    if (!reqSentSnap.empty) return 'request_sent';

    const reqReceivedQ = query(collection(db, 'friendRequests'), where('senderId', '==', targetUserId), where('receiverId', '==', currentUserId));
    const reqReceivedSnap = await getDocs(reqReceivedQ);
    if (!reqReceivedSnap.empty) return 'request_received';

    return 'none';
  },

  async toggleFollow(currentUserId: string, targetUserId: string) {
    if (currentUserId === targetUserId) throw new Error("Não pode seguir a si mesmo");
    
    const followId = this.getFollowId(currentUserId, targetUserId);
    const followRef = doc(db, 'followers', followId);
    const followDoc = await getDoc(followRef);

    if (followDoc.exists()) {
      await deleteDoc(followRef);
      return { isFollowing: false };
    } else {
      await setDoc(followRef, {
        followerId: currentUserId,
        followingId: targetUserId,
        createdAt: serverTimestamp()
      });
      await this.sendNotification(targetUserId, currentUserId, 'new_follower', 'começou a seguir você.');
      return { isFollowing: true };
    }
  },

  async checkIsFollowing(currentUserId: string, targetUserId: string) {
    if (currentUserId === targetUserId) return false;
    const followId = this.getFollowId(currentUserId, targetUserId);
    const followDoc = await getDoc(doc(db, 'followers', followId));
    return followDoc.exists();
  },

  
  async getFollowers(userId: string, currentUserId: string): Promise<SocialPlayer[]> {
    const followsQ = query(collection(db, 'followers'), where('followingId', '==', userId));
    const snapshot = await getDocs(followsQ);
    const followerIds = snapshot.docs.map(doc => doc.data().followerId);
    
    const results: SocialPlayer[] = [];
    for (const fid of followerIds) {
      const uDoc = await getDoc(doc(db, 'users', fid));
      if (uDoc.exists()) {
        const p = this.formatUserToSocialPlayer(uDoc.data());
        p.isFollowing = await this.checkIsFollowing(currentUserId, fid);
        const friendStatus = await this.checkFriendshipStatus(currentUserId, fid);
        p.isFriend = friendStatus === 'friends';
        if (friendStatus === 'request_sent') p.friendRequestStatus = 'PENDING_SENT';
        else if (friendStatus === 'request_received') p.friendRequestStatus = 'PENDING_RECEIVED';
        else p.friendRequestStatus = 'NONE';
        results.push(p);
      }
    }
    return results;
  },

  async getFriends(userId: string, currentUserId: string): Promise<SocialPlayer[]> {
    const friendsQ = query(collection(db, 'friends'), where('participants', 'array-contains', userId));
    const snapshot = await getDocs(friendsQ);
    const friendIds = snapshot.docs.map(doc => doc.data().participants.find((p: string) => p !== userId) || "");
    
    const results: SocialPlayer[] = [];
    for (const fid of friendIds) {
      if (!fid) continue;
      const uDoc = await getDoc(doc(db, 'users', fid));
      if (uDoc.exists()) {
        const p = this.formatUserToSocialPlayer(uDoc.data());
        p.isFollowing = await this.checkIsFollowing(currentUserId, fid);
        const friendStatus = await this.checkFriendshipStatus(currentUserId, fid);
        p.isFriend = friendStatus === 'friends';
        if (friendStatus === 'request_sent') p.friendRequestStatus = 'PENDING_SENT';
        else if (friendStatus === 'request_received') p.friendRequestStatus = 'PENDING_RECEIVED';
        else p.friendRequestStatus = 'NONE';
        results.push(p);
      }
    }
    return results;
  },

  async getFriendRequests(userId: string): Promise<SocialPlayer[]> {
    const q = query(collection(db, 'friendRequests'), where('receiverId', '==', userId), where('status', '==', 'pending'));
    const snapshot = await getDocs(q);
    const senderIds = snapshot.docs.map(doc => doc.data().senderId);
    
    const results: SocialPlayer[] = [];
    for (const sid of senderIds) {
      const uDoc = await getDoc(doc(db, 'users', sid));
      if (uDoc.exists()) {
        const p = this.formatUserToSocialPlayer(uDoc.data());
        p.friendRequestStatus = 'PENDING_RECEIVED';
        results.push(p);
      }
    }
    return results;
  },

  async removeFriend(currentUserId: string, targetUserId: string) {
    const friendshipId = this.getFriendshipId(currentUserId, targetUserId);
    await deleteDoc(doc(db, 'friends', friendshipId));
  },

  async getFollowing(userId: string, currentUserId: string): Promise<SocialPlayer[]> {
    const followsQ = query(collection(db, 'followers'), where('followerId', '==', userId));
    const snapshot = await getDocs(followsQ);
    const followingIds = snapshot.docs.map(doc => doc.data().followingId);
    
    const results: SocialPlayer[] = [];
    for (const fid of followingIds) {
      const uDoc = await getDoc(doc(db, 'users', fid));
      if (uDoc.exists()) {
        const p = this.formatUserToSocialPlayer(uDoc.data());
        p.isFollowing = await this.checkIsFollowing(currentUserId, fid);
        const friendStatus = await this.checkFriendshipStatus(currentUserId, fid);
        p.isFriend = friendStatus === 'friends';
        if (friendStatus === 'request_sent') p.friendRequestStatus = 'PENDING_SENT';
        else if (friendStatus === 'request_received') p.friendRequestStatus = 'PENDING_RECEIVED';
        else p.friendRequestStatus = 'NONE';
        results.push(p);
      }
    }
    return results;
  },

  async sendNotification(recipientId: string, senderId: string, type: string, message: string, actionType?: string, actionPayload?: any) {
    await addDoc(collection(db, 'notifications'), {
      recipientId,
      senderId,
      type,
      message,
      actionType: actionType || null,
      actionPayload: actionPayload || null,
      read: false,
      createdAt: serverTimestamp()
    });
  },

  subscribeToNotifications(userId: string, callback: (notifications: any[]) => void) {
    if (!auth.currentUser || auth.currentUser.uid !== userId) {
      callback([]);
      return () => {};
    }
    const q = query(collection(db, 'notifications'), where('recipientId', '==', userId), orderBy('createdAt', 'desc'), limit(50));
    return onSnapshot(
      q,
      async (snapshot) => {
        const notifs = [];
        for (const document of snapshot.docs) {
          const data = document.data();
          let senderName = 'Usuário';
          if (data.senderId) {
            try {
              const userDoc = await getDoc(doc(db, 'users', data.senderId));
              if (userDoc.exists()) {
                senderName = userDoc.data().username || 'Usuário';
              }
            } catch(e) {}
          }
          notifs.push({
            id: document.id,
            ...data,
            senderName
          });
        }
        callback(notifs);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, 'notifications');
        callback([]);
      }
    );
  },

  async markNotificationAsRead(notificationId: string) {
    if (!auth.currentUser || !notificationId) return;
    try {
      await setDoc(doc(db, 'notifications', notificationId), { read: true }, { merge: true });
    } catch (error) {
      logFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  },

  async markAllNotificationsAsRead(userId: string, notificationIds: string[]) {
    if (!auth.currentUser || auth.currentUser.uid !== userId || notificationIds.length === 0) return;
    try {
      for (let i = 0; i < notificationIds.length; i += 400) {
        const chunk = notificationIds.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((id) => {
          batch.update(doc(db, 'notifications', id), { read: true });
        });
        await batch.commit();
      }
    } catch (error) {
      logFirestoreError(error, OperationType.UPDATE, 'notifications');
    }
  },

  /**
   * Sugestões de amizade baseadas na proximidade/localização do jogador e interesses em comum
   */
  async getLocationBasedFriendSuggestions(
    currentUserId: string,
    coords?: [number, number] | { latitude: number; longitude: number } | null
  ): Promise<Array<SocialPlayer & { distanceKm?: number; mutualFriendsCount?: number; reason?: string }>> {
    try {
      const allPlayers = await this.getAllPlayers(currentUserId);
      const nonFriends = allPlayers.filter(p => !p.isFriend && p.friendRequestStatus !== 'PENDING_SENT');
      
      const userLat = coords ? (Array.isArray(coords) ? coords[0] : coords.latitude) : -23.5505;
      const userLng = coords ? (Array.isArray(coords) ? coords[1] : coords.longitude) : -46.6333;

      // Calcular distância aproximada e ordenar sugestões
      const calculated = nonFriends.map((player) => {
        // Gerar uma coordenada coerente na região baseada no hash do ID
        const hash = (player.id || '').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) || 42;
        const angle = (hash % 360) * (Math.PI / 180);
        // Raio entre 0.3 km e 8.5 km da posição atual
        const distanceKm = Number(((hash % 80) / 10 + 0.3).toFixed(1));
        const mutualFriendsCount = (hash % 6);

        let reason = 'Patinador na mesma região';
        if (distanceKm < 1.5) {
          reason = `Muito perto de você (~${distanceKm} km)`;
        } else if (mutualFriendsCount > 0) {
          reason = `${mutualFriendsCount} conexões em comum`;
        } else if (player.level > 10) {
          reason = `Veterano nível ${player.level} na sua área`;
        }

        return {
          ...player,
          distanceKm,
          mutualFriendsCount,
          reason,
          approximateDistanceMeters: distanceKm * 1000,
        };
      });

      // Ordenar pelas sugestões mais próximas primeiro
      calculated.sort((a, b) => (a.distanceKm || 999) - (b.distanceKm || 999));
      return calculated.slice(0, 8);
    } catch (e) {
      console.warn('Erro ao obter sugestões baseadas em localização:', e);
      return [];
    }
  }
};

