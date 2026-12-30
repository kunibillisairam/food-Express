import React, { useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { toast } from 'react-hot-toast';
import {
    FiArrowLeft, FiSearch, FiMessageSquare, FiUpload, FiX,
    FiSend, FiRefreshCw, FiChevronRight, FiCheckCircle, FiStar
} from 'react-icons/fi';
import { AuthContext } from '../context/AuthContext';
import { useRealtimeUpdates } from '../hooks/useRealtimeUpdates';
import { readDeviceCache, writeDeviceCache } from '../utils/deviceCache';
import {
    fetchMyTickets,
    fetchSupportTicketById,
    replyToSupportTicket,
    reopenSupportTicket,
    fetchTicketFeedback,
    submitTicketFeedback,
} from '../services/supportApi';
import './CustomerPages.css';
import './Support.css';
import './SupportTickets.css';
import { LoadingBlock, Spinner } from '../components/LoadingSpinner';

const STATUS_TABS = ['All', 'Open', 'In Progress', 'Resolved', 'Closed'];
const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const getStatusClass = (status) => {
    const s = String(status || '').toLowerCase();
    if (s.includes('progress')) return 'in-progress';
    if (s.includes('waiting')) return 'waiting';
    if (s.includes('resolved')) return 'resolved';
    if (s.includes('closed')) return 'closed';
    return 'open';
};

const formatDateTime = (value) => {
    if (!value) return '';
    try {
        return new Date(value).toLocaleString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });
    } catch {
        return '';
    }
};

const formatDateShort = (value) => {
    if (!value) return '';
    try {
        return new Date(value).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        });
    } catch {
        return '';
    }
};

const fileToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
});

const SupportTickets = ({ setView, initialTicketId = null }) => {
    const { user } = useContext(AuthContext);
    const [tickets, setTickets] = useState(() => {
        const cached = readDeviceCache('support_tickets', user);
        return Array.isArray(cached) ? cached : [];
    });
    const [loading, setLoading] = useState(() => {
        if (!user) return false;
        return !Array.isArray(readDeviceCache('support_tickets', user));
    });
    const [activeTab, setActiveTab] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedTicket, setSelectedTicket] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);

    // Customer reply form
    const [replyText, setReplyText] = useState('');
    const [replyAttachments, setReplyAttachments] = useState([]);
    const [sendingReply, setSendingReply] = useState(false);

    // Reopen ticket form
    const [reopenReason, setReopenReason] = useState('');
    const [reopening, setReopening] = useState(false);

    // Support experience feedback
    const [feedbackData, setFeedbackData] = useState(null);
    const [overallRating, setOverallRating] = useState(0);
    const [responseRating, setResponseRating] = useState(0);
    const [resolutionRating, setResolutionRating] = useState(0);
    const [feedbackComment, setFeedbackComment] = useState('');
    const [submittingFeedback, setSubmittingFeedback] = useState(false);

    const loadAllTickets = useCallback(async (retryCount = 0) => {
        if (!user) {
            setTickets([]);
            setLoading(false);
            return;
        }
        const cached = readDeviceCache('support_tickets', user);
        if (Array.isArray(cached)) {
            setTickets(cached);
            setLoading(false);
        } else {
            setLoading(true);
        }
        try {
            const list = await fetchMyTickets();
            setTickets(list);
            writeDeviceCache('support_tickets', user, list);
            if (initialTicketId) {
                const match = list.find(t => t.ticketId === initialTicketId);
                if (match) setSelectedTicket(match);
            }
        } catch (err) {
            if (err.response?.status === 401 && retryCount < 1 && localStorage.getItem('authToken')) {
                setTimeout(() => loadAllTickets(retryCount + 1), 350);
                return;
            }
            if (!cached) {
                toast.error('Could not load your support tickets.');
            }
        } finally {
            setLoading(false);
        }
    }, [user, initialTicketId]);

    useEffect(() => {
        loadAllTickets();
    }, [user?._id, user?.username, user?.authToken]);

    // Real-time ticket updates from Support/Admin
    useRealtimeUpdates({
        'ticket:updated': (data) => {
            if (!data?.ticket?.ticketId) return;
            const t = data.ticket;
            setTickets((prev) => prev.map((item) => item.ticketId === t.ticketId ? { ...item, ...t } : item));
            setSelectedTicket((prev) => prev?.ticketId === t.ticketId ? { ...prev, ...t } : prev);
        },
        'ticket:resolved': () => {
            loadAllTickets();
        },
        'ticket:message': (data) => {
            if (!data?.ticket?.ticketId) return;
            const t = data.ticket;
            setTickets((prev) => prev.map((item) => item.ticketId === t.ticketId ? { ...item, ...t } : item));
            setSelectedTicket((prev) => prev?.ticketId === t.ticketId ? { ...prev, ...t } : prev);
        },
    }, () => loadAllTickets());

    // Ensure existing feedback is always loaded when opening any resolved/closed ticket (including deep links)
    useEffect(() => {
        if (!selectedTicket?.ticketId || !['Resolved', 'Closed'].includes(selectedTicket.status)) {
            return;
        }
        let cancelled = false;
        fetchTicketFeedback(selectedTicket.ticketId)
            .then((fb) => {
                if (!cancelled) setFeedbackData(fb);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [selectedTicket?.ticketId, selectedTicket?.status]);

    const openTicketDetail = async (tkt) => {
        setSelectedTicket(tkt);
        setReplyText('');
        setReplyAttachments([]);
        setReopenReason('');
        setFeedbackData(null);
        setOverallRating(0);
        setResponseRating(0);
        setResolutionRating(0);
        setFeedbackComment('');
        setLoadingDetail(true);
        try {
            const fresh = await fetchSupportTicketById(tkt.ticketId);
            if (fresh) {
                setSelectedTicket(fresh);
                setTickets(prev => {
                    const next = prev.map(item => item.ticketId === fresh.ticketId ? fresh : item);
                    writeDeviceCache('support_tickets', user, next);
                    return next;
                });
            }
            if (['Resolved', 'Closed'].includes((fresh || tkt).status)) {
                try {
                    const fb = await fetchTicketFeedback((fresh || tkt).ticketId);
                    setFeedbackData(fb);
                } catch {
                    // Ignore feedback fetch error on initial view
                }
            }
        } catch {
            // Keep cached ticket snapshot
        } finally {
            setLoadingDetail(false);
        }
    };

    const handleReplyFiles = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (files.length === 0) return;

        if (replyAttachments.length + files.length > MAX_ATTACHMENTS) {
            toast.error(`Maximum ${MAX_ATTACHMENTS} images per reply.`);
            return;
        }
        const added = [];
        for (const file of files) {
            if (!ALLOWED_MIME_TYPES.includes(file.type)) {
                toast.error('Only JPEG, PNG, and WEBP images are allowed.');
                return;
            }
            if (file.size > MAX_FILE_BYTES) {
                toast.error(`"${file.name}" exceeds the 2 MB limit.`);
                return;
            }
            try {
                const dataUrl = await fileToDataUrl(file);
                added.push({ name: file.name, mimeType: file.type, size: file.size, dataUrl });
            } catch {
                toast.error(`Could not read "${file.name}".`);
                return;
            }
        }
        setReplyAttachments(prev => [...prev, ...added]);
    };

    const handleSendReply = async (e) => {
        e.preventDefault();
        if (!selectedTicket) return;
        const cleanMsg = replyText.trim();
        if (!cleanMsg && replyAttachments.length === 0) {
            toast.error('Write a message or attach an evidence photo.');
            return;
        }

        setSendingReply(true);
        try {
            const res = await replyToSupportTicket(selectedTicket.ticketId, {
                message: cleanMsg,
                attachments: replyAttachments,
            });
            if (res.ticket) {
                setSelectedTicket(res.ticket);
                setTickets(prev => {
                    const next = prev.map(item => item.ticketId === res.ticket.ticketId ? res.ticket : item);
                    writeDeviceCache('support_tickets', user, next);
                    return next;
                });
            }
            setReplyText('');
            setReplyAttachments([]);
            toast.success('Reply sent!');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not send reply.');
        } finally {
            setSendingReply(false);
        }
    };

    const handleReopen = async (e) => {
        e.preventDefault();
        if (!selectedTicket) return;
        const cleanReason = reopenReason.trim();
        if (cleanReason.length < 5) {
            toast.error('Please enter a short reason (at least 5 characters) to reopen.');
            return;
        }

        setReopening(true);
        try {
            const res = await reopenSupportTicket(selectedTicket.ticketId, cleanReason);
            if (res.ticket) {
                setSelectedTicket(res.ticket);
                setTickets(prev => {
                    const next = prev.map(item => item.ticketId === res.ticket.ticketId ? res.ticket : item);
                    writeDeviceCache('support_tickets', user, next);
                    return next;
                });
            }
            setReopenReason('');
            toast.success(`Ticket ${selectedTicket.ticketId} reopened!`);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not reopen ticket.');
        } finally {
            setReopening(false);
        }
    };

    const handleSubmitFeedback = async (e) => {
        e.preventDefault();
        if (!selectedTicket) return;
        if (!overallRating || !responseRating || !resolutionRating) {
            toast.error('Please select 1–5 stars for all three rating items.');
            return;
        }

        setSubmittingFeedback(true);
        try {
            const res = await submitTicketFeedback(selectedTicket.ticketId, {
                overallRating,
                responseQualityRating: responseRating,
                resolutionRating,
                comment: feedbackComment.trim(),
            });
            setFeedbackData(res.feedback);
            toast.success(res.message || 'Thank you for your feedback!');
        } catch (err) {
            if (err.response?.status === 409 && err.response?.data?.feedback) {
                setFeedbackData(err.response.data.feedback);
            }
            toast.error(err.response?.data?.message || 'Could not submit feedback.');
        } finally {
            setSubmittingFeedback(false);
        }
    };

    const renderStarPicker = (value, onChange, label) => (
        <div className="fe-fb-row">
            <span className="fe-fb-label">{label}</span>
            <div className="fe-fb-stars" role="radiogroup" aria-label={label}>
                {[1, 2, 3, 4, 5].map((star) => (
                    <button
                        key={star}
                        type="button"
                        aria-label={`${star} star${star > 1 ? 's' : ''}`}
                        className={`fe-fb-star-btn ${value >= star ? 'active' : ''}`}
                        onClick={() => onChange(star)}
                    >
                        <FiStar fill={value >= star ? '#F47721' : 'none'} />
                    </button>
                ))}
            </div>
        </div>
    );

    const filteredTickets = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return tickets.filter(tkt => {
            if (activeTab !== 'All') {
                if (activeTab === 'In Progress') {
                    if (!['In Progress', 'Waiting for Customer'].includes(tkt.status)) return false;
                } else if (tkt.status !== activeTab) {
                    return false;
                }
            }
            if (!q) return true;
            return `${tkt.ticketId} ${tkt.orderId || ''} ${tkt.issueCategory} ${tkt.description}`
                .toLowerCase()
                .includes(q);
        });
    }, [tickets, activeTab, searchQuery]);

    const tabCount = (tab) => {
        if (tab === 'All') return tickets.length;
        if (tab === 'In Progress') {
            return tickets.filter(t => ['In Progress', 'Waiting for Customer'].includes(t.status)).length;
        }
        return tickets.filter(t => t.status === tab).length;
    };

    if (!user) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <h2>Sign in to track your Support Tickets</h2>
                    <p>View responses, upload evidence, and track resolution progress.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    // Ticket Details View
    if (selectedTicket) {
        const messages = Array.isArray(selectedTicket.messages) ? selectedTicket.messages : [];
        const timeline = Array.isArray(selectedTicket.timeline) ? selectedTicket.timeline : [];
        const canReopen = ['Resolved', 'Closed'].includes(selectedTicket.status);

        return (
            <div className="fe-page-wrap fe-tkts-page">
                <div className="fe-tkts-header">
                    <div className="fe-tkts-header-left">
                        <button
                            type="button"
                            className="fe-tkts-back-btn"
                            aria-label="Back to My Support Tickets"
                            onClick={() => setSelectedTicket(null)}
                        >
                            <FiArrowLeft size={18} />
                        </button>
                        <div>
                            <h1>Ticket #{selectedTicket.ticketId}</h1>
                            <p>{selectedTicket.issueCategory} • {selectedTicket.restaurantName || 'FoodExpress'}</p>
                        </div>
                    </div>
                    <span className={`fe-sup-status-pill ${getStatusClass(selectedTicket.status)}`} style={{ fontSize: '12px', padding: '5px 12px' }}>
                        {selectedTicket.status}
                    </span>
                </div>

                {loadingDetail && (
                    <div style={{ fontSize: '12px', color: '#888888', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Spinner size="sm" /> Refreshing latest ticket updates...
                    </div>
                )}

                <div className="fe-tkt-detail-grid">
                    {/* Left Column: Issue Info, Evidence, Conversation & Reply */}
                    <div className="fe-tkt-card">
                        <div className="fe-tkt-meta-grid">
                            <div className="fe-tkt-meta-item">
                                <span>Related Order</span>
                                <strong>{selectedTicket.orderId ? `#${String(selectedTicket.orderId).slice(-6).toUpperCase()}` : 'General'}</strong>
                            </div>
                            <div className="fe-tkt-meta-item">
                                <span>Requested Resolution</span>
                                <strong>{selectedTicket.requestedResolution || 'Support Assistance'}</strong>
                            </div>
                            <div className="fe-tkt-meta-item">
                                <span>Created Date</span>
                                <strong>{formatDateTime(selectedTicket.createdAt)}</strong>
                            </div>
                            <div className="fe-tkt-meta-item">
                                <span>Last Updated</span>
                                <strong>{formatDateTime(selectedTicket.updatedAt)}</strong>
                            </div>
                        </div>

                        <h2>Issue Description</h2>
                        <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: '#444444', lineHeight: 1.55 }}>
                            {selectedTicket.description}
                        </p>

                        {Array.isArray(selectedTicket.attachments) && selectedTicket.attachments.length > 0 && (
                            <div style={{ marginBottom: '16px' }}>
                                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#222222', marginBottom: '6px' }}>
                                    Uploaded Evidence ({selectedTicket.attachments.length})
                                </div>
                                <div className="fe-sup-att-grid">
                                    {selectedTicket.attachments.map((att, idx) => (
                                        <a
                                            key={idx}
                                            href={att.dataUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="fe-sup-att-item"
                                        >
                                            <img src={att.dataUrl} alt={att.name || `Evidence ${idx + 1}`} />
                                        </a>
                                    ))}
                                </div>
                            </div>
                        )}

                        <h2>Support Responses &amp; Messages</h2>
                        <div className="fe-tkt-thread">
                            {selectedTicket.adminResponse && (
                                <div className="fe-tkt-msg support">
                                    <div className="fe-tkt-msg-head">
                                        <strong>FoodExpress Support</strong>
                                        <span>{formatDateShort(selectedTicket.updatedAt)}</span>
                                    </div>
                                    <div>{selectedTicket.adminResponse}</div>
                                </div>
                            )}

                            {messages.length === 0 && !selectedTicket.adminResponse ? (
                                <div className="fe-sup-empty" style={{ padding: '14px' }}>
                                    No replies yet. Add more details or evidence below if needed.
                                </div>
                            ) : (
                                messages.map((msg, idx) => (
                                    <div
                                        key={msg._id || idx}
                                        className={`fe-tkt-msg ${msg.senderRole === 'support' ? 'support' : ''}`}
                                    >
                                        <div className="fe-tkt-msg-head">
                                            <strong>{msg.senderRole === 'support' ? 'FoodExpress Support' : (msg.senderName || user.username)}</strong>
                                            <span>{formatDateTime(msg.createdAt)}</span>
                                        </div>
                                        {msg.message && <div>{msg.message}</div>}
                                        {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                                            <div className="fe-sup-att-grid">
                                                {msg.attachments.map((att, i) => (
                                                    <a
                                                        key={i}
                                                        href={att.dataUrl}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="fe-sup-att-item"
                                                    >
                                                        <img src={att.dataUrl} alt={att.name || `Attachment ${i + 1}`} />
                                                    </a>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>

                        {/* Reply Box (available while not Closed) */}
                        {selectedTicket.status !== 'Closed' && (
                            <form className="fe-tkt-reply-box" onSubmit={handleSendReply}>
                                <textarea
                                    rows={2}
                                    maxLength={2000}
                                    className="fe-sup-textarea"
                                    placeholder="Reply to support or share additional details..."
                                    value={replyText}
                                    onChange={(e) => setReplyText(e.target.value)}
                                />
                                {replyAttachments.length > 0 && (
                                    <div className="fe-sup-att-grid" style={{ marginTop: 0 }}>
                                        {replyAttachments.map((att, idx) => (
                                            <div key={`${att.name}-${idx}`} className="fe-sup-att-item">
                                                <img src={att.dataUrl} alt={att.name} />
                                                <button
                                                    type="button"
                                                    className="fe-sup-att-remove"
                                                    aria-label="Remove image"
                                                    onClick={() => setReplyAttachments(prev => prev.filter((_, i) => i !== idx))}
                                                >
                                                    <FiX size={11} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <div className="fe-tkt-reply-actions">
                                    <label className="fe-sup-link-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                        <FiUpload size={14} /> Attach Evidence
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            multiple
                                            style={{ display: 'none' }}
                                            onChange={handleReplyFiles}
                                        />
                                    </label>
                                    <button
                                        type="submit"
                                        className="fe-sup-help-btn"
                                        disabled={sendingReply}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                    >
                                        <FiSend size={13} /> {sendingReply ? 'Sending...' : 'Send Reply'}
                                    </button>
                                </div>
                            </form>
                        )}

                        {/* Customer Feedback on Resolved / Closed Tickets */}
                        {canReopen && (
                            feedbackData ? (
                                <div className="fe-fb-thanks">
                                    <div className="fe-fb-thanks-head">
                                        <FiCheckCircle size={18} /> Thank you for your feedback!
                                    </div>
                                    <div style={{ fontSize: '12.5px' }}>
                                        Your rating helps us improve FoodExpress Support.
                                    </div>
                                    <div className="fe-fb-summary-grid">
                                        <span><strong>Overall:</strong> {feedbackData.overallRating}/5 ★</span>
                                        <span><strong>Response:</strong> {feedbackData.responseQualityRating}/5 ★</span>
                                        <span><strong>Resolution:</strong> {feedbackData.resolutionRating}/5 ★</span>
                                    </div>
                                    {feedbackData.comment && (
                                        <div className="fe-fb-comment-box">“{feedbackData.comment}”</div>
                                    )}
                                </div>
                            ) : (
                                <form className="fe-fb-card" onSubmit={handleSubmitFeedback}>
                                    <h3>Rate Your Support Experience</h3>
                                    <p className="fe-fb-sub">
                                        This ticket is {selectedTicket.status.toLowerCase()}. Let us know how our team did.
                                    </p>
                                    {renderStarPicker(overallRating, setOverallRating, 'Overall Support')}
                                    {renderStarPicker(responseRating, setResponseRating, 'Response Quality')}
                                    {renderStarPicker(resolutionRating, setResolutionRating, 'Issue Resolution')}
                                    <textarea
                                        rows={2}
                                        maxLength={1000}
                                        className="fe-sup-textarea"
                                        style={{ marginTop: '10px' }}
                                        placeholder="Optional written feedback (tell us what went well or could be better)..."
                                        value={feedbackComment}
                                        onChange={(e) => setFeedbackComment(e.target.value)}
                                    />
                                    <button
                                        type="submit"
                                        className="fe-sup-help-btn"
                                        disabled={submittingFeedback}
                                        style={{ marginTop: '10px' }}
                                    >
                                        {submittingFeedback ? 'Submitting...' : 'Submit Feedback'}
                                    </button>
                                </form>
                            )
                        )}

                        {/* Reopen Ticket with Reason */}
                        {canReopen && (
                            <form className="fe-tkt-reopen-box" onSubmit={handleReopen}>
                                <strong style={{ fontSize: '13px', color: '#9A3412' }}>Issue not resolved? Reopen this ticket</strong>
                                <input
                                    type="text"
                                    className="fe-sup-input"
                                    placeholder="Briefly explain why you want to reopen this ticket..."
                                    value={reopenReason}
                                    onChange={(e) => setReopenReason(e.target.value)}
                                    required
                                />
                                <button
                                    type="submit"
                                    className="fe-sup-help-btn"
                                    disabled={reopening}
                                    style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                >
                                    <FiRefreshCw size={13} /> {reopening ? 'Reopening...' : 'Reopen Ticket'}
                                </button>
                            </form>
                        )}
                    </div>

                    {/* Right Column: Real Chronological Timeline */}
                    <div className="fe-tkt-card">
                        <h2>Ticket Timeline</h2>
                        {timeline.length === 0 ? (
                            <p style={{ fontSize: '12.5px', color: '#777777' }}>No recorded events yet.</p>
                        ) : (
                            <div className="fe-tkt-timeline">
                                {timeline.map((step, idx) => (
                                    <div key={idx} className="fe-tkt-tl-item">
                                        <span className="fe-tkt-tl-dot" />
                                        <div className="fe-tkt-tl-event">{step.event}</div>
                                        {step.note && <div className="fe-tkt-tl-note">{step.note}</div>}
                                        <div className="fe-tkt-tl-time">
                                            {formatDateTime(step.timestamp)} {step.actor ? `• ${step.actor}` : ''}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // Dashboard List View
    return (
        <div className="fe-page-wrap fe-tkts-page">
            <div className="fe-tkts-header">
                <div className="fe-tkts-header-left">
                    <button
                        type="button"
                        className="fe-tkts-back-btn"
                        aria-label="Back to Support Center"
                        onClick={() => setView('support')}
                    >
                        <FiArrowLeft size={18} />
                    </button>
                    <div>
                        <h1>My Support Tickets</h1>
                        <p>Track all your order issues, replies, and resolution timelines</p>
                    </div>
                </div>
                <button type="button" className="fe-sup-help-btn" onClick={() => setView('support')}>
                    + Report Issue
                </button>
            </div>

            <div className="fe-tkts-toolbar">
                <div className="fe-tkts-tabs" role="tablist" aria-label="Filter tickets by status">
                    {STATUS_TABS.map(tab => (
                        <button
                            key={tab}
                            type="button"
                            role="tab"
                            aria-selected={activeTab === tab}
                            className={`fe-tkts-tab ${activeTab === tab ? 'active' : ''}`}
                            onClick={() => setActiveTab(tab)}
                        >
                            {tab === 'All' ? 'All Tickets' : tab} ({tabCount(tab)})
                        </button>
                    ))}
                </div>
                <div className="fe-tkts-search">
                    <FiSearch className="fe-tkts-search-icon" />
                    <input
                        type="text"
                        aria-label="Search by Ticket ID"
                        placeholder="Search by Ticket ID (e.g. TKT-10001)"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
            </div>

            {loading ? (
                <LoadingBlock label="Loading your support tickets..." />
            ) : filteredTickets.length === 0 ? (
                <div className="fe-sup-empty" style={{ padding: '36px 16px' }}>
                    <FiCheckCircle size={26} color="#F47721" />
                    <p style={{ marginTop: '8px' }}>
                        {searchQuery || activeTab !== 'All'
                            ? 'No support tickets match your current filter.'
                            : 'No support tickets yet. Visit Support Center to report an order issue.'}
                    </p>
                    {(searchQuery || activeTab !== 'All') && (
                        <button
                            type="button"
                            className="fe-sup-help-btn"
                            onClick={() => {
                                setSearchQuery('');
                                setActiveTab('All');
                            }}
                        >
                            Show All Tickets
                        </button>
                    )}
                </div>
            ) : (
                <div className="fe-tkts-list">
                    {filteredTickets.map(tkt => (
                        <button
                            key={tkt.ticketId}
                            type="button"
                            className="fe-tkt-row"
                            onClick={() => openTicketDetail(tkt)}
                        >
                            <span className="fe-tkt-row-icon">
                                <FiMessageSquare size={18} />
                            </span>
                            <span className="fe-tkt-row-body">
                                <span className="fe-tkt-row-top">
                                    <span className="fe-tkt-row-id">#{tkt.ticketId}</span>
                                    <span className="fe-tkt-row-cat">• {tkt.issueCategory}</span>
                                </span>
                                <span className="fe-tkt-row-desc" style={{ display: 'block' }}>
                                    {tkt.description}
                                </span>
                                <span className="fe-tkt-row-meta">
                                    <span>Order: {tkt.orderId ? `#${String(tkt.orderId).slice(-6).toUpperCase()}` : 'General'}</span>
                                    <span>Created: {formatDateShort(tkt.createdAt)}</span>
                                    {Array.isArray(tkt.messages) && tkt.messages.length > 0 && (
                                        <span>{tkt.messages.length} {tkt.messages.length === 1 ? 'message' : 'messages'}</span>
                                    )}
                                </span>
                            </span>
                            <span className="fe-tkt-row-right">
                                <span className={`fe-sup-status-pill ${getStatusClass(tkt.status)}`}>
                                    {tkt.status}
                                </span>
                                <span style={{ fontSize: '11.5px', color: '#C2520A', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                    Details <FiChevronRight size={14} />
                                </span>
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default SupportTickets;
