import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Send, CornerDownRight, Heart, Flame, MessageCircle, UserPlus, AtSign, Smile } from 'lucide-react';
import { ActivityComment, SocialPlayer, SocialReactionType, UserProfile } from '../types';
import { SOCIAL_REACTIONS } from './FeedReactionsPicker';

interface FeedCommentSectionProps {
  activityId: string;
  comments: ActivityComment[];
  currentUser: UserProfile;
  friendsList: SocialPlayer[];
  onAddComment: (activityId: string, text: string, parentId?: string, taggedUsers?: { id: string; nickname: string }[]) => void;
  onReactComment: (activityId: string, commentId: string, reactionType: SocialReactionType) => void;
  onSelectPlayer?: (playerId: string) => void;
}

export const FeedCommentSection: React.FC<FeedCommentSectionProps> = ({
  activityId,
  comments,
  currentUser,
  friendsList,
  onAddComment,
  onReactComment,
  onSelectPlayer,
}) => {
  const [commentText, setCommentText] = useState('');
  const [replyingTo, setReplyingTo] = useState<{ id: string; nickname: string } | null>(null);
  const [showTagMenu, setShowTagMenu] = useState(false);
  const [tagQuery, setTagQuery] = useState('');
  const [activeCommentReactionPicker, setActiveCommentReactionPicker] = useState<string | null>(null);

  const handleSend = () => {
    if (!commentText.trim()) return;

    // Detect @mentions
    const mentions = commentText.match(/@(\w+)/g) || [];
    const tagged: { id: string; nickname: string }[] = [];
    mentions.forEach(m => {
      const nick = m.replace('@', '').toLowerCase();
      const found = friendsList.find(f => f.nickname.toLowerCase() === nick);
      if (found) {
        tagged.push({ id: found.id, nickname: found.nickname });
      }
    });

    onAddComment(activityId, commentText, replyingTo?.id, tagged);
    setCommentText('');
    setReplyingTo(null);
    setShowTagMenu(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setCommentText(val);

    // If typing @, open quick tag menu
    const lastWord = val.split(' ').pop() || '';
    if (lastWord.startsWith('@')) {
      setShowTagMenu(true);
      setTagQuery(lastWord.slice(1).toLowerCase());
    } else {
      setShowTagMenu(false);
    }
  };

  const insertTag = (friend: SocialPlayer) => {
    const words = commentText.split(' ');
    words.pop(); // remove incomplete @tag
    words.push(`@${friend.nickname} `);
    setCommentText(words.join(' '));
    setShowTagMenu(false);
  };

  const filteredFriendsToTag = friendsList.filter(f =>
    f.nickname.toLowerCase().includes(tagQuery) || f.name.toLowerCase().includes(tagQuery)
  );

  const renderCommentItem = (comment: ActivityComment, isReply = false) => {
    const isMe = comment.userId === currentUser.id;
    const hasReactions = comment.reactions && Object.values(comment.reactions).some(v => v > 0);
    const isPickerOpen = activeCommentReactionPicker === comment.id;

    return (
      <div key={comment.id} className={`flex flex-col gap-1.5 ${isReply ? 'ml-7 pl-3 border-l-2 border-yellow-400/20 mt-2' : 'mt-3'}`}>
        <div className="flex items-start gap-2.5">
          <img
            src={comment.userAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${comment.userId}`}
            alt={comment.userNickname}
            className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0 cursor-pointer bg-[#090d12]"
            onClick={() => onSelectPlayer && onSelectPlayer(comment.userId)}
          />

          <div className="flex-1 min-w-0">
            {/* Comment bubble with high contrast Facebook-style container */}
            <div className="bg-[#121c2b] border border-white/10 rounded-2xl px-3 py-2 text-xs text-slate-200 relative group">
              <div className="flex items-center justify-between gap-1 mb-0.5">
                <span
                  onClick={() => onSelectPlayer && onSelectPlayer(comment.userId)}
                  className="font-bold text-white cursor-pointer hover:underline text-[11px]"
                >
                  {comment.userNickname}
                </span>
                <span className="text-[9px] text-slate-400 font-mono-stat">
                  {new Date(comment.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              <p className="text-slate-200 leading-relaxed break-words text-[11px]">
                {comment.text.split(' ').map((word, wIdx) => {
                  if (word.startsWith('@')) {
                    return (
                      <span key={wIdx} className="font-bold text-yellow-400 bg-yellow-400/10 px-1 py-0.5 rounded mr-1">
                        {word}{' '}
                      </span>
                    );
                  }
                  return word + ' ';
                })}
              </p>

              {/* Reaction indicators on comment */}
              {hasReactions && (
                <div className="absolute -bottom-2.5 right-2 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#0b131e] border border-yellow-400/40 text-[9px] shadow-sm">
                  {Object.entries(comment.reactions || {}).map(([type, count]) => {
                    if (!count || count <= 0) return null;
                    const meta = SOCIAL_REACTIONS.find(r => r.type === type) || SOCIAL_REACTIONS[0];
                    return (
                      <span key={type} className="inline-flex items-center gap-0.5 font-mono-stat text-slate-300">
                        <span>{meta.emoji}</span>
                        <span>{count}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Actions Bar: Reagir, Responder, Picker */}
            <div className="flex items-center gap-3 px-2 pt-1 text-[10px] text-slate-400 relative">
              {/* React button */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setActiveCommentReactionPicker(isPickerOpen ? null : comment.id)}
                  className={`font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                    comment.userReaction ? 'text-yellow-400' : 'hover:text-yellow-400'
                  }`}
                >
                  <span>{comment.userReaction ? SOCIAL_REACTIONS.find(r => r.type === comment.userReaction)?.emoji : 'Reagir'}</span>
                  <span>{comment.userReaction ? SOCIAL_REACTIONS.find(r => r.type === comment.userReaction)?.label : ''}</span>
                </button>

                {/* Reaction Picker for Comment */}
                <AnimatePresence>
                  {isPickerOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.8, y: 5 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      className="absolute bottom-full left-0 mb-1 z-30 flex items-center gap-1 p-1 bg-[#0b131e] border border-yellow-400/40 rounded-full shadow-lg"
                    >
                      {SOCIAL_REACTIONS.map(re => (
                        <button
                          key={re.type}
                          type="button"
                          onClick={() => {
                            onReactComment(activityId, comment.id, re.type);
                            setActiveCommentReactionPicker(null);
                          }}
                          className="p-1 hover:scale-125 transition-transform text-base select-none cursor-pointer"
                          title={re.label}
                        >
                          {re.emoji}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Reply button */}
              {!isReply && (
                <button
                  type="button"
                  onClick={() => setReplyingTo({ id: comment.id, nickname: comment.userNickname })}
                  className="font-semibold hover:text-white transition-colors cursor-pointer flex items-center gap-1"
                >
                  <CornerDownRight className="w-3 h-3" />
                  <span>Responder</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Nested replies */}
        {comment.replies && comment.replies.length > 0 && (
          <div className="space-y-1">
            {comment.replies.map(rep => renderCommentItem(rep, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mt-3 pt-3 border-t border-white/10 flex flex-col gap-2">
      {/* Existing Comments List */}
      {comments.length > 0 ? (
        <div className="space-y-1 max-h-72 overflow-y-auto pr-1">
          {comments.map(c => renderCommentItem(c))}
        </div>
      ) : (
        <div className="text-center py-2 text-[11px] text-slate-500 font-mono-stat">
          Nenhum comentário ainda. Seja o primeiro a comentar!
        </div>
      )}

      {/* Replying banner */}
      {replyingTo && (
        <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-yellow-400/15 border border-yellow-400/30 text-yellow-300 text-[10px]">
          <span className="flex items-center gap-1">
            <CornerDownRight className="w-3 h-3" />
            Respondendo a <strong>@{replyingTo.nickname}</strong>
          </span>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Input row */}
      <div className="relative flex items-center gap-2 mt-1">
        <img
          src={currentUser.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentUser.id}`}
          alt="Meu perfil"
          className="w-8 h-8 rounded-full border border-yellow-400/40 object-cover shrink-0 bg-[#090d12]"
        />

        <div className="flex-1 relative">
          <input
            type="text"
            value={commentText}
            onChange={handleInputChange}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder={replyingTo ? `Responder @${replyingTo.nickname}...` : "Escreva um comentário... (use @ para marcar)"}
            className="w-full bg-[#121c2b] border border-white/15 focus:border-yellow-400 rounded-full pl-3.5 pr-10 py-2 text-xs text-white placeholder-slate-500 focus:outline-none transition-colors"
          />

          {/* Quick Tag Button */}
          <button
            type="button"
            onClick={() => setShowTagMenu(!showTagMenu)}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-yellow-400 transition-colors cursor-pointer p-1"
            title="Marcar amigo"
          >
            <AtSign className="w-3.5 h-3.5" />
          </button>

          {/* Tag Dropdown Menu */}
          <AnimatePresence>
            {showTagMenu && (
              <motion.div
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="absolute bottom-full left-0 mb-2 w-56 bg-[#0c1420] border border-yellow-400/40 rounded-xl shadow-xl overflow-hidden z-50 max-h-48 overflow-y-auto"
              >
                <div className="p-2 text-[10px] font-bold text-yellow-400 border-b border-white/10 uppercase tracking-wider">
                  Marcar Amigo
                </div>
                {filteredFriendsToTag.length > 0 ? (
                  filteredFriendsToTag.map(friend => (
                    <button
                      key={friend.id}
                      type="button"
                      onClick={() => insertTag(friend)}
                      className="w-full flex items-center gap-2 p-2 hover:bg-white/10 text-left transition-colors cursor-pointer"
                    >
                      <img src={friend.avatar} alt={friend.nickname} className="w-5 h-5 rounded-full object-cover" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">{friend.name}</div>
                        <div className="text-[9px] text-slate-400">@{friend.nickname}</div>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="p-3 text-center text-[10px] text-slate-500">
                    Nenhum amigo encontrado
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          onClick={handleSend}
          disabled={!commentText.trim()}
          className="p-2 rounded-full bg-yellow-400 text-black hover:bg-yellow-300 disabled:opacity-40 disabled:hover:bg-yellow-400 transition-all cursor-pointer shadow-md shrink-0"
          title="Enviar comentário"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
