import axios from 'axios';
import API_BASE_URL from '../config';

const getHeaders = (explicitToken) => {
    const token = explicitToken || localStorage.getItem('authToken') || '';
    return token ? { Authorization: `Bearer ${token}` } : {};
};

export const fetchAdminOrderStats = async (params = {}, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/orders/stats`, {
        params,
        headers: getHeaders(token),
    });
    return res.data;
};

export const fetchAdminOrdersList = async (params = {}, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/orders`, {
        params,
        headers: getHeaders(token),
    });
    return res.data;
};

export const fetchAdminOrderDetail = async (orderId, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/orders/${encodeURIComponent(orderId)}`, {
        headers: getHeaders(token),
    });
    return res.data;
};

export const updateAdminOrderStatus = async (orderId, status, token) => {
    const res = await axios.patch(
        `${API_BASE_URL}/api/admin/orders/${encodeURIComponent(orderId)}/status`,
        { status },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const fetchAvailableWorkers = async (token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/orders/workers/available`, {
        headers: getHeaders(token),
    });
    return Array.isArray(res.data?.workers) ? res.data.workers : [];
};

export const assignOrderWorker = async (orderId, workerId, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/orders/${encodeURIComponent(orderId)}/assign`,
        { workerId },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const bulkAssignOrders = async (orderIds, workerId, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/orders/bulk-assign`,
        { orderIds, workerId },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const bulkUpdateOrderStatus = async (orderIds, status, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/orders/bulk-status`,
        { orderIds, status },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const bulkNotifyCustomers = async (orderIds, message, token) => {
    const res = await axios.post(
        `${API_BASE_URL}/api/admin/orders/bulk-notify`,
        { orderIds, message },
        { headers: getHeaders(token) }
    );
    return res.data;
};

export const exportAdminOrdersCsv = async (params = {}, token) => {
    const res = await axios.get(`${API_BASE_URL}/api/admin/orders/export`, {
        params,
        headers: getHeaders(token),
        responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `foodexpress-orders-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
};
