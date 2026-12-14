import React, { useCallback, useEffect, useState } from 'react';
import {
  Wifi,
  ArrowLeft,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Mail,
  Lock,
  Phone,
  User,
  LogOut,
  Gauge,
  Calendar,
  KeyRound,
  FileText,
  LifeBuoy,
  Router,
  RefreshCw,
  LayoutDashboard,
} from 'lucide-react';
import { api, getCustomerToken, setCustomerToken } from '../api';
import PrepaidInvoiceModal from '../components/PrepaidInvoiceModal.jsx';
import { calcWithGst, getGstRate, isGstEnabled } from '../utils/gst';

export default function QuickPayPortal({ onNavigateHome }) {
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup' | 'forgot'
  const [portalData, setPortalData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState({ brand_name: 'CityFiber', currency_symbol: '₹' });

  // Auth forms
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [signupForm, setSignupForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    otp: '',
  });
  const [forgotForm, setForgotForm] = useState({ email: '', otp: '', new_password: '' });

  const [otpSent, setOtpSent] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Payment & Profile forms
  const [paying, setPaying] = useState(false);
  const [invoiceModal, setInvoiceModal] = useState(null);

  const [profileForm, setProfileForm] = useState({ name: '', phone: '', address: '' });
  const [selectedRequestPlan, setSelectedRequestPlan] = useState('');
  const [requestAddress, setRequestAddress] = useState('');

  // Dashboard tabs & Support ticket form
  const [dashTab, setDashTab] = useState(() => {
    if (typeof window === 'undefined') return 'overview';
    return new URLSearchParams(window.location.search).get('tab') || 'overview';
  }); // 'overview' | 'payments' | 'support' | 'profile'
  const [ticketForm, setTicketForm] = useState({ issue_type: 'No Internet', description: '' });
  const [ticketSubmitting, setTicketSubmitting] = useState(false);

  const loadPortal = useCallback(async () => {
    const token = getCustomerToken();
    if (!token) {
      setPortalData(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api.getCustomerPortal();
      setPortalData(data);
      setProfileForm({
        name: data.subscriber?.name || data.account?.name || '',
        phone: data.subscriber?.phone || data.account?.phone || '',
        address: data.subscriber?.address || '',
      });
      if (data.plans?.length && !selectedRequestPlan) {
        setSelectedRequestPlan(String(data.plans[0].id));
      }
    } catch {
      setCustomerToken(null);
      setPortalData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedRequestPlan]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('tab') !== dashTab) {
      url.searchParams.set('tab', dashTab);
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  }, [dashTab]);

  useEffect(() => {
    const refreshAll = () => {
      api
        .getPublicConfig()
        .then((res) => {
          if (res.settings) setSettings((prev) => ({ ...prev, ...res.settings }));
        })
        .catch(() => {});
      loadPortal();
    };

    refreshAll();

    let debounceTimer = null;
    const triggerRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(refreshAll, 250);
    };

    const es = new EventSource('/api/events');
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'data_changed') triggerRefresh();
      } catch {
        // ignore
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') triggerRefresh();
    };
    window.addEventListener('focus', triggerRefresh);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      es.close();
      window.removeEventListener('focus', triggerRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadPortal]);

  const currency = settings.currency_symbol || '₹';

  const switchMode = (mode) => {
    setAuthMode(mode);
    setError('');
    setSuccessMsg('');
    setOtpSent(false);
    setDevOtpHint('');
  };

  const handleSendOtp = async (email, purpose) => {
    setError('');
    setSuccessMsg('');
    setDevOtpHint('');
    if (!email || !email.includes('@')) {
      setError('Please enter a valid email address first.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.sendCustomerOtp(email, purpose);
      setOtpSent(true);
      setSuccessMsg(res.message);
      if (res.dev_otp) setDevOtpHint(res.dev_otp);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.registerCustomer(signupForm);
      setCustomerToken(res.token);
      setSuccessMsg('Account verified and created.');
      await loadPortal();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.loginCustomer(loginForm.email, loginForm.password);
      setCustomerToken(res.token);
      await loadPortal();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.resetCustomerPassword(forgotForm);
      switchMode('login');
      setSuccessMsg(res.message);
      setLoginForm({ email: forgotForm.email, password: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRazorpayPay = async () => {
    if (!portalData?.subscriber || !settings.razorpay_enabled) return;
    setError('');
    setSuccessMsg('');
    setPaying(true);
    try {
      const sub = portalData.subscriber;
      const amount = Number(sub.amount_due) > 0 ? Number(sub.amount_due) : Number(sub.plan_price || 0);
      const { order, key_id } = await api.createRazorpayOrder(amount);

      if (!window.Razorpay) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Failed to load Razorpay Checkout'));
          document.body.appendChild(script);
        });
      }

      const rzp = new window.Razorpay({
        key: key_id,
        amount: order.amount,
        currency: order.currency,
        name: settings.brand_name,
        description: `${sub.plan_name || 'Broadband'} (${sub.customer_code})`,
        order_id: order.id,
        prefill: {
          name: portalData.account.name,
          email: portalData.account.email,
          contact: portalData.account.phone,
        },
        handler: async (response) => {
          try {
            const verifyRes = await api.verifyRazorpayPayment({
              ...response,
              amount,
            });
            setSuccessMsg(`${verifyRes.message} (Ref: ${verifyRes.reference})`);
            await loadPortal();
          } catch (err) {
            setError(err.message);
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: () => setPaying(false),
        },
      });
      rzp.open();
    } catch (err) {
      setError(err.message);
      setPaying(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setBusy(true);
    try {
      const res = await api.updateCustomerProfile(profileForm);
      setSuccessMsg(res.message);
      await loadPortal();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPlan = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setBusy(true);
    try {
      const res = await api.requestCustomerPlan({
        plan_id: selectedRequestPlan ? Number(selectedRequestPlan) : null,
        address: requestAddress,
      });
      setSuccessMsg(res.message);
      setRequestAddress('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRaiseTicket = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setTicketSubmitting(true);
    try {
      const res = await api.createCustomerTicket(ticketForm);
      setTicketForm({ issue_type: 'No Internet', description: '' });
      setSuccessMsg(`Complaint registered! Ticket ${res.ticket.ticket_no} has been logged.`);
      await loadPortal();
    } catch (err) {
      setError(err.message);
    } finally {
      setTicketSubmitting(false);
    }
  };

  const handleLogout = () => {
    setCustomerToken(null);
    setPortalData(null);
    switchMode('login');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center text-sm text-[#575652]">
        Loading Quick Pay portal...
      </div>
    );
  }

  // ==================== AUTH VIEWS ====================
  if (!portalData) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col">
        <header className="bg-white border-b border-slate-200/80">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.png"
                alt={settings.brand_name}
                className="w-8 h-8 rounded-lg object-contain shrink-0"
              />
              <span className="font-semibold text-lg text-[#141413]">
                {settings.brand_name} Quick Pay
              </span>
            </div>
            <button
              onClick={onNavigateHome}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#575652] hover:text-[#141413] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to website
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white border border-black/[0.08] rounded-2xl p-7 sm:p-8 shadow-sm">
            {/* Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3F1EC] mb-6">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  authMode === 'login' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#575652]'
                }`}
              >
                Customer Login
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  authMode === 'signup' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#575652]'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                <div>
                  <div>{successMsg}</div>
                  {devOtpHint && (
                    <div className="mt-1 font-mono-num font-semibold text-xs text-emerald-800">
                      Test OTP Code: {devOtpHint}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* LOGIN FORM */}
            {authMode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">
                    Email address
                  </label>
                  <input
                    type="email"
                    required
                    value={loginForm.email}
                    onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-sm font-medium text-[#141413]">Password</label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-[#D95306] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full bg-[#E85D04] hover:bg-[#D95306] text-white font-medium py-2.5 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Signing in...' : 'Sign in to Quick Pay'}
                </button>
              </form>
            )}

            {/* SIGN UP FORM WITH EMAIL OTP */}
            {authMode === 'signup' && (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">Full name</label>
                  <input
                    type="text"
                    required
                    value={signupForm.name}
                    onChange={(e) => setSignupForm({ ...signupForm, name: e.target.value })}
                    placeholder="Aarav Sharma"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">
                    Phone number
                  </label>
                  <input
                    type="tel"
                    required
                    value={signupForm.phone}
                    onChange={(e) => setSignupForm({ ...signupForm, phone: e.target.value })}
                    placeholder="9811223344"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">
                    Email address
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      required
                      value={signupForm.email}
                      onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })}
                      placeholder="you@example.com"
                      className="flex-1 rounded-lg border border-black/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSendOtp(signupForm.email, 'signup')}
                      className="px-3.5 py-2 rounded-lg bg-[#141413] hover:bg-[#2A2927] text-white text-xs font-medium shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {otpSent ? 'Resend OTP' : 'Send OTP'}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">
                    Email OTP code
                  </label>
                  <input
                    type="text"
                    required
                    value={signupForm.otp}
                    onChange={(e) => setSignupForm({ ...signupForm, otp: e.target.value })}
                    placeholder="6-digit OTP"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">
                    Create password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={signupForm.password}
                    onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full bg-[#E85D04] hover:bg-[#D95306] text-white font-medium py-2.5 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Creating account...' : 'Verify OTP & Create Account'}
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD FORM */}
            {authMode === 'forgot' && (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                  <KeyRound className="w-4 h-4 text-[#E85D04]" />
                  <span>Reset your password</span>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">
                    Registered email
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      required
                      value={forgotForm.email}
                      onChange={(e) => setForgotForm({ ...forgotForm, email: e.target.value })}
                      placeholder="you@example.com"
                      className="flex-1 rounded-lg border border-black/15 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSendOtp(forgotForm.email, 'reset')}
                      className="px-3.5 py-2 rounded-lg bg-[#141413] text-white text-xs font-medium shrink-0 cursor-pointer"
                    >
                      Send OTP
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">
                    Email OTP code
                  </label>
                  <input
                    type="text"
                    required
                    value={forgotForm.otp}
                    onChange={(e) => setForgotForm({ ...forgotForm, otp: e.target.value })}
                    placeholder="6-digit OTP"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1">
                    New password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={forgotForm.new_password}
                    onChange={(e) =>
                      setForgotForm({ ...forgotForm, new_password: e.target.value })
                    }
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full bg-[#E85D04] hover:bg-[#D95306] text-white font-medium py-2.5 rounded-lg text-sm cursor-pointer"
                >
                  {busy ? 'Resetting...' : 'Reset Password'}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full text-xs text-[#575652] hover:text-[#141413] cursor-pointer"
                >
                  Back to login
                </button>
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ==================== LOGGED IN CUSTOMER DASHBOARD ====================
  const { account, subscriber, payments = [], tickets = [], equipment = [], plans = [] } = portalData;
  const gstEnabled = isGstEnabled(settings);
  const gstRate = getGstRate(settings);
  const planRateWithGst = subscriber ? calcWithGst(subscriber.plan_price || 0, gstEnabled, gstRate) : 0;
  const dueAmount = subscriber
    ? Number(subscriber.amount_due) > 0
      ? Number(subscriber.amount_due)
      : planRateWithGst
    : 0;
  const openTicketsCount = tickets.filter((t) => t.status === 'logged' || t.status === 'in_progress').length;

  const ticketStatusBadge = (status) => {
    if (status === 'resolved' || status === 'closed') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status === 'in_progress') {
      return 'bg-sky-50 text-sky-700 border-sky-200';
    }
    return 'bg-amber-50 text-amber-700 border-amber-200';
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col">
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <img
              src="/logo.png"
              alt={settings.brand_name}
              className="w-8 h-8 rounded-lg object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="font-semibold text-sm sm:text-base text-[#141413] truncate">
                {settings.brand_name} <span className="hidden sm:inline">Customer </span>Dashboard
              </div>
              <div className="text-[11px] sm:text-xs text-[#8A8882] truncate">
                {subscriber ? `${subscriber.name} (${subscriber.customer_code})` : account.email}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              onClick={onNavigateHome}
              className="text-xs sm:text-sm font-medium text-[#575652] hover:text-[#141413] cursor-pointer whitespace-nowrap"
            >
              Website
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-rose-700 hover:text-rose-800 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Summary KPI Strip */}
        {subscriber && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-black/[0.08] rounded-2xl p-4">
              <div className="text-xs text-[#8A8882]">Active Plan</div>
              <div className="mt-1 font-semibold text-[#141413] truncate">
                {subscriber.plan_name || 'Broadband Plan'}
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs text-[#575652]">
                <span className="font-mono-num font-semibold text-[#D95306]">
                  {subscriber.speed_mbps || 0} Mbps
                </span>
                <span>·</span>
                <span className="capitalize">{subscriber.status}</span>
              </div>
            </div>

            <div className="bg-white border border-black/[0.08] rounded-2xl p-4">
              <div className="text-xs text-[#8A8882]">Amount Due</div>
              <div className="mt-1 text-xl font-bold font-mono-num text-[#D95306]">
                {currency}
                {subscriber.amount_due || 0}
              </div>
              <div className="mt-0.5 text-xs capitalize text-[#575652]">
                Payment: <span className="font-semibold">{subscriber.payment_status}</span>
              </div>
            </div>

            <div className="bg-white border border-black/[0.08] rounded-2xl p-4">
              <div className="text-xs text-[#8A8882]">Next Due Date</div>
              <div className="mt-1 text-base font-bold font-mono-num text-[#141413]">
                {subscriber.next_due_date || '—'}
              </div>
              <div className="mt-0.5 text-xs text-[#575652]">
                Rate: <span className="font-mono-num">{currency}{planRateWithGst}</span>{' '}
                <span className="text-[10px] text-[#8A8882]">
                  ({gstEnabled ? `incl. ${gstRate}% GST` : 'No GST'})
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDashTab('support')}
              className="bg-white border border-black/[0.08] hover:border-[#E85D04]/40 rounded-2xl p-4 text-left transition-colors cursor-pointer"
            >
              <div className="text-xs text-[#8A8882]">Support Complaints</div>
              <div className="mt-1 text-xl font-bold font-mono-num text-[#141413]">
                {openTicketsCount} <span className="text-sm font-normal text-[#575652]">Open</span>
              </div>
              <div className="mt-0.5 text-xs text-[#D95306] font-medium whitespace-nowrap">
                {tickets.length} total · View →
              </div>
            </button>
          </div>
        )}

        {/* Dashboard Navigation Tabs */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 border-b border-black/[0.08] pb-3">
          {[
            { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
            {
              id: 'payments',
              label: `Invoices & Payments (${payments.length})`,
              shortLabel: `Invoices (${payments.length})`,
              icon: FileText,
            },
            {
              id: 'support',
              label: `Support & Complaints${openTicketsCount > 0 ? ` (${openTicketsCount} open)` : ''}`,
              shortLabel: `Support${openTicketsCount > 0 ? ` (${openTicketsCount})` : ''}`,
              icon: LifeBuoy,
            },
            { id: 'profile', label: 'My Profile & Info', shortLabel: 'My Profile', icon: User },
          ].map((t) => {
            const Icon = t.icon;
            const active = dashTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setDashTab(t.id)}
                className={`inline-flex items-center justify-center sm:justify-start gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#141413] text-white shadow-sm'
                    : 'bg-white border border-black/[0.08] text-[#575652] hover:text-[#141413]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E85D04]' : ''}`} />
                <span className="sm:hidden">{t.shortLabel}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* ==================== TAB: OVERVIEW ==================== */}
        {dashTab === 'overview' && (
          <div className="space-y-6">
            {subscriber ? (
              <div className="grid lg:grid-cols-12 gap-6">
                {/* Active Plan & Quick Pay Card */}
                <div className="lg:col-span-7 bg-white border border-black/[0.08] rounded-2xl p-6 sm:p-7 space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/[0.06] pb-5">
                    <div>
                      <div className="text-xs font-mono-num font-semibold text-[#D95306]">
                        Subscriber {subscriber.customer_code}
                      </div>
                      <h1 className="text-2xl font-semibold text-[#141413] mt-1">
                        {subscriber.plan_name || 'Broadband Plan'}
                      </h1>
                      <div className="mt-1 flex items-center gap-3 text-sm text-[#575652]">
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <Gauge className="w-4 h-4 text-[#D95306]" />
                          {subscriber.speed_mbps || 0} Mbps
                        </span>
                        <span>·</span>
                        <span className="capitalize">Status: {subscriber.status}</span>
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold capitalize ${
                        subscriber.payment_status === 'paid'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : subscriber.payment_status === 'overdue'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {subscriber.payment_status}
                    </span>
                  </div>

                  {/* Upcoming Scheduled Upgrade Banner */}
                  {subscriber.status !== 'cancelled' && subscriber.upcoming_plan_id && (
                    <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-sm space-y-0.5">
                      <div className="font-semibold">
                        Upcoming Plan Scheduled: {subscriber.upcoming_plan_name} ({subscriber.upcoming_speed_mbps} Mbps)
                      </div>
                      <div className="text-xs text-indigo-800">
                        Activates automatically after your current cycle ends on{' '}
                        <span className="font-mono-num font-semibold">{subscriber.next_due_date}</span>
                        {subscriber.upcoming_plan_paid
                          ? ` · Paid in advance (${subscriber.upcoming_plan_months} month${subscriber.upcoming_plan_months > 1 ? 's' : ''})`
                          : ' · Payable on renewal'}
                      </div>
                    </div>
                  )}

                  {/* Reconnection Notice if paid while suspended */}
                  {subscriber.status === 'suspended' && subscriber.payment_status === 'paid' && (
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2.5">
                      <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700 mt-0.5" />
                      <div>
                        <div className="font-semibold">Payment received — Reactivation queued</div>
                        <div className="text-xs text-emerald-800 mt-0.5">
                          Our team has been notified that your payment is complete and will re-enable your internet line shortly.
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Pay Section */}
                  <div className="pt-2 space-y-3">
                    {subscriber.status === 'cancelled' ? (
                      <div className="p-4 rounded-xl bg-slate-100 border border-slate-200 space-y-1.5">
                        <div className="text-sm font-semibold text-slate-900">
                          Connection Cancelled{subscriber.cancelled_date ? ` (${subscriber.cancelled_date})` : ''}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          This fiber line has been disconnected and closed. Security deposit status:{' '}
                          <span className="font-semibold text-slate-800">
                            {subscriber.deposit_status === 'refunded'
                              ? 'Refunded'
                              : subscriber.deposit_status === 'forfeited'
                                ? 'No Refund (Damaged / Missing Equipment)'
                                : subscriber.deposit_status === 'refund_pending'
                                  ? 'Refund Pending'
                                  : 'Settled'}
                          </span>
                          . To reactivate your connection, please contact our team ({settings.support_phone || 'support desk'}).
                        </p>
                      </div>
                    ) : settings.razorpay_enabled ? (
                      <>
                        <h2 className="font-semibold text-base text-[#141413]">
                          {Number(subscriber.amount_due) > 0
                            ? `Pay current due (${currency}${subscriber.amount_due})`
                            : `Renew / Advance pay 1 month (${currency}${dueAmount})`}
                        </h2>
                        <button
                          type="button"
                          onClick={handleRazorpayPay}
                          disabled={paying || dueAmount <= 0}
                          className="inline-flex items-center gap-2 bg-[#E85D04] hover:bg-[#D95306] text-white font-medium px-6 py-2.5 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <CreditCard className="w-4 h-4" />
                          {paying ? 'Opening Razorpay...' : `Pay ${currency}${dueAmount} via Razorpay`}
                        </button>
                      </>
                    ) : (
                      <div className="p-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                          <CreditCard className="w-4 h-4 text-[#D95306]" />
                          <span>Online Payment Gateway (Razorpay) — Coming Soon</span>
                        </div>
                        <p className="text-xs text-[#575652] leading-relaxed">
                          Online checkout is currently paused. To pay your bill of{' '}
                          <span className="font-mono-num font-semibold text-[#141413]">
                            {currency}
                            {dueAmount}
                          </span>
                          , please pay via direct UPI or Cash to our team ({settings.support_phone || 'support desk'}) and your receipt will be updated here immediately.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Snapshot: Recent Complaints & Invoices */}
                <div className="lg:col-span-5 space-y-5">
                  <div className="bg-white border border-black/[0.08] rounded-2xl p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="font-semibold text-sm text-[#141413]">Recent Complaints</h2>
                      <button
                        type="button"
                        onClick={() => setDashTab('support')}
                        className="text-xs font-medium text-[#D95306] hover:underline cursor-pointer"
                      >
                        {tickets.length > 0 ? 'View / Raise →' : 'Raise Complaint →'}
                      </button>
                    </div>
                    {tickets.length === 0 ? (
                      <p className="text-xs text-[#575652]">
                        No complaints registered. Need help with your line? Click “Raise Complaint”.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {tickets.slice(0, 3).map((t) => (
                          <div
                            key={t.id}
                            className="p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.06] text-xs flex items-start justify-between gap-2"
                          >
                            <div>
                              <div className="font-mono-num font-bold text-[#141413]">
                                {t.ticket_no} · {t.issue_type}
                              </div>
                              <div className="text-[#575652] line-clamp-1 mt-0.5">{t.description}</div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold capitalize shrink-0 ${ticketStatusBadge(t.status)}`}
                            >
                              {t.status.replace('_', ' ')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-black/[0.08] rounded-2xl p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="font-semibold text-sm text-[#141413]">Recent Invoices</h2>
                      <button
                        type="button"
                        onClick={() => setDashTab('payments')}
                        className="text-xs font-medium text-[#D95306] hover:underline cursor-pointer"
                      >
                        All Invoices →
                      </button>
                    </div>
                    {payments.length === 0 ? (
                      <p className="text-xs text-[#575652]">No payments recorded yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {payments.slice(0, 3).map((p) => (
                          <div
                            key={p.id}
                            className="p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.06] text-xs flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="font-medium text-[#141413]">
                                {p.plan_name || 'Broadband'} ·{' '}
                                <span className="font-mono-num text-emerald-700 font-semibold">
                                  {currency}{p.amount}
                                </span>
                              </div>
                              <div className="text-[#8A8882] font-mono-num">{p.paid_at.slice(0, 10)}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setInvoiceModal(p)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#D95306] hover:underline cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Invoice
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-black/[0.08] rounded-2xl p-7 max-w-2xl">
                <h2 className="text-xl font-semibold text-[#141413]">
                  Welcome, {account.name}
                </h2>
                <p className="mt-1.5 text-sm text-[#575652]">
                  Your account is verified, but no active broadband line is linked to your email/phone yet. Select a plan below to request activation.
                </p>
                <form onSubmit={handleRequestPlan} className="mt-5 space-y-4 text-sm">
                  <div>
                    <label className="block text-xs font-medium text-[#575652] mb-1">
                      Select a fiber plan
                    </label>
                    <select
                      value={selectedRequestPlan}
                      onChange={(e) => setSelectedRequestPlan(e.target.value)}
                      className="w-full rounded-lg border border-black/15 px-3 py-2.5 bg-white"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.speed_mbps} Mbps — {currency}
                          {p.price}/{p.billing_cycle})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#575652] mb-1">
                      Installation address
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={requestAddress}
                      onChange={(e) => setRequestAddress(e.target.value)}
                      placeholder="Flat / House no., street, area"
                      className="w-full rounded-lg border border-black/15 px-3 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="bg-[#E85D04] hover:bg-[#D95306] text-white font-medium px-6 py-2.5 rounded-lg cursor-pointer"
                  >
                    Request Connection
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB: INVOICES & PAYMENTS ==================== */}
        {dashTab === 'payments' && (
          <div className="bg-white border border-black/[0.08] rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-base text-[#141413]">Invoices & Payment History</h2>
                <p className="text-xs text-[#575652] mt-0.5">
                  View all your past recharges and download/print prepaid tax invoices.
                </p>
              </div>
              <span className="text-xs text-[#8A8882] font-mono-num">
                {payments.length} transactions
              </span>
            </div>
            {/* Mobile Invoices & Payments Cards */}
            <div className="md:hidden divide-y divide-black/[0.06]">
              {payments.length === 0 ? (
                <div className="px-6 py-8 text-center text-sm text-[#575652]">
                  No payments recorded yet.
                </div>
              ) : (
                payments.map((p) => (
                  <div key={p.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-[#141413]">
                          {p.plan_name || 'Broadband'}
                        </div>
                        <div className="font-mono-num text-[#8A8882] mt-0.5">
                          {p.paid_at.slice(0, 10)} · {p.method}
                        </div>
                      </div>
                      <div className="font-mono-num font-bold text-base text-emerald-700 shrink-0">
                        {currency}{p.amount}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1.5">
                      <span className="font-mono-num text-[#8A8882] truncate max-w-[60%]">
                        Ref: {p.reference || '—'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInvoiceModal(p)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#D95306] hover:underline cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        View Invoice
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#FAF9F6] border-b border-black/[0.06] text-xs text-[#8A8882]">
                  <tr>
                    <th className="px-6 py-3 font-medium">Date</th>
                    <th className="px-6 py-3 font-medium">Plan</th>
                    <th className="px-6 py-3 font-medium">Method</th>
                    <th className="px-6 py-3 font-medium">Reference</th>
                    <th className="px-6 py-3 font-medium text-right">Amount</th>
                    <th className="px-6 py-3 font-medium text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-[#575652]">
                        No payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FAF9F6]/60">
                        <td className="px-6 py-3.5 font-mono-num text-xs text-[#575652]">
                          {p.paid_at.slice(0, 10)}
                        </td>
                        <td className="px-6 py-3.5 font-medium text-[#141413]">
                          {p.plan_name || 'Broadband'}
                        </td>
                        <td className="px-6 py-3.5 text-[#575652]">{p.method}</td>
                        <td className="px-6 py-3.5 font-mono-num text-xs text-[#8A8882]">
                          {p.reference || '—'}
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono-num font-semibold text-emerald-700">
                          {currency}
                          {p.amount}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setInvoiceModal(p)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#D95306] hover:underline cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            View Invoice
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ==================== TAB: SUPPORT & COMPLAINTS ==================== */}
        {dashTab === 'support' && (
          <div className="grid lg:grid-cols-12 gap-6">
            {/* Register a Complaint */}
            <div className="lg:col-span-5 bg-white border border-black/[0.08] rounded-2xl p-6 space-y-4 h-fit">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#D95306]">
                  <LifeBuoy className="w-4 h-4" />
                  <span>Raise a Complaint</span>
                </div>
                <h2 className="text-lg font-semibold text-[#141413] mt-1">
                  Report a line or router issue
                </h2>
                <p className="text-xs text-[#575652] mt-0.5">
                  Logged directly under your subscriber profile for priority technician dispatch.
                </p>
              </div>

              {!subscriber ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  Only active registered subscribers linked to a fiber line can register a complaint.
                </div>
              ) : (
                <form onSubmit={handleRaiseTicket} className="space-y-3.5 text-sm">
                  <div className="p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.06] text-xs text-[#575652]">
                    Raising as <strong className="text-[#141413]">{subscriber.name}</strong> (
                    <span className="font-mono-num">{subscriber.customer_code}</span> ·{' '}
                    <span className="font-mono-num">{subscriber.phone}</span>)
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#575652] mb-1">Issue type</label>
                    <select
                      value={ticketForm.issue_type}
                      onChange={(e) => setTicketForm({ ...ticketForm, issue_type: e.target.value })}
                      className="w-full rounded-lg border border-black/15 px-3 py-2 bg-white"
                    >
                      <option value="No Internet">No Internet / Disconnected</option>
                      <option value="Slow Speed">Slow Speed / High Ping</option>
                      <option value="Red Light / LOS">Red Light / LOS on Router</option>
                      <option value="Billing / Recharge">Billing / Recharge Issue</option>
                      <option value="Shifting / Relocation">Connection Shifting</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#575652] mb-1">
                      Describe the problem *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={ticketForm.description}
                      onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
                      placeholder="e.g. Red LOS light blinking since morning..."
                      className="w-full rounded-lg border border-black/15 px-3 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={ticketSubmitting}
                    className="w-full bg-[#E85D04] hover:bg-[#D95306] text-white font-medium py-2.5 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {ticketSubmitting ? 'Submitting...' : 'Submit Complaint'}
                  </button>
                </form>
              )}
            </div>

            {/* Track My Complaints */}
            <div className="lg:col-span-7 bg-white border border-black/[0.08] rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-base text-[#141413]">My Registered Complaints</h2>
                  <p className="text-xs text-[#575652]">
                    Live status updates from our support &amp; field team.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadPortal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/10 text-xs font-medium text-[#575652] hover:text-[#141413] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh
                </button>
              </div>
              <div className="p-6 space-y-3">
                {tickets.length === 0 ? (
                  <div className="text-center py-8 text-sm text-[#575652]">
                    You have not registered any complaints yet.
                  </div>
                ) : (
                  tickets.map((t) => (
                    <div
                      key={t.id}
                      className="p-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num font-bold text-sm text-[#141413]">
                            {t.ticket_no}
                          </span>
                          <span className="text-[#8A8882]">
                            {t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN') : ''}
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full border font-semibold capitalize ${ticketStatusBadge(t.status)}`}
                        >
                          {t.status.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="font-semibold text-sm text-[#141413]">{t.issue_type}</div>
                      <div className="text-[#575652]">{t.description}</div>
                      {t.assigned_to && (
                        <div className="text-[#575652]">
                          Assigned Technician: <strong className="text-[#141413]">{t.assigned_to}</strong>
                        </div>
                      )}
                      {t.resolution_notes && (
                        <div className="pt-2 border-t border-black/[0.06] text-emerald-900 bg-emerald-50/70 p-2.5 rounded-lg">
                          <strong>Resolution Update:</strong> {t.resolution_notes}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB: MY PROFILE & INFO ==================== */}
        {dashTab === 'profile' && (
          <div className="grid lg:grid-cols-12 gap-6">
            {/* Customer Information Summary */}
            <div className="lg:col-span-6 bg-white border border-black/[0.08] rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-[#141413]">Customer Information</h2>
                <p className="text-xs text-[#575652] mt-0.5">
                  Your subscriber details and hardware on file.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.06]">
                  <div className="text-[#8A8882]">Customer ID</div>
                  <div className="mt-0.5 font-mono-num font-bold text-[#141413]">
                    {subscriber?.customer_code || 'Not linked yet'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.06]">
                  <div className="text-[#8A8882]">Connection Status</div>
                  <div className="mt-0.5 font-semibold capitalize text-[#141413]">
                    {subscriber?.status || 'Pending'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.06]">
                  <div className="text-[#8A8882]">Registered Email</div>
                  <div className="mt-0.5 font-medium text-[#141413] truncate">{account.email}</div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.06]">
                  <div className="text-[#8A8882]">Area / Locality</div>
                  <div className="mt-0.5 font-medium text-[#141413]">
                    {subscriber?.area || '—'}
                  </div>
                </div>
              </div>

              {/* Issued Equipment on File */}
              {equipment.length > 0 && (
                <div className="pt-3 border-t border-black/[0.06] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                    <Router className="w-4 h-4 text-[#D95306]" />
                    <span>Issued Router &amp; Accessories</span>
                  </div>
                  <div className="space-y-2">
                    {equipment.map((eq) => (
                      <div
                        key={eq.id}
                        className="p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.06] text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold text-[#141413]">
                            {eq.item_name} {eq.brand_model ? `(${eq.brand_model})` : ''}
                          </div>
                          {eq.serial_number && (
                            <div className="text-[#8A8882] font-mono-num">SN: {eq.serial_number}</div>
                          )}
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-black/10 text-[10px] font-medium capitalize">
                          {String(eq.status || 'issued').replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Edit Contact & Address */}
            <div className="lg:col-span-6 bg-white border border-black/[0.08] rounded-2xl p-6">
              <h2 className="text-lg font-semibold text-[#141413]">Update Contact &amp; Address</h2>
              <p className="text-xs text-[#575652] mt-1">
                Keep your contact number and installation address up to date.
              </p>
              <form onSubmit={handleSaveProfile} className="mt-5 space-y-3.5 text-sm">
                <div>
                  <label className="block text-xs font-medium text-[#575652] mb-1">Full name</label>
                  <input
                    type="text"
                    required
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    className="w-full rounded-lg border border-black/15 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#575652] mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    className="w-full rounded-lg border border-black/15 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#575652] mb-1">Address</label>
                  <textarea
                    rows={3}
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                    className="w-full rounded-lg border border-black/15 px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full bg-[#141413] hover:bg-[#2A2927] text-white font-medium py-2.5 rounded-lg text-sm cursor-pointer"
                >
                  Save Profile
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {invoiceModal && (
        <PrepaidInvoiceModal
          payment={invoiceModal}
          settings={settings}
          onClose={() => setInvoiceModal(null)}
        />
      )}
    </div>
  );
}
