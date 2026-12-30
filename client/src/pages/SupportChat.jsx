import React, { useContext, useEffect, useState, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { toast } from 'react-hot-toast';
import {
    FiArrowLeft, FiPlus, FiSend, FiImage, FiX, FiMessageSquare, FiHeadphones
} from 'react-icons/fi';
import { AuthContext } from '../context/AuthContext';
import API_BASE_URL from '../config';
import {
    fetchAgentAvailability,
    fetchMyConversations,
    startConversation,
    fetchConversationById,
    sendChatMessageRest,
    markConversationRead,
    endConversation,
} from '../services/supportChatApi';
import './CustomerPages.css';
import './SupportChat.css';

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const formatTime = (value) => {
    if (!value) return '';
    try {
        return new Date(value).toLocaleTimeString('en-IN', {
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
        });
    } catch {
        return '';
    }
};

const fileToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Read error'));
    reader.readAsDataURL(file);
});

const SupportChat = ({ setView }) => {
    const { user } = useContext(AuthContext);
    const [conversations, setConversations] = useState([]);
    const [activeConv, setActiveConv] = useState(null);
    const [loadingList, setLoadingList] = useState(true);
    const [startingChat, setStartingChat] = useState(false);

    const [agentOnline, setAgentOnline] = useState(false);
    const [onlineCount, setOnlineCount] = useState(0);
    const [connStatus, setConnStatus] = useState('connecting'); // 'connected' | 'reconnecting' | 'offline'

    const [text, setText] = useState('');
    const [attachment, setAttachment] = useState(null);
    const [sending, setSending] = useState(false);

    const socketRef = useRef(null);
    const messagesEndRef = useRef(null);
    const activeConvIdRef = useRef(null);

    const isAgentUser = user?.role === 'admin';
    const myRole = isAgentUser ? 'agent' : 'customer';

    useEffect(() => {
        activeConvIdRef.current = activeConv?.conversationId || null;
    }, [activeConv?.conversationId]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [activeConv?.messages?.length]);

    const loadInitial = useCallback(async () => {
        if (!user) {
            setLoadingList(false);
            return;
        }
        setLoadingList(true);
        try {
            const [avail, list] = await Promise.all([
                fetchAgentAvailability().catch(() => ({ available: false, onlineAgents: 0 })),
                fetchMyConversations().catch(() => []),
            ]);
            setAgentOnline(Boolean(avail.available));
            setOnlineCount(Number(avail.onlineAgents || 0));
            setConversations(list);
            if (list.length > 0 && !activeConvIdRef.current) {
                setActiveConv(list[0]);
            }
        } finally {
            setLoadingList(false);
        }
    }, [user]);

    useEffect(() => {
        loadInitial();
    }, [user?._id, user?.username]);

    // Authenticated Socket.IO connection (/support-chat namespace)
    useEffect(() => {
        if (!user) return;
        const token = user.authToken || localStorage.getItem('authToken') || '';
        if (!token) {
            setConnStatus('offline');
            return;
        }

        const socket = io(`${API_BASE_URL}/support-chat`, {
            auth: { token },
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionAttempts: 10,
            reconnectionDelay: 1200,
        });
        socketRef.current = socket;

        socket.on('connect', () => {
            setConnStatus('connected');
            if (activeConvIdRef.current) {
                socket.emit('join-conversation', activeConvIdRef.current);
            }
        });

        socket.on('disconnect', () => {
            setConnStatus('reconnecting');
        });

        socket.on('connect_error', () => {
            setConnStatus('offline');
        });

        socket.io.on('reconnect_attempt', () => {
            setConnStatus('reconnecting');
        });

        socket.on('agents-status', (payload) => {
            setAgentOnline(Boolean(payload?.available));
            setOnlineCount(Number(payload?.onlineCount || 0));
        });

        socket.on('new-message', ({ conversationId, message }) => {
            if (!conversationId || !message) return;
            setConversations(prev => {
                const exists = prev.some(c => c.conversationId === conversationId);
                if (!exists) return prev;
                return prev.map(c => {
                    if (c.conversationId !== conversationId) return c;
                    const dup = (c.messages || []).some(m => m._id && m._id === message._id);
                    if (dup) return c;
                    return { ...c, messages: [...(c.messages || []), message], updatedAt: message.createdAt };
                });
            });

            if (activeConvIdRef.current === conversationId) {
                setActiveConv(prev => {
                    if (!prev || prev.conversationId !== conversationId) return prev;
                    const dup = (prev.messages || []).some(m => m._id && m._id === message._id);
                    if (dup) return prev;
                    return { ...prev, messages: [...(prev.messages || []), message], updatedAt: message.createdAt };
                });
                if (message.senderRole !== myRole) {
                    socket.emit('mark-read', { conversationId });
                }
            }
        });

        socket.on('new-conversation', (conv) => {
            if (!conv?.conversationId) return;
            setConversations(prev => {
                if (prev.some(c => c.conversationId === conv.conversationId)) return prev;
                return [conv, ...prev];
            });
        });

        socket.on('messages-read', ({ conversationId, readerRole }) => {
            const markFn = (c) => {
                if (c.conversationId !== conversationId) return c;
                return {
                    ...c,
                    messages: (c.messages || []).map(m =>
                        m.senderRole !== readerRole ? { ...m, status: 'read' } : m
                    ),
                };
            };
            setConversations(prev => prev.map(markFn));
            setActiveConv(prev => (prev ? markFn(prev) : prev));
        });

        socket.on('conversation-ended', ({ conversationId, endedAt, endedBy }) => {
            const endFn = (c) => c.conversationId === conversationId
                ? { ...c, status: 'ended', endedAt, endedBy }
                : c;
            setConversations(prev => prev.map(endFn));
            setActiveConv(prev => (prev ? endFn(prev) : prev));
        });

        return () => {
            socket.disconnect();
            socketRef.current = null;
        };
    }, [user?._id, user?.authToken, myRole]);

    // Join room & mark read whenever active conversation changes
    useEffect(() => {
        if (!activeConv?.conversationId) return;
        const convId = activeConv.conversationId;
        if (socketRef.current?.connected) {
            socketRef.current.emit('join-conversation', convId);
            socketRef.current.emit('mark-read', { conversationId: convId });
        } else {
            markConversationRead(convId).catch(() => {});
        }
    }, [activeConv?.conversationId]);

    const handleSelectConversation = async (conv) => {
        setActiveConv(conv);
        try {
            const fresh = await fetchConversationById(conv.conversationId);
            if (fresh) {
                setActiveConv(fresh);
                setConversations(prev => prev.map(c => c.conversationId === fresh.conversationId ? fresh : c));
            }
        } catch {
            // keep local snapshot
        }
    };

    const handleStartNewChat = async () => {
        setStartingChat(true);
        try {
            const created = await startConversation({ subject: 'Support Chat' });
            if (created) {
                setConversations(prev => [created, ...prev.filter(c => c.conversationId !== created.conversationId)]);
                setActiveConv(created);
                toast.success(`Chat ${created.conversationId} started`);
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not start chat.');
        } finally {
            setStartingChat(false);
        }
    };

    const handlePickImage = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!ALLOWED_MIME_TYPES.includes(file.type)) {
            toast.error('Only JPEG, PNG, and WEBP images are allowed.');
            return;
        }
        if (file.size > MAX_FILE_BYTES) {
            toast.error('Image must be 2 MB or smaller.');
            return;
        }
        try {
            const dataUrl = await fileToDataUrl(file);
            setAttachment({ name: file.name, mimeType: file.type, size: file.size, dataUrl });
        } catch {
            toast.error('Could not read image.');
        }
    };

    const handleSend = async (e) => {
        e.preventDefault();
        if (!activeConv || activeConv.status === 'ended') return;
        const cleanText = text.trim();
        if (!cleanText && !attachment) return;

        setSending(true);
        const payload = {
            conversationId: activeConv.conversationId,
            text: cleanText,
            attachment,
        };

        try {
            if (socketRef.current?.connected) {
                await new Promise((resolve, reject) => {
                    socketRef.current.emit('send-message', payload, (ack) => {
                        if (ack?.ok) resolve(ack.message);
                        else reject(new Error(ack?.error || 'Send failed'));
                    });
                });
            } else {
                const res = await sendChatMessageRest(activeConv.conversationId, { text: cleanText, attachment });
                if (res.conversation) {
                    setActiveConv(res.conversation);
                    setConversations(prev =>
                        prev.map(c => c.conversationId === res.conversation.conversationId ? res.conversation : c)
                    );
                }
            }
            setText('');
            setAttachment(null);
        } catch (err) {
            toast.error(err.message || 'Could not send message.');
        } finally {
            setSending(false);
        }
    };

    const handleEndChat = async () => {
        if (!activeConv || activeConv.status === 'ended') return;
        if (!window.confirm(`End conversation ${activeConv.conversationId}?`)) return;
        try {
            if (socketRef.current?.connected) {
                await new Promise((resolve, reject) => {
                    socketRef.current.emit('end-conversation', { conversationId: activeConv.conversationId }, (ack) => {
                        if (ack?.ok) resolve();
                        else reject(new Error(ack?.error || 'Failed to end'));
                    });
                });
            } else {
                const updated = await endConversation(activeConv.conversationId);
                if (updated) {
                    setActiveConv(updated);
                    setConversations(prev =>
                        prev.map(c => c.conversationId === updated.conversationId ? updated : c)
                    );
                }
            }
            toast.success('Conversation ended.');
        } catch (err) {
            toast.error(err.message || 'Could not end conversation.');
        }
    };

    if (!user) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <h2>Sign in to chat with Support</h2>
                    <p>Start a live conversation or view your previous support chats.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="fe-page-wrap fe-chat-page">
            <div className="fe-chat-topbar">
                <div className="fe-chat-topbar-left">
                    <button
                        type="button"
                        className="fe-chat-back-btn"
                        aria-label="Back to Support Center"
                        onClick={() => setView('support')}
                    >
                        <FiArrowLeft size={18} />
                    </button>
                    <h1>{isAgentUser ? 'Support Agent Inbox' : 'Live Support Chat'}</h1>
                </div>

                <div className="fe-chat-status-badges">
                    <span className={`fe-chat-pill ${agentOnline ? 'online' : 'offline'}`}>
                        <span className="fe-chat-dot" />
                        {agentOnline ? `Support Online (${onlineCount})` : 'No Agents Online'}
                    </span>
                    <span className={`fe-chat-pill ${connStatus === 'connected' ? 'online' : connStatus === 'reconnecting' ? 'reconnecting' : 'offline'}`}>
                        {connStatus === 'connected' ? 'Connected' : connStatus === 'reconnecting' ? 'Reconnecting...' : 'Offline mode'}
                    </span>
                </div>
            </div>

            <div className="fe-chat-shell">
                {/* Left Sidebar: Previous Conversations */}
                <aside className="fe-chat-sidebar" aria-label="Previous conversations">
                    <div className="fe-chat-sidebar-head">
                        <h2>Conversations ({conversations.length})</h2>
                        {!isAgentUser && (
                            <button
                                type="button"
                                className="fe-chat-new-btn"
                                disabled={startingChat}
                                onClick={handleStartNewChat}
                            >
                                <FiPlus size={14} /> {startingChat ? '...' : 'New Chat'}
                            </button>
                        )}
                    </div>

                    <div className="fe-chat-conv-list">
                        {loadingList ? (
                            <div style={{ padding: '16px', fontSize: '12.5px', color: '#777777', textAlign: 'center' }}>
                                Loading chats...
                            </div>
                        ) : conversations.length === 0 ? (
                            <div style={{ padding: '16px', fontSize: '12.5px', color: '#777777', textAlign: 'center' }}>
                                No previous conversations yet.
                            </div>
                        ) : (
                            conversations.map(conv => {
                                const lastMsg = conv.messages?.[conv.messages.length - 1];
                                const preview = lastMsg
                                    ? (lastMsg.text || '📷 Image attachment')
                                    : 'Conversation started';
                                const isActive = activeConv?.conversationId === conv.conversationId;
                                return (
                                    <button
                                        key={conv.conversationId}
                                        type="button"
                                        className={`fe-chat-conv-item ${isActive ? 'active' : ''}`}
                                        onClick={() => handleSelectConversation(conv)}
                                    >
                                        <div className="fe-chat-conv-top">
                                            <span className="fe-chat-conv-id">
                                                {isAgentUser ? `${conv.userName} • ` : ''}{conv.conversationId}
                                            </span>
                                            <span className={`fe-chat-conv-status ${conv.status === 'ended' ? 'ended' : ''}`}>
                                                {conv.status === 'ended' ? 'Ended' : 'Active'}
                                            </span>
                                        </div>
                                        <div className="fe-chat-conv-preview">{preview}</div>
                                        <div className="fe-chat-conv-time">
                                            {formatDateShort(conv.updatedAt || conv.createdAt)}
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </aside>

                {/* Right Main Chat Window */}
                <section className="fe-chat-main" aria-label="Chat conversation">
                    {!activeConv ? (
                        <div className="fe-chat-empty-state">
                            <FiHeadphones size={34} color="#F47721" />
                            <h3>Start a Conversation</h3>
                            <p>
                                {agentOnline
                                    ? 'A support agent is online now. Click below to start chatting.'
                                    : 'No support agents are connected right now. You can leave a message or submit a support ticket.'}
                            </p>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                                {!isAgentUser && (
                                    <button
                                        type="button"
                                        className="fe-chat-send-btn"
                                        disabled={startingChat}
                                        onClick={handleStartNewChat}
                                    >
                                        <FiMessageSquare size={15} /> Start Chat
                                    </button>
                                )}
                                {!agentOnline && (
                                    <button
                                        type="button"
                                        className="fe-chat-ticket-btn"
                                        style={{ padding: '10px 14px', fontSize: '13px' }}
                                        onClick={() => setView('support')}
                                    >
                                        Submit a Support Ticket
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="fe-chat-main-head">
                                <div>
                                    <div className="fe-chat-main-title">
                                        {activeConv.conversationId}
                                        {isAgentUser ? ` • ${activeConv.userName}` : ''}
                                    </div>
                                    <div className="fe-chat-main-sub">
                                        {activeConv.status === 'ended'
                                            ? `Ended ${activeConv.endedAt ? formatDateShort(activeConv.endedAt) : ''}`
                                            : (agentOnline ? 'Support team is available' : 'Messages saved for support team')}
                                    </div>
                                </div>
                                {activeConv.status !== 'ended' && (
                                    <button type="button" className="fe-chat-end-btn" onClick={handleEndChat}>
                                        End Conversation
                                    </button>
                                )}
                            </div>

                            {!agentOnline && !isAgentUser && activeConv.status !== 'ended' && (
                                <div className="fe-chat-offline-banner">
                                    <span>
                                        No support agents are online right now. You can leave a message here or submit a ticket for tracked resolution.
                                    </span>
                                    <button
                                        type="button"
                                        className="fe-chat-ticket-btn"
                                        onClick={() => setView('support')}
                                    >
                                        Submit Ticket
                                    </button>
                                </div>
                            )}

                            <div className="fe-chat-messages">
                                {(activeConv.messages || []).length === 0 ? (
                                    <div style={{ textAlign: 'center', margin: 'auto', fontSize: '13px', color: '#888888' }}>
                                        Send a message below to begin this conversation.
                                    </div>
                                ) : (
                                    activeConv.messages.map((msg, idx) => {
                                        const isMe = msg.senderRole === myRole;
                                        return (
                                            <div key={msg._id || idx} className={`fe-chat-bubble-row ${isMe ? 'me' : 'other'}`}>
                                                <span className="fe-chat-sender">
                                                    {isMe ? 'You' : msg.senderName}
                                                    {msg.senderRole === 'agent' && !isMe ? ' (Support)' : ''}
                                                </span>
                                                <div className="fe-chat-bubble">
                                                    {msg.text && <div>{msg.text}</div>}
                                                    {msg.attachment?.dataUrl && (
                                                        <a href={msg.attachment.dataUrl} target="_blank" rel="noreferrer">
                                                            <img
                                                                src={msg.attachment.dataUrl}
                                                                alt={msg.attachment.name || 'Attachment'}
                                                                className="fe-chat-bubble-img"
                                                            />
                                                        </a>
                                                    )}
                                                </div>
                                                <span className="fe-chat-msg-meta">
                                                    <span>{formatTime(msg.createdAt)}</span>
                                                    {isMe && (
                                                        <span className={`fe-chat-read-tick ${msg.status === 'read' ? 'read' : ''}`}>
                                                            {msg.status === 'read' ? '✓✓ Read' : msg.status === 'delivered' ? '✓✓ Delivered' : '✓ Sent'}
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                        );
                                    })
                                )}
                                <div ref={messagesEndRef} />
                            </div>

                            {activeConv.status === 'ended' ? (
                                <div className="fe-chat-ended-note">
                                    This conversation has ended.{' '}
                                    {!isAgentUser && (
                                        <button
                                            type="button"
                                            className="fe-sup-link-btn"
                                            onClick={handleStartNewChat}
                                        >
                                            Start a new chat
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <form className="fe-chat-composer" onSubmit={handleSend}>
                                    {attachment && (
                                        <div className="fe-chat-att-preview">
                                            <img src={attachment.dataUrl} alt={attachment.name} />
                                            <span>{attachment.name}</span>
                                            <button
                                                type="button"
                                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#666666' }}
                                                onClick={() => setAttachment(null)}
                                                aria-label="Remove attachment"
                                            >
                                                <FiX size={14} />
                                            </button>
                                        </div>
                                    )}
                                    <div className="fe-chat-composer-row">
                                        <label className="fe-chat-attach-btn" title="Attach image">
                                            <FiImage size={17} />
                                            <input
                                                type="file"
                                                accept="image/jpeg,image/png,image/webp"
                                                style={{ display: 'none' }}
                                                onChange={handlePickImage}
                                            />
                                        </label>
                                        <input
                                            type="text"
                                            className="fe-chat-input"
                                            placeholder="Type your message..."
                                            maxLength={2000}
                                            value={text}
                                            onChange={(e) => setText(e.target.value)}
                                        />
                                        <button
                                            type="submit"
                                            className="fe-chat-send-btn"
                                            disabled={sending || (!text.trim() && !attachment)}
                                        >
                                            <FiSend size={14} /> {sending ? '...' : 'Send'}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </>
                    )}
                </section>
            </div>
        </div>
    );
};

export default SupportChat;
