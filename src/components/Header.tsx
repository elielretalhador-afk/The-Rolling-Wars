import React from 'react';
import { Bell, Flame, Activity, Users, Shield, Zap, Search, Settings } from 'lucide-react';
import { UserProfile, VirtualWallet, UserEnergy } from '../types';
import { SoundService } from '../services/soundService';

interface HeaderProps {
  user: UserProfile;
  activeTab: string;
  unreadNotificationsCount?: number;
  wallet?: VirtualWallet;
  energy?: UserEnergy;
  onOpenNotifications?: () => void;
  onOpenSocial?: () => void;
  onOpenWallet?: () => void;
  onOpenEnergy?: () => void;
  onOpenActivityFeed?: () => void;
  onOpenProfile?: () => void;
  onOpenSearch?: () => void;
  onOpenSettings?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  unreadNotificationsCount = 0,
  wallet,
  energy,
  onOpenNotifications,
  onOpenSocial,
  onOpenWallet,
  onOpenEnergy,
  onOpenActivityFeed,
  onOpenProfile,
  onOpenSearch,
  onOpenSettings,
}) => {
  // Temporariamente oculto na barra superior (substituído pela barra de energia)
  // const currentXP = user.xp || 0;
  // const nextLevelXP = user.nextLevelXp || 5000;
  // const xpPercent = Math.min(100, Math.max(0, Math.round((currentXP / nextLevelXP) * 100)));

  const energyPercent = Math.min(100, Math.max(0, Math.round(energy?.current ?? 100)));
  const isLowEnergy = energyPercent <= 20;

  return (
    <header className="relative z-30 flex items-center justify-between gap-2 px-3 py-2 bg-[#000000]/95 border-b border-white/10 shadow-[0_4px_24px_rgba(0,0,0,0.85)]">
      {/* Top Subtle Neon Edge Line */}
      <div className="absolute top-0 inset-x-0 h-[1.5px] bg-gradient-to-r from-transparent via-yellow-400/40 to-transparent pointer-events-none" />

      {/* LEFT: Expanded Player Profile Card with Energy Bar */}
      <button
        type="button"
        id="btn-header-player-profile"
        onClick={() => {
          SoundService.play('ui_tap');
          onOpenProfile?.();
        }}
        className="group relative flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-1.5 rounded-2xl bg-gradient-to-r from-[#141d29] via-[#0d1219] to-[#05070a] border border-white/15 hover:border-yellow-400/60 shadow-[0_4px_14px_rgba(0,0,0,0.65)] active:scale-[0.99] transition-all text-left cursor-pointer"
        title="Abrir Perfil do Jogador"
        aria-label="Ver Perfil"
      >
        {/* Avatar with level badge */}
        <div className="relative shrink-0">
          <img
            src={user.avatar}
            alt={user.nickname}
            className="w-10 h-10 rounded-xl object-cover border-2 border-yellow-400 shadow-[0_0_12px_rgba(252,232,3,0.35)]"
          />
          {/* Neon Level Badge Overlay */}
          <div className="absolute -bottom-1 -right-1 px-1.5 py-[1px] bg-gradient-to-r from-yellow-400 to-yellow-500 text-black font-black text-[9px] font-mono-stat rounded-md shadow-md border border-black leading-none">
            L{user.level}
          </div>
        </div>

        {/* Player Identity & Energy Bar */}
        <div className="flex-1 flex flex-col justify-center min-w-0 pr-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[13px] font-black text-white group-hover:text-yellow-400 transition-colors truncate leading-tight font-display tracking-tight drop-shadow-sm">
              {user.nickname}
            </span>
            <span className="text-[10px] text-yellow-400 font-mono-stat font-bold shrink-0">
              {user.tag || '#ZEIRO'}
            </span>
          </div>

          {/* Energy Progress Bar (in place of XP bar) */}
          <div
            role={onOpenEnergy ? 'button' : undefined}
            tabIndex={onOpenEnergy ? 0 : undefined}
            id="btn-open-energy-header"
            onClick={(e) => {
              if (onOpenEnergy) {
                e.stopPropagation();
                SoundService.play('ui_modal_open');
                onOpenEnergy();
              }
            }}
            onKeyDown={(e) => {
              if (onOpenEnergy && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                e.stopPropagation();
                onOpenEnergy();
              }
            }}
            title="Energia do Patinador (Clique para detalhes e recarga)"
            className={`mt-1.5 flex items-center gap-1.5 w-full rounded-lg px-1.5 py-0.5 bg-black/50 border transition-colors ${
              isLowEnergy
                ? 'border-rose-500/40 hover:border-rose-400'
                : 'border-yellow-400/25 hover:border-yellow-400/60'
            }`}
          >
            <Zap
              className={`w-3 h-3 shrink-0 ${
                isLowEnergy
                  ? 'fill-rose-400 text-rose-400 animate-pulse'
                  : 'fill-yellow-400 text-yellow-400'
              }`}
            />
            <div className="flex-1 h-2 bg-[#090d14] rounded-full overflow-hidden border border-white/10 p-[0.5px]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isLowEnergy
                    ? 'bg-gradient-to-r from-rose-500 to-amber-400 shadow-[0_0_6px_rgba(244,63,94,0.7)]'
                    : 'bg-gradient-to-r from-yellow-400 to-amber-300 shadow-[0_0_8px_#fce803]'
                }`}
                style={{ width: `${energyPercent}%` }}
              />
            </div>
            <span
              className={`text-[10px] font-mono-stat font-black shrink-0 leading-none ${
                isLowEnergy ? 'text-rose-300' : 'text-yellow-300'
              }`}
            >
              {energyPercent}%
            </span>
          </div>
        </div>
      </button>

      {/* RIGHT: Quick Game Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

        {/* Busca & Descoberta Global */}
        {onOpenSearch && (
          <button
            type="button"
            id="btn-open-search-header"
            onClick={() => {
              SoundService.play('ui_modal_open');
              onOpenSearch();
            }}
            className="relative p-2 rounded-xl bg-[#111822] hover:bg-[#182330] border border-white/10 hover:border-yellow-400/50 text-slate-300 hover:text-yellow-400 shadow-[0_2px_8px_rgba(0,0,0,0.5)] active:scale-95 transition-all cursor-pointer"
            title="Busca e Descoberta Global"
            aria-label="Buscar Jogadores, Zonas e Rotas"
          >
            <Search className="w-4 h-4 text-slate-300 group-hover:text-yellow-400" />
          </button>
        )}

        {/* Virtual Currency Pill (Moedas do Jogo) */}
        

        {/* Social / Amigos */}
        {onOpenSocial && (
          <button
            type="button"
            id="btn-open-social-header"
            onClick={() => {
              SoundService.play('ui_nav', { intensity: 0.33 });
              onOpenSocial();
            }}
            className="relative p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 hover:border-yellow-400 text-white shadow-[0_0_10px_rgba(29,78,216,0.6)] active:scale-95 transition-all cursor-pointer"
            title="Amigos e Perfil Social"
            aria-label="Abrir Amigos"
          >
            <Users className="w-4 h-4 text-white" />
          </button>
        )}

        {/* Central de Atividades / Feed Urbano */}
        {onOpenActivityFeed && (
          <button
            type="button"
            id="btn-open-activity-feed-header"
            onClick={() => {
              SoundService.play('ui_modal_open');
              onOpenActivityFeed();
            }}
            className="relative p-2 rounded-xl bg-[#111822] hover:bg-[#182330] border border-white/10 hover:border-cyan-400/50 text-slate-300 hover:text-cyan-400 shadow-[0_2px_8px_rgba(0,0,0,0.5)] active:scale-95 transition-all cursor-pointer"
            title="Social & Central de Atividades"
            aria-label="Abrir Central de Atividades"
          >
            <Activity className="w-4 h-4 text-slate-300 group-hover:text-cyan-400" />
          </button>
        )}

        {/* Central de Notificações com Badge */}
        <button
          type="button"
          id="btn-open-notifications"
          onClick={() => {
            SoundService.play('ui_modal_open');
            onOpenNotifications?.();
          }}
          className="relative p-2 rounded-xl bg-[#111822] hover:bg-[#182330] border border-white/10 hover:border-yellow-400/50 text-slate-300 hover:text-white shadow-[0_2px_8px_rgba(0,0,0,0.5)] active:scale-95 transition-all cursor-pointer"
          title="Central de Notificações"
          aria-label="Abrir Notificações"
        >
          <Bell className="w-4 h-4 text-slate-300 hover:text-white" />
          {unreadNotificationsCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-yellow-400 text-black text-[9px] font-black font-mono-stat border border-black shadow-[0_0_10px_#fce803] animate-pulse">
              {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
            </span>
          )}
        </button>

        {/* Central de Configurações */}
        {onOpenSettings && (
          <button
            type="button"
            id="btn-open-settings-header"
            onClick={() => {
              SoundService.play('ui_modal_open');
              onOpenSettings();
            }}
            className="relative p-2 rounded-xl bg-[#111822] hover:bg-[#182330] border border-white/10 hover:border-yellow-400/50 text-slate-300 hover:text-yellow-400 shadow-[0_2px_8px_rgba(0,0,0,0.5)] active:scale-95 transition-all cursor-pointer"
            title="Configurações & Preferências"
            aria-label="Abrir Configurações"
          >
            <Settings className="w-4 h-4 text-slate-300 group-hover:text-yellow-400" />
          </button>
        )}
      </div>
    </header>
  );
};


