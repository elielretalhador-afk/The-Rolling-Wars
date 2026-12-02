import React, { useState, useRef } from 'react';
import { X, Check, Upload, Trash2, Sliders, Image as ImageIcon, Sparkles } from 'lucide-react';
import { CHAT_WALLPAPER_PRESETS, ChatWallpaper } from './chatWallpapers';

interface ChatWallpaperModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentWallpaperId: string;
  customWallpaperUrl: string;
  overlayOpacity: number;
  onSelectWallpaper: (id: string) => void;
  onSaveCustomWallpaper: (url: string) => void;
  onRemoveCustomWallpaper: () => void;
  onChangeOverlayOpacity: (opacity: number) => void;
}

export const ChatWallpaperModal: React.FC<ChatWallpaperModalProps> = ({
  isOpen,
  onClose,
  currentWallpaperId,
  customWallpaperUrl,
  overlayOpacity,
  onSelectWallpaper,
  onSaveCustomWallpaper,
  onRemoveCustomWallpaper,
  onChangeOverlayOpacity,
}) => {
  const [activeTab, setActiveTab] = useState<'presets' | 'custom'>('presets');
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Processa a imagem reduzindo a resolução para economizar espaço
    setIsProcessingUpload(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDimension = 1280;
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.82);
          onSaveCustomWallpaper(compressedDataUrl);
          onSelectWallpaper('custom');
          setActiveTab('custom');
        }
        setIsProcessingUpload(false);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div 
      className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-md bg-[#161a22] border border-yellow-400/30 rounded-3xl p-5 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#252c38]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-yellow-400/10 border border-yellow-400/30 flex items-center justify-center text-yellow-400">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-wider font-display">
                Plano de Fundo das Mensagens
              </h3>
              <p className="text-[11px] text-slate-400">Personalize o visual e contraste do chat</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex bg-[#0f1217] p-1 rounded-xl my-4 border border-white/5">
          <button
            type="button"
            onClick={() => setActiveTab('presets')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'presets'
                ? 'bg-yellow-400 text-black shadow-sm font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Estilos Grafite</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('custom')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'custom'
                ? 'bg-yellow-400 text-black shadow-sm font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Foto da Galeria</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4">
          {activeTab === 'presets' ? (
            <div className="grid grid-cols-2 gap-3">
              {CHAT_WALLPAPER_PRESETS.map((preset) => {
                const isSelected = currentWallpaperId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectWallpaper(preset.id)}
                    className={`relative p-3 rounded-2xl border text-left transition-all cursor-pointer overflow-hidden flex flex-col justify-between h-28 group ${
                      isSelected
                        ? 'border-yellow-400 shadow-[0_0_12px_rgba(252,232,3,0.25)]'
                        : 'border-white/10 hover:border-yellow-400/40'
                    }`}
                    style={preset.style}
                  >
                    {/* Dark gradient to ensure text readability */}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0e1116] via-[#0e1116]/60 to-transparent pointer-events-none" />

                    <div className="relative z-10 flex items-center justify-between w-full">
                      <span className="text-[10px] font-bold tracking-wider uppercase text-yellow-400/80">
                        Grafite
                      </span>
                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-yellow-400 text-black flex items-center justify-center shadow-md">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div className="relative z-10">
                      <div className="text-xs font-bold text-white group-hover:text-yellow-400 transition-colors">
                        {preset.name}
                      </div>
                      <div className="text-[10px] text-slate-300/80 line-clamp-1">
                        {preset.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileUpload}
              />

              {customWallpaperUrl ? (
                <div className="space-y-3">
                  <div 
                    className="relative h-44 rounded-2xl border-2 border-yellow-400 overflow-hidden shadow-xl"
                    style={{
                      backgroundImage: `url(${customWallpaperUrl})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }}
                  >
                    {/* Overlay preview com o slider */}
                    <div 
                      className="absolute inset-0 bg-[#0e1116] pointer-events-none"
                      style={{ opacity: overlayOpacity / 100 }}
                    />

                    {/* Exemplo de balão para simular o contraste real */}
                    <div className="absolute inset-0 p-3 flex flex-col justify-end gap-2 pointer-events-none">
                      <div className="self-start max-w-[70%] bg-[#181d26] text-white text-[11px] px-2.5 py-1.5 rounded-xl border border-white/5 shadow-md">
                        Patinamos hoje na orla? 🛼
                      </div>
                      <div className="self-end max-w-[70%] bg-[#232936] text-white text-[11px] px-2.5 py-1.5 rounded-xl border border-yellow-400/40 shadow-md">
                        Fechado! Às 18h no ponto de encontro 🔥
                      </div>
                    </div>

                    {currentWallpaperId === 'custom' && (
                      <div className="absolute top-2 right-2 bg-yellow-400 text-black text-[10px] font-black px-2 py-0.5 rounded-full shadow-md flex items-center gap-1">
                        <Check className="w-3 h-3 stroke-[3]" /> Ativo
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectWallpaper('custom')}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        currentWallpaperId === 'custom'
                          ? 'bg-yellow-400 text-black font-black'
                          : 'bg-[#252c38] text-white hover:bg-yellow-400/20'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" /> Usar Esta Imagem
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-2 bg-[#252c38] hover:bg-[#2e3746] text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" /> Trocar
                    </button>
                    <button
                      type="button"
                      onClick={onRemoveCustomWallpaper}
                      className="px-3 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-xl text-xs font-bold transition-all cursor-pointer"
                      title="Excluir imagem"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-white/20 hover:border-yellow-400/60 rounded-2xl p-8 text-center cursor-pointer transition-all bg-[#0f1217] hover:bg-[#131720] group"
                >
                  <div className="w-12 h-12 rounded-full bg-yellow-400/10 text-yellow-400 flex items-center justify-center mx-auto mb-3 group-hover:scale-110 transition-transform">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-bold text-white group-hover:text-yellow-400 transition-colors mb-1">
                    {isProcessingUpload ? 'Processando imagem...' : 'Escolher foto da sua galeria'}
                  </div>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                    Use qualquer foto da sua sessão de patins, manobras ou paisagem urbana.
                  </p>
                </div>
              )}

              {/* Slider de Escurecimento (Dim) para legibilidade perfeita */}
              <div className="p-3 bg-[#0f1217] rounded-2xl border border-white/5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-bold flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-yellow-400" />
                    Escurecimento Grafite (Legibilidade)
                  </span>
                  <span className="font-mono-stat text-yellow-400 font-bold">{overlayOpacity}%</span>
                </div>
                <input
                  type="range"
                  min="20"
                  max="90"
                  step="5"
                  value={overlayOpacity}
                  onChange={(e) => onChangeOverlayOpacity(Number(e.target.value))}
                  className="w-full accent-yellow-400 cursor-pointer h-1.5 bg-slate-700 rounded-lg"
                />
                <p className="text-[10px] text-slate-400">
                  Aumente para garantir que o texto das mensagens fique sempre nítido sobre imagens claras.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-[#252c38] mt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-yellow-400 hover:bg-yellow-300 text-black font-black text-xs uppercase tracking-wider rounded-xl transition-colors shadow-lg cursor-pointer"
          >
            Pronto
          </button>
        </div>
      </div>
    </div>
  );
};
