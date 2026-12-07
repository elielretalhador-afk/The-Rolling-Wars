import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SocialReactionType } from '../types';
import { SoundService } from '../services/soundService';

export interface ReactionConfig {
  type: SocialReactionType;
  label: string;
  emoji: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

export const SOCIAL_REACTIONS: ReactionConfig[] = [
  {
    type: 'fogo',
    label: 'Fogo',
    emoji: '🔥',
    color: 'text-amber-400',
    bgColor: 'bg-amber-500/20',
    borderColor: 'border-amber-400/40',
  },
  {
    type: 'riso',
    label: 'Riso',
    emoji: '😂',
    color: 'text-yellow-400',
    bgColor: 'bg-yellow-500/20',
    borderColor: 'border-yellow-400/40',
  },
  {
    type: 'deboche',
    label: 'Deboche',
    emoji: '😏',
    color: 'text-purple-400',
    bgColor: 'bg-purple-500/20',
    borderColor: 'border-purple-400/40',
  },
  {
    type: 'trofeu',
    label: 'Monstro',
    emoji: '🏆',
    color: 'text-emerald-400',
    bgColor: 'bg-emerald-500/20',
    borderColor: 'border-emerald-400/40',
  },
  {
    type: 'uau',
    label: 'Uau!',
    emoji: '⚡',
    color: 'text-cyan-400',
    bgColor: 'bg-cyan-500/20',
    borderColor: 'border-cyan-400/40',
  },
  {
    type: 'raiva',
    label: 'Que Racha!',
    emoji: '😎',
    color: 'text-rose-400',
    bgColor: 'bg-rose-500/20',
    borderColor: 'border-rose-400/40',
  },
];

interface FeedReactionsPickerProps {
  isOpen: boolean;
  onSelectReaction: (type: SocialReactionType) => void;
  onClose: () => void;
  currentReaction?: SocialReactionType;
}

export const FeedReactionsPicker: React.FC<FeedReactionsPickerProps> = ({
  isOpen,
  onSelectReaction,
  onClose,
  currentReaction,
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop click to close */}
          <div
            className="fixed inset-0 z-40"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.85, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 8 }}
            transition={{ type: 'spring', damping: 20, stiffness: 350 }}
            className="absolute bottom-full left-0 mb-2 z-50 flex items-center gap-1.5 p-1.5 bg-[#0b131e]/95 backdrop-blur-md rounded-full border border-yellow-400/30 shadow-[0_10px_25px_rgba(0,0,0,0.6),0_0_15px_rgba(252,232,3,0.15)]"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          >
            {SOCIAL_REACTIONS.map((item, index) => {
              const isSelected = currentReaction === item.type;
              return (
                <motion.button
                  key={item.type}
                  type="button"
                  whileHover={{ scale: 1.25, y: -4 }}
                  whileTap={{ scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 15 }}
                  onClick={() => {
                    SoundService.play('social_react');
                    onSelectReaction(item.type);
                    onClose();
                  }}
                  className={`group relative p-2 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-yellow-400/25 border border-yellow-400 shadow-[0_0_12px_rgba(252,232,3,0.3)]'
                      : 'hover:bg-white/10 border border-transparent'
                  }`}
                  title={item.label}
                >
                  <span className="text-xl select-none filter drop-shadow-md transition-transform duration-150">
                    {item.emoji}
                  </span>
                  
                  {/* Tooltip on hover */}
                  <span className="absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-black/90 text-white text-[10px] font-mono-stat whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity border border-white/10 shadow-lg">
                    {item.label}
                  </span>
                </motion.button>
              );
            })}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
