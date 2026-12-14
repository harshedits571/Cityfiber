import React, { useEffect, useState } from 'react';
import {
  Wifi,
  ArrowLeft,
  Check,
  MapPin,
  Calendar,
  Phone,
  CheckCircle2,
  AlertCircle,
  Navigation,
  Home,
} from 'lucide-react';
import { api } from '../api';
import { calcWithGst, getGstRate, isGstEnabled } from '../utils/gst';

export default function BookConnectionPage({
  initialPlanId,
  initialMonths = 3,
  onBackHome,
  onNavigateLegal,
}) {
  const [settings, setSettings] = useState({
    brand_name: 'CityFiber',
    currency_symbol: '₹',
    support_phone: '+91 98765 43210',
  });
  const [plans, setPlans] = useState([]);
  const [planId, setPlanId] = useState(initialPlanId ? String(initialPlanId) : '');
  const [months, setMonths] = useState(initialMonths || 3);

  const [form, setForm] = useState({
    name: '',
    phone: '',
    alternate_phone: '',
    email: '',
    property_type: 'Apartment / Flat',
    flat_floor: '',
    building: '',
    address: '',
    area: '',
    landmark: '',
    pincode: '',
    map_link: '',
    preferred_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    preferred_slot: 'Morning (9 AM - 12 PM)',
    notes: '',
  });

  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedLead, setSubmittedLead] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getPublicConfig()
      .then((data) => {
        if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
        if (data.plans?.length) {
          setPlans(data.plans);
          if (!planId) {
            const pop = data.plans.find((p) => p.is_popular) || data.plans[0];
            if (pop) setPlanId(String(pop.id));
          }
        }
      })
      .catch(() => {});
  }, [planId]);

  const currency = settings.currency_symbol || '₹';
  const selectedPlan = plans.find((p) => String(p.id) === String(planId));
  const tiers = selectedPlan?.pricing_tiers || {};
  const monthlyRate = selectedPlan
    ? Number(tiers[String(months)] ?? selectedPlan.price)
    : 0;
  const totalPay = monthlyRate * months;

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError('GPS location is not supported in this browser.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setForm((prev) => ({
          ...prev,
          map_link: `https://maps.google.com/?q=${lat},${lng}`,
        }));
        setLocating(false);
      },
      () => {
        setError('Could not read GPS location. You can paste a Google Maps link or enter your landmark.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const allowedPins = String(settings.serviceable_pincodes || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const enteredPin = String(form.pincode || '').trim();
  const isPinBlocked =
    allowedPins.length > 0 && enteredPin.length >= 6 && !allowedPins.includes(enteredPin);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isPinBlocked) {
      setError(
        `Fiber connection is currently not available for PIN code ${enteredPin}. Serviceable PIN codes: ${allowedPins.join(', ')}.`
      );
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await api.submitLead({
        ...form,
        plan_id: planId ? Number(planId) : null,
        tenure_months: months,
      });
      setSubmittedLead(res.lead);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#141413] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt={settings.brand_name}
              className="w-8 h-8 rounded-lg object-contain shrink-0"
            />
            <div>
              <div className="font-semibold text-base text-[#141413]">
                {settings.brand_name}
              </div>
              <div className="text-xs text-[#8A8882]">New Fiber Connection Request</div>
            </div>
          </div>

          <button
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#575652] hover:text-[#141413] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to plans
          </button>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 flex-1">
        {submittedLead ? (
          <div className="max-w-2xl mx-auto bg-white border border-black/[0.08] rounded-2xl p-8 text-center space-y-5 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-semibold text-[#141413]">
              Connection Request Confirmed
            </h1>
            <p className="text-sm text-[#575652] leading-relaxed">
              Thank you, <span className="font-semibold text-[#141413]">{submittedLead.name}</span>. Your installation request has been sent to our local engineering team. We will call you on{' '}
              <span className="font-mono-num font-semibold text-[#141413]">{submittedLead.phone}</span>{' '}
              to confirm your fiber drop slot.
            </p>

            <div className="bg-[#FAF9F6] border border-black/[0.08] rounded-xl p-5 text-left text-sm space-y-2">
              <div className="flex justify-between">
                <span className="text-[#8A8882]">Selected plan</span>
                <span className="font-medium text-[#141413]">
                  {submittedLead.plan_name || 'Consultation'} ({months === 1 ? '1 month' : `${months} months`})
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#8A8882] shrink-0">Location</span>
                <span className="font-medium text-[#141413] text-right">
                  {submittedLead.address}
                </span>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <button
                onClick={onBackHome}
                className="bg-[#141413] hover:bg-[#2A2927] text-white text-sm font-medium px-6 py-2.5 rounded-lg cursor-pointer"
              >
                Return to homepage
              </button>
            </div>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Selected Plan & Tenure Summary */}
            <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
              <div className="bg-white border border-black/[0.08] rounded-2xl p-6 space-y-5">
                <div>
                  <div className="text-xs font-medium text-[#D95306]">Selected plan</div>
                  <h2 className="text-xl font-semibold text-[#141413] mt-1">
                    {selectedPlan ? `${selectedPlan.speed_mbps} Mbps · ${selectedPlan.name}` : 'Choose a plan'}
                  </h2>
                  {selectedPlan && (
                    <div className="text-xs text-[#575652] mt-0.5">
                      Prepaid Fiber Plan · {selectedPlan.data_limit}
                    </div>
                  )}
                </div>

                {/* Change Plan or Tenure */}
                <div className="space-y-3 pt-3 border-t border-black/[0.06] text-sm">
                  <div>
                    <label className="block text-xs font-medium text-[#575652] mb-1">
                      Plan
                    </label>
                    <select
                      value={planId}
                      onChange={(e) => setPlanId(e.target.value)}
                      className="w-full rounded-lg border border-black/15 px-3 py-2 bg-white text-sm"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.speed_mbps} Mbps)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#575652] mb-1">
                      Billing tenure
                    </label>
                    <select
                      value={months}
                      onChange={(e) => setMonths(Number(e.target.value))}
                      className="w-full rounded-lg border border-black/15 px-3 py-2 bg-white text-sm"
                    >
                      <option value={12}>12 months (Best savings)</option>
                      <option value={9}>9 months</option>
                      <option value={6}>6 months</option>
                      <option value={3}>3 months</option>
                      <option value={1}>1 month</option>
                    </select>
                  </div>
                </div>

                {selectedPlan && (
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-black/[0.06] space-y-1.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-[#575652]">Monthly rate</span>
                      <span className="text-lg font-semibold font-mono-num text-[#141413]">
                        {currency}
                        {monthlyRate}/mo {isGstEnabled(settings) ? '+ GST' : ''}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-[#575652]">
                        Base ({months === 1 ? '1 month' : `${months} months`})
                      </span>
                      <span className="text-sm font-medium font-mono-num text-[#575652]">
                        {currency}
                        {totalPay.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between pt-1.5 border-t border-black/[0.06]">
                      <span className="text-xs font-semibold text-[#141413]">
                        Total Payable {isGstEnabled(settings) ? `(incl. ${getGstRate(settings)}% GST)` : '(No GST)'}
                      </span>
                      <span className="text-base font-bold font-mono-num text-[#D95306]">
                        {currency}
                        {calcWithGst(totalPay, isGstEnabled(settings), getGstRate(settings)).toLocaleString()}
                      </span>
                    </div>
                  </div>
                )}

                {selectedPlan?.benefits?.length > 0 && (
                  <ul className="space-y-2 pt-2 border-t border-black/[0.06]">
                    {selectedPlan.benefits.map((b, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-[#575652]">
                        <Check className="w-3.5 h-3.5 text-[#D95306] shrink-0 mt-0.5" strokeWidth={2} />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="bg-white border border-black/[0.08] rounded-xl p-4 text-xs text-[#575652] flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#D95306] shrink-0" />
                <span>
                  Need help before booking? Call{' '}
                  <span className="font-mono-num font-semibold text-[#141413]">
                    {settings.support_phone}
                  </span>
                </span>
              </div>
            </div>

            {/* Right Column: Complete Installation & Location Details Form */}
            <div className="lg:col-span-8 bg-white border border-black/[0.08] rounded-2xl p-6 sm:p-8">
              <h1 className="text-2xl font-semibold text-[#141413]">
                Complete installation details
              </h1>
              <p className="mt-1 text-sm text-[#575652]">
                Provide your exact doorstep address and preferred schedule so our technician can reach your location and start installation right away.
              </p>

              {error && (
                <div className="mt-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-6">
                {/* 1. Contact Details */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#141413] border-b border-black/[0.06] pb-2">
                    <Phone className="w-4 h-4 text-[#D95306]" />
                    <span>1. Contact information</span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Full name *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        placeholder="e.g. Rahul Mehta"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Primary phone / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        required
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        placeholder="9876543210"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Alternate phone (optional)
                      </label>
                      <input
                        type="tel"
                        value={form.alternate_phone}
                        onChange={(e) => setForm({ ...form, alternate_phone: e.target.value })}
                        placeholder="Backup contact number"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Email address (for bills &amp; Quick Pay)
                      </label>
                      <input
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        placeholder="rahul@example.com"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Exact Installation Location */}
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                      <Home className="w-4 h-4 text-[#D95306]" />
                      <span>2. Exact installation address</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleUseGps}
                      disabled={locating}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D95306] hover:underline cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      {locating ? 'Getting GPS...' : 'Pin my current GPS location'}
                    </button>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Property type
                      </label>
                      <select
                        value={form.property_type}
                        onChange={(e) => setForm({ ...form, property_type: e.target.value })}
                        className="w-full rounded-lg border border-black/15 px-3 py-2.5 text-sm bg-white"
                      >
                        <option value="Apartment / Flat">Apartment / Flat</option>
                        <option value="Independent House">Independent House</option>
                        <option value="Office / Shop">Office / Shop</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Flat / House No. &amp; Floor *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.flat_floor}
                        onChange={(e) => setForm({ ...form, flat_floor: e.target.value })}
                        placeholder="e.g. Flat 402, 4th Floor"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Building / Society name *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.building}
                        onChange={(e) => setForm({ ...form, building: e.target.value })}
                        placeholder="e.g. Palm Grove Apts"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Street / Road / Colony *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                        placeholder="e.g. 12th Main Road, 2nd Cross"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Area / Locality *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.area}
                        onChange={(e) => setForm({ ...form, area: e.target.value })}
                        placeholder="e.g. Indiranagar"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Nearest landmark *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.landmark}
                        onChange={(e) => setForm({ ...form, landmark: e.target.value })}
                        placeholder="e.g. Near Metro Pillar 42"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Pincode *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.pincode}
                        onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                        placeholder="560038"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#E85D04]"
                      />
                      {isPinBlocked && (
                        <div className="text-[11px] text-rose-700 font-medium mt-1">
                          Not available in {enteredPin}. Available: {allowedPins.join(', ')}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Google Maps link (optional)
                      </label>
                      <input
                        type="text"
                        value={form.map_link}
                        onChange={(e) => setForm({ ...form, map_link: e.target.value })}
                        placeholder="https://maps.google.com/..."
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Installation Schedule */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#141413] border-b border-black/[0.06] pb-2">
                    <Calendar className="w-4 h-4 text-[#D95306]" />
                    <span>3. Preferred installation schedule</span>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Preferred date
                      </label>
                      <input
                        type="date"
                        value={form.preferred_date}
                        onChange={(e) => setForm({ ...form, preferred_date: e.target.value })}
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Time slot
                      </label>
                      <select
                        value={form.preferred_slot}
                        onChange={(e) => setForm({ ...form, preferred_slot: e.target.value })}
                        className="w-full rounded-lg border border-black/15 px-3 py-2.5 text-sm bg-white"
                      >
                        <option value="Morning (9 AM - 12 PM)">Morning (9 AM - 12 PM)</option>
                        <option value="Afternoon (12 PM - 4 PM)">Afternoon (12 PM - 4 PM)</option>
                        <option value="Evening (4 PM - 7 PM)">Evening (4 PM - 7 PM)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#575652] mb-1">
                        Notes for technician
                      </label>
                      <input
                        type="text"
                        value={form.notes}
                        onChange={(e) => setForm({ ...form, notes: e.target.value })}
                        placeholder="e.g. Call before arriving"
                        className="w-full rounded-lg border border-black/15 px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-black/[0.06] space-y-4">
                  <label className="flex items-start gap-2.5 text-xs text-[#575652] cursor-pointer">
                    <input type="checkbox" required className="mt-0.5 accent-[#E85D04]" />
                    <span>
                      I agree to the{' '}
                      <button
                        type="button"
                        onClick={() => onNavigateLegal && onNavigateLegal('terms')}
                        className="text-[#D95306] font-medium hover:underline cursor-pointer"
                      >
                        Terms &amp; Conditions
                      </button>{' '}
                      (including KYC verification, ₹1,500 refundable router security deposit, 1-month prior written cancellation notice, and equipment return conditions) and{' '}
                      <button
                        type="button"
                        onClick={() => onNavigateLegal && onNavigateLegal('privacy')}
                        className="text-[#D95306] font-medium hover:underline cursor-pointer"
                      >
                        Privacy Policy
                      </button>
                      .
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <span className="text-xs text-[#575652]">
                      Plan payment is collected after feasibility &amp; KYC verification.
                    </span>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="bg-[#E85D04] hover:bg-[#D95306] text-white font-medium px-7 py-3 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-60 active:scale-[0.98]"
                    >
                      {submitting ? 'Submitting request...' : 'Confirm & Book Installation'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
