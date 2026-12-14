import React, { useEffect, useRef, useState } from 'react';
import {
  Wifi,
  Zap,
  ShieldCheck,
  Headphones,
  Check,
  ArrowRight,
  Phone,
  Mail,
  MapPin,
  Search,
  CheckCircle2,
  AlertCircle,
  Router,
  Tv,
  Gamepad2,
  Film,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Wrench,
  Activity,
  CreditCard,
} from 'lucide-react';
import { api } from '../api';

const NETWORK_CAPABILITIES = [
  {
    icon: Zap,
    title: 'Symmetrical fiber speeds',
    desc: 'Upload backups, send large project files, and run HD video calls at the same speed you download.',
  },
  {
    icon: Router,
    title: 'Wi-Fi router/modem included',
    desc: 'Configured on-site by our technician so your home or office gets steady wireless coverage.',
  },
  {
    icon: ShieldCheck,
    title: 'Unlimited monthly data',
    desc: 'No hidden fair-usage caps or evening throttling. Your speed stays consistent all month.',
  },
  {
    icon: Headphones,
    title: 'Direct local engineers',
    desc: 'Reach our local network desk directly by phone or WhatsApp without automated ticket loops.',
  },
];

const HOME_USE_CASES = [
  {
    icon: Film,
    label: 'HD & 4K streaming',
    title: 'Smooth video playback',
    desc: 'High-bandwidth fiber keeps your favorite movies, shows, and family video calls running without buffering.',
  },
  {
    icon: Tv,
    label: 'Live sports & news',
    title: 'Steady live streams',
    desc: 'Consistent optical fiber speeds keep live broadcasts smooth even during peak evening hours.',
  },
  {
    icon: Gamepad2,
    label: 'Online gaming',
    title: 'Low-latency routing',
    desc: 'Direct fiber handoffs minimize packet loss and keep ping steady for multiplayer gaming.',
  },
  {
    icon: Router,
    label: 'Remote work',
    title: 'Reliable work from home',
    desc: 'Symmetrical upload bandwidth keeps screen sharing, cloud backups, and video meetings responsive.',
  },
];

const INSTALLATION_STEPS = [
  {
    step: '01',
    title: 'Choose a prepaid plan and share your address',
    desc: 'Pick your speed and tenure (1 to 12 months) and submit your address. Our team will call to confirm and schedule a site visit.',
  },
  {
    step: '02',
    title: 'Feasibility check, KYC & router/modem setup',
    desc: 'After checking fiber feasibility and completing KYC, our technician installs the fiber drop and configures your Wi-Fi router/modem.',
  },
  {
    step: '03',
    title: 'Instant activation and transparent billing',
    desc: 'Receive your subscriber ID (such as NF-1001) to check your active prepaid plan, due date, and payment history online anytime.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Are these prepaid broadband plans?',
    a: 'Yes. All plans are prepaid—you pay in advance for 1, 3, 6, 9, or 12 months. Longer tenures give you a lower effective monthly rate.',
  },
  {
    q: 'Is there any FUP limit or speed throttling after high usage?',
    a: 'No. All fiber plans include truly unlimited monthly data with symmetrical upload and download speeds throughout your prepaid cycle.',
  },
  {
    q: 'Is a Wi-Fi router/modem included with the connection?',
    a: 'Yes. A Wi-Fi router/modem is provided on a free-to-use basis against a refundable security deposit of approximately ₹1,500 collected at installation.',
  },
  {
    q: 'How long does a new fiber installation take?',
    a: 'After phone confirmation, site feasibility check, and KYC verification, our local team typically completes installation within 24 to 48 hours.',
  },
  {
    q: 'Can I upgrade or change my prepaid plan later?',
    a: 'Yes. You can switch to a higher or lower speed tier at your next renewal by contacting our support desk.',
  },
  {
    q: 'What happens if there is a fiber cut or connectivity issue?',
    a: 'You can call or message our local support number directly. Because we maintain our own neighborhood fiber lines, a technician is dispatched directly without call-center queues.',
  },
];

const TENURE_OPTIONS = [
  { value: 1, label: '1 Month' },
  { value: 3, label: '3 Months' },
  { value: 6, label: '6 Months' },
];

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Plans' },
  { value: 'wifi_only', label: 'Wi-Fi Only' },
  { value: 'wifi_ott', label: 'Wi-Fi + OTT' },
  { value: 'iptv', label: 'IPTV' },
];

function SlidingPillGroup({ options, activeValue, onChange, containerClass, activeTextClass, inactiveTextClass }) {
  const btnRefs = useRef([]);
  const [pillStyle, setPillStyle] = useState({ left: 0, top: 0, width: 0, height: 0, ready: false });

  useEffect(() => {
    const updatePill = () => {
      const idx = options.findIndex((o) => o.value === activeValue);
      const el = btnRefs.current[idx];
      if (el) {
        setPillStyle({
          left: el.offsetLeft,
          top: el.offsetTop,
          width: el.offsetWidth,
          height: el.offsetHeight,
          ready: true,
        });
      }
    };
    updatePill();
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
  }, [activeValue, options]);

  return (
    <div className={`relative inline-flex flex-nowrap items-center justify-center gap-0.5 sm:gap-1 p-1 rounded-full max-w-full ${containerClass}`}>
      {pillStyle.ready && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-0 rounded-full bg-[#E85D04] shadow-xs transition-[transform,width,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
          style={{
            width: `${pillStyle.width}px`,
            height: `${pillStyle.height}px`,
            transform: `translate3d(${pillStyle.left}px, ${pillStyle.top}px, 0)`,
          }}
        />
      )}
      {options.map((opt, idx) => {
        const isActive = opt.value === activeValue;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`relative z-10 px-2.5 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors duration-200 cursor-pointer active:scale-[0.97] ${
              isActive ? activeTextClass : inactiveTextClass
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export default function CustomerSite({ onNavigateQuickPay, onNavigateBook, onNavigateLegal, onNavigateAdmin }) {
  const [settings, setSettings] = useState({
    brand_name: 'CityFiber',
    brand_tagline: 'Pure optical fiber broadband with local support.',
    currency_symbol: '₹',
    support_phone: '+91 98765 43210',
    support_email: 'support@cityfiber.in',
    service_areas: 'Indiranagar, Koramangala, HSR Layout, Whitefield, Sector 14',
  });
  const [plans, setPlans] = useState([]);
  const [banners, setBanners] = useState([]);
  const [bannerIdx, setBannerIdx] = useState(0);
  const [dragStartX, setDragStartX] = useState(null);
  const plansRowRef = useRef(null);
  const [selectedMonths, setSelectedMonths] = useState(1); // 1 | 3 | 6
  const [planCategory, setPlanCategory] = useState('all'); // 'all' | 'wifi_only' | 'wifi_ott' | 'iptv'
  const [openFaqIdx, setOpenFaqIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 850);
    return () => clearTimeout(t);
  }, []);

  // Lead / Interest Form
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    area: '',
    address: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState(null);
  const [submitError, setSubmitError] = useState('');

  // Existing customer lookup (requires both Customer ID + registered phone)
  const [lookupCode, setLookupCode] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupCustomer, setLookupCustomer] = useState(null);
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    const loadPublic = () => {
      api
        .getPublicConfig()
        .then((data) => {
          if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
          if (data.plans) {
            setPlans(data.plans);
            setSelectedPlanId((prev) => {
              if (prev) return prev;
              const popular = data.plans.find((p) => p.is_popular) || data.plans[0];
              return popular ? String(popular.id) : '';
            });
          }
          if (data.banners) {
            setBanners(data.banners);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    };

    loadPublic();

    let debounceTimer = null;
    const triggerRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(loadPublic, 250);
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
  }, []);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setBannerIdx((prev) => (prev + 1) % banners.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [banners.length]);

  const handleSwipeEnd = (endX) => {
    if (dragStartX === null || banners.length <= 1) return;
    const diff = dragStartX - endX;
    if (diff > 45) {
      setBannerIdx((prev) => (prev + 1) % banners.length);
    } else if (diff < -45) {
      setBannerIdx((prev) => (prev - 1 + banners.length) % banners.length);
    }
    setDragStartX(null);
  };

  const currency = settings.currency_symbol || '₹';

  const handleChoosePlan = (planId, monthsCount = 3) => {
    if (onNavigateBook) {
      onNavigateBook(planId, monthsCount);
      return;
    }
    setSelectedPlanId(String(planId));
    setSubmitResult(null);
    const el = document.getElementById('get-connected');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSubmitLead = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitResult(null);
    setSubmitting(true);
    try {
      const res = await api.submitLead({
        ...form,
        plan_id: selectedPlanId ? Number(selectedPlanId) : null,
      });
      setSubmitResult(res.message);
      setForm({ name: '', phone: '', email: '', area: '', address: '', notes: '' });
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    setLookupError('');
    setLookupCustomer(null);
    if (!lookupCode.trim() || !lookupPhone.trim()) {
      setLookupError('Please enter both your Customer ID and registered phone number.');
      return;
    }
    setLookupLoading(true);
    try {
      const res = await api.lookupCustomer(lookupCode.trim(), lookupPhone.trim());
      setLookupCustomer(res.customer);
    } catch (err) {
      setLookupError(err.message);
    } finally {
      setLookupLoading(false);
    }
  };

  const selectedPlanObj = plans.find((p) => String(p.id) === String(selectedPlanId));

  if (showSplash) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0D0D0C] flex flex-col items-center justify-center px-6 select-none">
        <div className="relative flex items-center justify-center animate-logo-splash">
          <div className="absolute -inset-6 rounded-full bg-[#E85D04]/20 blur-2xl animate-pulse" />
          <div className="relative flex flex-col items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-white/95 p-2.5 shadow-2xl shadow-[#E85D04]/25 flex items-center justify-center ring-2 ring-[#E85D04]/40">
              <img
                src="/logo.png"
                alt="CityFiber Broadband"
                className="w-full h-full object-contain"
              />
            </div>
            <img
              src="/CityFiber.png"
              alt="CityFiber"
              className="h-9 object-contain brightness-0 invert"
            />
          </div>
        </div>
        <div className="mt-8 w-44 h-1 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#E85D04] via-[#FF8C42] to-[#E85D04] animate-fiber-bar" />
        </div>
        <p className="mt-3 text-xs tracking-widest uppercase text-white/50 font-medium">
          Pure Optical Fiber
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#141413]">
        <header className="sticky top-0 z-30 bg-white/95 border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-200 animate-pulse" />
              <div className="w-28 h-5 rounded-md bg-slate-200 animate-pulse" />
            </div>
            <div className="hidden md:flex items-center gap-5">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="w-16 h-4 rounded bg-slate-200 animate-pulse" />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <div className="w-24 h-9 rounded-lg bg-slate-200 animate-pulse" />
              <div className="w-28 h-9 rounded-lg bg-orange-200/80 animate-pulse" />
            </div>
          </div>
        </header>

        <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-8">
          <div className="h-72 sm:h-96 rounded-2xl bg-slate-200 animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-20 rounded-xl bg-slate-100 border border-slate-200/70 animate-pulse" />
            ))}
          </div>
          <div className="space-y-4 pt-4">
            <div className="w-56 h-7 mx-auto rounded-lg bg-slate-200 animate-pulse" />
            <div className="w-80 max-w-full h-4 mx-auto rounded bg-slate-100 animate-pulse" />
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-80 rounded-2xl bg-orange-50/70 border border-orange-100 animate-pulse" />
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#141413]">
      {/* Maintenance Notice Banner (toggled from Admin Panel) */}
      {settings.maintenance_enabled && settings.maintenance_message && (
        <div className="bg-amber-500 text-slate-950 text-xs sm:text-sm font-medium px-4 py-2.5 text-center">
          <span className="font-semibold">Network Notice:</span> {settings.maintenance_message}
        </div>
      )}

      {/* Clean Header (DNET-inspired white bar with support phone & orange CTA) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-4 sm:gap-8 min-w-0">
            <a href="#" className="flex items-center gap-2 shrink-0">
              <img
                src="/logo.png"
                alt={settings.brand_name}
                className="w-8 h-8 rounded-lg object-contain shrink-0"
              />
              <span className="font-semibold text-base sm:text-lg tracking-tight text-[#141413] truncate">
                {settings.brand_name}
              </span>
            </a>

            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#575652]">
              <a href="#" className="text-[#E85D04] font-semibold">
                Home
              </a>
              <a href="#plans" className="hover:text-[#141413] transition-colors">
                Plans
              </a>
              <a href="#network" className="hover:text-[#141413] transition-colors">
                Network
              </a>
              <a href="#coverage" className="hover:text-[#141413] transition-colors">
                Coverage
              </a>
              <a href="#faq" className="hover:text-[#141413] transition-colors">
                FAQ
              </a>
              <button
                type="button"
                onClick={onNavigateQuickPay}
                className="hover:text-[#141413] transition-colors cursor-pointer"
              >
                Support
              </button>
              <a href="#check-plan" className="hover:text-[#141413] transition-colors">
                Check my plan
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-[#575652]">
              <Phone className="w-3.5 h-3.5 text-[#E85D04]" strokeWidth={1.75} />
              <span>Support:</span>
              <span className="font-mono-num font-semibold text-[#141413]">
                {settings.support_phone}
              </span>
            </div>
            <button
              onClick={onNavigateQuickPay}
              className="inline-flex items-center gap-1.5 bg-[#141413] hover:bg-[#2A2927] text-white text-xs sm:text-sm font-medium px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <CreditCard className="w-3.5 h-3.5 text-[#E85D04]" strokeWidth={1.75} />
              Quick Pay
            </button>
            <a
              href="#get-connected"
              className="inline-flex items-center gap-1 sm:gap-1.5 bg-[#E85D04] hover:bg-[#D95306] text-white text-xs sm:text-sm font-medium px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg transition-colors whitespace-nowrap"
            >
              <span className="sm:hidden">Connect</span>
              <span className="hidden sm:inline">Get connected</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </a>
          </div>
        </div>
      </header>

      {/* Swipeable Banner Showcase (Full-image, zero-crop, managed from Admin Panel) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-6 w-full">
        {banners.length > 0 ? (
          <div
            className="relative rounded-2xl overflow-hidden shadow-md border border-slate-200/80 bg-white select-none"
            onTouchStart={(e) => setDragStartX(e.touches[0].clientX)}
            onTouchEnd={(e) => handleSwipeEnd(e.changedTouches[0].clientX)}
            onMouseDown={(e) => setDragStartX(e.clientX)}
            onMouseUp={(e) => handleSwipeEnd(e.clientX)}
          >
            <div
              className="flex transition-transform duration-500 ease-out items-center"
              style={{ transform: `translateX(-${bannerIdx * 100}%)` }}
            >
              {banners.map((banner) => (
                <a
                  key={banner.id}
                  href={banner.link_url || '#plans'}
                  draggable={false}
                  className="relative w-full shrink-0 block bg-white"
                >
                  <img
                    src={banner.image_url}
                    alt={banner.title || settings.brand_name}
                    draggable={false}
                    className="w-full h-auto max-h-[540px] object-contain mx-auto block"
                  />
                  {banner.title && (
                    <div
                      className="absolute inset-x-0 bottom-0 px-6 py-4 flex items-end justify-between"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(20,20,19,0) 0%, rgba(20,20,19,0.72) 100%)',
                      }}
                    >
                      <div className="text-base sm:text-xl font-semibold text-white">
                        {banner.title}
                      </div>
                    </div>
                  )}
                </a>
              ))}
            </div>

            {banners.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setBannerIdx((prev) => (prev - 1 + banners.length) % banners.length)
                  }
                  aria-label="Previous banner"
                  className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-white/95 hover:bg-white text-[#141413] shadow-md flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => setBannerIdx((prev) => (prev + 1) % banners.length)}
                  aria-label="Next banner"
                  className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-white/95 hover:bg-white text-[#141413] shadow-md flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={1.75} />
                </button>
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/35 backdrop-blur-xs px-2.5 py-1.5 rounded-full">
                  {banners.map((b, i) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBannerIdx(i)}
                      aria-label={`Go to banner ${i + 1}`}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        i === bannerIdx ? 'w-5 bg-[#E85D04]' : 'w-1.5 bg-white/70'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-[#1C1917] text-white p-10 sm:p-14">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight max-w-xl">
              Reliable fiber internet built for homes and studios
            </h1>
            <p className="mt-3 text-[#D6D3CD] max-w-xl">{settings.brand_tagline}</p>
          </div>
        )}

        {/* Compact Spec Bar */}
        <div className="mt-5 bg-[#FAF9F6] border border-slate-200/80 rounded-xl px-6 py-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-[#8A8882]">Plans starting at</div>
            <div className="mt-0.5 text-base font-semibold font-mono-num text-[#141413]">
              {currency}
              {plans[0]?.price || 499}/mo
            </div>
          </div>
          <div>
            <div className="text-xs text-[#8A8882]">Top symmetrical speed</div>
            <div className="mt-0.5 text-base font-semibold font-mono-num text-[#141413]">
              {plans[plans.length - 1]?.speed_mbps || 1000} Mbps
            </div>
          </div>
          <div>
            <div className="text-xs text-[#8A8882]">Monthly data policy</div>
            <div className="mt-0.5 text-base font-semibold text-[#141413]">Unlimited</div>
          </div>
          <div>
            <div className="text-xs text-[#8A8882]">Support desk</div>
            <div className="mt-0.5 text-sm sm:text-base font-semibold font-mono-num text-[#141413] whitespace-nowrap">
              {settings.support_phone}
            </div>
          </div>
        </div>
      </section>

      {/* Broadband Plans (Warm Orange Theme + Horizontal Swipeable Row) */}
      <section id="plans" className="py-12 sm:py-16 bg-[#FFF6EE] border-y border-[#E85D04]/15 w-full">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full">
        <div className="text-center max-w-2xl mx-auto">
          <p className="text-xs font-medium text-[#D95306]">Prepaid Fiber Plans</p>
          <h2 className="mt-1.5 text-3xl sm:text-4xl font-semibold tracking-tight text-[#141413]">
            Get more. Pay less.
          </h2>
          <p className="mt-2 text-sm sm:text-base text-[#575652]">
            Prepaid unlimited data plans with zero throttling. Choose a longer tenure for lower monthly rates.
          </p>

          {/* Tenure Pills + Category Pills with Sliding Pill Indicator */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <SlidingPillGroup
              options={TENURE_OPTIONS}
              activeValue={selectedMonths}
              onChange={setSelectedMonths}
              containerClass="bg-[#FFF2EA] border border-[#D95306]/20"
              activeTextClass="text-white"
              inactiveTextClass="text-[#141413] hover:text-[#D95306]"
            />
            <SlidingPillGroup
              options={CATEGORY_OPTIONS}
              activeValue={planCategory}
              onChange={setPlanCategory}
              containerClass="bg-[#F3F1EC] border border-black/[0.08]"
              activeTextClass="text-white"
              inactiveTextClass="text-[#141413] hover:text-[#D95306]"
            />
          </div>

          {/* Included Perks Strip */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-[#575652]">
            {[
              'Prepaid unlimited data',
              'Wi-Fi router/modem included',
              'Free installation',
              `${currency}1,500 refundable router deposit`,
            ].map((perk) => (
              <span key={perk} className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#16A34A]" strokeWidth={2} />
                <span>{perk}</span>
              </span>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="mt-10 grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-96 rounded-2xl bg-[#EEECE6] animate-pulse" />
            ))}
          </div>
        ) : planCategory === 'wifi_ott' || planCategory === 'iptv' ? (
          <div className="mt-10 max-w-2xl mx-auto bg-white border border-black/[0.08] rounded-2xl p-8 text-center space-y-4">
            <span className="inline-block text-xs font-semibold px-3 py-1 rounded-full bg-[#FFF2EA] text-[#D95306]">
              Coming Soon
            </span>
            <h3 className="text-2xl font-semibold text-[#141413]">
              {planCategory === 'wifi_ott' ? 'Wi-Fi + OTT Plans' : 'IPTV Broadband Plans'} — Coming Soon
            </h3>
            <p className="text-sm text-[#575652]">
              We are finalizing our {planCategory === 'wifi_ott' ? 'Wi-Fi + OTT' : 'IPTV'} packages. In the meantime, you can choose from our high-speed Wi-Fi Only and Truly Unlimited prepaid fiber plans.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setPlanCategory('wifi_only')}
                className="bg-[#E85D04] hover:bg-[#D95306] text-white text-sm font-medium px-5 py-2.5 rounded-full cursor-pointer"
              >
                View Wi-Fi Only Plans
              </button>
              <a
                href="#get-connected"
                className="text-sm font-medium text-[#141413] hover:text-[#D95306]"
              >
                Notify me when launched →
              </a>
            </div>
          </div>
        ) : (
          (() => {
            const monthsText = selectedMonths === 1 ? '1 Month' : `${selectedMonths} Months`;
            const whatsappNum = String(settings.support_phone || '').replace(/[^0-9]/g, '');

            const standardPlans = plans
              .filter((p) => !p.is_truly_unlimited && (p.category || 'wifi_only') === 'wifi_only')
              .filter((p) => {
                const tiers = p.pricing_tiers || {};
                const val = tiers[String(selectedMonths)];
                return val !== undefined && val !== null && val !== '';
              });

            const unlimitedPlans = plans
              .filter((p) => p.is_truly_unlimited)
              .filter((p) => {
                const tiers = p.pricing_tiers || {};
                const val = tiers[String(selectedMonths)];
                return val !== undefined && val !== null && val !== '';
              });

            const renderPlanCard = (plan) => {
              const tiers = plan.pricing_tiers || {};
              const monthlyRate = Number(tiers[String(selectedMonths)] ?? plan.price);
              const totalPay = monthlyRate * selectedMonths;
              const isComingSoon = Boolean(plan.is_coming_soon);

              return (
                <div
                  key={plan.id}
                  className={`relative flex flex-col rounded-2xl bg-white p-5 transition-colors w-[290px] shrink-0 snap-start ${
                    plan.is_popular || plan.router_badge === 'Affordable'
                      ? 'border-2 border-[#E85D04] shadow-sm'
                      : 'border border-[#E85D04]/20'
                  }`}
                >
                  {plan.router_badge && (
                    <div className="absolute -top-2.5 right-4 bg-[#E85D04] text-white text-[10px] font-semibold px-2.5 py-0.5 rounded-full">
                      {plan.router_badge}
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-2xl font-semibold font-mono-num text-[#141413]">
                        {plan.speed_mbps} Mbps
                      </div>
                      <div className="text-xs text-[#575652] mt-0.5">
                        {settings.brand_name} {plan.speed_mbps} · {monthsText}
                      </div>
                    </div>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border border-black/10 text-[#575652] shrink-0">
                      {plan.is_truly_unlimited ? 'Truly Unlimited' : 'Wi-Fi Only'}
                    </span>
                  </div>

                  <div
                    key={`${plan.id}-${selectedMonths}`}
                    className="mt-4 pb-4 border-b border-black/[0.06] animate-price-rise min-h-[76px]"
                  >
                    {isComingSoon ? (
                      <>
                        <div className="text-2xl font-semibold text-[#141413]">Coming Soon</div>
                        <div className="mt-1 text-xs text-[#575652]">{plan.tagline}</div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl font-semibold font-mono-num text-[#141413]">
                            {currency}
                            {monthlyRate}
                          </span>
                          <span className="text-xs text-[#575652]">/month + GST</span>
                        </div>
                        <div className="mt-1 text-[11px] font-medium text-[#575652] font-mono-num leading-snug">
                          Total: {currency}
                          {totalPay.toLocaleString()} + GST ({monthsText})
                        </div>
                      </>
                    )}
                  </div>

                  {/* Spec Rows */}
                  <div className="mt-4 space-y-2 text-xs flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#8A8882] shrink-0">Category</span>
                      <span className="font-medium text-[#141413] text-right whitespace-nowrap">
                        {plan.is_truly_unlimited ? 'Truly Unlimited' : 'Wi-Fi Only'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#8A8882] shrink-0">Plan Validity</span>
                      <span className="font-medium text-[#141413] font-mono-num text-right whitespace-nowrap">{monthsText}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#8A8882] shrink-0">High-Speed Data</span>
                      <span className="font-medium text-[#141413] font-mono-num text-right whitespace-nowrap">
                        {plan.data_limit === 'TBA'
                          ? 'TBA'
                          : plan.is_truly_unlimited
                            ? 'Uncapped'
                            : `${plan.data_limit} (Plan Data)`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#8A8882] shrink-0">Speed After FUP</span>
                      <span className="font-medium text-[#141413] font-mono-num text-right whitespace-nowrap">
                        {plan.post_fup_speed || '—'}
                      </span>
                    </div>
                  </div>

                  {!isComingSoon && (
                    <div className="mt-5 space-y-2">
                      <button
                        onClick={() => handleChoosePlan(plan.id, selectedMonths)}
                        className="w-full py-2.5 px-4 rounded-full font-medium text-sm bg-[#E85D04] hover:bg-[#D95306] text-white transition-[background-color,transform] duration-150 active:scale-[0.98] cursor-pointer"
                      >
                        Get Connected
                      </button>
                      {whatsappNum && (
                        <a
                          href={`https://wa.me/${whatsappNum}?text=${encodeURIComponent(
                            `Hi, I am interested in ${settings.brand_name} ${plan.speed_mbps} Mbps (${monthsText}) at ${currency}${monthlyRate}/mo.`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-center text-xs font-medium text-[#16A34A] hover:underline"
                        >
                          Or ask on WhatsApp
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            };

            return (
              <div className="mt-10 space-y-12">
                {/* Wi-Fi Only Horizontal Swipeable Row */}
                <div>
                  <div className="mb-4 flex items-end justify-between gap-4">
                    <div>
                      <h3 className="text-xl font-semibold text-[#141413]">
                        Wi-Fi Only Broadband Plans ({monthsText})
                      </h3>
                      <p className="text-xs text-[#575652] mt-0.5">
                        Swipe left or right to compare all speeds ({standardPlans.length} plans). Post-FUP speeds apply after high-speed data allowance.
                      </p>
                    </div>
                    <div className="hidden sm:flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          plansRowRef.current?.scrollBy({ left: -310, behavior: 'smooth' })
                        }
                        aria-label="Scroll plans left"
                        className="w-9 h-9 rounded-full bg-white border border-[#E85D04]/25 text-[#141413] hover:bg-[#E85D04] hover:text-white flex items-center justify-center transition-colors cursor-pointer shadow-xs"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          plansRowRef.current?.scrollBy({ left: 310, behavior: 'smooth' })
                        }
                        aria-label="Scroll plans right"
                        className="w-9 h-9 rounded-full bg-white border border-[#E85D04]/25 text-[#141413] hover:bg-[#E85D04] hover:text-white flex items-center justify-center transition-colors cursor-pointer shadow-xs"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div
                    ref={plansRowRef}
                    className="flex gap-4 sm:gap-5 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-smooth pt-4 pb-3 -mx-1 px-1"
                  >
                    {standardPlans.map(renderPlanCard)}
                  </div>
                </div>

                {/* Truly Unlimited Section */}
                <div className="pt-8 border-t border-black/[0.08]">
                  <div className="mb-5">
                    <div className="text-xs font-medium text-[#16A34A]">
                      Truly Unlimited — No FUP
                    </div>
                    <h3 className="text-xl font-semibold text-[#141413] mt-0.5">
                      Truly Unlimited Broadband Plans ({monthsText})
                    </h3>
                    <p className="text-xs text-[#575652] mt-0.5">
                      Uncapped data with zero fair-usage throttling. Available in 1 Month (75 &amp; 100 Mbps) and 3 Months (100 Mbps).
                    </p>
                  </div>
                  {unlimitedPlans.length === 0 ? (
                    <div className="bg-white border border-black/[0.08] rounded-xl p-6 text-center text-sm text-[#575652]">
                      No Truly Unlimited plans are configured for {monthsText}. Switch to{' '}
                      <button
                        type="button"
                        onClick={() => setSelectedMonths(1)}
                        className="text-[#D95306] font-medium hover:underline cursor-pointer"
                      >
                        1 Month
                      </button>{' '}
                      or{' '}
                      <button
                        type="button"
                        onClick={() => setSelectedMonths(3)}
                        className="text-[#D95306] font-medium hover:underline cursor-pointer"
                      >
                        3 Months
                      </button>{' '}
                      to view Truly Unlimited plans.
                    </div>
                  ) : (
                    <div className="flex gap-4 sm:gap-5 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-smooth pt-4 pb-2 -mx-1 px-1">
                      {unlimitedPlans.map(renderPlanCard)}
                    </div>
                  )}
                </div>

                {/* Coming Soon Teaser for Wi-Fi + OTT & IPTV when viewing All Plans */}
                {planCategory === 'all' && (
                  <div className="grid sm:grid-cols-2 gap-4 pt-4">
                    <div className="bg-white border border-black/[0.08] rounded-2xl p-5 flex items-center justify-between gap-4">
                      <div>
                        <span className="text-[11px] font-semibold text-[#D95306]">Coming Soon</span>
                        <div className="font-semibold text-base text-[#141413] mt-0.5">
                          Wi-Fi + OTT Bundles
                        </div>
                        <div className="text-xs text-[#575652]">
                          Combined broadband &amp; streaming packages launching soon.
                        </div>
                      </div>
                      <span className="text-xs font-medium px-3 py-1 rounded-full bg-[#F3F1EC] text-[#575652] shrink-0">
                        Coming Soon
                      </span>
                    </div>
                    <div className="bg-white border border-black/[0.08] rounded-2xl p-5 flex items-center justify-between gap-4">
                      <div>
                        <span className="text-[11px] font-semibold text-[#D95306]">Coming Soon</span>
                        <div className="font-semibold text-base text-[#141413] mt-0.5">
                          IPTV Broadband Plans
                        </div>
                        <div className="text-xs text-[#575652]">
                          High-speed fiber with IPTV channel add-ons launching soon.
                        </div>
                      </div>
                      <span className="text-xs font-medium px-3 py-1 rounded-full bg-[#F3F1EC] text-[#575652] shrink-0">
                        Coming Soon
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        )}
        </div>
      </section>

      {/* Network & Hardware Section */}
      <section id="network" className="py-20 bg-[#F3F1EC] border-y border-black/[0.07]">
        <div className="max-w-7xl mx-auto px-6 space-y-14">
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold tracking-tight text-[#141413]">
              Built for steady daily performance
            </h2>
            <p className="mt-2 text-[#575652]">
              We manage our own local fiber distribution and support desk so issues get resolved by an engineer on-site.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {NETWORK_CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white border border-black/[0.08] rounded-xl p-6 space-y-3"
                >
                  <Icon className="w-5 h-5 text-[#575652]" strokeWidth={1.5} />
                  <h3 className="font-semibold text-base text-[#141413]">{item.title}</h3>
                  <p className="text-sm text-[#575652] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>

          {/* Streaming & Everyday Use */}
          <div className="pt-6 border-t border-black/[0.08]">
            <h3 className="text-xl font-semibold text-[#141413]">
              Ready for streaming, gaming, and remote work
            </h3>
            <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {HOME_USE_CASES.map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.title} className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#8A8882]">
                      <Icon className="w-4 h-4 text-[#575652]" strokeWidth={1.5} />
                      <span>{card.label}</span>
                    </div>
                    <div className="font-semibold text-sm text-[#141413]">{card.title}</div>
                    <p className="text-sm text-[#575652] leading-relaxed">{card.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* How Installation Works + Coverage Areas */}
      <section id="coverage" className="py-16 sm:py-20 max-w-7xl mx-auto px-4 sm:px-6 w-full space-y-16">
        <div>
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold tracking-tight text-[#141413]">
              How getting connected works
            </h2>
            <p className="mt-2 text-[#575652]">
              From checking feasibility at your address to testing Wi-Fi in your living room, setup is handled by our own local team.
            </p>
          </div>
          <div className="mt-8 grid md:grid-cols-3 gap-6">
            {INSTALLATION_STEPS.map((item) => (
              <div
                key={item.step}
                className="bg-white border border-black/[0.08] rounded-2xl p-6 space-y-3"
              >
                <div className="text-xs font-mono-num font-semibold text-[#D95306]">
                  Step {item.step}
                </div>
                <h3 className="text-base font-semibold text-[#141413]">{item.title}</h3>
                <p className="text-sm text-[#575652] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Coverage Localities */}
        <div className="bg-[#FAF9F6] border border-black/[0.08] rounded-2xl p-7 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#D95306]">
              <MapPin className="w-4 h-4" strokeWidth={1.5} />
              <span>Active fiber coverage</span>
            </div>
            <h3 className="text-2xl font-semibold text-[#141413]">
              Neighborhoods with ready FTTH lines
            </h3>
            <p className="text-sm text-[#575652]">
              Fiber distribution boxes are live in the areas below. If your street is adjacent, submit your address for a quick feasibility check.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 lg:max-w-md lg:justify-end">
            {String(settings.service_areas || '')
              .split(',')
              .map((area) => area.trim())
              .filter(Boolean)
              .map((area) => (
                <span
                  key={area}
                  className="px-3.5 py-1.5 rounded-lg bg-white border border-black/[0.08] text-sm font-medium text-[#141413]"
                >
                  {area}
                </span>
              ))}
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions */}
      <section id="faq" className="py-16 bg-[#F3F1EC] border-t border-black/[0.07]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-xl mx-auto mb-10">
            <h2 className="text-3xl font-semibold tracking-tight text-[#141413]">
              Frequently asked questions
            </h2>
            <p className="mt-2 text-sm text-[#575652]">
              Clear answers on data policies, installation timelines, routers, and billing.
            </p>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={item.q}
                  className="bg-white border border-black/[0.08] rounded-xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <span className="font-medium text-sm sm:text-base text-[#141413]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#575652] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.75}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-4 text-sm text-[#575652] leading-relaxed border-t border-black/[0.05] pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Subscriber Lookup & Connection Request */}
      <section className="py-20 sm:py-24 max-w-7xl mx-auto px-6 w-full grid lg:grid-cols-12 gap-10">
        {/* Existing Customer Plan Lookup */}
        <div id="check-plan" className="lg:col-span-5">
          <div className="bg-white border border-black/[0.08] rounded-2xl p-7 h-full flex flex-col">
            <div className="flex items-center gap-2 text-sm font-medium text-[#575652]">
              <Search className="w-4 h-4" strokeWidth={1.5} />
              <span>Subscriber lookup</span>
            </div>
            <h3 className="mt-2 text-2xl font-semibold text-[#141413]">
              Check your active plan and bill
            </h3>
            <p className="mt-2 text-sm text-[#575652]">
              For privacy, enter <strong className="text-[#141413]">both</strong> your Customer ID and registered phone number.
            </p>

            <form onSubmit={handleLookup} className="mt-5 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  placeholder="Customer ID (e.g. NF-1001)"
                  className="rounded-lg border border-black/15 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                />
                <input
                  type="tel"
                  required
                  value={lookupPhone}
                  onChange={(e) => setLookupPhone(e.target.value)}
                  placeholder="Registered phone"
                  className="rounded-lg border border-black/15 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onNavigateQuickPay}
                  className="text-xs font-medium text-[#D95306] hover:underline cursor-pointer"
                >
                  Or sign in to Quick Pay Portal →
                </button>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="bg-[#141413] hover:bg-[#2A2927] text-white font-medium text-sm px-5 py-2.5 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  {lookupLoading ? 'Checking...' : 'Verify & Check'}
                </button>
              </div>
            </form>

            {lookupError && (
              <div className="mt-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
                <span>{lookupError}</span>
              </div>
            )}

            {lookupCustomer && (
              <div className="mt-5 p-5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-mono-num text-[#575652]">
                      {lookupCustomer.customer_code}
                    </div>
                    <div className="font-semibold text-[#141413]">{lookupCustomer.name}</div>
                  </div>
                  <span
                    className={`text-xs font-medium px-2.5 py-0.5 rounded-full capitalize ${
                      lookupCustomer.status === 'active'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {lookupCustomer.status}
                  </span>
                </div>

                <div className="pt-3 border-t border-black/[0.06] grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-xs text-[#8A8882]">Active plan</div>
                    <div className="font-medium text-[#141413]">
                      {lookupCustomer.plan_name || 'Custom'} ({lookupCustomer.speed_mbps || 0} Mbps)
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#8A8882]">Next due date</div>
                    <div className="font-medium font-mono-num text-[#141413]">
                      {lookupCustomer.next_due_date}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#8A8882]">Payment status</div>
                    <div
                      className={`font-medium capitalize text-sm ${
                        lookupCustomer.payment_status === 'paid'
                          ? 'text-emerald-700'
                          : lookupCustomer.payment_status === 'overdue'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {lookupCustomer.payment_status}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#8A8882]">Amount due</div>
                    <div className="font-medium font-mono-num text-[#141413]">
                      {currency}
                      {lookupCustomer.amount_due}
                    </div>
                  </div>
                </div>
                {lookupCustomer.upcoming_plan_id && (
                  <div className="pt-2 border-t border-black/[0.06] text-xs text-indigo-700 font-medium">
                    Upcoming Upgrade: {lookupCustomer.upcoming_plan_name} ({lookupCustomer.upcoming_speed_mbps} Mbps) starting {lookupCustomer.next_due_date}
                    {lookupCustomer.upcoming_plan_paid ? ` · Paid (${lookupCustomer.upcoming_plan_months}m advance)` : ''}
                  </div>
                )}
              </div>
            )}

            <div className="mt-auto pt-6 text-xs text-[#575652] flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#8A8882] shrink-0 mt-0.5" strokeWidth={1.5} />
              <span>Active coverage: {settings.service_areas}</span>
            </div>
          </div>
        </div>

        {/* New Connection / Customer Interest Form */}
        <div id="get-connected" className="lg:col-span-7">
          <div className="bg-white border border-black/[0.08] rounded-2xl p-7 sm:p-8">
            <h3 className="text-2xl font-semibold text-[#141413]">
              Request a new fiber connection
            </h3>
            <p className="mt-1.5 text-sm text-[#575652]">
              Select your preferred plan and share your installation address. Our local team will confirm fiber feasibility and schedule setup.
            </p>

            {submitResult && (
              <div className="mt-5 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700" strokeWidth={1.5} />
                <div>
                  <div className="font-medium">Request received</div>
                  <div>{submitResult}</div>
                </div>
              </div>
            )}

            {submitError && (
              <div className="mt-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
                <AlertCircle className="w-5 h-5 shrink-0" strokeWidth={1.5} />
                <span>{submitError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitLead} className="mt-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1.5">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Rahul Mehta"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1.5">
                    Phone or WhatsApp
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="9876543210"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1.5">
                    Preferred plan
                  </label>
                  <select
                    value={selectedPlanId}
                    onChange={(e) => setSelectedPlanId(e.target.value)}
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                  >
                    <option value="">Help me choose</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.speed_mbps} Mbps — {currency}
                        {p.price}/{p.billing_cycle})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1.5">
                    Area or locality
                  </label>
                  <input
                    type="text"
                    value={form.area}
                    onChange={(e) => setForm({ ...form, area: e.target.value })}
                    placeholder="Indiranagar"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1.5">
                    Email address
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="rahul@example.com"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#141413] mb-1.5">
                    Installation notes
                  </label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Preferred time for callback"
                    className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#141413] mb-1.5">
                  Installation address
                </label>
                <textarea
                  rows={2}
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Flat or house number, building, street"
                  className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D95306]"
                />
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs text-[#575652]">
                  {selectedPlanObj
                    ? `Selected: ${selectedPlanObj.name} (${currency}${selectedPlanObj.price}/${selectedPlanObj.billing_cycle})`
                    : 'No upfront payment required'}
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 bg-[#D95306] hover:bg-[#B84302] text-white font-medium text-sm px-6 py-3 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Submit request'}
                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-[#1C1917] text-[#A8A59E] border-t border-black/10">
        <div className="max-w-7xl mx-auto px-6 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div>
            <div className="flex items-center gap-2.5 text-white font-semibold text-base">
              <img
                src="/CityFiber.png"
                alt={settings.brand_name}
                className="h-9 w-auto object-contain bg-white/95 rounded-md px-2 py-1"
              />
            </div>
            <p className="mt-2 text-sm text-[#8A8882]">{settings.brand_tagline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm">
            <span className="inline-flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#8A8882]" strokeWidth={1.5} />
              <span className="font-mono-num">{settings.support_phone}</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#8A8882]" strokeWidth={1.5} />
              <span>{settings.support_email}</span>
            </span>
            <button
              onClick={() => onNavigateLegal && onNavigateLegal('terms')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Terms &amp; Conditions
            </button>
            <button
              onClick={() => onNavigateLegal && onNavigateLegal('privacy')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              onClick={() => onNavigateLegal && onNavigateLegal('refund')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Refund Policy
            </button>
            <button
              onClick={onNavigateAdmin}
              className="text-white hover:text-[#F5A36C] transition-colors cursor-pointer"
            >
              Admin portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
