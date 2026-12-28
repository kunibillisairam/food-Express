// Helpers to cleanly separate real Wallet money (₹) history from XP / reward coin history.
// Also handles legacy user.transactions entries created before xpHistory existed.

const LEGACY_XP_REWARD_REGEX = /\bCR\b|Order XP|XP Usage|rewards? for cancelled order|Earned .*XP/i;
const WALLET_CONVERSION_REGEX = /Redeemed\s+\d+\s+XP|Converted\s+\d+\s+XP\s+to\s+Wallet/i;

/**
 * Returns true if a transaction entry represents real wallet money (₹),
 * including money credited from converting XP -> Wallet cash.
 */
export const isWalletMoneyTransaction = (txn) => {
    if (!txn) return false;
    if (txn.category === 'xp') return false;
    const desc = String(txn.description || '');
    // XP -> Wallet conversion credits real rupees into the wallet, so keep it in Wallet history
    if (WALLET_CONVERSION_REGEX.test(desc)) return true;
    // Exclude legacy XP/CR coin reward entries
    if (LEGACY_XP_REWARD_REGEX.test(desc)) return false;
    return true;
};

/**
 * Builds the unified XP history list (newest first) from user.xpHistory
 * plus any legacy XP/CR entries that previously lived inside user.transactions.
 */
export const buildXpHistoryList = (user) => {
    const entries = [];

    if (Array.isArray(user?.xpHistory)) {
        for (const item of user.xpHistory) {
            entries.push({
                id: item._id || `xp-${item.date}-${item.xp}`,
                type: item.type || 'Earned',
                xp: Number(item.xp) || 0,
                description: item.description || 'XP Activity',
                rupeeValue: Number(item.rupeeValue) || 0,
                date: item.date ? new Date(item.date) : null,
            });
        }
    }

    // Backfill legacy XP/CR entries from user.transactions only if not already represented
    if (Array.isArray(user?.transactions)) {
        for (const txn of user.transactions) {
            const desc = String(txn?.description || '');
            const isLegacyReward = LEGACY_XP_REWARD_REGEX.test(desc);
            const isConversion = WALLET_CONVERSION_REGEX.test(desc);
            if (!isLegacyReward && !isConversion) continue;

            // Avoid duplicating entries that already exist in user.xpHistory with the same timestamp
            const txnTime = txn.date ? new Date(txn.date).getTime() : 0;
            const duplicateInXpHistory = entries.some(
                (e) => e.date && txnTime && Math.abs(e.date.getTime() - txnTime) < 2000
            );
            if (duplicateInXpHistory) continue;

            if (isConversion) {
                const match = desc.match(/(\d+)\s*XP/i);
                const xpVal = match ? Number(match[1]) : Math.round((Number(txn.amount) || 0) * 10);
                entries.push({
                    id: txn._id || `legacy-conv-${txn.date}-${xpVal}`,
                    type: 'Redeemed',
                    xp: xpVal,
                    description: `Converted ${xpVal} XP to ₹${txn.amount} wallet cash`,
                    rupeeValue: Number(txn.amount) || 0,
                    date: txn.date ? new Date(txn.date) : null,
                });
            } else {
                const xpVal = Math.round((Number(txn.amount) || 0) * 10);
                const type = txn.type === 'Debit' ? 'Deducted' : 'Earned';
                entries.push({
                    id: txn._id || `legacy-xp-${txn.date}-${xpVal}`,
                    type,
                    xp: xpVal,
                    description: desc.replace(/CR/g, 'CR'),
                    rupeeValue: Number(txn.amount) || 0,
                    date: txn.date ? new Date(txn.date) : null,
                });
            }
        }
    }

    return entries.sort((a, b) => {
        const ta = a.date ? a.date.getTime() : 0;
        const tb = b.date ? b.date.getTime() : 0;
        return tb - ta;
    });
};
