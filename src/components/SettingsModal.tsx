import React, { useState, useRef, useEffect } from 'react';
import { auth } from '../lib/firebase';
import { SoundService } from '../services/soundService';
import {
  X,
  Settings,
  User,
  Shield,
  Bell,
  Gamepad2,
  MapPin,
  Palette,
  Volume2,
  Lock,
  Info,
  Check,
  ChevronRight,
  Sun,
  Moon,
  Sparkles,
  Smartphone,
  Eye,
  EyeOff,
  AlertTriangle,
  HelpCircle,
  ExternalLink,
  Vibrate,
  Sliders,
  LogOut,
  Flame,
  Radio,
  Camera,
  Upload,
  RotateCcw,
  Edit3,
} from 'lucide-react';
import {
  AppThemeSetting,
  ChallengePermission,
  MapThemeSetting,
  PlayerSettings,
  SettingsCategory,
  UserProfile,
} from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogout: () => void;
  onDeleteAccount?: () => Promise<void>;
  onWipeLocalData?: () => Promise<void>;
  user: UserProfile;
  settings: PlayerSettings;
  onUpdateSettings: (newSettings: PlayerSettings) => void;
  blockedPlayersCount?: number;
  onOpenReportModal?: () => void;
  onOpenSocialHubBlocked?: () => void;
  onOpenHelpSupport?: () => void;
  onUpdateUser?: (updatedUser: Partial<UserProfile>) => void;
  onOpenBetaDiagnostics?: () => void;
  initialEditingProfile?: boolean;
}

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=300&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=300&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=300&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=300&auto=format&fit=crop&q=80',
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  onLogout,
  onDeleteAccount,
  onWipeLocalData,
  user,
  settings,
  onUpdateSettings,
  blockedPlayersCount = 0,
  onOpenReportModal,
  onOpenSocialHubBlocked,
  onOpenHelpSupport,
  onUpdateUser,
  onOpenBetaDiagnostics,
  initialEditingProfile = false,
}) => {
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('CONTA');
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Obtém o e-mail real cadastrado na conta (via Firebase Auth, perfil do usuário, sessão local ou configurações)
  const registeredEmail = (() => {
    if (user.email) return user.email;
    if (auth.currentUser?.email) return auth.currentUser.email;
    try {
      const savedAuth = localStorage.getItem('urbanozeiro_auth_token');
      if (savedAuth) {
        const parsed = JSON.parse(savedAuth);
        if (parsed.email) return parsed.email;
      }
    } catch (e) {}
    if (settings.account.email) {
      return settings.account.email;
    }
    return 'Não informado';
  })();

  // States for profile editing
  const [isEditingProfile, setIsEditingProfile] = useState(initialEditingProfile);
  const [editName, setEditName] = useState(user.name);
  const [editNickname, setEditNickname] = useState(user.nickname);
  const [editBio, setEditBio] = useState(user.bio || '');
  const [editAvatar, setEditAvatar] = useState(user.avatar);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [editPhone, setEditPhone] = useState(settings.account.phone);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  const startEditingProfile = () => {
    setEditName(user.name);
    setEditNickname(user.nickname);
    setEditBio(user.bio || '');
    setEditAvatar(user.avatar);
    setAvatarPreview(null);
    setEditPhone(settings.account.phone);
    setIsEditingProfile(true);
  };

  useEffect(() => {
    // Sincroniza os estados de edição estritamente quando o modal se abre,
    // evitando que atualizações periódicas de telemetria/GPS do objeto 'user' apaguem o que está sendo digitado!
    if (isOpen && !wasOpenRef.current) {
      setEditName(user.name);
      setEditNickname(user.nickname);
      setEditBio(user.bio || '');
      setEditAvatar(user.avatar);
      setAvatarPreview(null);
      setEditPhone(settings.account.phone);

      if (initialEditingProfile) {
        setIsEditingProfile(true);
        setActiveCategory('CONTA');
      } else {
        setIsEditingProfile(false);
      }
    } else if (!isOpen && wasOpenRef.current) {
      setIsEditingProfile(false);
      setAvatarPreview(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialEditingProfile]);

  if (!isOpen) return null;

  const triggerFeedback = (msg: string) => {
    setSaveToast(msg);
    setTimeout(() => setSaveToast(null), 2800);
  };

  const processImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      triggerFeedback('⚠️ Por favor selecione um arquivo de imagem válido (JPG, PNG, WebP).');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      triggerFeedback('⚠️ A imagem é muito pesada (máximo 15MB).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (!result) return;

      const img = new Image();
      img.onload = () => {
        // Redimensiona para max 512x512 para performance e leveza
        const canvas = document.createElement('canvas');
        const MAX_DIM = 512;
        let w = img.width;
        let h = img.height;

        if (w > h) {
          if (w > MAX_DIM) {
            h = Math.round((h * MAX_DIM) / w);
            w = MAX_DIM;
          }
        } else {
          if (h > MAX_DIM) {
            w = Math.round((w * MAX_DIM) / h);
            h = MAX_DIM;
          }
        }

        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL('image/jpeg', 0.88);
          setEditAvatar(compressed);
          setAvatarPreview(compressed);
          triggerFeedback('📸 Foto do aparelho carregada com sucesso!');
        } else {
          setEditAvatar(result);
          setAvatarPreview(result);
          triggerFeedback('📸 Foto carregada com sucesso!');
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processImageFile(file);
    }
    if (e.target) {
      e.target.value = '';
    }
  };

  // Helper de atualização imutável
  const updateSetting = <K extends keyof PlayerSettings>(
    category: K,
    key: keyof PlayerSettings[K],
    value: any,
    feedbackText?: string
  ) => {
    const updated: PlayerSettings = {
      ...settings,
      [category]: {
        ...settings[category],
        [key]: value,
      },
    };
    onUpdateSettings(updated);
    if (feedbackText) {
      triggerFeedback(feedbackText);
    }
  };

  const categoriesConfig: {
    id: SettingsCategory;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'CONTA', label: 'Conta', icon: User },
    { id: 'PRIVACIDADE', label: 'Privacidade', icon: Eye },
    { id: 'NOTIFICACOES', label: 'Notificações', icon: Bell },
    { id: 'JOGO', label: 'Jogo', icon: Gamepad2 },
    { id: 'MAPA', label: 'Mapa', icon: MapPin },
    { id: 'APARENCIA', label: 'Aparência', icon: Palette },
    { id: 'SOM_E_VIBRACAO', label: 'Som & Vibração', icon: Volume2 },
    { id: 'SEGURANCA', label: 'Segurança', icon: Lock },
    { id: 'SOBRE', label: 'Sobre', icon: Info },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        id="settings-modal"
        className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-3xl bg-[#000000] border-2 border-yellow-500/40 shadow-[0_15px_60px_rgba(252,232,3,0.25)] overflow-hidden text-white font-sans relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Glow Superior */}
        <div className="absolute -top-12 inset-x-0 h-24 bg-gradient-to-b from-yellow-500/20 to-transparent blur-xl pointer-events-none" />

        {/* HEADER */}
        <div className="p-4 bg-gradient-to-b from-[#101824] to-[#0a0f16] border-b border-white/10 relative z-10 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-yellow-400/20 border border-yellow-400/40 text-yellow-400">
                <Settings className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div>
                <h2 className="text-base font-black uppercase tracking-tight font-display text-white flex items-center gap-1.5">
                  CONFIGURAÇÕES
                  <span className="px-1.5 py-0.2 rounded-md bg-yellow-400/20 text-yellow-300 border border-yellow-400/30 text-[9px] font-mono-stat font-black">
                    PREFERÊNCIAS
                  </span>
                </h2>
                <p className="text-[10px] text-slate-400 font-mono-stat">
                  Controle sua experiência, privacidade e mapa
                </p>
              </div>
            </div>

            <button
              type="button"
              id="btn-close-settings-modal"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Fechar Configurações"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* BARRA DE CATEGORIAS (Scroll Horizontal) */}
          <div className="flex items-center gap-1.5 mt-3 overflow-x-auto pb-1 scrollbar-none font-mono-stat text-[10px]">
            {categoriesConfig.map((cat) => {
              const Icon = cat.icon;
              const isActive = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  id={`tab-settings-${cat.id.toLowerCase()}`}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-yellow-400 text-black shadow-[0_0_10px_rgba(252,232,3,0.4)]'
                      : 'bg-[#121a24] text-slate-400 hover:text-white border border-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TOAST DE FEEDBACK DE SALVAMENTO */}
        {saveToast && (
          <div className="px-4 py-1.5 bg-yellow-500/20 border-b border-yellow-500/30 text-yellow-300 text-[10px] font-bold font-mono-stat flex items-center justify-center gap-1.5 animate-in fade-in">
            <Check className="w-3.5 h-3.5 text-yellow-400" />
            <span>{saveToast}</span>
          </div>
        )}

        {/* CORPO DE OPÇÕES DA CATEGORIA ATIVA */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* ==========================================
              1. CONTA
             ========================================== */}
          {activeCategory === 'CONTA' && (
            <div className="space-y-4 animate-in fade-in">
              {/* Input Invisível para Upload de Foto do Aparelho */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileInputChange}
              />

              {/* Card de Identidade do Skater */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-[#121c2a] to-[#0c1420] border border-white/10 shadow-lg relative overflow-hidden">
                <div className="flex items-center gap-3.5">
                  <div
                    className="relative group cursor-pointer shrink-0"
                    onClick={() => {
                      if (!isEditingProfile) {
                        startEditingProfile();
                      } else {
                        fileInputRef.current?.click();
                      }
                    }}
                    title="Clique para alterar a foto de perfil"
                  >
                    <img
                      src={isEditingProfile ? editAvatar : user.avatar}
                      alt={user.nickname}
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-yellow-400 shadow-md"
                    />
                    <div className="absolute inset-0 bg-black/60 rounded-2xl opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center transition-opacity text-yellow-400 text-[9px] font-bold font-mono-stat">
                      <Camera className="w-5 h-5 mb-0.5" />
                      <span>{isEditingProfile ? 'Trocar' : 'Editar'}</span>
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm sm:text-base font-black text-white truncate font-display">
                        {isEditingProfile ? (editNickname || user.nickname) : user.nickname}
                      </h3>
                      <span className="px-1.5 py-0.2 rounded bg-yellow-400 text-black text-[9px] font-black font-mono-stat">
                        L{user.level}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 font-mono-stat truncate">
                      {isEditingProfile ? (editName || user.name) : user.name}
                    </p>
                    <p className="text-[10px] text-yellow-400 font-mono-stat mt-0.5">
                      Clã: {user.crew || 'Sem Clã'} • {user.tag || '#042'}
                    </p>
                  </div>
                </div>

                {/* Exibição da Bio no Card */}
                {(isEditingProfile ? editBio : user.bio) && (
                  <div className="mt-3 pt-2.5 border-t border-white/10 text-xs text-slate-300 italic font-medium leading-relaxed">
                    "{isEditingProfile ? editBio : user.bio}"
                  </div>
                )}
              </div>

              {/* Informações Básicas da Conta / Edição de Perfil */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-yellow-400" />
                    {isEditingProfile ? 'EDITAR INFORMAÇÕES DO PERFIL' : 'DADOS DO CADASTRO'}
                  </h4>
                  {isEditingProfile && (
                    <span className="text-[10px] font-mono-stat text-yellow-400 font-bold">
                      MODO EDIÇÃO
                    </span>
                  )}
                </div>

                {isEditingProfile ? (
                  <div className="space-y-4 text-xs font-mono-stat">
                    {/* Seção 1: Alterar Foto de Perfil & Upload do Aparelho */}
                    <div className="p-3.5 rounded-xl bg-black/60 border border-white/10 space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-slate-200 font-bold uppercase text-[11px] flex items-center gap-1.5">
                          <Camera className="w-3.5 h-3.5 text-yellow-400" />
                          Foto do Perfil
                        </label>
                        {editAvatar !== user.avatar && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditAvatar(user.avatar);
                              setAvatarPreview(null);
                              triggerFeedback('Foto original restaurada.');
                            }}
                            className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 font-mono-stat cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restaurar original
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-3.5">
                        <div className="relative shrink-0">
                          <img
                            src={editAvatar}
                            alt="Prévia do Avatar"
                            className="w-16 h-16 rounded-2xl object-cover border-2 border-yellow-400 shadow-[0_0_15px_rgba(252,232,3,0.3)] bg-neutral-900"
                          />
                          {avatarPreview && (
                            <span className="absolute -top-1.5 -right-1.5 px-1 py-0.2 bg-emerald-500 text-black text-[8px] font-black rounded-full uppercase">
                              Novo
                            </span>
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-1.5">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-yellow-400 to-amber-400 hover:from-yellow-300 hover:to-amber-300 text-black font-black uppercase text-[11px] tracking-wider flex items-center justify-center gap-2 shadow-md transition-transform active:scale-95 cursor-pointer"
                          >
                            <Upload className="w-4 h-4 stroke-[2.5]" />
                            <span>Escolher do Próprio Aparelho</span>
                          </button>
                          <p className="text-[10px] text-slate-400 leading-tight">
                            Selecione uma foto da sua galeria ou tire uma nova (JPG, PNG, WebP).
                          </p>
                        </div>
                      </div>

                      {/* Avatares Rápidos Alternativos */}
                      <div className="pt-2 border-t border-white/5">
                        <span className="text-[10px] text-slate-400 block mb-1.5 uppercase font-mono-stat">
                          Ou escolha um avatar temático:
                        </span>
                        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                          {PRESET_AVATARS.map((presetUrl, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setEditAvatar(presetUrl);
                                setAvatarPreview(null);
                                triggerFeedback('Avatar selecionado!');
                              }}
                              className={`relative shrink-0 rounded-xl overflow-hidden p-0.5 transition-all cursor-pointer ${
                                editAvatar === presetUrl
                                  ? 'border-2 border-yellow-400 scale-105 shadow-[0_0_10px_rgba(252,232,3,0.5)]'
                                  : 'border border-white/10 hover:border-white/40 opacity-70 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={presetUrl}
                                alt={`Preset ${idx + 1}`}
                                className="w-10 h-10 rounded-lg object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Seção 2: Dados Pessoais e Bio */}
                    <div className="space-y-3">
                      <div>
                        <label className="text-slate-400 mb-1 block">Nome Completo</label>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Seu nome"
                          className="w-full bg-black border border-white/10 rounded-xl p-2.5 text-white focus:border-yellow-400 outline-none transition-colors"
                        />
                      </div>

                      <div>
                        <label className="text-slate-400 mb-1 block">Nome de Usuário (Apelido)</label>
                        <input
                          type="text"
                          value={editNickname}
                          onChange={(e) => setEditNickname(e.target.value)}
                          placeholder="Ex: BladeRunner"
                          className="w-full bg-black border border-white/10 rounded-xl p-2.5 text-white focus:border-yellow-400 outline-none transition-colors"
                        />
                      </div>

                      {/* Bio do Patinador */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-slate-400">Bio / Descrição do Perfil</label>
                          <span
                            className={`text-[10px] font-mono-stat ${
                              editBio.length >= 150 ? 'text-amber-400 font-bold' : 'text-slate-500'
                            }`}
                          >
                            {editBio.length}/160
                          </span>
                        </div>
                        <textarea
                          value={editBio}
                          onChange={(e) => setEditBio(e.target.value)}
                          maxLength={160}
                          rows={3}
                          placeholder="Conte sobre seu estilo de patinação, manobras favoritas, frequências de rolê ou lema..."
                          className="w-full bg-black border border-white/10 rounded-xl p-2.5 text-white focus:border-yellow-400 outline-none transition-colors resize-none leading-relaxed"
                        />
                        <p className="text-[10px] text-slate-500 mt-0.5 font-sans">
                          Sua bio será exibida no seu perfil e para outros patinadores na comunidade.
                        </p>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-slate-400">E-mail da Conta</label>
                          <span className="text-[10px] text-slate-500 font-mono-stat flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> Vinculado ao cadastro
                          </span>
                        </div>
                        <input
                          type="email"
                          value={registeredEmail}
                          disabled
                          className="w-full bg-black/60 border border-white/10 rounded-xl p-2.5 text-slate-400 cursor-not-allowed outline-none select-none font-mono-stat text-xs"
                        />
                      </div>

                      <div>
                        <label className="text-slate-400 mb-1 block">Telefone</label>
                        <input
                          type="tel"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="(11) 99999-9999"
                          className="w-full bg-black border border-white/10 rounded-xl p-2.5 text-white focus:border-yellow-400 outline-none transition-colors"
                        />
                      </div>
                    </div>

                    {/* Botões de Ação */}
                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditName(user.name);
                          setEditNickname(user.nickname);
                          setEditBio(user.bio || '');
                          setEditAvatar(user.avatar);
                          setAvatarPreview(null);
                          setEditPhone(settings.account.phone);
                          setIsEditingProfile(false);
                        }}
                        className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-300 font-mono-stat uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (onUpdateUser) {
                            onUpdateUser({
                              name: editName,
                              nickname: editNickname,
                              bio: editBio,
                              avatar: editAvatar,
                            });
                          }
                          updateSetting('account', 'phone', editPhone, 'Perfil e foto atualizados com sucesso!');
                          setIsEditingProfile(false);
                        }}
                        className="flex-1 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-black text-xs font-black font-mono-stat uppercase tracking-wider transition-colors cursor-pointer shadow-[0_0_15px_rgba(252,232,3,0.3)]"
                      >
                        Salvar Alterações
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 text-xs font-mono-stat">
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5">
                        <span className="text-slate-400">E-mail</span>
                        <span className="text-white font-bold truncate max-w-[210px]" title={registeredEmail}>
                          {registeredEmail}
                        </span>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5">
                        <span className="text-slate-400">Telefone</span>
                        <span className="text-white font-bold">{settings.account.phone || 'Não informado'}</span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Bio do Patinador</span>
                          <span className="text-[10px] text-yellow-400/80 font-bold">
                            {user.bio ? 'Cadastrada' : 'Vazia'}
                          </span>
                        </div>
                        <p className="text-slate-200 text-[11px] italic font-medium leading-relaxed">
                          {user.bio ? `"${user.bio}"` : 'Nenhuma bio cadastrada ainda.'}
                        </p>
                      </div>

                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5">
                        <span className="text-slate-400">Membro desde</span>
                        <span className="text-yellow-400 font-bold">
                          {settings.account.registeredSince}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      id="btn-edit-profile-account"
                      onClick={startEditingProfile}
                      className="w-full py-2.5 rounded-xl bg-yellow-400/15 hover:bg-yellow-400/25 border border-yellow-400/50 text-xs font-black text-yellow-300 font-mono-stat uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                    >
                      <Edit3 className="w-4 h-4 text-yellow-400" />
                      <span>Editar Informações do Perfil & Foto</span>
                    </button>
                  </>
                )}
              </div>

              {/* Gerenciamento de Sessão */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-2.5">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat">
                  SESSÃO & ACESSO
                </h4>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Você está conectado como <strong className="text-white">{user.nickname}</strong>.
                </p>
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-xs font-bold font-mono-stat uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Encerrar Sessão no Dispositivo
                </button>

                {onWipeLocalData && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onWipeLocalData();
                    }}
                    className="w-full py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-bold font-mono-stat uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Limpar Cache Local e Desvincular Aparelho
                  </button>
                )}

                {onDeleteAccount && (
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    {!confirmDeleteStep ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteStep(true)}
                        className="w-full py-2.5 rounded-xl bg-rose-950/50 hover:bg-rose-900/50 border border-rose-500/40 text-rose-300 text-xs font-bold font-mono-stat uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Excluir Minha Conta e Dados
                      </button>
                    ) : (
                      <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 space-y-2.5">
                        <p className="text-[11px] text-rose-200 font-medium leading-relaxed">
                          Isso removerá sua conta, suas publicações e vínculos deste dispositivo para começar do zero. Deseja continuar?
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isDeletingAccount}
                            onClick={() => setConfirmDeleteStep(false)}
                            className="flex-1 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-[11px] font-bold font-mono-stat uppercase cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={isDeletingAccount}
                            onClick={async () => {
                              setIsDeletingAccount(true);
                              try {
                                await onDeleteAccount();
                                setConfirmDeleteStep(false);
                              } catch (err: any) {
                                triggerFeedback(err?.message || 'Erro ao excluir conta.');
                              } finally {
                                setIsDeletingAccount(false);
                              }
                            }}
                            className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black font-mono-stat uppercase cursor-pointer disabled:opacity-50"
                          >
                            {isDeletingAccount ? 'Excluindo...' : 'Confirmar Exclusão'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==========================================
              2. PRIVACIDADE
             ========================================== */}
          {activeCategory === 'PRIVACIDADE' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-cyan-400" />
                  VISIBILIDADE SOCIAL
                </h4>

                <div className="space-y-2.5">
                  {/* Perfil Público */}
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer hover:bg-black/60 transition-colors">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Perfil Público
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Outros patinadores podem ver seu avatar, nível e títulos
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.privacy.isProfilePublic}
                      onChange={(e) =>
                        updateSetting('privacy', 'isProfilePublic', e.target.checked, 'Preferência de perfil público atualizada')
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  {/* Atividades no Feed */}
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer hover:bg-black/60 transition-colors">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Publicar Atividades no Feed
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Conquistas de zonas e recordes aparecem no Feed Urbano
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.privacy.showActivityInFeed}
                      onChange={(e) =>
                        updateSetting('privacy', 'showActivityInFeed', e.target.checked, 'Visibilidade de feed atualizada')
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  {/* Estatísticas no Perfil */}
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer hover:bg-black/60 transition-colors">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Exibir Estatísticas
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Mostrar quilometragem total e zonas no seu perfil
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.privacy.showStatsOnProfile}
                      onChange={(e) =>
                        updateSetting('privacy', 'showStatsOnProfile', e.target.checked, 'Exibição de estatísticas atualizada')
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  {/* Radar de Proximidade */}
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer hover:bg-black/60 transition-colors">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Aparecer no Radar
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Aparecer para outros skaters na busca de próximos
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.privacy.appearInNearbyRadar}
                      onChange={(e) =>
                        updateSetting('privacy', 'appearInNearbyRadar', e.target.checked, 'Preferência de radar atualizada')
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  {/* Pedidos de Amizade */}
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer hover:bg-black/60 transition-colors">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Permitir Pedidos de Amizade
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Receber solicitações de amizade de novos skaters
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.privacy.allowFriendRequests}
                      onChange={(e) =>
                        updateSetting('privacy', 'allowFriendRequests', e.target.checked, 'Pedidos de amizade atualizados')
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Permissão de Desafios Diretos */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-2">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat">
                  QUEM PODE ENVIAR DESAFIOS X1/X2?
                </h4>
                <div className="grid grid-cols-3 gap-1.5 font-mono-stat text-[10px]">
                  {(['EVERYONE', 'FRIENDS_ONLY', 'NOBODY'] as ChallengePermission[]).map((perm) => (
                    <button
                      key={perm}
                      type="button"
                      onClick={() =>
                        updateSetting('privacy', 'challengePermission', perm, 'Permissão de desafios salva')
                      }
                      className={`p-2 rounded-xl font-bold uppercase transition-all cursor-pointer ${
                        settings.privacy.challengePermission === perm
                          ? 'bg-yellow-400 text-black shadow-md'
                          : 'bg-black/40 text-slate-400 hover:text-white border border-white/5'
                      }`}
                    >
                      {perm === 'EVERYONE'
                        ? 'Todos'
                        : perm === 'FRIENDS_ONLY'
                        ? 'Amigos'
                        : 'Ninguém'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              3. NOTIFICAÇÕES
             ========================================== */}
          {activeCategory === 'NOTIFICACOES' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-white/10">
                  <div>
                    <h4 className="text-xs font-black uppercase text-white tracking-wider font-display flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-amber-400" />
                      NOTIFICAÇÕES PUSH
                    </h4>
                    <p className="text-[10px] text-slate-400 font-mono-stat">
                      Alertas no dispositivo e na Central de Notificações
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.notifications.enablePushNotifications}
                    onChange={(e) =>
                      updateSetting('notifications', 'enablePushNotifications', e.target.checked, 'Notificações push atualizadas')
                    }
                    className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                  />
                </div>

                {/* Subcategorias de Notificações */}
                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      ⚔️ Desafios & Duelos X1
                    </span>
                    <input
                      type="checkbox"
                      disabled={!settings.notifications.enablePushNotifications}
                      checked={settings.notifications.notifyDirectChallenges}
                      onChange={(e) =>
                        updateSetting('notifications', 'notifyDirectChallenges', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      🚩 Domínio & Ataques a Zonas
                    </span>
                    <input
                      type="checkbox"
                      disabled={!settings.notifications.enablePushNotifications}
                      checked={settings.notifications.notifyZoneConquest}
                      onChange={(e) =>
                        updateSetting('notifications', 'notifyZoneConquest', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      🏆 Conquistas, Medalhas & Nível
                    </span>
                    <input
                      type="checkbox"
                      disabled={!settings.notifications.enablePushNotifications}
                      checked={settings.notifications.notifyAchievements}
                      onChange={(e) =>
                        updateSetting('notifications', 'notifyAchievements', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      🏁 Eventos & Torneios Urbanos
                    </span>
                    <input
                      type="checkbox"
                      disabled={!settings.notifications.enablePushNotifications}
                      checked={settings.notifications.notifyEvents}
                      onChange={(e) =>
                        updateSetting('notifications', 'notifyEvents', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      📜 Novas Missões & Objetivos
                    </span>
                    <input
                      type="checkbox"
                      disabled={!settings.notifications.enablePushNotifications}
                      checked={settings.notifications.notifyMissions}
                      onChange={(e) =>
                        updateSetting('notifications', 'notifyMissions', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      👥 Atividades Sociais & Amigos
                    </span>
                    <input
                      type="checkbox"
                      disabled={!settings.notifications.enablePushNotifications}
                      checked={settings.notifications.notifySocialActivities}
                      onChange={(e) =>
                        updateSetting('notifications', 'notifySocialActivities', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              4. JOGO
             ========================================== */}
          {activeCategory === 'JOGO' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat flex items-center gap-1.5">
                  <Gamepad2 className="w-3.5 h-3.5 text-yellow-400" />
                  PREFERÊNCIAS DE PATINAÇÃO & HUD
                </h4>

                <div className="space-y-2.5">
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Confirmar Antes de Conquistar
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Exibir prompt de confirmação ao entrar no raio de uma zona livre
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.gameplay.confirmBeforeZoneCapture}
                      onChange={(e) =>
                        updateSetting('gameplay', 'confirmBeforeZoneCapture', e.target.checked, 'Preferência de confirmação salva')
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Alertas Visuais de Proximidade
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Banners luminosos quando estiver a 100m de um ponto de interesse
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.gameplay.showProximityAlerts}
                      onChange={(e) =>
                        updateSetting('gameplay', 'showProximityAlerts', e.target.checked)
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Dicas & Tutoriais Rápidos
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Exibir lembretes estratégicos durante sessões ativas
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.gameplay.showInGameTutorialTips}
                      onChange={(e) =>
                        updateSetting('gameplay', 'showInGameTutorialTips', e.target.checked)
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Efeitos de Interface & Animações
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Glows neon e partículas visuais durante conquistas
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.gameplay.enableInterfaceEffects}
                      onChange={(e) =>
                        updateSetting('gameplay', 'enableInterfaceEffects', e.target.checked)
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Auto-Recentralizar Mapa
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Acompanhar a posição do patinador em tempo real
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.gameplay.autoRecenterMap}
                      onChange={(e) =>
                        updateSetting('gameplay', 'autoRecenterMap', e.target.checked)
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              5. MAPA
             ========================================== */}
          {activeCategory === 'MAPA' && (
            <div className="space-y-4 animate-in fade-in">
              {/* Estilo do Mapa */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                  TEMA DO MAPA GPS
                </h4>

                <div className="grid grid-cols-3 gap-2 font-mono-stat text-[11px]">
                  <button
                    type="button"
                    onClick={() => updateSetting('map', 'mapTheme', 'DARK', 'Mapa definido para Modo Escuro')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                      settings.map.mapTheme === 'DARK'
                        ? 'bg-slate-900 border-yellow-400 text-white shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'bg-black/40 border-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Moon className="w-4 h-4 text-cyan-400" />
                    <span className="font-black">Escuro</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateSetting('map', 'mapTheme', 'LIGHT', 'Mapa definido para Modo Claro')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                      settings.map.mapTheme === 'LIGHT'
                        ? 'bg-slate-800 border-yellow-400 text-white shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'bg-black/40 border-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span className="font-black">Claro</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateSetting('map', 'mapTheme', 'AUTO', 'Mapa definido para Modo Automático')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                      settings.map.mapTheme === 'AUTO'
                        ? 'bg-slate-900 border-yellow-400 text-white shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'bg-black/40 border-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 text-yellow-400" />
                    <span className="font-black">Auto</span>
                  </button>
                </div>
              </div>

              {/* Elementos Visíveis no Mapa */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat">
                  CAMADAS & ELEMENTOS VISÍVEIS
                </h4>

                <div className="space-y-2">
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      🚩 Zonas Territoriais & Polígonos
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.map.showZonesOnMap}
                      onChange={(e) => updateSetting('map', 'showZonesOnMap', e.target.checked)}
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      🧭 Rotas & Circuitos Patináveis
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.map.showRoutesOnMap}
                      onChange={(e) => updateSetting('map', 'showRoutesOnMap', e.target.checked)}
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      👥 Outros Skaters no Radar
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.map.showOtherSkatersOnMap}
                      onChange={(e) =>
                        updateSetting('map', 'showOtherSkatersOnMap', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      🔥 Trilhas de Calor (Heatmap)
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.map.showHeatmapTrails}
                      onChange={(e) => updateSetting('map', 'showHeatmapTrails', e.target.checked)}
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              6. APARÊNCIA
             ========================================== */}
          {activeCategory === 'APARENCIA' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-purple-400" />
                  TEMA DO APLICATIVO
                </h4>

                <div className="grid grid-cols-3 gap-2 font-mono-stat text-[11px]">
                  <button
                    type="button"
                    onClick={() => updateSetting('appearance', 'appTheme', 'DARK', 'Tema Escuro selecionado')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                      settings.appearance.appTheme === 'DARK'
                        ? 'bg-slate-900 border-yellow-400 text-white shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'bg-black/40 border-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Moon className="w-4 h-4 text-yellow-400" />
                    <span className="font-black">Escuro</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateSetting('appearance', 'appTheme', 'LIGHT', 'Tema Claro selecionado')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                      settings.appearance.appTheme === 'LIGHT'
                        ? 'bg-slate-800 border-yellow-400 text-white shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'bg-black/40 border-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span className="font-black">Claro</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateSetting('appearance', 'appTheme', 'SYSTEM', 'Tema do Sistema selecionado')}
                    className={`p-3 rounded-2xl flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                      settings.appearance.appTheme === 'SYSTEM'
                        ? 'bg-slate-900 border-yellow-400 text-white shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                        : 'bg-black/40 border-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 text-cyan-400" />
                    <span className="font-black">Sistema</span>
                  </button>
                </div>
              </div>

              {/* Modo Compacto */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white font-display">
                      Modo Compacto de Interface
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono-stat">
                      Reduz espaçamentos para exibir mais informações na tela
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.appearance.compactMode}
                    onChange={(e) => updateSetting('appearance', 'compactMode', e.target.checked)}
                    className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          {/* ==========================================
              7. SOM E VIBRAÇÃO
             ========================================== */}
          {activeCategory === 'SOM_E_VIBRACAO' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-yellow-400" />
                    EFEITOS SONOROS
                  </h4>
                  <button
                    type="button"
                    disabled={!settings.audioHaptics.soundEffectsEnabled}
                    onClick={() => {
                      SoundService.configure(
                        settings.audioHaptics.soundEffectsEnabled,
                        settings.audioHaptics.soundVolume
                      );
                      SoundService.play('session_start');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-yellow-400/15 hover:bg-yellow-400/25 border border-yellow-400/40 text-yellow-300 text-[10px] font-black uppercase font-mono-stat disabled:opacity-40 cursor-pointer active:scale-95 transition-all"
                  >
                    🔊 Testar Som
                  </button>
                </div>

                <div className="space-y-3">
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Sons de Ação & Interface
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Sons ao patinar, frear (slide), reagir, conquistar e navegar
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.audioHaptics.soundEffectsEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        SoundService.configure(checked, settings.audioHaptics.soundVolume);
                        if (checked) {
                          SoundService.play('ui_toggle', { intensity: 1 });
                        }
                        updateSetting('audioHaptics', 'soundEffectsEnabled', checked, 'Configuração de som alterada');
                      }}
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  {/* Volume Slider */}
                  <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono-stat">
                      <span className="text-slate-400">Volume dos Efeitos</span>
                      <span className="text-yellow-400 font-bold">
                        {settings.audioHaptics.soundVolume}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      disabled={!settings.audioHaptics.soundEffectsEnabled}
                      value={settings.audioHaptics.soundVolume}
                      onChange={(e) => {
                        const vol = parseInt(e.target.value, 10);
                        SoundService.configure(settings.audioHaptics.soundEffectsEnabled, vol);
                        SoundService.play('ui_tap', { gainScale: 0.7 });
                        updateSetting('audioHaptics', 'soundVolume', vol);
                      }}
                      className="w-full accent-yellow-400 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Feedback Tátil / Vibração */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat flex items-center gap-1.5">
                  <Vibrate className="w-3.5 h-3.5 text-cyan-400" />
                  FEEDBACK TÁTIL (VIBRAÇÃO)
                </h4>

                <div className="space-y-2">
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <div>
                      <div className="text-xs font-bold text-white font-display">
                        Ativar Vibração Geral
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-stat">
                        Feedback tátil em eventos importantes do aplicativo
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.audioHaptics.vibrationEnabled}
                      onChange={(e) =>
                        updateSetting('audioHaptics', 'vibrationEnabled', e.target.checked, 'Vibração tátil atualizada')
                      }
                      className="w-5 h-5 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      🚩 Vibrar ao Entrar em Zona Conquistável
                    </span>
                    <input
                      type="checkbox"
                      disabled={!settings.audioHaptics.vibrationEnabled}
                      checked={settings.audioHaptics.vibrateOnZoneEntry}
                      onChange={(e) =>
                        updateSetting('audioHaptics', 'vibrateOnZoneEntry', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5 cursor-pointer">
                    <span className="text-xs text-slate-300 font-mono-stat">
                      🏆 Vibrar ao Desbloquear Conquistas
                    </span>
                    <input
                      type="checkbox"
                      disabled={!settings.audioHaptics.vibrationEnabled}
                      checked={settings.audioHaptics.vibrateOnAchievement}
                      onChange={(e) =>
                        updateSetting('audioHaptics', 'vibrateOnAchievement', e.target.checked)
                      }
                      className="w-4 h-4 accent-yellow-400 rounded cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================
              8. SEGURANÇA
             ========================================== */}
          {activeCategory === 'SEGURANCA' && (
            <div className="space-y-4 animate-in fade-in">
              {/* Status de Integridade */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-[#0b1b42] to-[#081330] border border-yellow-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-yellow-400 tracking-wider font-mono-stat flex items-center gap-1.5">
                    <Shield className="w-4 h-4" />
                    INTEGRIDADE DA CONTA
                  </h4>
                  <span className="px-2 py-0.5 rounded-full bg-yellow-500/20 text-yellow-300 border border-yellow-400/30 text-[9px] font-black font-mono-stat">
                    PROTEGIDA
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed font-sans">
                  Sua conta está operando em conformidade total com o protocolo Fair Play do THE ROLLING WARS.
                </p>
              </div>

              {/* Gerenciamento de Jogadores Bloqueados */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat">
                    JOGADORES BLOQUEADOS
                  </h4>
                  <span className="text-xs font-bold text-slate-400 font-mono-stat">
                    {blockedPlayersCount} bloqueado(s)
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 leading-relaxed font-mono-stat">
                  Jogadores bloqueados não podem interagir, desafiar ou enviar mensagens a você.
                </p>
                {onOpenSocialHubBlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSocialHubBlocked();
                    }}
                    className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-300 font-mono-stat uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Gerenciar Bloqueios no Hub Social
                  </button>
                )}
              </div>

              {/* Atalho para Moderação e Denúncias */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-2">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat">
                  MODERAÇÃO & DENÚNCIAS
                </h4>
                <p className="text-[10px] text-slate-400 leading-relaxed font-mono-stat">
                  Presenciou conduta antidesportiva ou spoofing de GPS? Reporte para a equipe de moderação.
                </p>
                {onOpenReportModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenReportModal();
                    }}
                    className="w-full py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-bold font-mono-stat uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Abrir Central de Denúncias
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ==========================================
              9. SOBRE
             ========================================== */}
          {activeCategory === 'SOBRE' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-6 rounded-2xl bg-gradient-to-b from-[#111822] to-[#080B0E] border border-yellow-500/30 text-center space-y-3 relative overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.8)]">
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-24 bg-yellow-400/10 rounded-full blur-2xl pointer-events-none"></div>
                
                {/* LOGO NOVO THE ROLLING WARS */}
                <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
                  <div className="absolute inset-0 bg-[#fce803] rounded-full blur-[25px] opacity-25 animate-pulse"></div>
                  <img
                    src="/logo-rw-dark.png"
                    alt="The Rolling Wars"
                    className="relative z-10 w-full h-full object-contain drop-shadow-[0_0_20px_rgba(252,232,3,0.45)]"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                  <div className="absolute inset-0 flex items-center justify-center border border-yellow-400/30 rounded-2xl -z-0">
                    <span className="text-yellow-400 font-black text-2xl tracking-widest opacity-40">RW</span>
                  </div>
                </div>

                <div>
                  <h3 className="text-lg font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-yellow-400 to-amber-500 font-display uppercase tracking-wider filter drop-shadow-[0_0_10px_rgba(252,232,3,0.3)]">
                    THE ROLLING WARS
                  </h3>
                  <p className="text-xs text-yellow-400 font-mono-stat font-bold mt-0.5">
                    Versão {settings.about.appVersion}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono-stat mt-1">
                    Build {settings.about.buildNumber} • {settings.about.engineVersion}
                  </p>
                </div>
              </div>

              {/* Links e Políticas */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-2">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat mb-2">
                  INFORMAÇÕES LEGAIS & SUPORTE
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenHelpSupport && onOpenHelpSupport();
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-xs font-black uppercase tracking-wider text-indigo-400 font-display transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <HelpCircle className="w-4 h-4" />
                    Central de Ajuda & Suporte
                  </div>
                  <ChevronRight className="w-4 h-4" />
                </button>

                <a
                  href="#termos"
                  onClick={(e) => {
                    e.preventDefault();
                    triggerFeedback('Termos de Uso exibidos com sucesso.');
                  }}
                  className="flex items-center justify-between p-3 rounded-xl bg-black/40 hover:bg-black/60 border border-white/5 text-xs text-slate-300 font-mono-stat transition-colors cursor-pointer"
                >
                  <span>Termos de Uso do Serviço</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                </a>

                <a
                  href="#privacidade"
                  onClick={(e) => {
                    e.preventDefault();
                    triggerFeedback('Política de Privacidade exibida com sucesso.');
                  }}
                  className="flex items-center justify-between p-3 rounded-xl bg-black/40 hover:bg-black/60 border border-white/5 text-xs text-slate-300 font-mono-stat transition-colors cursor-pointer"
                >
                  <span>Política de Privacidade e Dados</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                </a>

                <div className="p-3 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between text-xs font-mono-stat">
                  <span className="text-slate-400">Canal de Suporte</span>
                  <span className="text-yellow-400 font-bold">{settings.about.supportEmail}</span>
                </div>
              </div>

              {/* Opções de Desenvolvedor */}
              <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-2">
                <h4 className="text-xs font-black uppercase text-slate-300 tracking-wider font-mono-stat mb-2">
                  SISTEMA & DESENVOLVEDOR
                </h4>
                {onOpenBetaDiagnostics && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBetaDiagnostics();
                    }}
                    className="w-full flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-black uppercase tracking-wider text-slate-300 font-display transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Settings className="w-4 h-4 text-slate-400" />
                      Painel de Diagnóstico Beta
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  </button>
                )}
              </div>

              {/* Créditos */}
              <div className="p-3 text-center text-[10px] font-mono-stat text-slate-500">
                Desenvolvido com paixão para a comunidade de Patins Street e Freeskate de São Paulo.
              </div>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="p-3 bg-[#000000] border-t border-white/10 flex items-center justify-between text-[10px] font-mono-stat text-slate-400 shrink-0">
          <span className="flex items-center gap-1">
            <Radio className="w-3 h-3 text-yellow-400" />
            Preferências Salvas Automaticamente
          </span>
          <button
            type="button"
            id="btn-close-settings-footer"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-black font-black uppercase tracking-wider transition-colors cursor-pointer shadow-[0_0_10px_rgba(252,232,3,0.4)]"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
