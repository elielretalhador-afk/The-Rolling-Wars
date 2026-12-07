import { db, storage, auth, logFirestoreError, OperationType } from './firebase';
import {
  collection,
  addDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { set as idbSet } from 'idb-keyval';
import { Activity } from '../types';

const MAX_FIRESTORE_DATAURL_CHARS = 680_000; // ~500KB binary, safely below Firestore 1MB doc limit

const readFileAsDataURL = (file: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

const canvasToBlob = (canvas: HTMLCanvasElement, quality: number): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Falha ao gerar blob da imagem'));
      },
      'image/jpeg',
      quality
    );
  });
};

export const compressImageForFeed = async (
  file: File
): Promise<{ blob: Blob; dataUrl: string }> => {
  // Se for GIF animado pequeno, preserva o formato original
  if (file.type === 'image/gif' && file.size <= 450 * 1024) {
    const dataUrl = await readFileAsDataURL(file);
    return { blob: file, dataUrl };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível decodificar a imagem'));
      el.src = objectUrl;
    });

    const dimensionSteps = [1280, 960, 720];
    const qualitySteps = [0.82, 0.72, 0.6, 0.48];

    for (const maxDim of dimensionSteps) {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
      const height = Math.max(1, Math.round((img.naturalHeight || 800) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;

      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualitySteps) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= MAX_FIRESTORE_DATAURL_CHARS) {
          const blob = await canvasToBlob(canvas, quality);
          return { blob, dataUrl };
        }
      }
    }

    // Último recurso: redimensionamento compacto 640px
    const scale = Math.min(1, 640 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 640) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 640) * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.45);
      const blob = await canvasToBlob(canvas, 0.45);
      return { blob, dataUrl };
    }
  } catch (err) {
    console.warn('Falha na compressão via canvas, tentando leitura direta:', err);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  if (file.size <= 500 * 1024) {
    const dataUrl = await readFileAsDataURL(file);
    return { blob: file, dataUrl };
  }
  throw new Error('A imagem é muito grande ou não pôde ser processada.');
};

const mapDocToActivity = (docId: string, data: any): Activity => {
  const rawMedia = typeof data.mediaUrl === 'string' ? data.mediaUrl : null;
  // Nunca propaga URLs blob: efêmeras vindas do banco remoto (elas não funcionam em outros dispositivos)
  const safeMediaUrl = rawMedia && !rawMedia.startsWith('blob:') ? rawMedia : undefined;

  let createdAtIso: string;
  if (data.createdAt?.toDate) {
    createdAtIso = data.createdAt.toDate().toISOString();
  } else if (typeof data.createdAt === 'string' && data.createdAt) {
    createdAtIso = data.createdAt;
  } else if (typeof data.createdAt === 'number') {
    createdAtIso = new Date(data.createdAt).toISOString();
  } else {
    createdAtIso = new Date().toISOString();
  }

  return {
    id: docId,
    playerId: data.playerId,
    authId: data.authId || data.playerId,
    playerNickname: data.playerNickname || 'Patinador',
    playerAvatar: data.playerAvatar || '',
    type: data.type || 'TEXT',
    visibility: data.visibility || 'PUBLIC',
    title: data.title || data.playerNickname || 'Patinador',
    description: data.description || '',
    mediaUrl: safeMediaUrl,
    metadata: data.metadata || undefined,
    createdAt: createdAtIso,
    likesCount: data.likesCount || 0,
    commentsCount: data.commentsCount || 0,
  } as Activity;
};

export const publishPost = async (
  text: string,
  mediaFile: File | null,
  user: any,
  metadata?: any
) => {
  if (!auth.currentUser) throw new Error('Usuário não autenticado');

  let mediaUrl: string | null = null;
  let mediaType: 'IMAGE' | 'VIDEO' | null = null;
  let blobForCache: Blob | null = mediaFile;

  if (mediaFile) {
    const isVideo = mediaFile.type.startsWith('video');
    mediaType = isVideo ? 'VIDEO' : 'IMAGE';

    if (isVideo) {
      // Vídeos precisam do Firebase Storage (não cabem em Data URL dentro de doc Firestore de 1MB)
      const ext = (mediaFile.name.split('.').pop() || 'mp4').toLowerCase();
      const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
      const storageRef = ref(storage, `posts/${auth.currentUser.uid}/${fileName}`);

      const uploadPromise = uploadBytes(storageRef, mediaFile, {
        contentType: mediaFile.type,
      }).then((res) => getDownloadURL(res.ref));

      const timeoutPromise = new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Tempo limite ao enviar vídeo para o Storage')), 20000)
      );

      mediaUrl = await Promise.race([uploadPromise, timeoutPromise]);
    } else {
      // Imagens: sempre comprime primeiro para garantir envio rápido e fallback universal em Data URL
      const compressed = await compressImageForFeed(mediaFile);
      blobForCache = compressed.blob;

      try {
        const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`;
        const storageRef = ref(storage, `posts/${auth.currentUser.uid}/${fileName}`);

        const uploadPromise = uploadBytes(storageRef, compressed.blob, {
          contentType: compressed.blob.type || 'image/jpeg',
        }).then((res) => getDownloadURL(res.ref));

        const timeoutPromise = new Promise<string>((_, reject) =>
          setTimeout(() => reject(new Error('Storage upload timeout')), 7000)
        );

        mediaUrl = await Promise.race([uploadPromise, timeoutPromise]);
      } catch (storageErr) {
        console.warn('Firebase Storage indisponível ou lento, incorporando imagem otimizada no Firestore:', storageErr);
        mediaUrl = compressed.dataUrl;
      }
    }
  }

  const postType = mediaType || 'TEXT';

  const postData = {
    playerId: auth.currentUser.uid,
    authId: auth.currentUser.uid,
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

  let docRef;
  try {
    docRef = await addDoc(collection(db, 'posts'), postData);
  } catch (err) {
    logFirestoreError(err, OperationType.CREATE, 'posts');
    throw err;
  }

  // Cache local em IndexedDB para abertura instantânea
  if (blobForCache) {
    try {
      await idbSet(`urb_media_${docRef.id}`, blobForCache);
    } catch (idbErr) {
      console.warn('Erro ao salvar mídia em IndexedDB:', idbErr);
    }
  }

  return {
    id: docRef.id,
    ...postData,
    metadata: metadata || undefined,
    mediaUrl: mediaUrl || undefined,
    createdAt: new Date().toISOString(),
  } as unknown as Activity;
};

export const fetchFeed = async (): Promise<Activity[]> => {
  try {
    const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(50));
    const querySnapshot = await getDocs(q);

    const posts: Activity[] = [];
    querySnapshot.forEach((docSnap) => {
      posts.push(mapDocToActivity(docSnap.id, docSnap.data()));
    });

    return posts;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, 'posts');
    return [];
  }
};

export const subscribeToFeed = (
  onPosts: (posts: Activity[]) => void,
  onError?: (err: unknown) => void
) => {
  const q = query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const posts: Activity[] = [];
      snapshot.forEach((docSnap) => {
        posts.push(mapDocToActivity(docSnap.id, docSnap.data()));
      });
      onPosts(posts);
    },
    (err) => {
      logFirestoreError(err, OperationType.LIST, 'posts');
      onError?.(err);
    }
  );
};
