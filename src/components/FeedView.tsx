import React, { useState, useMemo } from 'react';
import { Share } from '@capacitor/share';
import { Trophy, Swords, Calendar, Layers, Users, Compass, Heart, MessageSquare, Share2, ChevronDown, Lock, Eye, ArrowRight, Filter, ChevronLeft, Camera, Video, X, User, Activity as ActivityIcon } from 'lucide-react';
import { publishPost } from '../lib/feedService';
import { TelemetryService } from '../services/telemetry';
import { Activity, ActivityFilterType, UserProfile, RankPlayer, Clan, Zone, Challenge, UrbanozeiroEvent, SocialReactionType, SocialPlayer, ActivityComment } from '../types';
import { FeedService } from '../services/feed';
import { FeedReactionsPicker, SOCIAL_REACTIONS } from './FeedReactionsPicker';
import { FeedCommentSection } from './FeedCommentSection';
import { SoundService } from '../services/soundService';

interface FeedViewProps {
  currentUser: UserProfile;
  activities: Activity[];
  hasMore?: boolean;
  onLoadMore?: () => void;
  isLoading?: boolean;
  onClose?: () => void;
  onToggleLike?: (activityId: string) => void;
  onAddComment?: (activityId: string, text: string) => void;
  onSelectPlayer?: (playerId: string) => void;
  onOpenZone?: (zoneId: string) => void;
  onOpenChallenge?: (challengeId: string) => void;
  onOpenEvent?: (eventId: string) => void;
  onOpenAchievements?: () => void;
  onNewPost?: (post: Activity) => void;
  onRedoRoute?: (activityId: string, metadata: any) => void;
  friendIds?: string[];
  followingIds?: string[];
  blockedIds?: string[];
  initialFilter?: ActivityFilterType;
  friendsList?: SocialPlayer[];
}

export const FeedView: React.FC<FeedViewProps> = ({
  currentUser,
  activities,
  hasMore = false,
  onLoadMore,
  isLoading = false,
  onClose,
  onToggleLike,
  onAddComment,
  onSelectPlayer,
  onOpenZone,
  onOpenChallenge,
  onOpenEvent,
  onOpenAchievements,
  onNewPost,
  onRedoRoute,
  friendIds = [],
  followingIds = [],
  blockedIds = [],
  initialFilter = "TODAS",
  friendsList = [],
}) => {
  const [activeFilter, setActiveFilter] = useState<ActivityFilterType>(initialFilter || "TODAS");
  const [visibleCount, setVisibleCount] = useState(8);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [postText, setPostText] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [activeReactionPickerId, setActiveReactionPickerId] = useState<string | null>(null);
  const [localActivities, setLocalActivities] = useState<Activity[]>(activities);

  React.useEffect(() => {
    setLocalActivities(activities);
  }, [activities]);

  const handleSelectReaction = (actId: string, reactionType: SocialReactionType) => {
    SoundService.play('social_react');
    setActiveReactionPickerId(null);
    try {
      const updated = FeedService.setReaction(actId, currentUser.id, reactionType);
      if (updated) {
        setLocalActivities((prev) =>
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
      }
    } catch (e) {
      console.warn('Failed to set reaction', e);
    }
  };

  const handleAddCommentLocal = (
    actId: string,
    text: string,
    replyToCommentId?: string,
    taggedUsers?: { id: string; nickname: string }[]
  ) => {
    try {
      SoundService.play('social_comment');
      const newComment = FeedService.addComment(actId, {
        activityId: actId,
        userId: currentUser.id,
        userNickname: currentUser.nickname,
        userAvatar: currentUser.avatar || '',
        text,
        parentId: replyToCommentId,
        taggedUserIds: taggedUsers?.map((u) => u.id),
        taggedUsernames: taggedUsers?.map((u) => u.nickname),
      });

      if (newComment) {
        setLocalActivities((prev) =>
          prev.map((a) => {
            if (a.id === actId) {
              const currentList = a.commentsList || [];
              let updatedList: ActivityComment[];
              if (replyToCommentId) {
                updatedList = currentList.map((c) => {
                  if (c.id === replyToCommentId) {
                    return { ...c, replies: [...(c.replies || []), newComment] };
                  }
                  return c;
                });
              } else {
                updatedList = [newComment, ...currentList];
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
      }
    } catch (e) {
      console.warn('Failed to add comment', e);
    }
  };

  const handleReactCommentLocal = (actId: string, commentId: string, reactionType: SocialReactionType) => {
    try {
      const updated = FeedService.reactToComment(actId, commentId, currentUser.id, reactionType);
      if (updated) {
        setLocalActivities((prev) =>
          prev.map((a) => {
            if (a.id === actId && a.commentsList) {
              const updateRec = (list: ActivityComment[]): ActivityComment[] => {
                return list.map((c) => {
                  if (c.id === commentId) return { ...c, ...updated };
                  if (c.replies && c.replies.length > 0) {
                    return { ...c, replies: updateRec(c.replies) };
                  }
                  return c;
                });
              };
              return { ...a, commentsList: updateRec(a.commentsList) };
            }
            return a;
          })
        );
      }
    } catch (e) {
      console.warn('Failed to react to comment', e);
    }
  };

  const filters: { id: ActivityFilterType; label: string; icon: React.ElementType }[] = [
    { id: 'TODAS', label: 'TODAS', icon: Layers },
    { id: 'MEUS_AMIGOS', label: 'AMIGOS', icon: Users },
    { id: 'SEGUINDO', label: 'SEGUINDO', icon: Compass },
    { id: 'MINHAS_ATIVIDADES', label: 'MINHAS', icon: User },
    { id: 'DESAFIOS', label: 'DESAFIOS', icon: Swords },
    { id: 'EVENTOS', label: 'EVENTOS', icon: Calendar },
  ];

  // Helper arrays for filtering

  const filteredActivities = useMemo(() => {
    let list = localActivities.filter((act) => !blockedIds.includes(act.playerId));

    switch (activeFilter) {
      case 'MEUS_AMIGOS':
        list = list.filter((act) => friendIds.includes(act.playerId) || act.playerId === currentUser.id);
        break;
      case 'SEGUINDO':
        list = list.filter((act) => followingIds.includes(act.playerId) || act.playerId === currentUser.id);
        break;
      case 'MINHAS_ATIVIDADES':
        list = list.filter((act) => act.playerId === currentUser.id);
        break;
      case 'DESAFIOS':
        list = list.filter((act) => act.type.includes('CHALLENGE'));
        break;
      case 'EVENTOS':
        list = list.filter((act) => act.type.includes('EVENT') || act.type.includes('TOURNAMENT'));
        break;
      default:
        break;
    }

    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [localActivities, activeFilter, currentUser.id, friendIds, followingIds, blockedIds]);

  const pagedActivities = useMemo(() => {
    return filteredActivities.slice(0, visibleCount);
  }, [filteredActivities, visibleCount]);

  const localHasMore = visibleCount < filteredActivities.length;
  const showLoadMore = hasMore || localHasMore;

  const handleLoadMore = () => {
    if (localHasMore) {
      setVisibleCount((prev) => prev + 6);
    } else if (onLoadMore) {
      onLoadMore();
    }
  };

  const getVisibilityBadge = (visibility: string) => {
    switch (visibility) {
      case 'PUBLIC':
        return (
          <span className="flex items-center gap-1 text-[9px] font-mono-stat text-slate-400">
            <Eye className="w-2.5 h-2.5 text-slate-400" />
            PÚBLICO
          </span>
        );
      case 'FRIENDS':
        return (
          <span className="flex items-center gap-1 text-[9px] font-mono-stat text-yellow-400">
            <Users className="w-2.5 h-2.5 text-yellow-400" />
            AMIGOS
          </span>
        );
      default:
        return null;
    }
  };


  const handlePublish = async () => {
    if (!postText.trim() && !mediaFile) return;
    
    try {
      setIsPublishing(true);
      TelemetryService.logEvent({ eventName: 'feed_media_upload_started', category: 'SOCIAL' });
      const newPost = await publishPost(postText, mediaFile, currentUser);
      
      TelemetryService.logEvent({ eventName: 'feed_post_created', category: 'SOCIAL' });
      SoundService.play('ui_success');
      // Update UI
      if (onNewPost) {
        onNewPost(newPost);
      }
      
      // Clear form
      setPostText('');
      clearMedia();
      setIsComposerOpen(false);
    } catch (e) {
      SoundService.play('ui_error');
      console.error("Error publishing post:", e);
      TelemetryService.logEvent({ eventName: 'feed_media_upload_failed', category: 'SOCIAL' });
      alert("Erro ao publicar. Verifique sua conexão.");
    } finally {
      setIsPublishing(false);
    }
  };

  
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      
      const isVideo = file.type.startsWith('video');
      const isImage = file.type.startsWith('image');
      
      if (!isVideo && !isImage) {
        alert("Formato de arquivo inválido. Apenas fotos e vídeos são permitidos.");
        return;
      }
      
      const maxSizeMB = isVideo ? 15 : 5;
      if (file.size > maxSizeMB * 1024 * 1024) {
        alert(`O arquivo é muito grande. Tamanho máximo: ${maxSizeMB}MB.`);
        return;
      }
      
      setMediaFile(file);
      const url = URL.createObjectURL(file);
      setMediaPreview(url);
    }
  };

  const requestCamera = () => {
    if (fileInputRef.current) {
      fileInputRef.current.accept = "image/*";
      fileInputRef.current.click();
    }
  };

  const requestVideo = () => {
    if (fileInputRef.current) {
      fileInputRef.current.accept = "video/*";
      fileInputRef.current.click();
    }
  };

  const clearMedia = () => {
    setMediaFile(null);
    setMediaPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };


  return (
    <div className="absolute inset-0 z-50 w-full h-full flex flex-col bg-[#070b10] text-white">
      {/* Header */}
      <div className="p-4 bg-gradient-to-r from-[#0a0a0a] via-[#091119] to-[#0a0a0a] border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => { if (onClose) onClose(); }} className="p-1.5 -ml-1.5 mr-1 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 transition-colors cursor-pointer">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <h3 className="text-base font-black text-white font-display uppercase tracking-wider">FEED</h3>
        </div>
        <button onClick={() => setIsFiltersOpen(true)} className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 transition-colors cursor-pointer flex items-center gap-2">
          <Filter className="w-5 h-5" />
          <span className="text-[10px] font-bold font-mono-stat uppercase">{activeFilter}</span>
        </button>
      </div>

      {/* Post Creation Area */}
      <div className="p-4 bg-[#0a0a0a] border-b border-white/10 flex items-center gap-3 shrink-0 cursor-pointer" onClick={() => { SoundService.play('ui_modal_open'); setIsComposerOpen(true); }}>
        <img src={currentUser.avatar} alt="Avatar" className="w-10 h-10 rounded-full border border-white/20 object-cover" />
        <div className="flex-1 bg-white/5 border border-white/10 rounded-full px-4 py-2.5 text-sm text-slate-400 font-medium">
          O que você está pensando?
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-4 space-y-4 pb-24">
        {pagedActivities.length > 0 ? (
          pagedActivities.map((act) => {
            const isOwner = act.playerId === currentUser.id;
            return (
              <div key={act.id} className="p-3.5 rounded-2xl bg-[#0a0a0a] border border-white/10 hover:border-yellow-400/50 transition-all shadow-md relative overflow-hidden">
                {/* Top Bar: Author & Metadata */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2.5 min-w-0 cursor-pointer" onClick={() => !isOwner && onSelectPlayer && onSelectPlayer(act.playerId)}>
                    <img src={isOwner ? currentUser.avatar : act.playerAvatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80'} alt="Avatar" className="w-9 h-9 rounded-xl border border-white/20 object-cover shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-white truncate font-display">{isOwner ? currentUser.nickname : act.playerNickname || 'Patinador'}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400 font-medium mt-0.5">
                        <span>{new Date(act.createdAt).toLocaleString()}</span>
                        {getVisibilityBadge(act.visibility || 'PUBLIC')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Content */}
                <div className="mt-2 mb-3">
                  <h4 className="text-sm font-bold text-white leading-snug">{act.title}</h4>
                  {act.description && (
                    <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{act.description}</p>
                  )}
                  
                  {act.mediaUrl && (
                    <div className="mt-3 rounded-xl overflow-hidden border border-white/10 bg-black/40">
                      {act.type === 'VIDEO' ? (
                        <video src={act.mediaUrl} controls className="w-full max-h-[400px] object-contain" />
                      ) : (
                        <img src={act.mediaUrl} alt="Post media" className="w-full max-h-[400px] object-cover" loading="lazy" />
                      )}
                    </div>
                  )}
                  {act.metadata && (

                    <div className="flex flex-wrap gap-1.5 pt-3">
                      {act.metadata.distanceKm && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-800 border border-white/10 text-slate-300 text-[10px] font-mono-stat">
                          🛹 {act.metadata.distanceKm} km
                        </span>
                      )}
                      {act.metadata.durationFormatted && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-800 border border-white/10 text-slate-300 text-[10px] font-mono-stat">
                          ⏱️ {act.metadata.durationFormatted}
                        </span>
                      )}
                      {act.metadata.avgSpeedKmH && (
                        <span className="px-2 py-0.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono-stat font-bold">
                          ⚡ {act.metadata.avgSpeedKmH} km/h (Méd)
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Bottom Interactive Row */}
                {(() => {
                  const isCommentsOpen = !!expandedComments[act.id];
                  const hasUserReaction = !!act.userReaction;
                  const currentReactionObj = SOCIAL_REACTIONS.find((r) => r.type === act.userReaction);
                  const isReactionPickerOpen = activeReactionPickerId === act.id;
                  const reactionCounts = act.reactions || {};
                  const totalReactions = Object.values(reactionCounts).reduce((sum, n) => sum + n, 0) || act.likesCount || 0;
                  const activeReactionTypes = Object.entries(reactionCounts).filter(([_, count]) => count > 0);

                  return (
                    <div className="mt-3 pt-2.5 border-t border-white/5 relative">
                      {/* Reaction Summary Count Bar */}
                      {(totalReactions > 0 || (act.commentsCount && act.commentsCount > 0)) && (
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/5 text-[11px] text-slate-400 font-mono-stat">
                          <div className="flex items-center gap-1.5">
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

                      {/* Action buttons */}
                      <div className="flex items-center justify-between gap-1 relative">
                        {/* Reaction Picker Popup */}
                        <FeedReactionsPicker
                          isOpen={isReactionPickerOpen}
                          onClose={() => setActiveReactionPickerId(null)}
                          onSelectReaction={(rType) => handleSelectReaction(act.id, rType)}
                          currentReaction={act.userReaction}
                        />

                        {/* Reagir Button */}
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
                          className={`flex-1 py-2 px-2 rounded-xl flex items-center justify-center gap-1.5 transition-all text-xs font-semibold cursor-pointer ${
                            hasUserReaction
                              ? `${currentReactionObj?.color || 'text-yellow-400'} bg-yellow-400/10`
                              : 'bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          <span className="text-sm select-none">
                            {currentReactionObj ? currentReactionObj.emoji : '🔥'}
                          </span>
                          <span>{currentReactionObj ? currentReactionObj.label : 'Fogo'}</span>
                        </button>

                        {/* Comentar Button */}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({ ...prev, [act.id]: !prev[act.id] }))
                          }
                          className={`flex-1 py-2 px-2 rounded-xl flex items-center justify-center gap-1.5 transition-all text-xs font-semibold cursor-pointer ${
                            isCommentsOpen ? 'text-yellow-400 bg-yellow-400/10' : 'bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Comentar</span>
                        </button>

                        {/* Compartilhar Button */}
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              if (window.navigator && window.navigator.share) {
                                await window.navigator.share({
                                  title: act.title,
                                  text: act.description,
                                  url: 'https://therollingwars.com/activity/' + act.id,
                                });
                              }
                            } catch (e) {
                              console.warn('Share error', e);
                            }
                          }}
                          className="flex-1 py-2 px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-all"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Compartilhar</span>
                        </button>
                      </div>

                      {/* Expandable Comment Section */}
                      {isCommentsOpen && (
                        <FeedCommentSection
                          activityId={act.id}
                          comments={act.commentsList || []}
                          currentUser={currentUser}
                          friendsList={friendsList || []}
                          onAddComment={handleAddCommentLocal}
                          onReactComment={handleReactCommentLocal}
                          onSelectPlayer={onSelectPlayer}
                        />
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })
        ) : (
          <div className="p-8 text-center bg-[#0a0a0a] border border-white/10 rounded-2xl space-y-4 mt-8">
            <ActivityIcon className="w-12 h-12 text-yellow-500/40 mx-auto" />
            <div>
              <h4 className="text-base font-bold text-slate-200 font-display uppercase tracking-wider">AINDA NÃO HÁ PUBLICAÇÕES</h4>
              <p className="text-sm text-slate-400 mt-2">Sua pista começa aqui.<br/>Compartilhe sua primeira patinação,<br/>desafio ou conquista.</p>
            </div>
            <button onClick={() => setIsComposerOpen(true)} className="px-5 py-2.5 bg-yellow-500 text-black font-bold uppercase font-mono-stat text-[11px] rounded-xl hover:bg-yellow-400">
              PUBLICAR
            </button>
          </div>
        )}

        {showLoadMore && pagedActivities.length > 0 && (
          <div className="pt-2 text-center">
            <button type="button" onClick={handleLoadMore} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-black uppercase font-mono-stat text-slate-300 hover:text-white transition-all flex items-center gap-1.5 mx-auto cursor-pointer">
              <ChevronDown className="w-4 h-4" />
              <span>Carregar mais</span>
            </button>
          </div>
        )}
      </div>

      {/* Composer Modal */}
      {isComposerOpen && (
        <div className="fixed inset-0 z-[200] bg-black/80 flex flex-col justify-end">
          <div className="bg-[#0a0a0a] rounded-t-3xl p-4 h-[90vh] flex flex-col animate-in slide-in-from-bottom-8">
            <div className="flex items-center justify-between mb-4 pb-4 border-b border-white/10">
              <button onClick={() => setIsComposerOpen(false)} className="text-slate-400 hover:text-white font-bold text-sm">Cancelar</button>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-display">Nova Publicação</h3>
              <button disabled={isPublishing} onClick={handlePublish} className="bg-yellow-500 text-black px-4 py-1.5 rounded-full font-bold text-xs uppercase hover:bg-yellow-400 transition-colors disabled:opacity-50">{isPublishing ? "Publicando..." : "Publicar"}</button>
            </div>
            
            
            <div className="flex gap-3 mb-4">
              <img src={currentUser.avatar} alt="Avatar" className="w-10 h-10 rounded-full border border-white/20 object-cover" />
              <div className="flex-1 flex flex-col gap-2">
                <textarea 
                  autoFocus
                  placeholder="O que você está pensando?"
                  value={postText}
                  onChange={(e) => setPostText(e.target.value)}
                  className="w-full bg-transparent border-none text-white text-base resize-none focus:ring-0 focus:outline-none placeholder:text-slate-500 min-h-[100px]"
                />
                
                {mediaPreview && (
                  <div className="relative rounded-xl overflow-hidden border border-white/10 bg-black/50 mt-2">
                    <button 
                      onClick={clearMedia}
                      className="absolute top-2 right-2 p-1.5 bg-black/60 rounded-full hover:bg-black/80 text-white z-10 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    {mediaFile?.type.startsWith('video') ? (
                      <video src={mediaPreview} controls className="w-full max-h-[300px] object-contain" />
                    ) : (
                      <img src={mediaPreview} alt="Preview" className="w-full max-h-[300px] object-contain" />
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-auto border-t border-white/10 pt-4 flex gap-3">
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileSelect} 
                className="hidden" 
              />
              <button disabled={isPublishing} onClick={requestCamera} className="flex items-center gap-2 text-yellow-400 bg-yellow-500/10 px-4 py-2 rounded-xl font-bold text-xs uppercase hover:bg-yellow-500/20 disabled:opacity-50">
                <Camera className="w-5 h-5" /> Foto
              </button>
              <button disabled={isPublishing} onClick={requestVideo} className="flex items-center gap-2 text-yellow-400 bg-yellow-500/10 px-4 py-2 rounded-xl font-bold text-xs uppercase hover:bg-yellow-500/20 disabled:opacity-50">
                <Video className="w-5 h-5" /> Vídeo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lateral Filters Drawer */}
      {isFiltersOpen && (
        <div className="fixed inset-0 z-[150] flex">
          <div className="absolute inset-0 bg-black/60 " onClick={() => setIsFiltersOpen(false)} />
          <div className="relative w-64 bg-[#091119] h-full flex flex-col border-r border-white/10 animate-in slide-in-from-left-8">
            <div className="p-5 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white font-display uppercase tracking-wider">Filtros do Feed</h3>
              <button onClick={() => setIsFiltersOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 space-y-1">
              {filters.map((f) => {
                const isActive = activeFilter === f.id;
                const Icon = f.icon;
                return (
                  <button
                    key={f.id}
                    onClick={() => {
                      setActiveFilter(f.id);
                      setVisibleCount(8);
                      setIsFiltersOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-colors ${isActive ? 'bg-yellow-500/20 text-yellow-400' : 'text-slate-400 hover:bg-white/5 hover:text-white'}`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-bold font-mono-stat uppercase">{f.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
