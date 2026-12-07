import { Capacitor } from '@capacitor/core';
import { db, auth } from '../lib/firebase';
import { 
  GoogleAuthProvider, 
  signInWithPopup,
  signOut, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  updateProfile,
  sendPasswordResetEmail,
  signInWithCredential,
  deleteUser
} from 'firebase/auth';
import { collection, doc, setDoc, getDocs, getDoc, query, where, deleteDoc } from 'firebase/firestore';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { wipeAllLocalAppStorage } from '../utils/cleanReleaseReset';

// ==========================================
// SERVIÇO DE AUTENTICAÇÃO E IDENTIDADE
// ==========================================

export interface AuthUser {
  uid: string; // Equivalente ao playerId
  username: string;
  name?: string;
  avatar?: string;
  email?: string;
  phone?: string;
  accountVerified: boolean;
  authProvider: 'local' | 'google' | 'firebase';
  isNewUser?: boolean;
}

const AUTH_TOKEN_KEY = 'urbanozeiro_auth_token';
const ACCOUNTS_STORE_KEY = 'urbanozeiro_accounts';

// Helper criptográfico para hash seguro de senha em fallback local/Firestore
async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(password + ':' + salt);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Armazenamento local de contas para persistência instantânea e offline-first
function getLocalAccounts(): Record<string, any> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_STORE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalAccount(account: any) {
  try {
    const accounts = getLocalAccounts();
    accounts[account.uid] = account;
    // Também indexa por email e username_lowercase para lookup veloz
    if (account.email) accounts[account.email.toLowerCase()] = account;
    if (account.username_lowercase) accounts[account.username_lowercase] = account;
    localStorage.setItem(ACCOUNTS_STORE_KEY, JSON.stringify(accounts));
  } catch (e) {
    console.warn('Erro ao salvar conta local', e);
  }
}

export const AuthService = {
  async getCurrentUser(): Promise<AuthUser | null> {
    try {
      const savedSession = localStorage.getItem(AUTH_TOKEN_KEY);
      if (!savedSession) return null;
      
      const session = JSON.parse(savedSession) as AuthUser;
      return session;
    } catch {
      return null;
    }
  },

  async login(usernameOrEmail: string, password: string): Promise<AuthUser> {
    const input = usernameOrEmail.trim();
    if (!input) {
      const err = new Error("Por favor, insira seu nome de usuário ou e-mail.");
      (err as any).code = 'auth/invalid-credential';
      throw err;
    }

    let emailToUse = '';
    let resolvedUsername = '';
    let foundAccount: any = null;

    // 1. Resolver identificador
    if (input.includes('@')) {
      emailToUse = input.toLowerCase();
    } else {
      // O usuário digitou nome de usuário: busca no Firestore
      try {
        let q = query(collection(db, 'users'), where('username_lowercase', '==', input.toLowerCase()));
        let querySnapshot = await getDocs(q);
        
        if (querySnapshot.empty) {
          q = query(collection(db, 'users'), where('username', '==', input));
          querySnapshot = await getDocs(q);
        }
        
        if (!querySnapshot.empty) {
          foundAccount = querySnapshot.docs[0].data();
          emailToUse = foundAccount.email || '';
          resolvedUsername = foundAccount.username || input;
        }
      } catch (e) {
        console.warn('Firestore lookup warning:', e);
      }

      // Se não encontrou no Firestore, busca no cache local
      if (!foundAccount) {
        const localAccounts = getLocalAccounts();
        foundAccount = localAccounts[input.toLowerCase()] || null;
        if (foundAccount) {
          emailToUse = foundAccount.email || '';
          resolvedUsername = foundAccount.username || input;
        }
      }

      if (!foundAccount && !emailToUse) {
        const err = new Error("Usuário não encontrado.");
        (err as any).code = 'auth/user-not-found';
        throw err;
      }
    }

    // Se temos apenas emailToUse e ainda não encontramos a conta, busca por email
    if (!foundAccount && emailToUse) {
      try {
        const q = query(collection(db, 'users'), where('email', '==', emailToUse));
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
          foundAccount = querySnapshot.docs[0].data();
          resolvedUsername = foundAccount.username || '';
        }
      } catch (e) {
        console.warn('Firestore email lookup warning:', e);
      }
      if (!foundAccount) {
        const localAccounts = getLocalAccounts();
        foundAccount = localAccounts[emailToUse] || null;
        if (foundAccount) {
          resolvedUsername = foundAccount.username || '';
        }
      }
    }

    // 2. Tentar autenticação via Firebase Auth primeiro
    let fbUser: any = null;
    let operationNotAllowed = false;

    if (emailToUse) {
      try {
        const userCredential = await signInWithEmailAndPassword(auth, emailToUse, password);
        fbUser = userCredential.user;
      } catch (err: any) {
        if (err.code === 'auth/operation-not-allowed') {
          operationNotAllowed = true;
        } else if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
          // Se falhou no Firebase mas a conta tem passwordHash local/Firestore, valida abaixo
          if (!foundAccount || !foundAccount.passwordHash) {
            const errPass = new Error("Senha incorreta.");
            (errPass as any).code = 'auth/wrong-password';
            throw errPass;
          }
        } else if (err.code === 'auth/user-not-found') {
          if (!foundAccount) {
            const errUser = new Error("Usuário ou e-mail não encontrado.");
            (errUser as any).code = 'auth/user-not-found';
            throw errUser;
          }
        } else {
          // Outro erro específico
          if (!foundAccount || !foundAccount.passwordHash) {
            throw err;
          }
        }
      }
    }

    // 3. Se autenticado pelo Firebase Auth com sucesso
    if (fbUser) {
      if (!resolvedUsername) {
        try {
          const userDoc = await getDoc(doc(db, 'users', fbUser.uid));
          if (userDoc.exists() && userDoc.data().username) {
            resolvedUsername = userDoc.data().username;
            foundAccount = userDoc.data();
          } else {
            resolvedUsername = fbUser.displayName || emailToUse.split('@')[0];
          }
        } catch {
          resolvedUsername = fbUser.displayName || emailToUse.split('@')[0];
        }
      }

      const sessionUser: AuthUser = {
        uid: fbUser.uid,
        username: resolvedUsername,
        name: foundAccount?.name || fbUser.displayName || resolvedUsername,
        avatar: foundAccount?.avatar || fbUser.photoURL,
        email: fbUser.email || emailToUse,
        accountVerified: true,
        authProvider: 'firebase',
      };

      localStorage.setItem(AUTH_TOKEN_KEY, JSON.stringify(sessionUser));
      return sessionUser;
    }

    // 4. Se Firebase Auth não permitiu ou conta está registrada no banco de jogadores
    if (foundAccount) {
      // Se a conta foi criada via Google e não possui senha
      if (foundAccount.authProvider === 'google' && !foundAccount.passwordHash) {
        const err = new Error("Esta conta foi criada com o Google. Por favor, clique em 'Continuar com Google'.");
        (err as any).code = 'auth/use-google-signin';
        throw err;
      }

      if (foundAccount.passwordHash && foundAccount.salt) {
        const computedHash = await hashPassword(password, foundAccount.salt);
        if (computedHash !== foundAccount.passwordHash) {
          const err = new Error("Senha incorreta.");
          (err as any).code = 'auth/wrong-password';
          throw err;
        }

        const resolvedUid = foundAccount.uid || foundAccount.id;
        // Garante que contas antigas salvas só localmente também fiquem persistidas no Firestore (sem campos bloqueados pelas rules)
        if (resolvedUid && String(resolvedUid).startsWith('usr_')) {
          const { level: _l, coins: _c, xp: _x, ...safeAccount } = foundAccount;
          setDoc(doc(db, 'users', resolvedUid), safeAccount, { merge: true }).catch(() => {});
        }

        const sessionUser: AuthUser = {
          uid: resolvedUid,
          username: foundAccount.username || resolvedUsername,
          name: foundAccount.name || foundAccount.username,
          avatar: foundAccount.avatar,
          email: foundAccount.email || emailToUse,
          accountVerified: true,
          authProvider: 'local',
        };

        localStorage.setItem(AUTH_TOKEN_KEY, JSON.stringify(sessionUser));
        return sessionUser;
      }
    }

    if (operationNotAllowed) {
      const err = new Error("Conta não encontrada com este usuário ou e-mail. Se você entrou antes pelo Google, clique em 'Continuar com Google'; se é novo, clique em 'Criar nova conta'.");
      (err as any).code = 'auth/user-not-found';
      throw err;
    }

    const errNotFound = new Error("Usuário ou e-mail não encontrado.");
    (errNotFound as any).code = 'auth/user-not-found';
    throw errNotFound;
  },

  async checkRegistrationAvailability(username: string, email: string): Promise<{ cleanUsername: string; cleanEmail: string }> {
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanUsername.includes(' ') || cleanUsername.includes('@') || cleanUsername.length < 3) {
      const err = new Error("Nome de usuário inválido. Deve ter pelo menos 3 caracteres e não conter espaços ou @.");
      (err as any).code = 'auth/invalid-username';
      throw err;
    }

    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      const err = new Error("Formato de e-mail inválido.");
      (err as any).code = 'auth/invalid-email';
      throw err;
    }

    try {
      const q1 = query(collection(db, 'users'), where('username_lowercase', '==', cleanUsername.toLowerCase()));
      const snap1 = await getDocs(q1);
      if (!snap1.empty) {
        const err = new Error("Este nome de usuário já está em uso.");
        (err as any).code = 'auth/username-already-in-use';
        throw err;
      }
    } catch (e: any) {
      if (e.code === 'auth/username-already-in-use') throw e;
    }

    const localAccounts = getLocalAccounts();
    if (localAccounts[cleanUsername.toLowerCase()]) {
      const err = new Error("Este nome de usuário já está em uso.");
      (err as any).code = 'auth/username-already-in-use';
      throw err;
    }

    try {
      const qEmail = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const snapEmail = await getDocs(qEmail);
      if (!snapEmail.empty) {
        const err = new Error("Este e-mail já está cadastrado.");
        (err as any).code = 'auth/email-already-in-use';
        throw err;
      }
    } catch (e: any) {
      if (e.code === 'auth/email-already-in-use') throw e;
    }

    if (localAccounts[cleanEmail]) {
      const err = new Error("Este e-mail já está cadastrado.");
      (err as any).code = 'auth/email-already-in-use';
      throw err;
    }

    return { cleanUsername, cleanEmail };
  },

  async register(
    username: string,
    email: string,
    password: string
  ): Promise<AuthUser> {
    if (password.length < 6) {
      const err = new Error("A senha deve ter pelo menos 6 caracteres.");
      (err as any).code = 'auth/weak-password';
      throw err;
    }

    const { cleanUsername, cleanEmail } = await this.checkRegistrationAvailability(username, email);

    let fbUser: any = null;
    let useLocalProvider = false;

    try {
      // 2. Tentar criar conta no Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      fbUser = userCredential.user;
    } catch (err: any) {
      if (err.code === 'auth/operation-not-allowed') {
        // Firebase Console não habilitou provedor de senha -> Motor de Contas de Jogador persistido no Firestore
        useLocalProvider = true;
      } else if (err.code === 'auth/email-already-in-use') {
        const errExist = new Error("Este e-mail já está cadastrado.");
        (errExist as any).code = 'auth/email-already-in-use';
        throw errExist;
      } else {
        throw err;
      }
    }

    const uniqueAvatar = `https://api.dicebear.com/7.x/bottts/svg?seed=${cleanUsername}`;
    const startingBio = 'Patinador urbano explorando a cidade e conquistando zonas!';
    const salt = Math.random().toString(36).substring(2, 10);
    const passwordHash = await hashPassword(password, salt);

    if (!useLocalProvider && fbUser) {
      try {
        await updateProfile(fbUser, { displayName: cleanUsername });
      } catch (e) {
        console.warn('Could not updateProfile in Firebase Auth', e);
      }

      // Salvar registro de usuário no Firestore respeitando estritamente firestore.rules (sem campos de servidor como level/coins/xp)
      const newUserData = {
        uid: fbUser.uid,
        id: fbUser.uid,
        username: cleanUsername,
        username_lowercase: cleanUsername.toLowerCase(),
        name: cleanUsername,
        email: cleanEmail,
        passwordHash,
        salt,
        avatar: uniqueAvatar,
        bio: startingBio,
        totalKm: 0,
        createdAt: new Date().toISOString(),
        authProvider: 'firebase'
      };

      try {
        await setDoc(doc(db, 'users', fbUser.uid), newUserData, { merge: true });
      } catch (e) {
        console.error('Erro ao salvar no Firestore:', e);
      }

      saveLocalAccount(newUserData);

      const sessionUser: AuthUser = {
        uid: fbUser.uid,
        username: cleanUsername,
        name: cleanUsername,
        avatar: uniqueAvatar,
        email: cleanEmail,
        accountVerified: true,
        authProvider: 'firebase',
        isNewUser: true,
      };
      
      localStorage.setItem(AUTH_TOKEN_KEY, JSON.stringify(sessionUser));
      return sessionUser;
    }

    // 3. Motor de Contas de Jogador persistido no Firestore (sem campos protegidos pelo servidor)
    const playerId = 'usr_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 7);

    const localUserData = {
      uid: playerId,
      id: playerId,
      username: cleanUsername,
      username_lowercase: cleanUsername.toLowerCase(),
      name: cleanUsername,
      email: cleanEmail,
      passwordHash,
      salt,
      avatar: uniqueAvatar,
      bio: startingBio,
      totalKm: 0,
      createdAt: new Date().toISOString(),
      authProvider: 'local'
    };

    try {
      await setDoc(doc(db, 'users', playerId), localUserData, { merge: true });
    } catch (e) {
      console.warn('Aviso: erro ao sincronizar nova conta no Firestore:', e);
    }

    saveLocalAccount(localUserData);

    const sessionUser: AuthUser = {
      uid: playerId,
      username: cleanUsername,
      name: cleanUsername,
      avatar: uniqueAvatar,
      email: cleanEmail,
      accountVerified: true,
      authProvider: 'local',
      isNewUser: true,
    };

    localStorage.setItem(AUTH_TOKEN_KEY, JSON.stringify(sessionUser));
    return sessionUser;
  },

  async logout(): Promise<void> {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem('urbanozeiro_user');
    try { await signOut(auth); } catch(e) {}
    try { await FirebaseAuthentication.signOut(); } catch(e) {}
  },

  async deleteCurrentAccount(currentUserId?: string): Promise<void> {
    const fbUser = auth.currentUser;
    const uid = fbUser?.uid || currentUserId;

    if (uid && fbUser) {
      // 1. Apaga publicações do próprio usuário permitidas pelas firestore.rules
      try {
        const postsSnap = await getDocs(query(collection(db, 'posts'), where('playerId', '==', uid)));
        await Promise.all(postsSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      } catch {}

      // 2. Apaga vínculos sociais do próprio usuário
      try {
        const followersSnap = await getDocs(query(collection(db, 'followers'), where('followerId', '==', uid)));
        await Promise.all(followersSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      } catch {}

      try {
        const friendsSnap = await getDocs(query(collection(db, 'friends'), where('participants', 'array-contains', uid)));
        await Promise.all(friendsSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      } catch {}

      try {
        const reqSnap = await getDocs(query(collection(db, 'friendRequests'), where('receiverId', '==', uid)));
        await Promise.all(reqSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      } catch {}

      try {
        const notifSnap = await getDocs(query(collection(db, 'notifications'), where('recipientId', '==', uid)));
        await Promise.all(notifSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      } catch {}

      try {
        const clansSnap = await getDocs(query(collection(db, 'clans'), where('leaderId', '==', uid)));
        await Promise.all(
          clansSnap.docs
            .filter((d) => (d.data().memberCount || 1) <= 1)
            .map((d) => deleteDoc(d.ref).catch(() => {}))
        );
      } catch {}

      // 3. Limpa identificadores do perfil no Firestore para permitir novo cadastro do 0
      try {
        await setDoc(
          doc(db, 'users', uid),
          {
            username: '',
            username_lowercase: '',
            email: '',
            name: 'Conta Removida',
            avatar: '',
            bio: '',
            deleted: true,
          },
          { merge: true }
        );
      } catch {}

      // 4. Exclui o usuário no Firebase Authentication
      try {
        await deleteUser(fbUser);
      } catch (err: any) {
        if (err?.code === 'auth/requires-recent-login') {
          const reauthErr = new Error('Por segurança, saia e entre novamente antes de excluir definitivamente esta conta.');
          (reauthErr as any).code = 'auth/requires-recent-login';
          throw reauthErr;
        }
        throw err;
      }
    } else if (uid && String(uid).startsWith('usr_')) {
      try {
        await setDoc(
          doc(db, 'users', uid),
          {
            username: '',
            username_lowercase: '',
            email: '',
            name: 'Conta Removida',
            avatar: '',
            bio: '',
            deleted: true,
          },
          { merge: true }
        );
      } catch {}
    }

    // 5. Remove todos os dados locais, cache, publicações offline e sessões
    await wipeAllLocalAppStorage(true);
    try { await signOut(auth); } catch {}
    try { await FirebaseAuthentication.signOut(); } catch {}
  },

  async loginWithGoogle(): Promise<AuthUser> {
    let fbUser: any;
    
    if (Capacitor.isNativePlatform()) {
      const result = await FirebaseAuthentication.signInWithGoogle();
      const credential = GoogleAuthProvider.credential(result.credential?.idToken);
      const userCredential = await signInWithCredential(auth, credential);
      fbUser = userCredential.user;
    } else {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      fbUser = result.user;
    }
    
    // Consulta o documento no Firestore ESPECÍFICO deste UID
    const userDocRef = doc(db, 'users', fbUser.uid);
    let userDocSnap: any = null;
    try {
      userDocSnap = await getDoc(userDocRef);
    } catch (e) {
      console.warn('Erro ao consultar documento de usuário:', e);
    }
    
    const email = (fbUser.email || '').toLowerCase();
    const displayName = fbUser.displayName || 'Patinador Google';
    // Se a conta Google tiver foto, usa a foto dela; se não tiver, gera um avatar único pelo UID
    const photoURL = fbUser.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${fbUser.uid}`;

    let username = '';
    let bio = 'Patinador urbano explorando a cidade e conquistando zonas!';
    let avatar = photoURL;
    let name = displayName;
    let isNewUser = false;

    if (userDocSnap && userDocSnap.exists() && !userDocSnap.data()?.deleted) {
      const existingData = userDocSnap.data();
      username = existingData.username || displayName.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
      bio = existingData.bio !== undefined ? existingData.bio : bio;
      avatar = existingData.avatar || photoURL;
      name = existingData.name || displayName;

      if ((!existingData.avatar && photoURL) || (!existingData.email && email)) {
        setDoc(userDocRef, { avatar: avatar, name: name, email }, { merge: true }).catch(() => {});
      }
    } else {
      isNewUser = true;
      const baseClean = displayName.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '') || (email ? email.split('@')[0] : 'jogador');
      username = baseClean.length >= 3 ? baseClean : `player_${fbUser.uid.slice(0, 5)}`;

      // Sem campos protegidos pelas rules (level, coins, xp) para garantir gravação no Firestore
      const newGoogleUserData = {
        uid: fbUser.uid,
        id: fbUser.uid,
        username: username,
        username_lowercase: username.toLowerCase(),
        name: displayName,
        email: email,
        avatar: photoURL,
        bio: bio,
        totalKm: 0,
        deleted: false,
        createdAt: new Date().toISOString(),
        authProvider: 'google'
      };

      try {
        await setDoc(userDocRef, newGoogleUserData, { merge: true });
      } catch (e) {
        console.error('Erro ao registrar novo usuário Google no Firestore:', e);
      }

      saveLocalAccount(newGoogleUserData);
    }

    const sessionUser: AuthUser = {
      uid: fbUser.uid,
      username: username,
      name: name,
      avatar: avatar,
      email: email || undefined,
      accountVerified: true,
      authProvider: 'google',
      isNewUser,
    };
        
    localStorage.setItem(AUTH_TOKEN_KEY, JSON.stringify(sessionUser));
    return sessionUser;
  },

  async requestPasswordReset(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email);
  }
};
