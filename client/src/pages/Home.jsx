import React, { useState, useContext, useEffect, useMemo, useCallback, useRef } from 'react';
import { CartContext } from '../context/CartContext';
import axios from 'axios';
import API_BASE_URL from '../config';

const AboutUs = React.lazy(() => import('../components/AboutUs'));
import HolographicCard from '../components/HolographicCard';
import Hero from '../components/Hero';
const AppDownloadSection = React.lazy(() => import('../components/AppDownloadSection'));
import { AuthContext } from '../context/AuthContext';
import CampaignBanner from '../components/CampaignBanner';
import SkeletonCard from '../components/SkeletonCard';

const Home = ({ activeCategory, setCategory, searchTerm, setSearchTerm, setView }) => {
    const { user } = useContext(AuthContext);
    const { addToCart } = useContext(CartContext);
    const [isStandalone, setIsStandalone] = useState(false);
    const [ratings, setRatings] = useState({});
    const [visibleCount, setVisibleCount] = useState(8);
    const sentinelRef = useRef(null);

    // Dynamic Menu Data
    const [foodItems, setFoodItems] = useState([]);
    const [derivedCategories, setDerivedCategories] = useState(["All"]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Fetch Menu Data
    useEffect(() => {
        const fetchMenu = async () => {
            // Check for cached menu
            const cachedMenu = localStorage.getItem("menu");
            if (cachedMenu) {
                try {
                    const parsedMenu = JSON.parse(cachedMenu);
                    if (Array.isArray(parsedMenu) && parsedMenu.length > 0) {
                        setFoodItems(parsedMenu);
                        const uniqueCats = ["All", ...new Set(parsedMenu.map(item => item.category))];
                        setDerivedCategories(uniqueCats);
                        setLoading(false); // Show cached content immediately
                    }
                } catch (e) {
                    console.error("Error parsing cached menu", e);
                }
            }

            try {
                const res = await axios.get(`${API_BASE_URL}/api/menu`);
                setFoodItems(res.data);

                // Save to cache
                localStorage.setItem("menu", JSON.stringify(res.data));

                // Derive unique categories
                const uniqueCats = ["All", ...new Set(res.data.map(item => item.category))];
                setDerivedCategories(uniqueCats);
                setError(null);
            } catch (err) {
                console.error("Failed to fetch menu", err);
                // Only show error if we have no data (no cache)
                if (!cachedMenu) {
                    setError("Failed to load menu. Please check your connection.");
                }
            } finally {
                setLoading(false);
            }
        };
        fetchMenu();
    }, []);

    // Fetch ratings summary
    useEffect(() => {
        const fetchRatings = async () => {
            try {
                const res = await axios.get(`${API_BASE_URL}/api/reviews/summary`);
                const ratingMap = {};
                res.data.forEach(item => {
                    ratingMap[item._id] = item.averageRating;
                });
                setRatings(ratingMap);
            } catch (err) {
                console.error("Failed to fetch ratings", err);
            }
        };
        fetchRatings();
    }, []);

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

        // Listen for changes
        const mql = window.matchMedia('(display-mode: standalone)');
        const listener = (e) => setIsStandalone(e.matches || localStorage.getItem('pwa_installed') === 'true');
        mql.addEventListener('change', listener);

        return () => {
            window.removeEventListener('appinstalled', handleInstall);
            mql.removeEventListener('change', listener);
        };
    }, []);

    const showHero = !user && !isStandalone && (localStorage.getItem('pwa_installed') !== 'true');
    const showAppSection = !isStandalone && (localStorage.getItem('pwa_installed') !== 'true');



    // Filter logic memoized
    const filteredFood = useMemo(() => {
        return foodItems.filter(item => {
            const matchesCategory = activeCategory === 'All' || item.category === activeCategory;
            const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase());
            return matchesCategory && matchesSearch;
        });
    }, [foodItems, activeCategory, searchTerm]);

    const handleAdd = useCallback((item) => {
        addToCart(item);
    }, [addToCart]);

    useEffect(() => {
        setVisibleCount(8);
    }, [activeCategory, searchTerm]);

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
            {showHero && <Hero setView={setView} />}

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

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#222222', margin: 0 }}>Top Categories</h2>
                    {activeCategory !== 'All' && (
                        <button
                            type="button"
                            onClick={() => { setCategory('All'); setSearchTerm(''); }}
                            style={{ background: 'none', border: 'none', color: '#F47721', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}
                        >
                            View all →
                        </button>
                    )}
                </div>

                <div className="categories" style={{ justifyContent: 'flex-start', marginBottom: '22px' }}>
                    {derivedCategories.map(cat => (
                        <button
                            key={cat}
                            className={`cat-btn ${activeCategory === cat ? 'active' : ''}`}
                            onClick={() => {
                                setCategory(cat);
                                setSearchTerm('');
                            }}
                        >
                            {cat}
                        </button>
                    ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#222222', margin: 0 }}>
                        {activeCategory === 'All' ? 'Popular Dishes' : activeCategory}
                    </h2>
                    <span style={{ fontSize: '12px', color: '#777777' }}>{filteredFood.length} items</span>
                </div>

                {error ? (
                    <div style={{ textAlign: 'center', color: '#ff4757', padding: '2rem' }}>
                        <p style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>{error}</p>
                        <button
                            onClick={() => window.location.reload()}
                            style={{
                                padding: '0.8rem 1.5rem',
                                background: '#333',
                                color: '#fff',
                                border: '1px solid #ff4757',
                                borderRadius: '8px',
                                cursor: 'pointer',
                                fontSize: '1rem'
                            }}
                        >
                            Retry Connection
                        </button>
                    </div>
                ) : (
                    <>
                        <div className="food-grid" style={{ minHeight: '620px' }}>
                            {loading ? (
                                [...Array(8)].map((_, i) => <SkeletonCard key={i} />)
                            ) : (
                                filteredFood.slice(0, visibleCount).map(item => (
                                    <HolographicCard
                                        key={item.id}
                                        item={item}
                                        handleAdd={handleAdd}
                                        setCategory={setCategory}
                                        rating={ratings[item.id] || 0}
                                        onOpenDetails={(food) => setView('food-details', food)}
                                    />
                                ))
                            )}
                        </div>

                        {filteredFood.length > visibleCount && (
                            <div ref={sentinelRef} style={{ height: '40px', display: 'flex', justifyContent: 'center', alignItems: 'center', margin: '20px 0' }}>
                                <div className="spinner-mini" style={{ width: '24px', height: '24px', border: '3px solid rgba(255, 71, 87, 0.1)', borderTopColor: '#ff4757', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
                            </div>
                        )}

                        {!loading && filteredFood.length === 0 && (
                            <div style={{ textAlign: 'center', fontSize: '1.2rem', color: '#888', marginTop: '3rem' }}>
                                No items found. Try a different search.
                            </div>
                        )}
                    </>
                )}

                <React.Suspense fallback={null}>
                    {showAppSection && <AppDownloadSection />}
                    <AboutUs />
                </React.Suspense>


            </div>
        </div>
    );
};

export default Home;
