import React, { useState, useEffect, useRef } from 'react';
import { 
  ArrowLeft, 
  Send, 
  Mic, 
  Trash2, 
  Play, 
  Pause, 
  Copy, 
  Reply, 
  Smile, 
  Check, 
  CheckCheck, 
  X, 
  MoreVertical,
  Palette,
  User,
  RotateCcw
} from 'lucide-react';
import { ChatService, ChatMessage, ChatMessageReply } from '../services/chat';
import { SocialPlayer, UserProfile } from '../types';
import { CHAT_WALLPAPER_PRESETS } from './chatWallpapers';
import { ChatWallpaperModal } from './ChatWallpaperModal';
import { SoundService } from '../services/soundService';

interface WhatsAppChatRoomProps {
  chatId: string;
  participant: SocialPlayer;
  currentUser: UserProfile;
  onBack: () => void;
  onOpenProfile: (player: SocialPlayer) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '⚡', '🏆', '🛹', '🤙', '💯', '👏'];
const REACTION_BAR_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '⚡', '🏆'];

export const WhatsAppChatRoom: React.FC<WhatsAppChatRoomProps> = ({
  chatId,
  participant,
  currentUser,
  onBack,
  onOpenProfile,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessageReply | null>(null);
  const [activeMessageMenuId, setActiveMessageMenuId] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [copiedToast, setCopiedToast] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [isWallpaperModalOpen, setIsWallpaperModalOpen] = useState(false);

  // Wallpaper State (Grafite e Opções personalizadas)
  const [wallpaperId, setWallpaperId] = useState<string>(() => {
    return localStorage.getItem('urb_chat_wallpaper_id') || 'graphite-mesh';
  });
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState<string>(() => {
    return localStorage.getItem('urb_chat_custom_wallpaper') || '';
  });
  const [overlayOpacity, setOverlayOpacity] = useState<number>(() => {
    const saved = localStorage.getItem('urb_chat_wallpaper_opacity');
    return saved ? parseInt(saved, 10) : 60;
  });

  // Audio Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<any>(null);

  // Audio Playback State (msgId -> isPlaying)
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [audioPlaybackProgress, setAudioPlaybackProgress] = useState<Record<string, number>>({});
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 1.5 | 2>(1);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const effectiveUserId = currentUser.authId || currentUser.id || 'usr_me';
  const myName = currentUser.name || currentUser.nickname || 'Eu';

  const initialLoadedRef = useRef(false);
  const lastSeenMsgIdRef = useRef<string | null>(null);

  // Carrega e assina mensagens em tempo real
  useEffect(() => {
    initialLoadedRef.current = false;
    lastSeenMsgIdRef.current = null;
    const unsubscribe = ChatService.subscribeToMessages(chatId, (loaded) => {
      const latest = loaded[loaded.length - 1];
      if (initialLoadedRef.current && latest && latest.id !== lastSeenMsgIdRef.current) {
        if (latest.senderId !== effectiveUserId) {
          SoundService.play('chat_receive');
        }
      }
      if (latest) {
        lastSeenMsgIdRef.current = latest.id;
      }
      initialLoadedRef.current = true;
      setMessages([...loaded]);
    });

    return () => {
      if (unsubscribe) unsubscribe();
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
          mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
        } catch (_) {}
      }
    };
  }, [chatId]);

  // Auto-scroll imediato sempre que novas mensagens chegarem/forem enviadas
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Rola para a mensagem citada
  const scrollToMessage = (msgId: string) => {
    const el = document.getElementById(`chat-msg-${msgId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-yellow-400');
      setTimeout(() => {
        el.classList.remove('ring-2', 'ring-yellow-400');
      }, 1500);
    }
  };

  // Gerenciamento de Wallpaper
  const handleSelectWallpaper = (id: string) => {
    setWallpaperId(id);
    localStorage.setItem('urb_chat_wallpaper_id', id);
  };

  const handleSaveCustomWallpaper = (dataUrl: string) => {
    setCustomWallpaperUrl(dataUrl);
    setWallpaperId('custom');
    try {
      localStorage.setItem('urb_chat_custom_wallpaper', dataUrl);
      localStorage.setItem('urb_chat_wallpaper_id', 'custom');
    } catch (e) {
      console.warn('Limite de armazenamento local atingido para imagem customizada:', e);
    }
  };

  const handleRemoveCustomWallpaper = () => {
    setCustomWallpaperUrl('');
    setWallpaperId('graphite-mesh');
    localStorage.removeItem('urb_chat_custom_wallpaper');
    localStorage.setItem('urb_chat_wallpaper_id', 'graphite-mesh');
  };

  const handleChangeOverlayOpacity = (opacity: number) => {
    setOverlayOpacity(opacity);
    localStorage.setItem('urb_chat_wallpaper_opacity', opacity.toString());
  };

  // Envia mensagem de texto
  const handleSendTextMessage = async () => {
    const textToSend = inputText.trim();
    if (!textToSend) return;

    setInputText('');
    const currentReply = replyingTo;
    setReplyingTo(null);
    setShowEmojiPicker(false);

    try {
      SoundService.play('chat_send');
      await ChatService.sendMessage(
        chatId,
        effectiveUserId,
        myName,
        {
          text: textToSend,
          type: 'TEXT',
          replyTo: currentReply,
        }
      );
    } catch (e) {
      SoundService.play('ui_error');
      console.error('Erro ao enviar mensagem:', e);
    }
  };

  // Gravação de Áudio
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Permissão de microfone não concedida ou não suportada:', err);
      alert('Não foi possível acessar o microfone. Por favor, libere a permissão de áudio no seu navegador.');
    }
  };

  const cancelRecording = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    audioChunksRef.current = [];
  };

  const stopAndSendRecording = () => {
    if (!mediaRecorderRef.current || !isRecording) return;

    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    const duration = recordingSeconds;

    mediaRecorderRef.current.onstop = async () => {
      const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
      mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());

      // Converte para dataUrl para reprodução local confiável
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64data = reader.result as string;
        try {
          SoundService.play('chat_send');
          await ChatService.sendMessage(
            chatId,
            effectiveUserId,
            myName,
            {
              text: '🎤 Mensagem de voz',
              type: 'AUDIO',
              audioUrl: base64data,
              audioDuration: duration,
              replyTo: replyingTo,
            }
          );
        } catch (e) {
          SoundService.play('ui_error');
          console.error('Erro ao salvar áudio:', e);
        }
      };
      reader.readAsDataURL(audioBlob);

      setIsRecording(false);
      setRecordingSeconds(0);
      setReplyingTo(null);
    };

    mediaRecorderRef.current.stop();
  };

  // Reprodução de áudio
  const togglePlayAudio = (msgId: string, audioUrl?: string) => {
    if (!audioUrl) return;

    if (playingAudioId === msgId) {
      if (audioElementRef.current) {
        audioElementRef.current.pause();
      }
      setPlayingAudioId(null);
      return;
    }

    if (audioElementRef.current) {
      audioElementRef.current.pause();
    }

    const audio = new Audio(audioUrl);
    audio.playbackRate = playbackSpeed;
    audioElementRef.current = audio;
    setPlayingAudioId(msgId);

    audio.ontimeupdate = () => {
      if (audio.duration) {
        const prog = (audio.currentTime / audio.duration) * 100;
        setAudioPlaybackProgress((prev) => ({ ...prev, [msgId]: prog }));
      }
    };

    audio.onended = () => {
      setPlayingAudioId(null);
      setAudioPlaybackProgress((prev) => ({ ...prev, [msgId]: 0 }));
    };

    audio.play().catch((e) => {
      console.warn('Erro ao reproduzir áudio:', e);
      setPlayingAudioId(null);
    });
  };

  const cycleSpeed = () => {
    const nextSpeed: 1 | 1.5 | 2 = playbackSpeed === 1 ? 1.5 : playbackSpeed === 1.5 ? 2 : 1;
    setPlaybackSpeed(nextSpeed);
    if (audioElementRef.current) {
      audioElementRef.current.playbackRate = nextSpeed;
    }
  };

  // Ações de mensagem
  const handleCopyMessage = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2000);
    setActiveMessageMenuId(null);
  };

  const handleStartReply = (msg: ChatMessage) => {
    const isMe = msg.senderId === effectiveUserId;
    setReplyingTo({
      id: msg.id,
      senderId: msg.senderId,
      senderName: isMe ? 'Você' : participant.name || participant.nickname,
      text: msg.text,
      type: msg.type,
    });
    setActiveMessageMenuId(null);
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    setActiveMessageMenuId(null);
    await ChatService.toggleReaction(chatId, messageId, effectiveUserId, emoji);
  };

  const handleDeleteMessage = async (messageId: string) => {
    setActiveMessageMenuId(null);
    await ChatService.deleteMessage(chatId, messageId);
  };

  const formatAudioTime = (sec: number = 0) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Calcula estilo de fundo
  const activePreset = CHAT_WALLPAPER_PRESETS.find((p) => p.id === wallpaperId) || CHAT_WALLPAPER_PRESETS[0];
  const containerStyle: React.CSSProperties = wallpaperId === 'custom' && customWallpaperUrl
    ? {
        backgroundImage: `url(${customWallpaperUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundColor: '#13161c',
      }
    : activePreset.style;

  return (
    <div className="fixed inset-0 z-[110] bg-[#13161c] flex flex-col font-sans select-none overflow-hidden">
      {/* TOAST COPIADO */}
      {copiedToast && (
        <div className="absolute top-18 left-1/2 -translate-x-1/2 z-[140] bg-yellow-400 text-black text-xs font-black px-4 py-2 rounded-full shadow-lg shadow-yellow-400/20 flex items-center gap-1.5 animate-in fade-in zoom-in duration-150">
          <Check className="w-3.5 h-3.5 stroke-[3]" />
          <span>Mensagem copiada para a área de transferência!</span>
        </div>
      )}

      {/* HEADER GRAFITE COM DESTAQUES EM AMARELO */}
      <div className="flex items-center justify-between px-3 py-2.5 bg-[#181c25] border-b border-[#242b38] shadow-md z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button 
            type="button"
            onClick={onBack} 
            className="p-1.5 -ml-1 text-slate-400 hover:text-yellow-400 rounded-full hover:bg-white/5 active:scale-90 transition-all cursor-pointer"
            title="Voltar"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div 
            className="flex items-center gap-2.5 cursor-pointer group min-w-0"
            onClick={() => onOpenProfile(participant)}
          >
            <div className="relative flex-shrink-0">
              <img 
                src={participant.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${participant.name}`} 
                alt={participant.name}
                className="w-10 h-10 rounded-full border border-slate-700 object-cover bg-[#0f1217]" 
              />
              <div 
                className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#181c25] ${
                  participant.status === 'ONLINE' ? 'bg-yellow-400 shadow-[0_0_8px_#fce803]' : 'bg-slate-500'
                }`} 
              />
            </div>

            <div className="min-w-0">
              <div className="font-bold text-sm text-slate-100 group-hover:text-yellow-400 transition-colors truncate">
                {participant.name}
              </div>
              <div className="text-[11px] text-yellow-400 font-bold leading-none flex items-center gap-1">
                {participant.status === 'ONLINE' ? 'online' : 'visto recentemente'}
              </div>
            </div>
          </div>
        </div>

        {/* BOTÕES DO HEADER: PALETA DE FUNDO E MENU */}
        <div className="flex items-center gap-1 text-slate-400 relative">
          <button 
            type="button"
            onClick={() => setIsWallpaperModalOpen(true)}
            className="p-2 text-slate-300 hover:text-yellow-400 rounded-full hover:bg-white/5 transition-colors cursor-pointer flex items-center gap-1.5"
            title="Mudar plano de fundo das mensagens"
          >
            <Palette className="w-5 h-5 text-yellow-400" />
            <span className="hidden sm:inline text-xs font-bold text-slate-200">Plano de Fundo</span>
          </button>

          <button 
            type="button"
            onClick={() => setShowMoreMenu((prev) => !prev)}
            className="p-2 hover:text-white rounded-full hover:bg-white/5 transition-colors cursor-pointer"
            title="Mais opções"
          >
            <MoreVertical className="w-5 h-5" />
          </button>

          {/* MENU SUSPENSO */}
          {showMoreMenu && (
            <div 
              className="absolute right-0 top-11 z-50 w-52 bg-[#181c25] border border-[#2d3648] rounded-2xl p-1.5 shadow-2xl animate-in fade-in zoom-in-95 duration-100"
              onClick={() => setShowMoreMenu(false)}
            >
              <button
                type="button"
                onClick={() => {
                  setIsWallpaperModalOpen(true);
                  setShowMoreMenu(false);
                }}
                className="w-full px-3 py-2 text-left text-xs font-bold text-slate-200 hover:text-yellow-400 hover:bg-white/5 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
              >
                <Palette className="w-4 h-4 text-yellow-400" />
                <span>Mudar Plano de Fundo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenProfile(participant);
                  setShowMoreMenu(false);
                }}
                className="w-full px-3 py-2 text-left text-xs font-bold text-slate-200 hover:text-yellow-400 hover:bg-white/5 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
              >
                <User className="w-4 h-4 text-slate-400" />
                <span>Ver Perfil</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirm('Deseja limpar as mensagens salvas localmente deste chat?')) {
                    ChatService.clearLocalChat(chatId);
                    setMessages([]);
                  }
                  setShowMoreMenu(false);
                }}
                className="w-full px-3 py-2 text-left text-xs font-bold text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Limpar Histórico Local</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* CHAT MESSAGES CANVAS COM PLANO DE FUNDO CONFIGURÁVEL */}
      <div 
        className="flex-1 overflow-y-auto p-4 space-y-3 relative"
        style={containerStyle}
        onClick={() => {
          setActiveMessageMenuId(null);
          setShowEmojiPicker(false);
          setShowMoreMenu(false);
        }}
      >
        {/* Camada de escurecimento sobre foto personalizada */}
        {wallpaperId === 'custom' && customWallpaperUrl && (
          <div 
            className="absolute inset-0 bg-[#0e1116] pointer-events-none"
            style={{ opacity: overlayOpacity / 100 }}
          />
        )}

        {/* BANNER DE PRIVACIDADE GRAFITE & AMARELO */}
        <div className="flex justify-center my-2 relative z-10">
          <div className="bg-[#181c25]/90 border border-yellow-400/20 text-yellow-300 text-[11px] px-3.5 py-1.5 rounded-xl shadow-md max-w-xs text-center flex items-center gap-1.5 leading-tight backdrop-blur-xs">
            <span>🔒</span>
            <span>Mensagens protegidas pelo Urbanozeiro. Toque para responder ou reagir.</span>
          </div>
        </div>

        {messages.length === 0 && (
          <div className="text-center py-16 text-slate-400 text-xs relative z-10">
            <div className="w-12 h-12 rounded-full bg-[#181c25] border border-white/5 flex items-center justify-center mx-auto mb-2 text-yellow-400 shadow-lg">
              <Smile className="w-6 h-6" />
            </div>
            Diga olá para <span className="text-white font-bold">{participant.name}</span> e combinem uma patinada!
          </div>
        )}

        {messages.map((msg) => {
          const isMe = msg.senderId === effectiveUserId;
          const isDeleted = !!msg.deleted;
          const hasReactions = msg.reactions && Object.keys(msg.reactions).length > 0;
          const isPlayingThisAudio = playingAudioId === msg.id;
          const audioProgress = audioPlaybackProgress[msg.id] || 0;

          // Agrupa contagem de reações
          const reactionCounts: Record<string, number> = {};
          if (msg.reactions) {
            Object.values(msg.reactions).forEach((em) => {
              reactionCounts[em] = (reactionCounts[em] || 0) + 1;
            });
          }

          return (
            <div 
              key={msg.id} 
              id={`chat-msg-${msg.id}`}
              className={`flex flex-col relative group transition-all z-10 ${isMe ? 'items-end' : 'items-start'}`}
            >
              {/* BARRA FLUTUANTE DE REAÇÕES */}
              {activeMessageMenuId === msg.id && (
                <div 
                  className={`absolute -top-10 z-40 bg-[#1e2330] border border-yellow-400/30 rounded-full p-1.5 shadow-2xl flex items-center gap-1 animate-in fade-in zoom-in-90 duration-100 ${
                    isMe ? 'right-0' : 'left-0'
                  }`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {REACTION_BAR_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleToggleReaction(msg.id, emoji)}
                      className="w-7 h-7 flex items-center justify-center hover:scale-130 active:scale-95 transition-transform text-base cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                  <div className="w-[1px] h-4 bg-white/20 mx-1" />
                  <button
                    type="button"
                    onClick={() => handleStartReply(msg)}
                    className="p-1 text-slate-300 hover:text-yellow-400 rounded-full hover:bg-white/10"
                    title="Responder"
                  >
                    <Reply className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyMessage(msg.text)}
                    className="p-1 text-slate-300 hover:text-yellow-400 rounded-full hover:bg-white/10"
                    title="Copiar texto"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  {isMe && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMessage(msg.id)}
                      className="p-1 text-rose-400 hover:text-rose-300 rounded-full hover:bg-rose-500/20"
                      title="Apagar mensagem"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {/* BALÃO DA MENSAGEM */}
              <div 
                className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2 text-sm shadow-lg relative cursor-pointer select-text transition-all ${
                  isMe 
                    ? 'bg-[#232936] text-slate-100 border border-yellow-400/40 rounded-tr-xs shadow-[0_2px_8px_rgba(0,0,0,0.3)]' 
                    : 'bg-[#181d26] text-slate-100 border border-white/10 rounded-tl-xs shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveMessageMenuId(activeMessageMenuId === msg.id ? null : msg.id);
                }}
              >
                {/* MENSAGEM RESPONDIDA (QUOTE / REPLY) */}
                {msg.replyTo && (
                  <div 
                    onClick={(e) => {
                      e.stopPropagation();
                      scrollToMessage(msg.replyTo!.id);
                    }}
                    className={`mb-1.5 p-2 rounded-xl text-xs border-l-4 cursor-pointer transition-opacity hover:opacity-90 ${
                      isMe 
                        ? 'bg-[#1a202c] border-yellow-400 text-slate-200' 
                        : 'bg-[#12151c] border-slate-500 text-slate-200'
                    }`}
                  >
                    <div className="font-bold text-yellow-300 text-[11px] mb-0.5">
                      {msg.replyTo.senderName}
                    </div>
                    <div className="truncate text-slate-300 text-[11px]">
                      {msg.replyTo.type === 'AUDIO' ? '🎤 Mensagem de voz' : msg.replyTo.text}
                    </div>
                  </div>
                )}

                {/* CORPO DA MENSAGEM */}
                {isDeleted ? (
                  <div className="italic text-slate-400 flex items-center gap-1.5 text-xs">
                    <X className="w-3.5 h-3.5" />
                    <span>{msg.text}</span>
                  </div>
                ) : msg.type === 'AUDIO' ? (
                  /* REPRODUTOR DE NOTA DE VOZ COM VISUAL GRAFITE & AMARELO */
                  <div className="py-1 min-w-[200px] sm:min-w-[240px]">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePlayAudio(msg.id, msg.audioUrl);
                        }}
                        className="w-10 h-10 rounded-full flex items-center justify-center transition-transform active:scale-95 shadow-md flex-shrink-0 cursor-pointer bg-yellow-400 text-black hover:bg-yellow-300"
                      >
                        {isPlayingThisAudio ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        )}
                      </button>

                      <div className="flex-1">
                        {/* BARRA DE ONDA SONORA VISUAL */}
                        <div className="h-4 flex items-center gap-1 relative overflow-hidden">
                          {[30, 50, 80, 40, 100, 60, 40, 90, 70, 50, 85, 45, 60, 30].map((h, idx) => (
                            <div
                              key={idx}
                              className={`w-1 rounded-full transition-all ${
                                (idx / 14) * 100 <= audioProgress
                                  ? 'bg-yellow-400'
                                  : 'bg-white/20'
                              }`}
                              style={{ height: `${h}%` }}
                            />
                          ))}
                        </div>

                        <div className="flex justify-between items-center text-[10px] text-slate-400 font-mono-stat mt-1">
                          <span>{formatAudioTime(msg.audioDuration || 0)}</span>
                          {isPlayingThisAudio && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                cycleSpeed();
                              }}
                              className="px-1.5 py-0.5 rounded bg-white/10 text-yellow-300 font-bold hover:bg-white/20"
                            >
                              {playbackSpeed}x
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* TEXTO NORMAL */
                  <div className="whitespace-pre-wrap break-words leading-relaxed text-[13.5px]">
                    {msg.text}
                  </div>
                )}

                {/* RODAPÉ DO BALÃO: HORA E DUPLO CHECK DE ENTREGA */}
                <div className="flex items-center justify-end gap-1 mt-0.5 text-[10px] text-slate-400 select-none">
                  <span>
                    {msg.createdAt
                      ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : ''}
                  </span>
                  {isMe && (
                    <span className="text-yellow-400 ml-0.5">
                      <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" />
                    </span>
                  )}
                </div>

                {/* REAÇÕES ADICIONADAS NO BALÃO */}
                {hasReactions && (
                  <div className={`absolute -bottom-3 flex items-center gap-1 ${isMe ? 'right-2' : 'left-2'}`}>
                    <div 
                      className="bg-[#181d26] border border-yellow-400/30 rounded-full px-2 py-0.5 shadow-lg flex items-center gap-1 hover:scale-110 active:scale-95 transition-transform cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        const myReaction = msg.reactions?.[effectiveUserId];
                        if (myReaction) {
                          handleToggleReaction(msg.id, myReaction);
                        } else {
                          handleToggleReaction(msg.id, '❤️');
                        }
                      }}
                    >
                      {Object.entries(reactionCounts).map(([emoji, count]) => (
                        <span key={emoji} className="text-xs flex items-center">
                          <span>{emoji}</span>
                          {count > 1 && <span className="text-[10px] font-bold text-yellow-400 ml-0.5">{count}</span>}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* PAINEL DE RESPOSTA ATIVA (RESPONDENDO A...) */}
      {replyingTo && (
        <div className="px-4 py-2 bg-[#181c25] border-t border-[#242b38] flex items-center justify-between z-20 animate-in slide-in-from-bottom-2 duration-150">
          <div className="border-l-4 border-yellow-400 pl-3 min-w-0">
            <div className="text-xs font-bold text-yellow-400">
              Respondendo a {replyingTo.senderName}
            </div>
            <div className="text-xs text-slate-300 truncate max-w-md">
              {replyingTo.type === 'AUDIO' ? '🎤 Mensagem de voz' : replyingTo.text}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-white/10 cursor-pointer"
            title="Cancelar resposta"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* QUICK EMOJI PICKER POPUP */}
      {showEmojiPicker && (
        <div className="p-3 bg-[#181c25] border-t border-[#242b38] z-20 flex flex-wrap gap-2 justify-center max-w-lg mx-auto animate-in slide-in-from-bottom-2 duration-150">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                setInputText((prev) => prev + emoji);
              }}
              className="w-9 h-9 rounded-xl hover:bg-white/10 text-xl flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* BARRA DE ENTRADA GRAFITE & AMARELO */}
      <div className="p-2.5 bg-[#181c25] border-t border-[#242b38] z-20">
        <div className="flex items-center gap-2 max-w-3xl mx-auto">
          {isRecording ? (
            /* INTERFACE DE GRAVAÇÃO DE ÁUDIO ATIVA */
            <div className="flex-1 flex items-center justify-between bg-[#12151c] rounded-full px-4 py-2 border border-yellow-400/50 animate-pulse">
              <div className="flex items-center gap-2 text-yellow-400">
                <div className="w-3 h-3 rounded-full bg-yellow-400 animate-ping" />
                <span className="font-mono-stat font-bold text-sm text-yellow-300">
                  {formatAudioTime(recordingSeconds)}
                </span>
                <span className="text-xs text-slate-400 ml-1">Gravando áudio...</span>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={cancelRecording}
                  className="p-1.5 text-rose-400 hover:text-rose-300 hover:bg-rose-500/20 rounded-full transition-colors cursor-pointer"
                  title="Cancelar gravação"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={stopAndSendRecording}
                  className="w-8 h-8 rounded-full bg-yellow-400 text-black flex items-center justify-center hover:bg-yellow-300 transition-colors cursor-pointer shadow-md"
                  title="Enviar áudio"
                >
                  <Send className="w-4 h-4 ml-0.5" />
                </button>
              </div>
            </div>
          ) : (
            /* ENTRADA DE TEXTO NORMAL */
            <>
              <div className="flex-1 flex items-center bg-[#222734] rounded-full px-3 py-1.5 border border-white/5 focus-within:border-yellow-400/60 transition-colors shadow-inner">
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((prev) => !prev)}
                  className={`p-1 text-slate-400 hover:text-yellow-400 rounded-full transition-colors cursor-pointer ${
                    showEmojiPicker ? 'text-yellow-400' : ''
                  }`}
                  title="Emojis"
                >
                  <Smile className="w-5 h-5" />
                </button>

                <input
                  type="text"
                  value={inputText}
                  onFocus={() => setShowEmojiPicker(false)}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSendTextMessage();
                    }
                  }}
                  placeholder="Mensagem"
                  className="flex-1 bg-transparent border-none text-slate-100 px-3 text-sm focus:outline-none placeholder-slate-400"
                />
              </div>

              {inputText.trim().length > 0 ? (
                <button
                  type="button"
                  onClick={handleSendTextMessage}
                  className="w-11 h-11 rounded-full bg-yellow-400 text-black flex items-center justify-center hover:bg-yellow-300 active:scale-95 transition-all cursor-pointer shadow-[0_0_12px_rgba(252,232,3,0.35)] flex-shrink-0"
                  title="Enviar mensagem"
                >
                  <Send className="w-5 h-5 ml-0.5 text-black" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  className="w-11 h-11 rounded-full bg-yellow-400 text-black flex items-center justify-center hover:bg-yellow-300 active:scale-95 transition-all cursor-pointer shadow-[0_0_12px_rgba(252,232,3,0.35)] flex-shrink-0"
                  title="Gravar áudio"
                >
                  <Mic className="w-5 h-5 text-black" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* MODAL DE ESCOLHA DO PLANO DE FUNDO */}
      <ChatWallpaperModal
        isOpen={isWallpaperModalOpen}
        onClose={() => setIsWallpaperModalOpen(false)}
        currentWallpaperId={wallpaperId}
        customWallpaperUrl={customWallpaperUrl}
        overlayOpacity={overlayOpacity}
        onSelectWallpaper={handleSelectWallpaper}
        onSaveCustomWallpaper={handleSaveCustomWallpaper}
        onRemoveCustomWallpaper={handleRemoveCustomWallpaper}
        onChangeOverlayOpacity={handleChangeOverlayOpacity}
      />
    </div>
  );
};
