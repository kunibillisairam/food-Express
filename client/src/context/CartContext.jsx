import React, { createContext, useState, useEffect, useContext, useRef, useCallback, useMemo } from 'react';
import { io } from 'socket.io-client';
import API_BASE_URL from '../config';
import { AuthContext } from './AuthContext';
import { toast } from 'react-hot-toast';

export const CartContext = createContext();

// Pricing helper: first-order 50% OFF promo applies to ONLY 1 unit; extra units are full original price
export const getItemLineTotal = (item) => {
    const qty = Number(item.qty || 1);
    const price = Number(item.price || 0);
    const originalPrice = Number(item.originalPrice || price);
    if (item.isFirstOrderPromo && originalPrice > price) {
        return price + Math.max(0, qty - 1) * originalPrice;
    }
    return price * qty;
};

export const CartProvider = ({ children }) => {
    const { user } = useContext(AuthContext);
    const socketRef = useRef(null);
    const isInternalUpdateRef = useRef(false);
    const [cart, setCart] = useState(() => {
        try {
            const storedCart = localStorage.getItem('cart');
            return storedCart ? JSON.parse(storedCart) : [];
        } catch {
            return [];
        }
    });
    const [fleetCode, setFleetCode] = useState(() => localStorage.getItem('fleetCode') || null);
    const [isConnected, setIsConnected] = useState(false);
    const [lastOrder, setLastOrder] = useState(null);
    const [appliedCouponCode, setAppliedCouponCode] = useState('');
    const [appliedCouponDiscount, setAppliedCouponDiscount] = useState(0);

    // Only open a WebSocket connection when a user actively joins a Fleet/Group Cart
    useEffect(() => {
        if (!fleetCode) {
            if (socketRef.current) {
                socketRef.current.close();
                socketRef.current = null;
                setIsConnected(false);
            }
            return;
        }

        const newSocket = io(API_BASE_URL, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionAttempts: 5
        });

        newSocket.on('connect', () => {
            setIsConnected(true);
            newSocket.emit('join-fleet', fleetCode);
        });

        newSocket.on('disconnect', () => {
            setIsConnected(false);
        });

        newSocket.on('cart-updated', ({ cartItems, updatedBy }) => {
            isInternalUpdateRef.current = true;
            setCart(cartItems);
            toast.success(`${updatedBy} updated the Fleet Cargo!`, {
                icon: '🚀',
                style: {
                    background: '#1a1a2e',
                    color: '#fff',
                    border: '1px solid #00f2fe'
                }
            });
        });

        newSocket.on('fleet-announcement', ({ message }) => {
            toast(message, {
                icon: '📡',
                style: {
                    background: '#16213e',
                    color: '#00d2ff'
                }
            });
        });

        socketRef.current = newSocket;

        return () => {
            newSocket.close();
            socketRef.current = null;
            setIsConnected(false);
        };
    }, [fleetCode]);

    // Persist and sync cart (no extra re-render via ref flag)
    useEffect(() => {
        localStorage.setItem('cart', JSON.stringify(cart));

        if (isInternalUpdateRef.current) {
            isInternalUpdateRef.current = false;
            return;
        }

        if (socketRef.current && fleetCode && isConnected) {
            socketRef.current.emit('sync-cart', {
                fleetCode,
                cartItems: cart,
                senderName: user?.username || 'Guest'
            });
        }
    }, [cart, fleetCode, user, isConnected]);

    const joinFleet = useCallback((code) => {
        const cleanCode = code.toUpperCase().trim();
        setFleetCode(cleanCode);
        localStorage.setItem('fleetCode', cleanCode);
        toast.success(`JOINED FLEET: ${cleanCode}`);
    }, []);

    const leaveFleet = useCallback(() => {
        setFleetCode(null);
        localStorage.removeItem('fleetCode');
        toast.error('EXITED FLEET CHANNEL');
    }, []);

    const addToCart = useCallback((item) => {
        setCart((prevCart) => {
            const itemId = item._id || item.id;
            const existing = prevCart.find((i) => (i._id || i.id) === itemId);
            if (existing) {
                return prevCart.map((i) =>
                    (i._id || i.id) === itemId
                        ? {
                            ...i,
                            qty: i.qty + 1,
                            // Preserve promo metadata if newly added with promo offer
                            ...(item.isFirstOrderPromo && !i.isFirstOrderPromo
                                ? {
                                    originalPrice: item.originalPrice,
                                    price: item.price,
                                    isFirstOrderPromo: true,
                                    discountLabel: item.discountLabel
                                }
                                : {})
                        }
                        : i
                );
            }
            return [...prevCart, { ...item, qty: 1 }];
        });
    }, []);

    const applyFirstOrderBurgerPromo = useCallback((targetItemId, originalPrice, discountedPrice) => {
        setCart((prevCart) =>
            prevCart.map((i) =>
                (i._id || i.id) === targetItemId
                    ? {
                        ...i,
                        originalPrice,
                        price: discountedPrice,
                        isFirstOrderPromo: true,
                        discountLabel: '50% OFF (1st burger only)'
                    }
                    : i
            )
        );
    }, []);

    const removeFromCart = useCallback((id) => {
        setCart((prevCart) => {
            const existing = prevCart.find((i) => (i._id || i.id) === id);
            if (!existing) return prevCart;
            if (existing.qty === 1) {
                return prevCart.filter((i) => (i._id || i.id) !== id);
            }
            return prevCart.map((i) =>
                (i._id || i.id) === id ? { ...i, qty: i.qty - 1 } : i
            );
        });
    }, []);

    const clearCart = useCallback(() => {
        setCart([]);
        setAppliedCouponCode('');
        setAppliedCouponDiscount(0);
    }, []);

    const totalAmount = useMemo(
        () => cart.reduce((total, item) => total + getItemLineTotal(item), 0),
        [cart]
    );

    const contextValue = useMemo(() => ({
        cart,
        addToCart,
        removeFromCart,
        clearCart,
        totalAmount,
        lastOrder,
        setLastOrder,
        fleetCode,
        joinFleet,
        leaveFleet,
        appliedCouponCode,
        setAppliedCouponCode,
        appliedCouponDiscount,
        setAppliedCouponDiscount,
        applyFirstOrderBurgerPromo
    }), [cart, addToCart, removeFromCart, clearCart, totalAmount, lastOrder, fleetCode, joinFleet, leaveFleet, appliedCouponCode, appliedCouponDiscount, applyFirstOrderBurgerPromo]);

    return (
        <CartContext.Provider value={contextValue}>
            {children}
        </CartContext.Provider>
    );
};
