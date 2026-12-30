import axios from 'axios';
import API_BASE_URL from '../config';

const getAuthHeaders = (explicitToken) => {
    const token = explicitToken || localStorage.getItem('authToken') || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
};

export const createSupportTicket = async (payload, token) => {
    const res = await axios.post(`${API_BASE_URL}/api/support/tickets`, payload, {
        headers: getAuthHeaders(token),
    });
    return res.data;
};

export const fetchMyTickets = async (token) => {
    const res = await axios.get(`${API_BASE_URL}/api/support/tickets/my-tickets`, {
        headers: getAuthHeaders(token),
    });
    return Array.isArray(res.data?.tickets) ? res.data.tickets : [];
};

export const fetchSupportTicketById = async (ticketId, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/support/tickets/${encodeURIComponent(ticketId)}`, {
        headers: getAuthHeaders(token),
    });
    return res.data?.ticket || null;
};

export const replyToSupportTicket = async (ticketId, payload, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/support/tickets/${encodeURIComponent(ticketId)}/reply`,
        payload,
        { headers: getAuthHeaders(token) }
    );
    return res.data;
};

export const reopenSupportTicket = async (ticketId, reason = '', token) => {
    const res = await axios.patch(
        `${API_BASE_URL}/api/support/tickets/${encodeURIComponent(ticketId)}/reopen`,
        { reason },
        { headers: getAuthHeaders(token) }
    );
    return res.data;
};

export const fetchTicketFeedback = async (ticketId, token) => {
    const res = await axios.get(
        `${API_BASE_URL}/api/support/tickets/${encodeURIComponent(ticketId)}/feedback`,
        { headers: getAuthHeaders(token) }
    );
    return res.data?.feedback || null;
};

export const submitTicketFeedback = async (ticketId, payload, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/support/tickets/${encodeURIComponent(ticketId)}/feedback`,
        payload,
        { headers: getAuthHeaders(token) }
    );
    return res.data;
};
