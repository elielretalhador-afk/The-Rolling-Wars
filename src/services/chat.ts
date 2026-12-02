import { db, auth, logFirestoreError, OperationType } from '../lib/firebase';
import { SocialService } from './social';
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  addDoc,
  updateDoc,
  serverTimestamp,
  orderBy,
  query,
  onSnapshot
} from 'firebase/firestore';

export interface ChatMessageReply {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  type?: 'TEXT' | 'AUDIO';
}

export interface ChatMessage {
  id: string;
  clientTempId?: string;
  senderId: string;
  senderName?: string;
  text: string;
  type?: 'TEXT' | 'AUDIO';
  audioUrl?: string;
  audioDuration?: number;
  replyTo?: ChatMessageReply | null;
  reactions?: Record<string, string>; // userId -> emoji
  status?: 'SENDING' | 'SENT' | 'DELIVERED' | 'READ';
  createdAt: any;
  deleted?: boolean;
}

const chatLocalListeners = new Map<string, Set<(messages: ChatMessage[]) => void>>();

export const ChatService = {
  getChatId(uid1: string, uid2: string) {
    const id1 = (uid1 || 'usr_unknown').trim();
    const id2 = (uid2 || 'usr_unknown').trim();
    return id1 < id2 ? `${id1}_${id2}` : `${id2}_${id1}`;
  },

  getLocalMessages(chatId: string): ChatMessage[] {
    try {
      const raw = localStorage.getItem(`urb_chat_msgs_${chatId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  notifyLocalListeners(chatId: string, messages?: ChatMessage[]) {
    const listeners = chatLocalListeners.get(chatId);
    if (!listeners || listeners.size === 0) return;
    const payload = messages ?? this.getLocalMessages(chatId);
    listeners.forEach((cb) => {
      try {
        cb(payload);
      } catch (e) {
        console.warn('Erro ao notificar listener de chat:', e);
      }
    });
  },

  saveLocalMessages(chatId: string, messages: ChatMessage[], notify = true) {
    try {
      localStorage.setItem(`urb_chat_msgs_${chatId}`, JSON.stringify(messages));
    } catch (_) {}
    if (notify) {
      this.notifyLocalListeners(chatId, messages);
    }
  },

  clearLocalChat(chatId: string) {
    try {
      localStorage.removeItem(`urb_chat_msgs_${chatId}`);
    } catch (_) {}
    this.notifyLocalListeners(chatId, []);
  },

  async getOrCreateChat(currentUserId: string, targetUserId: string) {
    const chatId = this.getChatId(currentUserId, targetUserId);
    if (!auth.currentUser) return chatId;
    try {
      const chatRef = doc(db, 'chats', chatId);
      const chatDoc = await getDoc(chatRef);

      if (!chatDoc.exists()) {
        await setDoc(chatRef, {
          participants: [currentUserId, targetUserId],
          updatedAt: serverTimestamp()
        });
      }
    } catch (e) {
      console.warn('Erro ao criar chat no Firestore (modo offline/resiliente ativado):', e);
    }
    return chatId;
  },

  async sendMessage(
    chatId: string,
    senderId: string,
    arg3: string | {
      text?: string;
      type?: 'TEXT' | 'AUDIO';
      audioUrl?: string;
      audioDuration?: number;
      replyTo?: ChatMessageReply | null;
    },
    arg4?: string | {
      text?: string;
      type?: 'TEXT' | 'AUDIO';
      audioUrl?: string;
      audioDuration?: number;
      replyTo?: ChatMessageReply | null;
    }
  ): Promise<ChatMessage> {
    let senderName = 'Patinador';
    let payload: {
      text: string;
      type?: 'TEXT' | 'AUDIO';
      audioUrl?: string;
      audioDuration?: number;
      replyTo?: ChatMessageReply | null;
    } = { text: '', type: 'TEXT' };

    // Case 1: sendMessage(chatId, senderId, "meu texto")
    if (typeof arg3 === 'string' && !arg4) {
      payload = { text: arg3, type: 'TEXT' };
    }
    // Case 2: sendMessage(chatId, senderId, senderName, payload)
    else if (typeof arg3 === 'string' && typeof arg4 === 'object' && arg4 !== null) {
      senderName = arg3;
      payload = {
        text: arg4.text || '',
        type: arg4.type || 'TEXT',
        audioUrl: arg4.audioUrl,
        audioDuration: arg4.audioDuration,
        replyTo: arg4.replyTo,
      };
    }
    // Case 3: sendMessage(chatId, senderId, payload, senderName)
    else if (typeof arg3 === 'object' && arg3 !== null) {
      payload = {
        text: arg3.text || '',
        type: arg3.type || 'TEXT',
        audioUrl: arg3.audioUrl,
        audioDuration: arg3.audioDuration,
        replyTo: arg3.replyTo,
      };
      if (typeof arg4 === 'string') {
        senderName = arg4;
      }
    }
    // Case 4: sendMessage(chatId, senderId, "meu texto", "Nome")
    else if (typeof arg3 === 'string' && typeof arg4 === 'string') {
      senderName = arg4;
      payload = { text: arg3, type: 'TEXT' };
    }

    const tempId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const now = new Date();

    const localMsg: ChatMessage = {
      id: tempId,
      clientTempId: tempId,
      senderId,
      senderName,
      text: payload.text || (payload.type === 'AUDIO' ? '🎤 Mensagem de voz' : ''),
      type: payload.type || 'TEXT',
      audioUrl: payload.audioUrl,
      audioDuration: payload.audioDuration,
      replyTo: payload.replyTo || null,
      reactions: {},
      status: 'SENT',
      createdAt: now.toISOString(),
    };

    // 1. Salva imediatamente no localStorage e notifica UI de forma instantânea
    const localMsgs = this.getLocalMessages(chatId);
    localMsgs.push(localMsg);
    this.saveLocalMessages(chatId, localMsgs, true);

    // 2. Atualiza resumo da conversa local
    try {
      const summaryKey = `urb_chat_summary_${chatId}`;
      localStorage.setItem(summaryKey, JSON.stringify({
        lastMessage: {
          text: localMsg.text,
          createdAt: now.toISOString(),
          senderId,
        },
        updatedAt: now.toISOString(),
      }));
    } catch (_) {}

    // 3. Tenta sincronizar com o Firestore apenas se autenticado no Firebase Auth
    if (!auth.currentUser) {
      return localMsg;
    }

    try {
      const messagesRef = collection(db, 'chats', chatId, 'messages');
      const docRef = await addDoc(messagesRef, {
        senderId,
        senderName: senderName || 'Patinador',
        clientTempId: tempId,
        text: localMsg.text,
        type: localMsg.type,
        ...(localMsg.audioUrl ? { audioUrl: localMsg.audioUrl } : {}),
        ...(localMsg.audioDuration ? { audioDuration: localMsg.audioDuration } : {}),
        ...(localMsg.replyTo ? { replyTo: localMsg.replyTo } : {}),
        reactions: {},
        createdAt: serverTimestamp(),
      });

      // Se bem-sucedido, atualiza o ID da mensagem no cache local e deduplica
      const currentList = this.getLocalMessages(chatId);
      const hasDocIdAlready = currentList.some((m) => m.id === docRef.id);
      const updatedLocal = hasDocIdAlready
        ? currentList.filter((m) => m.id !== tempId)
        : currentList.map((m) =>
            m.id === tempId ? { ...m, id: docRef.id, status: 'DELIVERED' as const } : m
          );
      this.saveLocalMessages(chatId, updatedLocal, true);

      // Notifica o participante
      const chatDoc = await getDoc(doc(db, 'chats', chatId));
      if (chatDoc.exists()) {
        const participants = chatDoc.data().participants || [];
        const receiverId = participants.find((p: string) => p !== senderId);
        if (receiverId) {
          await SocialService.sendNotification(
            receiverId,
            senderId,
            'new_message',
            localMsg.type === 'AUDIO' ? 'enviou uma mensagem de voz.' : 'enviou uma mensagem.'
          );
        }
      }

      await setDoc(doc(db, 'chats', chatId), {
        updatedAt: serverTimestamp(),
        lastMessage: {
          text: localMsg.text,
          senderId,
          createdAt: serverTimestamp(),
        }
      }, { merge: true });
    } catch (e) {
      console.warn('Mensagem salva localmente (Firestore offline/permissão):', e);
    }

    return localMsg;
  },

  async toggleReaction(chatId: string, messageId: string, userId: string, emoji: string) {
    // 1. Atualização local imediata
    const localMsgs = this.getLocalMessages(chatId);
    let updatedEmoji: string | null = emoji;
    const nextMsgs = localMsgs.map((m) => {
      if (m.id === messageId) {
        const reactions = { ...(m.reactions || {}) };
        if (reactions[userId] === emoji) {
          delete reactions[userId];
          updatedEmoji = null;
        } else {
          reactions[userId] = emoji;
        }
        return { ...m, reactions };
      }
      return m;
    });
    this.saveLocalMessages(chatId, nextMsgs, true);

    if (!auth.currentUser) return;

    // 2. Sincroniza com o Firestore
    try {
      const msgRef = doc(db, 'chats', chatId, 'messages', messageId);
      const snap = await getDoc(msgRef);
      if (snap.exists()) {
        const currentReactions = snap.data().reactions || {};
        if (updatedEmoji === null) {
          delete currentReactions[userId];
        } else {
          currentReactions[userId] = updatedEmoji;
        }
        await updateDoc(msgRef, { reactions: currentReactions });
      }
    } catch (e) {
      console.warn('Erro ao sincronizar reação:', e);
    }
  },

  async deleteMessage(chatId: string, messageId: string) {
    // 1. Atualização local imediata
    const localMsgs = this.getLocalMessages(chatId);
    const nextMsgs = localMsgs.map((m) => {
      if (m.id === messageId) {
        return { ...m, deleted: true, text: 'Esta mensagem foi apagada', audioUrl: undefined };
      }
      return m;
    });
    this.saveLocalMessages(chatId, nextMsgs, true);

    if (!auth.currentUser) return;

    // 2. Sincroniza no Firestore
    try {
      const msgRef = doc(db, 'chats', chatId, 'messages', messageId);
      await updateDoc(msgRef, {
        deleted: true,
        text: 'Esta mensagem foi apagada',
      });
    } catch (e) {
      console.warn('Erro ao apagar mensagem no Firestore:', e);
    }
  },

  subscribeToMessages(chatId: string, callback: (messages: ChatMessage[]) => void) {
    // 0. Registra listener em memória para atualizações instantâneas (0ms)
    if (!chatLocalListeners.has(chatId)) {
      chatLocalListeners.set(chatId, new Set());
    }
    chatLocalListeners.get(chatId)!.add(callback);

    // 1. Entrega imediata de dados locais para evitar tela em branco
    const initialLocal = this.getLocalMessages(chatId);
    callback(initialLocal);

    // Sincronização entre abas no mesmo navegador
    const handleStorage = (e: StorageEvent) => {
      if (e.key === `urb_chat_msgs_${chatId}`) {
        callback(this.getLocalMessages(chatId));
      }
    };
    window.addEventListener('storage', handleStorage);

    // 2. Listener em tempo real do Firestore (apenas se autenticado)
    let firestoreUnsub: (() => void) | null = null;
    if (auth.currentUser) {
      try {
        const path = `chats/${chatId}/messages`;
        const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'asc'));
        firestoreUnsub = onSnapshot(
          q,
          (snapshot) => {
            const remoteMsgs: ChatMessage[] = [];
            const remoteTempIds = new Set<string>();
            snapshot.forEach((docSnap) => {
              const data = docSnap.data();
              let parsedDate = new Date();
              if (data.createdAt?.toDate) {
                parsedDate = data.createdAt.toDate();
              } else if (data.createdAt) {
                parsedDate = new Date(data.createdAt);
              }

              if (data.clientTempId) {
                remoteTempIds.add(data.clientTempId);
              }

              remoteMsgs.push({
                id: docSnap.id,
                clientTempId: data.clientTempId,
                senderId: data.senderId,
                senderName: data.senderName,
                text: data.text || '',
                type: data.type || 'TEXT',
                audioUrl: data.audioUrl,
                audioDuration: data.audioDuration,
                replyTo: data.replyTo || null,
                reactions: data.reactions || {},
                status: 'DELIVERED',
                createdAt: parsedDate,
                deleted: !!data.deleted,
              });
            });

            // Mescla com mensagens locais ainda não sincronizadas (evitando duplicar pelo clientTempId)
            const local = this.getLocalMessages(chatId);
            const map = new Map<string, ChatMessage>();

            remoteMsgs.forEach((m) => map.set(m.id, m));
            local.forEach((m) => {
              const alreadySyncedByTempId =
                (m.clientTempId && remoteTempIds.has(m.clientTempId)) ||
                remoteTempIds.has(m.id);
              if (!map.has(m.id) && !alreadySyncedByTempId) {
                map.set(m.id, m);
              }
            });

            const merged = Array.from(map.values()).sort((a, b) => {
              const timeA = new Date(a.createdAt).getTime() || 0;
              const timeB = new Date(b.createdAt).getTime() || 0;
              return timeA - timeB;
            });

            // Salva no cache e notifica listeners diretamente
            this.saveLocalMessages(chatId, merged, false);
            this.notifyLocalListeners(chatId, merged);
          },
          (err) => {
            logFirestoreError(err, OperationType.LIST, path);
            console.warn('Firestore onSnapshot fallback to local storage:', err);
            callback(this.getLocalMessages(chatId));
          }
        );
      } catch (e) {
        console.warn('Erro ao configurar listener do Firestore:', e);
      }
    }

    return () => {
      const set = chatLocalListeners.get(chatId);
      if (set) {
        set.delete(callback);
        if (set.size === 0) {
          chatLocalListeners.delete(chatId);
        }
      }
      window.removeEventListener('storage', handleStorage);
      if (firestoreUnsub) firestoreUnsub();
    };
  }
};
