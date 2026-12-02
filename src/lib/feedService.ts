import { db, storage, auth } from './firebase';
import { collection, addDoc, getDocs, query, orderBy, limit, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { set as idbSet } from 'idb-keyval';
import { Activity } from '../types';

const readFileAsDataURL = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

export const publishPost = async (
  text: string, 
  mediaFile: File | null, 
  user: any,
  metadata?: any
) => {
  if (!auth.currentUser) throw new Error("Usuário não autenticado");

  let mediaUrl: string | null = null;
  let mediaType: 'IMAGE' | 'VIDEO' | null = null;
  let localBlobUrl: string | null = null;

  if (mediaFile) {
    const isVideo = mediaFile.type.startsWith('video');
    mediaType = isVideo ? 'VIDEO' : 'IMAGE';
    localBlobUrl = URL.createObjectURL(mediaFile);

    // Tenta upload no Firebase Storage com timeout estrito de 2.5s
    // para evitar loop infinito em conexões instáveis ou storage não provisionado
    try {
      const ext = (mediaFile.name.split('.').pop() || (isVideo ? 'mp4' : 'jpg')).toLowerCase();
      const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
      const storageRef = ref(storage, `posts/${auth.currentUser.uid}/${fileName}`);
      
      const uploadPromise = uploadBytes(storageRef, mediaFile, {
        contentType: mediaFile.type,
      }).then((res) => getDownloadURL(res.ref));

      const timeoutPromise = new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Storage upload timeout')), 2500)
      );

      mediaUrl = await Promise.race([uploadPromise, timeoutPromise]);
    } catch (storageErr) {
      console.warn('Firebase Storage indisponível ou com timeout, utilizando armazenamento local otimizado:', storageErr);
      
      // Fallback para imagens de até 800KB: Data URL incorporado no Firestore
      if (!isVideo && mediaFile.size <= 800 * 1024) {
        try {
          mediaUrl = await readFileAsDataURL(mediaFile);
        } catch (_) {
          mediaUrl = localBlobUrl;
        }
      } else {
        mediaUrl = localBlobUrl;
      }
    }
  }

  const postType = mediaType || 'TEXT';

  const postData = {
    playerId: auth.currentUser.uid,
    playerNickname: user.nickname || 'Patinador',
    playerAvatar: user.avatar || '',
    type: postType,
    visibility: 'PUBLIC',
    title: user.nickname || 'Patinador',
    description: text || '',
    mediaUrl: mediaUrl,
    metadata: metadata || null,
    createdAt: serverTimestamp(),
    likesCount: 0,
    commentsCount: 0,
  };

  const docRef = await addDoc(collection(db, 'posts'), postData);
  
  // Persiste a mídia no IndexedDB para que o vídeo/foto nunca desapareça no reload
  if (mediaFile) {
    try {
      await idbSet(`urb_media_${docRef.id}`, mediaFile);
    } catch (idbErr) {
      console.warn('Erro ao salvar mídia em IndexedDB:', idbErr);
    }
  }

  // Retorna a atividade com URL local utilizável imediatamente
  return {
    id: docRef.id,
    ...postData,
    metadata: metadata || undefined,
    mediaUrl: localBlobUrl || mediaUrl,
    createdAt: new Date().toISOString(),
  } as unknown as Activity; 
};

export const fetchFeed = async () => {
  try {
    const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(50));
    const querySnapshot = await getDocs(q);
    
    const posts: Activity[] = [];
    querySnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      posts.push({
        id: docSnap.id,
        playerId: data.playerId,
        playerNickname: data.playerNickname || 'Patinador',
        playerAvatar: data.playerAvatar || '',
        type: data.type || 'TEXT',
        visibility: data.visibility || 'PUBLIC',
        title: data.title || data.playerNickname || 'Patinador',
        description: data.description || '',
        mediaUrl: data.mediaUrl || null,
        metadata: data.metadata || undefined,
        createdAt: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
        likesCount: data.likesCount || 0,
        commentsCount: data.commentsCount || 0,
      } as Activity);
    });
    
    return posts;
  } catch (err) {
    console.warn('Erro ao buscar feed do Firestore:', err);
    return [];
  }
};
