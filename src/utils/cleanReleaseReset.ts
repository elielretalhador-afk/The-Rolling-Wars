import { clear as idbClear } from 'idb-keyval';
import { signOut } from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth } from '../lib/firebase';
import { CacheManager } from '../services/cache';

export const CLEAN_EPOCH_KEY = 'urbanozeiro_clean_epoch';
export const CLEAN_EPOCH_VALUE = 'beta_clean_v1';

let cleanBootPromise: Promise<void> | null = null;

function removePrefixedLocalStorageKeys(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && (key.startsWith('urbanozeiro_') || key.startsWith('urb_'))) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch (e) {
    console.warn('[CleanReset] Falha ao limpar localStorage:', e);
  }
}

export async function wipeAllLocalAppStorage(preserveCleanEpoch: boolean = true): Promise<void> {
  removePrefixedLocalStorageKeys();
  if (preserveCleanEpoch && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CLEAN_EPOCH_KEY, CLEAN_EPOCH_VALUE);
    } catch {
      // ignore
    }
  }
  try {
    CacheManager.clear();
  } catch {
    // ignore
  }
  try {
    await idbClear();
  } catch (e) {
    console.warn('[CleanReset] Falha ao limpar IndexedDB:', e);
  }
}

/**
 * Executa uma limpeza única de dados locais e desvincula sessões antigas
 * quando o app entra na versão limpa de lançamento/teste (beta_clean_v1).
 */
export function runCleanReleaseResetIfNeeded(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;

  try {
    const currentEpoch = window.localStorage.getItem(CLEAN_EPOCH_KEY);
    if (currentEpoch === CLEAN_EPOCH_VALUE) {
      return false;
    }

    // 1. Limpa síncronamente todas as chaves locais antigas antes da montagem do React
    removePrefixedLocalStorageKeys();
    window.localStorage.setItem(CLEAN_EPOCH_KEY, CLEAN_EPOCH_VALUE);
    try {
      CacheManager.clear();
    } catch {
      // ignore
    }

    // 2. Desvincula sessões persistidas no IndexedDB e Firebase Auth
    cleanBootPromise = (async () => {
      try {
        await idbClear();
      } catch (e) {
        console.warn('[CleanReset] Falha ao limpar IndexedDB no boot:', e);
      }
      try {
        await signOut(auth);
      } catch {
        // ignore if already signed out
      }
      try {
        await FirebaseAuthentication.signOut();
      } catch {
        // ignore on web
      }
      removePrefixedLocalStorageKeys();
      window.localStorage.setItem(CLEAN_EPOCH_KEY, CLEAN_EPOCH_VALUE);
    })();

    return true;
  } catch (e) {
    console.warn('[CleanReset] Erro durante verificação inicial de limpeza:', e);
    return false;
  }
}

export async function awaitCleanReleaseReset(): Promise<void> {
  if (cleanBootPromise) {
    try {
      await cleanBootPromise;
    } catch {
      // ignore
    }
  }
}
