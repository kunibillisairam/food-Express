// Per-user local device cache (stale-while-revalidate copy alongside MongoDB)
// Scoped by user ID/username so accounts on the same device never leak data.

const PREFIX = 'fe_cache_';
const USER_SCOPED_BUCKETS = ['orders', 'favorites', 'ratings', 'notification_prefs', 'support_tickets'];

const getUserId = (user) => user?._id || user?.username || '';

const getUserCacheKey = (bucket, user) => {
    const uid = getUserId(user);
    return uid ? `${PREFIX}${bucket}_${uid}` : null;
};

export const readDeviceCache = (bucket, user) => {
    const key = getUserCacheKey(bucket, user);
    if (!key) return null;
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

export const writeDeviceCache = (bucket, user, value) => {
    const key = getUserCacheKey(bucket, user);
    if (!key || value === undefined) return;
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota or private-mode errors
    }
};

export const clearUserDeviceCache = (user) => {
    const uid = getUserId(user);
    if (!uid) return;
    USER_SCOPED_BUCKETS.forEach((bucket) => {
        try {
            localStorage.removeItem(`${PREFIX}${bucket}_${uid}`);
        } catch {
            // Ignore
        }
    });
};

// Shared public (non-sensitive) cache helpers (menu ratings summary, active coupons, etc.)
export const readPublicCache = (bucket) => {
    try {
        const raw = localStorage.getItem(`${PREFIX}${bucket}`);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

export const writePublicCache = (bucket, value) => {
    if (value === undefined) return;
    try {
        localStorage.setItem(`${PREFIX}${bucket}`, JSON.stringify(value));
    } catch {
        // Ignore
    }
};
