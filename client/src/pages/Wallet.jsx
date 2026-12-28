import React, { useContext, useState } from 'react';
import { AuthContext } from '../context/AuthContext';
import { FiCreditCard, FiPlus, FiX, FiAward } from 'react-icons/fi';
import { toast } from 'react-hot-toast';
import { isWalletMoneyTransaction } from '../utils/rewardFilters';
import './CustomerPages.css';

const QUICK_AMOUNTS = [100, 200, 500, 1000];

const Wallet = ({ setView }) => {
    const { user } = useContext(AuthContext);
    const [showAddModal, setShowAddModal] = useState(false);
    const [amount, setAmount] = useState('200');
    const [method, setMethod] = useState('upi');

    if (!user) {
        return (
            <div className="fe-page-wrap">
                <div className="fe-empty-panel">
                    <FiCreditCard size={28} color="#F47721" />
                    <h2>Sign in to view Wallet</h2>
                    <p>Check your FoodExpress wallet balance and transaction history.</p>
                    <button type="button" className="fe-primary-btn" onClick={() => setView('login')}>
                        Login
                    </button>
                </div>
            </div>
        );
    }

    const transactions = Array.isArray(user.transactions)
        ? [...user.transactions].filter(isWalletMoneyTransaction).reverse()
        : [];

    const handleRechargeSubmit = (e) => {
        e.preventDefault();
        const numeric = Number(amount);
        if (!Number.isFinite(numeric) || numeric < 10) {
            toast.error('Please enter an amount of at least ₹10.');
            return;
        }
        // Do NOT simulate or fabricate a real payment or transaction record
        toast('Online payment gateway is not connected yet. No money was charged.', { icon: 'ℹ️', duration: 4500 });
    };

    return (
        <div className="fe-page-wrap">
            <div className="fe-page-head">
                <h1>Wallet &amp; Recharge</h1>
                <p>Manage your available balance and view real transaction history</p>
            </div>

            <div className="fe-wallet-top">
                <div className="fe-wallet-navy-card">
                    <div className="fe-wallet-card-top">
                        <div>
                            <div className="fe-wallet-label">Available Balance</div>
                            <div className="fe-wallet-balance">₹{user.walletBalance || 0}</div>
                        </div>
                        <div className="fe-wallet-accent-icon">
                            <FiCreditCard />
                        </div>
                    </div>
                    <div className="fe-wallet-card-bot">
                        <div>
                            <div className="fe-wallet-user">{user.username}</div>
                            <div className="fe-wallet-phone">
                                {user.phone ? `•••• •••• ${user.phone.slice(-4)}` : user.email}
                            </div>
                        </div>
                        <span className="fe-wallet-tag">FOODEXPRESS WALLET</span>
                    </div>
                </div>

                <div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                        <button
                            type="button"
                            className="fe-primary-btn"
                            onClick={() => setShowAddModal(true)}
                        >
                            <FiPlus /> Add Money
                        </button>
                        <button
                            type="button"
                            className="fe-secondary-btn"
                            onClick={() => setView('xp')}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                        >
                            <FiAward size={15} /> Convert XP ({user.xp || 0} XP)
                        </button>
                    </div>
                    <p style={{ fontSize: '12px', color: '#777777', marginTop: '8px', maxWidth: '300px' }}>
                        Showing wallet money (₹) history only. View earned XP &amp; convert (min 30 XP) on the XP &amp; Rewards page.
                    </p>
                </div>
            </div>

            <div className="fe-txn-panel">
                <h2>Wallet Money History</h2>
                {transactions.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '28px 10px', color: '#777777', fontSize: '13px' }}>
                        No wallet money transactions yet. Wallet credits, top-ups, refunds, and XP-to-cash conversions will appear here.
                    </div>
                ) : (
                    transactions.map((txn, idx) => {
                        const isDebit = txn.type === 'Debit';
                        return (
                            <div key={txn._id || idx} className="fe-txn-row">
                                <div>
                                    <div className="fe-txn-desc">{txn.description || 'Wallet Transaction'}</div>
                                    <div className="fe-txn-date">
                                        {txn.date ? new Date(txn.date).toLocaleString() : '—'}
                                    </div>
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                    <div className={`fe-txn-amount ${isDebit ? 'debit' : 'credit'}`}>
                                        {isDebit ? '-' : '+'} ₹{txn.amount}
                                    </div>
                                    <span className={`fe-txn-badge ${isDebit ? 'debit' : 'credit'}`}>
                                        {isDebit ? 'DEBIT' : 'CREDIT'}
                                    </span>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {showAddModal && (
                <div className="fe-modal-backdrop" onClick={() => setShowAddModal(false)}>
                    <div className="fe-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="fe-modal-head">
                            <h3>Add Money to Wallet</h3>
                            <button
                                type="button"
                                className="fe-modal-close"
                                aria-label="Close modal"
                                onClick={() => setShowAddModal(false)}
                            >
                                <FiX />
                            </button>
                        </div>

                        <form onSubmit={handleRechargeSubmit}>
                            <label htmlFor="fe-wallet-amt" style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                                Enter Amount (₹)
                            </label>
                            <input
                                id="fe-wallet-amt"
                                type="number"
                                min="10"
                                className="fe-input"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                placeholder="e.g. 200"
                                required
                            />

                            <div className="fe-quick-chips">
                                {QUICK_AMOUNTS.map((val) => (
                                    <button
                                        key={val}
                                        type="button"
                                        className={`fe-chip-btn ${Number(amount) === val ? 'active' : ''}`}
                                        onClick={() => setAmount(String(val))}
                                    >
                                        +₹{val}
                                    </button>
                                ))}
                            </div>

                            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                                Payment Method
                            </label>
                            <select
                                className="fe-input"
                                value={method}
                                onChange={(e) => setMethod(e.target.value)}
                            >
                                <option value="upi">UPI (GPay / PhonePe / Paytm)</option>
                                <option value="card">Debit / Credit Card</option>
                                <option value="netbanking">Net Banking</option>
                            </select>

                            <div className="fe-notice-box">
                                Live payment gateway integration (Razorpay / Stripe) is not connected yet, so no real payment is processed or credited here.
                            </div>

                            <div style={{ display: 'flex', gap: '10px' }}>
                                <button
                                    type="button"
                                    className="fe-secondary-btn"
                                    style={{ flex: 1 }}
                                    onClick={() => setShowAddModal(false)}
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="fe-primary-btn" style={{ flex: 1 }}>
                                    Continue (₹{Number(amount) || 0})
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Wallet;
