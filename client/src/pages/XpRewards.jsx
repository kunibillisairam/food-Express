import React, { useContext, useMemo, useState, useEffect } from 'react';
import { AuthContext } from '../context/AuthContext';
import { FiAward, FiArrowRight, FiZap, FiCreditCard, FiTrendingUp, FiTrendingDown, FiChevronDown, FiChevronUp, FiShoppingBag } from 'react-icons/fi';
import axios from 'axios';
import API_BASE_URL from '../config';
import { toast } from 'react-hot-toast';
import { buildXpHistoryList } from '../utils/rewardFilters';
import './CustomerPages.css';

const MIN_REDEEM_XP = 30;
const XP_PER_RUPEE = 10;

const RANK_TIERS = [
    { name: 'Cadet', min: 0, next: 200 },
    { name: 'Explorer', min: 200, next: 500 },
    { name: 'Commander', min: 500, next: 1000 },
    { name: 'Admiral', min: 1000, next: 2000 },
];

const XpRewards = ({ setView }) => {
    const { user, syncLocalUser } = useContext(AuthContext);
    const currentXp = Number(user?.xp || 0);
    const maxConvertible = Math.floor(currentXp / XP_PER_RUPEE) * XP_PER_RUPEE;

    const [xpInput, setXpInput] = useState(
        maxConvertible >= MIN_REDEEM_XP ? String(Math.min(MIN_REDEEM_XP, maxConvertible)) : String(MIN_REDEEM_XP)
    );
    const [converting, setConverting] = useState(false);
    const [orders, setOrders] = useState([]);
    const [expandedKey, setExpandedKey] = useState(null);

    const xpHistory = useMemo(() => buildXpHistoryList(user), [user]);

    // Fetch user's real orders so clicking an XP history item shows why & which order credited it
    useEffect(() => {
        if (!user?.username) return;
        axios.get(`${API_BASE_URL}/api/orders/user/${encodeURIComponent(user.username)}`)
            .then(res => setOrders(Array.isArray(res.data) ? res.data : []))
            .catch(() => setOrders([]));
    }, [user?.username]);

    // Match an XP history row to its corresponding Order (by orderId or closest timestamp + earnedXp)
    const findRelatedOrder = (item) => {
        if (!Array.isArray(orders) || orders.length === 0) return null;

        // 1. Direct orderId match inside description (e.g. "#123456")
        const idMatch = (item.description || '').match(/#?(\d{5,})/);
        if (idMatch) {
            const byId = orders.find(o => String(o.orderId || '') === idMatch[1]);
            if (byId) return byId;
        }

        // 2. For earned XP rows, match closest order timestamp within 15 minutes (preferring same earnedXp)
        if (item.date && (item.type === 'Earned' || /order/i.test(item.description || ''))) {
            const txTime = new Date(item.date).getTime();
            const candidates = orders
                .map(o => {
                    const orderTime = new Date(o.createdAt).getTime();
                    const diffMs = Math.abs(txTime - orderTime);
                    return { order: o, diffMs, xpMatch: Number(o.earnedXp) === Number(item.xp) };
                })
                .filter(c => Number.isFinite(c.diffMs) && c.diffMs <= 15 * 60 * 1000)
                .sort((a, b) => {
                    if (a.xpMatch !== b.xpMatch) return a.xpMatch ? -1 : 1;
                    return a.diffMs - b.diffMs;
                });

            if (candidates.length > 0) return candidates[0].order;
        }

        return null;
    };

    if (!user) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <FiAward size={28} color="#F47721" />
                    <h2>Sign in to view XP &amp; Rewards</h2>
                    <p>Track the XP you earn on orders and convert it into wallet cash.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    const tier = [...RANK_TIERS].reverse().find(t => currentXp >= t.min) || RANK_TIERS[0];
    const progressPct = Math.min(100, Math.max(4, Math.round(((currentXp - tier.min) / (tier.next - tier.min)) * 100)));
    const nextTier = RANK_TIERS.find(t => t.min > currentXp);

    const parsedInput = Math.floor(Number(xpInput) || 0);
    const effectiveXp = Math.floor(parsedInput / XP_PER_RUPEE) * XP_PER_RUPEE;
    const rupeePreview = effectiveXp / XP_PER_RUPEE;
    const canConvert =
        !converting &&
        currentXp >= MIN_REDEEM_XP &&
        parsedInput >= MIN_REDEEM_XP &&
        effectiveXp >= MIN_REDEEM_XP &&
        effectiveXp <= currentXp;

    const handleConvert = async (e) => {
        e.preventDefault();
        if (currentXp < MIN_REDEEM_XP) {
            toast.error(`You need at least ${MIN_REDEEM_XP} XP to convert to wallet money.`);
            return;
        }
        if (parsedInput < MIN_REDEEM_XP) {
            toast.error(`Minimum conversion is ${MIN_REDEEM_XP} XP (₹${MIN_REDEEM_XP / XP_PER_RUPEE}).`);
            return;
        }
        if (effectiveXp > currentXp) {
            toast.error('You cannot convert more XP than you have.');
            return;
        }

        setConverting(true);
        try {
            const res = await axios.post(`${API_BASE_URL}/api/users/redeem-xp`, {
                username: user.username,
                xpAmount: effectiveXp,
            });
            const data = res.data || {};
            if (syncLocalUser) {
                syncLocalUser({
                    walletBalance: data.newBalance ?? ((user.walletBalance || 0) + rupeePreview),
                    xp: data.newXp ?? Math.max(0, currentXp - effectiveXp),
                    rank: data.newRank || user.rank,
                    ...(Array.isArray(data.transactions) ? { transactions: data.transactions } : {}),
                    ...(Array.isArray(data.xpHistory) ? { xpHistory: data.xpHistory } : {}),
                });
            }
            toast.success(data.message || `Converted ${effectiveXp} XP into ₹${rupeePreview} wallet cash!`);
            const remaining = Math.floor((data.newXp ?? Math.max(0, currentXp - effectiveXp)) / XP_PER_RUPEE) * XP_PER_RUPEE;
            setXpInput(remaining >= MIN_REDEEM_XP ? String(Math.min(MIN_REDEEM_XP, remaining)) : String(MIN_REDEEM_XP));
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to convert XP. Please try again.');
        } finally {
            setConverting(false);
        }
    };

    const quickOptions = [30, 50, 100].filter(v => v <= maxConvertible);

    return (
        <div className="fe-page-wrap">
            <div className="fe-page-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                    <h1>XP &amp; Rewards</h1>
                    <p>View your earned XP history and convert XP directly into Wallet money</p>
                </div>
                <button
                    type="button"
                    className="fe-secondary-btn"
                    onClick={() => setView('wallet')}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                    <FiCreditCard size={15} /> Go to Wallet (₹{user.walletBalance || 0})
                </button>
            </div>

            {/* Hero XP Summary Card */}
            <div
                style={{
                    background: 'linear-gradient(135deg, #0f172a 0%, #312e81 60%, #4f46e5 100%)',
                    color: '#FFFFFF',
                    borderRadius: '16px',
                    padding: '24px',
                    marginBottom: '20px',
                    boxShadow: '0 8px 24px rgba(49, 46, 129, 0.25)',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                    <div>
                        <div style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1.4px', color: '#a5b4fc', fontWeight: 600 }}>
                            Available XP Balance
                        </div>
                        <div style={{ fontSize: '42px', fontWeight: 800, lineHeight: 1.15, marginTop: '4px' }}>
                            {currentXp} <span style={{ fontSize: '16px', fontWeight: 600, color: '#c7d2fe' }}>XP</span>
                        </div>
                        <div style={{ marginTop: '8px', display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'rgba(255,255,255,0.12)', padding: '5px 12px', borderRadius: '999px', fontSize: '12.5px', fontWeight: 600 }}>
                            <FiZap color="#38bdf8" /> {user.rank || tier.name}
                            <span style={{ opacity: 0.7 }}>•</span>
                            <span>Worth ₹{Math.floor(currentXp / XP_PER_RUPEE)}</span>
                        </div>
                    </div>
                    <FiAward size={48} color="#38bdf8" style={{ opacity: 0.85 }} />
                </div>

                <div style={{ marginTop: '20px' }}>
                    <div style={{ height: '8px', background: 'rgba(255,255,255,0.16)', borderRadius: '999px', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${progressPct}%`, background: 'linear-gradient(90deg, #38bdf8, #a78bfa)', borderRadius: '999px', transition: 'width 0.3s ease' }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '12px', color: '#c7d2fe' }}>
                        <span>{user.rank || tier.name}</span>
                        <span>{nextTier ? `Next: ${nextTier.name} (${nextTier.min} XP)` : 'Max Rank Reached'}</span>
                    </div>
                </div>
            </div>

            {/* Convert XP to Wallet Money */}
            <div className="fe-txn-panel" style={{ marginBottom: '20px' }}>
                <h2 style={{ marginBottom: '6px' }}>Convert XP to Wallet Money</h2>
                <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 16px' }}>
                    Rate: <strong>{XP_PER_RUPEE} XP = ₹1</strong> • Minimum conversion: <strong>{MIN_REDEEM_XP} XP (₹{MIN_REDEEM_XP / XP_PER_RUPEE})</strong>. Converted money is added directly to your FoodExpress Wallet.
                </p>

                <form onSubmit={handleConvert}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginBottom: '12px' }}>
                        <div style={{ flex: '1 1 200px' }}>
                            <label htmlFor="fe-xp-input" style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                                XP to Convert (multiples of 10)
                            </label>
                            <input
                                id="fe-xp-input"
                                type="number"
                                min={MIN_REDEEM_XP}
                                step={10}
                                max={maxConvertible || MIN_REDEEM_XP}
                                className="fe-input"
                                value={xpInput}
                                onChange={(e) => setXpInput(e.target.value)}
                                placeholder="e.g. 30"
                                style={{ marginBottom: 0 }}
                            />
                        </div>

                        <div style={{ flex: '1 1 130px', padding: '10px 16px', background: '#FFF2E5', border: '1px solid #F4C7A1', borderRadius: '10px', textAlign: 'center', minWidth: '120px' }}>
                            <div style={{ fontSize: '11px', color: '#9a3412', fontWeight: 600 }}>You Receive</div>
                            <div style={{ fontSize: '20px', fontWeight: 800, color: '#F47721' }}>₹{parsedInput >= MIN_REDEEM_XP ? rupeePreview : 0}</div>
                        </div>

                        <button
                            type="submit"
                            className="fe-primary-btn"
                            disabled={!canConvert}
                            style={{
                                flex: '1 1 180px',
                                justifyContent: 'center',
                                height: '44px',
                                padding: '0 20px',
                                opacity: canConvert ? 1 : 0.55,
                                cursor: canConvert ? 'pointer' : 'not-allowed',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                            }}
                        >
                            {converting ? 'Converting...' : <>Convert to Wallet <FiArrowRight /></>}
                        </button>
                    </div>

                    {maxConvertible >= MIN_REDEEM_XP && (
                        <div className="fe-quick-chips" style={{ marginBottom: '8px' }}>
                            {quickOptions.map((val) => (
                                <button
                                    key={val}
                                    type="button"
                                    className={`fe-chip-btn ${Number(xpInput) === val ? 'active' : ''}`}
                                    onClick={() => setXpInput(String(val))}
                                >
                                    {val} XP → ₹{val / XP_PER_RUPEE}
                                </button>
                            ))}
                            <button
                                type="button"
                                className={`fe-chip-btn ${Number(xpInput) === maxConvertible ? 'active' : ''}`}
                                onClick={() => setXpInput(String(maxConvertible))}
                            >
                                Max ({maxConvertible} XP → ₹{maxConvertible / XP_PER_RUPEE})
                            </button>
                        </div>
                    )}

                    {currentXp < MIN_REDEEM_XP && (
                        <div className="fe-notice-box" style={{ marginTop: '10px', marginBottom: 0 }}>
                            You currently have <strong>{currentXp} XP</strong>. Earn <strong>{MIN_REDEEM_XP - currentXp} more XP</strong> by placing orders to unlock conversion to wallet cash.
                        </div>
                    )}
                </form>
            </div>

            {/* XP History (Separate from Wallet History) */}
            <div className="fe-txn-panel">
                <h2>XP Earned &amp; Activity History</h2>
                {xpHistory.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '28px 10px', color: '#777777', fontSize: '13px' }}>
                        No XP activity recorded yet. Place an order of ₹100 or more to start earning XP!
                    </div>
                ) : (
                    xpHistory.map((item, idx) => {
                        const rowKey = item.id || idx;
                        const isDeduction = item.type === 'Redeemed' || item.type === 'Deducted';
                        const isExpanded = expandedKey === rowKey;
                        const relatedOrder = isExpanded ? findRelatedOrder(item) : null;
                        const reasonText = isDeduction
                            ? (/convert/i.test(item.description || '')
                                ? `Converted ${item.xp} XP into ₹${item.xp / XP_PER_RUPEE} wallet cash (rate: 10 XP = ₹1).`
                                : `Used ${item.xp} XP as a discount or adjustment on your account.`)
                            : `Credited for placing an eligible FoodExpress order (orders ≥ ₹100 earn 10 XP base + 5 XP per extra ₹50).`;

                        return (
                            <div
                                key={rowKey}
                                style={{
                                    borderBottom: '1px solid #F2ECE4',
                                    transition: 'background-color 0.15s',
                                }}
                            >
                                <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setExpandedKey(isExpanded ? null : rowKey)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            setExpandedKey(isExpanded ? null : rowKey);
                                        }
                                    }}
                                    className="fe-txn-row"
                                    style={{
                                        borderBottom: 'none',
                                        cursor: 'pointer',
                                        padding: '12px 6px',
                                        borderRadius: '8px',
                                        background: isExpanded ? '#FFF9F2' : 'transparent',
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <div
                                            style={{
                                                width: '34px',
                                                height: '34px',
                                                borderRadius: '10px',
                                                background: isDeduction ? '#fef2f2' : '#eef2ff',
                                                color: isDeduction ? '#dc2626' : '#4f46e5',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                flexShrink: 0,
                                            }}
                                        >
                                            {isDeduction ? <FiTrendingDown size={16} /> : <FiTrendingUp size={16} />}
                                        </div>
                                        <div>
                                            <div className="fe-txn-desc" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <span>{item.description}</span>
                                                {isExpanded
                                                    ? <FiChevronUp size={14} color="#F47721" />
                                                    : <FiChevronDown size={14} color="#999999" />}
                                            </div>
                                            <div className="txn-date" style={{ fontSize: '12px', color: '#888' }}>
                                                {item.date ? item.date.toLocaleString() : '—'} • Click for details
                                            </div>
                                        </div>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <div className={`fe-txn-amount ${isDeduction ? 'debit' : 'credit'}`}>
                                            {isDeduction ? '-' : '+'} {item.xp} XP
                                        </div>
                                        <span className={`fe-txn-badge ${isDeduction ? 'debit' : 'credit'}`}>
                                            {item.type.toUpperCase()}
                                        </span>
                                    </div>
                                </div>

                                {isExpanded && (
                                    <div
                                        style={{
                                            margin: '0 6px 12px 44px',
                                            padding: '12px 14px',
                                            background: '#FFF9F2',
                                            border: '1px solid #EFE8DF',
                                            borderRadius: '10px',
                                            fontSize: '12.5px',
                                            color: '#444444',
                                        }}
                                    >
                                        <div style={{ marginBottom: relatedOrder ? '10px' : '0' }}>
                                            <strong style={{ color: '#222222' }}>Reason: </strong>
                                            <span>{reasonText}</span>
                                        </div>

                                        {relatedOrder ? (
                                            <div style={{ borderTop: '1px dashed #E6D8C8', paddingTop: '10px' }}>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
                                                    <span style={{ fontWeight: 700, color: '#222222', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                                        <FiShoppingBag color="#F47721" size={13} />
                                                        Order #{relatedOrder.orderId || String(relatedOrder._id || '').slice(-6)}
                                                    </span>
                                                    <span style={{ fontSize: '11px', fontWeight: 700, color: relatedOrder.status === 'Delivered' ? '#299B55' : relatedOrder.status === 'Cancelled' ? '#D94B4B' : '#F47721' }}>
                                                        {relatedOrder.status || 'Placed'}
                                                    </span>
                                                </div>
                                                <div style={{ color: '#555555', marginBottom: '6px' }}>
                                                    <strong>Items: </strong>
                                                    {Array.isArray(relatedOrder.items) && relatedOrder.items.length > 0
                                                        ? relatedOrder.items.map(i => `${i.name} ×${i.quantity || 1}`).join(', ')
                                                        : '—'}
                                                </div>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                                    <span>
                                                        <strong>Order Total: </strong>₹{relatedOrder.totalAmount} •{' '}
                                                        <span style={{ color: '#777777' }}>
                                                            {relatedOrder.createdAt ? new Date(relatedOrder.createdAt).toLocaleString() : '—'}
                                                        </span>
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setView('my-orders');
                                                        }}
                                                        style={{
                                                            background: 'none',
                                                            border: 'none',
                                                            color: '#F47721',
                                                            fontSize: '12px',
                                                            fontWeight: 700,
                                                            cursor: 'pointer',
                                                            padding: 0,
                                                        }}
                                                    >
                                                        View in Orders →
                                                    </button>
                                                </div>
                                            </div>
                                        ) : !isDeduction ? (
                                            <div style={{ marginTop: '6px', color: '#777777', fontSize: '12px' }}>
                                                No exact matching order was linked to this older credit entry.
                                            </div>
                                        ) : null}
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default XpRewards;
