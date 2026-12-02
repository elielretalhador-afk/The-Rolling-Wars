import React from 'react';
import { WhatsAppChatRoom } from './WhatsAppChatRoom';
import { ChatService } from '../services/chat';
import { SocialPlayer } from '../types';

interface ChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: any;
  targetUser: SocialPlayer;
}

export const ChatModal: React.FC<ChatModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  targetUser
}) => {
  if (!isOpen || !targetUser) return null;

  const myId = currentUser?.authId || currentUser?.id || 'usr_me';
  const targetId = targetUser.id;
  const chatId = ChatService.getChatId(myId, targetId);

  return (
    <WhatsAppChatRoom
      chatId={chatId}
      participant={targetUser}
      currentUser={currentUser}
      onBack={onClose}
      onOpenProfile={() => {}}
    />
  );
};

