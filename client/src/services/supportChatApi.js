import axios from 'axios';
import API_BASE_URL from '../config';

const getAuthHeaders = (explicitToken) => {
    const token = explicitToken || localStorage.getItem('authToken') || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
};

export const fetchAgentAvailability = async (token) => {
    const res = await axios.get(`${API_BASE_URL}/api/support/chat/availability`, {
        headers: getAuthHeaders(token),
    });
    return res.data;
};

export const fetchMyConversations = async (token) => {
    const res = await axios.get(`${API_BASE_URL}/api/support/chat/my-conversations`, {
        headers: getAuthHeaders(token),
    });
    return Array.isArray(res.data?.conversations) ? res.data.conversations : [];
};

export const startConversation = async (payload = {}, token) => {
    const res = await axios.post(`${API_BASE_URL}/api/support/chat/conversations`, payload, {
        headers: getAuthHeaders(token),
    });
    return res.data?.conversation || null;
};

export const fetchConversationById = async (conversationId, token) => {
    const res = await axios.get(
        `${API_BASE_URL}/api/support/chat/conversations/${encodeURIComponent(conversationId)}`,
        { headers: getAuthHeaders(token) }
    );
    return res.data?.conversation || null;
};

export const sendChatMessageRest = async (conversationId, payload, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/support/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
        payload,
        { headers: getAuthHeaders(token) }
    );
    return res.data;
};

export const markConversationRead = async (conversationId, token) => {
    const res = await axios.patch(
        `${API_BASE_URL}/api/support/chat/conversations/${encodeURIComponent(conversationId)}/read`,
        {},
        { headers: getAuthHeaders(token) }
    );
    return res.data;
};

export const endConversation = async (conversationId, token) => {
    const res = await axios.patch(
        `${API_BASE_URL}/api/support/chat/conversations/${encodeURIComponent(conversationId)}/end`,
        {},
        { headers: getAuthHeaders(token) }
    );
    return res.data?.conversation || null;
};
