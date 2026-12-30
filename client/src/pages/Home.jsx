import React, { useState, useContext, useEffect, useMemo, useCallback, useRef, useDeferredValue } from 'react';
import { CartContext } from '../context/CartContext';
import axios from 'axios';
import API_BASE_URL from '../config';
import { FaStar } from 'react-icons/fa';
import { FiPercent, FiTruck, FiGift, FiCopy, FiCheck, FiClock, FiMapPin, FiRotateCw, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { toast } from 'react-hot-toast';
import { readDeviceCache, writeDeviceCache, readPublicCache, writePublicCache } from '../utils/deviceCache';

const AboutUs = React.lazy(() => import('../components/AboutUs'));
import HolographicCard from '../components/HolographicCard';
import Hero from '../components/Hero';
const AppDownloadSection = React.lazy(() => import('../components/AppDownloadSection'));
import Footer from '../components/Footer';
import { AuthContext } from '../context/AuthContext';
import CampaignBanner from '../components/CampaignBanner';
import SkeletonCard from '../components/SkeletonCard';
import './Home.css';

const FALLBACK_OFFERS = [
    {
        code: 'WELCOME50',
        title: '50% OFF First Order',
        description: 'Flat 50% off on your first burger or meal order',
        tag: 'NEW USER',
        tone: 'orange',
    },
    {
        code: 'FREEDEL',
        title: 'Free Delivery',
        description: 'Free delivery on orders above ₹199',
        tag: 'DELIVERY',
        tone: 'green',
    },
    {
        code: 'SAVE30',
        title: 'Flat 30% OFF',
        description: 'Up to ₹100 off on orders above ₹299',
        tag: 'LIMITED',
        tone: 'charcoal',
    },
];

const POPULAR_RESTAURANTS = [
    {
        id: 'rest-pizza-palace',
        name: 'Pizza Palace',
        cuisine: 'Italian • Wood-Fired Pizza • Pasta',
        rating: 4.6,
        time: '25-35 min',
        distance: '1.8 km away',
        offer: '40% OFF up to ₹80',
        image: '/images/veg_pizza.webp',
        category: 'Pizza',
    },
    {
        id: 'rest-royal-biryani',
        name: 'Royal Biryani House',
        cuisine: 'Hyderabadi • Biryani • Kebabs',
        rating: 4.7,
        time: '30-40 min',
        distance: '2.4 km away',
        offer: 'FREE Delivery',
        image: '/images/chicken_biryani.webp',
        category: 'Biryani',
    },
    {
        id: 'rest-burger-hub',
        name: 'Burger Junction',
        cuisine: 'American • Burgers • Fries',
        rating: 4.5,
        time: '20-30 min',
        distance: '1.2 km away',
        offer: '50% OFF First Order',
        image: '/images/cheese_burger.webp',
        category: 'Burger',
    },
    {
        id: 'rest-wok-express',
        name: 'Wok & Noodle Express',
        cuisine: 'Chinese • Noodles • Fried Rice',
        rating: 4.4,
        time: '25-35 min',
        distance: '2.1 km away',
        offer: 'Flat ₹75 OFF',
        image: '/images/schezwan_noodles.webp',
        category: 'Noodles',
    },
];

const DEFAULT_DELIVERY_TIMES = ['20-30 min', '25-35 min', '30-40 min', '15-25 min'];
const DEFAULT_RATINGS = [4.6, 4.4, 4.7, 4.5, 4.8, 4.3];

const getStableIndex = (key, length) => {
    const str = String(key || 'item');
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) % 10000;
    }
    return Math.abs(hash) % length;
};

const isVegItem = (item) => {
    const text = `${item?.name || ''} ${item?.category || ''}`;
    return /veg|paneer|mushroom|cake|ice cream|spring roll|noodles|rice|pizza/i.test(text) &&
        !/\b(chicken|mutton|egg|kavaabu)\b/i.test(text);
};

const FILTER_OPTIONS = [
    { id: 'all', label: 'All' },
    { id: 'veg', label: 'Pure Veg' },
    { id: 'nonveg', label: 'Non-Veg' },
    { id: 'top-rated', label: 'Rating 4.5+' },
    { id: 'budget', label: 'Under ₹200' },
];

const Home = ({ activeCategory, setCategory, searchTerm, setSearchTerm, setView }) => {
    const { user } = useContext(AuthContext);
    const { addToCart } = useContext(CartContext);
    const [isStandalone, setIsStandalone] = useState(false);
    const [ratings, setRatings] = useState({});
    const [coupons, setCoupons] = useState([]);
    const [copiedCode, setCopiedCode] = useState('');
    const [pastOrderItems, setPastOrderItems] = useState([]);
    const [activeFilters, setActiveFilters] = useState([]);
    const [sortBy, setSortBy] = useState('default');
    const [visibleCount, setVisibleCount] = useState(8);
    const sentinelRef = useRef(null);
    const popularRowRef = useRef(null);

    const scrollPopularRow = (direction) => {
        if (!popularRowRef.current) return;
        const step = Math.max(260, Math.round(popularRowRef.current.clientWidth * 0.72));
        popularRowRef.current.scrollBy({ left: direction * step, behavior: 'smooth' });
    };

    // Dynamic Menu Data (pre-seeded so category pills render immediately with zero CLS)
    const [foodItems, setFoodItems] = useState([]);
    const [derivedCategories, setDerivedCategories] = useState([
        "All", "Biryani", "Burger", "Dessert", "Kavaabu", "Kebab", "Mushroom", "Noodles", "Pizza", "Rice", "Starters"
    ]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Fetch Menu Data
    useEffect(() => {
        const fetchMenu = async () => {
            const cachedMenu = localStorage.getItem("menu");
            if (cachedMenu) {
                try {
                    const parsedMenu = JSON.parse(cachedMenu);
                    if (Array.isArray(parsedMenu) && parsedMenu.length > 0) {
                        setFoodItems(parsedMenu);
                        const uniqueCats = ["All", ...new Set(parsedMenu.map(item => item.category))];
                        setDerivedCategories(uniqueCats);
                        setLoading(false);
                    }
                } catch (e) {
                    console.error("Error parsing cached menu", e);
                }
            }

            const controller = new AbortController();
            try {
                const res = await axios.get(`${API_BASE_URL}/api/menu`, { signal: controller.signal });
                setFoodItems(res.data);
                localStorage.setItem("menu", JSON.stringify(res.data));
                const uniqueCats = ["All", ...new Set(res.data.map(item => item.category))];
                setDerivedCategories(uniqueCats);
                setError(null);
            } catch (err) {
                if (axios.isCancel(err) || err.name === 'CanceledError') return;
                console.error("Failed to fetch menu", err);
                if (!cachedMenu) {
                    setError("Failed to load menu. Please check your connection.");
                }
            } finally {
                setLoading(false);
            }
            return () => controller.abort();
        };
        let cleanup;
        fetchMenu().then((fn) => { cleanup = fn; });
        return () => { if (cleanup) cleanup(); };
    }, []);

    // Fetch ratings summary (instant from device cache, silent refresh from DB)
    useEffect(() => {
        const cachedRatings = readPublicCache('ratings_summary');
        if (cachedRatings && typeof cachedRatings === 'object') {
            setRatings(cachedRatings);
        }

        const controller = new AbortController();
        const fetchRatings = async () => {
            try {
                const res = await axios.get(`${API_BASE_URL}/api/reviews/summary`, { signal: controller.signal });
                const ratingMap = {};
                if (Array.isArray(res.data)) {
                    res.data.forEach(item => {
                        if (item._id !== undefined && item._id !== null && item._id !== '') {
                            ratingMap[item._id] = item.averageRating;
                        }
                        if (item.foodName) {
                            ratingMap[item.foodName.toLowerCase()] = item.averageRating;
                        }
                    });
                }
                setRatings(ratingMap);
                writePublicCache('ratings_summary', ratingMap);
            } catch (err) {
                if (axios.isCancel(err) || err.name === 'CanceledError') return;
                console.error("Failed to fetch ratings", err);
            }
        };
        fetchRatings();

        const handleRatingsUpdated = (e) => {
            const { foodId, foodName, averageRating } = e.detail || {};
            if (!averageRating) return;
            setRatings(prev => {
                const next = { ...prev };
                if (foodId > 0) next[foodId] = averageRating;
                if (foodName) next[String(foodName).trim().toLowerCase()] = averageRating;
                writePublicCache('ratings_summary', next);
                return next;
            });
        };
        window.addEventListener('fe-ratings-updated', handleRatingsUpdated);
        return () => {
            controller.abort();
            window.removeEventListener('fe-ratings-updated', handleRatingsUpdated);
        };
    }, []);

    // Fetch active coupons for Exclusive Offers strip (instant from device cache)
    useEffect(() => {
        const cachedCoupons = readPublicCache('coupons_active');
        if (Array.isArray(cachedCoupons) && cachedCoupons.length > 0) {
            setCoupons(cachedCoupons);
        }
        axios.get(`${API_BASE_URL}/api/coupons/active`)
            .then(res => {
                if (Array.isArray(res.data) && res.data.length > 0) {
                    setCoupons(res.data);
                    writePublicCache('coupons_active', res.data);
                }
            })
            .catch(() => {
                if (!Array.isArray(cachedCoupons)) setCoupons([]);
            });
    }, []);

    // Fetch user's order history for Order Again section (reuses device-cached orders)
    useEffect(() => {
        if (!user?.username) {
            setPastOrderItems([]);
            return;
        }
        const applyOrderItems = (orderList) => {
            if (!Array.isArray(orderList) || orderList.length === 0) {
                setPastOrderItems([]);
                return;
            }
            const seen = new Set();
            const collected = [];
            for (const order of orderList) {
                if (!Array.isArray(order.items)) continue;
                for (const item of order.items) {
                    const key = (item.name || '').toLowerCase();
                    if (!key || seen.has(key)) continue;
                    seen.add(key);
                    collected.push({
                        ...item,
                        id: item.id ?? item._id ?? key,
                        imageUrl: item.imageUrl || item.image || '/images/veg_pizza.png',
                        lastOrderDate: order.createdAt,
                    });
                    if (collected.length >= 8) break;
                }
                if (collected.length >= 8) break;
            }
            setPastOrderItems(collected);
        };

        const cachedOrders = readDeviceCache('orders', user);
        if (Array.isArray(cachedOrders)) {
            applyOrderItems(cachedOrders);
        }

        axios.get(`${API_BASE_URL}/api/orders/user/${user.username}`)
            .then(res => {
                if (!Array.isArray(res.data) || res.data.length === 0) {
                    setPastOrderItems([]);
                    writeDeviceCache('orders', user, []);
                    return;
                }
                writeDeviceCache('orders', user, res.data);
                applyOrderItems(res.data);
            })
            .catch(() => {
                if (!Array.isArray(cachedOrders)) setPastOrderItems([]);
            });
    }, [user?._id, user?.username]);

    useEffect(() => {
        const checkStandalone = () => {
            const standalone = window.matchMedia('(display-mode: standalone)').matches ||
                window.navigator.standalone ||
                document.referrer.includes('android-app://');
            setIsStandalone(standalone);
        };

        checkStandalone();

        const handleInstall = () => {
            setIsStandalone(true);
            localStorage.setItem('pwa_installed', 'true');
        };

        window.addEventListener('appinstalled', handleInstall);
        const mql = window.matchMedia('(display-mode: standalone)');
        const listener = (e) => setIsStandalone(e.matches || localStorage.getItem('pwa_installed') === 'true');
        mql.addEventListener('change', listener);

        return () => {
            window.removeEventListener('appinstalled', handleInstall);
            mql.removeEventListener('change', listener);
        };
    }, []);

    const showHero = activeCategory === 'All' && !searchTerm;
    const showDiscoverySections = activeCategory === 'All' && !searchTerm;
    const showAppSection = !isStandalone && (localStorage.getItem('pwa_installed') !== 'true');

    const getItemRating = useCallback((item) => {
        const nameKey = String(item?.name || '').trim().toLowerCase();
        const apiRating = ratings[item.id] || ratings[item._id] || (nameKey ? ratings[nameKey] : 0) || item.averageRating || 0;
        if (apiRating > 0) return Number(apiRating);
        if (item.rating > 0) return Number(item.rating);
        const stableKey = item.id ?? item._id ?? item.name;
        return DEFAULT_RATINGS[getStableIndex(stableKey, DEFAULT_RATINGS.length)];
    }, [ratings]);

    const getItemTime = useCallback((item) => {
        const stableKey = item.id ?? item._id ?? item.name;
        return item.deliveryTime || item.prepTime || DEFAULT_DELIVERY_TIMES[getStableIndex(stableKey, DEFAULT_DELIVERY_TIMES.length)];
    }, []);

    const getCategoryImage = (cat) => {
        const key = (cat || '').toLowerCase();
        const map = {
            all: '/hero_food.png',
            pizza: '/images/veg_pizza.png',
            burger: '/images/cheese_burger.png',
            biryani: '/images/chicken_biryani.png',
            noodles: '/images/veggie_noodles.png',
            chinese: '/images/schezwan_noodles.png',
            dessert: '/images/chocolate_cake.png',
            desserts: '/images/chocolate_cake.png',
            kebab: '/images/grilled_kebab.png',
            kavaabu: '/images/chicken_kavaabu.png',
            mushroom: '/images/mushroom_masala.png',
            rice: '/images/veg_fried_rice.png',
            starters: '/images/spring_rolls.png',
            healthy: '/images/veg_fried_rice.png',
        };
        if (map[key]) return map[key];
        const match = foodItems.find(item => (item.category || '').toLowerCase() === key && (item.imageUrl || item.image));
        return match ? (match.imageUrl || match.image) : '/images/veg_pizza.png';
    };

    // Today's Bestsellers derived from existing menu data
    const bestsellerItems = useMemo(() => {
        if (!foodItems.length) return [];
        const scored = [...foodItems].sort((a, b) => {
            const aOffer = (a.offer || a.offerTag?.text) ? 1 : 0;
            const bOffer = (b.offer || b.offerTag?.text) ? 1 : 0;
            if (bOffer !== aOffer) return bOffer - aOffer;
            return getItemRating(b) - getItemRating(a);
        });
        return scored.slice(0, 8);
    }, [foodItems, getItemRating]);

    // Offers strip derived from live coupons API with fallback
    const offerCards = useMemo(() => {
        const tones = ['orange', 'green', 'charcoal'];
        if (coupons.length > 0) {
            return coupons.map((c, idx) => ({
                code: c.code,
                title: c.discountType === 'percentage'
                    ? `Flat ${c.discountValue}% OFF`
                    : `Flat ₹${c.discountValue} OFF`,
                description: c.description || `Min order ₹${c.minOrderAmount || 0}${c.maxDiscountAmount ? ` • Max ₹${c.maxDiscountAmount}` : ''}`,
                tag: c.minOrderAmount ? `MIN ₹${c.minOrderAmount}` : 'SPECIAL',
                tone: tones[idx % tones.length],
            }));
        }
        return FALLBACK_OFFERS;
    }, [coupons]);

    const toggleFilter = (filterId) => {
        if (filterId === 'all') {
            setActiveFilters([]);
            return;
        }
        setActiveFilters((prev) => {
            const exists = prev.includes(filterId);
            if (exists) {
                return prev.filter((id) => id !== filterId);
            }
            // veg and nonveg are mutually exclusive; other filters stack freely
            if (filterId === 'veg') return [...prev.filter((id) => id !== 'nonveg'), 'veg'];
            if (filterId === 'nonveg') return [...prev.filter((id) => id !== 'veg'), 'nonveg'];
            return [...prev, filterId];
        });
    };

    const deferredSearchTerm = useDeferredValue(searchTerm);

    // Recommended For You filter + multi-field search + sorting memoized
    const filteredFood = useMemo(() => {
        const normalizedSearch = String(deferredSearchTerm || '').trim().toLowerCase();
        const filtered = foodItems.filter(item => {
            const matchesCategory = activeCategory === 'All' || item.category === activeCategory;
            const haystack = `${item.name || ''} ${item.category || ''} ${item.description || ''}`.toLowerCase();
            const matchesSearch = !normalizedSearch || haystack.includes(normalizedSearch);
            if (!matchesCategory || !matchesSearch) return false;

            if (activeFilters.includes('veg') && !isVegItem(item)) return false;
            if (activeFilters.includes('nonveg') && isVegItem(item)) return false;
            if (activeFilters.includes('top-rated') && getItemRating(item) < 4.5) return false;
            if (activeFilters.includes('budget') && Number(item.price) > 200) return false;
            return true;
        });

        if (sortBy === 'price-asc') {
            return [...filtered].sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
        }
        if (sortBy === 'price-desc') {
            return [...filtered].sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
        }
        if (sortBy === 'rating-desc') {
            return [...filtered].sort((a, b) => getItemRating(b) - getItemRating(a));
        }
        return filtered;
    }, [foodItems, activeCategory, deferredSearchTerm, activeFilters, sortBy, getItemRating]);

    const hasActiveFilters = activeCategory !== 'All' || activeFilters.length > 0 || sortBy !== 'default' || Boolean(String(searchTerm || '').trim());

    const handleResetFilters = () => {
        setCategory('All');
        setActiveFilters([]);
        setSortBy('default');
        setSearchTerm('');
    };

    const handleAdd = useCallback((item) => {
        if (!user) {
            toast('Please login or create an account to add items', { icon: '🔒' });
            setView('login');
            return;
        }
        addToCart(item);
    }, [addToCart, user, setView]);

    const handleQuickAdd = (e, item, isReorder = false) => {
        e.stopPropagation();
        addToCart(item);
        toast.success(
            isReorder ? `${item.name} added to cart again!` : `${item.name} added to cart!`,
            {
                duration: 2000,
                style: { borderRadius: '10px', background: '#333', color: '#fff' },
            }
        );
    };

    const handleCopyOffer = (code) => {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(code);
        }
        setCopiedCode(code);
        toast.success(`Coupon code ${code} copied!`);
        setTimeout(() => setCopiedCode(''), 2000);
    };

    const handleRestaurantClick = (restaurant) => {
        const hasCat = derivedCategories.some(c => c.toLowerCase() === restaurant.category.toLowerCase());
        setCategory(hasCat ? derivedCategories.find(c => c.toLowerCase() === restaurant.category.toLowerCase()) : 'All');
        setSearchTerm('');
        // Wait for React to commit the collapsed category layout, then scroll with sticky header offset
        setTimeout(() => {
            requestAnimationFrame(() => {
                const target = document.getElementById('recommended-section');
                if (target) {
                    const top = target.getBoundingClientRect().top + window.scrollY - 84;
                    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
                } else {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }
            });
        }, 120);
    };

    const renderOfferIcon = (tone) => {
        if (tone === 'green') return <FiTruck />;
        if (tone === 'charcoal') return <FiGift />;
        return <FiPercent />;
    };

    useEffect(() => {
        setVisibleCount(8);
    }, [activeCategory, searchTerm, activeFilters, sortBy]);

    useEffect(() => {
        if (loading || filteredFood.length <= visibleCount) return;

        const observer = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting) {
                setVisibleCount(prev => Math.min(prev + 8, filteredFood.length));
            }
        }, { rootMargin: '200px' });

        const currentSentinel = sentinelRef.current;
        if (currentSentinel) {
            observer.observe(currentSentinel);
        }

        return () => {
            if (currentSentinel) {
                observer.unobserve(currentSentinel);
            }
        };
    }, [loading, filteredFood.length, visibleCount]);

    return (
        <div className="home-page fade-in">
            {showHero && <Hero setView={setView} featuredItems={foodItems} />}

            {/* Campaign Banner */}
            <CampaignBanner />

            <div id="food-explore" className="explore-section">
                <div className="search-container" style={{ display: 'none' }}>
                    <input
                        type="text"
                        placeholder="Search for food (e.g. Burger, Noodles)..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="search-bar"
                    />
                </div>

                {/* Top Categories — Clean Pill Chips matching mockup */}
                <div className="fe-section-header" style={{ marginTop: '4px', marginBottom: '10px', alignItems: 'center' }}>
                    <h2 className="fe-section-title">Top categories</h2>
                    <button
                        type="button"
                        className="fe-section-action"
                        onClick={() => { setCategory('All'); setSearchTerm(''); setActiveFilters([]); }}
                    >
                        See all
                    </button>
                </div>

                <div className="fe-cat-pills" role="tablist" aria-label="Food categories">
                    {derivedCategories.map(cat => (
                        <button
                            key={cat}
                            type="button"
                            role="tab"
                            aria-selected={activeCategory === cat}
                            className={`fe-cat-pill ${activeCategory === cat ? 'active' : ''}`}
                            onClick={() => {
                                setCategory(cat);
                                setSearchTerm('');
                            }}
                        >
                            {cat}
                        </button>
                    ))}
                </div>

                {/* 1. Popular Near You — Single Horizontally Scrollable Row */}
                {showDiscoverySections && bestsellerItems.length > 0 && (
                    <section className="fe-home-section" aria-label="Popular near you">
                        <div className="fe-section-header" style={{ alignItems: 'center' }}>
                            <h2 className="fe-section-title">Popular near you</h2>
                            <div className="fe-section-header-actions">
                                <div className="fe-row-scroll-controls">
                                    <button
                                        type="button"
                                        className="fe-row-scroll-btn"
                                        aria-label="Scroll Popular near you left"
                                        onClick={() => scrollPopularRow(-1)}
                                    >
                                        <FiChevronLeft size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        className="fe-row-scroll-btn"
                                        aria-label="Scroll Popular near you right"
                                        onClick={() => scrollPopularRow(1)}
                                    >
                                        <FiChevronRight size={16} />
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    className="fe-section-action"
                                    onClick={() => {
                                        const el = document.getElementById('recommended-section');
                                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                    }}
                                >
                                    See all
                                </button>
                            </div>
                        </div>

                        <div className="fe-popular-dish-grid" ref={popularRowRef}>
                            {bestsellerItems.slice(0, 8).map((item) => (
                                <article
                                    key={`best-${item.id ?? item._id}`}
                                    className="fe-popular-dish-card"
                                    onClick={() => setView('food-details', item)}
                                >
                                    <div className="fe-popular-dish-photo">
                                        <img
                                            src={item.imageUrl || item.image || '/images/veg_pizza.png'}
                                            alt={item.name}
                                            loading="eager"
                                            decoding="async"
                                            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/images/veg_pizza.png'; }}
                                        />
                                    </div>
                                    <h3 className="fe-popular-dish-name">{item.name}</h3>
                                    <div className="fe-popular-dish-foot">
                                        <span className="fe-popular-dish-price">₹{item.price}</span>
                                        <button
                                            type="button"
                                            className="fe-plus-btn"
                                            aria-label={`Add ${item.name} to cart`}
                                            onClick={(e) => handleQuickAdd(e, item)}
                                        >
                                            +
                                        </button>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </section>
                )}

                {/* 2. Exclusive Offers */}
                {showDiscoverySections && (
                    <section className="fe-home-section" aria-label="Exclusive Offers">
                        <div className="fe-section-header">
                            <div className="fe-section-title-group">
                                <h2 className="fe-section-title">Exclusive Offers</h2>
                                <p className="fe-section-subtitle">Deals &amp; promo codes waiting for your next order</p>
                            </div>
                            <button
                                type="button"
                                className="fe-section-action"
                                onClick={() => setView('offers')}
                            >
                                View all →
                            </button>
                        </div>

                        <div className="fe-hscroll">
                            {offerCards.map((offer, idx) => (
                                <div key={`${offer.code}-${idx}`} className={`fe-promo-card tone-${offer.tone}`}>
                                    <div>
                                        <div className="fe-promo-top">
                                            <div className="fe-promo-icon-box">
                                                {renderOfferIcon(offer.tone)}
                                            </div>
                                            <span className="fe-promo-tag">{offer.tag}</span>
                                        </div>
                                        <h3 className="fe-promo-title">{offer.title}</h3>
                                        <p className="fe-promo-desc">{offer.description}</p>
                                    </div>
                                    <div className="fe-promo-bottom">
                                        <span className="fe-promo-code-chip">{offer.code}</span>
                                        <button
                                            type="button"
                                            className="fe-promo-copy-btn"
                                            onClick={() => handleCopyOffer(offer.code)}
                                        >
                                            {copiedCode === offer.code ? <><FiCheck /> Copied</> : <><FiCopy /> Copy</>}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {/* 3. Recommended For You */}
                <section id="recommended-section" className="fe-home-section" aria-label="Recommended For You">
                    <div className="fe-section-header">
                        <div className="fe-section-title-group">
                            <h2 className="fe-section-title">
                                {activeCategory === 'All' ? 'Recommended For You' : activeCategory}
                            </h2>
                            <p className="fe-section-subtitle">Handpicked dishes matched to your taste</p>
                        </div>
                        <span style={{ fontSize: '12px', color: '#777777', whiteSpace: 'nowrap' }}>
                            {filteredFood.length} items
                        </span>
                    </div>

                    <div className="fe-filter-bar" role="group" aria-label="Dish filters" style={{ justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            {FILTER_OPTIONS.map((f) => {
                                const isActive = f.id === 'all' ? activeFilters.length === 0 : activeFilters.includes(f.id);
                                return (
                                    <button
                                        key={f.id}
                                        type="button"
                                        aria-pressed={isActive}
                                        className={`fe-filter-chip ${isActive ? 'active' : ''}`}
                                        onClick={() => toggleFilter(f.id)}
                                    >
                                        {f.id === 'veg' && <span className="fe-diet-dot" />}
                                        {f.id === 'nonveg' && <span className="fe-diet-dot nonveg" />}
                                        {f.label}
                                    </button>
                                );
                            })}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <select
                                aria-label="Sort dishes"
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                style={{
                                    height: '34px',
                                    padding: '0 10px',
                                    borderRadius: '999px',
                                    border: '1px solid var(--fe-border-strong, #E2D6C8)',
                                    background: '#FFFFFF',
                                    color: '#333333',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    fontFamily: 'inherit',
                                    cursor: 'pointer',
                                }}
                            >
                                <option value="default">Sort: Recommended</option>
                                <option value="price-asc">Price: Low to High</option>
                                <option value="price-desc">Price: High to Low</option>
                                <option value="rating-desc">Rating: High to Low</option>
                            </select>

                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    onClick={handleResetFilters}
                                    style={{
                                        height: '34px',
                                        padding: '0 12px',
                                        borderRadius: '999px',
                                        border: '1px solid #F3D1B8',
                                        background: '#FDECE0',
                                        color: '#C2520A',
                                        fontSize: '12px',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        fontFamily: 'inherit',
                                    }}
                                >
                                    Reset filters
                                </button>
                            )}
                        </div>
                    </div>

                    {error ? (
                        <div style={{ textAlign: 'center', color: '#ff4757', padding: '2rem' }}>
                            <p style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>{error}</p>
                            <button
                                onClick={() => window.location.reload()}
                                style={{
                                    padding: '0.7rem 1.4rem',
                                    background: '#F47721',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontSize: '0.95rem',
                                    fontWeight: 600,
                                }}
                            >
                                Retry Connection
                            </button>
                        </div>
                    ) : (
                        <>
                            <div className="food-grid" style={{ minHeight: '320px' }}>
                                {loading ? (
                                    [...Array(8)].map((_, i) => <SkeletonCard key={i} />)
                                ) : (
                                    filteredFood.slice(0, visibleCount).map(item => (
                                        <HolographicCard
                                            key={item.id ?? item._id}
                                            item={item}
                                            handleAdd={handleAdd}
                                            setCategory={setCategory}
                                            rating={ratings[item.id] || ratings[item._id] || ratings[String(item.name || '').trim().toLowerCase()] || item.averageRating || 0}
                                            onOpenDetails={(food) => setView('food-details', food)}
                                        />
                                    ))
                                )}
                            </div>

                            {filteredFood.length > visibleCount && (
                                <div ref={sentinelRef} style={{ height: '40px', display: 'flex', justifyContent: 'center', alignItems: 'center', margin: '20px 0' }}>
                                    <div className="spinner-mini" style={{ width: '24px', height: '24px', border: '3px solid rgba(244, 119, 33, 0.15)', borderTopColor: '#F47721', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
                                </div>
                            )}

                            {!loading && filteredFood.length === 0 && (
                                <div style={{ textAlign: 'center', fontSize: '1rem', color: '#777777', padding: '2.5rem 1rem', background: '#FFFFFF', borderRadius: '12px', border: '1px solid #EFE8DF' }}>
                                    No items match your filters.{' '}
                                    <button
                                        type="button"
                                        onClick={() => { setActiveFilters([]); setSortBy('default'); setCategory('All'); setSearchTerm(''); }}
                                        style={{ background: 'none', border: 'none', color: '#F47721', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
                                    >
                                        Clear filters
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </section>

                {/* 4. Order Again (Shown only when order history is available) */}
                {showDiscoverySections && pastOrderItems.length > 0 && (
                    <section className="fe-home-section" aria-label="Order Again">
                        <div className="fe-section-header">
                            <div className="fe-section-title-group">
                                <h2 className="fe-section-title">Order Again</h2>
                                <p className="fe-section-subtitle">Quickly reorder your previously enjoyed dishes</p>
                            </div>
                            <button
                                type="button"
                                className="fe-section-action"
                                onClick={() => setView('my-orders')}
                            >
                                Order history →
                            </button>
                        </div>

                        <div className="fe-hscroll">
                            {pastOrderItems.map((item, idx) => (
                                <article key={`reorder-${item.id}-${idx}`} className="fe-reorder-card">
                                    <img
                                        src={item.imageUrl || item.image || '/images/veg_pizza.png'}
                                        alt={item.name}
                                        className="fe-reorder-img"
                                        loading="lazy"
                                        decoding="async"
                                        onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/images/veg_pizza.png'; }}
                                    />
                                    <div className="fe-reorder-info">
                                        <h3 className="fe-reorder-name">{item.name}</h3>
                                        <span className="fe-reorder-meta">
                                            Previously ordered{item.quantity ? ` × ${item.quantity}` : ''}
                                        </span>
                                        <div className="fe-reorder-bottom">
                                            <span className="fe-reorder-price">₹{item.price}</span>
                                            <button
                                                type="button"
                                                className="fe-reorder-btn"
                                                onClick={(e) => handleQuickAdd(e, item, true)}
                                            >
                                                <FiRotateCw aria-hidden="true" /> Reorder
                                            </button>
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </section>
                )}

                {/* 5. Explore by Kitchen (real menu-backed stats, no fabricated ratings/times) */}
                {showDiscoverySections && (
                    <section className="fe-home-section" aria-label="Explore by Kitchen">
                        <div className="fe-section-header">
                            <div className="fe-section-title-group">
                                <h2 className="fe-section-title">Explore by Kitchen</h2>
                                <p className="fe-section-subtitle">Freshly prepared dishes grouped by your favorite cuisines</p>
                            </div>
                        </div>

                        <div className="fe-restaurants-grid">
                            {POPULAR_RESTAURANTS.map((rest) => {
                                const matching = foodItems.filter(
                                    (f) => (f.category || '').toLowerCase() === rest.category.toLowerCase()
                                );
                                const minPrice = matching.length > 0
                                    ? Math.min(...matching.map((f) => Number(f.price) || 0).filter((p) => p > 0))
                                    : null;
                                const countLabel = matching.length > 0
                                    ? `${matching.length} ${matching.length === 1 ? 'dish' : 'dishes'}`
                                    : 'View menu';
                                const priceBadge = minPrice ? `Starting at ₹${minPrice}` : 'Explore menu';

                                return (
                                    <article
                                        key={rest.id}
                                        className="fe-restaurant-card"
                                        onClick={() => handleRestaurantClick(rest)}
                                    >
                                        <div className="fe-restaurant-img-wrap">
                                            <img
                                                src={rest.image}
                                                alt={rest.name}
                                                loading="lazy"
                                                decoding="async"
                                                onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/hero_food.png'; }}
                                            />
                                            <span className="fe-restaurant-offer-overlay">{priceBadge}</span>
                                        </div>
                                        <div className="fe-restaurant-body">
                                            <h3 className="fe-restaurant-name">{rest.name}</h3>
                                            <div className="fe-restaurant-cuisine">{rest.cuisine}</div>
                                            <div className="fe-restaurant-location" style={{ color: '#C2520A', fontWeight: 600 }}>
                                                {countLabel} →
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    </section>
                )}

                <React.Suspense fallback={null}>
                    {showAppSection && <AppDownloadSection />}
                    <AboutUs setView={setView} />
                </React.Suspense>

                {/* 6. Footer */}
                <Footer setView={setView} />
            </div>
        </div>
    );
};

export default Home;
