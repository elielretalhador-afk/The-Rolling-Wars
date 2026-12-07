import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, logFirestoreError, OperationType } from '../lib/firebase';
import { Activity } from '../types';

export interface FeedSeenState {
  lastFeedSeenAt: number | null;
  seenPostIds: string[];
  updatedAt: number;
}

const MAX_SEEN_IDS = 250;
export const INITIAL_UNSEEN_LIMIT = 10;

const getStorageKey = (userId: string) => `urb_feed_seen_${userId}`;

const normalizeSeenIds = (ids: unknown): string[] => {
  if (!Array.isArray(ids)) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of ids) {
    if (typeof item === 'string' && item && !seen.has(item)) {
      seen.add(item);
      unique.push(item);
      if (unique.length >= MAX_SEEN_IDS) break;
    }
  }
  return unique;
};

export const getActivityTimestampMs = (activity: Activity): number => {
  if (!activity?.createdAt) return 0;
  const parsed = new Date(activity.createdAt).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

export const FeedSeenService = {
  getLocalSeenState(userId: string): FeedSeenState {
    if (!userId) {
      return { lastFeedSeenAt: null, seenPostIds: [], updatedAt: 0 };
    }
    try {
      const raw = localStorage.getItem(getStorageKey(userId));
      if (!raw) {
        return { lastFeedSeenAt: null, seenPostIds: [], updatedAt: 0 };
      }
      const parsed = JSON.parse(raw);
      return {
        lastFeedSeenAt:
          typeof parsed.lastFeedSeenAt === 'number' && Number.isFinite(parsed.lastFeedSeenAt)
            ? parsed.lastFeedSeenAt
            : null,
        seenPostIds: normalizeSeenIds(parsed.seenPostIds),
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      };
    } catch {
      return { lastFeedSeenAt: null, seenPostIds: [], updatedAt: 0 };
    }
  },

  saveLocalSeenState(userId: string, state: FeedSeenState): void {
    if (!userId) return;
    try {
      const payload: FeedSeenState = {
        lastFeedSeenAt: state.lastFeedSeenAt,
        seenPostIds: normalizeSeenIds(state.seenPostIds),
        updatedAt: state.updatedAt || Date.now(),
      };
      localStorage.setItem(getStorageKey(userId), JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  },

  async loadUserFeedSeenState(userId: string): Promise<FeedSeenState> {
    const local = this.getLocalSeenState(userId);
    if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) {
      return local;
    }

    try {
      const userRef = doc(db, 'users', userId);
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        return local;
      }

      const data = snap.data();
      const remoteSeenAt =
        typeof data.lastFeedSeenAt === 'number' && Number.isFinite(data.lastFeedSeenAt)
          ? data.lastFeedSeenAt
          : null;
      const remoteIds = normalizeSeenIds(data.seenFeedIds);

      const mergedLastSeenAt =
        local.lastFeedSeenAt !== null && remoteSeenAt !== null
          ? Math.max(local.lastFeedSeenAt, remoteSeenAt)
          : local.lastFeedSeenAt ?? remoteSeenAt;

      const mergedIds = normalizeSeenIds([...local.seenPostIds, ...remoteIds]);

      const merged: FeedSeenState = {
        lastFeedSeenAt: mergedLastSeenAt,
        seenPostIds: mergedIds,
        updatedAt: Date.now(),
      };

      this.saveLocalSeenState(userId, merged);
      return merged;
    } catch (error) {
      logFirestoreError(error, OperationType.GET, `users/${userId}`);
      return local;
    }
  },

  async markFeedItemsAsSeen(
    userId: string,
    activities: Activity[],
    baseState?: FeedSeenState
  ): Promise<FeedSeenState> {
    const current = baseState || this.getLocalSeenState(userId);
    let newestTimestamp = current.lastFeedSeenAt ?? 0;

    const activityIds: string[] = [];
    for (const act of activities) {
      if (act?.id) {
        activityIds.push(act.id);
      }
      const ts = getActivityTimestampMs(act);
      if (ts > newestTimestamp) {
        newestTimestamp = ts;
      }
    }

    const nextLastSeenAt = newestTimestamp > 0 ? newestTimestamp : Date.now();
    const nextIds = normalizeSeenIds([...activityIds, ...current.seenPostIds]);

    const nextState: FeedSeenState = {
      lastFeedSeenAt: nextLastSeenAt,
      seenPostIds: nextIds,
      updatedAt: Date.now(),
    };

    this.saveLocalSeenState(userId, nextState);

    if (userId && auth.currentUser && auth.currentUser.uid === userId) {
      try {
        await setDoc(
          doc(db, 'users', userId),
          {
            lastFeedSeenAt: nextState.lastFeedSeenAt,
            seenFeedIds: nextState.seenPostIds,
          },
          { merge: true }
        );
      } catch (error) {
        logFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
      }
    }

    return nextState;
  },

  isActivityUnseen(activity: Activity, userId: string, seenState: FeedSeenState): boolean {
    if (!activity || !activity.id) return false;
    if (seenState.seenPostIds.includes(activity.id)) {
      return false;
    }

    if (seenState.lastFeedSeenAt !== null) {
      const createdMs = getActivityTimestampMs(activity);
      if (createdMs > 0 && createdMs <= seenState.lastFeedSeenAt) {
        return false;
      }
      return createdMs > seenState.lastFeedSeenAt;
    }

    // First time this user enters the feed: exclude own older posts if any, show latest unseen
    return true;
  },
};
