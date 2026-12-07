import React, { useState, useEffect, useRef } from 'react';
import { UserProfile, Activity, ActivityTrackPoint, SocialPlayer, SocialReactionType, ActivityComment, AppNotification } from '../types';
import { SocialService } from '../services/social';
import { ChatService, ChatMessage } from '../services/chat';
import { FeedService } from '../services/feed';
import { FeedSeenService, FeedSeenState, INITIAL_UNSEEN_LIMIT } from '../services/feedSeen';
import { ArrowLeft, Users, Search, MessageCircle, MoreVertical, Heart, MessageSquare, Share2, Circle, Clock, Camera, Video, ChevronDown, ChevronUp, Check, CheckCheck, Bell, X, UserPlus, UserMinus, UserCheck, Newspaper, Navigation, MapPin, AtSign, Filter, Sparkles, Flame, Trophy, ThumbsUp } from 'lucide-react';
import { PerfilView } from './PerfilView';
import { publishPost, fetchFeed, subscribeToFeed, compressImageForFeed } from '../lib/feedService';
import { auth } from '../lib/firebase';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { FeedReactionsPicker, SOCIAL_REACTIONS } from './FeedReactionsPicker';
import { FeedCommentSection } from './FeedCommentSection';
import { WhatsAppChatRoom } from './WhatsAppChatRoom';
import { SoundService } from '../services/soundService';

type SocialTab = 'feed' | 'friends' | 'search' | 'chats' | 'chat_room' | 'profile';

interface SocialHubProps {
  onClose: () => void;
  currentUser: UserProfile;
  initialTab?: SocialTab;
  onRedoRoute?: (activityId: string, metadata?: any) => void;
  notifications?: AppNotification[];
  onMarkNotificationAsRead?: (id: string) => void;
  onMarkAllNotificationsAsRead?: () => void;
  onSelectNotificationAction?: (notification: AppNotification) => void;
}

export const SocialHub: React.FC<SocialHubProps> = ({
  onClose,
  currentUser,
  initialTab = 'feed',
  onRedoRoute,
  notifications = [],
  onMarkNotificationAsRead,
  onMarkAllNotificationsAsRead,
  onSelectNotificationAction,
}) => {
  const [activeTab, setActiveTab] = useState<SocialTab>(initialTab);
  const [navHistory, setNavHistory] = useState<SocialTab[]>(['feed']);
  
  // States
  const [feedActivities, setFeedActivities] = useState<Activity[]>([]);
  const [isLoadingFeed, setIsLoadingFeed] = useState(true);
  const [mediaBlobUrls, setMediaBlobUrls] = useState<Record<string, string>>({});
  const [brokenMediaIds, setBrokenMediaIds] = useState<Record<string, boolean>>({});
  const [previewModalImage, setPreviewModalImage] = useState<string | null>(null);
  const [visitSeenState, setVisitSeenState] = useState<FeedSeenState | null>(null);
  const [showSeenHistory, setShowSeenHistory] = useState(false);
  const [justPublishedIds, setJustPublishedIds] = useState<string[]>([]);
  const latestActivitiesRef = useRef<Activity[]>([]);
  const latestVisitSeenRef = useRef<FeedSeenState | null>(null);
  const hasAutoMarkedVisitRef = useRef(false);
  
  const [friends, setFriends] = useState<SocialPlayer[]>([]);
  const [friendRequests, setFriendRequests] = useState<SocialPlayer[]>([]);
  const [isLoadingFriends, setIsLoadingFriends] = useState(false);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResultsPlayers, setSearchResultsPlayers] = useState<SocialPlayer[]>([]);
  const [searchResultsPosts, setSearchResultsPosts] = useState<Activity[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchTab, setSearchTab] = useState<'ALL' | 'PLAYERS' | 'POSTS'>('ALL');
  
  const [chats, setChats] = useState<{id: string, participant: SocialPlayer, lastMessage?: ChatMessage, unread: number}[]>([]);
  const [activeChat, setActiveChat] = useState<{id: string, participant: SocialPlayer} | null>(null);

  const [selectedPlayer, setSelectedPlayer] = useState<SocialPlayer | null>(null);

  // Social Feed Facebook-Style Features
  const [feedFilter, setFeedFilter] = useState<'ALL' | 'FRIENDS' | 'FOLLOWING'>('ALL');
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [activeReactionPickerId, setActiveReactionPickerId] = useState<string | null>(null);
  const [suggestedFriends, setSuggestedFriends] = useState<Array<SocialPlayer & { distanceKm?: number; mutualFriendsCount?: number; reason?: string }>>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  
  // Composer & Real Media Upload
  const [postText, setPostText] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<'IMAGE' | 'VIDEO' | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [socialToast, setSocialToast] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const showSocialToast = (msg: string) => {
    setSocialToast(msg);
    setTimeout(() => {
      setSocialToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const effectiveUserId = currentUser.authId || currentUser.id || 'usr_me';

  const getSentRequestsLocal = (): string[] => {
    try {
      const key = `urb_sent_requests_${effectiveUserId}`;
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  };

  const addSentRequestLocal = (playerId: string) => {
    try {
      const key = `urb_sent_requests_${effectiveUserId}`;
      const list = getSentRequestsLocal();
      if (!list.includes(playerId)) {
        list.push(playerId);
        localStorage.setItem(key, JSON.stringify(list));
      }
    } catch (_) {}
  };

  const removeSentRequestLocal = (playerId: string) => {
    try {
      const key = `urb_sent_requests_${effectiveUserId}`;
      const list = getSentRequestsLocal().filter((id) => id !== playerId);
      localStorage.setItem(key, JSON.stringify(list));
    } catch (_) {}
  };

  const getFriendsLocal = (): SocialPlayer[] => {
    try {
      const key = `urb_friends_${effectiveUserId}`;
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  };

  const saveFriendsLocal = (list: SocialPlayer[]) => {
    try {
      const key = `urb_friends_${effectiveUserId}`;
      localStorage.setItem(key, JSON.stringify(list));
    } catch (_) {}
  };

  const navigateTo = (tab: SocialTab, skipHistory = false) => {
    SoundService.play('ui_tap');
    setActiveTab(tab);
    if (!skipHistory) {
      setNavHistory(prev => [...prev, tab]);
    }
  };

  const goBack = () => {
    SoundService.play('ui_tap');
    if (navHistory.length > 1) {
      const newHistory = [...navHistory];
      newHistory.pop(); // remove current
      const prevTab = newHistory[newHistory.length - 1];
      setNavHistory(newHistory);
      setActiveTab(prevTab);
    } else {
      onClose();
    }
  };

  const loadSuggestedFriends = async () => {
    setIsLoadingSuggestions(true);
    try {
      // Usar coordenadas do jogador se houver, ou padrão
      const suggestions = await SocialService.getLocationBasedFriendSuggestions(
        currentUser.authId || currentUser.id,
        (currentUser as any).lastKnownLocation || null
      );
      setSuggestedFriends(suggestions);
    } catch (e) {
      console.warn('Erro ao carregar sugestões por proximidade:', e);
    } finally {
      setIsLoadingSuggestions(false);
    }
  };

  useEffect(() => {
    latestActivitiesRef.current = feedActivities;
  }, [feedActivities]);

  useEffect(() => {
    latestVisitSeenRef.current = visitSeenState;
  }, [visitSeenState]);

  useEffect(() => {
    let isCancelled = false;
    let unsubscribeFeed: (() => void) | undefined;

    if (activeTab === 'feed') {
      hasAutoMarkedVisitRef.current = false;
      setShowSeenHistory(false);
      setJustPublishedIds([]);

      const initialLocalSeen = FeedSeenService.getLocalSeenState(effectiveUserId);
      setVisitSeenState(initialLocalSeen);
      latestVisitSeenRef.current = initialLocalSeen;

      FeedSeenService.loadUserFeedSeenState(effectiveUserId).then((mergedState) => {
        if (!isCancelled && !hasAutoMarkedVisitRef.current) {
          setVisitSeenState(mergedState);
          latestVisitSeenRef.current = mergedState;
        }
      });

      loadFeed();
      unsubscribeFeed = subscribeToFeed((remotePosts) => {
        if (!isCancelled) {
          mergeAndSetFeed(remotePosts);
          setIsLoadingFeed(false);
        }
      });
      loadSuggestedFriends();
      loadFriends(); // para popular a lista de amigos usada nas marcações @amigo
    } else if (activeTab === 'friends') {
      loadFriends();
      loadSuggestedFriends();
    } else if (activeTab === 'chats') {
      loadChats();
    }

    return () => {
      isCancelled = true;
      if (unsubscribeFeed) unsubscribeFeed();
      if (activeTab === 'feed' && latestActivitiesRef.current.length > 0) {
        FeedSeenService.markFeedItemsAsSeen(
          effectiveUserId,
          latestActivitiesRef.current,
          latestVisitSeenRef.current || undefined
        ).catch(() => {});
      }
    };
  }, [activeTab, effectiveUserId]);

  // Marca automaticamente os itens carregados como vistos para a próxima visita deste usuário,
  // mantendo o snapshot atual estável na tela durante a sessão aberta
  useEffect(() => {
    if (
      activeTab !== 'feed' ||
      isLoadingFeed ||
      !visitSeenState ||
      feedActivities.length === 0 ||
      hasAutoMarkedVisitRef.current
    ) {
      return;
    }

    const timer = setTimeout(() => {
      hasAutoMarkedVisitRef.current = true;
      FeedSeenService.markFeedItemsAsSeen(effectiveUserId, feedActivities, visitSeenState).catch(() => {});
    }, 1400);

    return () => clearTimeout(timer);
  }, [activeTab, isLoadingFeed, visitSeenState, feedActivities, effectiveUserId]);

  useEffect(() => {
    return () => {
      if (mediaPreview) {
        URL.revokeObjectURL(mediaPreview);
      }
    };
  }, [mediaPreview]);

  const mergeAndSetFeed = (remoteActivities: Activity[]) => {
    const localActivities = FeedService.getFeed(currentUser.id, []);

    // Mescla atividades locais e remotas por ID; dados remotos têm prioridade na mídia publicada
    const map = new Map<string, Activity>();
    localActivities.forEach((act) => {
      if (act && act.id) map.set(act.id, act);
    });
    remoteActivities.forEach((act) => {
      if (!act || !act.id) return;
      const existing = map.get(act.id);
      map.set(act.id, {
        ...(existing || {}),
        ...act,
        mediaUrl: act.mediaUrl || existing?.mediaUrl,
        reactions: existing?.reactions || act.reactions,
        userReaction: existing?.userReaction ?? act.userReaction,
        hasLiked: existing?.hasLiked ?? act.hasLiked,
        commentsList: existing?.commentsList || act.commentsList,
      });
    });

    const combined = Array.from(map.values());
    combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // Critério FASE 5.9C: Filtrar publicações de teste de sessões com 0.0 km
    const filtered = combined.filter((act) => {
      if (!act || !act.id) return false;
      if (act.id.startsWith('act_mock_') || act.id.startsWith('mock_')) return false;
      if (act.type === 'SESSION_COMPLETED') {
        const dist = act.metadata?.distanceKm;
        const desc = act.description || '';
        if (dist === 0 || dist === 0.0 || (dist === undefined && (desc.includes('0.0 km') || desc.includes('0 km')))) {
          return false;
        }
      }
      return true;
    });

    setFeedActivities(filtered);

    // Carrega mídias locais persistidas em IndexedDB apenas quando não há URL remota/Data URL válida
    filtered.forEach(async (act) => {
      if (act.mediaUrl && !act.mediaUrl.startsWith('blob:')) return;
      try {
        const savedBlob = await idbGet(`urb_media_${act.id}`);
        if (savedBlob instanceof Blob) {
          const blobUrl = URL.createObjectURL(savedBlob);
          setMediaBlobUrls((prev) => (prev[act.id] ? prev : { ...prev, [act.id]: blobUrl }));
        }
      } catch (_) {}
    });
  };

  const loadFeed = async () => {
    setIsLoadingFeed(true);
    try {
      let remoteActivities: Activity[] = [];
      try {
        remoteActivities = await fetchFeed();
      } catch (err) {
        console.warn('Erro ao carregar feed remoto:', err);
      }
      mergeAndSetFeed(remoteActivities);
    } catch (e) {
      console.warn(e);
    } finally {
      setIsLoadingFeed(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>, type: 'IMAGE' | 'VIDEO') => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reseta o input para permitir selecionar o mesmo arquivo novamente
    e.target.value = '';
    setUploadError(null);

    // Validação de tipo e tamanho
    if (type === 'IMAGE') {
      if (!file.type.startsWith('image/')) {
        setUploadError('Por favor, selecione um arquivo de imagem válido.');
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        setUploadError('A imagem deve ter no máximo 20MB.');
        return;
      }
    } else {
      if (!file.type.startsWith('video/')) {
        setUploadError('Por favor, selecione um arquivo de vídeo válido.');
        return;
      }
      if (file.size > 100 * 1024 * 1024) {
        setUploadError('O vídeo deve ter no máximo 100MB.');
        return;
      }
    }

    if (mediaPreview) {
      URL.revokeObjectURL(mediaPreview);
    }
    const previewUrl = URL.createObjectURL(file);
    setMediaFile(file);
    setMediaType(type);
    setMediaPreview(previewUrl);
  };

  const handleClearMedia = () => {
    if (mediaPreview) {
      URL.revokeObjectURL(mediaPreview);
    }
    setMediaFile(null);
    setMediaType(null);
    setMediaPreview(null);
    setUploadError(null);
  };

  const handleToggleLike = (actId: string) => {
    handleSelectReaction(actId, 'fogo');
  };

  const handleSelectReaction = (actId: string, reactionType: SocialReactionType) => {
    SoundService.play('social_react');
    const updated = FeedService.setReaction(actId, currentUser.id, reactionType);
    setFeedActivities((prev: Activity[]) =>
      prev.map((a) => {
        if (a.id === actId) {
          const counts = updated.counts || {};
          const totalLikes = Object.values(counts).reduce((sum: number, val: number) => sum + val, 0);
          return {
            ...a,
            reactions: counts,
            userReaction: updated.userReaction ?? undefined,
            hasLiked: !!updated.userReaction,
            likesCount: totalLikes,
          };
        }
        return a;
      })
    );
    setActiveReactionPickerId(null);
  };

  const handleAddComment = (
    actId: string,
    text: string,
    parentId?: string,
    taggedUsers?: { id: string; nickname: string }[]
  ) => {
    SoundService.play('social_comment');
    const newComment = FeedService.addComment(actId, {
      activityId: actId,
      userId: currentUser.id,
      userNickname: currentUser.nickname,
      userAvatar: currentUser.avatar || '',
      text,
      parentId,
      taggedUserIds: taggedUsers?.map((u) => u.id),
      taggedUsernames: taggedUsers?.map((u) => u.nickname),
    });

    // Atualiza estado local da lista de atividades
    setFeedActivities((prev) =>
      prev.map((a) => {
        if (a.id === actId) {
          const currentList = a.commentsList || [];
          let updatedList: ActivityComment[];

          if (parentId) {
            // Adicionar resposta ao comentário pai
            updatedList = currentList.map((c) => {
              if (c.id === parentId) {
                return {
                  ...c,
                  replies: [...(c.replies || []), newComment],
                };
              }
              return c;
            });
          } else {
            updatedList = [...currentList, newComment];
          }

          return {
            ...a,
            commentsList: updatedList,
            commentsCount: (a.commentsCount || 0) + 1,
          };
        }
        return a;
      })
    );

    // Se houve menção de amigos, enviar notificação amigável
    if (taggedUsers && taggedUsers.length > 0) {
      taggedUsers.forEach((t) => {
        try {
          SocialService.sendNotification(
            t.id,
            currentUser.authId || currentUser.id,
            'TAGGED_IN_COMMENT',
            `${currentUser.nickname} marcou você em uma publicação no feed!`,
            'FEED_POST',
            actId
          );
        } catch (_) {}
      });
    }
  };

  const handleReactToComment = (actId: string, commentId: string, reactionType: SocialReactionType) => {
    FeedService.reactToComment(actId, commentId, currentUser.id, reactionType);
    setFeedActivities((prev) =>
      prev.map((a) => {
        if (a.id === actId) {
          const updateCommentsTree = (list: ActivityComment[]): ActivityComment[] => {
            return list.map((c) => {
              if (c.id === commentId) {
                const currentReact = c.userReaction;
                const newReact = currentReact === reactionType ? undefined : reactionType;
                const reactions = { ...(c.reactions || {}) };
                if (currentReact && reactions[currentReact]) {
                  reactions[currentReact] = Math.max(0, reactions[currentReact] - 1);
                }
                if (newReact) {
                  reactions[newReact] = (reactions[newReact] || 0) + 1;
                }
                return {
                  ...c,
                  reactions,
                  userReaction: newReact,
                };
              }
              if (c.replies && c.replies.length > 0) {
                return {
                  ...c,
                  replies: updateCommentsTree(c.replies),
                };
              }
              return c;
            });
          };

          return {
            ...a,
            commentsList: updateCommentsTree(a.commentsList || []),
          };
        }
        return a;
      })
    );
  };

  const handleSendFriendRequestFromFeed = async (player: SocialPlayer) => {
    // 1. Resposta instantânea na interface
    addSentRequestLocal(player.id);
    if (player.authId) addSentRequestLocal(player.authId);
    
    setSuggestedFriends((prev) =>
      prev.map((p) => (p.id === player.id ? { ...p, friendRequestStatus: 'PENDING_SENT' } : p))
    );
    showSocialToast(`Solicitação de amizade enviada para ${player.name || player.nickname}!`);

    // 2. Sincronização online segura
    try {
      await SocialService.sendFriendRequest(effectiveUserId, player.id);
    } catch (e: any) {
      console.warn('Erro ao sincronizar solicitação da sugestão (mantido localmente):', e);
      if (e?.message?.toLowerCase().includes('já são amigos')) {
        setSuggestedFriends((prev) =>
          prev.map((p) => (p.id === player.id ? { ...p, isFriend: true, friendRequestStatus: 'NONE' } : p))
        );
      }
    }
  };

  const handlePublish = async () => {
    if ((!postText.trim() && !mediaFile) || isPublishing) return;
    setIsPublishing(true);
    setUploadError(null);
    try {
      let createdPost: Activity | null = null;
      let syncedToCloud = false;

      if (auth.currentUser) {
        try {
          createdPost = await publishPost(postText.trim(), mediaFile, currentUser);
          syncedToCloud = true;
        } catch (firebaseErr: any) {
          console.warn('Falha ao publicar no Firestore/Storage:', firebaseErr);
          if (mediaFile && mediaType === 'VIDEO') {
            setUploadError(firebaseErr?.message || 'Não foi possível enviar o vídeo para a nuvem.');
            return;
          }
        }
      }

      // Fallback local caso usuário não esteja conectado via Firebase Auth ou offline
      if (!createdPost) {
        let fallbackMediaUrl: string | undefined = undefined;
        let blobToCache: Blob | null = mediaFile;

        if (mediaFile && mediaType === 'IMAGE') {
          try {
            const compressed = await compressImageForFeed(mediaFile);
            fallbackMediaUrl = compressed.dataUrl;
            blobToCache = compressed.blob;
          } catch {
            fallbackMediaUrl = URL.createObjectURL(mediaFile);
          }
        } else if (mediaFile) {
          fallbackMediaUrl = URL.createObjectURL(mediaFile);
        }

        createdPost = FeedService.createActivity({
          playerId: currentUser.id,
          authId: currentUser.authId,
          playerNickname: currentUser.nickname,
          playerAvatar: currentUser.avatar || '',
          playerTag: currentUser.tag,
          playerLevel: currentUser.level,
          type: mediaType === 'VIDEO' ? 'VIDEO' : mediaType === 'IMAGE' ? 'IMAGE' : 'TEXT_POST',
          visibility: 'PUBLIC',
          title: currentUser.nickname || 'Patinador',
          description: postText.trim(),
          mediaUrl: fallbackMediaUrl,
        });

        if (blobToCache) {
          try {
            await idbSet(`urb_media_${createdPost.id}`, blobToCache);
          } catch (_) {}
        }

        showSocialToast(
          auth.currentUser
            ? 'Sem conexão — publicação salva apenas neste dispositivo.'
            : 'Salvo localmente. Entre com Google para publicar para todos!'
        );
      } else if (syncedToCloud) {
        SoundService.play('ui_success');
        showSocialToast('Publicação enviada para a comunidade!');
      }

      if (createdPost) {
        if (!syncedToCloud) {
          SoundService.play('ui_success');
        }
        if (createdPost.mediaUrl && createdPost.mediaUrl.startsWith('blob:')) {
          setMediaBlobUrls((prev) => ({ ...prev, [createdPost!.id]: createdPost!.mediaUrl! }));
        }
        setJustPublishedIds((prev) => [createdPost!.id, ...prev]);
        setFeedActivities((prev) => [createdPost!, ...prev.filter((p) => p.id !== createdPost!.id)]);
        FeedSeenService.markFeedItemsAsSeen(effectiveUserId, [createdPost], visitSeenState || undefined).catch(() => {});
      }

      setPostText('');
      handleClearMedia();
    } catch (e: any) {
      console.error('Erro ao publicar:', e);
      setUploadError(e?.message || 'Falha ao publicar. Tente novamente.');
    } finally {
      setIsPublishing(false);
    }
  };

  const loadFriends = async () => {
    setIsLoadingFriends(true);
    try {
      const localList = getFriendsLocal();
      if (currentUser.authId && auth.currentUser && auth.currentUser.uid === currentUser.authId) {
        const loadedFriends = await SocialService.getFriends(currentUser.authId, currentUser.authId);
        // Junta lista remota com lista local evitando duplicatas
        const map = new Map<string, SocialPlayer>();
        localList.forEach((f) => map.set(f.id, f));
        loadedFriends.forEach((f) => map.set(f.id, f));
        const combined = Array.from(map.values());
        setFriends(combined);
        saveFriendsLocal(combined);
        
        const requests = await SocialService.getFriendRequests(currentUser.authId);
        setFriendRequests(requests);
      } else {
        setFriends(localList);
        setFriendRequests([]);
      }
    } catch (e) {
      console.warn(e);
      setFriends(getFriendsLocal());
    } finally {
      setIsLoadingFriends(false);
    }
  };

  const loadChats = async () => {
    try {
      const chatUserId = currentUser.authId || effectiveUserId;
      if (chatUserId) {
        const localList = getFriendsLocal();
        const availableFriends = friends.length > 0 ? friends : localList;
        const mapped = availableFriends.map(f => {
          const cId = ChatService.getChatId(chatUserId, f.id);
          let lastMsg: any = undefined;
          try {
            const raw = localStorage.getItem(`urb_chat_summary_${cId}`);
            if (raw) {
              lastMsg = JSON.parse(raw).lastMessage;
            } else {
              const msgs = ChatService.getLocalMessages(cId);
              if (msgs.length > 0) {
                const latest = msgs[msgs.length - 1];
                lastMsg = { text: latest.text, createdAt: latest.createdAt, senderId: latest.senderId };
              }
            }
          } catch (_) {}

          return {
            id: cId,
            participant: f,
            lastMessage: lastMsg,
            unread: 0
          };
        });
        setChats(mapped);
      }
    } catch (e) {
      console.warn('Erro ao carregar lista de conversas:', e);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const allPlayers = await SocialService.getAllPlayers(effectiveUserId);
      const pRes = allPlayers.filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.nickname.toLowerCase().includes(searchQuery.toLowerCase()));
      setSearchResultsPlayers(pRes);
      
      const allFeed = FeedService.getFeed(currentUser.id, []);
      const pFeed = allFeed.filter(a => a.description?.toLowerCase().includes(searchQuery.toLowerCase()) || a.title?.toLowerCase().includes(searchQuery.toLowerCase()));
      setSearchResultsPosts(pFeed);
    } catch (e) {
      console.warn(e);
    }
    setIsSearching(false);
  };

  const openProfile = async (player: SocialPlayer) => {
    const targetId = player.id;
    
    // 1. Determina com exatidão se já é amigo
    const isFriend = friends.some((f) => f.id === targetId || (player.authId && f.authId === player.authId)) || 
                     getFriendsLocal().some((f) => f.id === targetId || (player.authId && f.authId === player.authId));
    
    // 2. Determina se já enviou solicitação
    const sentList = getSentRequestsLocal();
    const isPendingSent = sentList.includes(targetId) || (player.authId ? sentList.includes(player.authId) : false);

    // 3. Determina se recebeu solicitação deste jogador
    const isPendingReceived = friendRequests.some((r) => r.id === targetId || (player.authId && r.authId === player.authId));

    let resolvedStatus: 'NONE' | 'PENDING_SENT' | 'PENDING_RECEIVED' = 'NONE';
    if (isPendingSent) resolvedStatus = 'PENDING_SENT';
    else if (isPendingReceived) resolvedStatus = 'PENDING_RECEIVED';

    const initialPlayer: SocialPlayer = {
      ...player,
      isFriend: player.isFriend !== undefined ? player.isFriend : isFriend,
      friendRequestStatus: (player.friendRequestStatus && player.friendRequestStatus !== 'NONE') 
        ? player.friendRequestStatus 
        : resolvedStatus,
      level: player.level || Math.max(1, ((targetId || '').charCodeAt(0) % 12) + 1),
      xp: player.xp || 320,
      zonesControlled: player.zonesControlled || 0,
      totalKm: player.totalKm || 0,
    };

    setSelectedPlayer(initialPlayer);
    navigateTo('profile');

    // Tenta enriquecer com dados remotos do Firestore
    if (effectiveUserId) {
      try {
        const fullProfile = await SocialService.getPublicProfile(player.id, effectiveUserId);
        if (fullProfile) {
          setSelectedPlayer((prev) => {
            if (!prev || prev.id !== player.id) return prev;
            return {
              ...fullProfile,
              isFriend: fullProfile.isFriend ?? prev.isFriend,
              friendRequestStatus: fullProfile.friendRequestStatus !== 'NONE' ? fullProfile.friendRequestStatus : prev.friendRequestStatus,
            };
          });
        }
      } catch (_) {}
    }
  };

  const openChat = async (player: SocialPlayer) => {
    const senderId = currentUser.authId || effectiveUserId;
    if (!senderId) return;
    const deterministicId = ChatService.getChatId(senderId, player.id);
    setActiveChat({ id: deterministicId, participant: player });
    navigateTo('chat_room');
    try {
      await ChatService.getOrCreateChat(senderId, player.id);
    } catch (_) {}
  };

  const handleAddFriend = async (player: SocialPlayer) => {
    // 1. Atualização Otimista Imediata da Interface
    addSentRequestLocal(player.id);
    if (player.authId) addSentRequestLocal(player.authId);

    setSelectedPlayer((prev) => {
      if (prev && (prev.id === player.id || (player.authId && prev.authId === player.authId))) {
        return { ...prev, friendRequestStatus: 'PENDING_SENT' };
      }
      return prev;
    });

    setSuggestedFriends((prev) =>
      prev.map((p) => (p.id === player.id ? { ...p, friendRequestStatus: 'PENDING_SENT' } : p))
    );

    showSocialToast(`Solicitação de amizade enviada para ${player.name || player.nickname}!`);

    // 2. Sincronização em segundo plano no Firestore
    try {
      await SocialService.sendFriendRequest(effectiveUserId, player.id);
    } catch (e: any) {
      console.warn('Sync friend request (preservado localmente):', e);
      if (e?.message?.toLowerCase().includes('já são amigos')) {
        setSelectedPlayer((prev) =>
          prev && prev.id === player.id ? { ...prev, isFriend: true, friendRequestStatus: 'NONE' } : prev
        );
      }
    }
  };

  const handleCancelFriendRequest = async (player: SocialPlayer) => {
    removeSentRequestLocal(player.id);
    if (player.authId) removeSentRequestLocal(player.authId);

    setSelectedPlayer((prev) => {
      if (prev && (prev.id === player.id || (player.authId && prev.authId === player.authId))) {
        return { ...prev, friendRequestStatus: 'NONE' };
      }
      return prev;
    });

    setSuggestedFriends((prev) =>
      prev.map((p) => (p.id === player.id ? { ...p, friendRequestStatus: 'NONE' } : p))
    );

    showSocialToast(`Solicitação para ${player.name || player.nickname} cancelada.`);

    try {
      await SocialService.rejectFriendRequest(effectiveUserId, player.id);
    } catch (_) {}
  };

  const handleAcceptFriend = async (player: SocialPlayer) => {
    removeSentRequestLocal(player.id);
    if (player.authId) removeSentRequestLocal(player.authId);

    const updatedPlayer: SocialPlayer = { ...player, isFriend: true, friendRequestStatus: 'NONE' };

    setSelectedPlayer((prev) => {
      if (prev && (prev.id === player.id || (player.authId && prev.authId === player.authId))) {
        return updatedPlayer;
      }
      return prev;
    });

    setFriends((prev) => {
      const next = prev.filter((f) => f.id !== player.id && (!player.authId || f.authId !== player.authId));
      next.push(updatedPlayer);
      saveFriendsLocal(next);
      return next;
    });

    setFriendRequests((prev) =>
      prev.filter((r) => r.id !== player.id && (!player.authId || r.authId !== player.authId))
    );

    showSocialToast(`Agora você e ${player.name || player.nickname} são amigos!`);

    try {
      await SocialService.acceptFriendRequest(player.id, effectiveUserId);
      loadFriends();
    } catch (e) {
      console.warn('Erro ao aceitar amizade online:', e);
    }
  };

  const handleRejectFriend = async (player: SocialPlayer) => {
    removeSentRequestLocal(player.id);
    if (player.authId) removeSentRequestLocal(player.authId);

    setSelectedPlayer((prev) => {
      if (prev && (prev.id === player.id || (player.authId && prev.authId === player.authId))) {
        return { ...prev, friendRequestStatus: 'NONE' };
      }
      return prev;
    });

    setFriendRequests((prev) =>
      prev.filter((r) => r.id !== player.id && (!player.authId || r.authId !== player.authId))
    );

    showSocialToast(`Solicitação de ${player.name || player.nickname} recusada.`);

    try {
      await SocialService.rejectFriendRequest(player.id, effectiveUserId);
      loadFriends();
    } catch (e) {
      console.warn('Erro ao recusar amizade online:', e);
    }
  };

  const handleRemoveFriend = async (player: SocialPlayer) => {
    removeSentRequestLocal(player.id);
    if (player.authId) removeSentRequestLocal(player.authId);

    setSelectedPlayer((prev) => {
      if (prev && (prev.id === player.id || (player.authId && prev.authId === player.authId))) {
        return { ...prev, isFriend: false, friendRequestStatus: 'NONE' };
      }
      return prev;
    });

    setFriends((prev) => {
      const next = prev.filter((f) => f.id !== player.id && (!player.authId || f.authId !== player.authId));
      saveFriendsLocal(next);
      return next;
    });

    showSocialToast(`${player.name || player.nickname} foi removido dos amigos.`);

    try {
      await SocialService.removeFriend(effectiveUserId, player.id);
      loadFriends();
    } catch (e) {
      console.warn('Erro ao remover amigo online:', e);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#000000] flex flex-col font-sans">
      {/* TOAST FEEDBACK NOTIFICATION */}
      {socialToast && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[120] bg-yellow-400 text-black font-black text-xs px-4 py-2.5 rounded-xl shadow-[0_4px_20px_rgba(252,232,3,0.35)] border border-black/20 flex items-center gap-2 animate-in fade-in slide-in-from-top-3 duration-200 pointer-events-none">
          <Check className="w-4 h-4 text-black stroke-[3]" />
          <span>{socialToast}</span>
        </div>
      )}

      {/* HEADER COMPACT */}
      <div className="flex items-center justify-between px-4 py-3 bg-[#081330] border-b border-[#000000]/30 shadow-md">
        <div className="flex items-center gap-2">
          <button onClick={goBack} className="p-2 -ml-2 text-slate-300 hover:text-white rounded-full">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-display font-black text-sm uppercase tracking-wider text-white">SOCIAL</span>
        </div>
        <div className="flex items-center gap-1">
          <button 
            onClick={() => navigateTo('feed')} 
            className={`relative p-2 rounded-xl transition-colors ${activeTab === 'feed' ? 'text-yellow-400 bg-yellow-400/10' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}
            title="Publicações"
          >
            <Newspaper className="w-5 h-5" />
            {(notifications.some((n) => !n.isRead) || friendRequests.length > 0) && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-yellow-400 shadow-[0_0_8px_#fce803]" />
            )}
          </button>
          <button 
            onClick={() => navigateTo('friends')} 
            className={`p-2 rounded-xl transition-colors ${activeTab === 'friends' ? 'text-yellow-400 bg-yellow-400/10' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}
            title="Amigos"
          >
            <Users className="w-5 h-5" />
          </button>
          <button 
            onClick={() => navigateTo('search')}
            className={`p-2 rounded-xl transition-colors ${activeTab === 'search' ? 'text-yellow-400 bg-yellow-400/10' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}
            title="Buscar"
          >
            <Search className="w-5 h-5" />
          </button>
          <button 
            onClick={() => navigateTo('chats')}
            className={`relative p-2 rounded-xl transition-colors ${activeTab === 'chats' || activeTab === 'chat_room' ? 'text-yellow-400 bg-yellow-400/10' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}
            title="Mensagens"
          >
            <MessageCircle className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar relative">
        {activeTab === 'feed' && (
          <div className="p-4 max-w-lg mx-auto pb-24">
            {/* COMPOSER */}
            <div className="bg-[#0c1a3b]/50 border border-yellow-400/20 rounded-2xl p-4 mb-6 shadow-lg backdrop-blur-sm">
              <input
                type="file"
                ref={imageInputRef}
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileSelect(e, 'IMAGE')}
              />
              <input
                type="file"
                ref={videoInputRef}
                accept="video/*"
                className="hidden"
                onChange={(e) => handleFileSelect(e, 'VIDEO')}
              />

              <div className="flex gap-3">
                <img 
                  src={currentUser.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentUser.nickname}`} 
                  className="w-10 h-10 rounded-full border border-yellow-400/40 object-cover flex-shrink-0" 
                  alt={currentUser.nickname}
                />
                <div className="flex-1 min-w-0">
                  <textarea 
                    value={postText}
                    onChange={(e) => setPostText(e.target.value)}
                    placeholder="Compartilhe um momento, foto ou manobra..."
                    className="w-full bg-transparent text-sm text-white placeholder-slate-400 resize-none outline-none min-h-[44px]"
                    rows={2}
                  />

                  {/* MEDIA PREVIEW */}
                  {mediaPreview && (
                    <div className="relative mt-2 mb-3 rounded-xl overflow-hidden border border-yellow-400/30 bg-black/60">
                      {mediaType === 'IMAGE' ? (
                        <img src={mediaPreview} alt="Prévia da foto" className="w-full max-h-56 object-contain bg-black/40" />
                      ) : (
                        <video src={mediaPreview} controls className="w-full max-h-56 object-contain bg-black" />
                      )}
                      <button
                        type="button"
                        onClick={handleClearMedia}
                        className="absolute top-2 right-2 p-1.5 rounded-full bg-black/80 text-white hover:bg-black hover:text-red-400 border border-white/20 transition-colors cursor-pointer"
                        title="Remover anexo"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/80 text-[10px] font-mono-stat text-yellow-400 border border-yellow-400/30 font-bold uppercase tracking-wider">
                        {mediaType === 'IMAGE' ? '📷 Foto selecionada' : '🎥 Vídeo selecionado'}
                      </div>
                    </div>
                  )}

                  {/* ERROR MESSAGE */}
                  {uploadError && (
                    <div className="mb-2 text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 flex items-center justify-between">
                      <span>{uploadError}</span>
                      <button type="button" onClick={() => setUploadError(null)} className="text-red-400 hover:text-white ml-2">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/10">
                    <div className="flex items-center gap-2">
                      <button 
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          mediaType === 'IMAGE' 
                            ? 'text-yellow-400 bg-yellow-400/15 border border-yellow-400/30' 
                            : 'text-slate-300 hover:text-yellow-400 hover:bg-white/5 border border-transparent'
                        }`}
                        title="Adicionar Foto"
                      >
                        <Camera className="w-4 h-4" />
                        <span className="hidden sm:inline text-[11px]">Foto</span>
                      </button>

                      <button 
                        type="button"
                        onClick={() => videoInputRef.current?.click()}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          mediaType === 'VIDEO' 
                            ? 'text-yellow-400 bg-yellow-400/15 border border-yellow-400/30' 
                            : 'text-slate-300 hover:text-yellow-400 hover:bg-white/5 border border-transparent'
                        }`}
                        title="Adicionar Vídeo"
                      >
                        <Video className="w-4 h-4" />
                        <span className="hidden sm:inline text-[11px]">Vídeo</span>
                      </button>
                    </div>

                    <button 
                      type="button"
                      onClick={handlePublish}
                      disabled={isPublishing || (!postText.trim() && !mediaFile)}
                      className="px-4 py-1.5 rounded-full bg-yellow-400 text-black text-[11px] font-black uppercase tracking-wider disabled:opacity-40 hover:bg-yellow-300 transition-all cursor-pointer shadow-sm active:scale-95"
                    >
                      {isPublishing ? 'Publicando...' : 'Publicar'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* FEED FILTER TABS & FRIEND SUGGESTIONS */}
            <div className="mb-4 space-y-3">
              {/* Filter Tabs */}
              <div className="flex items-center justify-between bg-[#0b1322] p-1.5 rounded-2xl border border-white/10 shadow-sm">
                <div className="flex items-center gap-1 w-full">
                  <button
                    type="button"
                    onClick={() => setFeedFilter('ALL')}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      feedFilter === 'ALL'
                        ? 'bg-yellow-400 text-black shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Todos</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFeedFilter('FRIENDS')}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      feedFilter === 'FRIENDS'
                        ? 'bg-yellow-400 text-black shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Amigos</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFeedFilter('FOLLOWING')}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      feedFilter === 'FOLLOWING'
                        ? 'bg-yellow-400 text-black shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span>Seguindo</span>
                  </button>
                </div>
              </div>

              {/* LOCATION BASED FRIEND SUGGESTIONS CAROUSEL */}
              {suggestedFriends.length > 0 && (
                <div className="p-3 bg-[#0d1726]/80 rounded-2xl border border-yellow-400/20 shadow-md">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-yellow-400 uppercase tracking-wider">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Patinadores Perto de Você</span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono-stat">Na sua área</span>
                  </div>

                  <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar pt-1">
                    {suggestedFriends.map((sug) => (
                      <div
                        key={`sug-${sug.id}`}
                        className="min-w-[130px] max-w-[140px] bg-[#121f33] p-2.5 rounded-xl border border-white/10 flex flex-col items-center text-center shrink-0 hover:border-yellow-400/50 transition-all"
                      >
                        <div className="relative mb-1.5 cursor-pointer" onClick={() => openProfile(sug)}>
                          <img
                            src={sug.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${sug.nickname}`}
                            alt={sug.name}
                            className="w-12 h-12 rounded-full border border-yellow-400/40 object-cover bg-[#090d12]"
                          />
                          <span className="absolute bottom-0 right-0 px-1 py-0.2 rounded-full bg-yellow-400 text-black font-black text-[8px]">
                            Nv.{sug.level || 1}
                          </span>
                        </div>

                        <div
                          className="text-xs font-bold text-white truncate w-full cursor-pointer hover:underline"
                          onClick={() => openProfile(sug)}
                        >
                          {sug.name}
                        </div>
                        <div className="text-[9px] text-yellow-400 font-mono-stat truncate w-full mb-1">
                          {sug.reason || `~${sug.distanceKm || 1.2} km`}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSendFriendRequestFromFeed(sug)}
                          disabled={sug.friendRequestStatus === 'PENDING_SENT'}
                          className={`w-full py-1 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1 ${
                            sug.friendRequestStatus === 'PENDING_SENT'
                              ? 'bg-slate-800 text-slate-400 border border-white/5'
                              : 'bg-yellow-400 hover:bg-yellow-300 text-black shadow-sm'
                          }`}
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>{sug.friendRequestStatus === 'PENDING_SENT' ? 'Enviado' : 'Conectar'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ÚLTIMAS NOTIFICAÇÕES NÃO VISTAS POR ESTE USUÁRIO */}
            {(() => {
              const unreadNotifications = [...notifications]
                .filter((n) => !n.isRead)
                .sort((a, b) => {
                  const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
                  const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
                  return tb - ta;
                });

              const totalUnreadNotifs = unreadNotifications.length + friendRequests.length;
              if (totalUnreadNotifs === 0) return null;

              return (
                <div className="mb-5 rounded-2xl bg-gradient-to-br from-[#13223e]/95 via-[#0d182b]/95 to-[#09111e] border border-yellow-400/40 p-3.5 shadow-[0_0_24px_rgba(252,232,3,0.12)]">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-xl bg-yellow-400/15 border border-yellow-400/40 flex items-center justify-center text-yellow-400 shrink-0 relative">
                        <Bell className="w-4 h-4" />
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-yellow-400 border border-[#0d182b] animate-pulse" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-black uppercase tracking-wider text-white font-display truncate">
                            Notificações Não Vistas
                          </span>
                          <span className="px-1.5 py-0.2 rounded-full bg-yellow-400 text-black text-[10px] font-black font-mono-stat shrink-0">
                            {totalUnreadNotifs}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 font-mono-stat truncate">
                          Últimas novidades para @{currentUser.nickname}
                        </p>
                      </div>
                    </div>

                    {unreadNotifications.length > 0 && onMarkAllNotificationsAsRead && (
                      <button
                        type="button"
                        id="btn-feed-mark-all-notifs-seen"
                        onClick={() => onMarkAllNotificationsAsRead()}
                        className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-yellow-400/15 hover:bg-yellow-400/25 border border-yellow-400/30 text-yellow-300 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Marcar vistas</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {friendRequests.slice(0, 3).map((req) => (
                      <div
                        key={`feed-req-${req.id}`}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black/45 border border-yellow-400/25"
                      >
                        <div
                          className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                          onClick={() => openProfile(req)}
                        >
                          <img
                            src={req.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${req.nickname}`}
                            alt={req.name}
                            className="w-8 h-8 rounded-full border border-yellow-400/40 object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {req.name} quer ser seu amigo
                            </div>
                            <div className="text-[10px] text-yellow-400/90 font-mono-stat truncate">
                              @{req.nickname} • Solicitação pendente
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAcceptFriend(req)}
                            className="p-1.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-black cursor-pointer transition-colors"
                            title="Aceitar"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectFriend(req)}
                            className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 cursor-pointer transition-colors"
                            title="Recusar"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    {unreadNotifications.slice(0, 5).map((notif) => (
                      <button
                        key={`feed-notif-${notif.id}`}
                        type="button"
                        onClick={() => {
                          onMarkNotificationAsRead?.(notif.id);
                          if (notif.actionType === 'FEED_POST' && notif.actionPayload) {
                            const postId = typeof notif.actionPayload === 'string' ? notif.actionPayload : notif.actionPayload?.postId;
                            if (postId) {
                              setExpandedComments((prev) => ({ ...prev, [postId]: true }));
                            }
                            return;
                          }
                          if (notif.actionType === 'open_social_hub') {
                            const targetTab = (notif.actionPayload as any)?.tab;
                            if (targetTab === 'friends' || targetTab === 'chats' || targetTab === 'search') {
                              navigateTo(targetTab);
                              return;
                            }
                          }
                          onSelectNotificationAction?.(notif);
                        }}
                        className="w-full text-left flex items-start justify-between gap-2.5 p-2.5 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 hover:border-yellow-400/40 transition-all cursor-pointer group"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 shrink-0" />
                            <span className="text-xs font-bold text-white group-hover:text-yellow-300 transition-colors truncate">
                              {notif.title}
                            </span>
                          </div>
                          {notif.message && (
                            <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-2 leading-snug">
                              {notif.message}
                            </p>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono-stat shrink-0 mt-0.5">
                          {notif.timeAgo || 'Agora'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* FEED LIST (SOMENTE ÚLTIMAS NÃO VISTAS PRIMEIRO, POR USUÁRIO) */}
            <div className="space-y-4">
              {isLoadingFeed ? (
                <div className="text-center py-12 text-slate-500 font-mono-stat text-xs uppercase tracking-wider flex items-center justify-center gap-2">
                  <div className="w-4 h-4 rounded-full border-2 border-yellow-400/20 border-t-yellow-400 animate-spin" />
                  Carregando publicações...
                </div>
              ) : (() => {
                // Apply Feed Filter
                const filteredList = feedActivities.filter((act) => {
                  if (feedFilter === 'ALL') return true;
                  if (feedFilter === 'FRIENDS') {
                    return (
                      act.playerId === currentUser.id ||
                      friends.some((f) => f.id === act.playerId || f.authId === act.authId)
                    );
                  }
                  if (feedFilter === 'FOLLOWING') {
                    return (
                      act.playerId === currentUser.id ||
                      friends.some((f) => f.id === act.playerId || f.authId === act.authId)
                    );
                  }
                  return true;
                });

                if (filteredList.length === 0) {
                  return (
                    <div className="bg-[#102a70]/20 border border-yellow-400/20 rounded-2xl p-8 text-center flex flex-col items-center justify-center my-6">
                      <div className="w-14 h-14 rounded-full bg-yellow-400/10 border border-yellow-400/30 flex items-center justify-center text-yellow-400 mb-3 shadow-[0_0_15px_rgba(252,232,3,0.15)]">
                        <Users className="w-7 h-7" />
                      </div>
                      <h3 className="font-display font-black text-white text-base uppercase tracking-wider mb-1">
                        {feedFilter === 'ALL' ? 'Nenhuma Publicação' : 'Nenhuma Publicação deste Filtro'}
                      </h3>
                      <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                        {feedFilter === 'ALL'
                          ? 'A comunidade ainda não possui postagens visíveis. Seja o primeiro a compartilhar uma foto, vídeo ou iniciar uma patinação!'
                          : 'Adicione mais amigos ou mude para a aba "Todos" para ver novidades de toda a comunidade.'}
                      </p>
                    </div>
                  );
                }

                const effectiveSeenState = visitSeenState || FeedSeenService.getLocalSeenState(effectiveUserId);
                const isFirstEverVisit =
                  effectiveSeenState.lastFeedSeenAt === null &&
                  effectiveSeenState.seenPostIds.length === 0;

                const rawUnseen: Activity[] = [];
                const previouslySeenActivities: Activity[] = [];

                filteredList.forEach((act) => {
                  if (justPublishedIds.includes(act.id)) {
                    rawUnseen.push(act);
                  } else if (FeedSeenService.isActivityUnseen(act, effectiveUserId, effectiveSeenState)) {
                    rawUnseen.push(act);
                  } else {
                    previouslySeenActivities.push(act);
                  }
                });

                const unseenActivities = isFirstEverVisit
                  ? rawUnseen.slice(0, INITIAL_UNSEEN_LIMIT)
                  : rawUnseen;
                if (isFirstEverVisit && rawUnseen.length > INITIAL_UNSEEN_LIMIT) {
                  previouslySeenActivities.push(...rawUnseen.slice(INITIAL_UNSEEN_LIMIT));
                }

                const handleMarkFeedSeenNow = async () => {
                  hasAutoMarkedVisitRef.current = true;
                  const nextState = await FeedSeenService.markFeedItemsAsSeen(
                    effectiveUserId,
                    feedActivities,
                    effectiveSeenState
                  );
                  setVisitSeenState(nextState);
                  setJustPublishedIds([]);
                  if (notifications.some((n) => !n.isRead)) {
                    onMarkAllNotificationsAsRead?.();
                  }
                  showSocialToast('Feed marcado como visto!');
                };

                const renderActivityCard = (act: Activity, i: number, isUnseenCard: boolean) => {
                  const isCommentsOpen = !!expandedComments[act.id];
                  const hasUserReaction = !!act.userReaction;
                  const currentReactionObj = SOCIAL_REACTIONS.find((r) => r.type === act.userReaction);
                  const isReactionPickerOpen = activeReactionPickerId === act.id;

                  // Aggregate reactions total
                  const reactionCounts = act.reactions || {};
                  const totalReactions = Object.values(reactionCounts).reduce((sum, n) => sum + n, 0) || act.likesCount || 0;
                  const activeReactionTypes = Object.entries(reactionCounts).filter(([_, count]) => count > 0);

                  return (
                    <div
                      key={`act-${act.id}-${i}`}
                      className={`rounded-2xl p-4 shadow-sm backdrop-blur-sm relative transition-all ${
                        isUnseenCard
                          ? 'bg-[#102a70]/45 border border-yellow-400/35 shadow-[0_0_20px_rgba(252,232,3,0.08)]'
                          : 'bg-[#102a70]/25 border border-[#000000]/30'
                      }`}
                    >
                      {isUnseenCard && (
                        <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-yellow-400/15 border border-yellow-400/40 text-yellow-300 text-[9px] font-black uppercase tracking-wider font-mono-stat">
                          Nova
                        </span>
                      )}

                      <div className="flex items-center gap-3 mb-3 pr-14">
                        <img 
                          src={act.playerAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${act.playerNickname || 'Patinador'}`} 
                          className="w-10 h-10 rounded-full border border-slate-700 object-cover cursor-pointer hover:border-yellow-400 transition-colors" 
                          onClick={() => {
                            openProfile({ id: act.playerId, name: act.playerNickname || 'Jogador', nickname: (act.playerNickname || '').toLowerCase().replace(/\s/g,'_'), avatar: act.playerAvatar || '', authId: act.authId } as SocialPlayer);
                          }}
                        />
                        <div className="flex-1 min-w-0">
                          <div 
                            className="text-sm font-bold text-slate-200 hover:text-yellow-400 cursor-pointer truncate"
                            onClick={() => {
                              openProfile({ id: act.playerId, name: act.playerNickname || 'Jogador', nickname: (act.playerNickname || '').toLowerCase().replace(/\s/g,'_'), avatar: act.playerAvatar || '', authId: act.authId } as SocialPlayer);
                            }}
                          >{act.playerNickname}</div>
                          <div className="text-[10px] text-slate-400 font-mono-stat flex items-center gap-1.5">
                            <Clock className="w-3 h-3 text-slate-500" />
                            <span>{new Date(act.createdAt).toLocaleDateString('pt-BR')} às {new Date(act.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                            <span>•</span>
                            <span className="text-yellow-400/80">{act.visibility === 'PUBLIC' ? 'Público' : 'Amigos'}</span>
                          </div>
                        </div>
                      </div>

                      {act.description && (
                        <div className="text-sm text-slate-200 mb-3 whitespace-pre-wrap leading-relaxed">
                          {act.description}
                        </div>
                      )}

                      {/* MEDIA CONTENT */}
                      {(() => {
                        const resolvedMediaUrl =
                          mediaBlobUrls[act.id] ||
                          (act.mediaUrl && !act.mediaUrl.startsWith('blob:') ? act.mediaUrl : undefined);
                        const hasExpiredBlob = Boolean(act.mediaUrl?.startsWith('blob:') && !mediaBlobUrls[act.id]);
                        const isBroken = Boolean(brokenMediaIds[act.id]);

                        if (!resolvedMediaUrl && !hasExpiredBlob) return null;

                        if (!resolvedMediaUrl || isBroken) {
                          return (
                            <div className="mb-3 rounded-xl border border-white/10 bg-black/40 px-3 py-4 text-center text-[11px] text-slate-400 font-mono-stat">
                              Mídia indisponível neste dispositivo
                            </div>
                          );
                        }

                        const isVideoMedia =
                          act.type === 'VIDEO' ||
                          resolvedMediaUrl.startsWith('data:video/') ||
                          /\.(mp4|webm|mov|m4v)(\?|$)/i.test(resolvedMediaUrl);

                        return (
                          <div className="mb-3 rounded-xl overflow-hidden border border-white/10 bg-black/50">
                            {isVideoMedia ? (
                              <video
                                src={resolvedMediaUrl}
                                controls
                                playsInline
                                className="w-full max-h-80 object-contain bg-black"
                                preload="metadata"
                                onError={() => setBrokenMediaIds((prev) => ({ ...prev, [act.id]: true }))}
                              />
                            ) : (
                              <img
                                src={resolvedMediaUrl}
                                alt="Mídia da publicação"
                                className="w-full max-h-80 object-cover cursor-pointer hover:opacity-95 transition-opacity"
                                loading="lazy"
                                onClick={() => setPreviewModalImage(resolvedMediaUrl)}
                                onError={() => setBrokenMediaIds((prev) => ({ ...prev, [act.id]: true }))}
                              />
                            )}
                          </div>
                        );
                      })()}

                      {/* ROUTE REDO BADGE IF AVAILABLE */}
                      {Boolean(
                        (act.metadata?.trackPreview && act.metadata.trackPreview.length > 0) ||
                        ((act.metadata as any)?.track && (act.metadata as any).track.length > 0) ||
                        act.type === 'SESSION_COMPLETED' ||
                        act.type === 'ROUTE_COMPLETED' ||
                        (act.metadata?.distanceKm && Number(act.metadata.distanceKm) > 0)
                      ) && onRedoRoute && (
                        <div className="mb-3 p-3 bg-gradient-to-r from-yellow-500/10 via-black/40 to-black/40 border border-yellow-400/30 rounded-xl flex items-center justify-between">
                          <div className="text-xs">
                            <div className="flex items-center gap-1.5">
                              <span className="text-yellow-400 font-bold uppercase tracking-wider block text-[10px]">Trajeto Gravado</span>
                              <span className="px-1.5 py-0.2 rounded bg-yellow-400/20 text-yellow-300 text-[9px] font-mono-stat font-bold">ROTA</span>
                            </div>
                            <span className="text-slate-300 font-mono-stat text-[11px]">
                              {act.metadata?.distanceKm !== undefined ? Number(act.metadata.distanceKm).toFixed(2) : '1.20'} km • {act.metadata?.durationSeconds ? Math.floor(act.metadata.durationSeconds / 60) : 10} min
                            </span>
                          </div>
                          <button
                            type="button"
                            id={`btn-redo-route-${act.id}`}
                            onClick={() => {
                              const metadataToSend = {
                                ...(act.metadata || {}),
                                relatedId: act.relatedId || act.id,
                                title: act.title || `Trajeto de ${act.playerNickname || 'Patinador'}`,
                                playerNickname: act.playerNickname,
                                distanceKm: act.metadata?.distanceKm || 1.2,
                                durationSeconds: act.metadata?.durationSeconds || 600,
                                trackPreview: act.metadata?.trackPreview || (act.metadata as any)?.track || [],
                              };
                              onRedoRoute(act.id, metadataToSend);
                              if (onClose) onClose();
                            }}
                            className="px-3.5 py-1.5 bg-yellow-400 hover:bg-yellow-300 text-black border border-yellow-400 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 shadow-sm active:scale-95"
                            title="Refazer este trajeto no mapa"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Refazer Rota
                          </button>
                        </div>
                      )}

                      {/* FACEBOOK STYLE REACTIONS SUMMARY BAR */}
                      {(totalReactions > 0 || (act.commentsCount && act.commentsCount > 0)) && (
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/5 text-[11px] text-slate-400 font-mono-stat">
                          <div className="flex items-center gap-1.5">
                            {/* Visual Emojis stack */}
                            <div className="flex items-center -space-x-1">
                              {activeReactionTypes.slice(0, 3).map(([type]) => {
                                const rMeta = SOCIAL_REACTIONS.find((r) => r.type === type) || SOCIAL_REACTIONS[0];
                                return (
                                  <span
                                    key={type}
                                    className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#0b131e] border border-white/20 text-xs shadow-sm"
                                  >
                                    {rMeta.emoji}
                                  </span>
                                );
                              })}
                              {activeReactionTypes.length === 0 && totalReactions > 0 && (
                                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#0b131e] border border-white/20 text-xs shadow-sm">
                                  🔥
                                </span>
                              )}
                            </div>
                            <span className="font-semibold text-slate-300">{totalReactions}</span>
                          </div>

                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedComments((prev) => ({ ...prev, [act.id]: !prev[act.id] }))
                              }
                              className="hover:underline cursor-pointer"
                            >
                              {act.commentsCount || 0} comentários
                            </button>
                          </div>
                        </div>
                      )}

                      {/* ACTION BUTTONS (Reagir, Comentar, Compartilhar) */}
                      <div className="flex items-center gap-1 pt-1 border-t border-white/5 relative">
                        {/* Reaction Picker Overlay Floating above */}
                        <FeedReactionsPicker
                          isOpen={isReactionPickerOpen}
                          onClose={() => setActiveReactionPickerId(null)}
                          onSelectReaction={(rType) => handleSelectReaction(act.id, rType)}
                          currentReaction={act.userReaction}
                        />

                        {/* REAGIR BUTTON with Long press or hover/click to open picker */}
                        <div className="flex-1 relative">
                          <button
                            type="button"
                            onClick={() => {
                              if (!hasUserReaction) {
                                handleSelectReaction(act.id, 'fogo');
                              } else {
                                setActiveReactionPickerId(isReactionPickerOpen ? null : act.id);
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setActiveReactionPickerId(act.id);
                            }}
                            className={`w-full py-2 px-2 rounded-xl flex items-center justify-center gap-1.5 transition-all text-xs font-semibold cursor-pointer ${
                              hasUserReaction
                                ? `${currentReactionObj?.color || 'text-yellow-400'} bg-yellow-400/10`
                                : 'text-slate-400 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            <span className="text-base select-none">
                              {currentReactionObj ? currentReactionObj.emoji : '🔥'}
                            </span>
                            <span>{currentReactionObj ? currentReactionObj.label : 'Fogo'}</span>
                          </button>
                        </div>

                        {/* COMENTAR BUTTON */}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({ ...prev, [act.id]: !prev[act.id] }))
                          }
                          className={`flex-1 py-2 px-2 rounded-xl flex items-center justify-center gap-1.5 transition-all text-xs font-semibold cursor-pointer ${
                            isCommentsOpen ? 'text-yellow-400 bg-yellow-400/10' : 'text-slate-400 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          <MessageSquare className="w-4 h-4" />
                          <span>Comentar</span>
                        </button>

                        {/* COMPARTILHAR BUTTON */}
                        <button
                          type="button"
                          onClick={() => {
                            if (navigator.share) {
                              navigator.share({
                                title: 'THE ROLLING WARS',
                                text: act.description || 'Confira esta publicação no THE ROLLING WARS!',
                                url: window.location.href,
                              }).catch(() => {});
                            }
                          }}
                          className="flex-1 py-2 px-2 rounded-xl flex items-center justify-center gap-1.5 text-slate-400 hover:text-white hover:bg-white/5 transition-all text-xs font-semibold cursor-pointer"
                          title="Compartilhar"
                        >
                          <Share2 className="w-4 h-4" />
                          <span>Compartilhar</span>
                        </button>
                      </div>

                      {/* COMMENT SECTION EXPANDED */}
                      {isCommentsOpen && (
                        <FeedCommentSection
                          activityId={act.id}
                          comments={act.commentsList || []}
                          currentUser={currentUser}
                          friendsList={friends}
                          onAddComment={handleAddComment}
                          onReactComment={handleReactToComment}
                          onSelectPlayer={(pId) => {
                            const found = friends.find((f) => f.id === pId || f.authId === pId) || 
                                          suggestedFriends.find((s) => s.id === pId || s.authId === pId);
                            if (found) {
                              openProfile(found);
                            } else {
                              const actAuthor = feedActivities.find((a) => a.playerId === pId);
                              openProfile({
                                id: pId,
                                name: actAuthor?.playerNickname || 'Patinador',
                                nickname: (actAuthor?.playerNickname || 'patinador').toLowerCase().replace(/\s+/g, '_'),
                                avatar: actAuthor?.playerAvatar || '',
                                authId: actAuthor?.authId,
                              } as SocialPlayer);
                            }
                          }}
                        />
                      )}
                    </div>
                  );
                };

                return (
                  <>
                    {unseenActivities.length > 0 ? (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between px-1">
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-yellow-400 shadow-[0_0_8px_#fce803]" />
                            <span className="text-[11px] font-black uppercase tracking-wider text-yellow-400 font-mono-stat">
                              Últimas novidades não vistas ({unseenActivities.length})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={handleMarkFeedSeenNow}
                            className="text-[10px] font-bold uppercase tracking-wider text-slate-300 hover:text-yellow-400 flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Marcar vistas</span>
                          </button>
                        </div>

                        {unseenActivities.map((act, i) => renderActivityCard(act, i, true))}
                      </div>
                    ) : (
                      <div className="bg-[#0b1322]/90 border border-white/10 rounded-2xl p-6 text-center flex flex-col items-center justify-center">
                        <div className="w-11 h-11 rounded-full bg-yellow-400/10 border border-yellow-400/30 flex items-center justify-center text-yellow-400 mb-2.5">
                          <CheckCheck className="w-5 h-5" />
                        </div>
                        <h3 className="font-display font-black text-white text-sm uppercase tracking-wider">
                          Você está em dia!
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                          Nenhuma nova publicação desde o seu último acesso em @{currentUser.nickname}.
                        </p>
                      </div>
                    )}

                    {previouslySeenActivities.length > 0 && (
                      <div className="pt-2">
                        <button
                          type="button"
                          id="btn-toggle-seen-feed-history"
                          onClick={() => setShowSeenHistory((prev) => !prev)}
                          className="w-full py-2.5 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-slate-300 hover:text-white text-xs font-bold uppercase tracking-wider font-mono-stat flex items-center justify-between transition-all cursor-pointer"
                        >
                          <span>Publicações já vistas anteriormente ({previouslySeenActivities.length})</span>
                          {showSeenHistory ? (
                            <ChevronUp className="w-4 h-4 text-yellow-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          )}
                        </button>

                        {showSeenHistory && (
                          <div className="space-y-4 mt-3">
                            {previouslySeenActivities.map((act, i) => renderActivityCard(act, i, false))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        )}

        {activeTab === 'friends' && (
          <div className="p-4 max-w-lg mx-auto pb-24">
            
            {friendRequests.length > 0 && (
              <div className="mb-6">
                <h3 className="text-xs font-black text-slate-400 uppercase tracking-wider mb-3">Solicitações de Amizade</h3>
                <div className="space-y-2">
                  {friendRequests.map((req, i) => (
                    <div key={`req-${req.id}-${i}`} className="flex items-center justify-between p-3 bg-[#000000]/20 rounded-xl border border-yellow-400/30">
                      <div className="flex items-center gap-3 flex-1 cursor-pointer" onClick={() => openProfile(req)}>
                        <img src={req.avatar} className="w-10 h-10 rounded-full border border-slate-700 bg-[#090d12]" />
                        <div>
                          <div className="font-bold text-sm text-slate-200">{req.name}</div>
                          <div className="text-[10px] text-slate-500 font-mono-stat">@{req.nickname}</div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => handleAcceptFriend(req)} className="p-2 bg-yellow-400 text-black rounded-lg hover:bg-yellow-300">
                          <Check className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleRejectFriend(req)} className="p-2 bg-slate-800 text-slate-400 hover:text-white rounded-lg">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <h2 className="text-lg font-black text-white uppercase tracking-wider mb-4 font-display">Amigos</h2>
            {isLoadingFriends ? (
              <div className="text-center py-8 text-slate-500 font-mono-stat text-xs uppercase">Carregando...</div>
            ) : friends.length > 0 ? (
              <div className="space-y-2">
                {friends.map((friend, i) => (
                  <div key={`friend-${friend.id}-${i}`} className="flex items-center justify-between p-3 bg-[#000000]/10 rounded-xl border border-[#000000]/30">
                    <div className="flex items-center gap-3 flex-1 cursor-pointer" onClick={() => openProfile(friend)}>
                      <div className="relative">
                        <img src={friend.avatar} className="w-10 h-10 rounded-full border border-slate-700 bg-[#090d12]" />
                        <div className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#000000] ${friend.status === 'ONLINE' ? 'bg-yellow-400 shadow-[0_0_8px_#fce803]' : 'bg-slate-500'}`} />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-slate-200">{friend.name}</div>
                        <div className="text-[10px] text-slate-500 font-mono-stat">@{friend.nickname}</div>
                      </div>
                    </div>
                    <button onClick={() => openChat(friend)} className="p-2 text-slate-400 hover:text-yellow-400 bg-white/5 rounded-lg">
                      <MessageCircle className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-slate-500 font-mono-stat text-xs uppercase">Nenhum amigo encontrado</div>
            )}
          </div>
        )}

        {activeTab === 'search' && (
          <div className="p-4 max-w-lg mx-auto">
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input 
                type="text" 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="Buscar jogadores ou publicações..."
                className="w-full bg-[#000000]/20 border border-[#000000]/50 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-yellow-400 transition-colors placeholder-slate-500"
              />
            </div>
            
            <div className="flex gap-2 mb-4">
              {['ALL', 'PLAYERS', 'POSTS'].map(tab => (
                <button 
                  key={tab}
                  onClick={() => setSearchTab(tab as any)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${searchTab === tab ? 'bg-yellow-400 text-black' : 'bg-white/5 text-slate-400'}`}
                >
                  {tab === 'ALL' ? 'Todos' : tab === 'PLAYERS' ? 'Jogadores' : 'Publicações'}
                </button>
              ))}
            </div>

            {isSearching ? (
              <div className="text-center py-8 text-slate-500 font-mono-stat text-xs uppercase">Buscando...</div>
            ) : searchResultsPlayers.length === 0 && searchResultsPosts.length === 0 && searchQuery ? (
              <div className="text-center py-12">
                <Search className="w-12 h-12 text-slate-600 mx-auto mb-3 opacity-50" />
                <h4 className="text-sm font-bold text-slate-300 uppercase">Nenhum resultado encontrado</h4>
                <p className="text-xs text-slate-500 mt-1">Tente outro jogador ou palavra-chave.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {(searchTab === 'ALL' || searchTab === 'PLAYERS') && searchResultsPlayers.length > 0 && (
                  <div>
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-wider mb-3">Jogadores</h3>
                    <div className="space-y-2">
                      {searchResultsPlayers.map((p, i) => (
                        <div key={`search-player-${p.id}-${i}`} className="flex items-center gap-3 p-3 bg-[#000000]/10 rounded-xl border border-[#000000]/30 cursor-pointer hover:border-yellow-400/50" onClick={() => openProfile(p)}>
                          <img src={p.avatar} className="w-10 h-10 rounded-full border border-slate-700 bg-[#090d12]" />
                          <div>
                            <div className="font-bold text-sm text-slate-200">{p.name}</div>
                            <div className="text-[10px] text-slate-500 font-mono-stat">@{p.nickname}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(searchTab === 'ALL' || searchTab === 'POSTS') && searchResultsPosts.length > 0 && (
                  <div>
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-wider mb-3">Publicações</h3>
                    <div className="space-y-3">
                      {searchResultsPosts.map((act, i) => (
                        <div key={`act-${act.id}-${i}`} className="bg-[#000000]/10 border border-[#000000]/30 rounded-xl p-3">
                          <div className="flex items-center gap-2 mb-2">
                            <img src={act.playerAvatar} className="w-6 h-6 rounded-full" />
                            <span className="text-xs font-bold text-slate-300">{act.playerNickname}</span>
                          </div>
                          <p className="text-sm text-slate-400 line-clamp-2">{act.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'chats' && (
          <div className="p-4 max-w-lg mx-auto pb-24">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-black text-white uppercase tracking-wider font-display">Mensagens</h2>
              <span className="text-xs text-yellow-400 font-bold bg-yellow-400/10 px-2.5 py-1 rounded-full border border-yellow-400/20 shadow-[0_0_8px_rgba(252,232,3,0.15)]">
                Chat Urbano
              </span>
            </div>

            {chats.length > 0 ? (
              <div className="space-y-2">
                {chats.map((chat, i) => (
                  <div 
                    key={`chat-${chat.id}-${i}`} 
                    className="flex items-center gap-3 p-3 bg-[#181d26] rounded-2xl border border-white/5 cursor-pointer hover:border-yellow-400/50 hover:bg-[#202632] transition-all shadow-md group" 
                    onClick={() => openChat(chat.participant)}
                  >
                    <div className="relative flex-shrink-0">
                      <img 
                        src={chat.participant.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${chat.participant.name}`} 
                        className="w-12 h-12 rounded-full border border-slate-700 bg-[#0f1217] object-cover" 
                      />
                      <div className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#181d26] ${chat.participant.status === 'ONLINE' ? 'bg-yellow-400 shadow-[0_0_8px_#fce803]' : 'bg-slate-500'}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-bold text-sm text-slate-100 group-hover:text-yellow-400 transition-colors truncate">{chat.participant.name}</span>
                        <span className="text-[10px] text-slate-400 font-mono-stat">
                          {chat.lastMessage?.createdAt 
                            ? new Date(chat.lastMessage.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) 
                            : ''}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 truncate flex items-center gap-1">
                        {chat.lastMessage?.text || 'Toque para conversar...'}
                      </div>
                    </div>
                    <div className="text-slate-500 group-hover:text-yellow-400 transition-colors">
                      <MessageCircle className="w-5 h-5 text-yellow-400" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 px-6 bg-[#181d26] rounded-2xl border border-white/5 max-w-sm mx-auto shadow-xl">
                <div className="w-14 h-14 rounded-full bg-yellow-400/10 text-yellow-400 flex items-center justify-center mx-auto mb-3 shadow-inner">
                  <MessageCircle className="w-7 h-7" />
                </div>
                <div className="text-white font-bold text-base mb-1">Nenhuma conversa recente</div>
                <p className="text-slate-400 text-xs leading-relaxed mb-5">
                  Conecte-se com outros patinadores, envie notas de voz, reações e combine patinadas!
                </p>
                <button
                  onClick={() => navigateTo('friends')}
                  className="w-full py-3 bg-yellow-400 text-black rounded-xl text-xs font-black uppercase tracking-wider hover:bg-yellow-300 transition-colors shadow-[0_0_12px_#fce803] cursor-pointer"
                >
                  Ver Amigos e Iniciar Chat
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'chat_room' && activeChat && (
          <WhatsAppChatRoom
            chatId={activeChat.id}
            participant={activeChat.participant}
            currentUser={currentUser as any}
            onBack={() => {
              setActiveChat(null);
              goBack();
            }}
            onOpenProfile={openProfile}
          />
        )}

        {activeTab === 'profile' && selectedPlayer && (
          <div className="p-0">
            {/* We can re-use PerfilView or build a lightweight social profile here */}
            {/* Because PerfilView expects currentUser and may have edit controls, we should render a read-only profile */}
            <div className="relative">
              <div className="h-32 bg-gradient-to-b from-[#000000]/40 to-[#000000]" />
              <div className="absolute top-16 inset-x-0 flex flex-col items-center">
                <div className="relative">
                  <img src={selectedPlayer.avatar} className="w-24 h-24 rounded-full border-4 border-[#000000] bg-[#090d12] object-cover" />
                  <div className={`absolute bottom-1 right-1 w-5 h-5 rounded-full border-2 border-[#000000] ${selectedPlayer.status === 'ONLINE' ? 'bg-yellow-400 shadow-[0_0_10px_#fce803]' : 'bg-slate-500'}`} />
                </div>
                <h2 className="text-xl font-black text-white mt-2">{selectedPlayer.name}</h2>
                <div className="text-sm text-yellow-400 font-mono-stat font-bold">@{selectedPlayer.nickname}</div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="px-2 py-0.5 rounded bg-white/10 text-xs font-bold text-slate-300">Nvl {selectedPlayer.level || 1}</span>
                  <span className="px-2 py-0.5 rounded bg-white/10 text-xs font-bold text-slate-300">{selectedPlayer.xp || 0} XP</span>
                </div>
              </div>
            </div>

            <div className="mt-32 px-6 flex flex-col gap-3">
              {(() => {
                const myId = currentUser.authId || currentUser.id;
                const isSelfProfile = 
                  selectedPlayer.id === myId || 
                  (selectedPlayer.authId && selectedPlayer.authId === myId) ||
                  (currentUser.authId && selectedPlayer.id === currentUser.authId);

                return (
                  <div className="flex justify-center gap-3">
                    {isSelfProfile ? (
                      <button disabled className="flex-1 py-2.5 rounded-xl bg-white/5 text-slate-400 border border-white/10 font-black uppercase tracking-wider text-xs flex justify-center items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400" /> Seu Perfil
                      </button>
                    ) : selectedPlayer.isFriend ? (
                      <button 
                        onClick={() => handleRemoveFriend(selectedPlayer)} 
                        className="flex-1 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-rose-300 hover:border-rose-500/50 hover:bg-rose-500/10 font-black uppercase tracking-wider text-xs flex justify-center items-center gap-2 transition-colors cursor-pointer"
                        title="Desfazer amizade"
                      >
                        <UserMinus className="w-4 h-4" /> Amigos ✓
                      </button>
                    ) : selectedPlayer.friendRequestStatus === 'PENDING_SENT' ? (
                      <button 
                        onClick={() => handleCancelFriendRequest(selectedPlayer)} 
                        className="flex-1 py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 hover:bg-rose-500/20 hover:border-rose-400/50 hover:text-rose-200 font-black uppercase tracking-wider text-xs flex justify-center items-center gap-2 transition-all cursor-pointer group"
                        title="Clique para cancelar a solicitação enviada"
                      >
                        <Clock className="w-4 h-4 text-amber-400 group-hover:hidden" />
                        <X className="w-4 h-4 text-rose-400 hidden group-hover:inline" />
                        <span className="group-hover:hidden">Solicitação Enviada</span>
                        <span className="hidden group-hover:inline">Cancelar Pedido</span>
                      </button>
                    ) : selectedPlayer.friendRequestStatus === 'PENDING_RECEIVED' ? (
                      <button 
                        onClick={() => handleAcceptFriend(selectedPlayer)} 
                        className="flex-1 py-2.5 rounded-xl bg-yellow-400 text-black hover:bg-yellow-300 font-black uppercase tracking-wider text-xs flex justify-center items-center gap-2 transition-colors cursor-pointer shadow-[0_0_12px_#fce803]"
                      >
                        <UserCheck className="w-4 h-4" /> Aceitar Pedido
                      </button>
                    ) : (
                      <button 
                        onClick={() => handleAddFriend(selectedPlayer)} 
                        className="flex-1 py-2.5 rounded-xl bg-yellow-400 text-black hover:bg-yellow-300 active:scale-95 font-black uppercase tracking-wider text-xs flex justify-center items-center gap-2 transition-all cursor-pointer shadow-[0_0_12px_#fce803]"
                      >
                        <UserPlus className="w-4 h-4" /> Adicionar Amigo
                      </button>
                    )}
                    
                    {!isSelfProfile && (
                      <button 
                        onClick={() => openChat(selectedPlayer)} 
                        className="flex-1 py-2.5 rounded-xl bg-[#000000]/30 border border-[#000000]/50 text-white hover:bg-[#000000]/50 font-black uppercase tracking-wider text-xs flex justify-center items-center gap-2 transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" /> Mensagem
                      </button>
                    )}
                  </div>
                );
              })()}
              {selectedPlayer.id !== (currentUser.authId || currentUser.id) && selectedPlayer.friendRequestStatus === 'PENDING_RECEIVED' && (
                <button 
                  onClick={() => handleRejectFriend(selectedPlayer)} 
                  className="w-full py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 font-black uppercase tracking-wider text-xs flex justify-center items-center gap-2 hover:bg-rose-500/20 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" /> Recusar Solicitação
                </button>
              )}
            </div>

            <div className="mt-8 px-4 max-w-lg mx-auto">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-wider mb-4 border-b border-white/10 pb-2">Estatísticas</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#000000]/10 border border-[#000000]/30 rounded-xl p-3 text-center">
                  <div className="text-2xl font-black text-white font-mono-stat">{selectedPlayer.zonesControlled || 0}</div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Zonas</div>
                </div>
                <div className="bg-[#000000]/10 border border-[#000000]/30 rounded-xl p-3 text-center">
                  <div className="text-2xl font-black text-white font-mono-stat">{selectedPlayer.totalKm || 0}</div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">KM Rodados</div>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* LIGHTBOX FULLSCREEN PARA IMAGEM DO FEED */}
      {previewModalImage && (
        <div
          className="fixed inset-0 z-[130] bg-black/95 flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setPreviewModalImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewModalImage(null)}
            aria-label="Fechar imagem"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewModalImage}
            alt="Visualização ampliada"
            className="max-w-full max-h-[88vh] object-contain rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
