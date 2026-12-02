import React, { useState, useEffect } from 'react';
import { ActivitySession, UserProfile, SocialPlayer } from '../types';
import { SocialService } from '../services/social';
import { ChatService } from '../services/chat';
import { publishPost } from '../lib/feedService';
import { FeedService } from '../services/feed';
import { auth } from '../lib/firebase';
import { 
  X, 
  Share2, 
  Send, 
  Users, 
  Sparkles, 
  Check, 
  Copy, 
  MessageSquare,
  Navigation,
  Loader2,
  Flame
} from 'lucide-react';

interface RouteShareModalProps {
  isOpen: boolean;
  session: ActivitySession | null;
  currentUser: UserProfile;
  onClose: () => void;
  onShareSuccess: (msg: string) => void;
}

export const RouteShareModal: React.FC<RouteShareModalProps> = ({
  isOpen,
  session,
  currentUser,
  onClose,
  onShareSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<'feed' | 'friend'>('feed');
  const [feedComment, setFeedComment] = useState<string>('');
  const [isSubmittingFeed, setIsSubmittingFeed] = useState<boolean>(false);
  const [friends, setFriends] = useState<SocialPlayer[]>([]);
  const [isLoadingFriends, setIsLoadingFriends] = useState<boolean>(false);
  const [sendingToFriendId, setSendingToFriendId] = useState<string | null>(null);
  const [sentFriendIds, setSentFriendIds] = useState<Set<string>>(new Set());
  const [isCopied, setIsCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !currentUser) return;
    if (activeTab === 'friend') {
      loadFriendsList();
    }
  }, [isOpen, activeTab, currentUser]);

  const loadFriendsList = async () => {
    setIsLoadingFriends(true);
    try {
      const authId = currentUser.authId || auth.currentUser?.uid;
      if (authId) {
        const loaded = await SocialService.getFriends(authId, authId);
        setFriends(loaded);
      }
    } catch (err) {
      console.warn('Erro ao carregar lista de amigos:', err);
    } finally {
      setIsLoadingFriends(false);
    }
  };

  if (!isOpen || !session) return null;

  const distanceKm = session.distanceKm ?? session.distance ?? 1.2;
  const durationSec = session.durationSeconds ?? session.duration ?? 600;
  const durationMin = Math.max(1, Math.round(durationSec / 60));
  const routeTitle = session.title || `Trajeto de ${currentUser.nickname || 'Patinador'}`;

  // Compartilhar no Feed da Comunidade
  const handleShareToFeed = async () => {
    if (isSubmittingFeed) return;
    setIsSubmittingFeed(true);
    try {
      const desc = feedComment.trim() || `🛹 Trajeto compartilhado: ${routeTitle} (${distanceKm.toFixed(2)} km • ${durationMin} min). Venha refazer comigo!`;
      const metadata = {
        distanceKm,
        durationSeconds: durationSec,
        trackPreview: session.track || session.gpsPoints || [],
        relatedId: session.id,
        title: routeTitle,
        playerNickname: currentUser.nickname || 'Patinador',
      };

      let posted = false;
      if (auth.currentUser) {
        try {
          await publishPost(desc, null, currentUser, metadata);
          posted = true;
        } catch (e) {
          console.warn('Falha no upload Firestore, usando FeedService local:', e);
        }
      }

      if (!posted) {
        FeedService.createActivity({
          playerId: currentUser.id,
          authId: currentUser.authId,
          playerNickname: currentUser.nickname,
          playerAvatar: currentUser.avatar || '',
          playerTag: currentUser.tag,
          playerLevel: currentUser.level,
          type: 'ROUTE_COMPLETED',
          visibility: 'PUBLIC',
          title: routeTitle,
          description: desc,
          metadata,
        });
      }

      onShareSuccess('✨ Rota compartilhada no feed da comunidade com sucesso!');
      setFeedComment('');
      onClose();
    } catch (e: any) {
      console.error('Erro ao compartilhar no feed:', e);
      onShareSuccess('Falha ao publicar rota no feed.');
    } finally {
      setIsSubmittingFeed(false);
    }
  };

  // Enviar para um amigo específico via chat
  const handleSendToFriend = async (friend: SocialPlayer) => {
    const senderAuthId = currentUser.authId || auth.currentUser?.uid;
    if (!senderAuthId || !friend.id) return;

    setSendingToFriendId(friend.id);
    try {
      const chatId = await ChatService.getOrCreateChat(senderAuthId, friend.id);
      const messageText = `🛹 [TRAJETO RECOMENDADO] Confira e refaça o trajeto "${routeTitle}" (${distanceKm.toFixed(2)} km • ${durationMin} min) no THE ROLLING WARS!`;
      await ChatService.sendMessage(chatId, senderAuthId, messageText);

      setSentFriendIds((prev) => new Set(prev).add(friend.id));
      onShareSuccess(`🚀 Rota enviada para ${friend.name || friend.nickname}!`);
    } catch (err) {
      console.error('Erro ao enviar mensagem para amigo:', err);
      onShareSuccess(`Não foi possível enviar mensagem para ${friend.name || friend.nickname}.`);
    } finally {
      setSendingToFriendId(null);
    }
  };

  // Compartilhar via WhatsApp / Link nativo
  const handleNativeShare = async () => {
    const shareText = `🛹 Confira este trajeto no THE ROLLING WARS: "${routeTitle}" (${distanceKm.toFixed(2)} km • ${durationMin} min). Vamos patinar juntos!`;
    const shareUrl = window.location.href;

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'THE ROLLING WARS - Trajeto de Patinação',
          text: shareText,
          url: shareUrl,
        });
        onShareSuccess('Rota compartilhada com sucesso!');
        onClose();
        return;
      } catch (_) {}
    }

    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
      onShareSuccess('📋 Link do trajeto copiado para a área de transferência!');
    } catch (_) {
      onShareSuccess('Compartilhamento não suportado neste navegador.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="w-full max-w-md bg-[#090d12] border-2 border-yellow-400/40 rounded-3xl p-5 shadow-[0_0_50px_rgba(252,232,3,0.25)] flex flex-col gap-4 text-white animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-yellow-400/20 text-yellow-400 border border-yellow-400/30">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black uppercase font-display text-white tracking-wide">
                Compartilhar Trajeto
              </h2>
              <p className="text-xs text-yellow-400 font-mono-stat font-semibold">
                {routeTitle} • {distanceKm.toFixed(2)} km
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Selection: No Feed vs Para um Amigo */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-white/5 rounded-2xl border border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className={`py-2 px-3 rounded-xl text-xs font-bold font-mono-stat transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'feed'
                ? 'bg-yellow-400 text-black shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            No Feed
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('friend');
              loadFriendsList();
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold font-mono-stat transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'friend'
                ? 'bg-yellow-400 text-black shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Para um Amigo
          </button>
        </div>

        {/* TAB 1: NO FEED DA COMUNIDADE */}
        {activeTab === 'feed' && (
          <div className="flex flex-col gap-3 py-1 animate-in fade-in duration-150">
            <div className="p-3 rounded-2xl bg-black/50 border border-yellow-400/20 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Navigation className="w-4 h-4 text-yellow-400" />
                <div className="text-xs">
                  <span className="text-slate-300 font-bold block">Trajeto Gravado</span>
                  <span className="text-slate-400 font-mono-stat text-[11px]">
                    {distanceKm.toFixed(2)} km • {durationMin} min
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-yellow-400/20 text-yellow-400 font-mono-stat text-[10px] font-bold">
                PÚBLICO
              </span>
            </div>

            <div>
              <label className="text-xs text-slate-300 font-medium block mb-1.5">
                Comentário ou dica da rota (opcional):
              </label>
              <textarea
                value={feedComment}
                onChange={(e) => setFeedComment(e.target.value)}
                placeholder="Ex: Asfalto lisinho, perfeito para acelerar e fazer curvas!"
                rows={3}
                className="w-full bg-black/60 border border-white/10 rounded-2xl p-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-yellow-400 resize-none transition-colors"
              />
            </div>

            <button
              type="button"
              onClick={handleShareToFeed}
              disabled={isSubmittingFeed}
              className="w-full py-3 rounded-2xl bg-yellow-400 hover:bg-yellow-300 text-black font-black text-xs font-mono-stat uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(252,232,3,0.3)] disabled:opacity-50 cursor-pointer active:scale-95"
            >
              {isSubmittingFeed ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Publicando no Feed...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Publicar Rota no Feed
                </>
              )}
            </button>
          </div>
        )}

        {/* TAB 2: PARA UM AMIGO */}
        {activeTab === 'friend' && (
          <div className="flex flex-col gap-3 py-1 animate-in fade-in duration-150">
            {/* Direct Web/WhatsApp Share Button */}
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full py-2.5 px-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs font-mono-stat transition-all flex items-center justify-between cursor-pointer active:scale-95"
            >
              <div className="flex items-center gap-2">
                <Share2 className="w-4 h-4 text-yellow-400" />
                <span>Compartilhar via WhatsApp / Link</span>
              </div>
              {isCopied ? (
                <span className="text-green-400 flex items-center gap-1 text-[11px]">
                  <Check className="w-3.5 h-3.5" /> Copiado!
                </span>
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>

            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider font-mono-stat flex items-center gap-1.5 mt-1">
              <Users className="w-3 h-3 text-yellow-400" />
              Amigos Patinadores
            </div>

            {isLoadingFriends ? (
              <div className="py-6 flex flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-yellow-400" />
                <span className="text-xs font-mono-stat">Carregando lista de amigos...</span>
              </div>
            ) : friends.length > 0 ? (
              <div className="max-h-48 overflow-y-auto flex flex-col gap-2 pr-1">
                {friends.map((friend) => {
                  const hasSent = sentFriendIds.has(friend.id);
                  const isSending = sendingToFriendId === friend.id;

                  return (
                    <div
                      key={friend.id}
                      className="p-2.5 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between gap-2 hover:border-yellow-400/40 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={friend.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${friend.nickname || friend.name}`}
                          alt={friend.nickname}
                          className="w-8 h-8 rounded-full border border-slate-700 object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-white block truncate">
                            {friend.name || friend.nickname}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono-stat block truncate">
                            @{friend.nickname} • Nív. {friend.level || 1}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={hasSent || isSending}
                        onClick={() => handleSendToFriend(friend)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold font-mono-stat transition-all flex items-center gap-1 shrink-0 cursor-pointer ${
                          hasSent
                            ? 'bg-green-500/20 text-green-400 border border-green-500/40'
                            : 'bg-yellow-400 hover:bg-yellow-300 text-black border border-yellow-400 active:scale-95'
                        }`}
                      >
                        {isSending ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : hasSent ? (
                          <>
                            <Check className="w-3 h-3" />
                            Enviado
                          </>
                        ) : (
                          <>
                            <Send className="w-3 h-3" />
                            Enviar
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-black/40 border border-white/10 text-center flex flex-col items-center justify-center gap-1.5">
                <MessageSquare className="w-6 h-6 text-slate-500" />
                <span className="text-xs text-slate-300 font-medium">Nenhum amigo adicionado ainda</span>
                <span className="text-[11px] text-slate-400">
                  Use o botão de compartilhar via link/WhatsApp acima para enviar para quem você quiser!
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
