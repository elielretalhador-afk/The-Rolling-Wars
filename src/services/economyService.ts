import { db, auth, functions, logFirestoreError, OperationType } from '../lib/firebase';
import { collection, doc, getDoc, onSnapshot, query, orderBy } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { VirtualWallet, Chest, CurrencyTransaction, ShopItem, InventoryItem, ProfileCosmetics } from '../types';

export class EconomyService {
  static async getWallet(userId: string): Promise<VirtualWallet | null> {
    try {
      const docRef = doc(db, 'users', userId, 'wallet', 'main');
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return snap.data() as VirtualWallet;
      }
      return null;
    } catch (e) {
      console.error('Error fetching wallet:', e);
      return null;
    }
  }

  static subscribeToWallet(userId: string, callback: (wallet: VirtualWallet | null) => void) {
    if (!auth.currentUser || auth.currentUser.uid !== userId) {
      callback(null);
      return () => {};
    }
    const path = `users/${userId}/wallet/main`;
    const docRef = doc(db, 'users', userId, 'wallet', 'main');
    return onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          callback(snap.data() as VirtualWallet);
        } else {
          callback(null);
        }
      },
      (error) => {
        logFirestoreError(error, OperationType.GET, path);
        callback(null);
      }
    );
  }
  
  static subscribeToTransactions(userId: string, callback: (transactions: CurrencyTransaction[]) => void) {
    if (!auth.currentUser || auth.currentUser.uid !== userId) {
      callback([]);
      return () => {};
    }
    const path = `users/${userId}/walletTransactions`;
    const q = query(
      collection(db, 'users', userId, 'walletTransactions'),
      orderBy('timestamp', 'desc')
    );
    return onSnapshot(
      q,
      (snap) => {
        const transactions = snap.docs.map((d) => d.data() as CurrencyTransaction);
        callback(transactions);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, path);
        callback([]);
      }
    );
  }

  static subscribeToChests(userId: string, callback: (chests: Chest[]) => void) {
    if (!auth.currentUser || auth.currentUser.uid !== userId) {
      callback([]);
      return () => {};
    }
    const path = `users/${userId}/chests`;
    const q = query(
      collection(db, 'users', userId, 'chests'),
      orderBy('createdAt', 'desc')
    );
    return onSnapshot(
      q,
      (snap) => {
        const chests = snap.docs.map((d) => d.data() as Chest);
        callback(chests);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, path);
        callback([]);
      }
    );
  }

  static async openChest(chestId: string): Promise<{ success: boolean; reward?: any }> {
    try {
      const openChestFn = httpsCallable(functions, 'openChest');
      const result = await openChestFn({ chestId });
      return result.data as any;
    } catch (e) {
      console.error('Error opening chest:', e);
      return { success: false };
    }
  }
  
  static async debugGrantCoins(amount: number): Promise<{ success: boolean }> {
      try {
        const debugGrantFn = httpsCallable(functions, 'debugGrantCoins');
        const result = await debugGrantFn({ amount });
        return result.data as any;
      } catch (e) {
          return { success: false };
      }
  }

  static subscribeToShopItems(callback: (items: ShopItem[]) => void) {
    if (!auth.currentUser) {
      callback([]);
      return () => {};
    }
    const q = query(collection(db, 'shopItems'), orderBy('price', 'asc'));
    return onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as ShopItem);
        callback(items);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, 'shopItems');
        callback([]);
      }
    );
  }

  static subscribeToInventory(userId: string, callback: (items: InventoryItem[]) => void) {
    if (!auth.currentUser || auth.currentUser.uid !== userId) {
      callback([]);
      return () => {};
    }
    const path = `users/${userId}/inventory`;
    const q = query(collection(db, 'users', userId, 'inventory'));
    return onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as InventoryItem);
        callback(items);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, path);
        callback([]);
      }
    );
  }

  static subscribeToProfileCosmetics(userId: string, callback: (equipped: ProfileCosmetics | null) => void) {
    if (!userId || userId === 'temp' || userId === 'usr_guest') {
      callback(null);
      return () => {};
    }
    const path = `users/${userId}/profile/cosmetics`;
    const docRef = doc(db, 'users', userId, 'profile', 'cosmetics');
    return onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          callback(snap.data() as ProfileCosmetics);
        } else {
          callback(null);
        }
      },
      (error) => {
        logFirestoreError(error, OperationType.GET, path);
        callback(null);
      }
    );
  }

  static async purchaseShopItem(itemId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const purchaseFn = httpsCallable(functions, 'purchaseShopItem');
      const result = await purchaseFn({ itemId });
      return result.data as any;
    } catch (e: any) {
      console.error('Error purchasing item:', e);
      return { success: false, error: e.message };
    }
  }

  static async equipCosmetic(itemId: string, category: string): Promise<{ success: boolean; error?: string }> {
    try {
      const equipFn = httpsCallable(functions, 'equipCosmetic');
      const result = await equipFn({ itemId, category });
      return result.data as any;
    } catch (e: any) {
      console.error('Error equipping cosmetic:', e);
      return { success: false, error: e.message };
    }
  }
  
  static async seedShop(): Promise<void> {
    try {
      const seedFn = httpsCallable(functions, 'seedShop');
      await seedFn();
    } catch (e) {
      console.error('Error seeding shop:', e);
    }
  }
}
