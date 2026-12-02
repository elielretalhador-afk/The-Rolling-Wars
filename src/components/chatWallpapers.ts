import React from 'react';

export interface ChatWallpaper {
  id: string;
  name: string;
  description: string;
  previewBg: string;
  style: React.CSSProperties;
}

export const CHAT_WALLPAPER_PRESETS: ChatWallpaper[] = [
  {
    id: 'graphite-mesh',
    name: 'Grafite Urbano',
    description: 'Malha pontilhada de asfalto com fundo grafite fosco',
    previewBg: '#13161c',
    style: {
      backgroundColor: '#13161c',
      backgroundImage: `radial-gradient(#242b37 1.2px, transparent 1.2px), radial-gradient(#242b37 1.2px, #13161c 1.2px)`,
      backgroundSize: '28px 28px',
      backgroundPosition: '0 0, 14px 14px',
    },
  },
  {
    id: 'graphite-solid',
    name: 'Grafite Puro',
    description: 'Minimalista e uniforme, sem texturas para foco total',
    previewBg: '#151922',
    style: {
      backgroundColor: '#151922',
      backgroundImage: 'none',
    },
  },
  {
    id: 'neon-yellow-grid',
    name: 'Grade Neon Amarela',
    description: 'Grid geométrico com acento sutil amarelo da marca',
    previewBg: '#101319',
    style: {
      backgroundColor: '#101319',
      backgroundImage: `linear-gradient(to right, rgba(252, 232, 3, 0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(252, 232, 3, 0.05) 1px, #101319 1px)`,
      backgroundSize: '26px 26px',
    },
  },
  {
    id: 'street-diagonal',
    name: 'Asfalto Street',
    description: 'Padrão com linhas esportivas em grafite profundo',
    previewBg: '#12151c',
    style: {
      backgroundColor: '#12151c',
      backgroundImage: `repeating-linear-gradient(45deg, #1a202c 0, #1a202c 1.5px, #12151c 0, #12151c 16px)`,
    },
  },
  {
    id: 'carbon-fiber',
    name: 'Fibra de Carbono',
    description: 'Textura industrial de alta resistência',
    previewBg: '#141822',
    style: {
      backgroundColor: '#141822',
      backgroundImage: `radial-gradient(black 15%, transparent 16%), radial-gradient(black 15%, transparent 16%)`,
      backgroundSize: '12px 12px',
      backgroundPosition: '0 0, 6px 6px',
    },
  },
  {
    id: 'sunset-graphite',
    name: 'Sunset Urbano Noturno',
    description: 'Gradiente suave grafite com leve horizonte dourado',
    previewBg: '#171924',
    style: {
      backgroundColor: '#12141a',
      backgroundImage: `linear-gradient(180deg, #181d28 0%, #12151d 60%, #1d1810 100%)`,
    },
  },
];
