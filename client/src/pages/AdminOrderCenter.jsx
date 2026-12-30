import React, { useState, useEffect, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import {
    FaBox, FaClock, FaMotorcycle, FaTruck, FaCheckCircle, FaTimesCircle,
    FaSearch, FaDownload, FaSync, FaUserPlus, FaEye, FaTimes,
    FaBolt, FaBell, FaShoppingCart, FaHeadset, FaEdit, FaFire
} from 'react-icons/fa';
import { useSocket } from '../hooks/useSocket';
import { useRealtimeUpdates } from '../hooks/useRealtimeUpdates';
import {
    fetchAdminOrderStats,
    fetchAdminOrdersList,
    fetchAdminOrderDetail,
    updateAdminOrderStatus,
    fetchAvailableWorkers,
    assignOrderWorker,
    bulkAssignOrders,
    bulkUpdateOrderStatus,
    bulkNotifyCustomers,
    exportAdminOrdersCsv,
} from '../services/adminOrderApi';
import './AdminOrderCenter.css';
import { LoadingBlock, Spinner } from '../components/LoadingSpinner';

const STATUS_TABS = ['All', 'Pending', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered', 'Cancelled'];
const ALL_STATUSES = ['Pending', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered', 'Cancelled'];

const statusClass = (status = '') =>
    `aoc-status-pill aoc-status-${String(status).toLowerCase().replace(/\s+/g, '')}`;

const formatOrderDate = (val) => {
    if (!val) return '—';
    const d = new Date(val);
    return d.toLocaleString('en-IN', {
        day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    });
};

const timeAgo = (val) => {
    if (!val) return '';
    const mins = Math.floor((Date.now() - new Date(val).getTime()) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
};

const Sparkline = ({ points = [], stroke = '#F47721', fill = 'rgba(244,119,33,0.14)' }) => {
    const arr = points.length > 1 ? points : [0, 0, 0, 0, 0, 0, 0];
    const max = Math.max(1, ...arr);
    const w = 120;
    const h = 24;
    const coords = arr.map((v, i) => {
        const x = (i / (arr.length - 1)) * w;
        const y = h - 2 - (v / max) * (h - 5);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const areaPath = `M0,${h} L${coords.join(' L')} L${w},${h} Z`;
    const linePath = `M${coords.join(' L')}`;
    return (
        <svg className="aoc-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
            <path d={areaPath} fill={fill} />
            <path d={linePath} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
};

const AdminOrderCenter = ({ onOpenSupport }) => {
    const { isConnected } = useSocket();

    // Stats & List
    const [stats, setStats] = useState({
        counts: { total: 0, Pending: 0, Preparing: 0, 'Out for Delivery': 0, Delivered: 0, Cancelled: 0 },
        sparklines: { total: [], Pending: [], Preparing: [], 'Out for Delivery': [], Delivered: [], Cancelled: [] },
        totalRevenue: 0,
    });
    const [orders, setOrders] = useState([]);
    const [workers, setWorkers] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [totalPages, setTotalPages] = useState(1);
    const [loading, setLoading] = useState(true);

    // Filters
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('All');
    const [priorityFilter, setPriorityFilter] = useState('All');
    const [assignmentFilter, setAssignmentFilter] = useState('All');
    const [datePreset, setDatePreset] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');

    // Selection & Live Feed
    const [selectedIds, setSelectedIds] = useState([]);
    const [liveFeed, setLiveFeed] = useState([]);
    const [busy, setBusy] = useState(false);

    // Modals / Side Panel
    const [detailData, setDetailData] = useState(null);
    const [assignTarget, setAssignTarget] = useState(null); // single order OR { bulk: true }
    const [selectedWorkerId, setSelectedWorkerId] = useState('');
    const [showBulkStatusModal, setShowBulkStatusModal] = useState(false);
    const [bulkStatusValue, setBulkStatusValue] = useState('Preparing');
    const [showNotifyModal, setShowNotifyModal] = useState(false);
    const [notifyMsg, setNotifyMsg] = useState('');

    const searchTimerRef = useRef(null);

    useEffect(() => {
        clearTimeout(searchTimerRef.current);
        searchTimerRef.current = setTimeout(() => {
            setDebouncedSearch(search.trim());
            setPage(1);
        }, 320);
        return () => clearTimeout(searchTimerRef.current);
    }, [search]);

    const pushFeed = useCallback((item) => {
        setLiveFeed((prev) => [{ ...item, id: `${Date.now()}-${Math.random()}`, ts: new Date() }, ...prev].slice(0, 15));
    }, []);

    const loadStats = useCallback(async () => {
        try {
            const data = await fetchAdminOrderStats({
                from: fromDate,
                to: toDate,
                datePreset,
            });
            if (data?.counts) setStats(data);
        } catch {
            // Keep existing stats on transient error
        }
    }, [fromDate, toDate, datePreset]);

    const loadOrders = useCallback(async () => {
        setLoading(true);
        try {
            const data = await fetchAdminOrdersList({
                page,
                limit,
                search: debouncedSearch,
                status: statusFilter,
                priority: priorityFilter,
                assignment: assignmentFilter,
                datePreset,
                from: fromDate,
                to: toDate,
            });
            setOrders(Array.isArray(data?.orders) ? data.orders : []);
            setTotal(Number(data?.total || 0));
            setTotalPages(Number(data?.totalPages || 1));
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to load orders.');
        } finally {
            setLoading(false);
        }
    }, [page, limit, debouncedSearch, statusFilter, priorityFilter, assignmentFilter, datePreset, fromDate, toDate]);

    const loadWorkers = useCallback(async () => {
        try {
            const list = await fetchAvailableWorkers();
            setWorkers(list);
        } catch {
            // Non-blocking
        }
    }, []);

    useEffect(() => {
        loadOrders();
    }, [loadOrders]);

    useEffect(() => {
        loadStats();
    }, [loadStats]);

    useEffect(() => {
        loadWorkers();
    }, [loadWorkers]);

    // Real-time Socket.IO sync (no manual refresh needed)
    useRealtimeUpdates({
        'order:new': (d) => {
            const oid = d?.order?._id ? `#${String(d.order._id).slice(-6).toUpperCase()}` : 'New';
            pushFeed({ type: 'order', title: 'New Order', sub: `${oid} • ${d?.order?.userName || ''}`, orderId: d?.order?._id });
            loadStats();
            loadOrders();
        },
        'order:statusChanged': (d) => {
            const oid = d?.orderId ? `#${String(d.orderId).slice(-6).toUpperCase()}` : 'Orders';
            pushFeed({ type: 'update', title: 'Order Update', sub: `${oid} → ${d?.status || ''}`, orderId: d?.orderId });
            if (d?.orderId && d?.status) {
                setOrders((cur) => {
                    if (statusFilter !== 'All' && statusFilter !== d.status) {
                        return cur.filter((o) => String(o._id) !== String(d.orderId));
                    }
                    return cur.map((o) => (String(o._id) === String(d.orderId) ? { ...o, status: d.status } : o));
                });
            }
            loadStats();
        },
        'order:cancelled': (d) => {
            const oid = d?.orderId ? `#${String(d.orderId).slice(-6).toUpperCase()}` : 'Order';
            pushFeed({ type: 'cancel', title: 'Order Cancelled', sub: `${oid} cancelled`, orderId: d?.orderId });
            loadStats();
            loadOrders();
        },
        'order:updated': () => {
            loadStats();
            loadOrders();
            loadWorkers();
        },
        'ticket:new': (d) => {
            pushFeed({ type: 'ticket', title: 'New Ticket', sub: `${d?.ticket?.ticketId || ''} • ${d?.ticket?.issueCategory || ''}` });
        },
    }, () => {
        loadStats();
        loadOrders();
        loadWorkers();
    });

    const clearFilters = () => {
        setSearch('');
        setDebouncedSearch('');
        setStatusFilter('All');
        setPriorityFilter('All');
        setAssignmentFilter('All');
        setDatePreset('');
        setFromDate('');
        setToDate('');
        setPage(1);
        setSelectedIds([]);
    };

    const toggleSelectAll = (checked) => {
        setSelectedIds(checked ? orders.map((o) => String(o._id)) : []);
    };

    const toggleSelectOne = (id) => {
        setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
    };

    const openDetailDrawer = async (orderId) => {
        try {
            const data = await fetchAdminOrderDetail(orderId);
            setDetailData(data);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not load order details.');
        }
    };

    // Instant optimistic status change (popup shows in <5ms for 1.2s, no loading/refresh!)
    const handleInlineStatus = async (orderId, nextStatus) => {
        const target = orders.find((o) => String(o._id) === String(orderId));
        const prevStatus = target?.status;
        if (!prevStatus || prevStatus === nextStatus) return;

        const shortId = target?.displayId || `#${String(orderId).slice(-6).toUpperCase()}`;

        // 1) INSTANT feedback popup (1.2s, zero wait!)
        toast.success(`Order ${shortId} → ${nextStatus}`, { duration: 1200, id: `status-${orderId}` });

        // 2) Snapshot for safe rollback on error
        const prevOrders = orders;
        const prevStats = stats;

        // 3) INSTANT optimistic table update (moves out of current filtered tab immediately!)
        setOrders((cur) => {
            if (statusFilter !== 'All' && statusFilter !== nextStatus) {
                return cur.filter((o) => String(o._id) !== String(orderId));
            }
            return cur.map((o) => (String(o._id) === String(orderId) ? { ...o, status: nextStatus } : o));
        });

        // 4) INSTANT optimistic KPI & tab count update
        setStats((cur) => {
            const nextCounts = { ...(cur?.counts || {}) };
            if (nextCounts[prevStatus] !== undefined) nextCounts[prevStatus] = Math.max(0, nextCounts[prevStatus] - 1);
            if (nextCounts[nextStatus] !== undefined) nextCounts[nextStatus] = (nextCounts[nextStatus] || 0) + 1;
            return { ...cur, counts: nextCounts };
        });

        // 5) Update open drawer immediately if viewing this order
        setDetailData((prev) => (prev?.order?._id === orderId ? { ...prev, order: { ...prev.order, status: nextStatus } } : prev));

        try {
            await updateAdminOrderStatus(orderId, nextStatus);
            // Quietly re-sync stats in background (no loading flicker)
            loadStats();
        } catch (err) {
            // Rollback cleanly if backend rejected
            setOrders(prevOrders);
            setStats(prevStats);
            toast.error(err.response?.data?.message || 'Status update failed — reverted.', { duration: 2000 });
        }
    };

    const handleInlineAssign = async (orderId, workerId) => {
        setBusy(true);
        try {
            const res = await assignOrderWorker(orderId, workerId);
            toast.success(res.message || 'Assignment updated.');
            loadOrders();
            loadWorkers();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Assignment failed.');
        } finally {
            setBusy(false);
        }
    };

    const confirmAssignModal = async () => {
        if (!assignTarget) return;
        if (assignTarget.bulk) {
            if (selectedIds.length === 0) return toast.error('Select orders first.');
            if (!selectedWorkerId) return toast.error('Select a worker.');
            setBusy(true);
            try {
                const res = await bulkAssignOrders(selectedIds, selectedWorkerId);
                toast.success(res.message);
                setAssignTarget(null);
                setSelectedIds([]);
                loadOrders();
                loadWorkers();
            } catch (err) {
                toast.error(err.response?.data?.message || 'Bulk assign failed.');
            } finally {
                setBusy(false);
            }
        } else {
            await handleInlineAssign(assignTarget._id, selectedWorkerId);
            setAssignTarget(null);
        }
    };

    const confirmBulkStatus = async () => {
        if (selectedIds.length === 0) return toast.error('Select orders first.');
        setBusy(true);
        try {
            const res = await bulkUpdateOrderStatus(selectedIds, bulkStatusValue);
            toast.success(res.message);
            setShowBulkStatusModal(false);
            setSelectedIds([]);
            loadOrders();
            loadStats();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Bulk update failed.');
        } finally {
            setBusy(false);
        }
    };

    const confirmBulkNotify = async () => {
        if (selectedIds.length === 0) return toast.error('Select orders first.');
        if (notifyMsg.trim().length < 3) return toast.error('Enter a message first.');
        setBusy(true);
        try {
            const res = await bulkNotifyCustomers(selectedIds, notifyMsg.trim());
            toast.success(res.message);
            setShowNotifyModal(false);
            setNotifyMsg('');
            setSelectedIds([]);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to notify customers.');
        } finally {
            setBusy(false);
        }
    };

    const handleExport = async () => {
        try {
            toast.loading('Preparing CSV export...', { id: 'export-csv' });
            await exportAdminOrdersCsv({
                search: debouncedSearch,
                status: statusFilter,
                assignment: assignmentFilter,
                datePreset,
                from: fromDate,
                to: toDate,
                ids: selectedIds.length > 0 ? selectedIds.join(',') : undefined,
            });
            toast.success('Orders exported to CSV!', { id: 'export-csv' });
        } catch {
            toast.error('Export failed.', { id: 'export-csv' });
        }
    };

    const c = stats.counts || {};
    const sp = stats.sparklines || {};
    const kpiCards = [
        { key: 'All', label: 'Total Orders', value: c.total || 0, icon: <FaBox />, bg: '#FFF0E3', color: '#F47721', fill: 'rgba(244,119,33,0.14)', points: sp.total },
        { key: 'Pending', label: 'Pending', value: c.Pending || 0, icon: <FaClock />, bg: '#EBF4FF', color: '#2563EB', fill: 'rgba(37,99,235,0.12)', points: sp.Pending },
        { key: 'Preparing', label: 'Preparing', value: c.Preparing || 0, icon: <FaMotorcycle />, bg: '#E9F7EF', color: '#1F7A44', fill: 'rgba(31,122,68,0.12)', points: sp.Preparing },
        { key: 'Out for Delivery', label: 'Out for Delivery', value: c['Out for Delivery'] || 0, icon: <FaTruck />, bg: '#F3E8FF', color: '#6D28D9', fill: 'rgba(109,40,217,0.12)', points: sp['Out for Delivery'] },
        { key: 'Delivered', label: 'Delivered', value: c.Delivered || 0, icon: <FaCheckCircle />, bg: '#E9F7EF', color: '#16A34A', fill: 'rgba(22,163,74,0.12)', points: sp.Delivered },
        { key: 'Cancelled', label: 'Cancelled', value: c.Cancelled || 0, icon: <FaTimesCircle />, bg: '#FDECEC', color: '#DC2626', fill: 'rgba(220,38,38,0.12)', points: sp.Cancelled },
    ];

    const rangeStart = total === 0 ? 0 : (page - 1) * limit + 1;
    const rangeEnd = Math.min(total, page * limit);

    return (
        <div className="aoc-wrap">
            {/* Header */}
            <div className="aoc-header">
                <div className="aoc-header-left">
                    <div className="aoc-title-icon"><FaBox /></div>
                    <div>
                        <h1 className="aoc-title">Order Management</h1>
                        <p className="aoc-subtitle">Manage all orders efficiently with real-time updates.</p>
                    </div>
                </div>
                <div className={`aoc-live-pill ${isConnected ? '' : 'offline'}`}>
                    <span className="aoc-live-dot" />
                    {isConnected ? 'Live • Updates in real-time' : 'Reconnecting...'}
                </div>
            </div>

            {/* 6 Live KPI Summary Cards */}
            <div className="aoc-kpi-row">
                {kpiCards.map((k) => (
                    <div
                        key={k.key}
                        className={`aoc-kpi-card ${statusFilter === k.key ? 'active' : ''}`}
                        onClick={() => { setStatusFilter(k.key); setPage(1); }}
                    >
                        <div className="aoc-kpi-icon" style={{ background: k.bg, color: k.color }}>{k.icon}</div>
                        <div className="aoc-kpi-num">{k.value.toLocaleString('en-IN')}</div>
                        <div className="aoc-kpi-label">{k.label}</div>
                        <Sparkline points={k.points} stroke={k.color} fill={k.fill} />
                    </div>
                ))}
            </div>

            {/* Main 2-Column Workspace */}
            <div className="aoc-workspace">
                <div className="aoc-main-col">
                    {/* Search & Filter Toolbar */}
                    <div className="aoc-toolbar">
                        <div className="aoc-search-box">
                            <FaSearch className="aoc-search-icon" />
                            <input
                                className="aoc-input"
                                placeholder="Search by Order ID, Customer, Phone, Item..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>
                        <select className="aoc-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                            <option value="All">All Status</option>
                            {ALL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <select className="aoc-select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                            <option value="All">All Priority</option>
                            <option value="High">High</option>
                            <option value="Medium">Medium</option>
                            <option value="Low">Low</option>
                        </select>
                        <select className="aoc-select" value={assignmentFilter} onChange={(e) => { setAssignmentFilter(e.target.value); setPage(1); }}>
                            <option value="All">All Assignments</option>
                            <option value="Assigned">Assigned</option>
                            <option value="Unassigned">Unassigned</option>
                        </select>
                        <select className="aoc-select" value={datePreset} onChange={(e) => { setDatePreset(e.target.value); setFromDate(''); setToDate(''); setPage(1); }}>
                            <option value="">Date Range</option>
                            <option value="today">Today</option>
                            <option value="yesterday">Yesterday</option>
                            <option value="7d">Last 7 Days</option>
                            <option value="30d">Last 30 Days</option>
                        </select>
                        <button className="aoc-btn aoc-btn-outline" onClick={clearFilters}>
                            <FaSync /> Clear Filters
                        </button>
                        <button className="aoc-btn aoc-btn-primary" onClick={handleExport}>
                            <FaDownload /> Export
                        </button>
                    </div>

                    {/* Horizontal Status Tabs */}
                    <div className="aoc-tabs">
                        {STATUS_TABS.map((tab) => {
                            const count = tab === 'All' ? (c.total || 0) : (c[tab] || 0);
                            return (
                                <button
                                    key={tab}
                                    className={`aoc-tab ${statusFilter === tab ? 'active' : ''}`}
                                    onClick={() => { setStatusFilter(tab); setPage(1); }}
                                >
                                    {tab === 'All' ? 'All' : tab} ({count})
                                </button>
                            );
                        })}
                    </div>

                    {/* Advanced Orders Table */}
                    <div className="aoc-table-card">
                        {loading ? (
                            <LoadingBlock label="Loading orders..." />
                        ) : orders.length === 0 ? (
                            <div className="aoc-empty">No orders match the current search or filters.</div>
                        ) : (
                            <table className="aoc-table">
                                <thead>
                                    <tr>
                                        <th style={{ width: 34 }}>
                                            <input
                                                type="checkbox"
                                                checked={orders.length > 0 && selectedIds.length === orders.length}
                                                onChange={(e) => toggleSelectAll(e.target.checked)}
                                            />
                                        </th>
                                        <th>Order ID</th>
                                        <th>Customer</th>
                                        <th>Items</th>
                                        <th>Amount</th>
                                        <th>Date &amp; Time</th>
                                        <th>Status</th>
                                        <th>Priority</th>
                                        <th>Assigned To</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {orders.map((ord) => {
                                        const firstItem = ord.items?.[0] || {};
                                        const extraCount = Math.max(0, (ord.items?.length || 0) - 1);
                                        const checked = selectedIds.includes(String(ord._id));
                                        const canAssign = !['Delivered', 'Cancelled'].includes(ord.status);
                                        return (
                                            <tr key={ord._id}>
                                                <td>
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() => toggleSelectOne(String(ord._id))}
                                                    />
                                                </td>
                                                <td>
                                                    <button className="aoc-order-id-btn" onClick={() => openDetailDrawer(ord._id)}>
                                                        {ord.displayId}
                                                    </button>
                                                    {ord.isNew && <span className="aoc-badge-new">New</span>}
                                                    {ord.priority === 'High' && ord.status !== 'Delivered' && (
                                                        <span className="aoc-badge-urgent">Urgent</span>
                                                    )}
                                                </td>
                                                <td>
                                                    <div style={{ fontWeight: 600 }}>{ord.userName}</div>
                                                    <div style={{ fontSize: 11, color: '#6B7280' }}>{ord.customerPhone || '—'}</div>
                                                </td>
                                                <td>
                                                    <div className="aoc-item-cell">
                                                        {firstItem.image ? (
                                                            <img src={firstItem.image} alt="" className="aoc-item-thumb" />
                                                        ) : (
                                                            <div className="aoc-item-thumb" />
                                                        )}
                                                        <div>
                                                            <div style={{ fontWeight: 600 }}>{firstItem.name || 'Order Item'}</div>
                                                            {extraCount > 0 && (
                                                                <div style={{ fontSize: 11, color: '#6B7280' }}>+{extraCount} more item{extraCount > 1 ? 's' : ''}</div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td>
                                                    <strong>₹{ord.totalAmount}</strong>
                                                    <div style={{ fontSize: 10.5, color: '#6B7280', textTransform: 'uppercase' }}>
                                                        {ord.paymentMethod}
                                                    </div>
                                                </td>
                                                <td>
                                                    <div>{formatOrderDate(ord.createdAt)}</div>
                                                    <div style={{ fontSize: 11, color: '#9CA3AF' }}>{timeAgo(ord.createdAt)}</div>
                                                </td>
                                                <td>
                                                    <select
                                                        aria-label={`Change status for order ${ord.displayId}`}
                                                        className={statusClass(ord.status)}
                                                        style={{
                                                            border: '1px solid rgba(0,0,0,0.06)',
                                                            cursor: 'pointer',
                                                            outline: 'none',
                                                            fontWeight: 700,
                                                            fontSize: '11.5px',
                                                            padding: '5px 8px',
                                                        }}
                                                        value={ord.status}
                                                        onChange={(e) => handleInlineStatus(ord._id, e.target.value)}
                                                    >
                                                        {ALL_STATUSES.map((st) => (
                                                            <option key={st} value={st} style={{ background: '#FFFFFF', color: '#1E2430' }}>
                                                                {st}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td>
                                                    {ord.priority ? (
                                                        <span className={`aoc-priority aoc-priority-${ord.priority.toLowerCase()}`}>
                                                            {ord.priority === 'High' && <FaFire size={11} />}
                                                            {ord.priority}
                                                        </span>
                                                    ) : (
                                                        <span style={{ color: '#9CA3AF' }}>—</span>
                                                    )}
                                                </td>
                                                <td>
                                                    {canAssign ? (
                                                        <select
                                                            className="aoc-select"
                                                            style={{ padding: '5px 7px', fontSize: 12, maxWidth: 130 }}
                                                            value={ord.assignedWorkerId || ''}
                                                            disabled={busy}
                                                            onChange={(e) => handleInlineAssign(ord._id, e.target.value)}
                                                        >
                                                            <option value="">Unassigned</option>
                                                            {workers.map((w) => (
                                                                <option key={w.id} value={w.id}>{w.name}</option>
                                                            ))}
                                                        </select>
                                                    ) : (
                                                        <span style={{ fontSize: 12, color: '#6B7280' }}>
                                                            {ord.assignedWorkerName || '—'}
                                                        </span>
                                                    )}
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', gap: 6 }}>
                                                        {canAssign && !ord.assignedWorkerName ? (
                                                            <button
                                                                className="aoc-btn aoc-btn-primary aoc-btn-sm"
                                                                onClick={() => { setAssignTarget(ord); setSelectedWorkerId(''); }}
                                                            >
                                                                Assign
                                                            </button>
                                                        ) : (
                                                            <button
                                                                className="aoc-btn aoc-btn-outline aoc-btn-sm"
                                                                onClick={() => openDetailDrawer(ord._id)}
                                                            >
                                                                <FaEye /> View
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>

                    {/* Bottom Bulk Operations + Server-Side Pagination */}
                    <div className="aoc-bottom-row">
                        <div className="aoc-bulk-card">
                            <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: '#1E2430' }}>
                                    Order Details (Bulk View)
                                </div>
                                <div style={{ fontSize: 11.5, color: '#6B7280' }}>
                                    {selectedIds.length > 0 ? `${selectedIds.length} order(s) selected` : 'Select multiple orders to perform bulk actions'}
                                </div>
                            </div>
                            <button
                                className="aoc-btn aoc-btn-outline aoc-btn-sm"
                                onClick={() => toggleSelectAll(selectedIds.length !== orders.length)}
                            >
                                {selectedIds.length === orders.length && orders.length > 0 ? 'Clear' : 'Select All'}
                            </button>
                            <button
                                className="aoc-btn aoc-btn-primary aoc-btn-sm"
                                disabled={selectedIds.length === 0}
                                onClick={() => { setAssignTarget({ bulk: true }); setSelectedWorkerId(''); }}
                            >
                                Assign to Worker
                            </button>
                            <button
                                className="aoc-btn aoc-btn-primary aoc-btn-sm"
                                disabled={selectedIds.length === 0}
                                onClick={() => setShowBulkStatusModal(true)}
                            >
                                Update Status
                            </button>
                            <button
                                className="aoc-btn aoc-btn-primary aoc-btn-sm"
                                disabled={selectedIds.length === 0}
                                onClick={() => setShowNotifyModal(true)}
                            >
                                Notify Customers
                            </button>
                        </div>

                        <div className="aoc-pagination">
                            <select
                                className="aoc-select"
                                style={{ padding: '5px 8px', fontSize: 12 }}
                                value={limit}
                                onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}
                            >
                                <option value={20}>20 / page</option>
                                <option value={50}>50 / page</option>
                                <option value={100}>100 / page</option>
                            </select>
                            <button className="aoc-page-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹</button>
                            <button className="aoc-page-btn active">{page}</button>
                            <span style={{ fontSize: 12, color: '#6B7280' }}>of {totalPages}</span>
                            <button className="aoc-page-btn" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>›</button>
                            <span style={{ fontSize: 12, color: '#6B7280', marginLeft: 6 }}>
                                Showing {rangeStart}–{rangeEnd} of {total.toLocaleString('en-IN')} orders
                            </span>
                        </div>
                    </div>
                </div>

                {/* Right Side Column: Live Updates + Quick Actions */}
                <div className="aoc-side-col">
                    <div className="aoc-side-card">
                        <h3 className="aoc-side-title">
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#F47721' }} /> Live Updates
                        </h3>
                        {liveFeed.length === 0 ? (
                            <div style={{ fontSize: 12, color: '#6B7280', padding: '12px 0' }}>
                                Waiting for real-time order &amp; support events...
                            </div>
                        ) : (
                            <div className="aoc-live-list">
                                {liveFeed.map((ev) => (
                                    <button
                                        key={ev.id}
                                        type="button"
                                        className="aoc-live-item"
                                        onClick={() => {
                                            if (ev.orderId) openDetailDrawer(ev.orderId);
                                            else if (ev.type === 'ticket' && onOpenSupport) onOpenSupport();
                                        }}
                                    >
                                        <div
                                            className="aoc-live-ico"
                                            style={{
                                                background: ev.type === 'order' ? '#E9F7EF' : ev.type === 'ticket' ? '#F3E8FF' : ev.type === 'cancel' ? '#FDECEC' : '#EBF4FF',
                                                color: ev.type === 'order' ? '#16A34A' : ev.type === 'ticket' ? '#6D28D9' : ev.type === 'cancel' ? '#DC2626' : '#2563EB',
                                            }}
                                        >
                                            {ev.type === 'order' ? <FaShoppingCart /> : ev.type === 'ticket' ? <FaHeadset /> : <FaEdit />}
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ fontSize: 12, fontWeight: 700, color: '#1E2430' }}>{ev.title}</div>
                                            <div style={{ fontSize: 11, color: '#6B7280' }}>{ev.sub}</div>
                                            <div style={{ fontSize: 10.5, color: '#9CA3AF', marginTop: 2 }}>{timeAgo(ev.ts)}</div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="aoc-side-card">
                        <h3 className="aoc-side-title">
                            <FaBolt style={{ color: '#F47721' }} /> Quick Actions
                        </h3>
                        <div className="aoc-quick-list">
                            <button className="aoc-quick-btn" onClick={() => {
                                if (selectedIds.length === 0) return toast('Select orders using checkboxes first.');
                                setAssignTarget({ bulk: true });
                                setSelectedWorkerId('');
                            }}>
                                <FaUserPlus style={{ color: '#F47721' }} /> Bulk Assign
                            </button>
                            <button className="aoc-quick-btn" onClick={() => {
                                if (selectedIds.length === 0) return toast('Select orders using checkboxes first.');
                                setShowBulkStatusModal(true);
                            }}>
                                <FaSync style={{ color: '#2563EB' }} /> Update Status
                            </button>
                            <button className="aoc-quick-btn" onClick={() => {
                                if (selectedIds.length === 0) return toast('Select orders using checkboxes first.');
                                setShowNotifyModal(true);
                            }}>
                                <FaBell style={{ color: '#16A34A' }} /> Notify Customers
                            </button>
                            <button className="aoc-quick-btn" onClick={handleExport}>
                                <FaDownload style={{ color: '#6D28D9' }} /> Export Orders CSV
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* ORDER DETAILS SIDE PANEL */}
            {detailData?.order && (
                <div className="aoc-overlay" onClick={() => setDetailData(null)}>
                    <div className="aoc-drawer" onClick={(e) => e.stopPropagation()}>
                        <div className="aoc-drawer-head">
                            <div>
                                <strong style={{ fontSize: 16 }}>Order {detailData.order.displayId}</strong>
                                <div style={{ marginTop: 4 }}>
                                    <span className={statusClass(detailData.order.status)}>{detailData.order.status}</span>
                                </div>
                            </div>
                            <button className="aoc-btn aoc-btn-outline aoc-btn-sm" onClick={() => setDetailData(null)}>
                                <FaTimes /> Close
                            </button>
                        </div>

                        <div className="aoc-drawer-body">
                            <div className="aoc-detail-box">
                                <h4>Customer Details</h4>
                                <div className="aoc-kv"><span>Name</span><strong>{detailData.customer?.username || detailData.order.userName}</strong></div>
                                <div className="aoc-kv"><span>Phone</span><span>{detailData.order.addressSnapshot?.mobileNumber || detailData.customer?.phone || '—'}</span></div>
                                <div className="aoc-kv"><span>Email</span><span>{detailData.customer?.email || '—'}</span></div>
                            </div>

                            <div className="aoc-detail-box">
                                <h4>Ordered Items</h4>
                                {(detailData.order.items || []).map((it, idx) => (
                                    <div key={idx} className="aoc-kv" style={{ borderBottom: '1px dashed #EFE8DF', padding: '5px 0' }}>
                                        <span>{it.quantity || 1} × <strong>{it.name}</strong></span>
                                        <span>₹{(Number(String(it.price || 0).replace(/[^\d.]/g, '')) * Number(it.quantity || 1)).toFixed(0)}</span>
                                    </div>
                                ))}
                                <div className="aoc-kv" style={{ paddingTop: 8, fontWeight: 700, color: '#1E2430' }}>
                                    <span>Final Amount</span><span>₹{detailData.order.totalAmount}</span>
                                </div>
                            </div>

                            <div className="aoc-detail-box">
                                <h4>Payment Details</h4>
                                <div className="aoc-kv"><span>Method</span><strong style={{ textTransform: 'uppercase' }}>{detailData.order.paymentMethod}</strong></div>
                                {String(detailData.order.paymentMethod || '').toLowerCase() === 'cod' && (
                                    <>
                                        <div className="aoc-kv"><span>Wallet Paid</span><strong style={{ color: '#1F7A44' }}>₹{detailData.order.walletUsedAmount || 0}</strong></div>
                                        <div className="aoc-kv"><span>COD Payable</span><strong style={{ color: '#E06614' }}>₹{detailData.order.cashPayableAmount || Math.max(0, detailData.order.totalAmount - (detailData.order.walletUsedAmount || 0))}</strong></div>
                                    </>
                                )}
                            </div>

                            <div className="aoc-detail-box">
                                <h4>Delivery &amp; Assignment</h4>
                                <div style={{ fontSize: 12.5, color: '#374151', marginBottom: 8 }}>{detailData.order.address}</div>
                                <div className="aoc-kv"><span>Assigned Worker</span><strong>{detailData.order.assignedWorkerName || 'Unassigned'}</strong></div>
                                {detailData.order.assignedWorkerPhone && (
                                    <div className="aoc-kv"><span>Worker Phone</span><span>{detailData.order.assignedWorkerPhone}</span></div>
                                )}
                            </div>

                            <div className="aoc-detail-box">
                                <h4>Admin Actions</h4>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    {ALL_STATUSES.map((st) => (
                                        <button
                                            key={st}
                                            disabled={busy || detailData.order.status === st}
                                            className={`aoc-btn aoc-btn-sm ${detailData.order.status === st ? 'aoc-btn-primary' : 'aoc-btn-outline'}`}
                                            onClick={() => handleInlineStatus(detailData.order._id, st)}
                                        >
                                            {st}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="aoc-detail-box">
                                <h4>Order Timeline</h4>
                                {(detailData.order.timeline || []).map((t, idx) => (
                                    <div key={idx} className="aoc-kv" style={{ borderBottom: '1px solid #F4ECE2', padding: '5px 0' }}>
                                        <span><strong>{t.event}</strong> — {t.note}</span>
                                        <span style={{ fontSize: 10.5, color: '#9CA3AF', whiteSpace: 'nowrap' }}>{formatOrderDate(t.timestamp)}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* WORKER ASSIGNMENT MODAL */}
            {assignTarget && (
                <div className="aoc-overlay aoc-overlay-center" onClick={() => setAssignTarget(null)}>
                    <div className="aoc-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="aoc-drawer-head">
                            <strong>{assignTarget.bulk ? `Bulk Assign ${selectedIds.length} Orders` : `Assign Worker • ${assignTarget.displayId}`}</strong>
                            <button className="aoc-btn aoc-btn-outline aoc-btn-sm" onClick={() => setAssignTarget(null)}><FaTimes /></button>
                        </div>
                        <div className="aoc-drawer-body">
                            {workers.length === 0 ? (
                                <div className="aoc-empty">No active staff or delivery workers found.</div>
                            ) : (
                                workers.map((w) => (
                                    <button
                                        key={w.id}
                                        type="button"
                                        className={`aoc-worker-item ${selectedWorkerId === w.id ? 'selected' : ''}`}
                                        onClick={() => setSelectedWorkerId(w.id)}
                                    >
                                        <div>
                                            <div style={{ fontWeight: 700, fontSize: 13 }}>{w.name} <span style={{ fontSize: 11, color: '#6B7280' }}>({w.role})</span></div>
                                            <div style={{ fontSize: 11.5, color: '#6B7280' }}>{w.phone || w.email}</div>
                                        </div>
                                        <span style={{ fontSize: 11.5, fontWeight: 700, color: w.activeOrders > 3 ? '#DC2626' : '#1F7A44' }}>
                                            {w.activeOrders} active
                                        </span>
                                    </button>
                                ))
                            )}
                            <button className="aoc-btn aoc-btn-primary" disabled={busy} onClick={confirmAssignModal}>
                                Confirm Assignment
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* BULK STATUS MODAL */}
            {showBulkStatusModal && (
                <div className="aoc-overlay aoc-overlay-center" onClick={() => setShowBulkStatusModal(false)}>
                    <div className="aoc-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="aoc-drawer-head">
                            <strong>Bulk Update Status ({selectedIds.length} orders)</strong>
                            <button className="aoc-btn aoc-btn-outline aoc-btn-sm" onClick={() => setShowBulkStatusModal(false)}><FaTimes /></button>
                        </div>
                        <div className="aoc-drawer-body">
                            <select className="aoc-select" value={bulkStatusValue} onChange={(e) => setBulkStatusValue(e.target.value)}>
                                {ALL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                            <button className="aoc-btn aoc-btn-primary" disabled={busy} onClick={confirmBulkStatus}>
                                Apply Status Update
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* BULK NOTIFY MODAL */}
            {showNotifyModal && (
                <div className="aoc-overlay aoc-overlay-center" onClick={() => setShowNotifyModal(false)}>
                    <div className="aoc-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="aoc-drawer-head">
                            <strong>Notify Selected Customers ({selectedIds.length})</strong>
                            <button className="aoc-btn aoc-btn-outline aoc-btn-sm" onClick={() => setShowNotifyModal(false)}><FaTimes /></button>
                        </div>
                        <div className="aoc-drawer-body">
                            <textarea
                                className="aoc-input"
                                rows={3}
                                placeholder="Write update message for selected customers..."
                                value={notifyMsg}
                                onChange={(e) => setNotifyMsg(e.target.value)}
                            />
                            <button className="aoc-btn aoc-btn-primary" disabled={busy} onClick={confirmBulkNotify}>
                                Send Notification
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminOrderCenter;
