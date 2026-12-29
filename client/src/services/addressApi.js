import axios from 'axios';
import API_BASE_URL from '../config';

const getAuthHeaders = (explicitToken) => {
    const token = explicitToken || localStorage.getItem('authToken') || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
};

const getCacheKey = (user) => {
    const uid = user?._id || user?.username;
    return uid ? `fe_saved_addresses_${uid}` : null;
};

const getNoticeKey = (user) => {
    const uid = user?._id || user?.username;
    return uid ? `fe_addr_cached_notice_${uid}` : null;
};

export const readCachedAddresses = (user) => {
    const key = getCacheKey(user);
    if (!key) return null;
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
};

export const writeCachedAddresses = (user, addresses) => {
    const key = getCacheKey(user);
    if (!key || !Array.isArray(addresses)) return;
    try {
        localStorage.setItem(key, JSON.stringify(addresses));
    } catch {
        // Ignore storage quota errors
    }
    try {
        window.dispatchEvent(new CustomEvent('fe-addresses-updated', { detail: addresses }));
    } catch {
        // Ignore in non-browser environments
    }
};

export const clearCachedAddresses = (user) => {
    const key = getCacheKey(user);
    if (key) localStorage.removeItem(key);
    const noticeKey = getNoticeKey(user);
    if (noticeKey) localStorage.removeItem(noticeKey);
};

export const shouldShowLocalCacheNotice = (user) => {
    const key = getNoticeKey(user);
    if (!key) return false;
    return localStorage.getItem(key) !== 'true';
};

export const markLocalCacheNoticeShown = (user) => {
    const key = getNoticeKey(user);
    if (!key) return;
    localStorage.setItem(key, 'true');
};

export const fetchSavedAddresses = async (token) => {
    const res = await axios.get(`${API_BASE_URL}/api/addresses`, {
        headers: getAuthHeaders(token),
    });
    return Array.isArray(res.data?.addresses) ? res.data.addresses : [];
};

export const createSavedAddress = async (payload, token) => {
    const res = await axios.post(`${API_BASE_URL}/api/addresses`, payload, {
        headers: getAuthHeaders(token),
    });
    return res.data;
};

export const updateSavedAddress = async (id, payload, token) => {
    const res = await axios.put(`${API_BASE_URL}/api/addresses/${id}`, payload, {
        headers: getAuthHeaders(token),
    });
    return res.data;
};

export const setDefaultSavedAddress = async (id, token) => {
    const res = await axios.patch(`${API_BASE_URL}/api/addresses/${id}/default`, {}, {
        headers: getAuthHeaders(token),
    });
    return res.data;
};

export const deleteSavedAddress = async (id, token) => {
    const res = await axios.delete(`${API_BASE_URL}/api/addresses/${id}`, {
        headers: getAuthHeaders(token),
    });
    return res.data;
};
