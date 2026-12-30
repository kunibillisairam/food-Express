import React, { useState, useContext, useEffect } from 'react';
import { AuthProvider, AuthContext } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { CartProvider } from './context/CartContext';
import Navbar from './components/Navbar';
import CustomerShell from './components/CustomerShell';
import FoodDetails from './pages/FoodDetails';
import Offers from './pages/Offers';
import Favorites from './pages/Favorites';
import Wallet from './pages/Wallet';
import XpRewards from './pages/XpRewards';
const Support = React.lazy(() => import('./pages/Support'));
const SupportTickets = React.lazy(() => import('./pages/SupportTickets'));
const SupportChat = React.lazy(() => import('./pages/SupportChat'));
const RefundSupport = React.lazy(() => import('./pages/RefundSupport'));
const NotificationPreferences = React.lazy(() => import('./pages/NotificationPreferences'));
import Home from './pages/Home';
import Cart from './pages/Cart';
import Payment from './pages/Payment';
import Success from './pages/Success';
import Login from './pages/Login';
import Signup from './pages/Signup';
import MyOrders from './pages/MyOrders';
import Profile from './pages/Profile';
import Company from './pages/Company';
const AdminOrders = React.lazy(() => import('./pages/AdminOrders'));
const DeliveryTracker = React.lazy(() => import('./pages/DeliveryTracker'));
const Fabricator = React.lazy(() => import('./pages/Fabricator'));
const DeliveryDashboard = React.lazy(() => import('./pages/DeliveryDashboard'));
const CampaignManager = React.lazy(() => import('./pages/CampaignManager'));
const AdminMenuManager = React.lazy(() => import('./pages/AdminMenuManager'));

class RouteErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }
  componentDidCatch(error) {
    console.error('[RouteErrorBoundary]', error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '48px 20px', textAlign: 'center', maxWidth: '460px', margin: '0 auto' }}>
          <h2 style={{ margin: '0 0 8px', color: '#222222' }}>Something went wrong loading this page</h2>
          <p style={{ margin: '0 0 18px', color: '#666666', fontSize: '14px' }}>
            Please return to the home page or refresh once.
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
                if (this.props.onGoHome) this.props.onGoHome();
              }}
              style={{ border: 'none', background: '#C2520A', color: '#FFFFFF', padding: '10px 18px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}
            >
              Go Home
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ border: '1px solid #DDD2C5', background: '#FFFFFF', color: '#333333', padding: '10px 18px', borderRadius: '10px', fontWeight: 600, cursor: 'pointer' }}
            >
              Refresh
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

import Footer from './components/Footer';
import StarfieldBackground from './components/StarfieldBackground';
const VoiceCommander = React.lazy(() => import('./components/VoiceCommander'));
import { initGlobalSound } from './utils/soundEffects';
import { CartAnimationProvider } from './context/CartAnimationContext';
import { Toaster } from 'react-hot-toast';
const InstallPWA = React.lazy(() => import('./components/InstallPWA'));
const NotificationPrompt = React.lazy(() => import('./components/NotificationPrompt'));
import { onMessageListener } from './firebase';

// FCM Notification System - Foreground message handler
const Main = () => {
  const { user } = useContext(AuthContext);

  useEffect(() => {
    // Initialize global click sounds
    const cleanup = initGlobalSound();

    // Online/Offline status
    const handleOnline = () => {
      import('react-hot-toast').then(({ toast }) => toast.success("You're back online!", { icon: '🌐' }));
    };
    const handleOffline = () => {
      import('react-hot-toast').then(({ toast }) => toast.error("You're offline. App is running in offline mode.", { icon: '📶', duration: 4000 }));
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // FCM Foreground Message Listener
    onMessageListener((payload) => {
      console.log('🔥 [FCM] Foreground message received:', payload);

      const title = payload.notification?.title || "New Message";
      const body = payload.notification?.body || "Check your app for updates.";

      // 1. Show Toast
      import('react-hot-toast').then(({ toast }) => {
        toast((t) => (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ fontSize: '1.5rem' }}>🔔</div>
            <div>
              <div style={{ fontWeight: 'bold' }}>{title}</div>
              <div style={{ fontSize: '0.8rem' }}>{body}</div>
            </div>
          </div>
        ), {
          duration: 6000,
          position: 'top-right',
          style: {
            background: '#2d3436',
            color: '#fff',
            borderRadius: '12px',
            border: '2px solid #55efc4'
          }
        });
      });

      // 2. Play Sound (Optional)
      console.log('🔊 Playing notification sound effect...');

      // 3. System Notification (if permission granted and browser supports)
      if (window.Notification && Notification.permission === 'granted') {
        const n = new Notification(title, {
          body: body,
          icon: '/logo.png',
          tag: 'food-express-order'
        });
        n.onclick = () => {
          window.focus();
          n.close();
        };
      }
    });

    // Initial check for permission
    if (window.Notification) {
      console.log(`[Notification] Current Permission: ${Notification.permission}`);
    }


    return () => {
      if (cleanup) cleanup();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);


  const ADMIN_VIEWS = ['admin-orders', 'campaign-manager', 'admin-menu'];
  const getStoredIsAdmin = () => {
    try {
      const raw = localStorage.getItem('user');
      if (!raw) return false;
      return JSON.parse(raw)?.role === 'admin';
    } catch {
      return false;
    }
  };

  const [view, setView] = useState(() => {
    const hash = window.location.hash.replace('#', '');
    if (ADMIN_VIEWS.includes(hash) && !getStoredIsAdmin()) {
      return 'home';
    }
    return hash || 'home';
  });
  const [category, setCategory] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [selectedFoodItem, setSelectedFoodItem] = useState(null);

  // Sync browser history so laptop/desktop Back button navigates within the app first
  useEffect(() => {
    const currentHash = window.location.hash.replace('#', '');
    const initialView = (ADMIN_VIEWS.includes(currentHash) && !getStoredIsAdmin())
      ? 'home'
      : (currentHash || 'home');
    window.history.replaceState({ view: initialView }, '', initialView === 'home' ? window.location.pathname : `#${initialView}`);

    const syncFromLocation = (event) => {
      const requested = (event && event.state?.view) || window.location.hash.replace('#', '') || 'home';
      const safeView = (ADMIN_VIEWS.includes(requested) && !getStoredIsAdmin()) ? 'home' : requested;
      setView(safeView);
      window.scrollTo(0, 0);
    };

    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  // Strict route guard: never allow non-admin or logged-out users to stay on an admin view
  useEffect(() => {
    if (ADMIN_VIEWS.includes(view) && user?.role !== 'admin') {
      window.history.replaceState({ view: 'home' }, '', window.location.pathname);
      setView('home');
    }
  }, [view, user]);

  const handleViewChange = (targetView, payload = null) => {
    if (ADMIN_VIEWS.includes(targetView) && user?.role !== 'admin') {
      targetView = 'home';
    }

    if (targetView === 'food-details' && payload) {
      setSelectedFoodItem(payload);
    } else if (payload) {
      setSelectedOrderId(payload);
    }

    // Automatically reset searching/filtering when navigating
    if (targetView !== 'home') {
      setSearchTerm('');
      setCategory('All');
    }

    if (targetView !== view) {
      const nextUrl = targetView === 'home' ? window.location.pathname : `#${targetView}`;
      window.history.pushState({ view: targetView }, '', nextUrl);
    }

    setView(targetView);
    window.scrollTo(0, 0);
  };

  const renderView = () => {
    const homeEl = (
      <Home
        activeCategory={category}
        setCategory={setCategory}
        setView={handleViewChange}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
      />
    );

    return (
      <RouteErrorBoundary resetKey={view} onGoHome={() => handleViewChange('home')}>
        <React.Suspense fallback={
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '50vh', flexDirection: 'column', gap: '15px' }}>
            <div className="spinner-mini" style={{ width: '40px', height: '40px', border: '3px solid rgba(194, 82, 10, 0.15)', borderTopColor: '#C2520A', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
            <div style={{ color: '#C2520A', fontWeight: 'bold', fontSize: '0.9rem' }}>Loading...</div>
          </div>
        }>
          {(() => {
            switch (view) {
              case 'home': return homeEl;
              case 'cart': return <Cart setView={handleViewChange} />;
              case 'food-details': return selectedFoodItem ? <FoodDetails item={selectedFoodItem} setView={handleViewChange} /> : homeEl;
              case 'offers': return <Offers setView={handleViewChange} />;
              case 'favorites': return <Favorites setView={handleViewChange} />;
              case 'wallet': return <Wallet setView={handleViewChange} />;
              case 'xp': return <XpRewards setView={handleViewChange} />;
              case 'support': return <Support setView={handleViewChange} />;
              case 'support-tickets': return <SupportTickets setView={handleViewChange} />;
              case 'support-chat': return <SupportChat setView={handleViewChange} />;
              case 'refund-support': return <RefundSupport setView={handleViewChange} />;
              case 'notifications': return <NotificationPreferences setView={handleViewChange} />;
              case 'payment': return <Payment setView={handleViewChange} />;
              case 'success': return <Success setView={handleViewChange} />;
              case 'admin-orders': return user?.role === 'admin' ? <AdminOrders setView={handleViewChange} /> : homeEl;
              case 'my-orders': return <MyOrders setView={handleViewChange} />;
              case 'profile': return <Profile setView={handleViewChange} />;
              case 'login': return <Login setView={handleViewChange} />;
              case 'signup': return <Signup setView={handleViewChange} />;
              case 'quantum-tracker': return <DeliveryTracker setView={handleViewChange} orderId={selectedOrderId} />;
              case 'fabricator': return <Fabricator setView={handleViewChange} />;
              case 'delivery-partner': return <DeliveryDashboard setView={handleViewChange} />;
              case 'campaign-manager': return user?.role === 'admin' ? <CampaignManager setView={handleViewChange} /> : homeEl;
              case 'admin-menu': return user?.role === 'admin' ? <AdminMenuManager setView={handleViewChange} /> : homeEl;
              case 'company': return <Company />;
              default: return homeEl;
            }
          })()}
        </React.Suspense>
      </RouteErrorBoundary>
    );
  };

  const isAuthView = view === 'login' || view === 'signup';
  const isAdminView = user?.role === 'admin' && ADMIN_VIEWS.includes(view);

  if (isAuthView) {
    return (
      <div className={`app-container view-${view}`} style={{ minHeight: '100vh', width: '100%', background: '#FFF9F2', color: '#222222' }}>
        {view === 'login' ? <Login setView={handleViewChange} /> : renderView()}
      </div>
    );
  }

  if (isAdminView) {
    return (
      <div className={`app-container view-${view}`} style={{ minHeight: '100vh', width: '100%', display: 'flex', flexDirection: 'column', background: '#FFF9F2', color: '#222222' }}>
        <Navbar
          setView={handleViewChange}
          activeCategory={category}
          setCategory={setCategory}
          setSearchTerm={setSearchTerm}
        />
        <main style={{ flex: 1, width: '100%', minHeight: '75vh' }}>
          {renderView()}
        </main>
      </div>
    );
  }

  return (
    <CustomerShell
      view={view}
      setView={handleViewChange}
      searchTerm={searchTerm}
      setSearchTerm={setSearchTerm}
    >
      {renderView()}
      <React.Suspense fallback={null}>
        <InstallPWA />
        <NotificationPrompt />
      </React.Suspense>
    </CustomerShell>
  );
};

const App = () => {
  return (
    <AuthProvider>
      <SocketProvider>
        <CartProvider>
          <CartAnimationProvider>
            <Toaster position="bottom-center" />
            <Main />
          </CartAnimationProvider>
        </CartProvider>
      </SocketProvider>
    </AuthProvider>
  );
};

export default App;
