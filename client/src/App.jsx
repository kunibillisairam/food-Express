import React, { useState, useContext, useEffect } from 'react';
import { AuthProvider, AuthContext } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import Navbar from './components/Navbar';
const Home = React.lazy(() => import('./pages/Home'));
const Cart = React.lazy(() => import('./pages/Cart'));
const Payment = React.lazy(() => import('./pages/Payment'));
const Success = React.lazy(() => import('./pages/Success'));
const Login = React.lazy(() => import('./pages/Login'));
const Signup = React.lazy(() => import('./pages/Signup'));
const AdminOrders = React.lazy(() => import('./pages/AdminOrders'));
const AdminDashboard = React.lazy(() => import('./pages/AdminDashboard'));
const MyOrders = React.lazy(() => import('./pages/MyOrders'));
const Profile = React.lazy(() => import('./pages/Profile'));
const DeliveryTracker = React.lazy(() => import('./pages/DeliveryTracker'));
const Fabricator = React.lazy(() => import('./pages/Fabricator'));
const DeliveryDashboard = React.lazy(() => import('./pages/DeliveryDashboard'));
const CampaignManager = React.lazy(() => import('./pages/CampaignManager'));
const AdminMenuManager = React.lazy(() => import('./pages/AdminMenuManager'));
const Company = React.lazy(() => import('./pages/Company'));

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


  const [view, setView] = useState('home');
  const [category, setCategory] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState(null);

  const handleViewChange = (targetView, orderId = null) => {
    if (orderId) setSelectedOrderId(orderId);

    // Automatically reset searching/filtering when navigating
    if (targetView !== 'home') {
      setSearchTerm('');
      setCategory('All');
    }

    setView(targetView);
    window.scrollTo(0, 0);
  };

  const renderView = () => {
    return (
      <React.Suspense fallback={
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '50vh', flexDirection: 'column', gap: '15px' }}>
          <div className="spinner-mini" style={{ width: '40px', height: '40px', border: '3px solid rgba(255, 71, 87, 0.1)', borderTopColor: '#ff4757', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
          <div style={{ color: '#ff4757', fontWeight: 'bold', fontSize: '0.9rem', letterSpacing: '1px' }}>LOADING NEURAL GRID...</div>
        </div>
      }>
        {(() => {
          switch (view) {
            case 'home': return (
              <Home
                activeCategory={category}
                setCategory={setCategory}
                setView={handleViewChange}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
              />
            );
            case 'cart': return <Cart setView={handleViewChange} />;
            case 'payment': return <Payment setView={handleViewChange} />;
            case 'success': return <Success setView={handleViewChange} />;
            case 'admin-orders': return <AdminOrders setView={handleViewChange} />;
            case 'my-orders': return <MyOrders setView={handleViewChange} />;
            case 'profile': return <Profile setView={handleViewChange} />;
            case 'login': return <Login setView={handleViewChange} />;
            case 'signup': return <Signup setView={handleViewChange} />;
            case 'quantum-tracker': return <DeliveryTracker setView={handleViewChange} orderId={selectedOrderId} />;
            case 'fabricator': return <Fabricator setView={handleViewChange} />;
            case 'delivery-partner': return <DeliveryDashboard setView={handleViewChange} />;
            case 'campaign-manager': return <CampaignManager setView={handleViewChange} />;
            case 'admin-menu': return <AdminMenuManager setView={handleViewChange} />;
            case 'company': return <Company />;
            default: return <Home activeCategory={category} setCategory={setCategory} setView={handleViewChange} />;
          }
        })()}
      </React.Suspense>
    );
  };

  const showNavbar = view !== 'login' && view !== 'signup';
  const isYellowBg = ['home', 'admin-orders', 'my-orders', 'profile'].includes(view);

  // Use opaque background on light views to avoid full-screen alpha compositing lag
  const mainBg = isYellowBg ? '#fffdf2' : '#05050a';

  return (
    <div className={`app-container view-${view}`} style={{ minHeight: '100vh', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch', background: mainBg }}>
      {!isYellowBg && <StarfieldBackground />}
      {showNavbar && (
        <Navbar
          setView={handleViewChange}
          activeCategory={category}
          setCategory={setCategory}
          setSearchTerm={setSearchTerm}
        />
      )}
      <main style={{ flex: 1, width: '100%', minHeight: '75vh' }}>
        {renderView()}
      </main>

      {/* Footer - Only show on Home page */}
      {view === 'home' && <Footer />}

      {/* Lazy-loaded auxiliary widgets */}
      <React.Suspense fallback={null}>
        {showNavbar && (
          <VoiceCommander
            setView={handleViewChange}
            setSearchTerm={setSearchTerm}
            setCategory={setCategory}
          />
        )}
        <InstallPWA />
        <NotificationPrompt />
      </React.Suspense>

    </div>
  );
};

const App = () => {
  return (
    <AuthProvider>
      <CartProvider>
        <CartAnimationProvider>
          <Toaster position="bottom-center" />
          <Main />
        </CartAnimationProvider>
      </CartProvider>
    </AuthProvider>
  );
};

export default App;
