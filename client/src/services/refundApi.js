import axios from 'axios';
import API_BASE_URL from '../config';

const getAuthHeaders = (explicitToken) => {
    const token = explicitToken || localStorage.getItem('authToken') || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
};

export const createRefundRequest = async (payload, token) => {
    const res = await axios.post(`${API_BASE_URL}/api/support/refunds`, payload, {
        headers: getAuthHeaders(token),
    });
    return res.data;
};

export const fetchMyRefunds = async (token) => {
    const res = await axios.get(`${API_BASE_URL}/api/support/refunds/my-refunds`, {
        headers: getAuthHeaders(token),
    });
    return Array.isArray(res.data?.refunds) ? res.data.refunds : [];
};

export const fetchRefundById = async (refundId, token) => {
    const res = await axios.get(
        `${API_BASE_URL}/api/support/refunds/${encodeURIComponent(refundId)}`,
        { headers: getAuthHeaders(token) }
    );
    return res.data?.refund || null;
};
