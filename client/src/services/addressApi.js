import axios from 'axios';
import API_BASE_URL from '../config';

const getAuthHeaders = (explicitToken) => {
    const token = explicitToken || localStorage.getItem('authToken') || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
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
