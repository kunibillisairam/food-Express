require('dotenv').config();
const admin = require('firebase-admin');
// Favorites System & Coupon Manager Updated

// Initialize Firebase Admin (Wrapped to prevent crash if key is missing)
// Initialize Firebase Admin
try {
    let serviceAccount;

    // Check for Base64 Encoded Environment Variable (Render Fix)
    if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
        try {
            const json = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf-8');
            serviceAccount = JSON.parse(json);
            console.log("✅ Loaded Firebase credentials from Base64 env");
        } catch (e) {
            console.error("❌ Failed to decode FIREBASE_SERVICE_ACCOUNT_BASE64:", e.message);
        }
    }
    // Fallback: Check for legacy variable
    else if (process.env.FIREBASE_SERVICE_ACCOUNT) {
        try {
            // Attempt to decode assuming it is base64
            const jsonString = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT, 'base64').toString('utf-8');
            serviceAccount = JSON.parse(jsonString);
            console.log("✓ Loaded Firebase Credentials from legacy Env variable");
        } catch (e) {
            console.error("❌ Failed to decode legacy FIREBASE_SERVICE_ACCOUNT:", e.message);
        }
    }

    // Local Development Fallback
    // Local Development Fallback
    if (!serviceAccount) {
        try {
            serviceAccount = require('./serviceAccountKey.json');
            console.log("✅ Loaded Firebase credentials from local file");
        } catch (e) {
            console.log("Local serviceAccountKey.json not found.");
        }
    }

    if (serviceAccount) {
        if (!admin.apps.length) { // Prevent double initialization
            admin.initializeApp({
                credential: admin.credential.cert(serviceAccount),
                projectId: serviceAccount.project_id // Explicitly set it
            });
            console.log("🔥 Firebase Admin Initialized Successfully");
            console.log(`[Firebase] Project: ${admin.app().options.projectId}`);
        }
    } else {
        console.warn("⚠️ Warning: Firebase Admin NOT initialized. Missing credentials (Check serviceAccountKey.json).");
    }
} catch (error) {
    console.error("❌ CRITICAL: Firebase Admin initialization failed:", error);
}

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bodyParser = require('body-parser');

const nodemailer = require('nodemailer');
const bcrypt = require('bcryptjs');

const Order = require('./models/Order');
const User = require('./models/User');
const Review = require('./models/Review');
const Campaign = require('./models/Campaign');
const Coupon = require('./models/Coupon');
const Menu = require('./models/Menu'); // Added Menu Model
const Address = require('./models/Address');
const addressRoutes = require('./routes/addressRoutes');
const supportTicketRoutes = require('./routes/supportTicketRoutes');
const SupportChat = require('./models/SupportChat');
const createSupportChatRouter = require('./routes/supportChatRoutes');
const refundRoutes = require('./routes/refundRoutes');
const adminSupportRoutes = require('./routes/adminSupportRoutes');
const adminOrderRoutes = require('./routes/adminOrderRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const {
    initRealtime,
    emitToUser,
    emitToAdmins,
    emitToOrder,
    createAndEmitNotification,
    notifyAdmins,
} = require('./services/realtime');
const { createAuthToken, verifyAuthToken, requireAuth, requireAdmin, isSelfOrAdmin } = require('./utils/authToken');
const { startCampaignScheduler, sendCampaignNotification, INDIAN_FESTIVALS } = require('./campaignScheduler');

// --- SEED DATA FOR MENU ---
const seedMenuData = async () => {
    try {
        const count = await Menu.countDocuments();
        if (count === 0) {
            console.log("🌱 Seeding initial menu data...");
            const initialMenu = [
                { name: "Classic Cheese Burger", price: 100, category: "Burger", imageUrl: "/images/cheese_burger.png", offerTag: { text: "20% OFF", color: "#ff4757" } },
                { name: "Spicy Chicken Burger", price: 120, category: "Burger", imageUrl: "/images/chicken_burger.png", offerTag: { text: "NEW", color: "#2ed573" } },
                { name: "Veggie Noodles", price: 60, category: "Noodles", imageUrl: "/images/veggie_noodles.png", offerTag: { text: "", color: "" } },
                { name: "Schezwan Noodles", price: 90, category: "Noodles", imageUrl: "/images/schezwan_noodles.png", offerTag: { text: "BEST", color: "#ffa502" } },
                { name: "Mushroom Masala", price: 90, category: "Mushroom", imageUrl: "/images/mushroom_masala.png", offerTag: null },
                { name: "Grilled Kebab", price: 99, category: "Kebab", imageUrl: "/images/grilled_kebab.png", offerTag: { text: "10% OFF", color: "#ff6b81" } },
                { name: "Chicken Kavaabu", price: 109, category: "Kavaabu", imageUrl: "/images/chicken_kavaabu.png", offerTag: null },
                { name: "Paneer Kebab", price: 99, category: "Kebab", imageUrl: "/images/paneer_kebab.png", offerTag: { text: "NEW", color: "#2ed573" } },
                { name: "Chicken Biryani", price: 180, category: "Biryani", imageUrl: "/images/chicken_biryani.png", offerTag: { text: "BESTSELLER", color: "#ffa502" } },
                { name: "Mutton Biryani", price: 250, category: "Biryani", imageUrl: "/images/mutton_biryani.png", offerTag: { text: "PREMIUM", color: "#3742fa" } },
                { name: "Egg Fried Rice", price: 120, category: "Rice", imageUrl: "/images/egg_rice.png", offerTag: null },
                { name: "Veg Fried Rice", price: 100, category: "Rice", imageUrl: "/images/veg_fried_rice.png", offerTag: { text: "HEALTHY", color: "#2ed573" } },
                { name: "Chocolate Cake", price: 50, category: "Dessert", imageUrl: "/images/chocolate_cake.png", offerTag: { text: "SWEET", color: "#ff4757" } },
                { name: "Vanilla Ice Cream", price: 60, category: "Dessert", imageUrl: "/images/vanilla_ice_cream.png", offerTag: null },
                { name: "Spring Rolls", price: 100, category: "Starters", imageUrl: "/images/spring_rolls.png", offerTag: { text: "CRISPY", color: "#ffa502" } },
                { name: "Veg Pizza", price: 120, category: "Pizza", imageUrl: "/images/veg_pizza.png", offerTag: { text: "CHEESY", color: "#ff4757" } }
            ];
            await Menu.insertMany(initialMenu);
            console.log("✅ Menu seeded successfully!");
        }
    } catch (err) {
        console.error("❌ Menu seeding failed:", err);
    }
};


// Email Transporter for Forgot Password OTP (explicit timeouts so Render SMTP blocks fail fast instead of hanging)
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
});

// Generic email sender via HTTPS API (recommended on Render Free Tier where SMTP ports are blocked) or Gmail SMTP fallback
const sendEmailMessage = async ({ to, name = 'Customer', subject, html }) => {
    // 1. Resend HTTPS API (Port 443 - works on Render Free Tier)
    if (process.env.RESEND_API_KEY) {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from: process.env.RESEND_FROM || 'FoodExpress <onboarding@resend.dev>',
                to: [to],
                subject,
                html
            }),
            signal: AbortSignal.timeout(10000)
        });
        if (!res.ok) {
            const errText = await res.text();
            throw new Error(`Resend API error (${res.status}): ${errText}`);
        }
        return 'resend';
    }

    // 2. Brevo HTTPS API (Port 443 - works on Render Free Tier, sends to any email on free tier)
    if (process.env.BREVO_API_KEY) {
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: {
                'api-key': process.env.BREVO_API_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                sender: {
                    name: 'FoodExpress',
                    email: process.env.EMAIL_USER || 'noreply@foodexpress.app'
                },
                to: [{ email: to, name }],
                subject,
                htmlContent: html
            }),
            signal: AbortSignal.timeout(10000)
        });
        if (!res.ok) {
            const errText = await res.text();
            throw new Error(`Brevo API error (${res.status}): ${errText}`);
        }
        return 'brevo';
    }

    // 3. Gmail SMTP Fallback (works locally & on paid hosts that allow ports 465/587)
    if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to,
            subject,
            html
        });
        return 'smtp';
    }

    // 4. Simulation fallback when no provider credentials are configured
    console.log(`SIMULATING EMAIL to ${to} (No email credentials configured): ${subject}`);
    return 'simulated';
};

// Send OTP email
const sendOtpEmail = async ({ to, username, otp }) => {
    const subject = 'FoodExpress Password Reset OTP';
    const html = `
        <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
            <h2 style="color: #ff4757;">FoodExpress Password Reset</h2>
            <p>Hello ${username},</p>
            <p>Your OTP for resetting your password is:</p>
            <div style="font-size: 24px; font-weight: bold; padding: 10px; background: #f8f9fa; text-align: center; border-radius: 5px; letter-spacing: 4px;">
                ${otp}
            </div>
            <p>This OTP is valid for 10 minutes.</p>
            <p>If you didn't request this, please ignore this email.</p>
        </div>
    `;
    return sendEmailMessage({ to, name: username, subject, html });
};

// Build promotional HTML email template for campaigns & broadcasts
const buildPromoEmailHtml = ({ emoji = '🎉', title, message, discountPercentage = 0, categories = [], couponCode = '' }) => {
    const categoryHtml = categories.length > 0
        ? `<p style="color: #555; font-size: 14px; margin: 12px 0;"><strong>Valid on:</strong> ${categories.join(', ')}</p>`
        : '';
    const discountHtml = Number(discountPercentage) > 0
        ? `<div style="display: inline-block; background: #ff4757; color: #fff; font-size: 22px; font-weight: bold; padding: 10px 22px; border-radius: 8px; margin: 12px 0;">${discountPercentage}% OFF</div>`
        : '';
    const couponHtml = couponCode
        ? `<div style="margin: 16px 0; padding: 12px; background: #fff5f5; border: 2px dashed #ff4757; border-radius: 8px;">
                <span style="color: #555; font-size: 13px;">USE COUPON CODE</span><br/>
                <strong style="color: #ff4757; font-size: 22px; letter-spacing: 3px;">${couponCode.toUpperCase()}</strong>
           </div>`
        : '';

    return `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #eee; border-radius: 14px; overflow: hidden; background: #ffffff;">
            <div style="background: linear-gradient(135deg, #ff4757, #ff6b81); padding: 28px 24px; text-align: center; color: #fff;">
                <div style="font-size: 40px; margin-bottom: 8px;">${emoji}</div>
                <h1 style="margin: 0; font-size: 24px;">${title}</h1>
            </div>
            <div style="padding: 26px 24px; text-align: center; color: #333;">
                ${discountHtml}
                <p style="font-size: 15px; line-height: 1.6; color: #444; margin: 14px 0;">${message}</p>
                ${categoryHtml}
                ${couponHtml}
                <div style="margin-top: 24px;">
                    <a href="https://food-express-sandy.vercel.app" style="display: inline-block; background: #ff4757; color: #fff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: bold; font-size: 15px;">Order Now</a>
                </div>
            </div>
            <div style="background: #f8f9fa; padding: 14px 20px; text-align: center; font-size: 12px; color: #888;">
                Sent by FoodExpress • Fast. Fresh. Delivered.
            </div>
        </div>
    `;
};

const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const ALLOWED_SOCKET_ORIGINS = [
    'https://food-express-sandy.vercel.app',
    'http://localhost:5173',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
];
const io = new Server(server, {
    cors: {
        origin: (origin, callback) => {
            if (!origin) return callback(null, true);
            if (ALLOWED_SOCKET_ORIGINS.includes(origin) || /\.vercel\.app$/.test(origin) || /^http:\/\/(192\.168\.|10\.)/.test(origin)) {
                return callback(null, true);
            }
            return callback(null, true);
        },
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
        credentials: true,
    },
    transports: ['websocket', 'polling'],
});
initRealtime(io);

const PORT = process.env.PORT || 5000;

// Socket.io Multiplayer Logic
io.on('connection', (socket) => {
    console.log(`[Socket] User connected: ${socket.id}`);

    socket.on('join-fleet', (fleetCode) => {
        socket.join(fleetCode);
        console.log(`[Socket] User ${socket.id} joined fleet: ${fleetCode}`);

        // Notify others in fleet
        socket.to(fleetCode).emit('fleet-announcement', {
            type: 'USER_JOINED',
            message: `A new member has joined the Fleet.`,
            userId: socket.id
        });
    });

    // User Room for Personal Notifications
    socket.on('join-user-room', (username) => {
        socket.join(username);
        console.log(`[Socket] User ${socket.id} joined personal room: ${username}`);
    });

    socket.on('sync-cart', ({ fleetCode, cartItems, senderName }) => {
        // Broadcast the updated cart to everyone in the room EXCEPT the sender
        socket.to(fleetCode).emit('cart-updated', {
            cartItems,
            updatedBy: senderName
        });
    });

    socket.on('disconnect', () => {
        console.log(`[Socket] User disconnected: ${socket.id}`);
    });
});

// Middleware
app.use(cors());
app.use(bodyParser.json({ limit: '8mb' }));


// MongoDB Connection
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/restaurant_app';

mongoose.connect(MONGO_URI, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 5000
})
    .then(() => {
        console.log('MongoDB Connected');
        // Seed Admin
        createDefaultAdmin();
        ensurePhonePartialIndex();
        seedMenuData(); // Seed Menu Data
        // Start Campaign Scheduler
        startCampaignScheduler();
    })
    .catch(err => console.error('MongoDB Connection Error:', err));

// Fix legacy phone_1 sparse index that blocks multiple Google users with phone: null
async function ensurePhonePartialIndex() {
    try {
        const col = User.collection;
        // Remove phone: null or phone: '' from existing users so index stays clean
        await col.updateMany(
            { $or: [{ phone: null }, { phone: '' }] },
            { $unset: { phone: '' } }
        );
        const indexes = await col.indexes();
        const phoneIdx = indexes.find(i => i.name === 'phone_1');
        if (phoneIdx && !phoneIdx.partialFilterExpression) {
            await col.dropIndex('phone_1');
            console.log('🔧 Dropped legacy phone_1 index');
        }
        await col.createIndex(
            { phone: 1 },
            {
                unique: true,
                partialFilterExpression: { phone: { $type: 'string', $gt: '' } }
            }
        );
        console.log('✅ Verified partial unique index on users.phone');
    } catch (err) {
        console.warn('⚠️ ensurePhonePartialIndex warning:', err.message);
    }
}

// Seed Default Admin
// Fix legacy phone_1 sparse index that blocks multiple Google users with phone: null
async function ensurePhonePartialIndex() {
    try {
        const col = User.collection;
        // Remove phone: null or phone: '' from existing users so index stays clean
        await col.updateMany(
            { $or: [{ phone: null }, { phone: '' }] },
            { $unset: { phone: '' } }
        );
        const indexes = await col.indexes();
        const phoneIdx = indexes.find(i => i.name === 'phone_1');
        if (phoneIdx && !phoneIdx.partialFilterExpression) {
            await col.dropIndex('phone_1');
            console.log('🔧 Dropped legacy phone_1 index');
        }
        await col.createIndex(
            { phone: 1 },
            {
                unique: true,
                partialFilterExpression: { phone: { $type: 'string', $gt: '' } }
            }
        );
        console.log('✅ Verified partial unique index on users.phone');
    } catch (err) {
        console.warn('⚠️ ensurePhonePartialIndex warning:', err.message);
    }
}

// Seed Default Admin
async function createDefaultAdmin() {
    try {
        // Check if admin exists by username OR phone to prevent duplicate key errors
        const existingAdmin = await User.findOne({
            $or: [{ username: 'admin' }, { phone: '0000000000' }]
        });

        if (!existingAdmin) {
            const initialPassword = process.env.ADMIN_INITIAL_PASSWORD;
            if (!initialPassword) {
                console.warn('[SECURITY] Skipping default admin creation: set ADMIN_INITIAL_PASSWORD in environment to seed an admin account.');
                return;
            }
            const newAdmin = new User({
                username: 'admin',
                email: process.env.ADMIN_EMAIL || 'admin@foodexpress.com',
                password: initialPassword, // Will be hashed by pre-save
                phone: '0000000000',
                role: 'admin',
                walletBalance: 0
            });
            await newAdmin.save();
            console.log('👑 Initial Admin User Created (username: admin).');
        } else {
            // Ensure they have admin role if they exist
            if (existingAdmin.role !== 'admin') {
                existingAdmin.role = 'admin';
                await existingAdmin.save();
                console.log('👑 Admin role assigned to existing user found by username/phone');
            } else {
                console.log('👑 Default Admin already exists and configured.');
            }
        }
    } catch (error) {
        // Ignore duplicate key error if it happens race-condition style
        if (error.code === 11000) {
            console.log('👑 Admin creation skipped (Duplicate key detected - likely already exists).');
        } else {
            console.error('Error creating default admin:', error);
        }
    }
}

// Helper Function: Send Notification & Email to User on Admin Update
async function notifyUserOnAdminUpdate(user, updateType, details) {
    try {
        console.log(`[Admin Update Notification] Sending to ${user.username} for ${updateType}`);

        // Prepare notification message based on update type
        let notificationTitle = '';
        let notificationBody = '';
        let emailSubject = '';
        let emailBody = '';

        switch (updateType) {
            case 'username':
                notificationTitle = '🔔 Username Updated';
                notificationBody = `Your username has been changed to "${details.newUsername}" by an administrator.`;
                emailSubject = 'FoodExpress - Username Updated';
                emailBody = `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
                        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 10px 10px 0 0; text-align: center;">
                            <h1 style="color: white; margin: 0;">🔔 Account Update</h1>
                        </div>
                        <div style="background: white; padding: 30px; border-radius: 0 0 10px 10px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                            <h2 style="color: #333;">Hello ${details.oldUsername || user.username},</h2>
                            <p style="color: #666; font-size: 16px; line-height: 1.6;">
                                Your username has been updated by an administrator.
                            </p>
                            <div style="background: #f0f0f0; padding: 15px; border-radius: 8px; margin: 20px 0;">
                                <p style="margin: 5px 0;"><strong>Old Username:</strong> ${details.oldUsername || 'N/A'}</p>
                                <p style="margin: 5px 0;"><strong>New Username:</strong> <span style="color: #667eea;">${details.newUsername}</span></p>
                            </div>
                            <p style="color: #666; font-size: 14px;">
                                Please use your new username for future logins.
                            </p>
                            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                                If you didn't request this change, please contact support immediately.
                            </p>
                        </div>
                    </div>
                `;
                break;

            case 'password':
                notificationTitle = '🔐 Password Reset';
                notificationBody = 'Your password has been reset by an administrator. Please check your email for the new password.';
                emailSubject = 'FoodExpress - Password Reset by Admin';
                emailBody = `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
                        <div style="background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); padding: 30px; border-radius: 10px 10px 0 0; text-align: center;">
                            <h1 style="color: white; margin: 0;">🔐 Password Reset</h1>
                        </div>
                        <div style="background: white; padding: 30px; border-radius: 0 0 10px 10px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                            <h2 style="color: #333;">Hello ${user.username},</h2>
                            <p style="color: #666; font-size: 16px; line-height: 1.6;">
                                Your password has been reset by an administrator for security reasons.
                            </p>
                            <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 15px; margin: 20px 0;">
                                <p style="margin: 5px 0; color: #856404;"><strong>⚠️ Important:</strong></p>
                                <p style="margin: 5px 0; color: #856404;">Your new temporary password is: <strong style="font-size: 18px; color: #d9534f;">password123</strong></p>
                            </div>
                            <p style="color: #666; font-size: 14px;">
                                Please login with this temporary password and change it immediately from your profile settings.
                            </p>
                            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                                If you didn't request this change, please contact support immediately.
                            </p>
                        </div>
                    </div>
                `;
                break;

            case 'wallet':
                const walletChange = details.amount > 0 ? 'credited' : 'debited';
                const walletIcon = details.amount > 0 ? '💰' : '💸';
                notificationTitle = `${walletIcon} Wallet ${details.type}`;
                notificationBody = `₹${Math.abs(details.amount)} has been ${walletChange} to your wallet. Reason: ${details.reason}`;
                emailSubject = `FoodExpress - Wallet ${details.type}`;
                emailBody = `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f9f9f9;">
                        <div style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); padding: 30px; border-radius: 10px 10px 0 0; text-align: center;">
                            <h1 style="color: white; margin: 0;">${walletIcon} Wallet Update</h1>
                        </div>
                        <div style="background: white; padding: 30px; border-radius: 0 0 10px 10px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                            <h2 style="color: #333;">Hello ${user.username},</h2>
                            <p style="color: #666; font-size: 16px; line-height: 1.6;">
                                Your wallet has been updated by an administrator.
                            </p>
                            <div style="background: ${details.amount > 0 ? '#d4edda' : '#f8d7da'}; padding: 20px; border-radius: 8px; margin: 20px 0; text-align: center;">
                                <p style="margin: 5px 0; color: #333; font-size: 14px;">Transaction Type</p>
                                <p style="margin: 10px 0; color: ${details.amount > 0 ? '#28a745' : '#dc3545'}; font-size: 32px; font-weight: bold;">
                                    ${details.amount > 0 ? '+' : ''}₹${Math.abs(details.amount)}
                                </p>
                                <p style="margin: 5px 0; color: #666; font-size: 14px;">${details.type}</p>
                            </div>
                            <div style="background: #f0f0f0; padding: 15px; border-radius: 8px; margin: 20px 0;">
                                <p style="margin: 5px 0;"><strong>Reason:</strong> ${details.reason}</p>
                                <p style="margin: 5px 0;"><strong>New Balance:</strong> <span style="color: #4facfe; font-size: 18px; font-weight: bold;">₹${details.newBalance}</span></p>
                            </div>
                            <p style="color: #666; font-size: 14px;">
                                You can view your complete transaction history in your profile.
                            </p>
                        </div>
                    </div>
                `;
                break;

            default:
                console.log('[Admin Update Notification] Unknown update type:', updateType);
                return;
        }

        // Send Push Notification (FCM)
        const allTokens = new Set(user.fcmTokens || []);
        if (user.fcmToken) allTokens.add(user.fcmToken);
        const targetTokens = Array.from(allTokens).filter(t => t && t.length > 10);

        if (targetTokens.length > 0 && admin.apps.length > 0) {
            try {
                const message = {
                    tokens: targetTokens,
                    notification: {
                        title: notificationTitle,
                        body: notificationBody
                    },
                    data: {
                        type: 'admin_update',
                        updateType: updateType,
                        timestamp: new Date().toISOString()
                    }
                };

                const response = await admin.messaging().sendEachForMulticast(message);
                console.log(`[FCM] Admin update notification sent: ${response.successCount} success, ${response.failureCount} failed`);
            } catch (fcmError) {
                console.error('[FCM Error] Failed to send admin update notification:', fcmError.message);
            }
        } else {
            console.log('[FCM Skip] No valid tokens for user:', user.username);
        }

        // Send Email
        if (user.email && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
            try {
                await transporter.sendMail({
                    from: `"FoodExpress" <${process.env.EMAIL_USER}>`,
                    to: user.email,
                    subject: emailSubject,
                    html: emailBody
                });
                console.log(`[Email] Admin update notification sent to ${user.email}`);
            } catch (emailError) {
                console.error('[Email Error] Failed to send admin update notification:', emailError.message);
            }
        } else {
            console.log('[Email Skip] No email configured for user:', user.username);
        }

    } catch (error) {
        console.error('[Admin Update Notification] Error:', error);
    }
}

// Debugging: Log that routes are initializing
console.log("Initializing Routes...");

// Health Check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        mongoConnected: mongoose.connection.readyState === 1,
        socketActive: !!io,
        firebaseInitialized: admin.apps.length > 0,
        firebaseProject: admin.apps.length > 0 ? admin.app().options.projectId : 'N/A',
        timestamp: new Date()
    });
});

// Root Route
app.get('/', (req, res) => {
    res.send('API is Running');
});


// Routes

// GET /api/orders
app.get('/api/orders', async (req, res) => {
    try {
        // Optimization: Limit to last 100 orders to prevent slow loading
        const orders = await Order.find().sort({ createdAt: -1 }).limit(100);
        res.json(orders);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/orders/user/:username -> Fetch orders for a specific user
app.get('/api/orders/user/:username', async (req, res) => {
    try {
        const { username } = req.params;
        const orders = await Order.find({ userName: username }).sort({ createdAt: -1 }).limit(10);
        res.json(orders);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/orders/:id -> Fetch single order
app.get('/api/orders/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const order = await Order.findById(id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        res.json(order);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/orders/:id -> Delete an order (Admin only)
app.delete('/api/orders/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        await Order.findByIdAndDelete(id);
        res.json({ message: 'Order deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/users/:id/block (Admin only)
app.put('/api/users/:id/block', requireAuth, requireAdmin, async (req, res) => {
    try {
        const { isBlocked } = req.body;
        await User.findByIdAndUpdate(req.params.id, { isBlocked });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/users/:id/reset-password (Admin Force Reset)
app.put('/api/users/:id/reset-password', requireAuth, requireAdmin, async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: 'User not found' });

        user.password = "password123"; // Default temporary password
        await user.save(); // Middleware will hash this

        // Send notification and email about password reset
        await notifyUserOnAdminUpdate(user, 'password', {});

        res.json({ success: true, message: 'Password reset to "password123"' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/users/:id (Admin Update User Details)
app.put('/api/users/:id', async (req, res) => {
    try {
        const { username, phone, walletBalance, rank, isBlocked } = req.body;
        const userId = req.params.id;

        // Get the original user data before update
        const originalUser = await User.findById(userId);
        if (!originalUser) return res.status(404).json({ message: 'User not found' });

        // Check for duplicates (if username or phone is being updated)
        if (username || phone) {
            const query = { $or: [] };
            if (username) query.$or.push({ username });
            if (phone) query.$or.push({ phone });

            if (query.$or.length > 0) {
                const existing = await User.findOne({
                    ...query,
                    _id: { $ne: userId } // Exclude current user
                });

                if (existing) {
                    if (existing.username === username) return res.status(400).json({ message: "Username already taken" });
                    if (existing.phone === phone) return res.status(400).json({ message: "Phone number already in use" });
                }
            }
        }

        const updateData = {};
        if (username) updateData.username = username;
        if (phone) updateData.phone = phone;
        if (walletBalance !== undefined) updateData.walletBalance = walletBalance;
        if (rank) updateData.rank = rank;
        if (isBlocked !== undefined) updateData.isBlocked = isBlocked;

        const user = await User.findByIdAndUpdate(userId, updateData, { new: true });

        if (!user) return res.status(404).json({ message: 'User not found' });

        // Send notifications for specific changes
        // 1. Username changed
        if (username && username !== originalUser.username) {
            await notifyUserOnAdminUpdate(user, 'username', {
                oldUsername: originalUser.username,
                newUsername: username
            });
        }

        // 2. Wallet balance changed
        if (walletBalance !== undefined && walletBalance !== originalUser.walletBalance) {
            const difference = walletBalance - originalUser.walletBalance;
            await notifyUserOnAdminUpdate(user, 'wallet', {
                type: difference > 0 ? 'Credit' : 'Debit',
                amount: difference,
                reason: 'Admin adjusted wallet balance',
                newBalance: walletBalance
            });
        }

        const authToken = createAuthToken(user);
        res.json({ success: true, user, authToken });
    } catch (err) {
        // Handle MongoDB duplicate key error specifically
        if (err.code === 11000) {
            const field = Object.keys(err.keyPattern)[0];
            return res.status(400).json({ message: `${field} already exists` });
        }
        res.status(500).json({ error: err.message });
    }
});

// GET /api/users/:username/favorites -> Get user favorites
app.get('/api/users/:username/favorites', async (req, res) => {
    try {
        const { username } = req.params;
        const user = await User.findOne({ username });
        if (!user) return res.status(404).json({ message: 'User not found' });
        res.json(user.favorites || []);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/users/favorites/toggle -> Toggle favorite status (supports Menu _id strings & numeric ids)
app.post('/api/users/favorites/toggle', async (req, res) => {
    try {
        const { username, foodId } = req.body;
        const idStr = String(foodId ?? '').trim();
        if (!username || !idStr || idStr === 'undefined' || idStr === 'null' || idStr === 'NaN') {
            return res.status(400).json({ message: 'Valid username and foodId are required' });
        }

        const user = await User.findOne({ username });
        if (!user) return res.status(404).json({ message: 'User not found' });

        const normalized = (Array.isArray(user.favorites) ? user.favorites : [])
            .map(fav => String(fav ?? '').trim())
            .filter(fav => fav && fav !== 'NaN' && fav !== 'undefined' && fav !== 'null');

        if (normalized.includes(idStr)) {
            user.favorites = normalized.filter(fav => fav !== idStr);
        } else {
            user.favorites = [...normalized, idStr];
        }

        user.markModified('favorites');
        await user.save();
        res.json(user.favorites);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/admin/users/:id/transaction (Manage User Economy)
app.post('/api/admin/users/:id/transaction', async (req, res) => {
    try {
        const { id } = req.params;
        const { type, amount, description, target } = req.body;
        // target: 'wallet', 'credits', 'xp', 'compensation'
        // type: 'Credit', 'Debit', 'Reset'

        const user = await User.findById(id);
        if (!user) return res.status(404).json({ message: 'User not found' });

        let transactionType = type;
        let transactionDesc = description;
        let transactionAmount = Number(amount) || 0;

        if (target === 'wallet') {
            if (type === 'Credit') {
                user.walletBalance = (user.walletBalance || 0) + transactionAmount;
                transactionDesc = description || "Admin Credit";
            } else if (type === 'Debit') {
                user.walletBalance = Math.max(0, (user.walletBalance || 0) - transactionAmount);
                transactionDesc = description || "Admin Debit";
            }
        } else if (target === 'credits') {
            if (type === 'Credit') {
                user.credits = (user.credits || 0) + transactionAmount;
                transactionDesc = description || "Promo Credits";
            } else if (type === 'Debit') {
                user.credits = Math.max(0, (user.credits || 0) - transactionAmount);
                transactionDesc = description || "Admin Deduction";
            }
        } else if (target === 'xp') {
            if (type === 'Reset') {
                user.xp = 0;
                user.credits = 0; // Resetting XP usually resets associated points
                transactionDesc = "Reward Points Reset";
                transactionAmount = 0;
                transactionType = "Reset";
            }
        } else if (target === 'compensation') {
            // Special Power
            user.walletBalance = (user.walletBalance || 0) + transactionAmount;
            transactionDesc = description || "Compensation for unhappy user";
            transactionType = "Credit";
        }

        user.transactions.push({
            type: transactionType,
            amount: transactionAmount,
            description: transactionDesc,
            date: new Date()
        });

        // Recalculate rank
        user.rank = calculateRank(user.xp);

        await user.save();

        // Send notification and email for wallet changes only
        if (target === 'wallet' || target === 'compensation') {
            const actualAmount = type === 'Debit' ? -transactionAmount : transactionAmount;
            await notifyUserOnAdminUpdate(user, 'wallet', {
                type: transactionType,
                amount: actualAmount,
                reason: transactionDesc,
                newBalance: user.walletBalance
            });
        }

        const authToken = createAuthToken(user);
        res.json({ success: true, user, authToken });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/orders/:id/cancel -> Cancel an order anytime BEFORE Delivered (user or admin)
// Immediately refunds paid Wallet / UPI / Card (or split COD wallet part) into customer's Wallet
// Sends Email + Push ONLY to that specific customer, and a separate Push alert ONLY to admins
app.put('/api/orders/:id/cancel', async (req, res) => {
    try {
        const { id } = req.params;
        const cancelledBy = String(req.body?.cancelledBy || 'Customer').trim();
        const order = await Order.findById(id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        if (order.status === 'Delivered') {
            return res.status(400).json({ message: 'Delivered orders cannot be cancelled. Please raise a support ticket instead.' });
        }

        let refundedAmount = 0;
        const orderShort = String(order._id).slice(-6).toUpperCase();
        const method = String(order.paymentMethod || '').toLowerCase();
        const alreadyCancelled = order.status === 'Cancelled';

        if (!alreadyCancelled) {
            order.status = 'Cancelled';

            const user = await User.findOne({ username: order.userName });
            if (user) {
                user.xp = Math.max(0, (user.xp || 0) - (order.earnedXp || 0));
                user.credits = Math.max(0, (user.credits || 0) - (order.earnedCredits || 0));

                // Refund used credits if any (log to xpHistory, NOT wallet transactions)
                if (order.xpUsed > 0) {
                    const refundCredits = order.xpUsed / 10;
                    user.credits += refundCredits;
                    user.xpHistory.push({
                        type: 'Refunded',
                        xp: order.xpUsed,
                        description: `Refunded ${order.xpUsed} XP for cancelled order #${orderShort}`,
                        rupeeValue: refundCredits,
                        date: new Date()
                    });
                }

                // Compute exact paid amount to credit immediately to customer's FoodExpress Wallet
                if (method === 'wallet' || method === 'upi' || method === 'card') {
                    refundedAmount = Math.round(Number(order.totalAmount || 0) * 100) / 100;
                } else if (method === 'cod' && Number(order.walletUsedAmount || 0) > 0) {
                    refundedAmount = Math.round(Math.min(Number(order.walletUsedAmount), Number(order.totalAmount || 0)) * 100) / 100;
                }

                if (refundedAmount > 0) {
                    user.walletBalance = Math.round(((Number(user.walletBalance) || 0) + refundedAmount) * 100) / 100;
                    user.transactions.push({
                        type: 'Credit',
                        amount: refundedAmount,
                        category: 'wallet',
                        description: `Auto-Refund (Order Cancelled) • Order #${orderShort} — Paid via ${method.toUpperCase()}`,
                        date: new Date()
                    });
                }

                user.rank = calculateRank(user.xp);

                // Log deducted rewards to xpHistory (NOT wallet transactions)
                if ((order.earnedXp || 0) > 0 || (order.earnedCredits || 0) > 0) {
                    user.xpHistory.push({
                        type: 'Deducted',
                        xp: order.earnedXp || Math.round((order.earnedCredits || 0) * 10),
                        description: `Deducted ${order.earnedXp || Math.round((order.earnedCredits || 0) * 10)} XP for cancelled order #${orderShort}`,
                        rupeeValue: order.earnedCredits || 0,
                        date: new Date()
                    });
                }
                await user.save();

                // 1) Send Push Notification ONLY to THIS specific customer (NOT all users)
                if (admin.apps && admin.apps.length > 0) {
                    const userTokens = Array.from(new Set([
                        ...(Array.isArray(user.fcmTokens) ? user.fcmTokens : []),
                        ...(user.fcmToken ? [user.fcmToken] : [])
                    ].filter(Boolean)));
                    if (userTokens.length > 0) {
                        const custTitle = refundedAmount > 0
                            ? `Order #${orderShort} Cancelled • ₹${refundedAmount} Refunded`
                            : `Order #${orderShort} Cancelled`;
                        const custBody = refundedAmount > 0
                            ? `₹${refundedAmount} (${method.toUpperCase()}) has been credited immediately to your FoodExpress Wallet.`
                            : `Your Cash on Delivery order #${orderShort} has been cancelled. No amount was charged.`;
                        admin.messaging().sendEachForMulticast({
                            tokens: userTokens,
                            notification: { title: custTitle, body: custBody },
                            data: { url: refundedAmount > 0 ? '/#wallet' : '/#my-orders', orderId: String(order._id) }
                        }).catch(err => console.warn('[Cancel Customer Push Warning]', err.message));
                    }
                }

                // 2) Send Email ONLY to THIS specific customer
                if (user.email) {
                    const emailHtml = `
                        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #FFF9F2; border: 1px solid #EFE8DF; border-radius: 10px; overflow: hidden;">
                            <div style="background: #F47721; color: #FFFFFF; padding: 18px 22px;">
                                <div style="font-size: 11px; font-weight: bold; letter-spacing: 1px;">FOODEXPRESS ORDER UPDATE</div>
                                <h2 style="margin: 6px 0 0; font-size: 19px;">Order #${orderShort} Cancelled</h2>
                            </div>
                            <div style="background: #FFFFFF; padding: 20px 22px; color: #222222; font-size: 13.5px; line-height: 1.55;">
                                <p style="margin: 0 0 12px;">Hi <strong>${user.username}</strong>,</p>
                                <p style="margin: 0 0 14px;">Your order <strong>#${orderShort}</strong> (${order.paymentMethod.toUpperCase()} · ₹${order.totalAmount}) has been cancelled.</p>
                                ${refundedAmount > 0 ? `
                                    <div style="background: #E9F7EF; border: 1px solid #B7E4C7; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; color: #1F5C38;">
                                        <strong>+₹${refundedAmount}</strong> has been credited immediately to your <strong>FoodExpress Wallet</strong>.<br/>
                                        Updated Wallet Balance: <strong>₹${user.walletBalance}</strong>
                                    </div>
                                ` : `
                                    <div style="background: #FFF2E5; border: 1px solid #F2D8C0; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px;">
                                        Since this was a Cash on Delivery order with no online/wallet payment made, <strong>₹0</strong> was charged.
                                    </div>
                                `}
                                <p style="margin: 0; font-size: 12px; color: #777777;">Thank you for ordering with FoodExpress.</p>
                            </div>
                        </div>
                    `;
                    sendEmailMessage({
                        to: user.email,
                        name: user.username,
                        subject: refundedAmount > 0
                            ? `FoodExpress: Order #${orderShort} Cancelled — ₹${refundedAmount} Credited to Wallet`
                            : `FoodExpress: Order #${orderShort} Cancelled`,
                        html: emailHtml
                    }).catch(err => console.warn('[Cancel Customer Email Warning]', err.message));
                }

                // 3) Notify ONLY ADMINS immediately (never broadcast to all customers)
                if (admin.apps && admin.apps.length > 0) {
                    const admins = await User.find({ role: 'admin' }).select('fcmTokens fcmToken').lean();
                    const adminTokens = Array.from(new Set(
                        admins.flatMap(a => [
                            ...(Array.isArray(a.fcmTokens) ? a.fcmTokens : []),
                            ...(a.fcmToken ? [a.fcmToken] : [])
                        ]).filter(Boolean)
                    ));
                    if (adminTokens.length > 0) {
                        admin.messaging().sendEachForMulticast({
                            tokens: adminTokens,
                            notification: {
                                title: `Order #${orderShort} Cancelled (${cancelledBy})`,
                                body: `${user.username} • ₹${order.totalAmount} (${method.toUpperCase()})${refundedAmount > 0 ? ` • ₹${refundedAmount} auto-refunded to wallet` : ''}`
                            },
                            data: { url: '/#admin-orders', orderId: String(order._id) }
                        }).catch(err => console.warn('[Cancel Admin Push Warning]', err.message));
                    }
                }
            }
        }

        const updatedOrder = await order.save();

        // Emit real-time cancellation updates to customer & admins
        emitToAdmins('order:cancelled', {
            orderId: String(updatedOrder._id),
            order: updatedOrder.toObject(),
            cancelledBy,
            refundedAmount,
        });
        emitToOrder(String(updatedOrder._id), 'order:statusChanged', {
            orderId: String(updatedOrder._id),
            status: 'Cancelled',
            order: updatedOrder.toObject(),
        });
        const cancelUser = await User.findOne({ username: order.userName }).select('_id walletBalance').lean();
        if (cancelUser) {
            emitToUser(cancelUser._id, 'order:cancelled', {
                orderId: String(updatedOrder._id),
                status: 'Cancelled',
                refundedAmount,
                order: updatedOrder.toObject(),
            });
            if (refundedAmount > 0) {
                emitToUser(cancelUser._id, 'wallet:updated', {
                    walletBalance: cancelUser.walletBalance,
                });
                emitToUser(cancelUser._id, 'transaction:new', {
                    type: 'Credit',
                    amount: refundedAmount,
                    description: `Auto-Refund (Order Cancelled) • Order #${orderShort}`,
                    date: new Date(),
                });
            }
            if (!alreadyCancelled) {
                createAndEmitNotification({
                    userId: cancelUser._id,
                    title: refundedAmount > 0
                        ? `Order #${orderShort} Cancelled • ₹${refundedAmount} Refunded`
                        : `Order #${orderShort} Cancelled`,
                    message: refundedAmount > 0
                        ? `₹${refundedAmount} has been credited immediately to your FoodExpress Wallet.`
                        : `Your Cash on Delivery order #${orderShort} has been cancelled.`,
                    type: 'order',
                    relatedOrderId: String(updatedOrder._id),
                    route: refundedAmount > 0 ? 'wallet' : 'my-orders',
                });
                notifyAdmins({
                    title: `Order #${orderShort} Cancelled (${cancelledBy})`,
                    message: `${order.userName} • ₹${order.totalAmount}${refundedAmount > 0 ? ` • ₹${refundedAmount} refunded` : ''}`,
                    type: 'order',
                    relatedOrderId: String(updatedOrder._id),
                    route: 'admin-orders',
                });
            }
        }

        res.json({
            ...updatedOrder.toObject(),
            refundedAmount
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/orders/:id/status -> Update order status (Driver)
app.put('/api/orders/:id/status', async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const order = await Order.findById(id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        const oldStatus = order.status;
        order.status = status;

        // Mark first-order burger offer as used ONLY once an order is actually Delivered
        if (status === 'Delivered' && order.userName) {
            const escapedName = order.userName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            await User.updateOne(
                { username: { $regex: new RegExp("^" + escapedName + "$", "i") } },
                { $set: { hasUsedFirstOrderBurgerOffer: true } }
            );
        }

        // If status changed to Cancelled, deduct rewards
        if (status === 'Cancelled' && oldStatus !== 'Cancelled') {
            const user = await User.findOne({ username: order.userName });
            if (user) {
                user.xp = Math.max(0, (user.xp || 0) - (order.earnedXp || 0));
                user.credits = Math.max(0, (user.credits || 0) - (order.earnedCredits || 0));

                // Refund used credits if any (log to xpHistory, NOT wallet transactions)
                if (order.xpUsed > 0) {
                    const refundCredits = order.xpUsed / 10;
                    user.credits += refundCredits;
                    user.xpHistory.push({
                        type: 'Refunded',
                        xp: order.xpUsed,
                        description: `Refunded ${order.xpUsed} XP for cancelled order ${order._id}`,
                        rupeeValue: refundCredits,
                        date: new Date()
                    });
                }

                // Refund wallet balance if paymentMethod was wallet
                if (order.paymentMethod.toLowerCase() === 'wallet') {
                    user.walletBalance = (user.walletBalance || 0) + order.totalAmount;
                    user.transactions.push({
                        type: 'Credit',
                        amount: order.totalAmount,
                        category: 'wallet',
                        description: `Refund for cancelled order ${order._id}`,
                        date: new Date()
                    });
                }

                user.rank = calculateRank(user.xp);

                if ((order.earnedXp || 0) > 0 || (order.earnedCredits || 0) > 0) {
                    user.xpHistory.push({
                        type: 'Deducted',
                        xp: order.earnedXp || Math.round((order.earnedCredits || 0) * 10),
                        description: `Deducted ${order.earnedXp || Math.round((order.earnedCredits || 0) * 10)} XP for cancelled order ${order._id}`,
                        rupeeValue: order.earnedCredits || 0,
                        date: new Date()
                    });
                }
                await user.save();
            }
        }

        const updatedOrder = await order.save();

        // Notify User via Socket
        if (order.userName) {
            io.to(order.userName).emit('order-update', {
                orderId: order._id,
                status: status,
                message: `Order #${order._id.toString().slice(-6)} is now ${status}`
            });

            // Send FCM Notification for Status Update (Multi-Device + Legacy Fallback)
            const user = await User.findOne({ username: order.userName });
            const statusPayload = {
                orderId: String(updatedOrder._id),
                status,
                order: updatedOrder.toObject(),
                message: `Order #${String(updatedOrder._id).slice(-6).toUpperCase()} is now ${status}`,
            };
            emitToAdmins('order:statusChanged', statusPayload);
            emitToOrder(String(updatedOrder._id), 'order:statusChanged', statusPayload);
            if (user) {
                emitToUser(user._id, 'order:statusChanged', statusPayload);
                createAndEmitNotification({
                    userId: user._id,
                    title: `Order ${status}`,
                    message: `Your order #${String(updatedOrder._id).slice(-6).toUpperCase()} is now ${status}.`,
                    type: 'order',
                    relatedOrderId: String(updatedOrder._id),
                    route: 'my-orders',
                });
            }

            // Collect all valid tokens (Array + Legacy String)
            const allTokens = new Set(user?.fcmTokens || []);
            if (user?.fcmToken) allTokens.add(user.fcmToken);
            const targetTokens = Array.from(allTokens).filter(t => t && t.length > 10);

            if (user && targetTokens.length > 0 && admin.apps.length > 0) {
                try {
                    const message = {
                        tokens: targetTokens,
                        notification: {
                            title: `Order ${status} 🚚`,
                            body: `Your order #${order._id.toString().slice(-6)} is now ${status}.`
                        },
                        data: {
                            orderId: order._id.toString(),
                            status: status
                        }
                    };
                    console.log(`[FCM] Sending multicast message to ${targetTokens.length} tokens for order ${order._id}`);
                    const response = await admin.messaging().sendEachForMulticast(message);
                    console.log(`[FCM] Success: ${response.successCount}, Failure: ${response.failureCount}`);
                    if (response.failureCount > 0) {
                        response.responses.forEach((resp, idx) => {
                            if (!resp.success) {
                                console.error(`[FCM Error] Token ${targetTokens[idx].slice(0, 10)}... failed:`, resp.error.message);
                            }
                        });
                    }

                    // Cleanup failed tokens (Optional enhancement for later)
                } catch (fcmErr) {
                    console.error("[FCM Critical Error]", fcmErr.message);
                }
            }
        }

        res.json(updatedOrder);
    } catch (err) {
        console.error("[Order Status Update Error]", err);
        res.status(500).json({ error: err.message });
    }
});

const calculateRank = (xp) => {
    if (xp >= 2000) return 'Admiral';
    if (xp >= 1000) return 'Commander';
    if (xp >= 500) return 'Captain';
    if (xp >= 200) return 'Lieutenant';
    return 'Cadet';
};

// GET /api/offers/first-burger-eligibility/:username -> Check if user qualifies for 1x 50% OFF burger
app.get('/api/offers/first-burger-eligibility/:username', async (req, res) => {
    try {
        const { username } = req.params;
        const escapedName = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const user = await User.findOne({ username: { $regex: new RegExp("^" + escapedName + "$", "i") } });
        if (!user) {
            return res.json({ eligible: true, reason: 'New user' });
        }
        if (user.hasUsedFirstOrderBurgerOffer) {
            return res.json({ eligible: false, reason: 'Offer already used' });
        }
        const previousDeliveredOrders = await Order.countDocuments({
            userName: { $regex: new RegExp("^" + user.username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "$", "i") },
            status: 'Delivered'
        });
        if (previousDeliveredOrders > 0) {
            return res.json({ eligible: false, reason: 'Only valid on your first delivered order' });
        }
        return res.json({ eligible: true, reason: 'Eligible for first-order 50% OFF burger' });
    } catch (err) {
        console.error('[First Burger Eligibility Error]:', err.message);
        res.status(500).json({ eligible: false, error: err.message });
    }
});

// Mount secure Saved Addresses CRUD API
app.use('/api/addresses', addressRoutes);

// Mount secure Order Issue Reporting & Support Tickets API
app.use('/api/support/tickets', supportTicketRoutes);

// Real-Time Authenticated Support Chat (Socket.IO namespace /support-chat + REST fallback)
const supportIo = io.of('/support-chat');
const onlineSupportAgents = new Set();

const broadcastAgentAvailability = () => {
    supportIo.emit('agents-status', {
        onlineCount: onlineSupportAgents.size,
        available: onlineSupportAgents.size > 0
    });
};

// Authenticate every socket connection via signed authToken
supportIo.use((socket, next) => {
    const rawToken = socket.handshake.auth?.token
        || (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
    const payload = verifyAuthToken(rawToken);
    if (!payload) {
        return next(new Error('Authentication required'));
    }
    socket.authUser = {
        id: payload.uid,
        username: payload.username,
        role: payload.role
    };
    return next();
});

supportIo.on('connection', (socket) => {
    const isAgent = socket.authUser?.role === 'admin';
    if (isAgent) {
        onlineSupportAgents.add(socket.id);
        socket.join('agents');
        broadcastAgentAvailability();
    } else {
        socket.emit('agents-status', {
            onlineCount: onlineSupportAgents.size,
            available: onlineSupportAgents.size > 0
        });
    }

    socket.on('join-conversation', async (conversationId, ack) => {
        try {
            const conv = await SupportChat.findOne({ conversationId: String(conversationId || '').trim() }).lean();
            if (!conv) return ack && ack({ ok: false, error: 'Conversation not found' });
            if (!createSupportChatRouter.canAccessConversation(conv, socket.authUser)) {
                return ack && ack({ ok: false, error: 'Access denied' });
            }
            socket.join(conv.conversationId);
            return ack && ack({ ok: true });
        } catch (err) {
            return ack && ack({ ok: false, error: err.message });
        }
    });

    socket.on('send-message', async ({ conversationId, text = '', attachment = null } = {}, ack) => {
        try {
            const key = String(conversationId || '').trim();
            const cleanText = String(text || '').trim();
            const attCheck = createSupportChatRouter.validateAttachment(attachment);
            if (!attCheck.valid) return ack && ack({ ok: false, error: attCheck.message });
            if (!cleanText && !attCheck.attachment) return ack && ack({ ok: false, error: 'Message text or image is required' });
            if (cleanText.length > 2000) return ack && ack({ ok: false, error: 'Message too long' });

            const conv = await SupportChat.findOne({ conversationId: key });
            if (!conv) return ack && ack({ ok: false, error: 'Conversation not found' });
            if (!createSupportChatRouter.canAccessConversation(conv, socket.authUser)) {
                return ack && ack({ ok: false, error: 'Access denied' });
            }
            if (conv.status === 'ended') {
                return ack && ack({ ok: false, error: 'Conversation has ended' });
            }

            const senderRole = socket.authUser.role === 'admin' ? 'agent' : 'customer';
            conv.messages.push({
                senderRole,
                senderName: socket.authUser.username,
                senderId: String(socket.authUser.id),
                text: cleanText,
                attachment: attCheck.attachment,
                status: 'delivered',
                createdAt: new Date()
            });
            await conv.save();
            const savedMsg = conv.messages[conv.messages.length - 1];

            supportIo.to(conv.conversationId).emit('new-message', {
                conversationId: conv.conversationId,
                message: savedMsg
            });
            supportIo.to('agents').emit('conversation-activity', {
                conversationId: conv.conversationId,
                message: savedMsg
            });
            return ack && ack({ ok: true, message: savedMsg });
        } catch (err) {
            return ack && ack({ ok: false, error: err.message });
        }
    });

    socket.on('mark-read', async ({ conversationId } = {}) => {
        try {
            const conv = await SupportChat.findOne({ conversationId: String(conversationId || '').trim() });
            if (!conv || !createSupportChatRouter.canAccessConversation(conv, socket.authUser)) return;
            const readerRole = socket.authUser.role === 'admin' ? 'agent' : 'customer';
            let changed = false;
            conv.messages.forEach(m => {
                if (m.senderRole !== readerRole && m.status !== 'read') {
                    m.status = 'read';
                    changed = true;
                }
            });
            if (changed) {
                conv.markModified('messages');
                await conv.save();
                supportIo.to(conv.conversationId).emit('messages-read', {
                    conversationId: conv.conversationId,
                    readerRole
                });
            }
        } catch { /* ignore */ }
    });

    socket.on('end-conversation', async ({ conversationId } = {}, ack) => {
        try {
            const conv = await SupportChat.findOne({ conversationId: String(conversationId || '').trim() });
            if (!conv) return ack && ack({ ok: false, error: 'Conversation not found' });
            if (!createSupportChatRouter.canAccessConversation(conv, socket.authUser)) {
                return ack && ack({ ok: false, error: 'Access denied' });
            }
            conv.status = 'ended';
            conv.endedAt = new Date();
            conv.endedBy = socket.authUser.username;
            await conv.save();
            supportIo.to(conv.conversationId).emit('conversation-ended', {
                conversationId: conv.conversationId,
                endedAt: conv.endedAt,
                endedBy: conv.endedBy
            });
            return ack && ack({ ok: true });
        } catch (err) {
            return ack && ack({ ok: false, error: err.message });
        }
    });

    socket.on('disconnect', () => {
        if (onlineSupportAgents.delete(socket.id)) {
            broadcastAgentAvailability();
        }
    });
});

app.use('/api/support/chat', createSupportChatRouter({
    supportIo,
    onlineAgents: onlineSupportAgents
}));

// Mount secure Refund & Payment Support API (admin-review workflow)
app.use('/api/support/refunds', refundRoutes);

// Mount RBAC-protected Admin Support Management Dashboard API
app.use('/api/admin/support', adminSupportRoutes);

// Mount RBAC-protected Admin Order Management Center API
app.use('/api/admin/orders', adminOrderRoutes);

// Mount persistent Notifications REST API
app.use('/api/notifications', notificationRoutes);

// POST /api/orders
app.post('/api/orders', async (req, res) => {
    try {
        const { userName, items, totalAmount, couponCode, address, addressId, addressSnapshot: bodySnapshot, paymentMethod, useXp, useWalletWithCod, walletAmountToUse, senderToken } = req.body;
        console.log(`[Order] Received order from ${userName}, Address: ${address}, Method: ${paymentMethod}, Use XP: ${useXp}`);

        // Validate cart items & order total server-side
        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ message: 'Cart cannot be empty.' });
        }
        const hasInvalidQty = items.some((it) => !Number.isFinite(Number(it?.quantity)) || Number(it.quantity) < 1);
        if (hasInvalidQty) {
            return res.status(400).json({ message: 'Invalid item quantity in order.' });
        }
        const numericTotal = Number(totalAmount);
        if (!Number.isFinite(numericTotal) || numericTotal < 0) {
            return res.status(400).json({ message: 'Invalid order total amount.' });
        }

        const randomOrderId = Math.floor(100000 + Math.random() * 900000).toString();

        // Use case-insensitive lookup for safety
        const user = await User.findOne({ username: { $regex: new RegExp("^" + userName + "$", "i") } });
        let earnedXp = 0;
        let earnedCredits = 0;
        let xpDeducted = 0;
        let finalAmount = totalAmount;

        if (user) {
            // Handle Coupon Usage (Server-Side Verification)
            if (couponCode === 'SAI100') {
                if (user.usedCoupons.includes('SAI100')) {
                    return res.status(400).json({ message: 'Coupon SAI100 already used' });
                }
                user.usedCoupons.push('SAI100');
            }

            // Enforce 50% OFF first-order burger offer: valid until user has a Delivered order
            const hasPromoBurger = Array.isArray(items) && items.some(item =>
                item.isFirstOrderPromo || (typeof item.discountLabel === 'string' && item.discountLabel.includes('50%'))
            );
            if (hasPromoBurger) {
                const escapedName = user.username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const previousDeliveredOrders = await Order.countDocuments({
                    userName: { $regex: new RegExp("^" + escapedName + "$", "i") },
                    status: 'Delivered'
                });
                if (user.hasUsedFirstOrderBurgerOffer || previousDeliveredOrders > 0) {
                    return res.status(400).json({
                        message: '50% OFF first-order burger offer is valid only once before your first delivered order.'
                    });
                }
            }

            // Handle XP Usage (10 XP = 1 CR = 1 Rupee discount)
            if (useXp) {
                const availableCredits = user.credits || 0;
                const discountAvailable = availableCredits; // 1 credit = 1 rupee discount
                const discountToApply = Math.min(discountAvailable, totalAmount);

                if (discountToApply > 0) {
                    user.credits -= discountToApply;
                    xpDeducted = discountToApply * 10;
                    user.xp = Math.max(0, (user.xp || 0) - xpDeducted);
                    finalAmount -= discountToApply;

                    user.xpHistory.push({
                        type: 'Redeemed',
                        xp: xpDeducted,
                        description: `Used ${xpDeducted} XP for discount on order`,
                        rupeeValue: discountToApply,
                        date: new Date()
                    });
                }
            }

            // Calculate XP Reward for the order (based on final amount)
            if (finalAmount >= 100) {
                earnedXp = 10 + Math.floor((finalAmount - 100.1) / 50) * 5;
            }

            // 10 XP = 1 CR reward
            earnedCredits = earnedXp / 10;

            user.xp = (user.xp || 0) + earnedXp;
            user.credits = (user.credits || 0) + earnedCredits;
            user.rank = calculateRank(user.xp);

            // Log XP earned to xpHistory (NOT wallet transactions)
            if (earnedXp > 0) {
                user.xpHistory.push({
                    type: 'Earned',
                    xp: earnedXp,
                    description: `Earned ${earnedXp} XP from order`,
                    rupeeValue: earnedCredits,
                    date: new Date()
                });
            }

            // --- WALLET DEDUCTION LOGIC ---
            if (paymentMethod.toLowerCase() === 'wallet') {
                if ((user.walletBalance || 0) < finalAmount) {
                    return res.status(400).json({ message: 'Insufficient wallet balance' });
                }
                user.walletBalance -= finalAmount;
                user.transactions.push({
                    type: 'Debit',
                    amount: finalAmount,
                    description: `Paid for order #${randomOrderId}`, // Note: randomOrderId is defined below, might need move or use temp placeholder? 
                    // Ah, randomOrderId is defined at line 945. I should move this logic OR defining logic up.
                    // Better: Just use generic description "Paid for order" or generate ID earlier.
                    date: new Date()
                });
            }
            // ------------------------------

            await user.save();
        }

        // --- REFERRAL & CASHBACK SYSTEM ---
        if (user && user.referredBy && !user.isReferralRewardClaimed && finalAmount >= 100) {
            try {
                // Award Referrer
                const referrer = await User.findOne({ username: user.referredBy });
                if (referrer) {
                    referrer.walletBalance = (referrer.walletBalance || 0) + 50;
                    referrer.transactions.push({
                        type: 'Credit',
                        amount: 50,
                        description: `Referral Bonus: ${user.username} placed first order!`,
                        date: new Date()
                    });
                    await referrer.save();

                    // Notify Referrer (Optional: Add FCM here specifically for them)
                }

                // Award Current User (Cashback)
                user.walletBalance = (user.walletBalance || 0) + 50;
                user.transactions.push({
                    type: 'Credit',
                    amount: 50,
                    description: `Welcome Bonus: First Order Cashback`,
                    date: new Date()
                });

                user.isReferralRewardClaimed = true;
                await user.save(); // Save user again with new balance

                console.log(`[Referral] Awarded ₹50 to ${referrer?.username} and ${user.username}`);
            } catch (refErr) {
                console.error("[Referral Error]", refErr);
            }
        }
        // ----------------------------------



        // Build immutable delivery address snapshot (never linked by mutable reference)
        let resolvedAddress = typeof address === 'string' ? address : '';
        let resolvedSnapshot = null;

        if (addressId && mongoose.Types.ObjectId.isValid(addressId) && user) {
            const authHeader = req.headers.authorization || '';
            const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
            const tokenPayload = verifyAuthToken(bearer);
            const ownerId = tokenPayload ? tokenPayload.uid : String(user._id);

            const savedAddr = await Address.findOne({ _id: addressId, userId: ownerId });
            if (!savedAddr) {
                return res.status(403).json({ message: 'Selected delivery address does not belong to your account.' });
            }

            resolvedAddress = savedAddr.formattedAddress || savedAddr.formatAddress();
            resolvedSnapshot = {
                addressId: String(savedAddr._id),
                fullName: savedAddr.fullName,
                mobileNumber: savedAddr.mobileNumber,
                houseFlatBuilding: savedAddr.houseFlatBuilding,
                areaStreetLocality: savedAddr.areaStreetLocality,
                landmark: savedAddr.landmark || '',
                city: savedAddr.city,
                state: savedAddr.state,
                pincode: savedAddr.pincode,
                addressType: savedAddr.addressType || 'Home',
                deliveryInstructions: savedAddr.deliveryInstructions || '',
                lat: savedAddr.lat ?? null,
                lng: savedAddr.lng ?? null,
                formattedAddress: resolvedAddress
            };
        } else if (bodySnapshot && typeof bodySnapshot === 'object') {
            resolvedSnapshot = {
                addressId: bodySnapshot.addressId || null,
                fullName: String(bodySnapshot.fullName || ''),
                mobileNumber: String(bodySnapshot.mobileNumber || ''),
                houseFlatBuilding: String(bodySnapshot.houseFlatBuilding || ''),
                areaStreetLocality: String(bodySnapshot.areaStreetLocality || ''),
                landmark: String(bodySnapshot.landmark || ''),
                city: String(bodySnapshot.city || ''),
                state: String(bodySnapshot.state || ''),
                pincode: String(bodySnapshot.pincode || ''),
                addressType: ['Home', 'Work', 'Other'].includes(bodySnapshot.addressType) ? bodySnapshot.addressType : 'Home',
                deliveryInstructions: String(bodySnapshot.deliveryInstructions || ''),
                lat: Number.isFinite(Number(bodySnapshot.lat)) ? Number(bodySnapshot.lat) : null,
                lng: Number.isFinite(Number(bodySnapshot.lng)) ? Number(bodySnapshot.lng) : null,
                formattedAddress: String(bodySnapshot.formattedAddress || resolvedAddress)
            };
            if (!resolvedAddress) resolvedAddress = resolvedSnapshot.formattedAddress;
        }

        if (!resolvedAddress) {
            return res.status(400).json({ message: 'Delivery address is required to place an order.' });
        }

        // Calculate COD + Wallet split payment safely on backend
        let walletUsedAmount = 0;
        let cashPayableAmount = 0;
        const normalizedMethod = String(paymentMethod || '').toLowerCase();

        if (normalizedMethod === 'wallet' && user) {
            walletUsedAmount = Math.round(Math.min(Number(user.walletBalance || 0), finalAmount) * 100) / 100;
            cashPayableAmount = Math.max(0, Math.round((finalAmount - walletUsedAmount) * 100) / 100);
        } else if (normalizedMethod === 'cod') {
            if (useWalletWithCod && user && Number(user.walletBalance || 0) > 0) {
                const requestedWallet = Number(walletAmountToUse) > 0
                    ? Number(walletAmountToUse)
                    : Number(user.walletBalance || 0);
                walletUsedAmount = Math.round(
                    Math.min(Number(user.walletBalance || 0), requestedWallet, finalAmount) * 100
                ) / 100;
                if (walletUsedAmount > 0) {
                    user.walletBalance = Math.round((Number(user.walletBalance || 0) - walletUsedAmount) * 100) / 100;
                    user.transactions.push({
                        type: 'Debit',
                        amount: walletUsedAmount,
                        description: `Split Payment (Wallet part) for COD Order`,
                        category: 'wallet',
                        date: new Date()
                    });
                    await user.save();
                }
            }
            cashPayableAmount = Math.max(0, Math.round((finalAmount - walletUsedAmount) * 100) / 100);
        }

        const newOrder = new Order({
            userName,
            items,
            totalAmount: finalAmount,
            address: resolvedAddress,
            ...(resolvedSnapshot ? { addressSnapshot: resolvedSnapshot } : {}),
            paymentMethod,
            walletUsedAmount,
            cashPayableAmount,
            earnedXp,
            earnedCredits,
            xpUsed: xpDeducted,
            orderId: randomOrderId
        });

        const savedOrder = await newOrder.save();
        // Real-time event: notify admins & order owner immediately
        emitToAdmins('order:new', { order: savedOrder.toObject() });
        if (user) {
            emitToUser(user._id, 'order:new', { order: savedOrder.toObject() });
            createAndEmitNotification({
                userId: user._id,
                title: `Order #${String(savedOrder._id).slice(-6).toUpperCase()} Placed!`,
                message: `Your order of ₹${finalAmount} (${String(paymentMethod || '').toUpperCase()}) has been received.`,
                type: 'order',
                relatedOrderId: String(savedOrder._id),
                route: 'my-orders',
            });
            notifyAdmins({
                title: `New Order #${String(savedOrder._id).slice(-6).toUpperCase()}`,
                message: `${userName} placed an order worth ₹${finalAmount} (${String(paymentMethod || '').toUpperCase()}).`,
                type: 'order',
                relatedOrderId: String(savedOrder._id),
                route: 'admin-orders',
            });
        }

        // Automatically delete orders beyond the last 10 for this user
        try {
            const userOrders = await Order.find({ userName }).sort({ createdAt: -1 });
            if (userOrders.length > 10) {
                const ordersToDelete = userOrders.slice(10);
                const idsToDelete = ordersToDelete.map(o => o._id);
                await Order.deleteMany({ _id: { $in: idsToDelete } });
                console.log(`[Cleanup] Deleted ${idsToDelete.length} old orders for ${userName}`);
            }
        } catch (cleanupErr) {
            console.error("[Cleanup Error]", cleanupErr);
        }

        // Collect all tokens and respect user's push.orders preference
        const ordersPushEnabled = user?.notificationPreferences?.push?.orders !== false;
        const allTokens = new Set(ordersPushEnabled ? (user?.fcmTokens || []) : []);
        if (ordersPushEnabled && user?.fcmToken) allTokens.add(user.fcmToken);

        // PRODUCTION LOGIC: Notify ALL devices (including the one that placed the order for confirmation)
        const targetTokens = Array.from(allTokens).filter(t => t && t.length > 10);

        console.log('[FCM Debug] Notification target check:');
        console.log(`[FCM Debug] User: ${user?.username}`);
        console.log(`[FCM Debug] Sender Token (Excluded): ${senderToken ? senderToken.substring(0, 10) + '...' : 'None'}`);
        console.log(`[FCM Debug] Final Target Count: ${targetTokens.length}`);

        if (user && targetTokens.length > 0 && admin.apps.length > 0) {
            try {
                console.log(`[FCM] Sending to ${targetTokens.length} devices for ${user.username}...`);
                console.log(`[FCM] Targets: ${targetTokens.map(t => t.substring(0, 10) + '...').join(', ')}`);

                const message = {
                    tokens: targetTokens,
                    notification: {
                        title: "🍕 Order Placed Successfully",
                        body: "Your order has been confirmed!"
                    },
                    data: {
                        orderId: savedOrder._id.toString(),
                        shortId: randomOrderId,
                        status: "confirmed"
                    }
                };

                const response = await admin.messaging().sendEachForMulticast(message);
                console.log(`[FCM] ✓ Sent: ${response.successCount}, ❌ Failed: ${response.failureCount}`);

                // --- FAULT TOLERANCE: AUTOMATIC TOKEN CLEANUP ---
                if (response.failureCount > 0) {
                    const failedTokens = [];
                    response.responses.forEach((resp, idx) => {
                        if (!resp.success) {
                            const errorCode = resp.error.code;
                            const errorMessage = resp.error.message;
                            const failedToken = targetTokens[idx];

                            console.error(`[FCM Details] Token failure: ${errorCode} - ${errorMessage}`);

                            if (errorCode === 'messaging/registration-token-not-registered' ||
                                errorCode === 'messaging/invalid-argument') {
                                failedTokens.push(failedToken);
                            }
                        }
                    });

                    if (failedTokens.length > 0) {
                        try {
                            await User.updateOne(
                                { _id: user._id },
                                { $pull: { fcmTokens: { $in: failedTokens } } }
                            );
                            console.log(`[FCM Cleanup] Removed ${failedTokens.length} invalid/expired tokens.`);
                        } catch (cleanupErr) {
                            console.error("[FCM Cleanup Error]", cleanupErr);
                        }
                    }
                }
                // ------------------------------------------------
            } catch (fcmError) {
                console.error(`[FCM Error] Multi-cast failed:`, fcmError.message);
            }
        }
        else {
            console.log("[FCM Skip] No valid tokens found or Admin not initialized.");
        }
        // ------------------------------

        const orderObj = savedOrder.toObject ? savedOrder.toObject() : savedOrder;
        res.status(201).json({ ...orderObj, earnedXp, earnedCredits, xpUsed: xpDeducted });
    } catch (err) {
        console.error("[Critical Order Error]", err);
        res.status(500).json({ error: "Order placement failed", message: err.message });
    }
});

// ========== CAMPAIGN ROUTES ==========

// GET /api/campaigns - Get all campaigns
app.get('/api/campaigns', async (req, res) => {
    try {
        const campaigns = await Campaign.find().sort({ createdAt: -1 }).lean();
        res.json(campaigns);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/campaigns/active - Get currently active campaigns
app.get('/api/campaigns/active', async (req, res) => {
    try {
        res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
        const now = new Date();
        const dayOfWeek = now.getDay();
        const dayOfMonth = now.getDate();
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        const isEndOfMonth = dayOfMonth >= daysInMonth - 2;

        const activeCampaigns = [];

        // Get all active campaigns
        const allActive = await Campaign.find({ isActive: true });

        for (const campaign of allActive) {
            let shouldInclude = false;

            // Check based on campaign type
            if (campaign.type === 'friday' && dayOfWeek === 5) {
                shouldInclude = true;
            } else if (campaign.type === 'monday' && dayOfWeek === 1) {
                shouldInclude = true;
            } else if (campaign.type === 'end_of_month' && isEndOfMonth) {
                shouldInclude = true;
            } else if (campaign.type === 'festival' && campaign.festivalDate) {
                const festDate = new Date(campaign.festivalDate);
                festDate.setHours(0, 0, 0, 0);
                const today = new Date(now);
                today.setHours(0, 0, 0, 0);

                // Show if today is festival or 1 day before
                const diffDays = Math.floor((festDate - today) / (1000 * 60 * 60 * 24));
                if (diffDays >= 0 && diffDays <= 1) {
                    shouldInclude = true;
                }
            } else if (campaign.type === 'custom') {
                // Check date range for custom campaigns
                if (campaign.startDate && campaign.endDate) {
                    if (now >= new Date(campaign.startDate) && now <= new Date(campaign.endDate)) {
                        shouldInclude = true;
                    }
                } else {
                    shouldInclude = true; // Always active custom campaigns
                }
            }

            if (shouldInclude) {
                activeCampaigns.push(campaign);
            }
        }

        res.json(activeCampaigns);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/campaigns/festivals - Get festival calendar
app.get('/api/campaigns/festivals', (req, res) => {
    res.json(INDIAN_FESTIVALS);
});

// POST /api/campaigns - Create new campaign (Admin)
app.post('/api/campaigns', async (req, res) => {
    try {
        const campaignData = req.body;
        const newCampaign = new Campaign(campaignData);
        const savedCampaign = await newCampaign.save();
        res.status(201).json(savedCampaign);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/campaigns/:id - Update campaign (Admin)
app.put('/api/campaigns/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;
        const campaign = await Campaign.findByIdAndUpdate(id, updates, { new: true });
        if (!campaign) {
            return res.status(404).json({ message: 'Campaign not found' });
        }
        res.json(campaign);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/campaigns/:id - Delete campaign (Admin)
app.delete('/api/campaigns/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await Campaign.findByIdAndDelete(id);
        res.json({ message: 'Campaign deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/campaigns/:id/send - Manually send campaign notification (Admin)
app.post('/api/campaigns/:id/send', async (req, res) => {
    try {
        const { id } = req.params;
        const campaign = await Campaign.findById(id);
        if (!campaign) {
            return res.status(404).json({ message: 'Campaign not found' });
        }

        await sendCampaignNotification(campaign);
        res.json({ message: 'Campaign notification sent successfully', campaign });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/campaigns/:id/send-email - Send campaign discount email to all registered users via Brevo/Gmail
app.post('/api/campaigns/:id/send-email', async (req, res) => {
    try {
        const { id } = req.params;
        const campaign = await Campaign.findById(id);
        if (!campaign) {
            return res.status(404).json({ message: 'Campaign not found' });
        }

        const users = await User.find({
            isBlocked: { $ne: true },
            email: { $exists: true, $ne: '' }
        }).select('username email');

        if (users.length === 0) {
            return res.status(400).json({ message: 'No registered users with email addresses found' });
        }

        const subject = `${campaign.emoji || '🎉'} ${campaign.title}${campaign.discountPercentage > 0 ? ` — ${campaign.discountPercentage}% OFF!` : ''}`;
        const html = buildPromoEmailHtml({
            emoji: campaign.emoji || '🎉',
            title: campaign.title,
            message: campaign.description,
            discountPercentage: campaign.discountPercentage,
            categories: campaign.foodCategories || []
        });

        let sent = 0;
        let failed = 0;
        let method = 'simulated';

        for (const u of users) {
            try {
                method = await sendEmailMessage({ to: u.email, name: u.username, subject, html });
                sent++;
            } catch (err) {
                console.warn(`[Campaign Email] Failed for ${u.email}:`, err.message);
                failed++;
            }
        }

        campaign.lastTriggered = new Date();
        await campaign.save();

        res.json({
            success: true,
            message: method === 'simulated'
                ? `Simulated email campaign for ${sent} users (configure BREVO_API_KEY to send real emails)`
                : `Campaign email sent to ${sent} of ${users.length} users`,
            sent,
            failed,
            total: users.length,
            method
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// POST /api/admin/send-email-broadcast - Send custom promotional email broadcast from Admin Dashboard
app.post('/api/admin/send-email-broadcast', async (req, res) => {
    try {
        const { title, message, couponCode = '', discountPercentage = 0, target = 'all' } = req.body;
        if (!title || !message) {
            return res.status(400).json({ message: 'Title and message are required' });
        }

        const query = {
            email: { $exists: true, $ne: '' },
            'notificationPreferences.email.offers': { $ne: false },
            ...(target === 'active' ? { isBlocked: { $ne: true } } : {})
        };

        const users = await User.find(query).select('username email');
        if (users.length === 0) {
            return res.status(400).json({ message: 'No registered users with email addresses found' });
        }

        const subject = `FoodExpress: ${title.trim()}`;
        const html = buildPromoEmailHtml({
            emoji: '🎉',
            title: title.trim(),
            message: message.trim(),
            discountPercentage: Number(discountPercentage) || 0,
            couponCode: couponCode.trim()
        });

        let sent = 0;
        let failed = 0;
        let method = 'simulated';

        for (const u of users) {
            try {
                method = await sendEmailMessage({ to: u.email, name: u.username, subject, html });
                sent++;
            } catch (err) {
                console.warn(`[Email Broadcast] Failed for ${u.email}:`, err.message);
                failed++;
            }
        }

        res.json({
            success: true,
            message: method === 'simulated'
                ? `Simulated email broadcast for ${sent} users (configure BREVO_API_KEY to send real emails)`
                : `Email broadcast sent to ${sent} of ${users.length} users`,
            sent,
            failed,
            total: users.length,
            method
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ==================== MENU ROUTES ====================

// GET /api/menu -> Get all available menu items (Public)
app.get('/api/menu', async (req, res) => {
    try {
        // Cache for 5 minutes (300 seconds)
        res.set('Cache-Control', 'public, max-age=300');
        const menu = await Menu.find({ isAvailable: true }).sort({ category: 1, name: 1 }).lean();
        res.json(menu);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/admin/menu -> Get ALL menu items (Admin)
app.get('/api/admin/menu', async (req, res) => {
    try {
        // Simple security: Check if username param is admin (Optional but good)
        // For now, returning all for the admin dashboard
        const menu = await Menu.find({}).sort({ createdAt: -1 }).lean();
        res.json(menu);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/admin/menu -> Add Item
app.post('/api/admin/menu', async (req, res) => {
    try {
        const { username, name, category, price, imageUrl, offerTag, isAvailable } = req.body;

        // Admin Check
        const adminUser = await User.findOne({ username });
        if (!adminUser || (adminUser.role !== 'admin' && adminUser.role !== 'superadmin')) {
            return res.status(403).json({ message: 'Access Denied: Admins Only' });
        }

        const newItem = new Menu({
            name,
            category,
            price,
            imageUrl,
            offerTag,
            isAvailable
        });

        await newItem.save();
        res.status(201).json(newItem);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/admin/menu/:id -> Update Item
app.put('/api/admin/menu/:id', async (req, res) => {
    try {
        const { username, ...updates } = req.body;
        const { id } = req.params;

        // Admin Check
        const adminUser = await User.findOne({ username });
        if (!adminUser || (adminUser.role !== 'admin' && adminUser.role !== 'superadmin')) {
            return res.status(403).json({ message: 'Access Denied: Admins Only' });
        }

        const updatedItem = await Menu.findByIdAndUpdate(id, updates, { new: true });
        if (!updatedItem) return res.status(404).json({ message: 'Item not found' });

        res.json(updatedItem);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/admin/menu/:id -> Delete Item
app.delete('/api/admin/menu/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { username } = req.body; // Expecting in body or we can use query

        // Admin Check
        const adminUser = await User.findOne({ username });
        if (!adminUser || (adminUser.role !== 'admin' && adminUser.role !== 'superadmin')) {
            return res.status(403).json({ message: 'Access Denied: Admins Only' });
        }

        await Menu.findByIdAndDelete(id);
        res.json({ message: 'Item deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==================== END MENU ROUTES ====================

// ==================== COUPON ROUTES ====================

// GET /api/coupons - Get all coupons (Admin)
app.get('/api/coupons', async (req, res) => {
    try {
        const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
        res.json(coupons);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/coupons/active - Get active coupons (User)
app.get('/api/coupons/active', async (req, res) => {
    try {
        res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
        const now = new Date();
        const activeCoupons = await Coupon.find({
            isActive: true,
            validFrom: { $lte: now },
            validUntil: { $gte: now }
        }).select('-usageCount'); // Hide usage count from users
        res.json(activeCoupons);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/coupons/:code/validate - Validate a coupon code
app.get('/api/coupons/:code/validate', async (req, res) => {
    try {
        const { code } = req.params;
        const { orderAmount, username } = req.query;

        const coupon = await Coupon.findOne({ code: code.toUpperCase() });

        if (!coupon) {
            return res.status(404).json({ valid: false, message: 'Invalid coupon code' });
        }

        // Check if coupon is valid
        const validityCheck = coupon.isValid();
        if (!validityCheck.valid) {
            return res.json({ valid: false, message: validityCheck.reason });
        }

        // Check per-user limit
        if (username) {
            const user = await User.findOne({ username });
            if (user && user.usedCoupons) {
                const usageCount = user.usedCoupons.filter(c => c === code.toUpperCase()).length;
                if (usageCount >= coupon.perUserLimit) {
                    return res.json({ valid: false, message: 'You have already used this coupon' });
                }
            }
        }

        // Calculate discount if order amount provided
        if (orderAmount) {
            const discountResult = coupon.calculateDiscount(parseFloat(orderAmount));
            if (discountResult.error) {
                return res.json({ valid: false, message: discountResult.error });
            }
            return res.json({
                valid: true,
                coupon: {
                    code: coupon.code,
                    description: coupon.description,
                    discountType: coupon.discountType,
                    discountValue: coupon.discountValue,
                    minOrderAmount: coupon.minOrderAmount
                },
                discount: discountResult.discount,
                finalAmount: discountResult.finalAmount
            });
        }

        res.json({
            valid: true,
            coupon: {
                code: coupon.code,
                description: coupon.description,
                discountType: coupon.discountType,
                discountValue: coupon.discountValue,
                minOrderAmount: coupon.minOrderAmount
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/coupons - Create new coupon (Admin)
app.post('/api/coupons', async (req, res) => {
    try {
        const couponData = req.body;

        // Convert code to uppercase
        if (couponData.code) {
            couponData.code = couponData.code.toUpperCase();
        }

        const newCoupon = new Coupon(couponData);
        const savedCoupon = await newCoupon.save();
        console.log('[Coupon Created]', savedCoupon);

        // ----------------------------------------------------
        // NOTIFICATION: Notify all users about the new coupon
        // ----------------------------------------------------
        try {
            // Fetch users with FCM tokens
            // Optimization: In a real app with millions of users, you'd use a topic 'coupons' instead.
            // But for now, we iterate tokens as per existing patterns.
            const users = await User.find({
                'notificationPreferences.push.offers': { $ne: false },
                $or: [{ fcmToken: { $exists: true } }, { fcmTokens: { $exists: true, $not: { $size: 0 } } }]
            }).select('fcmToken fcmTokens');

            let tokens = [];
            users.forEach(u => {
                if (u.fcmTokens && u.fcmTokens.length > 0) tokens.push(...u.fcmTokens);
                if (u.fcmToken) tokens.push(u.fcmToken);
            });

            // Clean tokens
            tokens = [...new Set(tokens)].filter(t => t && t.length > 10);

            if (tokens.length > 0 && admin.apps.length > 0) {
                const message = {
                    tokens: tokens,
                    notification: {
                        title: '🎉 New Coupon Alert!',
                        body: `Use code ${savedCoupon.code} to get ${savedCoupon.discountType === 'percentage' ? savedCoupon.discountValue + '%' : '₹' + savedCoupon.discountValue} OFF!`
                    },
                    data: {
                        type: 'coupon_new',
                        code: savedCoupon.code,
                        description: savedCoupon.description || ''
                    }
                };

                const response = await admin.messaging().sendEachForMulticast(message);
                console.log(`[Coupon Notification] Sent to ${response.successCount} devices.`);
            }
        } catch (nErr) {
            console.error("Coupon Notification Error:", nErr);
        }

        // Emit Socket Event for Real-time Admin/User UI Update
        if (io) io.emit('coupons-updated');

        res.status(201).json(savedCoupon);
    } catch (err) {
        console.error('[Coupon Creation Error]', err);
        if (err.code === 11000) {
            return res.status(400).json({ error: 'Coupon code already exists' });
        }
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/coupons/:id - Update coupon (Admin)
app.put('/api/coupons/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;

        // Convert code to uppercase if being updated
        if (updates.code) {
            updates.code = updates.code.toUpperCase();
        }

        const coupon = await Coupon.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
        if (!coupon) {
            return res.status(404).json({ message: 'Coupon not found' });
        }

        // Emit Socket Event
        if (io) io.emit('coupons-updated');

        res.json(coupon);
    } catch (err) {
        if (err.code === 11000) {
            return res.status(400).json({ error: 'Coupon code already exists' });
        }
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/coupons/:id - Delete coupon (Admin)
app.delete('/api/coupons/:id', async (req, res) => {
    try {
        const { id } = req.params;
        console.log(`[Coupon Delete] Request to delete coupon with ID: ${id}`);

        if (!mongoose.Types.ObjectId.isValid(id)) {
            console.log(`[Coupon Delete] Invalid ID format: ${id}`);
            return res.status(400).json({ error: 'Invalid Coupon ID format' });
        }

        const coupon = await Coupon.findByIdAndDelete(id);
        if (!coupon) {
            console.log(`[Coupon Delete] Coupon not found: ${id}`);
            return res.status(404).json({ error: 'Coupon not found' });
        }

        // Emit Socket Event
        if (io) io.emit('coupons-updated');

        console.log(`[Coupon Delete] Successfully deleted coupon: ${coupon.code}`);
        res.json({ message: 'Coupon deleted successfully' });
    } catch (err) {
        console.error(`[Coupon Delete Error]`, err);
        res.status(500).json({ error: err.message });
    }
});

// POST /api/coupons/:code/apply - Apply coupon to order (Internal use during order creation)
app.post('/api/coupons/:code/apply', async (req, res) => {
    try {
        const { code } = req.params;
        const { username, orderAmount } = req.body;

        const coupon = await Coupon.findOne({ code: code.toUpperCase() });

        if (!coupon) {
            return res.status(404).json({ message: 'Invalid coupon code' });
        }

        // Validate coupon
        const validityCheck = coupon.isValid();
        if (!validityCheck.valid) {
            return res.status(400).json({ message: validityCheck.reason });
        }

        // Check per-user limit
        const user = await User.findOne({ username });
        if (user && user.usedCoupons) {
            const usageCount = user.usedCoupons.filter(c => c === code.toUpperCase()).length;
            if (usageCount >= coupon.perUserLimit) {
                return res.status(400).json({ message: 'You have already used this coupon' });
            }
        }

        // Calculate discount
        const discountResult = coupon.calculateDiscount(orderAmount);
        if (discountResult.error) {
            return res.status(400).json({ message: discountResult.error });
        }

        // Increment usage count
        coupon.usageCount += 1;
        await coupon.save();

        // Add to user's used coupons
        if (user) {
            if (!user.usedCoupons) {
                user.usedCoupons = [];
            }
            user.usedCoupons.push(code.toUpperCase());
            await user.save();
        }

        res.json({
            success: true,
            discount: discountResult.discount,
            finalAmount: discountResult.finalAmount,
            coupon: {
                code: coupon.code,
                description: coupon.description
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==================== END COUPON ROUTES ====================


// POST /api/notifications/send - Send Direct Message (Admin)
app.post('/api/notifications/send', async (req, res) => {
    try {
        const { title, body, targetGroup, targetUserId } = req.body;
        console.log(`[Notification] Sending '${title}' to group: ${targetGroup}`);

        let query = {};

        // Target Logic
        if (targetGroup === 'active') {
            // Users with orders in last 30 days
            const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
            const recentOrders = await Order.find({ createdAt: { $gte: thirtyDaysAgo } }).distinct('userName');
            query = { username: { $in: recentOrders } };
        } else if (targetGroup === 'inactive') {
            // Users with NO orders in last 30 days
            const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
            const recentOrders = await Order.find({ createdAt: { $gte: thirtyDaysAgo } }).distinct('userName');
            query = { username: { $nin: recentOrders } };
        } else if (targetGroup === 'specific' && targetUserId) {
            query = { _id: targetUserId };
        }
        // 'all' is default empty query {}

        const users = await User.find(query);

        // Collect tokens (only users who kept push.offers enabled)
        let tokens = [];
        users.forEach(u => {
            if (u.notificationPreferences?.push?.offers === false) return;
            if (u.fcmTokens && u.fcmTokens.length > 0) tokens.push(...u.fcmTokens);
            if (u.fcmToken) tokens.push(u.fcmToken);
        });

        // Remove duplicates and invalid
        tokens = [...new Set(tokens)].filter(t => t && t.length > 10);

        if (tokens.length === 0) {
            return res.json({ success: false, message: 'No accessible devices found for this target group.' });
        }

        // Send via FCM
        const message = {
            tokens: tokens,
            notification: {
                title: title,
                body: body
            },
            data: {
                type: 'admin_broadcast',
                timestamp: new Date().toISOString()
            }
        };

        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`[Notification] Sent to ${response.successCount} devices.`);

        res.json({
            success: true,
            sentCount: response.successCount,
            failureCount: response.failureCount,
            targetCount: users.length
        });

    } catch (err) {
        console.error("[Notification Error]", err);
        res.status(500).json({ error: err.message });
    }
});

// Review Routes

// Helper: recalculate & persist average rating for a product in Menu
const recalculateFoodRating = async ({ foodId, foodName }) => {
    const cleanName = String(foodName || '').trim();
    const numericId = Number(foodId);
    const clauses = [];

    if (cleanName) {
        const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        clauses.push({ foodName: new RegExp(`^${escaped}$`, 'i') });
    }
    if (Number.isFinite(numericId) && numericId > 0 && numericId !== 999) {
        clauses.push({ foodId: numericId });
    }
    if (clauses.length === 0) return { averageRating: 0, reviewCount: 0 };

    const matchingReviews = await Review.find({ $or: clauses }, 'rating').lean();
    const reviewCount = matchingReviews.length;
    const averageRating = reviewCount > 0
        ? Math.round((matchingReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviewCount) * 10) / 10
        : 0;

    if (cleanName) {
        const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        await Menu.updateMany(
            { name: new RegExp(`^${escaped}$`, 'i') },
            { $set: { averageRating, reviewCount } }
        );
    }

    return { averageRating, reviewCount };
};

// GET /api/reviews/summary -> Get average ratings for all food items (keyed by foodId & foodName)
app.get('/api/reviews/summary', async (req, res) => {
    try {
        res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
        const allReviews = await Review.find({}, 'foodId foodName rating').lean();

        const summaryMap = {};
        allReviews.forEach(r => {
            const nameKey = String(r.foodName || '').trim().toLowerCase();
            const fid = Number(r.foodId || 0);
            const hasValidId = Number.isFinite(fid) && fid > 0 && fid !== 999;
            const groupKey = nameKey ? `name:${nameKey}` : (hasValidId ? `id:${fid}` : `id:${r.foodId}`);

            if (!summaryMap[groupKey]) {
                summaryMap[groupKey] = {
                    _id: hasValidId ? fid : (nameKey || String(r.foodId || '')),
                    foodName: String(r.foodName || '').trim(),
                    total: 0,
                    count: 0
                };
            }
            summaryMap[groupKey].total += Number(r.rating || 0);
            summaryMap[groupKey].count += 1;
        });

        const summary = Object.values(summaryMap).map(entry => ({
            _id: entry._id,
            foodName: entry.foodName,
            averageRating: entry.count > 0 ? Math.round((entry.total / entry.count) * 10) / 10 : 0,
            count: entry.count
        }));

        res.json(summary);
    } catch (err) {
        console.error("[Review Summary Error]", err);
        res.status(500).json({ error: err.message });
    }
});

// GET /api/reviews/user/:username -> Get all reviews submitted by a specific user
app.get('/api/reviews/user/:username', async (req, res) => {
    try {
        const userName = decodeURIComponent(req.params.username || '').trim();
        if (!userName) return res.json([]);
        const reviews = await Review.find({ userName }).sort({ updatedAt: -1, createdAt: -1 }).lean();
        res.json(reviews);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/reviews/:foodId -> Supports numeric foodId, MongoDB Menu _id, and ?name= query
app.get('/api/reviews/:foodId', async (req, res) => {
    try {
        const rawKey = String(req.params.foodId || '').trim();
        const queryName = String(req.query.name || '').trim();
        const clauses = [];

        if (/^\d+$/.test(rawKey)) {
            clauses.push({ foodId: Number(rawKey) });
        } else if (mongoose.Types.ObjectId.isValid(rawKey)) {
            const menuDoc = await Menu.findById(rawKey, 'name').lean();
            if (menuDoc?.name) {
                const escaped = menuDoc.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                clauses.push({ foodName: new RegExp(`^${escaped}$`, 'i') });
            }
        }

        if (queryName) {
            const escaped = queryName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            clauses.push({ foodName: new RegExp(`^${escaped}$`, 'i') });
        }

        if (clauses.length === 0) return res.json([]);
        const limitVal = Number(req.query.limit);
        let query = Review.find({ $or: clauses }).sort({ rating: -1, updatedAt: -1, createdAt: -1 });
        if (Number.isFinite(limitVal) && limitVal > 0) {
            query = query.limit(Math.min(limitVal, 50));
        }
        const reviews = await query.lean();
        res.json(reviews);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/reviews -> Create or update a user's rating for an order item, then recalculate average
app.post('/api/reviews', async (req, res) => {
    try {
        const { foodId, foodName, orderId, userName, rating, comment } = req.body;
        const cleanUser = String(userName || '').trim();
        const cleanName = String(foodName || '').trim();
        const cleanOrderId = String(orderId || '').trim();
        const parsedRating = Math.round(Number(rating));
        const numericId = Number(foodId);
        const safeFoodId = Number.isFinite(numericId) && numericId > 0 ? numericId : 0;

        if (!cleanUser) {
            return res.status(400).json({ message: 'User name is required to submit a rating.' });
        }
        if (!Number.isFinite(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            return res.status(400).json({ message: 'Rating must be between 1 and 5.' });
        }
        if (!cleanName && safeFoodId === 0) {
            return res.status(400).json({ message: 'Food item information is required.' });
        }

        // Upsert so a user updating their rating on the same order item replaces the old score cleanly
        const matchQuery = cleanOrderId
            ? {
                userName: cleanUser,
                orderId: cleanOrderId,
                ...(cleanName
                    ? { foodName: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
                    : { foodId: safeFoodId })
            }
            : null;

        let savedReview;
        if (matchQuery) {
            savedReview = await Review.findOneAndUpdate(
                matchQuery,
                {
                    $set: {
                        foodId: safeFoodId,
                        foodName: cleanName,
                        orderId: cleanOrderId,
                        userName: cleanUser,
                        rating: parsedRating,
                        comment: String(comment || '').trim() || 'Verified Purchase Review',
                        isVerifiedPurchase: true,
                        updatedAt: new Date()
                    },
                    $setOnInsert: {
                        createdAt: new Date()
                    }
                },
                { new: true, upsert: true }
            );
        } else {
            const newReview = new Review({
                foodId: safeFoodId,
                foodName: cleanName,
                orderId: '',
                userName: cleanUser,
                rating: parsedRating,
                comment: String(comment || '').trim() || 'Verified Purchase Review',
                isVerifiedPurchase: true
            });
            savedReview = await newReview.save();
        }

        const stats = await recalculateFoodRating({ foodId: safeFoodId, foodName: cleanName });

        res.status(201).json({
            ...savedReview.toObject(),
            averageRating: stats.averageRating,
            reviewCount: stats.reviewCount
        });
    } catch (err) {
        console.error('[Review Save Error]', err);
        res.status(500).json({ error: err.message });
    }
});

// Auth Routes
// GET /api/users -> Fetch all users (Admin only)
app.get('/api/users', requireAuth, requireAdmin, async (req, res) => {
    try {
        const users = await User.find().select('-password -resetPasswordOTP -resetPasswordExpires');
        res.json(users);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/analytics/dashboard -> Real Admin Analytics from MongoDB
app.get('/api/analytics/dashboard', async (req, res) => {
    try {
        const now = new Date();
        const today = new Date(now);
        today.setHours(0, 0, 0, 0);

        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

        // Optional custom date range (?from=YYYY-MM-DD&to=YYYY-MM-DD)
        const rawFrom = String(req.query?.from || '').trim();
        const rawTo = String(req.query?.to || '').trim();
        let rangeStart = null;
        let rangeEnd = null;
        if (rawFrom) {
            const d = new Date(`${rawFrom}T00:00:00.000`);
            if (!Number.isNaN(d.getTime())) rangeStart = d;
        }
        if (rawTo) {
            const d = new Date(`${rawTo}T23:59:59.999`);
            if (!Number.isNaN(d.getTime())) rangeEnd = d;
        }
        if (rangeStart && !rangeEnd) {
            rangeEnd = new Date(now);
            rangeEnd.setHours(23, 59, 59, 999);
        }
        if (!rangeStart && rangeEnd) {
            rangeStart = new Date(rangeEnd);
            rangeStart.setDate(rangeStart.getDate() - 29);
            rangeStart.setHours(0, 0, 0, 0);
        }
        if (rangeStart && rangeEnd && rangeStart > rangeEnd) {
            const tmp = rangeStart;
            rangeStart = new Date(rangeEnd);
            rangeStart.setHours(0, 0, 0, 0);
            rangeEnd = new Date(tmp);
            rangeEnd.setHours(23, 59, 59, 999);
        }

        const rangeActive = Boolean(rangeStart && rangeEnd);
        const orderMatch = rangeActive
            ? { createdAt: { $gte: rangeStart, $lte: rangeEnd } }
            : {};

        // Daily Metrics
        const dailyOrders = await Order.countDocuments({ createdAt: { $gte: today } });
        const dailyRevenueAgg = await Order.aggregate([
            { $match: { createdAt: { $gte: today }, status: { $ne: 'Cancelled' } } },
            { $group: { _id: null, total: { $sum: '$totalAmount' } } }
        ]);
        const dailyRevenue = dailyRevenueAgg.length > 0 ? dailyRevenueAgg[0].total : 0;

        // Monthly Metrics
        const monthlyOrders = await Order.countDocuments({ createdAt: { $gte: startOfMonth } });
        const monthlyRevenueAgg = await Order.aggregate([
            { $match: { createdAt: { $gte: startOfMonth }, status: { $ne: 'Cancelled' } } },
            { $group: { _id: null, total: { $sum: '$totalAmount' } } }
        ]);
        const monthlyRevenue = monthlyRevenueAgg.length > 0 ? monthlyRevenueAgg[0].total : 0;

        // Scoped Totals & Status Counts (custom range if provided, else all-time)
        const totalOrders = await Order.countDocuments(orderMatch);
        const pendingOrders = await Order.countDocuments({ ...orderMatch, status: 'Pending' });
        const deliveredOrders = await Order.countDocuments({ ...orderMatch, status: 'Delivered' });
        const cancelledOrders = await Order.countDocuments({ ...orderMatch, status: 'Cancelled' });
        const totalRevenueAgg = await Order.aggregate([
            { $match: { ...orderMatch, status: { $ne: 'Cancelled' } } },
            { $group: { _id: null, total: { $sum: '$totalAmount' } } }
        ]);
        const totalRevenue = totalRevenueAgg.length > 0 ? totalRevenueAgg[0].total : 0;

        // User Metrics
        const totalUsers = await User.countDocuments();
        const newUsersThisMonth = await User.countDocuments(
            rangeActive ? { createdAt: { $gte: rangeStart, $lte: rangeEnd } } : { createdAt: { $gte: startOfMonth } }
        );
        const monthlyUniqueOrderUsers = await Order.distinct(
            'userName',
            rangeActive ? { createdAt: { $gte: rangeStart, $lte: rangeEnd } } : { createdAt: { $gte: startOfMonth } }
        );
        const monthlyUniqueUsers = monthlyUniqueOrderUsers.length;

        // Popular Items (scoped to custom date range if active)
        const popularItemsPipeline = [];
        if (rangeActive) popularItemsPipeline.push({ $match: orderMatch });
        popularItemsPipeline.push(
            { $unwind: '$items' },
            { $group: { _id: '$items.name', count: { $sum: '$items.quantity' } } },
            { $sort: { count: -1 } },
            { $limit: 5 }
        );
        const popularItemsRaw = await Order.aggregate(popularItemsPipeline);
        const popularItems = popularItemsRaw.map(item => ({
            _id: item._id,
            name: item._id,
            count: item.count
        }));

        // Order Status Breakdown for Pie Chart
        const statusPipeline = [];
        if (rangeActive) statusPipeline.push({ $match: orderMatch });
        statusPipeline.push(
            { $group: { _id: '$status', value: { $sum: 1 } } },
            { $sort: { value: -1 } }
        );
        const statusAgg = await Order.aggregate(statusPipeline);
        const orderStatusBreakdown = statusAgg.map(s => ({
            name: s._id || 'Unknown',
            value: s.value
        }));

        // Revenue & Orders Trend (custom range up to 60 days, or default last 7 days)
        const trendStart = rangeActive ? new Date(rangeStart) : new Date(today);
        if (!rangeActive) trendStart.setDate(trendStart.getDate() - 6);
        const trendEnd = rangeActive ? new Date(rangeEnd) : new Date(today);
        trendEnd.setHours(23, 59, 59, 999);

        const dailyTrendAgg = await Order.aggregate([
            { $match: { createdAt: { $gte: trendStart, $lte: trendEnd } } },
            {
                $group: {
                    _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                    orders: { $sum: 1 },
                    revenue: {
                        $sum: {
                            $cond: [{ $ne: ['$status', 'Cancelled'] }, '$totalAmount', 0]
                        }
                    }
                }
            }
        ]);
        const trendMap = new Map(dailyTrendAgg.map(d => [d._id, d]));
        const revenueTrend = [];
        const dayMs = 24 * 60 * 60 * 1000;
        const totalDays = Math.min(60, Math.max(1, Math.round((trendEnd.getTime() - trendStart.getTime()) / dayMs) + 1));
        for (let i = 0; i < totalDays; i++) {
            const d = new Date(trendStart);
            d.setHours(0, 0, 0, 0);
            d.setDate(d.getDate() + i);
            if (d > trendEnd) break;
            const key = d.toISOString().split('T')[0];
            const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
            const entry = trendMap.get(key);
            revenueTrend.push({
                date: label,
                orders: entry ? entry.orders : 0,
                revenue: entry ? Math.round(entry.revenue) : 0
            });
        }

        res.json({
            dailyOrders,
            dailyRevenue: Math.round(dailyRevenue),
            monthlyOrders,
            monthlyRevenue: Math.round(monthlyRevenue),
            totalOrders,
            totalRevenue: Math.round(totalRevenue),
            rangeActive,
            rangeFrom: rangeActive ? trendStart.toISOString().split('T')[0] : null,
            rangeTo: rangeActive ? trendEnd.toISOString().split('T')[0] : null,
            rangeOrders: totalOrders,
            rangeRevenue: Math.round(totalRevenue),
            pendingOrders,
            deliveredOrders,
            cancelledOrders,
            totalUsers,
            newUsersThisMonth,
            monthlyUniqueUsers,
            popularItems,
            orderStatusBreakdown,
            revenueTrend
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/users/redeem-xp - Redeem XP for Wallet Balance (min 30 XP; 10 XP = ₹1)
app.post('/api/users/redeem-xp', requireAuth, async (req, res) => {
    try {
        const { username, xpAmount } = req.body;
        if (!isSelfOrAdmin(req, username)) {
            return res.status(403).json({ message: 'Forbidden: you can only redeem XP from your own account.' });
        }
        const parsedXp = Math.floor(Number(xpAmount));

        if (!Number.isFinite(parsedXp) || parsedXp < 30) {
            return res.status(400).json({ message: 'Minimum 30 XP is required to convert into wallet money.' });
        }

        const user = await User.findOne({ username });

        if (!user) return res.status(404).json({ message: 'User not found' });
        if ((user.xp || 0) < parsedXp) return res.status(400).json({ message: 'Insufficient XP balance.' });

        // Rate: 10 XP = ₹1 (only redeem multiples of 10 so no XP is wasted)
        const xpToDeduct = Math.floor(parsedXp / 10) * 10;
        const redeemAmount = xpToDeduct / 10;
        if (xpToDeduct < 30 || redeemAmount < 3) {
            return res.status(400).json({ message: 'Minimum 30 XP is required to redeem ₹3.' });
        }

        user.xp -= xpToDeduct;
        user.walletBalance = (user.walletBalance || 0) + redeemAmount;

        const now = new Date();
        user.transactions.push({
            type: 'Credit',
            amount: redeemAmount,
            category: 'wallet',
            description: `Converted ${xpToDeduct} XP to Wallet`,
            date: now
        });

        user.xpHistory.push({
            type: 'Redeemed',
            xp: xpToDeduct,
            description: `Converted ${xpToDeduct} XP into ₹${redeemAmount} wallet cash`,
            rupeeValue: redeemAmount,
            date: now
        });

        // Recalculate Rank
        user.rank = calculateRank(user.xp);

        await user.save();
        res.json({
            success: true,
            newBalance: user.walletBalance,
            newXp: user.xp,
            newRank: user.rank,
            redeemedXp: xpToDeduct,
            creditedAmount: redeemAmount,
            transactions: user.transactions,
            xpHistory: user.xpHistory,
            message: `Converted ${xpToDeduct} XP into ₹${redeemAmount} added to your wallet!`
        });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Helper: Sync user to Firebase Authentication (non-fatal if Admin SDK isn't configured)
const syncUserToFirebaseAuth = async ({ email, password, username, phone }) => {
    if (!admin.apps.length || !email) return null;
    const cleanEmail = email.trim().toLowerCase();

    try {
        // Check if already exists in Firebase Auth
        const existing = await admin.auth().getUserByEmail(cleanEmail);
        return existing.uid;
    } catch (err) {
        if (err.code !== 'auth/user-not-found') {
            console.warn('[Firebase Auth] Lookup warning:', err.code || err.message);
        }
    }

    const payload = {
        email: cleanEmail,
        displayName: username || cleanEmail.split('@')[0],
        ...(password ? { password } : {})
    };

    try {
        const created = await admin.auth().createUser(payload);
        console.log(`✅ [Firebase Auth] Created user: ${cleanEmail} (${created.uid})`);
        return created.uid;
    } catch (err) {
        console.warn('[Firebase Auth] Create user failed:', err.code || err.message);
        return null;
    }
};

// POST /api/auth/signup
app.post('/api/auth/signup', async (req, res) => {
    try {
        const rawUsername = req.body.username || '';
        const rawEmail = req.body.email || '';
        const rawPhone = req.body.phone || '';
        const { password, referralCode, firebaseUid: clientFirebaseUid } = req.body;

        const username = rawUsername.trim();
        const email = rawEmail.trim().toLowerCase();
        const phone = rawPhone.trim();

        console.log(`[Signup Attempt] User: ${username}, Email: ${email}, Phone: ${phone}`);

        // Check if user exists (by username, email, or phone if provided)
        const lookup = [{ username }, { email }];
        if (phone) lookup.push({ phone });
        const existingUser = await User.findOne({ $or: lookup });

        if (existingUser) {
            let field = 'User';
            if (existingUser.username === username) field = 'Username';
            else if (existingUser.email === email) field = 'Email';
            else if (phone && existingUser.phone === phone) field = 'Phone number';
            return res.status(400).json({ message: `${field} already registered` });
        }

        // Generate unique referral code for new user
        const myReferralCode = (username.substring(0, 3).toUpperCase() + Math.floor(100 + Math.random() * 900)).replace(/\s/g, '');

        let referredBy = null;
        if (referralCode) {
            const referrer = await User.findOne({ referralCode: referralCode });
            if (referrer) {
                referredBy = referrer.username;
            }
        }

        // Ensure user is linked/created in Firebase Authentication
        let firebaseUid = clientFirebaseUid || null;
        if (!firebaseUid) {
            firebaseUid = await syncUserToFirebaseAuth({ email, password, username, phone });
        }

        const newUser = new User({
            username,
            email,
            password, // Will be hashed by mongoose middleware
            ...(phone ? { phone } : {}),
            firebaseUid,
            referralCode: myReferralCode,
            referredBy: referredBy
        });

        await newUser.save();
        res.status(201).json({
            success: true,
            message: 'User registered successfully',
            firebaseSynced: Boolean(firebaseUid)
        });
    } catch (err) {
        if (err.code === 11000) {
            const key = Object.keys(err.keyPattern || {})[0] || 'Account';
            const label = key.charAt(0).toUpperCase() + key.slice(1);
            return res.status(400).json({ message: `${label} is already registered.` });
        }
        res.status(500).json({ message: err.message || 'Signup failed', error: err.message });
    }
});

// POST /api/admin/sync-firebase-users -> Backfill existing MongoDB users into Firebase Auth
app.post('/api/admin/sync-firebase-users', async (req, res) => {
    try {
        if (!admin.apps.length) {
            return res.status(400).json({
                success: false,
                message: 'Firebase Admin SDK is not initialized. Add FIREBASE_SERVICE_ACCOUNT_BASE64 or server/serviceAccountKey.json first.'
            });
        }

        const users = await User.find({ email: { $exists: true, $ne: '' } });
        let synced = 0;
        let alreadyLinked = 0;
        let failed = 0;

        for (const u of users) {
            if (u.firebaseUid) {
                alreadyLinked++;
                continue;
            }
            const uid = await syncUserToFirebaseAuth({
                email: u.email,
                username: u.username,
                phone: u.phone
            });
            if (uid) {
                u.firebaseUid = uid;
                await u.save();
                synced++;
            } else {
                failed++;
            }
        }

        res.json({ success: true, total: users.length, synced, alreadyLinked, failed });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
    try {
        const { identifier, email, phone, password, username } = req.body;
        const loginValue = (identifier || phone || email || username || '').trim();
        const lowerValue = loginValue.toLowerCase();

        // Find user by email, phone, or username
        const user = await User.findOne({
            $or: [
                { email: lowerValue },
                { phone: loginValue },
                { username: loginValue }
            ]
        });

        if (!user) {
            return res.status(400).json({ message: 'User not found' });
        }

        // Check if blocked
        if (user.isBlocked) {
            return res.status(403).json({ message: 'Your account has been suspended. Contact support.' });
        }

        // Check password using bcrypt method
        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        const authToken = createAuthToken(user);
        res.json({ success: true, user, authToken });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/auth/google -> Sign in / Sign up with Google (Firebase Auth)
app.post('/api/auth/google', async (req, res) => {
    try {
        const crypto = require('crypto');
        let { idToken, email, displayName, firebaseUid } = req.body;

        // Verify Firebase ID token when Firebase Admin SDK is initialized
        if (admin.apps.length && idToken) {
            try {
                const decoded = await admin.auth().verifyIdToken(idToken);
                firebaseUid = decoded.uid;
                email = decoded.email || email;
                displayName = decoded.name || displayName;
            } catch (verifyErr) {
                console.error('[Google Auth] Token verification failed:', verifyErr.message);
                return res.status(401).json({ success: false, message: 'Invalid Google authentication token' });
            }
        } else if (admin.apps.length && !idToken) {
            return res.status(400).json({ success: false, message: 'Missing Google authentication token' });
        }

        const cleanEmail = (email || '').trim().toLowerCase();
        if (!cleanEmail) {
            return res.status(400).json({ success: false, message: 'Google account email is required' });
        }

        // Find existing user by firebaseUid or email
        const query = firebaseUid
            ? { $or: [{ firebaseUid }, { email: cleanEmail }] }
            : { email: cleanEmail };
        let user = await User.findOne(query);

        if (user) {
            if (user.isBlocked) {
                return res.status(403).json({ success: false, message: 'Your account has been suspended. Contact support.' });
            }
            if (firebaseUid && !user.firebaseUid) {
                user.firebaseUid = firebaseUid;
                await user.save();
            }
            const authToken = createAuthToken(user);
            return res.json({ success: true, user, authToken, isNewUser: false });
        }

        // Create a unique username from displayName or email prefix
        const baseName = ((displayName || cleanEmail.split('@')[0])
            .replace(/[^a-zA-Z0-9_ ]/g, '')
            .trim() || 'user')
            .slice(0, 20);
        let username = baseName;
        let existingWithName = await User.findOne({ username });
        let attempts = 0;
        while (existingWithName && attempts < 10) {
            username = `${baseName}${Math.floor(100 + Math.random() * 900)}`;
            existingWithName = await User.findOne({ username });
            attempts++;
        }
        if (existingWithName) {
            username = `${baseName}${Date.now().toString().slice(-5)}`;
        }

        const myReferralCode = (username.substring(0, 3).toUpperCase().padEnd(3, 'X') + Math.floor(100 + Math.random() * 900)).replace(/\s/g, '');
        const randomPassword = crypto.randomBytes(24).toString('hex');

        const newUser = new User({
            username,
            email: cleanEmail,
            password: randomPassword,
            ...(firebaseUid ? { firebaseUid } : {}),
            referralCode: myReferralCode
        });

        await newUser.save();
        const authToken = createAuthToken(newUser);
        return res.status(201).json({ success: true, user: newUser, authToken, isNewUser: true });
    } catch (err) {
        console.error('[Google Auth] Error:', err);
        if (err.code === 11000) {
            const key = Object.keys(err.keyPattern || {})[0] || 'Account';
            if (key === 'phone') {
                return res.status(500).json({
                    success: false,
                    message: 'Account setup hit a phone index conflict. Please try again in a moment.'
                });
            }
            const label = key.charAt(0).toUpperCase() + key.slice(1);
            return res.status(400).json({
                success: false,
                message: `${label} is already registered. Please login instead.`
            });
        }
        res.status(500).json({ success: false, message: err.message || 'Google sign-in failed' });
    }
});

// POST /api/auth/forgot-password -> Send OTP to Email
app.post('/api/auth/forgot-password', async (req, res) => {
    try {
        const cleanEmail = (req.body.email || '').trim().toLowerCase();
        if (!cleanEmail) {
            return res.status(400).json({ message: 'Please provide your registered email address' });
        }

        const user = await User.findOne({ email: cleanEmail });

        if (!user) {
            return res.status(404).json({ message: 'User with this email does not exist' });
        }

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        user.resetPasswordOTP = otp;
        user.resetPasswordExpires = Date.now() + 600000; // 10 minutes
        await user.save();

        const method = await sendOtpEmail({
            to: user.email,
            username: user.username,
            otp
        });

        if (method === 'simulated') {
            return res.json({
                success: true,
                message: 'OTP generated (Simulation Mode: configure BREVO_API_KEY, RESEND_API_KEY, or EMAIL_USER/EMAIL_PASS)'
            });
        }

        res.json({ success: true, message: 'OTP sent to your registered email' });

    } catch (err) {
        console.error('Forgot Password Error:', err.message);
        const isTimeout = /timeout|ETIMEDOUT|ECONNREFUSED|ENETUNREACH/i.test(err.message);
        res.status(500).json({
            message: isTimeout
                ? 'Email server timed out. Render Free Tier blocks SMTP ports — set BREVO_API_KEY or RESEND_API_KEY on Render to send OTP over HTTPS.'
                : 'Failed to send OTP email. Check server email configuration.',
            error: err.message
        });
    }
});

// POST /api/auth/verify-otp
app.post('/api/auth/verify-otp', async (req, res) => {
    try {
        const cleanEmail = (req.body.email || '').trim().toLowerCase();
        const cleanOtp = (req.body.otp || '').trim();
        const user = await User.findOne({
            email: cleanEmail,
            resetPasswordOTP: cleanOtp,
            resetPasswordExpires: { $gt: Date.now() }
        });

        if (!user) {
            return res.status(400).json({ message: 'Invalid or expired OTP' });
        }

        res.json({ success: true, message: 'OTP verified' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/auth/reset-password
app.post('/api/auth/reset-password', async (req, res) => {
    try {
        const cleanEmail = (req.body.email || '').trim().toLowerCase();
        const cleanOtp = (req.body.otp || '').trim();
        const { newPassword } = req.body;

        const user = await User.findOne({
            email: cleanEmail,
            resetPasswordOTP: cleanOtp,
            resetPasswordExpires: { $gt: Date.now() }
        });

        if (!user) {
            return res.status(400).json({ message: 'Invalid or expired OTP session' });
        }

        // Update password and clear OTP
        user.password = newPassword; // Hashing handled by pre-save
        user.resetPasswordOTP = null;
        user.resetPasswordExpires = null;
        await user.save();

        // Sync new password to Firebase Auth if Admin SDK is initialized
        if (admin.apps.length > 0) {
            try {
                let uid = user.firebaseUid;
                if (!uid) {
                    const fbUser = await admin.auth().getUserByEmail(cleanEmail);
                    uid = fbUser.uid;
                    user.firebaseUid = uid;
                    await user.save();
                }
                await admin.auth().updateUser(uid, { password: newPassword });
                console.log(`✅ [Firebase Auth] Updated password for ${cleanEmail}`);
            } catch (fbErr) {
                console.warn('[Firebase Auth] Password sync skipped:', fbErr.code || fbErr.message);
            }
        }

        res.json({ success: true, message: 'Password has been reset successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/users/:username -> Fetch User Details (Authenticated self or Admin only)
app.get('/api/users/:username', requireAuth, async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store');
        const { username } = req.params;
        if (!isSelfOrAdmin(req, username)) {
            return res.status(403).json({ message: 'Forbidden: cannot access another user profile.' });
        }
        const user = await User.findOne({ username });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.json(user.toJSON());
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Notification Preferences Helpers & Routes
const NOTIFICATION_CHANNELS = ['push', 'inApp', 'sms', 'email', 'whatsapp'];
const NOTIFICATION_CATEGORIES = ['orders', 'reminders', 'recommendations', 'offers', 'community', 'feedback'];

const buildDefaultNotifPrefs = () => {
    const defaults = {};
    NOTIFICATION_CHANNELS.forEach((ch) => {
        defaults[ch] = {};
        NOTIFICATION_CATEGORIES.forEach((cat) => {
            defaults[ch][cat] = true;
        });
    });
    return defaults;
};

const mergeNotifPrefs = (existing = {}) => {
    const merged = buildDefaultNotifPrefs();
    NOTIFICATION_CHANNELS.forEach((ch) => {
        if (existing && existing[ch]) {
            NOTIFICATION_CATEGORIES.forEach((cat) => {
                if (typeof existing[ch][cat] === 'boolean') {
                    merged[ch][cat] = existing[ch][cat];
                }
            });
        }
    });
    return merged;
};

// GET /api/users/:username/notification-preferences
app.get('/api/users/:username/notification-preferences', async (req, res) => {
    try {
        const username = decodeURIComponent(req.params.username || '').trim();
        const user = await User.findOne({ username }).select('notificationPreferences fcmTokens fcmToken phone email');
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        const raw = user.notificationPreferences
            ? (typeof user.notificationPreferences.toObject === 'function'
                ? user.notificationPreferences.toObject()
                : user.notificationPreferences)
            : {};
        res.json({
            success: true,
            preferences: mergeNotifPrefs(raw),
            hasPushToken: Boolean((user.fcmTokens && user.fcmTokens.length > 0) || user.fcmToken),
            hasEmail: Boolean(user.email),
            hasPhone: Boolean(user.phone)
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to load notification preferences', error: err.message });
    }
});

// PUT /api/users/:username/notification-preferences
app.put('/api/users/:username/notification-preferences', async (req, res) => {
    try {
        const username = decodeURIComponent(req.params.username || '').trim();
        const incoming = req.body?.preferences || req.body || {};
        const user = await User.findOne({ username });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const currentRaw = user.notificationPreferences
            ? (typeof user.notificationPreferences.toObject === 'function'
                ? user.notificationPreferences.toObject()
                : user.notificationPreferences)
            : {};
        const nextPrefs = mergeNotifPrefs(currentRaw);

        NOTIFICATION_CHANNELS.forEach((ch) => {
            if (incoming[ch] && typeof incoming[ch] === 'object') {
                NOTIFICATION_CATEGORIES.forEach((cat) => {
                    if (typeof incoming[ch][cat] === 'boolean') {
                        nextPrefs[ch][cat] = incoming[ch][cat];
                    }
                });
            }
        });

        user.notificationPreferences = nextPrefs;
        user.markModified('notificationPreferences');
        await user.save();

        res.json({
            success: true,
            message: 'Notification preferences saved',
            preferences: nextPrefs
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to save notification preferences', error: err.message });
    }
});

// POST /api/users/test-notification - Send self-test notification
app.post('/api/users/test-notification', async (req, res) => {
    try {
        const { username } = req.body;
        const user = await User.findOne({ username });

        if (!user) return res.status(404).json({ error: "User not found" });

        // Hybrid Token Collection
        const allTokens = new Set(user.fcmTokens || []);
        if (user.fcmToken) allTokens.add(user.fcmToken);
        const targetTokens = Array.from(allTokens).filter(t => t && t.length > 10);

        if (targetTokens.length === 0) {
            return res.status(400).json({ error: "No FCM Tokens found for this user." });
        }

        console.log(`[Test FCM] Sending to ${targetTokens.length} devices for ${username}`);

        const message = {
            tokens: targetTokens,
            notification: {
                title: "🔔 Test Notification",
                body: "If you see this, your Mobile App is fully connected! 🚀"
            },
            data: {
                type: "test",
                timestamp: new Date().toISOString()
            }
        };

        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`[Test FCM] Success: ${response.successCount}, Failed: ${response.failureCount}`);

        res.json({
            success: true,
            attempted: targetTokens.length,
            sent: response.successCount,
            failed: response.failureCount
        });

    } catch (err) {
        console.error("Test Notification Error:", err);
        res.status(500).json({ error: err.message });
    }
});

// Helper to safely associate FCM token with a user and remove it from others (Shared device fix)
async function associateFcmToken(username, token) {
    if (!token || !username) return;

    // 1. Remove this token from EVERY other user (Clean up shared devices)
    // We search both array and legacy field
    const cleaningResult = await User.updateMany(
        { $or: [{ fcmTokens: token }, { fcmToken: token }] },
        {
            $pull: { fcmTokens: token },
            $set: { fcmToken: '' }
        }
    );

    if (cleaningResult.modifiedCount > 0) {
        console.log(`[FCM] Token detached from ${cleaningResult.modifiedCount} previous accounts.`);
    }

    // 2. Add to the new user (case-insensitive username search for safety)
    const updateResult = await User.findOneAndUpdate(
        { username: { $regex: new RegExp("^" + username + "$", "i") } },
        {
            $addToSet: { fcmTokens: token },
            $set: { fcmToken: token } // Keep legacy field synced
        },
        { new: true }
    );

    if (updateResult) {
        console.log(`[FCM] Token associated with ${updateResult.username}. Current token count: ${updateResult.fcmTokens.length}`);
    } else {
        console.error(`[FCM Error] Could not find user ${username} to associate token.`);
    }
}

// POST /api/users/save-fcm-token -> Save Multi-Device Token
app.post('/api/users/save-fcm-token', async (req, res) => {
    try {
        const { username, token } = req.body;

        if (!token) return res.status(400).json({ message: "Token missing" });
        if (!username) return res.status(400).json({ message: "Username missing" });

        await associateFcmToken(username, token);
        res.json({ success: true });
    } catch (err) {
        console.error("Save token error:", err);
        res.status(500).json({ message: "Failed to save token" });
    }
});

// PUT /api/users/:username -> Update User (Self or Admin only; protects sensitive fields)
app.put('/api/users/:username', requireAuth, async (req, res) => {
    try {
        const { username } = req.params;
        if (!isSelfOrAdmin(req, username)) {
            return res.status(403).json({ message: 'Forbidden: cannot modify another user profile.' });
        }
        const updates = { ...(req.body || {}) };

        // Security: Prevent updating immutable / privileged fields from non-admin callers
        delete updates._id;
        delete updates.__v;
        delete updates.username;
        delete updates.password;
        delete updates.resetPasswordOTP;
        delete updates.resetPasswordExpires;

        if (req.authUser.role !== 'admin') {
            delete updates.role;
            delete updates.isBlocked;
            delete updates.walletBalance;
            delete updates.xp;
            delete updates.credits;
            delete updates.transactions;
            delete updates.xpHistory;
            delete updates.rank;
        }

        // Special handling for FCM Token (Add to array + Cleanup)
        if (updates.fcmToken) {
            await associateFcmToken(username, updates.fcmToken);
            delete updates.fcmToken; // Remove from standard updates
        }

        const user = await User.findOneAndUpdate({ username }, updates, { new: true });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.json(user.toJSON());
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/users/logout -> Remove device's FCM token from current user
app.post('/api/users/logout', async (req, res) => {
    try {
        const { username, token } = req.body;
        if (username && token) {
            await User.findOneAndUpdate(
                { username },
                { $pull: { fcmTokens: token } }
            );
            console.log(`[FCM] Token removed for ${username} on logout.`);
        }
        res.json({ success: true });
    } catch (err) {
        console.error("Logout error:", err);
        res.status(500).json({ error: "Logout partially failed" });
    }
});

// POST /api/users/clear-fcm-tokens -> Emergency Cleanup
app.post('/api/users/clear-fcm-tokens', async (req, res) => {
    try {
        const { username } = req.body;
        await User.findOneAndUpdate(
            { username },
            { $set: { fcmTokens: [], fcmToken: '' } }
        );
        res.json({ success: true, message: "All tokens cleared for " + username });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});



// GET /api/reviews -> Get all reviews (for averages)
app.get('/api/reviews', async (req, res) => {
    try {
        const reviews = await Review.find().limit(500).lean();
        res.json(reviews);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Serve Static Frontend (Production)
const path = require('path');

// Health Check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        mongoConnected: mongoose.connection.readyState === 1,
        socketActive: !!io,
        timestamp: new Date()
    });
});

// Serve React App
app.use(express.static(path.join(__dirname, '../client/dist')));

// API Routes (Orders, Auth, Reviews) are defined above...

// Handle React Routing (Catch-All) - MUST BE LAST
app.get(/(.*)/, (req, res) => {
    const indexPath = path.join(__dirname, '../client/dist/index.html');
    if (require('fs').existsSync(indexPath)) {
        res.sendFile(indexPath);
    } else {
        res.send('API Running. Frontend not built. Run "npm run build" in client.');
    }
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(`[Error] ${err.stack}`);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
});

process.on('uncaughtException', (err) => {
    console.error(`[Uncaught Exception] ${err.stack}`);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error(`[Unhandled Rejection] at: ${promise}, reason: ${reason}`);
});

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`MongoDB URI Configured: ${!!process.env.MONGO_URI} (Check Render Environment Variables)`);
    if (process.env.MONGO_URI) {
        console.log(`MongoDB URI Host: ${process.env.MONGO_URI.split('@')[1] || 'Hidden/Local'}`);
    }
});
