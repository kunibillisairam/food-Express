import axios from 'axios';
import API_BASE_URL from '../config';

const getHeaders = (explicitToken) => {
    const token = explicitToken || localStorage.getItem('authToken') || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
};

export const fetchAdminSupportOverview = async (token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/support/overview`, {
        headers: getHeaders(token),
    });
    return res.data;
};

export const fetchAdminTickets = async (params = {}, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/support/tickets`, {
        params,
        headers: getHeaders(token),
    });
    return Array.isArray(res.data?.tickets) ? res.data.tickets : [];
};

export const fetchAdminTicketDetail = async (ticketId, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/support/tickets/${encodeURIComponent(ticketId)}`, {
        headers: getHeaders(token),
    });
    return res.data;
};

export const assignAdminTicket = async (ticketId, agentId, token) => {
    const res = await axios.patch(
        `${API_BASE_URL}/api/admin/support/tickets/${encodeURIComponent(ticketId)}/assign`,
        { agentId },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const updateAdminTicketStatus = async (ticketId, status, note = '', token) => {
    const res = await axios.patch(
        `${API_BASE_URL}/api/admin/support/tickets/${encodeURIComponent(ticketId)}/status`,
        { status, note },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const replyAdminTicket = async (ticketId, message, markWaiting = false, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/support/tickets/${encodeURIComponent(ticketId)}/reply`,
        { message, markWaiting },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const addAdminInternalNote = async (ticketId, note, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/support/tickets/${encodeURIComponent(ticketId)}/internal-notes`,
        { note },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const fetchAdminRefunds = async (params = {}, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/support/refunds`, {
        params,
        headers: getHeaders(token),
    });
    return Array.isArray(res.data?.refunds) ? res.data.refunds : [];
};

export const updateAdminRefundStatus = async (refundId, payload, token) => {
    const res = await axios.patch(
        `${API_BASE_URL}/api/admin/support/refunds/${encodeURIComponent(refundId)}/status`,
        payload,
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const fetchAdminFeedbackAnalytics = async (token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/support/feedback/analytics`, {
        headers: getHeaders(token),
    });
    return res.data;
};

export const fetchAdminRefundSummary = async (params = {}, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/support/refunds/summary`, {
        params,
        headers: getHeaders(token),
    });
    return res.data?.summary || null;
};

export const fetchAdminCompensations = async (params = {}, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/support/compensations`, {
        params,
        headers: getHeaders(token),
    });
    return res.data;
};

export const issueAdminWalletRefund = async (refundId, payload = {}, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/support/refunds/${encodeURIComponent(refundId)}/wallet-refund`,
        payload,
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const sendAdminRefundMessage = async (refundId, message, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/support/refunds/${encodeURIComponent(refundId)}/message`,
        { message },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const issueAdminDirectRefund = async (payload, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/support/refunds/manual`,
        payload,
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const fetchAdminSupportChats = async (params = {}, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/support/chats`, {
        params,
        headers: getHeaders(token),
    });
    return Array.isArray(res.data?.conversations) ? res.data.conversations : [];
};

export const replyAdminSupportChat = async (conversationId, text, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/support/chats/${encodeURIComponent(conversationId)}/reply`,
        { text },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const endAdminSupportChat = async (conversationId, token) => {
    const res = await axios.patch(
        `${API_BASE_URL}/api/admin/support/chats/${encodeURIComponent(conversationId)}/end`,
        {},
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const executeTicketWalletAction = async (ticketId, payload, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/support/tickets/${encodeURIComponent(ticketId)}/wallet-action`,
        payload,
        { headers: getHeaders(token) }
    );
    return res.data;
};
