import React, { useEffect, useState } from 'react';
import CustomerSite from './pages/CustomerSite.jsx';
import AdminPortal from './pages/AdminPortal.jsx';
import QuickPayPortal from './pages/QuickPayPortal.jsx';
import BookConnectionPage from './pages/BookConnectionPage.jsx';
import LegalPage from './pages/LegalPage.jsx';

function getRouteFromPath(pathname) {
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/quick-pay')) return 'quick-pay';
  if (pathname.startsWith('/book-connection')) return 'book';
  if (pathname.startsWith('/terms')) return 'terms';
  if (pathname.startsWith('/privacy')) return 'privacy';
  if (pathname.startsWith('/refund-policy')) return 'refund';
  return 'home';
}

const ROUTE_SEO = {
  home: {
    title: 'CityFiber Broadband — High-Speed Prepaid Fiber Internet | cityfiberbroadband.in',
    description:
      'CityFiber Broadband (cityfiberbroadband.in) delivers ultra-fast prepaid FTTH fiber internet with unlimited data, zero throttling, transparent GST billing, and fast local installation.',
    path: '/',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  },
  book: {
    title: 'Book New Fiber Connection — CityFiber Broadband | cityfiberbroadband.in',
    description:
      'Book a new CityFiber Broadband FTTH fiber internet connection online. Quick site feasibility check, KYC onboarding, and fast local installation.',
    path: '/book-connection',
    robots: 'index, follow',
  },
  'quick-pay': {
    title: 'Subscriber Portal & Quick Pay — CityFiber Broadband | cityfiberbroadband.in',
    description:
      'Log in to your CityFiber Broadband subscriber dashboard to view active plan details, download GST tax invoices, check due dates, and manage support tickets.',
    path: '/quick-pay',
    robots: 'index, follow',
  },
  terms: {
    title: 'Terms & Conditions — CityFiber Broadband | cityfiberbroadband.in',
    description:
      'Read CityFiber Broadband terms and conditions covering prepaid FTTH plans, KYC verification, refundable security deposit, equipment return, and cancellation notice.',
    path: '/terms',
    robots: 'index, follow',
  },
  privacy: {
    title: 'Privacy Policy — CityFiber Broadband | cityfiberbroadband.in',
    description:
      'Privacy Policy for CityFiber Broadband (cityfiberbroadband.in) explaining how subscriber KYC, billing, and contact data are protected.',
    path: '/privacy',
    robots: 'index, follow',
  },
  refund: {
    title: 'Security Deposit & Refund Policy — CityFiber Broadband | cityfiberbroadband.in',
    description:
      'Learn about CityFiber Broadband refundable security deposit rules, 1-month cancellation notice, equipment inspection, and 30-day refund processing.',
    path: '/refund-policy',
    robots: 'index, follow',
  },
  admin: {
    title: 'Admin Portal — CityFiber Broadband',
    description: 'CityFiber Broadband internal operations portal.',
    path: '/admin',
    robots: 'noindex, nofollow',
  },
};

export default function App() {
  const [route, setRoute] = useState(() => getRouteFromPath(window.location.pathname));
  const [bookingSelection, setBookingSelection] = useState({ planId: null, months: 3 });

  useEffect(() => {
    const seo = ROUTE_SEO[route] || ROUTE_SEO.home;
    document.title = seo.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute('content', seo.description);
    const robotsEl = document.querySelector('meta[name="robots"]');
    if (robotsEl) robotsEl.setAttribute('content', seo.robots);
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.setAttribute('href', `https://cityfiberbroadband.in${seo.path}`);
  }, [route]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(getRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (to, extra = null) => {
    if (to === 'book' && extra) {
      setBookingSelection(extra);
    }
    const pathMap = {
      home: '/',
      admin: '/admin',
      'quick-pay': '/quick-pay',
      book: '/book-connection',
      terms: '/terms',
      privacy: '/privacy',
      refund: '/refund-policy',
    };
    const targetPath = pathMap[to] || '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (route === 'admin') {
    return <AdminPortal onNavigateHome={() => navigate('home')} />;
  }

  if (route === 'quick-pay') {
    return <QuickPayPortal onNavigateHome={() => navigate('home')} />;
  }

  if (route === 'book') {
    return (
      <BookConnectionPage
        initialPlanId={bookingSelection.planId}
        initialMonths={bookingSelection.months}
        onBackHome={() => navigate('home')}
        onNavigateLegal={(doc) => navigate(doc)}
      />
    );
  }

  if (route === 'terms' || route === 'privacy' || route === 'refund') {
    return (
      <LegalPage
        docType={route}
        onNavigate={(doc) => navigate(doc)}
        onBackHome={() => navigate('home')}
      />
    );
  }

  return (
    <CustomerSite
      onNavigateQuickPay={() => navigate('quick-pay')}
      onNavigateBook={(planId, months) => navigate('book', { planId, months })}
      onNavigateLegal={(doc) => navigate(doc)}
      onNavigateAdmin={() => navigate('admin')}
    />
  );
}
