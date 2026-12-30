import React, { createContext, useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import API_BASE_URL from '../config';
import { clearCachedAddresses } from '../services/addressApi';
import { clearUserDeviceCache, writeDeviceCache } from '../utils/deviceCache';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);

    useEffect(() => {
        const storedUser = localStorage.getItem('user');
        if (storedUser) {
            const parsedUser = JSON.parse(storedUser);
            setUser(parsedUser);

            // Fetch latest user data from server to sync wallet/credits
            axios.get(`${API_BASE_URL}/api/users/${parsedUser.username}`)
                .then(res => {
                    const freshUser = res.data;
                    if (freshUser?.authToken) {
                        localStorage.setItem('authToken', freshUser.authToken);
                    }
                    setUser(freshUser);
                    localStorage.setItem('user', JSON.stringify(freshUser));
                    console.log("✅ User data synced with server");
                })
                .catch(err => console.warn("Background user sync failed", err));

            // Sync FCM Token immediately if user is already logged in (keeps token fresh)
            const syncToken = async () => {
                const { requestForToken } = await import('../firebase');
                const token = await requestForToken();
                if (token) {
                    try {
                        // Keep local reference for logout/session
                        localStorage.setItem('fcmToken', token);

                        await axios.post(`${API_BASE_URL}/api/users/save-fcm-token`, {
                            username: parsedUser.username,
                            token
                        });
                        console.log("🔄 FCM Token synced on app load");
                    } catch (err) {
                        console.warn("FCM Sync failed on load", err.message);
                    }
                }
            };
            syncToken();
        }
    }, []);

    const login = async (identifier, password) => {
        try {
            const cleanIdentifier = (identifier || '').trim();
            const res = await axios.post(`${API_BASE_URL}/api/auth/login`, {
                identifier: cleanIdentifier,
                email: cleanIdentifier.toLowerCase(),
                phone: cleanIdentifier,
                password
            });
            if (res.data.success) {
                const loggedInUser = res.data.user;
                if (res.data.authToken) {
                    localStorage.setItem('authToken', res.data.authToken);
                }

                setUser(loggedInUser);
                localStorage.setItem('user', JSON.stringify(loggedInUser));

                // Always try to get a fresh token on login and associate it (Background Sync)
                (async () => {
                    try {
                        const { requestForToken } = await import('../firebase');
                        const freshToken = await requestForToken();
                        if (freshToken) {
                            // 3. Store token temporarily in localStorage
                            localStorage.setItem('fcmToken', freshToken);

                            // 4. Send token to backend via /save-fcm-token API
                            await axios.post(`${API_BASE_URL}/api/users/save-fcm-token`, {
                                username: loggedInUser.username,
                                token: freshToken
                            });
                            console.log("✅ FCM Token re-associated on successful login");
                        }
                    } catch (tokErr) {
                        console.warn("Post-login FCM sync failed", tokErr);
                    }
                })();

                return { success: true, role: loggedInUser.role };
            }
        } catch (err) {
            console.error("Login Error:", err);
            const msg = err.response?.data?.message || err.response?.data?.error || 'Login failed';
            return { success: false, message: msg };
        }
    };

    const loginWithGoogle = async () => {
        try {
            const { signInWithGoogle } = await import('../firebase');
            const googleUser = await signInWithGoogle();

            const res = await axios.post(`${API_BASE_URL}/api/auth/google`, {
                idToken: googleUser.idToken,
                email: googleUser.email,
                displayName: googleUser.displayName,
                firebaseUid: googleUser.firebaseUid
            });

            if (res.data.success) {
                const loggedInUser = res.data.user;
                if (res.data.authToken) {
                    localStorage.setItem('authToken', res.data.authToken);
                }
                setUser(loggedInUser);
                localStorage.setItem('user', JSON.stringify(loggedInUser));

                // Background FCM token sync
                (async () => {
                    try {
                        const { requestForToken } = await import('../firebase');
                        const freshToken = await requestForToken();
                        if (freshToken) {
                            localStorage.setItem('fcmToken', freshToken);
                            await axios.post(`${API_BASE_URL}/api/users/save-fcm-token`, {
                                username: loggedInUser.username,
                                token: freshToken
                            });
                        }
                    } catch (tokErr) {
                        console.warn("Post-Google-login FCM sync failed", tokErr);
                    }
                })();

                return {
                    success: true,
                    role: loggedInUser.role,
                    isNewUser: res.data.isNewUser,
                    user: loggedInUser
                };
            }
            return { success: false, message: res.data.message || 'Google login failed' };
        } catch (err) {
            console.error("Google Login Error:", err);
            const code = err?.code;
            if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
                return { success: false, cancelled: true, message: 'Google sign-in cancelled.' };
            }
            if (code === 'auth/popup-blocked') {
                return { success: false, message: 'Popup was blocked by your browser. Please allow popups and try again.' };
            }
            if (code === 'auth/operation-not-allowed') {
                return { success: false, message: 'Google Sign-In is not enabled in Firebase Console (Authentication → Sign-in method).' };
            }
            if (code === 'auth/unauthorized-domain') {
                return { success: false, message: 'This domain is not authorized for Google Sign-In in Firebase Console.' };
            }
            const msg = err.response?.data?.message || err.response?.data?.error || err.message || 'Google login failed';
            return { success: false, message: msg };
        }
    };

    // New Forgot Password Methods
    const forgotPassword = async (email) => {
        try {
            const cleanEmail = (email || '').trim().toLowerCase();
            const res = await axios.post(
                `${API_BASE_URL}/api/auth/forgot-password`,
                { email: cleanEmail },
                { timeout: 15000 }
            );
            return { success: true, message: res.data.message };
        } catch (err) {
            const isTimeout = err.code === 'ECONNABORTED';
            const msg = isTimeout
                ? 'Request timed out. The email server took too long to respond.'
                : (err.response?.data?.message || 'Failed to send OTP');
            return { success: false, message: msg };
        }
    };

    const verifyOtp = async (email, otp) => {
        try {
            const cleanEmail = (email || '').trim().toLowerCase();
            const res = await axios.post(`${API_BASE_URL}/api/auth/verify-otp`, { email: cleanEmail, otp: (otp || '').trim() });
            return { success: true, message: res.data.message };
        } catch (err) {
            const msg = err.response?.data?.message || 'Invalid OTP';
            return { success: false, message: msg };
        }
    };

    const resetPassword = async (email, otp, newPassword) => {
        try {
            const cleanEmail = (email || '').trim().toLowerCase();
            const res = await axios.post(`${API_BASE_URL}/api/auth/reset-password`, { email: cleanEmail, otp: (otp || '').trim(), newPassword });
            return { success: true, message: res.data.message };
        } catch (err) {
            const msg = err.response?.data?.message || 'Failed to reset password';
            return { success: false, message: msg };
        }
    };

    const signup = async (userData) => {
        try {
            const cleanEmail = (userData.email || '').trim().toLowerCase();
            const cleanUsername = (userData.username || '').trim();
            const cleanPhone = (userData.phone || '').trim();

            // Register in Firebase Authentication so users appear in Firebase Console
            let firebaseUid = null;
            try {
                const { registerUserInFirebase } = await import('../firebase');
                firebaseUid = await registerUserInFirebase(cleanEmail, userData.password, cleanUsername);
            } catch (fbErr) {
                console.warn("Firebase Auth registration skipped:", fbErr.message);
            }

            const payload = {
                ...userData,
                username: cleanUsername,
                email: cleanEmail,
                phone: cleanPhone,
                ...(firebaseUid ? { firebaseUid } : {})
            };

            console.log(`[AuthContext] Sending signup request to: ${API_BASE_URL}/api/auth/signup`);
            await axios.post(`${API_BASE_URL}/api/auth/signup`, payload);
            return { success: true };
        } catch (err) {
            console.error("Signup Error Detail:", {
                message: err.message,
                response: err.response?.data,
                status: err.response?.status
            });
            const msg = err.response?.data?.message || err.response?.data?.error || 'Signup failed';
            return { success: false, message: msg };
        }
    };

    const logout = () => {
        const prevUsername = user?.username;
        const prevToken = localStorage.getItem('fcmToken');

        // 1. Immediately clear local session so UI transitions to Login in < 1 ms (no white screen)
        clearCachedAddresses(user);
        clearUserDeviceCache(user);
        localStorage.removeItem('fcmToken');
        localStorage.removeItem('authToken');
        localStorage.removeItem('user');
        setUser(null);
        toast.success('Logged out successfully!');

        // 2. Notify backend in the background (non-blocking)
        if (prevUsername && prevToken) {
            axios.post(`${API_BASE_URL}/api/users/logout`, {
                username: prevUsername,
                token: prevToken
            }).catch((err) => {
                console.warn("Backend logout notification failed", err.message);
            });
        }
    };

    const updateUser = async (updates) => {
        if (!user) return;

        try {
            // Optimistic update locally
            const updatedLocalUser = { ...user, ...updates };
            setUser(updatedLocalUser);
            localStorage.setItem('user', JSON.stringify(updatedLocalUser));

            // Sync with DB
            await axios.put(`${API_BASE_URL}/api/users/${user.username}`, updates);
        } catch (err) {
            console.error("Failed to update user", err);
            // Optionally revert local state here if strict consistency is needed
        }
    };

    const toggleFavorite = async (foodId) => {
        if (!user) {
            return { success: false, message: "Please login to add favorites" };
        }
        const idStr = String(foodId ?? '').trim();
        if (!idStr || idStr === 'undefined' || idStr === 'null' || idStr === 'NaN') {
            return { success: false, message: "Invalid item" };
        }

        // 1. Instant optimistic UI + local device cache update (< 1ms)
        const prevFavorites = (Array.isArray(user.favorites) ? user.favorites : []).map(String);
        const alreadyFav = prevFavorites.includes(idStr);
        const nextIsFavorite = !alreadyFav;
        const optimisticFavorites = alreadyFav
            ? prevFavorites.filter(f => f !== idStr)
            : [...prevFavorites, idStr];

        const optimisticUser = { ...user, favorites: optimisticFavorites };
        setUser(optimisticUser);
        localStorage.setItem('user', JSON.stringify(optimisticUser));
        writeDeviceCache('favorites', optimisticUser, optimisticFavorites);

        // 2. Sync to MongoDB in the background (rollback only if request fails)
        axios.post(`${API_BASE_URL}/api/users/favorites/toggle`, {
            username: user.username,
            foodId: idStr
        }).then((res) => {
            if (Array.isArray(res.data)) {
                const synced = res.data.map(String);
                setUser(prev => {
                    if (!prev) return prev;
                    const updated = { ...prev, favorites: synced };
                    localStorage.setItem('user', JSON.stringify(updated));
                    writeDeviceCache('favorites', updated, synced);
                    return updated;
                });
            }
        }).catch((err) => {
            console.error("Failed to sync favorite", err);
            setUser(prev => {
                if (!prev) return prev;
                const reverted = { ...prev, favorites: prevFavorites };
                localStorage.setItem('user', JSON.stringify(reverted));
                writeDeviceCache('favorites', reverted, prevFavorites);
                return reverted;
            });
            toast.error("Could not sync favorite. Please try again.");
        });

        return { success: true, isFavorite: nextIsFavorite };
    };

    const syncLocalUser = useCallback((updates) => {
        setUser(prev => {
            if (!prev) return prev;
            const next = { ...prev, ...updates };
            localStorage.setItem('user', JSON.stringify(next));
            return next;
        });
    }, []);

    const authValue = useMemo(() => ({
        user,
        login,
        loginWithGoogle,
        signup,
        logout,
        updateUser,
        syncLocalUser,
        forgotPassword,
        verifyOtp,
        resetPassword,
        toggleFavorite
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [user, syncLocalUser]);

    return (
        <AuthContext.Provider value={authValue}>
            {children}
        </AuthContext.Provider>
    );
};
