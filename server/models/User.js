const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const transactionSchema = new mongoose.Schema({
    type: { type: String, enum: ['Credit', 'Debit', 'Reset'], required: true },
    amount: { type: Number, required: true },
    description: String,
    category: { type: String, enum: ['wallet', 'xp'], default: 'wallet' },
    date: { type: Date, default: Date.now }
});

const xpHistorySchema = new mongoose.Schema({
    type: { type: String, enum: ['Earned', 'Redeemed', 'Deducted', 'Refunded', 'Reset'], required: true },
    xp: { type: Number, required: true },
    description: String,
    rupeeValue: { type: Number, default: 0 },
    date: { type: Date, default: Date.now }
});

const savedAddressSchema = new mongoose.Schema({
    id: { type: String, required: true },
    type: { type: String, enum: ['Home', 'Work', 'Other'], default: 'Home' },
    fullAddress: { type: String, required: true },
    houseNo: { type: String, default: '' },
    building: { type: String, default: '' },
    floor: { type: String, default: '' },
    landmark: { type: String, default: '' },
    receiverName: { type: String, default: '' },
    phone: { type: String, default: '' },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    isDefault: { type: Boolean, default: false }
}, { _id: false });

const notifCategorySchema = new mongoose.Schema({
    orders: { type: Boolean, default: true },
    reminders: { type: Boolean, default: true },
    recommendations: { type: Boolean, default: true },
    offers: { type: Boolean, default: true },
    community: { type: Boolean, default: true },
    feedback: { type: Boolean, default: true }
}, { _id: false });

const notificationPreferencesSchema = new mongoose.Schema({
    push: { type: notifCategorySchema, default: () => ({}) },
    inApp: { type: notifCategorySchema, default: () => ({}) },
    sms: { type: notifCategorySchema, default: () => ({}) },
    email: { type: notifCategorySchema, default: () => ({}) },
    whatsapp: { type: notifCategorySchema, default: () => ({}) }
}, { _id: false });

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true, sparse: true },
    password: { type: String, required: true },
    phone: { type: String, default: undefined },
    address: { type: String, default: '' },
    savedAddresses: { type: [savedAddressSchema], default: [] },
    walletBalance: { type: Number, default: 0 },
    credits: { type: Number, default: 0 },
    xp: { type: Number, default: 0 },
    rank: { type: String, default: 'Cadet' },
    transactions: [transactionSchema],
    xpHistory: { type: [xpHistorySchema], default: [] },
    usedCoupons: { type: [String], default: [] },
    hasUsedFirstOrderBurgerOffer: { type: Boolean, default: false },
    role: { type: String, default: 'user' },
    fcmTokens: { type: [String], default: [] }, // Multi-device support
    fcmToken: { type: String, default: '' }, // Legacy Fallback
    isBlocked: { type: Boolean, default: false }, // Admin Block Feature
    firebaseUid: { type: String, default: null, unique: true, sparse: true }, // Firebase Auth UID


    // Reset Password Fields
    resetPasswordOTP: { type: String, default: null },
    resetPasswordExpires: { type: Date, default: null },

    // Referral System
    referralCode: { type: String, unique: true, sparse: true },
    referredBy: { type: String, default: null }, // Username of referrer
    isReferralRewardClaimed: { type: Boolean, default: false },

    // Personal Info
    dob: { type: Date, default: null },

    // Favorites (stores Menu _id ObjectId strings or legacy numeric ids as strings)
    favorites: { type: [String], default: [] },

    // Notification Preferences (Push, In-App, SMS, Email, WhatsApp)
    notificationPreferences: { type: notificationPreferencesSchema, default: () => ({}) }
}, { timestamps: true });

// Partial unique index: enforces uniqueness ONLY when phone is a non-empty string
// Allows unlimited Google Sign-In users without a phone number (fixes E11000 phone: null)
userSchema.index(
    { phone: 1 },
    {
        unique: true,
        partialFilterExpression: { phone: { $type: 'string', $gt: '' } }
    }
);

// Password Hashing Middleware
userSchema.pre('save', async function () {
    if (!this.isModified('password')) return;
    try {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
    } catch (err) {
        throw err;
    }
});

// Never leak password hashes or password-reset OTPs in JSON / object responses
const sanitizeUserDoc = (_doc, ret) => {
    delete ret.password;
    delete ret.resetPasswordOTP;
    delete ret.resetPasswordExpires;
    return ret;
};

userSchema.set('toJSON', { transform: sanitizeUserDoc });
userSchema.set('toObject', { transform: sanitizeUserDoc });

// Method to check password
userSchema.methods.comparePassword = async function (candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
