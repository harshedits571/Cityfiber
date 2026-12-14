import React, { useEffect, useState } from 'react';
import { Wifi, ArrowLeft, FileText, Shield, RotateCcw, Phone, Mail } from 'lucide-react';
import { api } from '../api';

export default function LegalPage({ docType = 'terms', onNavigate, onBackHome }) {
  const [settings, setSettings] = useState({
    brand_name: 'CityFiber',
    support_phone: '+91 98765 43210',
    support_email: 'support@cityfiber.in',
    service_areas: 'Indiranagar, Koramangala, HSR Layout, Whitefield, Sector 14',
  });

  useEffect(() => {
    api
      .getPublicConfig()
      .then((res) => {
        if (res.settings) setSettings((prev) => ({ ...prev, ...res.settings }));
      })
      .catch(() => {});
  }, []);

  const brand = settings.brand_name || 'CityFiber';

  const tabs = [
    { id: 'terms', label: 'Terms & Conditions', icon: FileText },
    { id: 'privacy', label: 'Privacy Policy', icon: Shield },
    { id: 'refund', label: 'Refund & Cancellation Policy', icon: RotateCcw },
  ];

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#141413] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt={brand}
              className="w-8 h-8 rounded-lg object-contain shrink-0"
            />
            <div>
              <div className="font-semibold text-base text-[#141413]">{brand} Legal Center</div>
              <div className="text-xs text-[#8A8882]">Policies, KYC &amp; Subscriber Terms</div>
            </div>
          </div>

          <button
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#575652] hover:text-[#141413] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to website
          </button>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 grid lg:grid-cols-12 gap-8 flex-1">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3 space-y-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = docType === t.id;
            return (
              <button
                key={t.id}
                onClick={() => onNavigate(t.id)}
                className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-xl text-sm font-medium text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#141413] text-white'
                    : 'bg-white border border-black/[0.08] text-[#575652] hover:text-[#141413]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{t.label}</span>
              </button>
            );
          })}

          <div className="mt-6 bg-white border border-black/[0.08] rounded-xl p-4 text-xs text-[#575652] space-y-2">
            <div className="font-semibold text-[#141413]">Office &amp; Support Desk</div>
            <div className="flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-[#D95306] shrink-0" />
              <span className="font-mono-num">{settings.support_phone}</span>
            </div>
            <div className="flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-[#D95306] shrink-0" />
              <span className="break-all">{settings.support_email}</span>
            </div>
          </div>
        </aside>

        {/* Document Body */}
        <article className="lg:col-span-9 bg-white border border-black/[0.08] rounded-2xl p-6 sm:p-10 space-y-8 leading-relaxed">
          {docType === 'terms' && (
            <>
              <div className="border-b border-black/[0.06] pb-5">
                <div className="text-xs font-medium text-[#D95306]">Subscriber Agreement</div>
                <h1 className="text-3xl font-semibold text-[#141413] mt-1">
                  Terms &amp; Conditions
                </h1>
                <p className="text-xs text-[#8A8882] mt-2">
                  Last updated: December 2026 · Applicable to all {brand} Fiber Broadband subscribers and applicants.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  1. Application &amp; Confirmation
                </h2>
                <p className="text-sm text-[#575652]">
                  When a customer submits an application for a new fiber broadband connection through the {brand} website, Quick Pay portal, or phone desk, our team will contact the applicant via phone or WhatsApp to verify their selected plan, tenure, installation address, and contact details. Submitting an online request is an expression of interest and does not constitute guaranteed service activation until confirmation and technical feasibility are completed.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  2. Site Visit &amp; Technical Feasibility
                </h2>
                <p className="text-sm text-[#575652]">
                  Following telephone confirmation, our field engineering team will conduct an on-site visit to inspect optical fiber availability, nearest distribution box (FDB/FAT) distance, cabling route, and building permissions. Service installation is strictly subject to technical feasibility in the applicant&apos;s locality. If fiber infrastructure is not currently available or feasible at the premises, {brand} reserves the right to decline or waitlist the application without any obligation or charge.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  3. KYC Process &amp; Regulatory Documentation
                </h2>
                <p className="text-sm text-[#575652]">
                  Once technical feasibility is confirmed, the customer must complete the mandatory Know Your Customer (KYC) verification process prior to line activation. Our representative will collect valid identity and address proof—including Aadhaar Card, registered mobile number (for verification), and any additional documentation required under Department of Telecommunications (DoT) / Indian telecom guidelines. The connection will be activated only after accurate KYC verification. Customers must ensure that all submitted details are genuine and keep their registered phone number updated.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  4. Security Deposit &amp; Equipment Ownership
                </h2>
                <p className="text-sm text-[#575652]">
                  At the time of installation, a refundable security deposit of approximately{' '}
                  <span className="font-mono-num font-semibold text-[#141413]">₹1,500</span>{' '}
                  (or the applicable amount specified for the assigned ONT/Wi-Fi router hardware) is collected from the customer. The Wi-Fi router, Optical Network Terminal (ONT), power adapter, and drop fiber accessories supplied under this deposit remain the property of {brand} on a free-to-use basis for the duration of the active subscription.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  5. Billing, Payments &amp; Service Suspension
                </h2>
                <p className="text-sm text-[#575652]">
                  Broadband plans are billed in advance according to the customer&apos;s selected billing cycle (1, 3, 6, 9, or 12 months). Invoices and due dates are visible in the Quick Pay portal. Failure to clear pending dues by the due date may result in temporary disconnection/suspension of the internet line. Upon successful payment, the customer&apos;s connection is queued for reactivation once payment is verified.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  6. Cancellation &amp; Equipment Return Policy
                </h2>
                <ul className="list-disc pl-5 text-sm text-[#575652] space-y-2">
                  <li>
                    <strong className="text-[#141413]">One-Month Prior Written Notice:</strong> To permanently cancel or disconnect a broadband connection, the subscriber must submit a formal written cancellation letter to the {brand} office at least{' '}
                    <strong className="text-[#141413]">one (1) month (30 days) prior</strong> to the intended cancellation date.
                  </li>
                  <li>
                    <strong className="text-[#141413]">Mandatory Equipment Return:</strong> Upon cancellation, the customer must return the broadband router/ONT, power adapter, optical patch cords, and all {brand}-owned equipment to our office or authorized field technician.
                  </li>
                  <li>
                    <strong className="text-[#141413]">Refund Processing Timeline:</strong> After the written cancellation notice period is completed and all equipment is returned and inspected, the eligible security deposit refund will be processed within approximately{' '}
                    <strong className="text-[#141413]">30 days</strong> of cancellation.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  7. Security Deposit Refund Conditions
                </h2>
                <ul className="list-disc pl-5 text-sm text-[#575652] space-y-2">
                  <li>
                    <strong className="text-[#141413]">Eligible for Refund:</strong> The security deposit is fully refundable only if the returned router, ONT, and accessories are in good physical condition—free from physical damage, dents, deep scratches, cracks, liquid spills, burn marks, or unauthorized tampering.
                  </li>
                  <li>
                    <strong className="text-[#141413]">Natural Malfunction or Replacement:</strong> If the router stops working on its own due to an internal hardware fault (without external/physical damage), or if the customer requests a normal router replacement/upgrade, the security deposit remains fully refundable.
                  </li>
                  <li>
                    <strong className="text-[#141413]">Forfeiture for Damaged or Missing Equipment:</strong> If the router, fiber terminal, or accessories are physically damaged, broken, tampered with, or not returned in full, the security deposit will be forfeited in full (or adjusted against replacement cost).
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  8. Acceptable Use, Service Availability &amp; Governing Law
                </h2>
                <p className="text-sm text-[#575652]">
                  Subscribers agree not to use the {brand} connection for unlawful activities, unauthorized reselling/sub-leasing of bandwidth, or network abuse. While we strive for uninterrupted fiber connectivity, temporary maintenance windows, upstream fiber cuts, or force majeure events may occur. These Terms &amp; Conditions are governed by the laws of India and applicable DoT/TRAI regulations.
                </p>
              </section>
            </>
          )}

          {docType === 'privacy' && (
            <>
              <div className="border-b border-black/[0.06] pb-5">
                <div className="text-xs font-medium text-[#D95306]">Data Protection</div>
                <h1 className="text-3xl font-semibold text-[#141413] mt-1">Privacy Policy</h1>
                <p className="text-xs text-[#8A8882] mt-2">
                  Last updated: December 2026 · How {brand} collects, verifies, and protects subscriber information.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">1. Information We Collect</h2>
                <ul className="list-disc pl-5 text-sm text-[#575652] space-y-1.5">
                  <li>
                    <strong className="text-[#141413]">Contact &amp; Account Details:</strong> Full name, primary and alternate phone numbers, email address, and encrypted account password (for Quick Pay portal login and email OTP verification).
                  </li>
                  <li>
                    <strong className="text-[#141413]">Installation Location Details:</strong> Flat/house number, building/society name, street address, locality, landmark, pincode, and optional GPS map pin provided to perform site feasibility and fiber installation.
                  </li>
                  <li>
                    <strong className="text-[#141413]">KYC Documentation:</strong> Aadhaar card and identity/address records collected physically or digitally during onboarding as required by Indian telecom regulations.
                  </li>
                  <li>
                    <strong className="text-[#141413]">Billing &amp; Payment Records:</strong> Plan history, due dates, payment methods, and transaction reference IDs.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">2. How We Use Your Information</h2>
                <p className="text-sm text-[#575652]">
                  Your information is used strictly to confirm connection requests, conduct site feasibility visits, complete mandatory KYC verification, dispatch technicians for installation and maintenance, send email OTPs for account security, process monthly/multi-month billing, and process security deposit refunds upon cancellation.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  3. Data Sharing &amp; Regulatory Compliance
                </h2>
                <p className="text-sm text-[#575652]">
                  {brand} does not sell, rent, or trade customer personal data to third-party marketers. Information may only be shared with authorized field technicians for installation/repair, payment processors when you initiate an online payment, or government/telecom authorities (DoT/TRAI) when legally mandated.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  4. Security, Retention &amp; Your Rights
                </h2>
                <p className="text-sm text-[#575652]">
                  Account passwords are stored using salted cryptographic hashing, and portal sessions use signed authentication tokens. Subscribers may update their phone number and installation address directly in the Quick Pay portal or contact our support desk at{' '}
                  <span className="font-mono-num text-[#141413]">{settings.support_email}</span> to request corrections or account closure after settling dues and returning ISP equipment.
                </p>
              </section>
            </>
          )}

          {docType === 'refund' && (
            <>
              <div className="border-b border-black/[0.06] pb-5">
                <div className="text-xs font-medium text-[#D95306]">Billing &amp; Hardware</div>
                <h1 className="text-3xl font-semibold text-[#141413] mt-1">
                  Refund &amp; Cancellation Policy
                </h1>
                <p className="text-xs text-[#8A8882] mt-2">
                  Last updated: December 2026 · Clear rules for connection cancellation and security deposit refunds.
                </p>
              </div>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  1. Security Deposit (₹1,500)
                </h2>
                <p className="text-sm text-[#575652]">
                  A refundable security deposit of approximately ₹1,500 is collected at installation for the broadband router/ONT and fiber equipment.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  2. Cancellation Notice (1 Month Prior)
                </h2>
                <p className="text-sm text-[#575652]">
                  To cancel your broadband service, you must submit a written cancellation letter to our office at least{' '}
                  <strong className="text-[#141413]">one (1) month prior</strong> to the cancellation date and return all ISP-supplied equipment (router, power adapter, fiber cables).
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  3. 30-Day Refund Timeline &amp; Inspection
                </h2>
                <p className="text-sm text-[#575652]">
                  Refunds are processed within approximately <strong className="text-[#141413]">30 days</strong> after cancellation and equipment return. Full refund is issued when equipment has no physical damage, dents, scratches, or tampering (natural hardware failure or normal router replacement remains eligible). Physically damaged or unreturned equipment forfeits the deposit.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-semibold text-[#141413]">
                  4. Prepaid Subscription Plans
                </h2>
                <p className="text-sm text-[#575652]">
                  Multi-month prepaid plans (3, 6, 9, or 12 months) are discounted for the full tenure and are non-refundable mid-cycle once activated, except where service cannot be delivered due to prolonged technical non-feasibility from our end.
                </p>
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
}
