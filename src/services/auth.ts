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
  signInWithCredential
} from 'firebase/auth';
import { collection, doc, setDoc, getDocs, getDoc, query, where } from 'firebase/firestore';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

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
        authProvider: 'firebase'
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

        const sessionUser: AuthUser = {
          uid: foundAccount.uid || foundAccount.id,
          username: foundAccount.username || resolvedUsername,
          name: foundAccount.name || foundAccount.username,
          avatar: foundAccount.avatar,
          email: foundAccount.email || emailToUse,
          accountVerified: true,
          authProvider: 'local'
        };

        localStorage.setItem(AUTH_TOKEN_KEY, JSON.stringify(sessionUser));
        return sessionUser;
      }
    }

    if (operationNotAllowed) {
      const err = new Error("O provedor E-mail/Senha precisa ser ativado no Firebase ou utilize 'Continuar com Google'.");
      (err as any).code = 'auth/operation-not-allowed';
      throw err;
    }

    const errNotFound = new Error("Usuário ou e-mail não encontrado.");
    (errNotFound as any).code = 'auth/user-not-found';
    throw errNotFound;
  },

  async register(username: string, email: string, password: string): Promise<AuthUser> {
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    // 0. Validar nome de usuário
    if (cleanUsername.includes(' ') || cleanUsername.includes('@') || cleanUsername.length < 3) {
      const err = new Error("Nome de usuário inválido. Deve ter pelo menos 3 caracteres e não conter espaços ou @.");
      (err as any).code = 'auth/invalid-username';
      throw err;
    }

    // Validar e-mail básico
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      const err = new Error("Formato de e-mail inválido.");
      (err as any).code = 'auth/invalid-email';
      throw err;
    }

    // Validar senha
    if (password.length < 6) {
      const err = new Error("A senha deve ter pelo menos 6 caracteres.");
      (err as any).code = 'auth/weak-password';
      throw err;
    }
    
    // 1. Verificar se o nome de usuário já está em uso no Firestore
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

    // Verificar no cache de contas locais
    const localAccounts = getLocalAccounts();
    if (localAccounts[cleanUsername.toLowerCase()]) {
      const err = new Error("Este nome de usuário já está em uso.");
      (err as any).code = 'auth/username-already-in-use';
      throw err;
    }

    // Verificar se o e-mail já existe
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

    let fbUser: any = null;
    let useLocalProvider = false;

    try {
      // 2. Tentar criar conta no Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      fbUser = userCredential.user;
    } catch (err: any) {
      if (err.code === 'auth/operation-not-allowed') {
        // Firebase Console não habilitou provedor de senha -> Ativar Motor de Contas de Jogador nativo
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

    if (!useLocalProvider && fbUser) {
      // Atualizar displayName no Firebase Auth
      try {
        await updateProfile(fbUser, { displayName: cleanUsername });
      } catch (e) {
        console.warn('Could not updateProfile in Firebase Auth', e);
      }

      // Salvar registro de usuário único e isolado no Firestore
      const newUserData = {
        uid: fbUser.uid,
        id: fbUser.uid,
        username: cleanUsername,
        username_lowercase: cleanUsername.toLowerCase(),
        name: cleanUsername,
        email: cleanEmail,
        avatar: uniqueAvatar,
        bio: startingBio,
        level: 1,
        totalKm: 0,
        coins: 100,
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
        authProvider: 'firebase'
      };
      
      localStorage.setItem(AUTH_TOKEN_KEY, JSON.stringify(sessionUser));
      return sessionUser;
    }

    // 3. Fallback inteligente quando Email/Password está desativado no Firebase
    const salt = Math.random().toString(36).substring(2, 10);
    const passwordHash = await hashPassword(password, salt);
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
      level: 1,
      totalKm: 0,
      coins: 100,
      createdAt: new Date().toISOString(),
      authProvider: 'local'
    };

    // Salvar no Firestore com permissão usr_
    try {
      await setDoc(doc(db, 'users', playerId), localUserData);
    } catch (e) {
      console.warn('Aviso: Firestore offline ou regras pendentes, salvo localmente:', e);
    }

    // Salvar no armazenamento local de contas
    saveLocalAccount(localUserData);

    const sessionUser: AuthUser = {
      uid: playerId,
      username: cleanUsername,
      name: cleanUsername,
      avatar: uniqueAvatar,
      email: cleanEmail,
      accountVerified: true,
      authProvider: 'local'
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
    
    const email = fbUser.email || '';
    const displayName = fbUser.displayName || 'Patinador Google';
    // Se a conta Google tiver foto, usa a foto dela; se não tiver, gera um avatar único pelo UID
    const photoURL = fbUser.photoURL || `https://api.dicebear.com/7.x/bottts/svg?seed=${fbUser.uid}`;

    let username = '';
    let bio = 'Patinador urbano explorando a cidade e conquistando zonas!';
    let avatar = photoURL;
    let name = displayName;

    if (userDocSnap && userDocSnap.exists()) {
      const existingData = userDocSnap.data();
      username = existingData.username || displayName.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
      bio = existingData.bio !== undefined ? existingData.bio : bio;
      // Se o usuário tem avatar personalizado no Firestore, preserva; se não, usa a foto do Google
      avatar = existingData.avatar || photoURL;
      name = existingData.name || displayName;

      // Se no Firestore ainda faltavam foto ou nome, atualiza de forma não-destrutiva
      if (!existingData.avatar && photoURL) {
        setDoc(userDocRef, { avatar: photoURL, name: displayName, email }, { merge: true }).catch(() => {});
      }
    } else {
      // Novo jogador entrando com Google pela primeira vez!
      // Gera apelido limpo e único sem espaços
      const baseClean = displayName.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '') || (email ? email.split('@')[0] : 'jogador');
      username = baseClean.length >= 3 ? baseClean : `player_${fbUser.uid.slice(0, 5)}`;
      
      const newGoogleUserData = {
        uid: fbUser.uid,
        id: fbUser.uid,
        username: username,
        username_lowercase: username.toLowerCase(),
        name: displayName,
        email: email,
        avatar: photoURL,
        bio: bio,
        level: 1,
        totalKm: 0,
        coins: 100,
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
      authProvider: 'google'
    };
        
    localStorage.setItem(AUTH_TOKEN_KEY, JSON.stringify(sessionUser));
    return sessionUser;
  },

  async requestPasswordReset(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email);
  }
};
