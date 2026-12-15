import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { calcWithGst, getGstRate, isGstEnabled } from '../utils/gst';
import {
  Wifi,
  LayoutDashboard,
  Users,
  UserPlus,
  CreditCard,
  Sliders,
  LogOut,
  ExternalLink,
  Search,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Clock,
  IndianRupee,
  ArrowRight,
  Trash2,
  Edit3,
  X,
  Lock,
  Sparkles,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Upload,
  TrendingUp,
  Wallet,
  Menu,
  FileText,
  ShieldCheck,
  Router,
  Navigation,
  MessageCircle,
  Download,
  LifeBuoy,
  Package,
  ShieldAlert,
} from 'lucide-react';
import { api, getToken, setToken } from '../api';
import PrepaidInvoiceModal from '../components/PrepaidInvoiceModal.jsx';
import DepositReceiptModal from '../components/DepositReceiptModal.jsx';

function cleanAadhaar(val) {
  return String(val || '').replace(/\D/g, '').slice(0, 12);
}

function getAvailableTenures(plan) {
  const tiers = plan?.pricing_tiers || {};
  const available = Object.entries(tiers)
    .filter(([, price]) => Number(price) > 0)
    .map(([m]) => Number(m))
    .filter((m) => Number.isFinite(m) && m > 0)
    .sort((a, b) => a - b);
  return available.length > 0 ? available : [1];
}

function formatWaPhone(phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

function exportToCsv(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function StatusBadge({ status }) {
  const styles = {
    active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    suspended: 'bg-amber-50 text-amber-700 border-amber-200',
    kyc_pending: 'bg-amber-50 text-amber-800 border-amber-200',
    disconnected: 'bg-slate-100 text-slate-600 border-slate-200',
    paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    overdue: 'bg-rose-50 text-rose-700 border-rose-200',
    new: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    contacted: 'bg-sky-50 text-sky-700 border-sky-200',
    scheduled: 'bg-purple-50 text-purple-700 border-purple-200',
    converted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    archived: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  const cls = styles[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border capitalize ${cls}`}>
      {String(status || '').replace('_', ' ')}
    </span>
  );
}

export default function AdminPortal({ onNavigateHome }) {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(null);
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [tab, setTab] = useState(() => {
    if (typeof window === 'undefined') return 'overview';
    return new URLSearchParams(window.location.search).get('tab') || 'overview';
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);

  // Data states
  const [dashboard, setDashboard] = useState(null);
  const [leads, setLeads] = useState([]);
  const [leadFilter, setLeadFilter] = useState('all');

  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerStatusFilter, setCustomerStatusFilter] = useState('all');
  const [customerPaymentFilter, setCustomerPaymentFilter] = useState('all');

  const [payments, setPayments] = useState([]);
  const [finance, setFinance] = useState({
    summary: {
      totalCollected: 0,
      totalUpstreamShare: 0,
      yourGrossRevenue: 0,
      totalExpenses: 0,
      netProfit: 0,
    },
    categoryBreakdown: [],
    monthlyTrend: [],
    expenses: [],
  });
  const [financeMonth, setFinanceMonth] = useState('all');
  const [financeDate, setFinanceDate] = useState('');
  const [financeCategory, setFinanceCategory] = useState('all');
  const [financeSearch, setFinanceSearch] = useState('');
  const [financePageSize, setFinancePageSize] = useState(10);
  const [financePage, setFinancePage] = useState(1);
  const [expenseModal, setExpenseModal] = useState(null);
  const [kycRecords, setKycRecords] = useState([]);
  const [kycSearch, setKycSearch] = useState('');
  const [kycSubTab, setKycSubTab] = useState('form'); // 'form' | 'records'
  const [kycGpsLoading, setKycGpsLoading] = useState(false);
  const [kycSaving, setKycSaving] = useState(false);
  const [kycForm, setKycForm] = useState({
    name: '',
    phone: '',
    alternate_phone: '',
    email: '',
    area: '',
    address: '',
    map_link: '',
    aadhaar_number: '',
    kyc_verified: true,
    plan_id: '',
    tenure_months: 1,
    security_deposit: 1500,
    activation_charge: 0,
    installation_date: new Date().toISOString().slice(0, 10),
    payment_status: 'paid',
    notes: '',
    linked_lead_id: null,
    linked_customer_id: null,
  });
  const [kycEquipRows, setKycEquipRows] = useState([
    { item_name: 'ONT / Wi-Fi Router', brand_model: '', serial_number: '', quantity: '1', notes: '' },
    { item_name: 'Power Adapter (12V)', brand_model: '', serial_number: '', quantity: '1', notes: '' },
    { item_name: 'Fiber Patch Cord (SC/APC)', brand_model: '', serial_number: '', quantity: '1', notes: '' },
  ]);
  const [kycModal, setKycModal] = useState(null); // null | customer record
  const [equipModal, setEquipModal] = useState(null); // null | customer record
  const [tickets, setTickets] = useState([]);
  const [ticketStatusFilter, setTicketStatusFilter] = useState('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketModal, setTicketModal] = useState(null); // null | 'create' | ticket object
  const [inventory, setInventory] = useState([]);
  const [inventoryModal, setInventoryModal] = useState(null); // null | { mode, data }
  const [depositsData, setDepositsData] = useState({ summary: {}, customers: [], ledger: [] });
  const [depositFilter, setDepositFilter] = useState('all');
  const [depositReceiptModal, setDepositReceiptModal] = useState(null);
  const [depositActionModal, setDepositActionModal] = useState(null); // null | { action, customer }
  const [reactivateModal, setReactivateModal] = useState(null); // null | customer record
  const [deleteCustomerModal, setDeleteCustomerModal] = useState(null); // null | customer record
  const [firebaseStatus, setFirebaseStatus] = useState(null);
  const [firebaseSyncing, setFirebaseSyncing] = useState(false);
  const [plans, setPlans] = useState([]);
  const [banners, setBanners] = useState([]);
  const [bannerForm, setBannerForm] = useState({
    title: '',
    image_url: '',
    image_data: '',
    link_url: '#plans',
  });
  const [bannerSaving, setBannerSaving] = useState(false);
  const [settings, setSettings] = useState({
    brand_name: 'CityFiber',
    brand_tagline: '',
    currency_symbol: '₹',
    support_phone: '',
    support_email: '',
    service_areas: '',
  });

  // Modals
  const [customerModal, setCustomerModal] = useState(null); // null | { mode: 'create' | 'edit', data: ... }
  const [customerDetailModal, setCustomerDetailModal] = useState(null); // null | { customer, payments }
  const [upgradeModal, setUpgradeModal] = useState(null); // null | customer object
  const [paymentModal, setPaymentModal] = useState(null); // null | customer object
  const [invoiceModal, setInvoiceModal] = useState(null); // null | payment object
  const [planModal, setPlanModal] = useState(null); // null | { mode: 'create' | 'edit', data: ... }

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setToken(null))
      .finally(() => setAuthChecked(true));
  }, []);

  const loadAllData = useCallback(async () => {
    try {
      const [dashRes, plansRes, settingsRes, leadsRes, custRes, payRes, bannersRes, finRes, kycRes, tktRes, invRes, depRes, fbRes] = await Promise.all([
        api.getDashboard(),
        api.getPlans(),
        api.getSettings(),
        api.getLeads(leadFilter),
        api.getCustomers({
          status: customerStatusFilter,
          payment_status: customerPaymentFilter,
          search: customerSearch,
        }),
        api.getPayments(),
        api.getBanners(),
        api.getFinance({
          month: financeMonth,
          date: financeDate,
          category: financeCategory,
          search: financeSearch,
        }),
        api.getKycEquipment(kycSearch),
        api.getTickets({ status: ticketStatusFilter, search: ticketSearch }),
        api.getInventory(),
        api.getDeposits().catch(() => null),
        api.getFirebaseStatus().catch(() => null),
      ]);
      setDashboard(dashRes);
      setPlans(plansRes.plans);
      setSettings(settingsRes.settings);
      setLeads(leadsRes.leads);
      setCustomers(custRes.customers);
      setPayments(payRes.payments);
      setBanners(bannersRes.banners || []);
      setFinance(finRes);
      setKycRecords(kycRes.records || []);
      setTickets(tktRes.tickets || []);
      setInventory(invRes.items || []);
      if (depRes) setDepositsData(depRes);
      if (fbRes) setFirebaseStatus(fbRes);
    } catch (err) {
      if (err.status === 401) {
        setToken(null);
        setUser(null);
      }
    }
  }, [leadFilter, customerStatusFilter, customerPaymentFilter, customerSearch, financeMonth, financeDate, financeCategory, financeSearch, kycSearch, ticketStatusFilter, ticketSearch]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('tab') !== tab) {
      url.searchParams.set('tab', tab);
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  }, [tab]);

  useEffect(() => {
    if (!user) return;
    loadAllData();

    let debounceTimer = null;
    const triggerRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        loadAllData();
      }, 250);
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
  }, [user, loadAllData]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await api.login(loginForm.username, loginForm.password);
      setToken(res.token);
      setUser(res.user);
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSyncFirebaseNow = async () => {
    setFirebaseSyncing(true);
    try {
      const res = await api.syncFirebaseNow();
      setFirebaseStatus(res);
      showToast('All data synced to Firebase (fiber-df6b4)');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setFirebaseSyncing(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
  };

  const currency = settings.currency_symbol || '₹';

  // Lead Actions
  const handleLeadStatusChange = async (leadId, newStatus) => {
    // Instant optimistic update
    setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l)));
    try {
      await api.updateLead(leadId, { status: newStatus });
      showToast(`Lead marked as ${newStatus}`);
      loadAllData();
    } catch (err) {
      loadAllData();
      showToast(err.message, 'error');
    }
  };

  const handleConvertLead = async (lead) => {
    try {
      const res = await api.convertLead(lead.id, { plan_id: lead.plan_id });
      showToast(`Converted ${lead.name} to active customer (${res.customer.customer_code})`);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteLead = async (id) => {
    setLeads((prev) => prev.filter((l) => l.id !== id));
    try {
      await api.deleteLead(id);
      showToast('Lead removed');
      loadAllData();
    } catch (err) {
      loadAllData();
      showToast(err.message, 'error');
    }
  };

  // Customer Actions
  const handleSaveCustomer = async (formData) => {
    try {
      if (customerModal.mode === 'create') {
        await api.createCustomer(formData);
        showToast('New customer added');
      } else {
        await api.updateCustomer(customerModal.data.id, formData);
        showToast('Customer updated');
      }
      setCustomerModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleMarkDue = async (customer, status = 'overdue') => {
    try {
      await api.markCustomerDue(customer.id, {
        payment_status: status,
        amount_due: customer.plan_price || customer.amount_due || 0,
      });
      showToast(`${customer.name} marked as ${status}`);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSetConnection = async (customer, status) => {
    setCustomers((prev) => prev.map((c) => (c.id === customer.id ? { ...c, status } : c)));
    try {
      await api.setCustomerConnection(customer.id, status);
      showToast(
        status === 'active'
          ? `Internet marked Active for ${customer.name}`
          : `Internet marked Disconnected for ${customer.name}`
      );
      loadAllData();
    } catch (err) {
      loadAllData();
      showToast(err.message, 'error');
    }
  };

  const handleReactivateCustomer = async (customerId, payload) => {
    try {
      const res = await api.reactivateCustomer(customerId, payload);
      setReactivateModal(null);
      showToast(
        `Connection reactivated! Next due: ${res.next_due_date}${res.deposit_receipt_no ? ` · Deposit ${res.deposit_receipt_no}` : ''}`
      );
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteCustomer = async (customer) => {
    setCustomers((prev) => prev.filter((c) => c.id !== customer.id));
    try {
      await api.deleteCustomer(customer.id);
      showToast(`Removed ${customer.name}`);
      loadAllData();
    } catch (err) {
      loadAllData();
      showToast(err.message, 'error');
    }
  };

  const handleViewCustomerDetails = async (customer) => {
    // Open immediately from already-loaded state (0ms), then hydrate equipment/ledger in background
    const kycMatch = kycRecords.find((r) => r.id === customer.id);
    setCustomerDetailModal({
      customer,
      payments: payments.filter((p) => p.customer_id === customer.id),
      equipment: kycMatch?.equipment || [],
      tickets: tickets.filter((t) => t.customer_id === customer.id),
      depositLedger: [],
    });
    try {
      const res = await api.getCustomerDetails(customer.id);
      setCustomerDetailModal(res);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleScheduleUpgrade = async (customerId, payload) => {
    try {
      const res = await api.scheduleCustomerUpgrade(customerId, payload);
      showToast('Upcoming plan upgrade scheduled');
      setUpgradeModal(null);
      if (res.payment) setInvoiceModal(res.payment);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelUpgrade = async (customerId) => {
    try {
      await api.cancelCustomerUpgrade(customerId);
      showToast('Scheduled upgrade cancelled');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // WhatsApp Helpers
  const openWhatsAppReminder = (c) => {
    const wa = formatWaPhone(c.phone);
    if (!wa) return showToast('Customer phone missing', 'error');
    const dueAmt = Number(c.amount_due) > 0 ? c.amount_due : c.plan_price || 0;
    const msg = `Hello ${c.name} (${c.customer_code}), this is a friendly reminder from ${settings.brand_name}. Your ${c.plan_name || 'broadband'} prepaid plan payment of ${currency}${dueAmt} is ${c.payment_status} (Due Date: ${c.next_due_date}). Please pay to avoid disconnection.`;
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const openWhatsAppReceipt = (p) => {
    const wa = formatWaPhone(p.customer_phone);
    if (!wa) return showToast('Customer phone missing', 'error');
    const inv = `INV-${String(p.id).padStart(6, '0')}`;
    const msg = `Thank you ${p.customer_name} (${p.customer_code})! We received ${currency}${p.amount} via ${p.method} (Ref: ${p.reference || inv}). Invoice: ${inv}. Next due date: ${p.next_due_date || 'Updated'}. — ${settings.brand_name}`;
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  // Support Ticket Handlers
  const handleCreateTicket = async (payload) => {
    try {
      const res = await api.createTicket(payload);
      showToast(`Ticket ${res.ticket.ticket_no} logged`);
      setTicketModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUpdateTicket = async (id, payload) => {
    try {
      await api.updateTicket(id, payload);
      showToast('Ticket updated');
      setTicketModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteTicket = async (id) => {
    try {
      await api.deleteTicket(id);
      showToast('Ticket deleted');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Inventory Handlers
  const handleSaveInventory = async (formData) => {
    try {
      if (inventoryModal.mode === 'create') {
        await api.createInventoryItem(formData);
        showToast('Inventory item added');
      } else {
        await api.updateInventoryItem(inventoryModal.data.id, formData);
        showToast('Inventory stock updated');
      }
      setInventoryModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAdjustStock = async (item, delta) => {
    try {
      await api.updateInventoryItem(item.id, {
        stock_qty: Math.max(0, Number(item.stock_qty || 0) + delta),
      });
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteInventory = async (id) => {
    try {
      await api.deleteInventoryItem(id);
      showToast('Inventory item removed');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Payment Actions
  const handleRecordPayment = async (payload) => {
    try {
      const res = await api.recordPayment(payload);
      if (res.depositRecord) {
        showToast(`Payment recorded & Deposit Receipt ${res.depositRecord.receipt_no} created`);
      } else {
        showToast('Payment recorded & Prepaid Tax Invoice generated');
      }
      setPaymentModal(null);
      if (res.payment) setInvoiceModal(res.payment);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Security Deposit & Cancellation Actions
  const handleDepositActionSubmit = async (action, customerId, payload) => {
    try {
      if (action === 'notice') {
        await api.logCancellationNotice(customerId, payload);
        showToast('1-month cancellation notice logged');
      } else if (action === 'cancel') {
        await api.cancelCustomerConnection(customerId, payload);
        showToast('Connection cancelled & refund status updated');
      } else {
        const res = await api.recordDepositAction(customerId, { type: action, ...payload });
        showToast(
          action === 'refunded'
            ? `Refund receipt ${res.record.receipt_no} generated`
            : action === 'forfeited'
              ? `Deposit forfeiture ${res.record.receipt_no} recorded`
              : `Deposit receipt ${res.record.receipt_no} generated`
        );
        if (res.record) setDepositReceiptModal(res.record);
      }
      setDepositActionModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Plan Actions
  const handleSavePlan = async (formData) => {
    try {
      if (planModal.mode === 'create') {
        await api.createPlan(formData);
        showToast('Broadband plan created');
      } else {
        await api.updatePlan(planModal.data.id, formData);
        showToast('Broadband plan updated');
      }
      setPlanModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeletePlan = async (id) => {
    try {
      await api.deletePlan(id);
      showToast('Plan deleted');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Settings Action
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.updateSettings(settings);
      showToast('Branding & ISP settings saved');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Banner Actions
  const handleBannerFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Image must be under 10 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setBannerForm((prev) => ({
        ...prev,
        image_data: String(reader.result || ''),
        image_url: '',
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleAddBanner = async (e) => {
    e.preventDefault();
    setBannerSaving(true);
    try {
      await api.createBanner(bannerForm);
      setBannerForm({ title: '', image_url: '', image_data: '', link_url: '#plans' });
      showToast('Banner added to homepage slider');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBannerSaving(false);
    }
  };

  const handleToggleBanner = async (banner) => {
    try {
      await api.updateBanner(banner.id, { is_active: !banner.is_active });
      showToast(banner.is_active ? 'Banner hidden' : 'Banner visible on homepage');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleMoveBanner = async (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= banners.length) return;
    const copy = [...banners];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setBanners(copy);
    try {
      await api.reorderBanners(copy.map((b) => b.id));
      showToast('Banner order updated');
    } catch (err) {
      showToast(err.message, 'error');
      loadAllData();
    }
  };

  const handleDeleteBanner = async (id) => {
    try {
      await api.deleteBanner(id);
      showToast('Banner removed');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Expense Actions
  const handleSaveExpense = async (formData) => {
    try {
      if (expenseModal.mode === 'create') {
        await api.createExpense(formData);
        showToast('Expense recorded');
      } else {
        await api.updateExpense(expenseModal.data.id, formData);
        showToast('Expense updated');
      }
      setExpenseModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteExpense = async (id) => {
    try {
      await api.deleteExpense(id);
      showToast('Expense deleted');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // KYC & Equipment Actions
  const handleSaveKyc = async (customerId, formData) => {
    try {
      await api.updateCustomerKyc(customerId, formData);
      showToast('Customer KYC & details updated');
      setKycModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleIssueEquipment = async (customerId, formData) => {
    try {
      await api.issueCustomerEquipment(customerId, formData);
      showToast('Equipment logged for customer');
      setEquipModal(null);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleEquipmentStatus = async (itemId, status) => {
    try {
      await api.updateEquipmentStatus(itemId, { status });
      showToast(`Equipment marked as ${status.replace('_', ' ')}`);
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteEquipment = async (itemId) => {
    try {
      await api.deleteEquipment(itemId);
      showToast('Equipment entry removed');
      loadAllData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handlePinKycGps = () => {
    if (!navigator.geolocation) {
      showToast('GPS not supported in this browser', 'error');
      return;
    }
    setKycGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const link = `https://maps.google.com/?q=${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`;
        setKycForm((prev) => ({ ...prev, map_link: link }));
        setKycGpsLoading(false);
        showToast('GPS location pinned');
      },
      () => {
        setKycGpsLoading(false);
        showToast('Could not read GPS location', 'error');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleStartKycFromLead = (lead) => {
    setKycForm({
      name: lead.name || '',
      phone: lead.phone || '',
      alternate_phone: '',
      email: lead.email || '',
      area: lead.area || '',
      address: lead.address || '',
      map_link: '',
      aadhaar_number: '',
      kyc_verified: true,
      plan_id: lead.plan_id ? String(lead.plan_id) : (plans[0]?.id ? String(plans[0].id) : ''),
      tenure_months: 1,
      security_deposit: 1500,
      installation_date: new Date().toISOString().slice(0, 10),
      payment_status: 'paid',
      notes: lead.notes || '',
      linked_lead_id: lead.id,
    });
    setTab('kyc');
    setKycSubTab('form');
    showToast(`Loaded ${lead.name} into On-Site KYC Form`);
  };

  const handleOpenCompleteKyc = (customer) => {
    const firstPlanId = customer.plan_id
      ? String(customer.plan_id)
      : plans[0]?.id
        ? String(plans[0].id)
        : '';
    const selPlan = plans.find((p) => String(p.id) === String(firstPlanId));
    const avail = getAvailableTenures(selPlan);
    setKycForm({
      name: customer.name || '',
      phone: customer.phone || '',
      alternate_phone: customer.alternate_phone || '',
      email: customer.email || '',
      area: customer.area || '',
      address: customer.address || '',
      map_link: '',
      aadhaar_number: cleanAadhaar(customer.aadhaar_number || ''),
      kyc_verified: true,
      plan_id: firstPlanId,
      tenure_months: avail[0] || 1,
      security_deposit: customer.security_deposit ?? 1500,
      activation_charge: 0,
      installation_date: customer.installation_date || new Date().toISOString().slice(0, 10),
      payment_status: 'paid',
      notes: customer.notes || '',
      linked_lead_id: null,
      linked_customer_id: customer.id,
    });
    setTab('kyc');
    setKycSubTab('form');
  };

  const handleSaveKycOnboarding = async (e, { openPayment = false } = {}) => {
    if (e && e.preventDefault) e.preventDefault();
    const aadhaarDigits = cleanAadhaar(kycForm.aadhaar_number);
    if (!/^\d{12}$/.test(aadhaarDigits)) {
      showToast('Aadhaar card number must be exactly 12 digits.', 'error');
      return;
    }
    setKycSaving(true);
    try {
      const selectedPlanId = kycForm.plan_id || (plans[0]?.id ? String(plans[0].id) : '');
      const selectedPlanObj = plans.find((p) => String(p.id) === String(selectedPlanId));
      const months = Number(kycForm.tenure_months || 1);
      const tiers = selectedPlanObj?.pricing_tiers || {};
      const monthlyBase = Number(tiers[String(months)] ?? selectedPlanObj?.price ?? 0);
      const planBaseTotal = monthlyBase * months;
      const gstOn = isGstEnabled(settings);
      const gstRateVal = getGstRate(settings);
      const activationAmt = Math.max(0, Number(kycForm.activation_charge || 0));
      const taxableBase = planBaseTotal + activationAmt;
      const planWithGst = calcWithGst(taxableBase, gstOn, gstRateVal);
      const depositAmt = Number(kycForm.security_deposit || 0);
      const totalCollectible = planWithGst + depositAmt;

      const nextMonth = new Date();
      nextMonth.setMonth(nextMonth.getMonth() + months);
      const combinedNotes = [
        kycForm.map_link ? `GPS: ${kycForm.map_link}` : '',
        kycForm.notes,
      ]
        .filter(Boolean)
        .join(' | ');

      const shouldCollectNow = openPayment;
      const equipPayload = kycEquipRows.filter((r) => r.item_name && r.item_name.trim());
      const nextDueVal =
        !shouldCollectNow && kycForm.payment_status === 'paid'
          ? nextMonth.toISOString().slice(0, 10)
          : kycForm.installation_date || new Date().toISOString().slice(0, 10);

      let savedCustomer = null;
      if (kycForm.linked_customer_id) {
        const res = await api.updateCustomerKyc(kycForm.linked_customer_id, {
          name: kycForm.name,
          phone: kycForm.phone,
          alternate_phone: kycForm.alternate_phone,
          email: kycForm.email,
          area: kycForm.area,
          address: kycForm.address,
          plan_id: selectedPlanId ? Number(selectedPlanId) : null,
          status: 'active',
          payment_status: shouldCollectNow ? 'pending' : kycForm.payment_status,
          amount_due: shouldCollectNow
            ? totalCollectible
            : kycForm.payment_status === 'paid'
              ? 0
              : totalCollectible,
          next_due_date: nextDueVal,
          aadhaar_number: kycForm.aadhaar_number,
          kyc_verified: true,
          security_deposit: depositAmt,
          installation_date: kycForm.installation_date,
          notes: combinedNotes,
          equipment: equipPayload,
        });
        savedCustomer = res.customer;
      } else {
        const res = await api.createCustomer({
          name: kycForm.name,
          phone: kycForm.phone,
          alternate_phone: kycForm.alternate_phone,
          email: kycForm.email,
          area: kycForm.area,
          address: kycForm.address,
          plan_id: selectedPlanId ? Number(selectedPlanId) : null,
          status: 'active',
          payment_status: shouldCollectNow ? 'pending' : kycForm.payment_status,
          amount_due: shouldCollectNow
            ? totalCollectible
            : kycForm.payment_status === 'paid'
              ? 0
              : totalCollectible,
          next_due_date: nextDueVal,
          aadhaar_number: kycForm.aadhaar_number,
          kyc_verified: kycForm.kyc_verified,
          security_deposit: depositAmt,
          installation_date: kycForm.installation_date,
          notes: combinedNotes,
          equipment: equipPayload,
        });
        savedCustomer = res.customer;
      }

      if (kycForm.linked_lead_id) {
        await api.updateLead(kycForm.linked_lead_id, { status: 'converted' }).catch(() => {});
      }

      showToast(`Saved ${savedCustomer.name} (${savedCustomer.customer_code})!`);
      setKycForm({
        name: '',
        phone: '',
        alternate_phone: '',
        email: '',
        area: '',
        address: '',
        map_link: '',
        aadhaar_number: '',
        kyc_verified: true,
        plan_id: plans[0]?.id ? String(plans[0].id) : '',
        tenure_months: 1,
        security_deposit: 1500,
        activation_charge: 0,
        installation_date: new Date().toISOString().slice(0, 10),
        payment_status: 'paid',
        notes: '',
        linked_lead_id: null,
        linked_customer_id: null,
      });
      setKycEquipRows([
        { item_name: 'ONT / Wi-Fi Router', brand_model: '', serial_number: '', quantity: '1', notes: '' },
        { item_name: 'Power Adapter (12V)', brand_model: '', serial_number: '', quantity: '1', notes: '' },
        { item_name: 'Fiber Patch Cord (SC/APC)', brand_model: '', serial_number: '', quantity: '1', notes: '' },
      ]);
      await loadAllData();

      if (shouldCollectNow) {
        setPaymentModal({
          ...savedCustomer,
          plan_name: selectedPlanObj?.name || 'Fiber Plan',
          plan_price: monthlyBase,
          amount_due: totalCollectible,
          _collectionBreakdown: {
            months,
            planBaseTotal,
            activationAmt,
            planWithGst,
            gstAmount: Math.max(0, planWithGst - taxableBase),
            depositAmt,
            totalCollectible,
            gstEnabled: gstOn,
            gstRate: gstRateVal,
          },
        });
      } else {
        setKycSubTab('records');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setKycSaving(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Loading Admin Portal...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-bold text-lg text-slate-900">ISP Admin Login</h1>
                <p className="text-xs text-slate-500">Manage leads, subscribers & billing</p>
              </div>
            </div>
            <button
              onClick={onNavigateHome}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              ← Public Site
            </button>
          </div>

          {loginError && (
            <div className="mt-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                value={loginForm.username}
                onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                placeholder="admin"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
            >
              {loginLoading ? 'Signing in...' : 'Sign In to Admin Panel'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 text-center">
            Default credentials: <span className="font-mono-num font-semibold text-slate-700">admin</span> /{' '}
            <span className="font-mono-num font-semibold text-slate-700">admin123</span>
          </div>
        </div>
      </div>
    );
  }

  const metrics = dashboard?.metrics || {
    totalCustomers: 0,
    activeCustomers: 0,
    suspendedCustomers: 0,
    monthlyRecurringRevenue: 0,
    pendingPaymentsCount: 0,
    overduePaymentsCount: 0,
    totalAmountDue: 0,
    newLeadsCount: 0,
    totalLeadsCount: 0,
  };

  const navItems = [
    {
      id: 'overview',
      label: 'Overview',
      icon: LayoutDashboard,
      badge: metrics.needsReconnectionCount > 0 ? metrics.needsReconnectionCount : null,
      badgeTone: 'bg-emerald-600 text-white',
    },
    {
      id: 'leads',
      label: 'Interested Leads',
      icon: UserPlus,
      badge: metrics.newLeadsCount > 0 ? metrics.newLeadsCount : null,
    },
    { id: 'customers', label: 'Customers & Plans', icon: Users },
    { id: 'kyc', label: 'KYC & Equipment', icon: ShieldCheck },
    {
      id: 'tickets',
      label: 'Support Tickets',
      icon: LifeBuoy,
      badge: metrics.openTicketsCount > 0 ? metrics.openTicketsCount : null,
      badgeTone: 'bg-amber-500 text-white',
    },
    {
      id: 'inventory',
      label: 'Inventory & Stock',
      icon: Package,
      badge: metrics.lowStockCount > 0 ? metrics.lowStockCount : null,
      badgeTone: 'bg-rose-600 text-white',
    },
    {
      id: 'payments',
      label: 'Payments & Billing',
      icon: CreditCard,
      badge:
        metrics.overduePaymentsCount + metrics.pendingPaymentsCount > 0
          ? metrics.overduePaymentsCount + metrics.pendingPaymentsCount
          : null,
      badgeTone: metrics.overduePaymentsCount > 0 ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white',
    },
    { id: 'plans', label: 'Plans & Branding', icon: Sliders },
    {
      id: 'deposits',
      label: 'Deposits & Refunds',
      icon: ShieldAlert,
      badge:
        (metrics.noticeCount || 0) + (metrics.refundPendingCount || 0) > 0
          ? (metrics.noticeCount || 0) + (metrics.refundPendingCount || 0)
          : null,
      badgeTone: metrics.refundPendingCount > 0 ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white',
    },
    { id: 'banners', label: 'Homepage Banners', icon: ImageIcon },
    { id: 'finance', label: 'Revenue & P&L', icon: TrendingUp },
  ];

  const dueCustomersList = customers.filter(
    (c) =>
      c.status !== 'cancelled' &&
      (c.payment_status === 'pending' || c.payment_status === 'overdue' || Number(c.amount_due) > 0)
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex overflow-x-clip">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ${
            toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-white'
          }`}
        >
          {toast.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
          {toast.msg}
        </div>
      )}

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 bg-slate-950 text-slate-200 flex flex-col border-r border-slate-800 transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.png"
              alt={settings.brand_name}
              className="w-8 h-8 rounded-lg object-contain shrink-0 bg-white p-0.5"
            />
            <div className="min-w-0">
              <div className="font-bold text-sm text-white truncate">{settings.brand_name}</div>
              <div className="text-[11px] text-slate-400">ISP Admin CRM</div>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== null && item.badge !== undefined && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full font-mono-num ${
                      item.badgeTone || 'bg-indigo-500 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1">
          <button
            onClick={onNavigateHome}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-900 hover:text-white transition-colors cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
            Customer Website
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium text-rose-400 hover:bg-slate-900 hover:text-rose-300 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-bold text-base sm:text-lg text-slate-900">
              {navItems.find((n) => n.id === tab)?.label || 'Admin'}
            </h1>
          </div>
          <div className="text-xs text-slate-500 hidden sm:block">
            Logged in as <span className="font-semibold text-slate-700">{user.username}</span>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8">
        {/* ================= OVERVIEW TAB ================= */}
        {tab === 'overview' && (
          <div className="space-y-8">
            {/* Paid & Waiting for Manual Reconnection Alert */}
            {(dashboard?.needsReconnection || []).length > 0 && (
              <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 text-emerald-900 font-bold text-base">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    <span>
                      Turn Internet Back ON ({dashboard.needsReconnection.length} Paid While Disconnected)
                    </span>
                  </div>
                  <span className="text-xs font-medium text-emerald-800">
                    These customers were disconnected, have now paid, and are waiting for you to re-enable their line.
                  </span>
                </div>
                <div className="divide-y divide-emerald-200 bg-white rounded-xl border border-emerald-200">
                  {dashboard.needsReconnection.map((c) => (
                    <div key={c.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900">{c.name}</span>
                          <span className="font-mono-num text-xs text-slate-500">{c.customer_code}</span>
                          <StatusBadge status="paid" />
                          <StatusBadge status="suspended" />
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {c.plan_name || 'Plan'} ({c.speed_mbps || 0} Mbps) · {c.phone} · Paid on {c.last_paid_date || 'today'}
                        </div>
                      </div>
                      <button
                        onClick={() => handleSetConnection(c, 'active')}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                      >
                        I Turned Internet ON — Mark Active
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <span>Active Subscribers</span>
                  <Users className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="mt-3 text-3xl font-extrabold font-mono-num text-slate-900">
                  {metrics.activeCustomers}
                  <span className="text-sm font-normal text-slate-400 ml-1.5">
                    / {metrics.totalCustomers} total
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {metrics.suspendedCustomers} suspended connections
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <span>Monthly Revenue (MRR)</span>
                  <IndianRupee className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="mt-3 text-3xl font-extrabold font-mono-num text-emerald-700">
                  {currency}
                  {metrics.monthlyRecurringRevenue.toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">From active broadband plans</div>
              </div>

              <div
                onClick={() => setTab('payments')}
                className="bg-white border border-rose-200 rounded-2xl p-6 shadow-sm cursor-pointer hover:border-rose-300 transition-colors"
              >
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-rose-600">
                  <span>To Collect (Due)</span>
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                </div>
                <div className="mt-3 text-3xl font-extrabold font-mono-num text-rose-700">
                  {currency}
                  {metrics.totalAmountDue.toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {metrics.overduePaymentsCount} overdue · {metrics.pendingPaymentsCount} pending
                </div>
              </div>

              <div
                onClick={() => setTab('leads')}
                className="bg-white border border-indigo-200 rounded-2xl p-6 shadow-sm cursor-pointer hover:border-indigo-300 transition-colors"
              >
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  <span>Interested Leads</span>
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="mt-3 text-3xl font-extrabold font-mono-num text-indigo-700">
                  {metrics.newLeadsCount}
                  <span className="text-sm font-normal text-slate-400 ml-1.5">new</span>
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {metrics.totalLeadsCount} total website inquiries
                </div>
              </div>
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              {/* Payments to Collect Now */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h2 className="font-bold text-slate-900">Payments to Collect</h2>
                    <p className="text-xs text-slate-500">Customers with pending or overdue bills</p>
                  </div>
                  <button
                    onClick={() => setTab('payments')}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                  >
                    View all →
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {(dashboard?.dueCustomers || []).length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      All active customers are paid up!
                    </div>
                  ) : (
                    (dashboard?.dueCustomers || []).map((c) => (
                      <div key={c.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900">{c.name}</span>
                            <span className="text-xs font-mono-num text-slate-400">{c.customer_code}</span>
                            <StatusBadge status={c.payment_status} />
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {c.plan_name || 'No plan'} · Due {c.next_due_date} · {c.phone}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="font-bold font-mono-num text-slate-900 mr-1">
                            {currency}
                            {c.amount_due}
                          </div>
                          {c.status === 'active' && (
                            <button
                              onClick={() => handleSetConnection(c, 'suspended')}
                              className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer"
                              title="Mark internet as disconnected after cutting manually"
                            >
                              Cut Line
                            </button>
                          )}
                          <button
                            onClick={() => openWhatsAppReminder(c)}
                            className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg cursor-pointer"
                            title="Send WhatsApp payment reminder"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setPaymentModal(c)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                          >
                            Collect
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Recent Interested Leads */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h2 className="font-bold text-slate-900">Interested Customers</h2>
                    <p className="text-xs text-slate-500">Latest inquiries from customer website</p>
                  </div>
                  <button
                    onClick={() => setTab('leads')}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                  >
                    Manage →
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {(dashboard?.recentLeads || []).length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">No inquiries yet.</div>
                  ) : (
                    (dashboard?.recentLeads || []).map((l) => (
                      <div key={l.id} className="px-6 py-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900 truncate">{l.name}</span>
                            <StatusBadge status={l.status} />
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            {l.plan_name ? `${l.plan_name} (${l.speed_mbps} Mbps)` : 'Undecided'} · {l.area || l.address}
                          </div>
                        </div>
                        {l.status !== 'converted' && (
                          <button
                            onClick={() => handleConvertLead(l)}
                            className="shrink-0 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 border border-indigo-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
                          >
                            Convert
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= INTERESTED LEADS TAB ================= */}
        {tab === 'leads' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Interested Customers & Inquiries</h2>
                <p className="text-sm text-slate-500">
                  Customers who submitted interest from your public broadband page.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {['all', 'new', 'contacted', 'scheduled', 'converted'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setLeadFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer border ${
                      leadFilter === st
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Mobile Card List for Leads */}
            <div className="md:hidden space-y-3">
              {leads.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  No leads found for this filter.
                </div>
              ) : (
                leads.map((lead) => (
                  <div key={lead.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{lead.name}</div>
                        <div className="font-mono-num text-slate-500">{lead.phone}</div>
                        {lead.email && <div className="text-slate-400 truncate">{lead.email}</div>}
                      </div>
                      <select
                        value={lead.status}
                        onChange={(e) => handleLeadStatusChange(lead.id, e.target.value)}
                        className="text-xs font-semibold rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shrink-0"
                      >
                        <option value="new">New</option>
                        <option value="contacted">Contacted</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="converted">Converted</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                    <div className="pt-2 border-t border-slate-100 space-y-1 text-slate-600">
                      <div>
                        <span className="font-semibold text-slate-800">Plan:</span>{' '}
                        {lead.plan_name ? `${lead.plan_name} (${lead.speed_mbps} Mbps · ${currency}${lead.plan_price})` : 'Needs consultation'}
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800">Location:</span>{' '}
                        {[lead.area, lead.address].filter(Boolean).join(' · ') || '—'}
                      </div>
                      {lead.notes && (
                        <div>
                          <span className="font-semibold text-slate-800">Notes:</span> {lead.notes}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      {lead.status !== 'converted' ? (
                        <button
                          onClick={() => handleStartKycFromLead(lead)}
                          className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          Start On-Site KYC
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="text-emerald-700 font-semibold">Converted</span>
                      )}
                      <button
                        onClick={() => handleDeleteLead(lead.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                        title="Delete lead"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden md:block bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Prospect</th>
                    <th className="px-5 py-3.5">Interested Plan</th>
                    <th className="px-5 py-3.5">Location</th>
                    <th className="px-5 py-3.5">Notes</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                        No leads found for this filter.
                      </td>
                    </tr>
                  ) : (
                    leads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-4">
                          <div className="font-semibold text-slate-900">{lead.name}</div>
                          <div className="text-xs text-slate-500 font-mono-num">{lead.phone}</div>
                          {lead.email && <div className="text-xs text-slate-400">{lead.email}</div>}
                        </td>
                        <td className="px-5 py-4">
                          {lead.plan_name ? (
                            <div>
                              <div className="font-semibold text-indigo-700">{lead.plan_name}</div>
                              <div className="text-xs text-slate-500 font-mono-num">
                                {lead.speed_mbps} Mbps · {currency}
                                {lead.plan_price}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Needs consultation</span>
                          )}
                        </td>
                        <td className="px-5 py-4 max-w-xs">
                          <div className="text-xs font-semibold text-slate-700">{lead.area || '—'}</div>
                          <div className="text-xs text-slate-500 truncate">{lead.address}</div>
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-600 max-w-xs">{lead.notes || '—'}</td>
                        <td className="px-5 py-4">
                          <select
                            value={lead.status}
                            onChange={(e) => handleLeadStatusChange(lead.id, e.target.value)}
                            className="text-xs font-semibold rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                          >
                            <option value="new">New</option>
                            <option value="contacted">Contacted</option>
                            <option value="scheduled">Scheduled</option>
                            <option value="converted">Converted</option>
                            <option value="archived">Archived</option>
                          </select>
                        </td>
                        <td className="px-5 py-4 text-right space-x-2 whitespace-nowrap">
                          {lead.status !== 'converted' && (
                            <button
                              onClick={() => handleStartKycFromLead(lead)}
                              className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                            >
                              Start On-Site KYC
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteLead(lead.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                            title="Delete lead"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {/* ================= CUSTOMERS & PLANS TAB ================= */}
        {tab === 'customers' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Customers & Active Plans</h2>
                <p className="text-sm text-slate-500">
                  Manage subscribers, active broadband plans, connection status, and payment dues.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    exportToCsv(
                      `customers-${new Date().toISOString().slice(0, 10)}.csv`,
                      ['Code', 'Name', 'Phone', 'Area', 'Address', 'Plan', 'Speed (Mbps)', 'Status', 'Payment Status', 'Amount Due', 'Next Due Date', 'Aadhaar', 'Deposit'],
                      customers.map((c) => [
                        c.customer_code,
                        c.name,
                        c.phone,
                        c.area,
                        c.address,
                        c.plan_name || '',
                        c.speed_mbps || '',
                        c.status,
                        c.payment_status,
                        c.amount_due,
                        c.next_due_date,
                        c.aadhaar_number || '',
                        c.security_deposit ?? 1500,
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-semibold px-3.5 py-2.5 rounded-xl cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export Excel/CSV
                </button>
                <button
                  onClick={() =>
                    setCustomerModal({
                    mode: 'create',
                    data: {
                      name: '',
                      phone: '',
                      email: '',
                      area: '',
                      address: '',
                      plan_id: plans[0]?.id || '',
                      status: 'active',
                      payment_status: 'pending',
                      amount_due: plans[0]?.price || 0,
                      next_due_date: new Date().toISOString().slice(0, 10),
                      notes: '',
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Customer
              </button>
              </div>
            </div>

            {/* Quick Detection Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
              <button
                onClick={() => {
                  setCustomerStatusFilter('all');
                  setCustomerPaymentFilter('all');
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  customerStatusFilter === 'all' && customerPaymentFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase opacity-75">Total</div>
                <div className="text-xl font-bold font-mono-num mt-0.5">{metrics.totalCustomers}</div>
              </button>

              <button
                onClick={() => {
                  setCustomerStatusFilter('active');
                  setCustomerPaymentFilter('paid');
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  customerStatusFilter === 'active' && customerPaymentFilter === 'paid'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white border-slate-200 hover:border-emerald-300'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase opacity-75">Active &amp; Paid</div>
                <div className="text-xl font-bold font-mono-num mt-0.5">
                  {customers.filter((c) => c.status === 'active' && c.payment_status === 'paid').length}
                </div>
              </button>

              <button
                onClick={() => {
                  setCustomerStatusFilter('all');
                  setCustomerPaymentFilter('pending');
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  customerPaymentFilter === 'pending'
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white border-slate-200 hover:border-amber-300'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase opacity-75">Pending Due</div>
                <div className="text-xl font-bold font-mono-num mt-0.5">{metrics.pendingPaymentsCount}</div>
              </button>

              <button
                onClick={() => {
                  setCustomerStatusFilter('all');
                  setCustomerPaymentFilter('overdue');
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  customerPaymentFilter === 'overdue'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white border-rose-200 hover:border-rose-300'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase opacity-75">Overdue</div>
                <div className="text-xl font-bold font-mono-num mt-0.5">{metrics.overduePaymentsCount}</div>
              </button>

              <button
                onClick={() => {
                  setCustomerStatusFilter('needs_reconnection');
                  setCustomerPaymentFilter('all');
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  customerStatusFilter === 'needs_reconnection'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white border-emerald-200 hover:border-emerald-300'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase opacity-75">Paid · Turn ON</div>
                <div className="text-xl font-bold font-mono-num mt-0.5">
                  {metrics.needsReconnectionCount || 0}
                </div>
              </button>

              <button
                onClick={() => {
                  setCustomerStatusFilter('has_upgrade');
                  setCustomerPaymentFilter('all');
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  customerStatusFilter === 'has_upgrade'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white border-indigo-200 hover:border-indigo-300'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase opacity-75">Upgrades (≤5d)</div>
                <div className="text-xl font-bold font-mono-num mt-0.5">
                  {metrics.upcomingUpgradesCount || 0}
                </div>
              </button>
            </div>

            {/* Imminent Upgrades Banner inside Customers & Plans (only when <= 5 days left) */}
            {customers.some((c) => c.upcoming_plan_id && c.days_until_due !== null && c.days_until_due <= 5) && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <TrendingUp className="w-4 h-4 text-indigo-600" />
                  <span>
                    {customers.filter((c) => c.upcoming_plan_id && c.days_until_due !== null && c.days_until_due <= 5).length}{' '}
                    customer(s) have a scheduled plan upgrade within the next 5 days (pinned to top).
                  </span>
                </div>
              </div>
            )}

            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search by name, phone, NF-code, or area..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <select
                value={customerStatusFilter}
                onChange={(e) => setCustomerStatusFilter(e.target.value)}
                className="text-sm rounded-xl border border-slate-200 px-3 py-2 bg-white"
              >
                <option value="all">All Connections</option>
                <option value="needs_reconnection">Paid — Needs Reconnection</option>
                <option value="active">Active Only</option>
                <option value="suspended">Disconnected / Suspended</option>
                <option value="disconnected">Permanently Disconnected</option>
              </select>
              <select
                value={customerPaymentFilter}
                onChange={(e) => setCustomerPaymentFilter(e.target.value)}
                className="text-sm rounded-xl border border-slate-200 px-3 py-2 bg-white"
              >
                <option value="all">All Payment Status</option>
                <option value="due">Needs Payment (Pending / Overdue)</option>
                <option value="overdue">Overdue Only</option>
                <option value="pending">Pending Only</option>
                <option value="paid">Paid</option>
              </select>
            </div>

            {/* Mobile Card List (zero horizontal scroll) */}
            <div className="md:hidden space-y-3">
              {customers.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  No customers match your filters.
                </div>
              ) : (
                customers.map((c) => (
                  <div
                    key={c.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono-num text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded whitespace-nowrap">
                            {c.customer_code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleViewCustomerDetails(c)}
                            className="font-bold text-sm text-slate-900 hover:text-indigo-600 text-left cursor-pointer truncate"
                          >
                            {c.name}
                          </button>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 truncate">
                          {c.phone} · {c.area || c.address}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <StatusBadge status={c.status} />
                        <StatusBadge status={c.payment_status} />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">
                          {c.plan_name || 'No Plan'}
                          {c.speed_mbps ? ` · ${c.speed_mbps} Mbps` : ''}
                        </div>
                        {c.plan_price && (
                          <div className="text-slate-500 font-mono-num">
                            {currency}{c.plan_price}/mo
                          </div>
                        )}
                        {c.upcoming_plan_id && (
                          <div className="mt-1 inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Next: {c.upcoming_speed_mbps} Mbps · {c.upcoming_plan_months || 1}m (
                            {c.upcoming_plan_paid
                              ? `Paid ${c.upcoming_plan_months || 1}m`
                              : c.upcoming_total > 0
                                ? `Collect ${currency}${Number(c.upcoming_total).toLocaleString()} on renewal`
                                : 'On renewal'}
                            )
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        {Number(c.amount_due) > 0 && (
                          <div className="font-bold font-mono-num text-rose-700 text-sm">
                            {currency}{c.amount_due}
                          </div>
                        )}
                        {c.status === 'cancelled' ? (
                          <div className="font-mono-num text-[11px] text-slate-500">
                            Cancelled{c.cancelled_date ? `: ${c.cancelled_date}` : ''}
                          </div>
                        ) : (
                          <>
                            <div className="font-mono-num text-[11px] text-slate-600">
                              Due: {c.next_due_date}
                            </div>
                            {c.days_until_due !== null && c.days_until_due !== undefined && (
                              <div
                                className={`text-[10px] font-semibold ${
                                  c.days_until_due < 0
                                    ? 'text-rose-600'
                                    : c.days_until_due <= 5
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                }`}
                              >
                                {c.days_until_due < 0
                                  ? `${Math.abs(c.days_until_due)}d overdue`
                                  : c.days_until_due === 0
                                    ? 'Due today'
                                    : `In ${c.days_until_due}d`}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {c.status === 'cancelled' ? (
                          <button
                            onClick={() => setReactivateModal(c)}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                            title="Reactivate this cancelled connection with a fresh plan & due date"
                          >
                            Reactivate
                          </button>
                        ) : !c.kyc_verified || c.status === 'kyc_pending' ? (
                          <button
                            onClick={() => handleOpenCompleteKyc(c)}
                            className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                            title="Complete Aadhaar KYC, plan, equipment & payment before activating"
                          >
                            Complete KYC
                          </button>
                        ) : (
                          <>
                            {c.status === 'suspended' && c.payment_status === 'paid' && (
                              <button
                                onClick={() => handleSetConnection(c, 'active')}
                                className="bg-emerald-600 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer"
                              >
                                Mark Active
                              </button>
                            )}
                            {c.status === 'active' && c.payment_status !== 'paid' && (
                              <button
                                onClick={() => handleSetConnection(c, 'suspended')}
                                className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
                              >
                                Disconnect
                              </button>
                            )}
                            {c.payment_status !== 'paid' || Number(c.amount_due) > 0 ? (
                              <button
                                onClick={() => setPaymentModal(c)}
                                className="bg-emerald-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                              >
                                Collect
                              </button>
                            ) : (
                              <button
                                onClick={() => handleMarkDue(c, 'pending')}
                                className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
                              >
                                Bill Due
                              </button>
                            )}
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {c.status !== 'cancelled' && (
                          <>
                            <button
                              onClick={() => openWhatsAppReminder(c)}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                              title="WhatsApp reminder"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setUpgradeModal(c)}
                              className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg cursor-pointer"
                              title="Schedule upgrade"
                            >
                              <TrendingUp className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => handleViewCustomerDetails(c)}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg cursor-pointer"
                          title="View details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setCustomerModal({ mode: 'edit', data: c })}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteCustomerModal(c)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                          title="Delete customer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Customer</th>
                    <th className="px-5 py-3.5">Active Plan</th>
                    <th className="px-5 py-3.5">Connection</th>
                    <th className="px-5 py-3.5">Payment & Due</th>
                    <th className="px-5 py-3.5">Next Due Date</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                        No customers match your filters.
                      </td>
                    </tr>
                  ) : (
                    customers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                              {c.customer_code}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleViewCustomerDetails(c)}
                              className="font-semibold text-slate-900 hover:text-indigo-600 hover:underline text-left cursor-pointer"
                              title="Click to view complete customer, KYC & equipment details"
                            >
                              {c.name}
                            </button>
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {c.phone} · {c.area || c.address}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-semibold text-slate-900">{c.plan_name || 'No Plan'}</div>
                          {c.speed_mbps && (
                            <div className="text-xs text-slate-500 font-mono-num">
                              {c.speed_mbps} Mbps · {currency}
                              {c.plan_price}/mo{Number(c.billing_months || 1) > 1 ? ` · ${c.billing_months}m cycle` : ''}
                            </div>
                          )}
                          {c.upcoming_plan_id && (
                            <div
                              className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                                c.days_until_due !== null && c.days_until_due <= 5
                                  ? 'text-indigo-800 bg-indigo-100 border-indigo-300'
                                  : 'text-slate-600 bg-slate-50 border-slate-200'
                              }`}
                            >
                              {c.days_until_due !== null && c.days_until_due <= 5
                                ? `Upgrade soon (${c.days_until_due <= 0 ? 'Today' : `${c.days_until_due}d`}): `
                                : 'Next: '}
                              {c.upcoming_speed_mbps} Mbps · {c.upcoming_plan_months || 1}m (
                              {c.upcoming_plan_paid
                                ? `Paid ${c.upcoming_plan_months || 1}m`
                                : c.upcoming_total > 0
                                  ? `Collect ${currency}${Number(c.upcoming_total).toLocaleString()} on renewal`
                                  : 'On renewal'}
                              )
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <StatusBadge status={c.payment_status} />
                            {Number(c.amount_due) > 0 && (
                              <span className="font-bold font-mono-num text-rose-700">
                                {currency}
                                {c.amount_due}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          {c.status === 'cancelled' ? (
                            <div className="text-xs font-semibold text-slate-500">
                              Cancelled
                              {c.cancelled_date && (
                                <div className="text-[11px] font-normal text-slate-400 font-mono-num mt-0.5">
                                  {c.cancelled_date}
                                </div>
                              )}
                            </div>
                          ) : (
                            <>
                              <div className="font-mono-num text-xs font-semibold text-slate-800">
                                {c.next_due_date}
                              </div>
                              {c.days_until_due !== null && c.days_until_due !== undefined && (
                                <div
                                  className={`text-[11px] font-semibold mt-0.5 ${
                                    c.days_until_due < 0
                                      ? 'text-rose-600'
                                      : c.days_until_due <= 5
                                        ? 'text-amber-700'
                                        : 'text-emerald-700'
                                  }`}
                                >
                                  {c.days_until_due < 0
                                    ? `${Math.abs(c.days_until_due)}d overdue`
                                    : c.days_until_due === 0
                                      ? 'Due today'
                                      : `Due in ${c.days_until_due}d`}
                                </div>
                              )}
                            </>
                          )}
                          {c.last_paid_date && (
                            <div className="text-[11px] text-slate-400 font-mono-num">
                              Paid: {c.last_paid_date}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right space-x-1.5 whitespace-nowrap">
                          {c.status === 'cancelled' ? (
                            <button
                              onClick={() => setReactivateModal(c)}
                              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                              title="Reactivate this cancelled connection with a fresh plan & due date"
                            >
                              Reactivate
                            </button>
                          ) : !c.kyc_verified || c.status === 'kyc_pending' ? (
                            <button
                              onClick={() => handleOpenCompleteKyc(c)}
                              className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                              title="Complete Aadhaar KYC, plan, equipment & payment before activating"
                            >
                              Complete KYC
                            </button>
                          ) : (
                            <>
                              {c.status === 'suspended' && c.payment_status === 'paid' && (
                                <button
                                  onClick={() => handleSetConnection(c, 'active')}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer"
                                  title="Customer paid while disconnected — mark Active after turning line ON"
                                >
                                  Mark Active (Paid)
                                </button>
                              )}
                              {c.status === 'active' && c.payment_status !== 'paid' && (
                                <button
                                  onClick={() => handleSetConnection(c, 'suspended')}
                                  className="text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
                                  title="Mark internet disconnected"
                                >
                                  Disconnect
                                </button>
                              )}
                              {c.payment_status !== 'paid' || Number(c.amount_due) > 0 ? (
                                <button
                                  onClick={() => setPaymentModal(c)}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer"
                                >
                                  Collect
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleMarkDue(c, 'pending')}
                                  className="text-xs font-semibold text-amber-700 hover:bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
                                  title="Generate next cycle bill"
                                >
                                  Bill Due
                                </button>
                              )}
                              <button
                                onClick={() => openWhatsAppReminder(c)}
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                                title="Send WhatsApp payment reminder"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setUpgradeModal(c)}
                                className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg cursor-pointer"
                                title="Schedule plan upgrade after current due date"
                              >
                                <TrendingUp className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => handleViewCustomerDetails(c)}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg cursor-pointer"
                            title="View full subscriber details & payment history"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setCustomerModal({ mode: 'edit', data: c })}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg cursor-pointer"
                            title="Edit customer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeleteCustomerModal(c)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                            title="Delete customer"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {/* ================= PAYMENTS & BILLING TAB ================= */}
        {tab === 'payments' && (
          <div className="space-y-8">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Pending & Overdue Collections</h2>
              <p className="text-sm text-slate-500">
                Customers from whom payment needs to be collected. Recording a payment automatically advances their next due date.
              </p>
              {/* Mobile Cards for Pending & Overdue Collections */}
              <div className="mt-4 md:hidden space-y-3">
                {dueCustomersList.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                    No pending or overdue payments right now.
                  </div>
                ) : (
                  dueCustomersList.map((c) => (
                    <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono-num text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                              {c.customer_code}
                            </span>
                            <span className="font-bold text-sm text-slate-900 truncate">{c.name}</span>
                          </div>
                          <div className="text-slate-500 mt-1 truncate">{c.phone} · {c.area || c.address}</div>
                        </div>
                        <StatusBadge status={c.payment_status} />
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <div>
                          <div className="font-semibold text-slate-800">{c.plan_name || 'Custom'}</div>
                          <div className="font-mono-num text-slate-500">Due: {c.next_due_date}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold font-mono-num text-base text-rose-700">
                            {currency}{c.amount_due}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <button
                          onClick={() => setPaymentModal(c)}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2 rounded-lg cursor-pointer text-center"
                        >
                          Record Payment
                        </button>
                        <button
                          onClick={() => openWhatsAppReminder(c)}
                          className="px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Remind
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-4 hidden md:block bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Customer</th>
                      <th className="px-5 py-3.5">Plan</th>
                      <th className="px-5 py-3.5">Due Date</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">Amount Due</th>
                      <th className="px-5 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dueCustomersList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                          No pending or overdue payments right now.
                        </td>
                      </tr>
                    ) : (
                      dueCustomersList.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-4">
                            <div className="font-semibold text-slate-900">
                              {c.name}{' '}
                              <span className="font-mono-num text-xs text-slate-400">
                                ({c.customer_code})
                              </span>
                            </div>
                            <div className="text-xs text-slate-500">{c.phone} · {c.area || c.address}</div>
                          </td>
                          <td className="px-5 py-4 text-slate-700">{c.plan_name || 'Custom'}</td>
                          <td className="px-5 py-4 font-mono-num text-xs text-slate-700">{c.next_due_date}</td>
                          <td className="px-5 py-4">
                            <StatusBadge status={c.payment_status} />
                          </td>
                          <td className="px-5 py-4 font-bold font-mono-num text-rose-700">
                            {currency}
                            {c.amount_due}
                          </td>
                          <td className="px-5 py-4 text-right">
                            <button
                              onClick={() => setPaymentModal(c)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer"
                            >
                              Record Payment
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-slate-900">Payment History Ledger</h3>
                <button
                  onClick={() =>
                    exportToCsv(
                      `payments-${new Date().toISOString().slice(0, 10)}.csv`,
                      ['Date', 'Invoice No', 'Customer Code', 'Customer Name', 'Phone', 'Plan', 'Method', 'Reference', 'Amount'],
                      payments.map((p) => [
                        p.paid_at.slice(0, 10),
                        `INV-${String(p.id).padStart(6, '0')}`,
                        p.customer_code,
                        p.customer_name,
                        p.customer_phone,
                        p.plan_name || '',
                        p.method,
                        p.reference || '',
                        p.amount,
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Payments CSV
                </button>
              </div>
              {/* Mobile Cards for Payment History Ledger */}
              <div className="mt-3 md:hidden space-y-3">
                {payments.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                    No payments recorded yet.
                  </div>
                ) : (
                  payments.map((p) => (
                    <div key={p.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 truncate">
                            {p.customer_name}{' '}
                            <span className="font-mono-num text-xs font-normal text-slate-400">
                              ({p.customer_code})
                            </span>
                          </div>
                          <div className="font-mono-num text-slate-500 mt-0.5">
                            {p.paid_at.slice(0, 10)} · {p.plan_name || '—'}
                          </div>
                        </div>
                        <div className="font-bold font-mono-num text-base text-emerald-700 shrink-0">
                          {currency}{p.amount}
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-slate-500 pt-2 border-t border-slate-100">
                        <span className="font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {p.method}
                        </span>
                        <span className="font-mono-num truncate max-w-[55%]">{p.reference || 'No Ref'}</span>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <button
                          onClick={() => openWhatsAppReceipt(p)}
                          className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 py-2 rounded-lg cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </button>
                        <button
                          onClick={() => setInvoiceModal(p)}
                          className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold text-indigo-600 bg-indigo-50 border border-indigo-200 py-2 rounded-lg cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Invoice
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-3 hidden md:block bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Date</th>
                      <th className="px-5 py-3.5">Customer</th>
                      <th className="px-5 py-3.5">Plan</th>
                      <th className="px-5 py-3.5">Method</th>
                      <th className="px-5 py-3.5">Reference</th>
                      <th className="px-5 py-3.5 text-right">Amount</th>
                      <th className="px-5 py-3.5 text-right">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                          No payments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      payments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-5 py-3.5 font-mono-num text-xs text-slate-600">
                            {p.paid_at.slice(0, 10)}
                          </td>
                          <td className="px-5 py-3.5 font-semibold text-slate-900">
                            {p.customer_name}{' '}
                            <span className="font-mono-num text-xs text-slate-400">
                              ({p.customer_code})
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-slate-600">{p.plan_name || '—'}</td>
                          <td className="px-5 py-3.5">
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {p.method}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 font-mono-num text-xs text-slate-500">
                            {p.reference || '—'}
                          </td>
                          <td className="px-5 py-3.5 text-right font-bold font-mono-num text-emerald-700">
                            {currency}
                            {p.amount}
                          </td>
                          <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              onClick={() => openWhatsAppReceipt(p)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
                              title="Send receipt on WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              WhatsApp
                            </button>
                            <button
                              onClick={() => setInvoiceModal(p)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 border border-indigo-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Invoice
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================= PLANS & BRANDING TAB ================= */}
        {tab === 'plans' && (
          <div className="grid lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">Broadband Plans</h2>
                  <p className="text-sm text-slate-500">Changes here appear live on the customer website.</p>
                </div>
                <button
                  onClick={() =>
                    setPlanModal({
                      mode: 'create',
                      data: {
                        name: '',
                        speed_mbps: 100,
                        upload_mbps: 100,
                        price: 699,
                        billing_cycle: 'monthly',
                        data_limit: 'Unlimited',
                        tagline: '',
                        benefits: ['Symmetrical Fiber Speed', 'Wi-Fi Router/Modem Included'],
                        is_popular: false,
                        is_active: true,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-4 py-2 rounded-xl cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  New Plan
                </button>
              </div>

              <div className="space-y-3">
                {plans.map((plan) => (
                  <div
                    key={plan.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 flex items-start justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{plan.name}</span>
                        <span className="font-mono-num text-xs font-semibold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">
                          {plan.speed_mbps} Mbps
                        </span>
                        {plan.is_popular && (
                          <span className="text-[11px] font-bold uppercase bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                            Popular
                          </span>
                        )}
                        {!plan.is_active && (
                          <span className="text-[11px] font-bold uppercase bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
                            Hidden
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold font-mono-num text-slate-800 mt-1">
                        {currency}
                        {plan.price}/{plan.billing_cycle} · {plan.data_limit}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">{plan.tagline}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setPlanModal({ mode: 'edit', data: plan })}
                        className="p-2 text-slate-500 hover:text-indigo-600 rounded-lg cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeletePlan(plan.id)}
                        className="p-2 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                <h3 className="text-xl font-bold text-slate-900">ISP Branding & Contact</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Customize your ISP name, tagline, currency, and coverage areas.
                </p>

                <form onSubmit={handleSaveSettings} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      ISP Brand Name
                    </label>
                    <input
                      type="text"
                      value={settings.brand_name || ''}
                      onChange={(e) => setSettings({ ...settings, brand_name: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Tagline
                    </label>
                    <input
                      type="text"
                      value={settings.brand_tagline || ''}
                      onChange={(e) => setSettings({ ...settings, brand_tagline: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Currency Symbol
                      </label>
                      <input
                        type="text"
                        value={settings.currency_symbol || ''}
                        onChange={(e) => setSettings({ ...settings, currency_symbol: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Support Phone
                      </label>
                      <input
                        type="text"
                        value={settings.support_phone || ''}
                        onChange={(e) => setSettings({ ...settings, support_phone: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Support Email
                    </label>
                    <input
                      type="email"
                      value={settings.support_email || ''}
                      onChange={(e) => setSettings({ ...settings, support_email: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Service Areas
                    </label>
                    <textarea
                      rows={2}
                      value={settings.service_areas || ''}
                      onChange={(e) => setSettings({ ...settings, service_areas: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Company GSTIN (for Invoices)
                      </label>
                      <input
                        type="text"
                        value={settings.company_gstin || ''}
                        onChange={(e) => setSettings({ ...settings, company_gstin: e.target.value })}
                        placeholder="Optional GSTIN"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Office Address (for Invoices)
                      </label>
                      <input
                        type="text"
                        value={settings.company_address || ''}
                        onChange={(e) => setSettings({ ...settings, company_address: e.target.value })}
                        placeholder="Office address"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-amber-900">
                          GST Billing Mode (Plans listed + GST)
                        </div>
                        <p className="text-[11px] text-amber-800">
                          When enabled, 18% GST is automatically included in Razorpay, Customer Dashboard &amp; Invoices.
                        </p>
                      </div>
                      <select
                        value={settings.gst_enabled === false || settings.gst_enabled === 'false' ? 'false' : 'true'}
                        onChange={(e) => setSettings({ ...settings, gst_enabled: e.target.value })}
                        className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
                      >
                        <option value="true">With 18% GST (Recommended)</option>
                        <option value="false">Without GST (Flat Rate)</option>
                      </select>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-700">
                      Serviceable PIN Codes &amp; Maintenance Banner
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Allowed Serviceable PIN Codes (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={settings.serviceable_pincodes || ''}
                        onChange={(e) =>
                          setSettings({ ...settings, serviceable_pincodes: e.target.value })
                        }
                        placeholder="e.g. 560038, 560034 (leave empty to allow all)"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-num"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.maintenance_enabled === 'true'}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            maintenance_enabled: e.target.checked ? 'true' : 'false',
                          })
                        }
                      />
                      Show Maintenance / Outage Banner on Customer Website
                    </label>
                    <input
                      type="text"
                      value={settings.maintenance_message || ''}
                      onChange={(e) =>
                        setSettings({ ...settings, maintenance_message: e.target.value })
                      }
                      placeholder="e.g. Scheduled fiber maintenance in Sector 14 from 2 AM to 4 AM."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="pt-4 border-t border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-amber-600">
                          Firebase Cloud Backup (fiber-df6b4)
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          All customers, plans, payments, expenses, KYC, tickets &amp; stock auto-sync to Cloud Firestore.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSyncFirebaseNow}
                        disabled={firebaseSyncing}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {firebaseSyncing ? 'Syncing...' : 'Sync Everything Now'}
                      </button>
                    </div>
                    {firebaseStatus && (
                      <div className="text-[11px] rounded-lg px-3 py-2 bg-slate-50 border border-slate-200 text-slate-600">
                        {firebaseStatus.lastError ? (
                          <span className="text-rose-600 font-medium">
                            Sync notice: {firebaseStatus.lastError}
                          </span>
                        ) : firebaseStatus.lastSyncAt ? (
                          <span className="text-emerald-700 font-medium">
                            Last synced: {new Date(firebaseStatus.lastSyncAt).toLocaleString('en-IN')}
                          </span>
                        ) : (
                          <span>Auto-sync active on every save.</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        UPI QR Collection Settings (On-Site &amp; Direct Pay)
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Used to generate pre-filled QR codes with exact Plan + GST + Deposit amount during installation or collection.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Merchant / Business UPI ID
                        </label>
                        <input
                          type="text"
                          value={settings.upi_id || ''}
                          onChange={(e) => setSettings({ ...settings, upi_id: e.target.value })}
                          placeholder="e.g. cityfiber@okicici"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          UPI Payee Display Name
                        </label>
                        <input
                          type="text"
                          value={settings.upi_name || settings.brand_name || ''}
                          onChange={(e) => setSettings({ ...settings, upi_name: e.target.value })}
                          placeholder="e.g. CityFiber Broadband"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                        Email OTP Settings (Your Mail / Gmail SMTP)
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Configure your Gmail + App Password (or business SMTP) to send real signup &amp; password-reset OTPs.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          SMTP Host
                        </label>
                        <input
                          type="text"
                          value={settings.smtp_host || 'smtp.gmail.com'}
                          onChange={(e) => setSettings({ ...settings, smtp_host: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          SMTP Port
                        </label>
                        <input
                          type="text"
                          value={settings.smtp_port || '587'}
                          onChange={(e) => setSettings({ ...settings, smtp_port: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Your Email (SMTP User)
                      </label>
                      <input
                        type="email"
                        value={settings.smtp_user || ''}
                        onChange={(e) => setSettings({ ...settings, smtp_user: e.target.value })}
                        placeholder="yourname@gmail.com"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        App Password (SMTP Pass)
                      </label>
                      <input
                        type="password"
                        value={settings.smtp_pass || ''}
                        onChange={(e) => setSettings({ ...settings, smtp_pass: e.target.value })}
                        placeholder="16-character Gmail App Password"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-num"
                      />
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        Razorpay Payment Gateway (Ready for Future Activation)
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Keep disabled until your Razorpay account is active. When ready, paste your API keys and enable online checkout.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.razorpay_enabled === 'true'}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            razorpay_enabled: e.target.checked ? 'true' : 'false',
                          })
                        }
                      />
                      Enable Online Razorpay Payments on Quick Pay
                    </label>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Razorpay Key ID
                      </label>
                      <input
                        type="text"
                        value={settings.razorpay_key_id || ''}
                        onChange={(e) => setSettings({ ...settings, razorpay_key_id: e.target.value })}
                        placeholder="rzp_live_..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Razorpay Key Secret
                      </label>
                      <input
                        type="password"
                        value={settings.razorpay_key_secret || ''}
                        onChange={(e) =>
                          setSettings({ ...settings, razorpay_key_secret: e.target.value })
                        }
                        placeholder="Razorpay Secret Key"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-num"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 rounded-xl text-sm cursor-pointer"
                  >
                    Save Branding, Email &amp; Gateway Settings
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* ================= HOMEPAGE BANNERS TAB ================= */}
        {tab === 'banners' && (
          <div className="grid lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900">Add Swipeable Banner</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Upload promo banners or fiber offers. They appear in the swipeable slider on the customer homepage.
                </p>

                <form onSubmit={handleAddBanner} className="mt-5 space-y-4 text-sm">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Upload Image File (PNG, JPG, WebP)
                    </label>
                    <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-xl p-5 cursor-pointer bg-slate-50 transition-colors">
                      <Upload className="w-5 h-5 text-slate-500" />
                      <span className="text-xs font-medium text-slate-600">
                        {bannerForm.image_data ? 'Image selected (ready to upload)' : 'Click to choose image from computer'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleBannerFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {bannerForm.image_data && (
                    <div className="relative rounded-xl overflow-hidden border border-slate-200">
                      <img
                        src={bannerForm.image_data}
                        alt="Preview"
                        className="w-full h-36 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setBannerForm((p) => ({ ...p, image_data: '' }))}
                        className="absolute top-2 right-2 bg-slate-900/80 text-white p-1 rounded-full cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Or Paste Image URL
                    </label>
                    <input
                      type="text"
                      value={bannerForm.image_url}
                      onChange={(e) =>
                        setBannerForm({ ...bannerForm, image_url: e.target.value, image_data: '' })
                      }
                      placeholder="https://example.com/promo-banner.jpg"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Optional Overlay Title
                    </label>
                    <input
                      type="text"
                      value={bannerForm.title}
                      onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })}
                      placeholder="Leave empty if text is already in the image"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Click-through Link
                    </label>
                    <select
                      value={bannerForm.link_url}
                      onChange={(e) => setBannerForm({ ...bannerForm, link_url: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="#plans">Scroll to Broadband Plans (#plans)</option>
                      <option value="#get-connected">Scroll to Connection Form (#get-connected)</option>
                      <option value="#check-plan">Scroll to Check My Plan (#check-plan)</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={bannerSaving || (!bannerForm.image_data && !bannerForm.image_url)}
                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 rounded-xl text-sm cursor-pointer disabled:opacity-50"
                  >
                    {bannerSaving ? 'Uploading...' : 'Add Banner to Slider'}
                  </button>
                </form>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Active Slider Images ({banners.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Reorder slides with the arrows, hide/show slides, or delete old promos.
                </p>
              </div>

              {banners.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                  No banners yet. Upload your first banner image on the left.
                </div>
              ) : (
                <div className="space-y-3">
                  {banners.map((b, idx) => (
                    <div
                      key={b.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4 shadow-xs"
                    >
                      <img
                        src={b.image_url}
                        alt={b.title || `Banner ${idx + 1}`}
                        className="w-full sm:w-44 h-24 object-cover rounded-xl border border-slate-200 shrink-0 bg-slate-100"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono-num font-bold text-slate-400">
                            #{idx + 1}
                          </span>
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {b.title || 'Image Banner (No overlay text)'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 truncate">
                          Link: {b.link_url || '#plans'}
                        </div>
                        <div className="mt-2">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              b.is_active
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border border-slate-200'
                            }`}
                          >
                            {b.is_active ? 'Visible' : 'Hidden'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 self-end sm:self-center">
                        <button
                          onClick={() => handleMoveBanner(idx, -1)}
                          disabled={idx === 0}
                          className="p-2 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                          title="Move earlier"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleMoveBanner(idx, 1)}
                          disabled={idx === banners.length - 1}
                          className="p-2 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                          title="Move later"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleToggleBanner(b)}
                          className="p-2 text-slate-500 hover:text-indigo-600 cursor-pointer"
                          title={b.is_active ? 'Hide banner' : 'Show banner'}
                        >
                          {b.is_active ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => handleDeleteBanner(b.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Delete banner"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= REVENUE, EXPENSES & P&L CRM TAB ================= */}
        {tab === 'finance' && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  Revenue, Expenses &amp; Profit / Loss CRM
                </h2>
                <p className="text-sm text-slate-500">
                  Track worker salaries, router &amp; fiber equipment purchases, upstream bandwidth costs, and net profit.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={financeMonth}
                  onChange={(e) => {
                    setFinanceMonth(e.target.value);
                    setFinanceDate('');
                    setFinancePage(1);
                  }}
                  className="text-sm rounded-xl border border-slate-200 px-3 py-2 bg-white font-medium"
                >
                  <option value="all">All Time</option>
                  <option value="6m">Last 6 Months</option>
                  <option value="3m">Last 3 Months</option>
                  <option value="1m">This Month</option>
                  {(finance.monthlyTrend || []).map((m) => (
                    <option key={m.month} value={m.month}>
                      Month: {m.month}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() =>
                    exportToCsv(
                      `expenses-pnl-${new Date().toISOString().slice(0, 10)}.csv`,
                      ['Date', 'Title', 'Category', 'Paid To', 'Method', 'Amount', 'Notes'],
                      (finance.expenses || []).map((e) => [
                        e.expense_date,
                        e.title,
                        e.category,
                        e.paid_to || '',
                        e.payment_method,
                        e.amount,
                        e.notes || '',
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold px-3.5 py-2.5 rounded-xl cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export CSV
                </button>
                <button
                  onClick={() =>
                    setExpenseModal({
                      mode: 'create',
                      data: {
                        title: '',
                        category: 'Worker Salary',
                        amount: '',
                        expense_date: new Date().toISOString().slice(0, 10),
                        paid_to: '',
                        payment_method: 'Bank Transfer',
                        notes: '',
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Expense
                </button>
              </div>
            </div>

            {/* P&L KPI Cards (Reseller / Upstream Split Model) */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Customer Collected
                </div>
                <div className="mt-2 text-2xl font-extrabold font-mono-num text-slate-900">
                  {currency}
                  {Number(finance.summary?.totalCollected || 0).toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">Total billed &amp; paid</div>
              </div>

              <div className="bg-white border border-amber-200 rounded-2xl p-5 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                  Upstream ISP Share
                </div>
                <div className="mt-2 text-2xl font-extrabold font-mono-num text-amber-700">
                  {currency}
                  {Number(finance.summary?.totalUpstreamShare || 0).toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">Goes to RailWire / upstream</div>
              </div>

              <div className="bg-white border border-indigo-200 rounded-2xl p-5 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                  Your Gross Revenue
                </div>
                <div className="mt-2 text-2xl font-extrabold font-mono-num text-indigo-700">
                  {currency}
                  {Number(finance.summary?.yourGrossRevenue || 0).toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">Collected − Upstream share</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Operating Expenses
                </div>
                <div className="mt-2 text-2xl font-extrabold font-mono-num text-rose-700">
                  {currency}
                  {Number(finance.summary?.totalExpenses || 0).toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">Salaries, routers &amp; ops</div>
              </div>

              <div
                className={`bg-white border rounded-2xl p-5 shadow-sm ${
                  (finance.summary?.netProfit || 0) >= 0 ? 'border-emerald-300' : 'border-rose-300'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Net {(finance.summary?.netProfit || 0) >= 0 ? 'Profit' : 'Loss'}
                </div>
                <div
                  className={`mt-2 text-2xl font-extrabold font-mono-num ${
                    (finance.summary?.netProfit || 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {(finance.summary?.netProfit || 0) < 0 ? '-' : ''}
                  {currency}
                  {Math.abs(Number(finance.summary?.netProfit || 0)).toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">Your Revenue − Expenses</div>
              </div>
            </div>

            {/* Non-Taxable Security Deposit Liability Note */}
            <div className="bg-slate-900 text-slate-100 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-bold text-amber-300">Refundable Security Deposits (Excluded from Profit &amp; GST):</span>{' '}
                Held Liability: <strong className="font-mono-num">{currency}{Number(finance.summary?.depositsHeldTotal || 0).toLocaleString()}</strong> ·
                Refunded: <strong className="font-mono-num">{currency}{Number(finance.summary?.depositsRefundedTotal || 0).toLocaleString()}</strong>
              </div>
              <button
                type="button"
                onClick={() => setTab('deposits')}
                className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
              >
                Manage Deposits &amp; Refunds →
              </button>
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              {/* Expense Breakdown by Category */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                <h3 className="font-bold text-slate-900">Expenses by Category</h3>
                <div className="mt-4 space-y-3">
                  {(finance.categoryBreakdown || []).length === 0 ? (
                    <div className="text-sm text-slate-500 py-4">No expenses recorded yet.</div>
                  ) : (
                    finance.categoryBreakdown.map((cat) => (
                      <div key={cat.category} className="flex items-center justify-between text-sm">
                        <div>
                          <div className="font-semibold text-slate-800">{cat.category}</div>
                          <div className="text-xs text-slate-400">{cat.count} entries</div>
                        </div>
                        <div className="font-bold font-mono-num text-slate-900">
                          {currency}
                          {Number(cat.total).toLocaleString()}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Monthly P&L Trend */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100">
                  <h3 className="font-bold text-slate-900">Monthly Profit &amp; Loss Summary</h3>
                </div>
                {/* Mobile Monthly P&L Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {(finance.monthlyTrend || []).length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-500">No monthly data yet.</div>
                  ) : (
                    finance.monthlyTrend.map((m) => (
                      <div key={m.month} className="p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono-num font-bold text-sm text-slate-900">{m.month}</span>
                          <span
                            className={`font-mono-num font-bold text-sm ${
                              m.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {m.profit < 0 ? '-' : '+'}
                            {currency}{Math.abs(Number(m.profit || 0)).toLocaleString()}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-slate-600">
                          <div>Collected: <strong className="font-mono-num text-slate-900">{currency}{Number(m.collected || 0).toLocaleString()}</strong></div>
                          <div>Upstream: <strong className="font-mono-num text-amber-700">{currency}{Number(m.upstreamShare || 0).toLocaleString()}</strong></div>
                          <div>Margin: <strong className="font-mono-num text-indigo-700">{currency}{Number(m.grossRevenue || 0).toLocaleString()}</strong></div>
                          <div>Expenses: <strong className="font-mono-num text-rose-700">{currency}{Number(m.expenses || 0).toLocaleString()}</strong></div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Month</th>
                        <th className="px-4 py-3 text-right">Collected</th>
                        <th className="px-4 py-3 text-right">Upstream</th>
                        <th className="px-4 py-3 text-right">Your Margin</th>
                        <th className="px-4 py-3 text-right">Expenses</th>
                        <th className="px-4 py-3 text-right">Net P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(finance.monthlyTrend || []).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                            No monthly data yet.
                          </td>
                        </tr>
                      ) : (
                        finance.monthlyTrend.map((m) => (
                          <tr key={m.month}>
                            <td className="px-4 py-3 font-mono-num font-semibold text-slate-900">
                              {m.month}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-num text-slate-700">
                              {currency}
                              {Number(m.collected || 0).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-num text-amber-700">
                              {currency}
                              {Number(m.upstreamShare || 0).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-num font-semibold text-indigo-700">
                              {currency}
                              {Number(m.grossRevenue || 0).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-num text-rose-700">
                              {currency}
                              {Number(m.expenses || 0).toLocaleString()}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono-num font-bold ${
                                m.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {m.profit < 0 ? '-' : '+'}
                              {currency}
                              {Math.abs(Number(m.profit || 0)).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Expenses Filter Bar + Paginated Ledger (10 / 20 / 30 per page) */}
            {(() => {
              const allExpenses = finance.expenses || [];
              const totalItems = allExpenses.length;
              const totalPages = Math.max(1, Math.ceil(totalItems / financePageSize));
              const safePage = Math.min(financePage, totalPages);
              const startIdx = (safePage - 1) * financePageSize;
              const pageExpenses = allExpenses.slice(startIdx, startIdx + financePageSize);

              return (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                  <div className="p-4 sm:px-6 border-b border-slate-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-900">Recorded Expenses &amp; Payouts</h3>
                        <p className="text-xs text-slate-500">
                          Filtered Total:{' '}
                          <span className="font-mono-num font-bold text-rose-700">
                            {currency}
                            {Number(finance.filteredExpenseTotal ?? 0).toLocaleString()}
                          </span>{' '}
                          across {totalItems} {totalItems === 1 ? 'entry' : 'entries'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-500">Show:</span>
                        {[10, 20, 30].map((size) => (
                          <button
                            key={size}
                            type="button"
                            onClick={() => {
                              setFinancePageSize(size);
                              setFinancePage(1);
                            }}
                            className={`px-2.5 py-1 rounded-lg font-mono-num font-semibold border cursor-pointer ${
                              financePageSize === size
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {size}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Search by Title, Category, Date, or Amount */}
                    <div className="grid sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-5 relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={financeSearch}
                          onChange={(e) => {
                            setFinanceSearch(e.target.value);
                            setFinancePage(1);
                          }}
                          placeholder="Search title, worker/vendor, or exact amount..."
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <select
                          value={financeCategory}
                          onChange={(e) => {
                            setFinanceCategory(e.target.value);
                            setFinancePage(1);
                          }}
                          className="w-full text-xs rounded-xl border border-slate-200 px-3 py-2 bg-white"
                        >
                          <option value="all">All Categories</option>
                          <option value="Worker Salary">Worker Salary</option>
                          <option value="Upstream ISP / RailWire">Upstream ISP / RailWire</option>
                          <option value="Equipment & Routers">Equipment &amp; Routers</option>
                          <option value="Fiber & Cable">Fiber &amp; Cable</option>
                          <option value="Office & Rent">Office &amp; Rent</option>
                          <option value="Maintenance">Maintenance</option>
                          <option value="Marketing">Marketing</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div className="sm:col-span-3 flex gap-1.5">
                        <input
                          type="date"
                          value={financeDate}
                          onChange={(e) => {
                            setFinanceDate(e.target.value);
                            setFinancePage(1);
                          }}
                          className="flex-1 text-xs rounded-xl border border-slate-200 px-2.5 py-2 font-mono-num"
                          title="Filter by exact date"
                        />
                        {(financeDate || financeCategory !== 'all' || financeSearch || financeMonth !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setFinanceDate('');
                              setFinanceCategory('all');
                              setFinanceSearch('');
                              setFinanceMonth('all');
                              setFinancePage(1);
                            }}
                            className="px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-xl cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Mobile Expenses Cards */}
                  <div className="md:hidden divide-y divide-slate-100">
                    {pageExpenses.length === 0 ? (
                      <div className="p-8 text-center text-sm text-slate-500">
                        No expenses match your current filters.
                      </div>
                    ) : (
                      pageExpenses.map((exp) => (
                        <div key={exp.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-slate-900">{exp.title}</div>
                              <div className="font-mono-num text-slate-500 mt-0.5">{exp.expense_date}</div>
                            </div>
                            <div className="font-bold font-mono-num text-sm text-rose-700 shrink-0">
                              {currency}{Number(exp.amount).toLocaleString()}
                            </div>
                          </div>
                          {exp.notes && <div className="text-slate-500">{exp.notes}</div>}
                          <div className="flex items-center justify-between pt-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                {exp.category}
                              </span>
                              <span className="text-slate-500">
                                {exp.paid_to ? `To: ${exp.paid_to} · ` : ''}{exp.payment_method}
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => setExpenseModal({ mode: 'edit', data: exp })}
                                className="p-1.5 text-slate-500 hover:text-indigo-600 cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteExpense(exp.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-5 py-3.5">Date</th>
                          <th className="px-5 py-3.5">Title &amp; Notes</th>
                          <th className="px-5 py-3.5">Category</th>
                          <th className="px-5 py-3.5">Paid To</th>
                          <th className="px-5 py-3.5">Method</th>
                          <th className="px-5 py-3.5 text-right">Amount</th>
                          <th className="px-5 py-3.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pageExpenses.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                              No expenses match your current filters.
                            </td>
                          </tr>
                        ) : (
                          pageExpenses.map((exp) => (
                            <tr key={exp.id} className="hover:bg-slate-50/70">
                              <td className="px-5 py-3.5 font-mono-num text-xs text-slate-600">
                                {exp.expense_date}
                              </td>
                              <td className="px-5 py-3.5">
                                <div className="font-semibold text-slate-900">{exp.title}</div>
                                {exp.notes && <div className="text-xs text-slate-500">{exp.notes}</div>}
                              </td>
                              <td className="px-5 py-3.5">
                                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                  {exp.category}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-slate-600">{exp.paid_to || '—'}</td>
                              <td className="px-5 py-3.5 text-xs text-slate-500">{exp.payment_method}</td>
                              <td className="px-5 py-3.5 text-right font-bold font-mono-num text-rose-700">
                                {currency}
                                {Number(exp.amount).toLocaleString()}
                              </td>
                              <td className="px-5 py-3.5 text-right space-x-1 whitespace-nowrap">
                                <button
                                  onClick={() => setExpenseModal({ mode: 'edit', data: exp })}
                                  className="p-1.5 text-slate-500 hover:text-indigo-600 cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDeleteExpense(exp.id)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Client-side Pagination Controls */}
                  {totalItems > financePageSize && (
                    <div className="px-6 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                      <span className="font-mono-num">
                        Showing {startIdx + 1}–{Math.min(startIdx + financePageSize, totalItems)} of {totalItems}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setFinancePage((p) => Math.max(1, p - 1))}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          Previous
                        </button>
                        <span className="font-mono-num">
                          Page {safePage} / {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setFinancePage((p) => Math.min(totalPages, p + 1))}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* ================= KYC & EQUIPMENT REGISTRY TAB ================= */}
        {tab === 'kyc' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  KYC &amp; Equipment Form
                </h2>
                <p className="text-sm text-slate-500">
                  Fill out on-site customer KYC, address, Aadhaar, plan, and installed routers/cables—saves directly into Customers &amp; Plans.
                </p>
              </div>
              <div className="inline-flex p-1 rounded-xl bg-slate-200/70">
                <button
                  type="button"
                  onClick={() => setKycSubTab('form')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    kycSubTab === 'form' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  + New Customer KYC Form
                </button>
                <button
                  type="button"
                  onClick={() => setKycSubTab('records')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    kycSubTab === 'records' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Saved Records ({kycRecords.length})
                </button>
              </div>
            </div>

            {kycSubTab === 'form' ? (
              <form
                onSubmit={(e) => handleSaveKycOnboarding(e, { openPayment: true })}
                className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-sm space-y-6"
              >
                {kycForm.linked_customer_id && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                    <span>
                      <strong>Completing KYC for Existing Customer:</strong> Fill 12-digit Aadhaar, Plan, Tenure, Security Deposit &amp; Equipment, then click Save to activate.
                    </span>
                    <button
                      type="button"
                      onClick={() => setKycForm((prev) => ({ ...prev, linked_customer_id: null }))}
                      className="text-amber-800 underline cursor-pointer shrink-0"
                    >
                      New Customer Instead
                    </button>
                  </div>
                )}
                {kycForm.linked_lead_id && (
                  <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex items-center justify-between gap-2">
                    <span>
                      <strong>Confirmed Lead Loaded:</strong> Completing KYC &amp; payment will automatically mark this lead as converted.
                    </span>
                    <button
                      type="button"
                      onClick={() => setKycForm((prev) => ({ ...prev, linked_lead_id: null }))}
                      className="text-indigo-700 underline cursor-pointer shrink-0"
                    >
                      Unlink
                    </button>
                  </div>
                )}
                {/* Section 1: Customer & KYC Info */}
                <div className="space-y-4">
                  <div className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                    1. Customer &amp; KYC Details
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Customer Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={kycForm.name}
                        onChange={(e) => setKycForm({ ...kycForm, name: e.target.value })}
                        placeholder="Full name as per Aadhaar"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Phone Number *
                      </label>
                      <input
                        type="tel"
                        required
                        value={kycForm.phone}
                        onChange={(e) => setKycForm({ ...kycForm, phone: e.target.value })}
                        placeholder="10-digit mobile"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Alternate Phone
                      </label>
                      <input
                        type="tel"
                        value={kycForm.alternate_phone}
                        onChange={(e) => setKycForm({ ...kycForm, alternate_phone: e.target.value })}
                        placeholder="Optional backup number"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Aadhaar Card Number (12 digits) *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        pattern="\d{12}"
                        title="Enter exact 12-digit Aadhaar number"
                        required
                        value={kycForm.aadhaar_number}
                        onChange={(e) => setKycForm({ ...kycForm, aadhaar_number: cleanAadhaar(e.target.value) })}
                        placeholder="12-digit Aadhaar number"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Email Address
                      </label>
                      <input
                        type="email"
                        value={kycForm.email}
                        onChange={(e) => setKycForm({ ...kycForm, email: e.target.value })}
                        placeholder="For bills & Quick Pay"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5"
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={kycForm.kyc_verified}
                          onChange={(e) => setKycForm({ ...kycForm, kyc_verified: e.target.checked })}
                        />
                        Aadhaar / KYC Verified On-Site
                      </label>
                    </div>
                  </div>
                </div>

                {/* Section 2: Address & GPS Location */}
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <span className="text-sm font-bold text-slate-900">
                      2. Installation Address &amp; Location
                    </span>
                    <button
                      type="button"
                      onClick={handlePinKycGps}
                      disabled={kycGpsLoading}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      {kycGpsLoading ? 'Getting GPS...' : 'Pin Current GPS Location'}
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Complete Doorstep Address *
                      </label>
                      <input
                        type="text"
                        required
                        value={kycForm.address}
                        onChange={(e) => setKycForm({ ...kycForm, address: e.target.value })}
                        placeholder="Flat/House No., Floor, Building, Street, Landmark"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Area / Locality *
                      </label>
                      <input
                        type="text"
                        required
                        value={kycForm.area}
                        onChange={(e) => setKycForm({ ...kycForm, area: e.target.value })}
                        placeholder="e.g. Indiranagar"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Google Maps / GPS Location Link
                      </label>
                      <input
                        type="text"
                        value={kycForm.map_link}
                        onChange={(e) => setKycForm({ ...kycForm, map_link: e.target.value })}
                        placeholder="Tap 'Pin Current GPS Location' on your phone or paste Google Maps link"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono-num"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 3: Plan, Tenure & Security Deposit */}
                <div className="space-y-4">
                  <div className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                    3. Plan, Tenure &amp; Security Deposit
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4 text-sm">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Broadband Plan *
                      </label>
                      <select
                        required
                        value={kycForm.plan_id || (plans[0]?.id ? String(plans[0].id) : '')}
                        onChange={(e) => {
                          const nextPlanId = e.target.value;
                          const nextPlan = plans.find((p) => String(p.id) === String(nextPlanId));
                          const avail = getAvailableTenures(nextPlan);
                          const nextTenure = avail.includes(Number(kycForm.tenure_months))
                            ? Number(kycForm.tenure_months)
                            : avail[0];
                          setKycForm({ ...kycForm, plan_id: nextPlanId, tenure_months: nextTenure });
                        }}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 bg-white"
                      >
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.speed_mbps} Mbps — {currency}
                            {p.price})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Plan Tenure
                      </label>
                      {(() => {
                        const selId = kycForm.plan_id || (plans[0]?.id ? String(plans[0].id) : '');
                        const selPlan = plans.find((p) => String(p.id) === String(selId));
                        const avail = getAvailableTenures(selPlan);
                        const curTenure = avail.includes(Number(kycForm.tenure_months))
                          ? Number(kycForm.tenure_months)
                          : avail[0];
                        return (
                          <select
                            value={curTenure}
                            onChange={(e) => setKycForm({ ...kycForm, tenure_months: Number(e.target.value) })}
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 bg-white"
                          >
                            {avail.map((m) => (
                              <option key={m} value={m}>
                                {m === 1 ? '1 Month' : `${m} Months`}
                              </option>
                            ))}
                          </select>
                        );
                      })()}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Security Deposit ({currency})
                      </label>
                      <input
                        type="number"
                        value={kycForm.security_deposit}
                        onChange={(e) =>
                          setKycForm({ ...kycForm, security_deposit: Number(e.target.value) })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Activation Charge ({currency})
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={kycForm.activation_charge ?? 0}
                        onChange={(e) =>
                          setKycForm({ ...kycForm, activation_charge: Math.max(0, Number(e.target.value)) })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Installation Date
                      </label>
                      <input
                        type="date"
                        value={kycForm.installation_date}
                        onChange={(e) =>
                          setKycForm({ ...kycForm, installation_date: e.target.value })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono-num"
                      />
                    </div>
                  </div>

                  {/* Live Installation Total Breakdown */}
                  {(() => {
                    const selId = kycForm.plan_id || (plans[0]?.id ? String(plans[0].id) : '');
                    const selPlan = plans.find((p) => String(p.id) === String(selId));
                    const months = Number(kycForm.tenure_months || 1);
                    const tiers = selPlan?.pricing_tiers || {};
                    const monthlyBase = Number(tiers[String(months)] ?? selPlan?.price ?? 0);
                    const planBase = monthlyBase * months;
                    const gstOn = isGstEnabled(settings);
                    const gstRateVal = getGstRate(settings);
                    const actAmt = Math.max(0, Number(kycForm.activation_charge || 0));
                    const taxableBase = planBase + actAmt;
                    const planWithGst = calcWithGst(taxableBase, gstOn, gstRateVal);
                    const gstAmt = Math.max(0, planWithGst - taxableBase);
                    const dep = Number(kycForm.security_deposit || 0);
                    const grandTotal = planWithGst + dep;
                    return (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                        <div>
                          <div className="text-slate-500">Plan ({months}m base)</div>
                          <div className="font-bold font-mono-num text-slate-900 mt-0.5">
                            {currency}{planBase.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Activation</div>
                          <div className="font-bold font-mono-num text-slate-900 mt-0.5">
                            {currency}{actAmt.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">{gstOn ? `GST (${gstRateVal}%)` : 'GST'}</div>
                          <div className="font-bold font-mono-num text-slate-900 mt-0.5">
                            {gstOn ? `${currency}${gstAmt.toLocaleString()}` : 'Exempt'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Security Deposit</div>
                          <div className="font-bold font-mono-num text-slate-900 mt-0.5">
                            {currency}{dep.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-indigo-700 font-semibold">Total to Collect</div>
                          <div className="font-extrabold font-mono-num text-base text-indigo-700 mt-0.5">
                            {currency}{grandTotal.toLocaleString()}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Section 4: Equipment Issued at Installation */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <span className="text-sm font-bold text-slate-900">
                      4. Equipment &amp; Accessories Given at Installation
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setKycEquipRows((prev) => [
                          ...prev,
                          { item_name: 'Drop Fiber Cable', brand_model: '', serial_number: '', quantity: '50m', notes: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Another Item
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {kycEquipRows.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid sm:grid-cols-12 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs items-center"
                      >
                        <div className="sm:col-span-3">
                          <select
                            value={row.item_name}
                            onChange={(e) => {
                              const copy = [...kycEquipRows];
                              copy[idx].item_name = e.target.value;
                              setKycEquipRows(copy);
                            }}
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white font-medium"
                          >
                            <option value="ONT / Wi-Fi Router">ONT / Wi-Fi Router</option>
                            <option value="Power Adapter (12V)">Power Adapter (12V)</option>
                            <option value="Fiber Patch Cord (SC/APC)">Fiber Patch Cord (SC/APC)</option>
                            <option value="Drop Fiber Cable">Drop Fiber Cable</option>
                            <option value="LAN / Ethernet Cable">LAN / Ethernet Cable</option>
                            <option value="ONU + Separate Router">ONU + Separate Router</option>
                            <option value="Fiber Rosette / Termination Box">Fiber Rosette / Box</option>
                            <option value="Other Accessory">Other Accessory</option>
                          </select>
                        </div>
                        <div className="sm:col-span-3">
                          <input
                            value={row.brand_model}
                            onChange={(e) => {
                              const copy = [...kycEquipRows];
                              copy[idx].brand_model = e.target.value;
                              setKycEquipRows(copy);
                            }}
                            placeholder={row.item_name === 'Other Accessory' ? 'Name / Model' : 'Brand / Model'}
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <input
                            value={row.serial_number}
                            onChange={(e) => {
                              const copy = [...kycEquipRows];
                              copy[idx].serial_number = e.target.value;
                              setKycEquipRows(copy);
                            }}
                            placeholder="Serial No / MAC ID"
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white font-mono-num"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <input
                            value={row.quantity}
                            onChange={(e) => {
                              const copy = [...kycEquipRows];
                              copy[idx].quantity = e.target.value;
                              setKycEquipRows(copy);
                            }}
                            placeholder="Qty (1 / 80m)"
                            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white font-mono-num"
                          />
                        </div>
                        <div className="sm:col-span-1 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setKycEquipRows((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Remove row"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Installation Notes (optional)
                  </label>
                  <input
                    type="text"
                    value={kycForm.notes}
                    onChange={(e) => setKycForm({ ...kycForm, notes: e.target.value })}
                    placeholder="Any remarks about wiring, pole/FDB box, or router placement"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    Saves into <strong>Customers &amp; Plans</strong>, logs equipment, and opens UPI QR / Cash collection with exact Plan + GST + Deposit.
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                    <button
                      type="button"
                      disabled={kycSaving}
                      onClick={(e) => handleSaveKycOnboarding(e, { openPayment: false })}
                      className="flex-1 sm:flex-none border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold px-4 py-3 rounded-xl text-xs sm:text-sm cursor-pointer disabled:opacity-60"
                    >
                      Save Customer Only
                    </button>
                    <button
                      type="submit"
                      disabled={kycSaving}
                      className="flex-1 sm:flex-none bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 py-3 rounded-xl text-xs sm:text-sm shadow-sm cursor-pointer disabled:opacity-60"
                    >
                      {kycSaving ? 'Saving...' : 'Save & Take Payment (UPI / Cash)'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={kycSearch}
                    onChange={(e) => setKycSearch(e.target.value)}
                    placeholder="Search name, phone, Aadhaar, serial no..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {kycRecords.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                    No customer records found.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {kycRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-xs font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">
                            {rec.customer_code}
                          </span>
                          <span className="font-bold text-base text-slate-900">{rec.name}</span>
                          <StatusBadge status={rec.status} />
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                              rec.kyc_verified
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {rec.kyc_verified ? 'KYC Verified' : 'KYC Pending'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600">
                          <span className="font-mono-num font-medium">{rec.phone}</span>
                          {rec.alternate_phone ? ` / Alt: ${rec.alternate_phone}` : ''}
                          {rec.email ? ` · ${rec.email}` : ''}
                        </div>
                        <div className="text-xs text-slate-600">
                          <span className="font-semibold text-slate-700">Address:</span> {rec.address}
                          {rec.area ? `, ${rec.area}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handleOpenCompleteKyc(rec)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 px-3 py-2 rounded-lg cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {rec.kyc_verified ? 'Edit Full KYC & Plan' : 'Complete KYC'}
                        </button>
                        <button
                          onClick={() => setEquipModal(rec)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Issue Equipment
                        </button>
                      </div>
                    </div>

                    {/* KYC & Plan Metadata Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">Aadhaar Number</div>
                        <div className="font-mono-num font-bold text-slate-900 mt-0.5">
                          {rec.aadhaar_number || 'Not added'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">Active Plan</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {rec.plan_name || 'None'} ({rec.speed_mbps || 0} Mbps)
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">Security Deposit</div>
                        <div className="font-mono-num font-bold text-slate-900 mt-0.5">
                          {currency}
                          {Number(rec.security_deposit ?? 1500).toLocaleString()}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="text-slate-500">Installation Date</div>
                        <div className="font-mono-num font-semibold text-slate-900 mt-0.5">
                          {rec.installation_date || '—'}
                        </div>
                      </div>
                    </div>

                    {/* Issued Equipment List */}
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                        <Router className="w-3.5 h-3.5 text-indigo-600" />
                        <span>
                          Issued Routers, Cables &amp; Accessories ({rec.equipment.length})
                        </span>
                      </div>

                      {rec.equipment.length === 0 ? (
                        <div className="text-xs text-slate-400 italic py-2">
                          No equipment logged yet. Click &ldquo;Issue Equipment&rdquo; to record ONT router, power adapter, or fiber cables given at installation.
                        </div>
                      ) : (
                        <>
                          <div className="md:hidden space-y-2">
                            {rec.equipment.map((eq) => (
                              <div key={eq.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="font-bold text-slate-900">{eq.item_name} (x{eq.quantity})</div>
                                    <div className="text-slate-600 font-mono-num">
                                      {[eq.brand_model, eq.serial_number].filter(Boolean).join(' · ') || 'No model/serial'}
                                    </div>
                                    <div className="text-slate-400 font-mono-num">Issued: {eq.issued_date}</div>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize shrink-0 ${
                                      eq.status === 'returned_good'
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : eq.status === 'returned_damaged' || eq.status === 'missing'
                                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                          : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                    }`}
                                  >
                                    {eq.status.replace('_', ' ')}
                                  </span>
                                </div>
                                {eq.status === 'issued' && (
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    <button
                                      onClick={() => handleEquipmentStatus(eq.id, 'returned_good')}
                                      className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold cursor-pointer"
                                    >
                                      Returned OK
                                    </button>
                                    <button
                                      onClick={() => handleEquipmentStatus(eq.id, 'returned_damaged')}
                                      className="px-2.5 py-1 rounded bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                                    >
                                      Damaged
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                          <div className="hidden md:block border border-slate-200 rounded-xl overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <tr>
                                <th className="px-3.5 py-2">Item</th>
                                <th className="px-3.5 py-2">Brand / Model</th>
                                <th className="px-3.5 py-2">Serial / MAC</th>
                                <th className="px-3.5 py-2">Qty</th>
                                <th className="px-3.5 py-2">Issued</th>
                                <th className="px-3.5 py-2">Status</th>
                                <th className="px-3.5 py-2 text-right">Return / Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {rec.equipment.map((eq) => (
                                <tr key={eq.id}>
                                  <td className="px-3.5 py-2.5 font-semibold text-slate-900">
                                    {eq.item_name}
                                    {eq.notes && (
                                      <div className="text-[11px] font-normal text-slate-500">
                                        {eq.notes}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3.5 py-2.5 text-slate-700">
                                    {eq.brand_model || '—'}
                                  </td>
                                  <td className="px-3.5 py-2.5 font-mono-num text-slate-700">
                                    {eq.serial_number || '—'}
                                  </td>
                                  <td className="px-3.5 py-2.5 font-mono-num">{eq.quantity}</td>
                                  <td className="px-3.5 py-2.5 font-mono-num text-slate-600">
                                    {eq.issued_date}
                                    {eq.returned_date ? (
                                      <div className="text-[10px] text-slate-400">
                                        Ret: {eq.returned_date}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="px-3.5 py-2.5">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                                        eq.status === 'returned_good'
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : eq.status === 'returned_damaged' || eq.status === 'missing'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                            : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                      }`}
                                    >
                                      {eq.status.replace('_', ' ')}
                                    </span>
                                  </td>
                                  <td className="px-3.5 py-2.5 text-right space-x-1 whitespace-nowrap">
                                    {eq.status === 'issued' ? (
                                      <>
                                        <button
                                          onClick={() => handleEquipmentStatus(eq.id, 'returned_good')}
                                          className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold cursor-pointer"
                                        >
                                          Returned OK
                                        </button>
                                        <button
                                          onClick={() => handleEquipmentStatus(eq.id, 'returned_damaged')}
                                          className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                                        >
                                          Damaged
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        onClick={() => handleEquipmentStatus(eq.id, 'issued')}
                                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                                      >
                                        Re-issue
                                      </button>
                                    )}
                                    <button
                                      onClick={() => handleDeleteEquipment(eq.id)}
                                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer align-middle"
                                      title="Delete item"
                                    >
                                      <Trash2 className="w-3.5 h-3.5 inline" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
              </div>
            )}
          </div>
        )}

        {/* ================= SUPPORT TICKETS TAB ================= */}
        {tab === 'tickets' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold text-neutral-900">Support Tickets &amp; Complaints</h1>
                <p className="text-sm text-neutral-500 mt-1">
                  Log call-in complaints, track website complaints, assign technicians, and mark resolution status.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() =>
                    exportToCsv(
                      `support-tickets-${new Date().toISOString().slice(0, 10)}.csv`,
                      ['Ticket No', 'Customer', 'Phone', 'Issue Type', 'Description', 'Status', 'Assigned To', 'Resolution Notes', 'Created At'],
                      tickets.map((t) => [
                        t.ticket_no,
                        t.name,
                        t.phone,
                        t.issue_type,
                        t.description,
                        t.status,
                        t.assigned_to || '',
                        t.resolution_notes || '',
                        t.created_at,
                      ])
                    )
                  }
                  className="px-3.5 py-2 rounded-lg border border-neutral-200 bg-white text-neutral-700 text-xs font-semibold hover:bg-neutral-50 transition-colors flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel/CSV
                </button>
                <button
                  onClick={() => setTicketModal('create')}
                  className="px-4 py-2 rounded-lg bg-[#f97316] text-white text-xs font-bold hover:bg-[#ea580c] transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  Log Call-in Complaint
                </button>
              </div>
            </div>

            {/* Filters & Search */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'logged', label: 'Logged' },
                  { id: 'in_progress', label: 'In Progress' },
                  { id: 'resolved', label: 'Resolved' },
                  { id: 'closed', label: 'Closed' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setTicketStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      ticketStatusFilter === f.id
                        ? 'bg-neutral-900 text-white'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  placeholder="Search ticket no, name, phone..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-neutral-200 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                />
              </div>
            </div>

            {/* Ticket List */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 overflow-hidden">
              {tickets.length === 0 ? (
                <div className="p-10 text-center text-sm text-neutral-500">
                  No support tickets match the current filter.
                </div>
              ) : (
                <>
                  {/* Mobile Support Tickets Cards */}
                  <div className="md:hidden divide-y divide-neutral-100">
                    {tickets.map((t) => {
                      const statusColor =
                        t.status === 'resolved'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : t.status === 'in_progress'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : t.status === 'closed'
                          ? 'bg-neutral-100 text-neutral-600 border-neutral-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200';
                      return (
                        <div key={t.id} className="p-4 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono-num font-bold text-neutral-900">{t.ticket_no}</span>
                                {t.customer_code && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600">
                                    {t.customer_code}
                                  </span>
                                )}
                              </div>
                              <div className="font-semibold text-sm text-neutral-900 mt-0.5 truncate">{t.name}</div>
                              <div className="font-mono-num text-neutral-500">{t.phone}</div>
                            </div>
                            <select
                              value={t.status}
                              onChange={(e) => handleUpdateTicket(t.id, { status: e.target.value })}
                              className={`px-2.5 py-1 rounded-full border text-[11px] font-bold shrink-0 ${statusColor}`}
                            >
                              <option value="logged">Logged</option>
                              <option value="in_progress">In Progress</option>
                              <option value="resolved">Resolved</option>
                              <option value="closed">Closed</option>
                            </select>
                          </div>
                          <div className="pt-2 border-t border-neutral-100 space-y-1">
                            <div className="font-semibold text-neutral-800">{t.issue_type}</div>
                            <div className="text-neutral-600">{t.description}</div>
                            {t.assigned_to && (
                              <div className="text-neutral-500">
                                Technician: <strong className="text-neutral-800">{t.assigned_to}</strong>
                              </div>
                            )}
                            {t.resolution_notes && (
                              <div className="text-emerald-700">Note: {t.resolution_notes}</div>
                            )}
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-neutral-100">
                            <span className="text-[11px] text-neutral-400">
                              {t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN') : ''}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => setTicketModal(t)}
                                className="px-3 py-1.5 rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100 font-semibold"
                              >
                                Manage
                              </button>
                              <button
                                onClick={() => handleDeleteTicket(t.id)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                                title="Delete Ticket"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        <th className="py-3 px-4">Ticket</th>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Issue</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Assigned</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-xs">
                      {tickets.map((t) => {
                        const statusColor =
                          t.status === 'resolved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : t.status === 'in_progress'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : t.status === 'closed'
                            ? 'bg-neutral-100 text-neutral-600 border-neutral-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200';
                        return (
                          <tr key={t.id} className="hover:bg-neutral-50/60 transition-colors">
                            <td className="py-3 px-4 font-bold text-neutral-900 whitespace-nowrap">
                              <div>{t.ticket_no}</div>
                              <div className="text-[11px] font-normal text-neutral-400">
                                {t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN') : ''}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-neutral-900">{t.name}</div>
                              <div className="text-neutral-500">{t.phone}</div>
                              {t.customer_code && (
                                <span className="inline-block mt-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600">
                                  {t.customer_code}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 max-w-xs">
                              <div className="font-semibold text-neutral-800">{t.issue_type}</div>
                              <div className="text-neutral-500 line-clamp-2">{t.description}</div>
                              {t.resolution_notes && (
                                <div className="text-[11px] text-emerald-700 mt-1">
                                  Note: {t.resolution_notes}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <select
                                value={t.status}
                                onChange={(e) => handleUpdateTicket(t.id, { status: e.target.value })}
                                className={`px-2.5 py-1 rounded-full border text-[11px] font-bold focus:outline-none ${statusColor}`}
                              >
                                <option value="logged">Logged</option>
                                <option value="in_progress">In Progress</option>
                                <option value="resolved">Resolved</option>
                                <option value="closed">Closed</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 text-neutral-700 whitespace-nowrap">
                              {t.assigned_to || <span className="text-neutral-400">Unassigned</span>}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => setTicketModal(t)}
                                  className="px-2.5 py-1 rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100 font-semibold"
                                >
                                  Manage
                                </button>
                                <button
                                  onClick={() => handleDeleteTicket(t.id)}
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                                  title="Delete Ticket"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ================= INVENTORY & STOCK TAB ================= */}
        {tab === 'inventory' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold text-neutral-900">Inventory &amp; Stock Tracker</h1>
                <p className="text-sm text-neutral-500 mt-1">
                  Track routers, adapters, patch cords &amp; fiber cables. Stock auto-deducts when issued in KYC &amp; Equipment and restocks on good return.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() =>
                    exportToCsv(
                      `inventory-stock-${new Date().toISOString().slice(0, 10)}.csv`,
                      ['Item Name', 'Brand / Model', 'Unit', 'Stock Qty', 'Low Alert Qty', 'Unit Cost', 'Total Value', 'Notes'],
                      inventory.map((i) => [
                        i.item_name,
                        i.brand_model || '',
                        i.unit || 'pcs',
                        i.stock_qty,
                        i.min_alert_qty,
                        i.unit_cost || 0,
                        Number(i.stock_qty || 0) * Number(i.unit_cost || 0),
                        i.notes || '',
                      ])
                    )
                  }
                  className="px-3.5 py-2 rounded-lg border border-neutral-200 bg-white text-neutral-700 text-xs font-semibold hover:bg-neutral-50 transition-colors flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel/CSV
                </button>
                <button
                  onClick={() => setInventoryModal({ mode: 'create', data: null })}
                  className="px-4 py-2 rounded-lg bg-[#f97316] text-white text-xs font-bold hover:bg-[#ea580c] transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  Add Stock Item
                </button>
              </div>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border border-neutral-200/80 p-4">
                <div className="text-xs font-semibold text-neutral-500">Tracked Items</div>
                <div className="text-2xl font-extrabold text-neutral-900 mt-1">{inventory.length}</div>
              </div>
              <div className="bg-white rounded-2xl border border-neutral-200/80 p-4">
                <div className="text-xs font-semibold text-neutral-500">Low Stock Alerts</div>
                <div className="text-2xl font-extrabold text-rose-600 mt-1">
                  {inventory.filter((i) => Number(i.stock_qty) <= Number(i.min_alert_qty)).length}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-neutral-200/80 p-4">
                <div className="text-xs font-semibold text-neutral-500">Estimated Stock Value</div>
                <div className="text-2xl font-extrabold text-neutral-900 mt-1">
                  {currency}
                  {inventory
                    .reduce((acc, i) => acc + Number(i.stock_qty || 0) * Number(i.unit_cost || 0), 0)
                    .toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {/* Inventory Table */}
            <div className="bg-white rounded-2xl border border-neutral-200/80 overflow-hidden">
              {inventory.length === 0 ? (
                <div className="p-10 text-center text-sm text-neutral-500">
                  No inventory items added yet.
                </div>
              ) : (
                <>
                  {/* Mobile Inventory & Stock Cards */}
                  <div className="md:hidden divide-y divide-neutral-100">
                    {inventory.map((item) => {
                      const isLow = Number(item.stock_qty) <= Number(item.min_alert_qty);
                      return (
                        <div key={item.id} className="p-4 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-neutral-900 flex items-center gap-2 flex-wrap">
                                {item.item_name}
                                {isLow && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                    Low Stock
                                  </span>
                                )}
                              </div>
                              {item.brand_model && (
                                <div className="text-neutral-500 mt-0.5">{item.brand_model}</div>
                              )}
                              {item.notes && (
                                <div className="text-[11px] text-neutral-400 mt-0.5">{item.notes}</div>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-extrabold text-base text-neutral-900 font-mono-num">
                                {item.stock_qty} <span className="text-xs font-normal text-neutral-500">{item.unit || 'pcs'}</span>
                              </div>
                              <div className="text-[11px] text-neutral-400">min {item.min_alert_qty}</div>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => handleAdjustStock(item, -1)}
                                className="px-2.5 py-1 rounded border border-neutral-200 bg-white font-bold text-neutral-700"
                              >
                                -1
                              </button>
                              <button
                                onClick={() => handleAdjustStock(item, 1)}
                                className="px-2.5 py-1 rounded border border-neutral-200 bg-white font-bold text-neutral-700"
                              >
                                +1
                              </button>
                              <button
                                onClick={() => handleAdjustStock(item, 10)}
                                className="px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 font-bold text-emerald-700"
                              >
                                +10
                              </button>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono-num text-neutral-600">
                                {currency}{Number(item.unit_cost || 0).toLocaleString('en-IN')}
                              </span>
                              <button
                                onClick={() => setInventoryModal({ mode: 'edit', data: item })}
                                className="px-2.5 py-1 rounded-lg border border-neutral-200 text-neutral-700 font-semibold"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeleteInventory(item.id)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                                title="Delete Item"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        <th className="py-3 px-4">Item</th>
                        <th className="py-3 px-4">Unit</th>
                        <th className="py-3 px-4">Current Stock</th>
                        <th className="py-3 px-4">Quick Adjust</th>
                        <th className="py-3 px-4">Unit Cost</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-xs">
                      {inventory.map((item) => {
                        const isLow = Number(item.stock_qty) <= Number(item.min_alert_qty);
                        return (
                          <tr key={item.id} className="hover:bg-neutral-50/60 transition-colors">
                            <td className="py-3 px-4">
                              <div className="font-bold text-neutral-900 flex items-center gap-2">
                                {item.item_name}
                                {isLow && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                    Low Stock
                                  </span>
                                )}
                              </div>
                              {item.brand_model && (
                                <div className="text-neutral-500">{item.brand_model}</div>
                              )}
                              {item.notes && (
                                <div className="text-[11px] text-neutral-400 mt-0.5">{item.notes}</div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-neutral-600">{item.unit || 'pcs'}</td>
                            <td className="py-3 px-4 font-extrabold text-neutral-900">
                              {item.stock_qty}{' '}
                              <span className="text-[11px] font-normal text-neutral-400">
                                (min {item.min_alert_qty})
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  onClick={() => handleAdjustStock(item, -1)}
                                  className="px-2 py-1 rounded border border-neutral-200 bg-white hover:bg-neutral-100 font-bold text-neutral-700"
                                >
                                  -1
                                </button>
                                <button
                                  onClick={() => handleAdjustStock(item, 1)}
                                  className="px-2 py-1 rounded border border-neutral-200 bg-white hover:bg-neutral-100 font-bold text-neutral-700"
                                >
                                  +1
                                </button>
                                <button
                                  onClick={() => handleAdjustStock(item, 10)}
                                  className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 font-bold text-emerald-700"
                                >
                                  +10
                                </button>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-neutral-700">
                              {currency}
                              {Number(item.unit_cost || 0).toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => setInventoryModal({ mode: 'edit', data: item })}
                                  className="px-2.5 py-1 rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-100 font-semibold"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => handleDeleteInventory(item.id)}
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                                  title="Delete Item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ================= DEPOSITS, CANCELLATIONS & REFUNDS TAB ================= */}
        {tab === 'deposits' && (() => {
          const depSummary = depositsData.summary || {};
          const depList = (depositsData.customers || []).filter((c) => {
            if (depositFilter === 'notice') return Boolean(c.cancellation_notice_date) && c.status !== 'cancelled';
            if (depositFilter === 'refund_pending') return c.deposit_status === 'refund_pending';
            if (depositFilter === 'held') return c.deposit_status === 'held';
            if (depositFilter === 'refunded') return c.deposit_status === 'refunded';
            if (depositFilter === 'cancelled') return c.status === 'cancelled';
            return (
              c.deposit_status !== 'not_collected' ||
              Boolean(c.cancellation_notice_date) ||
              c.status === 'cancelled'
            );
          });

          const depBadge = (st) => {
            if (st === 'held') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
            if (st === 'refund_pending') return 'bg-rose-50 text-rose-700 border-rose-200';
            if (st === 'refunded') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
            if (st === 'forfeited') return 'bg-amber-50 text-amber-800 border-amber-200';
            return 'bg-slate-100 text-slate-600 border-slate-200';
          };

          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">
                    Security Deposits, 1-Month Notices &amp; Refunds
                  </h2>
                  <p className="text-sm text-slate-500">
                    Tracked separately from revenue, profit &amp; GST. Manage 1-month cancellation notices, equipment return checks, and 30-day deposit refunds.
                  </p>
                </div>
                <button
                  onClick={() =>
                    exportToCsv(
                      `deposits-cancellations-${new Date().toISOString().slice(0, 10)}.csv`,
                      ['Code', 'Customer', 'Phone', 'Status', 'Deposit Amount', 'Deposit Status', 'Notice Date', 'Effective Cancel', 'Cancelled Date', 'Refund Due Date', 'Equip Issued', 'Equip Returned OK', 'Equip Damaged'],
                      depList.map((c) => [
                        c.customer_code,
                        c.name,
                        c.phone,
                        c.status,
                        c.security_deposit || 0,
                        c.deposit_status,
                        c.cancellation_notice_date || '',
                        c.cancellation_effective_date || '',
                        c.cancelled_date || '',
                        c.refund_due_date || '',
                        c.issued_equip_count || 0,
                        c.returned_ok_count || 0,
                        c.damaged_equip_count || 0,
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold px-3.5 py-2 rounded-xl cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel/CSV
                </button>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                  <div className="text-xs font-semibold text-slate-500">Deposits Held (Non-GST)</div>
                  <div className="mt-1 text-2xl font-extrabold font-mono-num text-indigo-700">
                    {currency}{Number(depSummary.heldTotal || 0).toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{depSummary.heldCount || 0} active holders</div>
                </div>
                <div className="bg-white border border-amber-200 rounded-2xl p-4 shadow-sm">
                  <div className="text-xs font-semibold text-amber-800">1-Month Notice Given</div>
                  <div className="mt-1 text-2xl font-extrabold font-mono-num text-amber-700">
                    {depSummary.noticeCount || 0}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Awaiting cancellation date</div>
                </div>
                <div className="bg-white border border-rose-200 rounded-2xl p-4 shadow-sm">
                  <div className="text-xs font-semibold text-rose-700">Refunds Pending</div>
                  <div className="mt-1 text-2xl font-extrabold font-mono-num text-rose-700">
                    {currency}{Number(depSummary.refundPendingTotal || 0).toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{depSummary.refundPendingCount || 0} cancelled awaiting refund</div>
                </div>
                <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm">
                  <div className="text-xs font-semibold text-emerald-700">Cancelled &amp; Refunded</div>
                  <div className="mt-1 text-2xl font-extrabold font-mono-num text-emerald-700">
                    {depSummary.cancelledCount || 0} <span className="text-sm font-normal text-slate-500">cancelled</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {depSummary.refundedCount || 0} refunded ({currency}{Number(depSummary.refundedTotal || 0).toLocaleString()}) · {depSummary.forfeitedCount || 0} forfeited
                  </div>
                </div>
              </div>

              {/* Filters */}
              <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap gap-2">
                {[
                  { id: 'all', label: 'All Tracked' },
                  { id: 'notice', label: `1-Month Notice (${depSummary.noticeCount || 0})` },
                  { id: 'refund_pending', label: `Refund Pending (${depSummary.refundPendingCount || 0})` },
                  { id: 'held', label: `Held (${depSummary.heldCount || 0})` },
                  { id: 'refunded', label: `Refunded (${depSummary.refundedCount || 0})` },
                  { id: 'cancelled', label: `All Cancelled (${depSummary.cancelledCount || 0})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDepositFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      depositFilter === f.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {depList.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                    No deposit or cancellation records for this filter.
                  </div>
                ) : (
                  depList.map((c) => {
                    const latestReceipt = c.deposit_records?.[0] || null;
                    const settledRec = (c.deposit_records || []).find(
                      (r) => r.type === 'refunded' || r.type === 'forfeited'
                    );
                    const refundedAmt = settledRec
                      ? settledRec.type === 'forfeited'
                        ? 0
                        : Number(settledRec.amount || 0)
                      : null;
                    const deductedAmt = settledRec
                      ? Number(settledRec.deduction_amount || 0) ||
                        (settledRec.type === 'forfeited' ? Number(c.security_deposit || 0) : 0)
                      : 0;
                    return (
                      <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono-num text-[11px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">
                                {c.customer_code}
                              </span>
                              <span className="font-bold text-sm text-slate-900 truncate">{c.name}</span>
                            </div>
                            <div className="font-mono-num text-slate-500 mt-0.5">{c.phone}</div>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold capitalize shrink-0 ${depBadge(c.deposit_status)}`}>
                            {String(c.deposit_status || 'not_collected').replace('_', ' ')}
                          </span>
                        </div>

                        <div className="pt-2 border-t border-slate-100 space-y-1 text-slate-600">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>
                              Deposit: <strong className="font-mono-num text-slate-900">{currency}{c.security_deposit || 0}</strong>
                            </span>
                            {refundedAmt !== null && (
                              <span className="font-mono-num font-semibold text-emerald-700">
                                Refunded: {currency}{refundedAmt.toLocaleString()}
                              </span>
                            )}
                            {deductedAmt > 0 && (
                              <span className="font-mono-num font-semibold text-rose-700">
                                Deducted / Kept: {currency}{deductedAmt.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div>
                            Equipment:{' '}
                            {c.issued_equip_count > 0 ? (
                              <span className="text-amber-700 font-semibold">{c.issued_equip_count} still with customer</span>
                            ) : c.damaged_equip_count > 0 ? (
                              <span className="text-rose-700 font-semibold">{c.damaged_equip_count} damaged/missing</span>
                            ) : c.returned_ok_count > 0 ? (
                              <span className="text-emerald-700 font-semibold">All returned OK</span>
                            ) : (
                              'None logged'
                            )}
                          </div>
                          {c.cancellation_notice_date && (
                            <div>Notice: <span className="font-mono-num font-semibold">{c.cancellation_notice_date}</span> → Effective: <span className="font-mono-num font-semibold">{c.cancellation_effective_date}</span></div>
                          )}
                          {c.cancelled_date && (
                            <div>Cancelled: <span className="font-mono-num font-semibold">{c.cancelled_date}</span> · Refund Due: <span className="font-mono-num font-semibold text-rose-700">{c.refund_due_date}</span></div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                          {c.deposit_status === 'not_collected' && (
                            <button
                              onClick={() => setDepositActionModal({ action: 'collected', customer: c })}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold"
                            >
                              Collect Deposit
                            </button>
                          )}
                          {c.status !== 'cancelled' && (
                            <button
                              onClick={() => setDepositActionModal({ action: 'notice', customer: c })}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold"
                            >
                              {c.cancellation_notice_date ? 'Edit Notice' : '1m Notice'}
                            </button>
                          )}
                          {c.status !== 'cancelled' && (
                            <button
                              onClick={() => setDepositActionModal({ action: 'cancel', customer: c })}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold"
                            >
                              Cancel Line
                            </button>
                          )}
                          {c.status === 'cancelled' &&
                            (c.deposit_status === 'refund_pending' || c.deposit_status === 'held') && (
                            <>
                              <button
                                onClick={() => setDepositActionModal({ action: 'refunded', customer: c })}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                              >
                                Issue Refund
                              </button>
                              <button
                                onClick={() => setDepositActionModal({ action: 'forfeited', customer: c })}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold"
                              >
                                No Refund (Damaged)
                              </button>
                            </>
                          )}
                          {latestReceipt && (
                            <button
                              onClick={() => setDepositReceiptModal(latestReceipt)}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-indigo-700 font-semibold"
                            >
                              Receipt
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Deposit</th>
                      <th className="px-4 py-3">Notice &amp; Cancellation</th>
                      <th className="px-4 py-3">Equipment Check</th>
                      <th className="px-4 py-3 text-right">Settlement Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {depList.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                          No deposit or cancellation records match this filter.
                        </td>
                      </tr>
                    ) : (
                      depList.map((c) => {
                        const latestReceipt = c.deposit_records?.[0] || null;
                        const settledRec = (c.deposit_records || []).find(
                          (r) => r.type === 'refunded' || r.type === 'forfeited'
                        );
                        const refundedAmt = settledRec
                          ? settledRec.type === 'forfeited'
                            ? 0
                            : Number(settledRec.amount || 0)
                          : null;
                        const deductedAmt = settledRec
                          ? Number(settledRec.deduction_amount || 0) ||
                            (settledRec.type === 'forfeited' ? Number(c.security_deposit || 0) : 0)
                          : 0;
                        return (
                          <tr key={c.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3.5">
                              <div className="font-bold text-slate-900">
                                {c.name}{' '}
                                <span className="font-mono-num text-[11px] text-indigo-700">({c.customer_code})</span>
                              </div>
                              <div className="text-slate-500 font-mono-num">{c.phone}</div>
                            </td>
                            <td className="px-4 py-3.5 space-y-1">
                              <div className="font-bold font-mono-num text-slate-900">
                                {currency}{c.security_deposit || 0}
                              </div>
                              <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold capitalize ${depBadge(c.deposit_status)}`}>
                                {String(c.deposit_status || 'not_collected').replace('_', ' ')}
                              </span>
                              {refundedAmt !== null && (
                                <div className="text-[11px] font-mono-num font-semibold text-emerald-700">
                                  Refunded: {currency}{refundedAmt.toLocaleString()}
                                </div>
                              )}
                              {deductedAmt > 0 && (
                                <div className="text-[11px] font-mono-num font-semibold text-rose-700">
                                  Deducted / Kept: {currency}{deductedAmt.toLocaleString()}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 space-y-0.5">
                              {c.cancellation_notice_date ? (
                                <div>
                                  Notice: <span className="font-mono-num font-semibold">{c.cancellation_notice_date}</span> →{' '}
                                  <span className="font-mono-num font-semibold">{c.cancellation_effective_date}</span>
                                </div>
                              ) : (
                                <span className="text-slate-400">No notice</span>
                              )}
                              {c.cancelled_date && (
                                <div className="text-rose-700">
                                  Cancelled: <span className="font-mono-num font-semibold">{c.cancelled_date}</span> · Refund due:{' '}
                                  <span className="font-mono-num font-semibold">{c.refund_due_date}</span>
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              {c.issued_equip_count > 0 ? (
                                <span className="text-amber-700 font-semibold">{c.issued_equip_count} still issued</span>
                              ) : c.damaged_equip_count > 0 ? (
                                <span className="text-rose-700 font-semibold">{c.damaged_equip_count} damaged/missing</span>
                              ) : c.returned_ok_count > 0 ? (
                                <span className="text-emerald-700 font-semibold">All returned OK</span>
                              ) : (
                                <span className="text-slate-400">None logged</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                              {c.deposit_status === 'not_collected' && (
                                <button
                                  onClick={() => setDepositActionModal({ action: 'collected', customer: c })}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
                                >
                                  Collect Deposit
                                </button>
                              )}
                              {c.status !== 'cancelled' && (
                                <>
                                  <button
                                    onClick={() => setDepositActionModal({ action: 'notice', customer: c })}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold cursor-pointer"
                                  >
                                    {c.cancellation_notice_date ? 'Edit Notice' : 'Log 1m Notice'}
                                  </button>
                                  <button
                                    onClick={() => setDepositActionModal({ action: 'cancel', customer: c })}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold cursor-pointer"
                                  >
                                    Cancel Line
                                  </button>
                                </>
                              )}
                              {c.status === 'cancelled' &&
                                (c.deposit_status === 'refund_pending' || c.deposit_status === 'held') && (
                                <>
                                  <button
                                    onClick={() => setDepositActionModal({ action: 'refunded', customer: c })}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                                  >
                                    Issue Refund
                                  </button>
                                  <button
                                    onClick={() => setDepositActionModal({ action: 'forfeited', customer: c })}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold cursor-pointer"
                                  >
                                    No Refund (Damaged)
                                  </button>
                                </>
                              )}
                              {latestReceipt && (
                                <button
                                  onClick={() => setDepositReceiptModal(latestReceipt)}
                                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-indigo-700 font-semibold cursor-pointer"
                                >
                                  Receipt
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
      </main>
      </div>

      {/* ================= MODALS ================= */}
      {customerModal && (
        <CustomerModal
          mode={customerModal.mode}
          initial={customerModal.data}
          plans={plans}
          settings={settings}
          currency={currency}
          onClose={() => setCustomerModal(null)}
          onSave={handleSaveCustomer}
        />
      )}

      {paymentModal && (
        <PaymentModal
          customer={paymentModal}
          settings={settings}
          currency={currency}
          onClose={() => setPaymentModal(null)}
          onSubmit={handleRecordPayment}
        />
      )}

      {depositReceiptModal && (
        <DepositReceiptModal
          record={depositReceiptModal}
          settings={settings}
          onClose={() => setDepositReceiptModal(null)}
        />
      )}

      {depositActionModal && (
        <DepositActionModal
          action={depositActionModal.action}
          customer={depositActionModal.customer}
          currency={currency}
          onClose={() => setDepositActionModal(null)}
          onSubmit={(payload) =>
            handleDepositActionSubmit(depositActionModal.action, depositActionModal.customer.id, payload)
          }
        />
      )}

      {planModal && (
        <PlanModal
          mode={planModal.mode}
          initial={planModal.data}
          onClose={() => setPlanModal(null)}
          onSave={handleSavePlan}
        />
      )}

      {expenseModal && (
        <ExpenseModal
          mode={expenseModal.mode}
          initial={expenseModal.data}
          currency={currency}
          onClose={() => setExpenseModal(null)}
          onSave={handleSaveExpense}
        />
      )}

      {customerDetailModal && (
        <CustomerDetailModal
          data={customerDetailModal}
          currency={currency}
          onClose={() => setCustomerDetailModal(null)}
          onCollect={(cust) => {
            setCustomerDetailModal(null);
            setPaymentModal(cust);
          }}
          onToggleConnection={async (cust, nextStatus) => {
            if (cust.status === 'cancelled' && nextStatus === 'active') {
              setCustomerDetailModal(null);
              setReactivateModal(cust);
              return;
            }
            await handleSetConnection(cust, nextStatus);
            const refreshed = await api.getCustomerDetails(cust.id);
            setCustomerDetailModal(refreshed);
          }}
          onEquipmentStatus={async (itemId, nextStatus, custId) => {
            await handleEquipmentStatus(itemId, nextStatus);
            const refreshed = await api.getCustomerDetails(custId);
            setCustomerDetailModal(refreshed);
          }}
          onEditKyc={(cust) => {
            setCustomerDetailModal(null);
            handleOpenCompleteKyc(cust);
          }}
          onIssueEquipment={(cust) => {
            setCustomerDetailModal(null);
            setEquipModal(cust);
          }}
          onDepositAction={(action, cust) => {
            setCustomerDetailModal(null);
            setDepositActionModal({ action, customer: cust });
          }}
        />
      )}

      {invoiceModal && (
        <PrepaidInvoiceModal
          payment={invoiceModal}
          settings={settings}
          onClose={() => setInvoiceModal(null)}
        />
      )}

      {kycModal && (
        <KycEditModal
          customer={kycModal}
          plans={plans}
          currency={currency}
          onClose={() => setKycModal(null)}
          onSave={(formData) => handleSaveKyc(kycModal.id, formData)}
        />
      )}

      {equipModal && (
        <IssueEquipmentModal
          customer={equipModal}
          onClose={() => setEquipModal(null)}
          onSave={(formData) => handleIssueEquipment(equipModal.id, formData)}
        />
      )}

      {upgradeModal && (
        <ScheduleUpgradeModal
          customer={upgradeModal}
          plans={plans}
          currency={currency}
          onClose={() => setUpgradeModal(null)}
          onSave={(payload) => handleScheduleUpgrade(upgradeModal.id, payload)}
        />
      )}

      {ticketModal && (
        <TicketModal
          ticket={ticketModal === 'create' ? null : ticketModal}
          customers={customers}
          onClose={() => setTicketModal(null)}
          onCreate={handleCreateTicket}
          onUpdate={handleUpdateTicket}
        />
      )}

      {inventoryModal && (
        <InventoryModal
          mode={inventoryModal.mode}
          initial={inventoryModal.data}
          currency={currency}
          onClose={() => setInventoryModal(null)}
          onSave={handleSaveInventory}
        />
      )}

      {reactivateModal && (
        <ReactivateCustomerModal
          customer={reactivateModal}
          plans={plans}
          settings={settings}
          currency={currency}
          onClose={() => setReactivateModal(null)}
          onConfirm={(payload) => handleReactivateCustomer(reactivateModal.id, payload)}
        />
      )}

      {deleteCustomerModal && (
        <DeleteCustomerModal
          customer={deleteCustomerModal}
          onClose={() => setDeleteCustomerModal(null)}
          onConfirm={async () => {
            const target = deleteCustomerModal;
            setDeleteCustomerModal(null);
            await handleDeleteCustomer(target);
          }}
        />
      )}
    </div>
  );
}

function CustomerModal({ mode, initial, plans, settings, currency, onClose, onSave }) {
  const gstEnabled = isGstEnabled(settings);
  const gstRate = getGstRate(settings);
  const [form, setForm] = useState({
    name: initial.name || '',
    phone: initial.phone || '',
    email: initial.email || '',
    area: initial.area || '',
    address: initial.address || '',
    plan_id: initial.plan_id ? String(initial.plan_id) : '',
    status: initial.status || (mode === 'create' ? 'kyc_pending' : 'active'),
    payment_status: initial.payment_status || 'pending',
    amount_due: mode === 'create' ? 0 : (initial.amount_due ?? 0),
    next_due_date: initial.next_due_date || new Date().toISOString().slice(0, 10),
    aadhaar_number: initial.aadhaar_number || '',
    kyc_verified: mode === 'create' ? false : Boolean(initial.kyc_verified),
    security_deposit: initial.security_deposit ?? 1500,
    notes: initial.notes || '',
  });

  const handlePlanChange = (planId) => {
    const p = plans.find((x) => String(x.id) === String(planId));
    setForm((prev) => ({
      ...prev,
      plan_id: planId,
      amount_due:
        mode === 'create' && prev.payment_status !== 'paid' && p
          ? calcWithGst(p.price, gstEnabled, gstRate)
          : prev.amount_due,
    }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">
            {mode === 'create' ? 'Add New Customer' : `Edit ${initial.name}`}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ ...form, plan_id: form.plan_id ? Number(form.plan_id) : null });
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Phone *</label>
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Area</label>
              <input
                value={form.area}
                onChange={(e) => setForm({ ...form, area: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Address *</label>
            <input
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          {mode === 'create' ? (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              <strong>KYC Pending Flow:</strong> Adding a customer here saves them as <strong>KYC Pending</strong>. They cannot be activated or billed until you complete their 12-digit Aadhaar, plan, tenure, security deposit, and equipment under <strong>KYC &amp; Equipment</strong>.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Active Plan</label>
                  <select
                    value={form.plan_id}
                    onChange={(e) => handlePlanChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="">No Plan</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({currency}
                        {p.price})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Connection Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="kyc_pending">KYC Pending</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="disconnected">Disconnected</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Payment Status</label>
                  <select
                    value={form.payment_status}
                    onChange={(e) => setForm({ ...form, payment_status: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="overdue">Overdue</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Amount Due</label>
                  <input
                    type="number"
                    value={form.amount_due}
                    onChange={(e) => setForm({ ...form, amount_due: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Next Due Date</label>
                  <input
                    type="date"
                    value={form.next_due_date}
                    onChange={(e) => setForm({ ...form, next_due_date: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Aadhaar Number (12 digits) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    pattern="\d{12}"
                    title="Enter exact 12-digit Aadhaar number"
                    required
                    value={form.aadhaar_number}
                    onChange={(e) => setForm({ ...form, aadhaar_number: cleanAadhaar(e.target.value) })}
                    placeholder="12-digit Aadhaar number"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Security Deposit ({currency})
                  </label>
                  <input
                    type="number"
                    value={form.security_deposit}
                    onChange={(e) => setForm({ ...form, security_deposit: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
              </div>
            </>
          )}

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
            >
              {mode === 'create' ? 'Add Customer' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PaymentModal({ customer, settings, currency, onClose, onSubmit }) {
  const gstEnabledDefault = isGstEnabled(settings);
  const gstRate = getGstRate(settings);
  const breakdown = customer._collectionBreakdown || null;
  const cycleMonths = breakdown ? breakdown.months : Math.max(1, Number(customer.billing_months || 1));
  const parsedTiers = (() => {
    try {
      return typeof customer.plan_pricing_tiers === 'string'
        ? JSON.parse(customer.plan_pricing_tiers || '{}')
        : (customer.plan_pricing_tiers || {});
    } catch {
      return {};
    }
  })();
  const tierMonthlyRate = Number(parsedTiers[String(cycleMonths)] ?? customer.plan_price ?? 0);
  const basePlanPrice = tierMonthlyRate * cycleMonths;
  const rawDue = Number(customer.amount_due || 0);

  const pendingDeposit =
    customer.deposit_status === 'not_collected' &&
    Number(customer.security_deposit || 0) > 0 &&
    rawDue >= Number(customer.security_deposit || 0)
      ? Number(customer.security_deposit || 0)
      : 0;
  const duePlanPart = rawDue > 0 ? Math.max(0, rawDue - pendingDeposit) : basePlanPrice;
  const dueAlreadyHasGst =
    rawDue > 0 &&
    gstEnabledDefault &&
    basePlanPrice > 0 &&
    Math.abs(duePlanPart - calcWithGst(basePlanPrice, true, gstRate)) <= 2;

  const flatPlanAmount = dueAlreadyHasGst
    ? basePlanPrice
    : rawDue > 0 && gstEnabledDefault && pendingDeposit > 0
      ? Math.round(duePlanPart / (1 + gstRate / 100))
      : rawDue > 0
        ? duePlanPart
        : basePlanPrice;

  const totalWithGst = calcWithGst(flatPlanAmount, true, gstRate) + pendingDeposit;
  const totalWithoutGst = Math.round(flatPlanAmount) + pendingDeposit;

  const [withGst, setWithGst] = useState(gstEnabledDefault);
  const [amount, setAmount] = useState(() => {
    if (breakdown) return Number(breakdown.totalCollectible || rawDue);
    return gstEnabledDefault ? totalWithGst : totalWithoutGst;
  });
  const [method, setMethod] = useState('UPI');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState(
    breakdown
      ? `Installation: Plan ${currency}${breakdown.planBaseTotal} + GST ${currency}${breakdown.gstAmount} + Deposit ${currency}${breakdown.depositAmt}`
      : ''
  );
  const [qrDataUrl, setQrDataUrl] = useState('');

  const upiId = String(settings?.upi_id || '').trim();
  const upiName = String(settings?.upi_name || settings?.brand_name || 'CityFiber').trim();
  const razorpayReady = settings?.razorpay_enabled === true || settings?.razorpay_enabled === 'true';

  useEffect(() => {
    if (method !== 'UPI' || !upiId || Number(amount) <= 0) {
      setQrDataUrl('');
      return;
    }
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Fiber ${customer.customer_code || ''}`)}`;
    QRCode.toDataURL(upiUri, { width: 220, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [method, upiId, upiName, amount, customer.customer_code]);

  const handleToggleGst = (nextWithGst) => {
    setWithGst(nextWithGst);
    setAmount(nextWithGst ? totalWithGst : totalWithoutGst);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">
            {breakdown ? 'On-Site Installation Payment' : 'Collect Payment'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm space-y-1">
          <div className="font-semibold text-slate-900">
            {customer.name} ({customer.customer_code})
          </div>
          <div className="text-xs text-slate-500">
            Plan: {customer.plan_name || 'Custom'} ({currency}{basePlanPrice}/mo) · Due: {currency}
            {customer.amount_due}
          </div>
          {(breakdown || pendingDeposit > 0) && (
            <div className="pt-1.5 mt-1.5 border-t border-slate-200 text-[11px] text-slate-700 font-mono-num">
              {breakdown ? (
                <>
                  Plan ({breakdown.months}m): {currency}{breakdown.planBaseTotal}
                  {Number(breakdown.activationAmt || 0) > 0 ? ` + Activation: ${currency}${breakdown.activationAmt}` : ''}
                  {breakdown.gstEnabled ? ` + GST (${breakdown.gstRate}%): ${currency}${breakdown.gstAmount}` : ''}
                  {` + Deposit: ${currency}${breakdown.depositAmt} = `}
                  <strong className="text-indigo-700">{currency}{breakdown.totalCollectible}</strong>
                </>
              ) : (
                <>
                  Plan ({withGst ? `incl. ${gstRate}% GST` : 'Flat'}): {currency}
                  {Math.max(0, Number(amount || 0) - pendingDeposit)}
                  {` + Security Deposit: ${currency}${pendingDeposit} = `}
                  <strong className="text-indigo-700">{currency}{Number(amount || 0)}</strong>
                </>
              )}
            </div>
          )}
        </div>

        {/* Collection Method Selector */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[
            { id: 'UPI', label: 'UPI QR' },
            { id: 'Cash', label: 'Cash' },
            { id: 'Razorpay', label: razorpayReady ? 'Razorpay' : 'Card / Bank' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMethod(m.id === 'Razorpay' && !razorpayReady ? 'Bank Transfer' : m.id)}
              className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                method === m.id || (m.id === 'Razorpay' && !razorpayReady && method === 'Bank Transfer')
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Pre-filled Scannable UPI QR Code */}
        {method === 'UPI' && (
          <div className="mt-3 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-center space-y-2">
            {upiId && qrDataUrl ? (
              <>
                <div className="text-xs font-bold text-emerald-900">
                  Scan to Pay Exact Amount: <span className="font-mono-num text-sm">{currency}{Number(amount || 0).toLocaleString()}</span>
                </div>
                <div className="inline-block p-2 bg-white rounded-xl border border-emerald-200 shadow-xs">
                  <img src={qrDataUrl} alt="UPI Payment QR" className="w-40 h-40 mx-auto" />
                </div>
                <div className="text-[11px] text-emerald-800 font-mono-num">
                  UPI ID: <strong>{upiId}</strong> ({upiName})
                </div>
              </>
            ) : (
              <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                Add your <strong>Business UPI ID</strong> in <strong>Plans &amp; Branding → UPI QR Collection Settings</strong> to show a pre-filled scannable QR code here.
              </div>
            )}
          </div>
        )}

        {!breakdown && (
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleToggleGst(true)}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                withGst
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              With {gstRate}% GST
            </button>
            <button
              type="button"
              onClick={() => handleToggleGst(false)}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                !withGst
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Without GST (Flat)
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const totalEntered = Number(amount);
            const expectedDeposit = breakdown ? Number(breakdown.depositAmt || 0) : pendingDeposit;
            const depPart =
              expectedDeposit > 0 && totalEntered > expectedDeposit
                ? expectedDeposit
                : 0;
            const planPart = Math.max(0, totalEntered - depPart);
            onSubmit({
              customer_id: customer.id,
              amount: planPart > 0 ? planPart : totalEntered,
              deposit_amount: planPart > 0 ? depPart : 0,
              activation_charge: breakdown ? Number(breakdown.activationAmt || 0) : 0,
              tenure_months: cycleMonths,
              method,
              reference,
              notes,
            });
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Amount ({currency}) *
              </label>
              <input
                type="number"
                required
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Transaction / Receipt Reference
            </label>
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. UPI-99281722"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional collection note"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              Confirm Payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PlanModal({ mode, initial, onClose, onSave }) {
  const existingTiers = initial.pricing_tiers || {};
  const basePrice = Number(initial.price || 699);
  const [form, setForm] = useState({
    name: initial.name || '',
    speed_mbps: initial.speed_mbps || 100,
    upload_mbps: initial.upload_mbps || 100,
    price: basePrice,
    billing_cycle: initial.billing_cycle || 'monthly',
    data_limit: initial.data_limit || '3000 GB',
    post_fup_speed: initial.post_fup_speed || '2 Mbps',
    tagline: initial.tagline || '',
    category: initial.category || 'wifi_only',
    router_badge: initial.router_badge ?? '',
    ott_summary: '',
    upstream_cost: initial.upstream_cost ?? 0,
    tier1: existingTiers['1'] ?? basePrice,
    tier3: existingTiers['3'] ?? '',
    tier6: existingTiers['6'] ?? '',
    is_coming_soon: Boolean(initial.is_coming_soon),
    is_truly_unlimited: Boolean(initial.is_truly_unlimited),
    benefitsText: Array.isArray(initial.benefits) ? initial.benefits.join('\n') : '',
    is_popular: Boolean(initial.is_popular),
    is_active: initial.is_active !== false,
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">
            {mode === 'create' ? 'Create Broadband Plan' : `Edit ${initial.name}`}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const tiersObj = {};
            if (form.tier1 !== '' && form.tier1 !== null) tiersObj['1'] = Number(form.tier1);
            if (form.tier3 !== '' && form.tier3 !== null) tiersObj['3'] = Number(form.tier3);
            if (form.tier6 !== '' && form.tier6 !== null) tiersObj['6'] = Number(form.tier6);

            onSave({
              name: form.name,
              speed_mbps: Number(form.speed_mbps),
              upload_mbps: Number(form.upload_mbps),
              price: Number(form.tier1 || form.price || 0),
              billing_cycle: form.billing_cycle,
              data_limit: form.data_limit,
              post_fup_speed: form.post_fup_speed,
              tagline: form.tagline,
              category: form.category,
              router_badge: form.router_badge,
              ott_summary: form.ott_summary,
              upstream_cost: Number(form.upstream_cost || 0),
              is_coming_soon: form.is_coming_soon,
              is_truly_unlimited: form.is_truly_unlimited,
              pricing_tiers: tiersObj,
              benefits: form.benefitsText
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean),
              is_popular: form.is_popular,
              is_active: form.is_active,
            });
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Plan Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="wifi_only">Wi-Fi Only</option>
                <option value="wifi_ott">Wi-Fi + OTT</option>
                <option value="iptv">IPTV</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Speed (Mbps)</label>
              <input
                type="number"
                required
                value={form.speed_mbps}
                onChange={(e) =>
                  setForm({ ...form, speed_mbps: e.target.value, upload_mbps: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">High-Speed Data</label>
              <input
                value={form.data_limit}
                onChange={(e) => setForm({ ...form, data_limit: e.target.value })}
                placeholder="e.g. 3000 GB"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Speed After FUP</label>
              <input
                value={form.post_fup_speed}
                onChange={(e) => setForm({ ...form, post_fup_speed: e.target.value })}
                placeholder="e.g. 2 Mbps / 5 Mbps"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Top Badge (optional)</label>
            <input
              value={form.router_badge}
              onChange={(e) => setForm({ ...form, router_badge: e.target.value })}
              placeholder="Affordable / Best Value / No FUP"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          {/* Multi-Tenure Monthly Pricing */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="text-xs font-bold text-slate-700">
              Monthly Rate by Tenure (leave blank if not offered for that tenure)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'tier1', label: '1 Month' },
                { key: 'tier3', label: '3 Months' },
                { key: 'tier6', label: '6 Months' },
              ].map((t) => (
                <div key={t.key}>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {t.label} (/mo)
                  </label>
                  <input
                    type="number"
                    value={form[t.key]}
                    onChange={(e) => setForm({ ...form, [t.key]: e.target.value })}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono-num text-xs bg-white"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tagline</label>
            <input
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Benefits (one per line)
            </label>
            <textarea
              rows={3}
              value={form.benefitsText}
              onChange={(e) => setForm({ ...form, benefitsText: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_coming_soon}
                onChange={(e) => setForm({ ...form, is_coming_soon: e.target.checked })}
              />
              Coming Soon
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_truly_unlimited}
                onChange={(e) => setForm({ ...form, is_truly_unlimited: e.target.checked })}
              />
              Truly Unlimited (No FUP)
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              Show on Website
            </label>
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
            >
              Save Plan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ExpenseModal({ mode, initial, currency, onClose, onSave }) {
  const [form, setForm] = useState({
    title: initial.title || '',
    category: initial.category || 'Worker Salary',
    amount: initial.amount || '',
    expense_date: initial.expense_date || new Date().toISOString().slice(0, 10),
    paid_to: initial.paid_to || '',
    payment_method: initial.payment_method || 'Bank Transfer',
    notes: initial.notes || '',
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">
            {mode === 'create' ? 'Add Expense' : 'Edit Expense'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ ...form, amount: Number(form.amount) });
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Expense Title *
            </label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Technician Salary / 10x Wi-Fi Routers"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="Worker Salary">Worker Salary</option>
                <option value="Upstream ISP / RailWire">Upstream ISP / RailWire</option>
                <option value="Equipment & Routers">Equipment &amp; Routers</option>
                <option value="Fiber & Cable">Fiber &amp; Cable</option>
                <option value="Office & Rent">Office &amp; Rent</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Marketing">Marketing</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Amount ({currency}) *
              </label>
              <input
                type="number"
                required
                min="1"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          {form.category === 'Upstream ISP / RailWire' && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              This payout is deducted from <strong>Customer Collected</strong> to calculate <strong>Your Gross Revenue</strong> (instead of Operating Expenses).
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
              <input
                type="date"
                required
                value={form.expense_date}
                onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Method</label>
              <select
                value={form.payment_method}
                onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Paid To (Worker / Vendor)
            </label>
            <input
              value={form.paid_to}
              onChange={(e) => setForm({ ...form, paid_to: e.target.value })}
              placeholder="e.g. Suresh (Technician) or TP-Link Vendor"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Invoice # or remarks"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
            >
              Save Expense
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CustomerDetailModal({
  data,
  currency,
  onClose,
  onCollect,
  onToggleConnection,
  onEquipmentStatus,
  onEditKyc,
  onIssueEquipment,
  onDepositAction,
}) {
  const { customer, payments, equipment = [] } = data;
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-3xl w-full shadow-2xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Top Header */}
        <div className="px-5 pt-3 pb-3.5 border-b border-slate-100 bg-white shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-2.5 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-num text-xs font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">
                  {customer.customer_code}
                </span>
                <StatusBadge status={customer.status} />
                <StatusBadge status={customer.payment_status} />
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    customer.kyc_verified
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {customer.kyc_verified ? 'KYC Verified' : 'KYC Pending'}
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-slate-900 mt-1.5 truncate">
                {customer.name}
              </h3>
              <div className="text-xs text-slate-600 mt-0.5 font-mono-num break-words">
                Phone: <strong>{customer.phone}</strong>
                {customer.alternate_phone ? ` · Alt: ${customer.alternate_phone}` : ''}
                {customer.email ? ` · ${customer.email}` : ''}
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">

        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Active Plan</div>
            <div className="font-bold text-slate-900 mt-0.5">
              {customer.plan_name || 'No Plan'} ({customer.speed_mbps || 0} Mbps)
            </div>
            <div className="text-xs font-mono-num text-slate-500">
              {currency}
              {customer.plan_price || 0}/mo
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Amount Due</div>
            <div className="font-bold font-mono-num text-rose-700 text-lg mt-0.5">
              {currency}
              {customer.amount_due || 0}
            </div>
            <div className="text-xs text-slate-500 font-mono-num">
              Due: {customer.next_due_date}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Last Paid</div>
            <div className="font-bold font-mono-num text-slate-900 mt-0.5">
              {customer.last_paid_date || 'Never'}
            </div>
            <div className="text-xs text-slate-500">
              {customer.days_until_due !== null && customer.days_until_due < 0
                ? `${Math.abs(customer.days_until_due)} days overdue`
                : customer.days_until_due === 0
                  ? 'Due today'
                  : customer.days_until_due !== null
                    ? `${customer.days_until_due} days left`
                    : ''}
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-600 bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2">
          <div className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
            Complete Customer &amp; KYC Profile
          </div>
          <div className="grid sm:grid-cols-3 gap-2.5 pb-2 border-b border-slate-200">
            <div>
              <span className="text-slate-500">Primary Phone:</span>{' '}
              <span className="font-mono-num font-semibold text-slate-900">{customer.phone || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500">Alternate Phone:</span>{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {customer.alternate_phone || 'Not added'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Email:</span>{' '}
              <span className="font-semibold text-slate-900">{customer.email || 'Not added'}</span>
            </div>
            <div>
              <span className="text-slate-500">Aadhaar No:</span>{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {customer.aadhaar_number || 'Not added'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Security Deposit:</span>{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {currency}
                {Number(customer.security_deposit ?? 1500).toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Installed Date:</span>{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                {customer.installation_date || '—'}
              </span>
            </div>
          </div>
          <div>
            <span className="font-semibold text-slate-800">Installation Address:</span> {customer.address || '—'}
            {customer.area ? ` (${customer.area})` : ''}
          </div>
          {customer.notes && (
            <div>
              <span className="font-semibold text-slate-800">Notes / GPS:</span> {customer.notes}
            </div>
          )}
        </div>

        {/* Issued Equipment inside Customer Detail Modal */}
        <div>
          <h4 className="text-sm font-bold text-slate-900 mb-2">
            Issued Equipment &amp; Accessories ({equipment.length})
          </h4>
          {equipment.length === 0 ? (
            <div className="text-xs text-slate-400 italic py-2 border border-slate-200 rounded-xl px-4">
              No equipment logged for this customer.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Brand / Serial</th>
                    <th className="px-3 py-2">Qty</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {equipment.map((eq) => (
                    <tr key={eq.id}>
                      <td className="px-3 py-2 font-semibold text-slate-900">{eq.item_name}</td>
                      <td className="px-3 py-2 font-mono-num text-slate-600">
                        {[eq.brand_model, eq.serial_number].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono-num">{eq.quantity}</td>
                      <td className="px-3 py-2 capitalize">{eq.status.replace('_', ' ')}</td>
                      <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                        {eq.status === 'issued' && onEquipmentStatus && (
                          <>
                            <button
                              onClick={() => onEquipmentStatus(eq.id, 'returned_good', customer.id)}
                              className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold cursor-pointer"
                            >
                              Returned OK
                            </button>
                            <button
                              onClick={() => onEquipmentStatus(eq.id, 'returned_damaged', customer.id)}
                              className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                            >
                              Damaged
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {customer.upcoming_plan_id && (
          <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold">
                Scheduled Upgrade: {customer.upcoming_plan_name} ({customer.upcoming_speed_mbps} Mbps)
              </span>
              <span className="text-indigo-800 ml-2">
                Starts automatically on <span className="font-mono-num font-semibold">{customer.next_due_date}</span>
                {customer.upcoming_plan_paid
                  ? ` · Paid ${customer.upcoming_plan_months}m in advance`
                  : ' · Pay on renewal'}
              </span>
            </div>
          </div>
        )}

        <div>
          <h4 className="text-sm font-bold text-slate-900 mb-2">
            Payment History ({payments.length})
          </h4>
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Plan</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      No payments recorded for this subscriber yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => {
                    const mMatch =
                      String(p.paid_for_month || '').match(/(\d+)\s*m\b/i) ||
                      String(p.notes || '').match(/(\d+)\s*month/i) ||
                      String(p.notes || '').match(/\((\d+)m\)/i);
                    const months = mMatch ? Math.max(1, Number(mMatch[1])) : 1;
                    const ratePerMonth = Math.round(Number(p.amount || 0) / months);
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5 font-mono-num text-slate-600">
                          {p.paid_at.slice(0, 10)}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          <div>{p.plan_name || '—'}</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            {months === 1 ? '1 Month' : `${months} Months`}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">{p.method}</td>
                        <td className="px-4 py-2.5 font-mono-num text-slate-500">
                          {p.reference || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num">
                          <div className="font-bold text-emerald-700">
                            {currency}
                            {p.amount}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {currency}
                            {ratePerMonth}/mo
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>

        {/* Bottom-Aligned Action Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/95 shrink-0 flex flex-wrap items-center justify-end gap-2">
          {!customer.kyc_verified || customer.status === 'kyc_pending' ? (
            <button
              onClick={() => onEditKyc && onEditKyc(customer)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
            >
              Complete KYC to Activate
            </button>
          ) : (
            <>
              {onEditKyc && (
                <button
                  onClick={() => onEditKyc(customer)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  Edit Full KYC &amp; Plan
                </button>
              )}
              {onIssueEquipment && customer.status !== 'cancelled' && (
                <button
                  onClick={() => onIssueEquipment(customer)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  + Issue Equipment
                </button>
              )}
              {customer.status === 'cancelled' ? (
                <button
                  onClick={() => onToggleConnection(customer, 'active')}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  Reactivate Connection
                </button>
              ) : customer.status === 'suspended' && customer.payment_status === 'paid' ? (
                <button
                  onClick={() => onToggleConnection(customer, 'active')}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Mark Active (Paid)
                </button>
              ) : (
                <button
                  onClick={() => onCollect(customer)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                >
                  Record Payment
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function KycEditModal({ customer, plans = [], currency, onClose, onSave }) {
  const [form, setForm] = useState({
    name: customer.name || '',
    phone: customer.phone || '',
    alternate_phone: customer.alternate_phone || '',
    email: customer.email || '',
    aadhaar_number: customer.aadhaar_number || '',
    kyc_verified: Boolean(customer.kyc_verified),
    address: customer.address || '',
    area: customer.area || '',
    plan_id: customer.plan_id ? String(customer.plan_id) : (plans[0]?.id ? String(plans[0].id) : ''),
    status: customer.status || 'active',
    payment_status: customer.payment_status || 'pending',
    amount_due: customer.amount_due ?? 0,
    security_deposit: customer.security_deposit ?? 1500,
    installation_date: customer.installation_date || new Date().toISOString().slice(0, 10),
    next_due_date: customer.next_due_date || '',
    notes: customer.notes || '',
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Edit KYC &amp; Details · {customer.name}
            </h3>
            <p className="text-xs text-slate-500">
              Subscriber {customer.customer_code} — update identity, contact, address, plan, billing &amp; KYC verification.
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              ...form,
              plan_id: form.plan_id ? Number(form.plan_id) : null,
              amount_due: Number(form.amount_due || 0),
              security_deposit: Number(form.security_deposit || 0),
            });
          }}
          className="mt-4 space-y-4 text-sm"
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Customer Name *
              </label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Primary Phone *
              </label>
              <input
                required
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Alternate Phone
              </label>
              <input
                type="tel"
                value={form.alternate_phone}
                onChange={(e) => setForm({ ...form, alternate_phone: e.target.value })}
                placeholder="Backup phone"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="customer@example.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Aadhaar Card Number (12 digits) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={12}
                pattern="\d{12}"
                title="Enter exact 12-digit Aadhaar number"
                required
                value={form.aadhaar_number}
                onChange={(e) => setForm({ ...form, aadhaar_number: cleanAadhaar(e.target.value) })}
                placeholder="12-digit Aadhaar number"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Installation Address *
              </label>
              <input
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Area / Locality</label>
              <input
                value={form.area}
                onChange={(e) => setForm({ ...form, area: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Broadband Plan
              </label>
              <select
                value={form.plan_id}
                onChange={(e) => setForm({ ...form, plan_id: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.speed_mbps} Mbps — {currency}{p.price})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Connection Status
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="active">Active</option>
                <option value="pending_install">Pending Install</option>
                <option value="suspended">Suspended</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Payment Status
              </label>
              <select
                value={form.payment_status}
                onChange={(e) => setForm({ ...form, payment_status: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Amount Due ({currency})
              </label>
              <input
                type="number"
                value={form.amount_due}
                onChange={(e) => setForm({ ...form, amount_due: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Security Deposit ({currency})
              </label>
              <input
                type="number"
                value={form.security_deposit}
                onChange={(e) => setForm({ ...form, security_deposit: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Installation Date
              </label>
              <input
                type="date"
                value={form.installation_date}
                onChange={(e) => setForm({ ...form, installation_date: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Next Due Date
              </label>
              <input
                type="date"
                value={form.next_due_date}
                onChange={(e) => setForm({ ...form, next_due_date: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Notes &amp; GPS</label>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.kyc_verified}
                  onChange={(e) => setForm({ ...form, kyc_verified: e.target.checked })}
                />
                KYC Documents Verified
              </label>
            </div>
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
            >
              Save KYC
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function IssueEquipmentModal({ customer, onClose, onSave }) {
  const [form, setForm] = useState({
    item_name: 'ONT / Wi-Fi Router',
    brand_model: '',
    serial_number: '',
    quantity: '1',
    condition_issued: 'New / Good',
    issued_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">
            Issue Equipment · {customer.name}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(form);
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Equipment / Accessory Type *
            </label>
            <select
              value={form.item_name}
              onChange={(e) => setForm({ ...form, item_name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="ONT / Wi-Fi Router">ONT / Wi-Fi Router</option>
              <option value="Power Adapter (12V)">Power Adapter (12V)</option>
              <option value="Fiber Patch Cord (SC/APC)">Fiber Patch Cord (SC/APC)</option>
              <option value="Drop Fiber Cable">Drop Fiber Cable (specify meters in Qty)</option>
              <option value="LAN / Ethernet Cable">LAN / Ethernet Cable</option>
              <option value="ONU + Separate Router">ONU + Separate Router</option>
              <option value="Fiber Rosette / Termination Box">Fiber Rosette / Termination Box</option>
              <option value="Other Accessory">Other Accessory</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {form.item_name === 'Other Accessory' ? 'Name / Model' : 'Brand / Model'}
              </label>
              <input
                value={form.brand_model}
                onChange={(e) => setForm({ ...form, brand_model: e.target.value })}
                placeholder={form.item_name === 'Other Accessory' ? 'Name / Model' : 'Brand / Model'}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Serial No / MAC ID
              </label>
              <input
                value={form.serial_number}
                onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                placeholder="SN / MAC"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Quantity</label>
              <input
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                placeholder="e.g. 1 or 80m"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Issued Date</label>
              <input
                type="date"
                value={form.issued_date}
                onChange={(e) => setForm({ ...form, issued_date: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Condition or accessory details"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
            >
              Log Equipment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ScheduleUpgradeModal({ customer, plans, currency, onClose, onSave }) {
  const defaultPlan = plans.find((p) => p.id !== customer.plan_id && !p.is_coming_soon) || plans[0];
  const [planId, setPlanId] = useState(defaultPlan ? String(defaultPlan.id) : '');
  const [months, setMonths] = useState(3);
  const [paidInAdvance, setPaidInAdvance] = useState(true);
  const [method, setMethod] = useState('UPI');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');

  const chosen = plans.find((p) => String(p.id) === String(planId));
  const tiers = chosen?.pricing_tiers || {};
  const rate = chosen ? Number(tiers[String(months)] ?? chosen.price ?? 0) : 0;
  const totalAmount = rate * months;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">
            Schedule Plan Upgrade
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
          <div className="font-bold text-slate-900">
            {customer.name} ({customer.customer_code})
          </div>
          <div className="text-slate-600">
            Current Active Plan: <strong>{customer.plan_name || 'None'} ({customer.speed_mbps || 0} Mbps)</strong>
          </div>
          <div className="text-slate-600">
            Upgrade takes effect automatically after <strong className="font-mono-num">{customer.next_due_date}</strong>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              upcoming_plan_id: Number(planId),
              upcoming_plan_months: Number(months),
              paid_in_advance: paidInAdvance,
              amount: paidInAdvance ? totalAmount : 0,
              method,
              reference,
              note,
            });
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                New Upcoming Plan *
              </label>
              <select
                required
                value={planId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setPlanId(nextId);
                  const nextPlan = plans.find((p) => String(p.id) === String(nextId));
                  const avail = getAvailableTenures(nextPlan);
                  if (!avail.includes(Number(months))) setMonths(avail[0]);
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                {plans
                  .filter((p) => !p.is_coming_soon)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.speed_mbps} Mbps)
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Advance Tenure
              </label>
              {(() => {
                const selPlan = plans.find((p) => String(p.id) === String(planId));
                const avail = getAvailableTenures(selPlan);
                const curMonths = avail.includes(Number(months)) ? Number(months) : avail[0];
                return (
                  <select
                    value={curMonths}
                    onChange={(e) => setMonths(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    {avail.map((m) => (
                      <option key={m} value={m}>
                        {m === 1 ? '1 Month' : `${m} Months`}
                      </option>
                    ))}
                  </select>
                );
              })()}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={paidInAdvance}
              onChange={(e) => setPaidInAdvance(e.target.checked)}
            />
            Customer already paid in advance ({currency}{totalAmount.toLocaleString()})
          </label>

          {paidInAdvance && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div>
                <label className="block text-xs font-semibold text-emerald-900 mb-1">
                  Payment Method
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="w-full rounded-lg border border-emerald-300 px-2.5 py-1.5 bg-white text-xs"
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 mb-1">
                  Reference ID
                </label>
                <input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Optional UTR / Ref"
                  className="w-full rounded-lg border border-emerald-300 px-2.5 py-1.5 bg-white text-xs font-mono-num"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Note</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Customer called to upgrade from 60 to 100 Mbps"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
            >
              Save Scheduled Upgrade
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function TicketModal({ ticket, customers, onClose, onCreate, onUpdate }) {
  const isEdit = Boolean(ticket);
  const [customerId, setCustomerId] = useState(ticket?.customer_id ? String(ticket.customer_id) : '');
  const [name, setName] = useState(ticket?.name || '');
  const [phone, setPhone] = useState(ticket?.phone || '');
  const [issueType, setIssueType] = useState(ticket?.issue_type || 'No Internet');
  const [description, setDescription] = useState(ticket?.description || '');
  const [status, setStatus] = useState(ticket?.status || 'logged');
  const [assignedTo, setAssignedTo] = useState(ticket?.assigned_to || '');
  const [resolutionNotes, setResolutionNotes] = useState(ticket?.resolution_notes || '');

  const handleSelectCustomer = (cid) => {
    setCustomerId(cid);
    const c = customers.find((x) => String(x.id) === String(cid));
    if (c) {
      setName(c.name);
      setPhone(c.phone);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">
            {isEdit ? `Update ${ticket.ticket_no}` : 'Log Call-In Support Ticket'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (isEdit) {
              onUpdate(ticket.id, {
                status,
                assigned_to: assignedTo,
                resolution_notes: resolutionNotes,
              });
            } else {
              onCreate({
                customer_id: customerId ? Number(customerId) : null,
                name,
                phone,
                issue_type: issueType,
                description,
                assigned_to: assignedTo,
              });
            }
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          {!isEdit ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Pick Saved Customer (auto-fills details)
                </label>
                <select
                  value={customerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="">-- Walk-in / Enter manually --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customer_code} · {c.name} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Name *</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Phone *</label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Issue Type</label>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="No Internet">No Internet</option>
                  <option value="Red Light / LOS on Router">Red Light / LOS on Router</option>
                  <option value="Slow Speed / Packet Loss">Slow Speed / Packet Loss</option>
                  <option value="Router / Hardware Issue">Router / Hardware Issue</option>
                  <option value="Relocation / Shifting">Relocation / Shifting</option>
                  <option value="Billing / Other">Billing / Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Complaint Reason / Description *
                </label>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </>
          ) : (
            <>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-bold text-slate-900">
                  {ticket.name} ({ticket.phone})
                </div>
                <div className="text-slate-600">
                  {ticket.issue_type}: {ticket.description}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="logged">Logged</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Resolution Notes
                </label>
                <textarea
                  rows={2}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="What was fixed (e.g. fiber spliced at pole)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Assigned Technician
            </label>
            <input
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              placeholder="e.g. Suresh"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
            >
              {isEdit ? 'Save Update' : 'Create Ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function InventoryModal({ mode, initial, currency, onClose, onSave }) {
  const item = initial || {};
  const [form, setForm] = useState({
    item_name: item.item_name || '',
    brand_model: item.brand_model || '',
    unit: item.unit || 'pcs',
    stock_qty: item.stock_qty ?? 0,
    min_alert_qty: item.min_alert_qty ?? 5,
    unit_cost: item.unit_cost ?? 0,
    notes: item.notes || '',
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">
            {mode === 'create' ? 'Add Inventory Item' : `Edit ${item.item_name || 'Item'}`}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              ...form,
              stock_qty: Number(form.stock_qty),
              min_alert_qty: Number(form.min_alert_qty),
              unit_cost: Number(form.unit_cost),
            });
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Item Name *</label>
            <input
              required
              value={form.item_name}
              onChange={(e) => setForm({ ...form, item_name: e.target.value })}
              placeholder="e.g. ONT / Wi-Fi Router"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Brand / Model
              </label>
              <input
                value={form.brand_model}
                onChange={(e) => setForm({ ...form, brand_model: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Unit</label>
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="pcs">pcs</option>
                <option value="meters">meters</option>
                <option value="boxes">boxes</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Stock Qty</label>
              <input
                type="number"
                required
                value={form.stock_qty}
                onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Alert Below</label>
              <input
                type="number"
                required
                value={form.min_alert_qty}
                onChange={(e) => setForm({ ...form, min_alert_qty: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Unit Cost ({currency})
              </label>
              <input
                type="number"
                value={form.unit_cost}
                onChange={(e) => setForm({ ...form, unit_cost: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
            >
              Save Stock Item
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DepositActionModal({ action, customer, currency, onClose, onSubmit }) {
  const today = new Date().toISOString().slice(0, 10);
  const addOneMonthStr = (baseDate) => {
    const d = new Date(`${baseDate}T00:00:00`);
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  };

  const issuedEquip = (customer.equipment || []).filter((e) => e.status === 'issued');
  const damagedEquip = (customer.equipment || []).filter(
    (e) => e.status === 'returned_damaged' || e.status === 'missing'
  );

  const [noticeDate, setNoticeDate] = useState(customer.cancellation_notice_date || today);
  const [effectiveDate, setEffectiveDate] = useState(
    customer.cancellation_effective_date || addOneMonthStr(today)
  );
  const [noticeRefNo, setNoticeRefNo] = useState(
    customer.notice_ref_no || `LTR-${new Date().getFullYear()}-${String(customer.id || 1).padStart(3, '0')}`
  );
  const [noticeReceivedBy, setNoticeReceivedBy] = useState(customer.notice_received_by || 'Admin');
  const [noticeMode, setNoticeMode] = useState(customer.notice_mode || 'Written Letter');
  const [refundUpiOrBank, setRefundUpiOrBank] = useState(customer.refund_upi_or_bank || '');

  const [cancelledDate, setCancelledDate] = useState(today);
  const [equipDecisions, setEquipDecisions] = useState(() => {
    const map = {};
    for (const eq of issuedEquip) {
      map[eq.id] = 'returned_good';
    }
    return map;
  });
  const [equipmentWaived, setEquipmentWaived] = useState(false);
  const [waiverReason, setWaiverReason] = useState('');

  const heldDeposit = Number(customer.security_deposit ?? 1500);
  const [deductionAmount, setDeductionAmount] = useState(0);
  const [deductionReason, setDeductionReason] = useState('');
  const [amount, setAmount] = useState(heldDeposit);
  const [method, setMethod] = useState('UPI');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState(customer.cancellation_reason || '');

  const netRefund = Math.max(0, heldDeposit - Math.min(heldDeposit, Math.max(0, Number(deductionAmount || 0))));
  const [refundQrUrl, setRefundQrUrl] = useState('');
  const cleanRefundUpi = String(refundUpiOrBank || '').trim();
  const isValidUpiId = cleanRefundUpi.includes('@') && !cleanRefundUpi.includes(' ');
  const refundUpiUri = isValidUpiId && netRefund > 0
    ? `upi://pay?pa=${encodeURIComponent(cleanRefundUpi)}&pn=${encodeURIComponent(customer.name || 'Subscriber')}&am=${netRefund.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Deposit Refund ${customer.customer_code || ''}`)}`
    : '';

  useEffect(() => {
    if (action !== 'refunded' || method !== 'UPI' || !refundUpiUri) {
      setRefundQrUrl('');
      return;
    }
    QRCode.toDataURL(refundUpiUri, { width: 190, margin: 1 })
      .then((url) => setRefundQrUrl(url))
      .catch(() => setRefundQrUrl(''));
  }, [action, method, refundUpiUri]);

  const titles = {
    notice: 'Log 1-Month Cancellation Notice',
    cancel: 'Step 2: Equipment Check & Confirm Cancellation',
    collected: 'Collect Refundable Security Deposit',
    refunded: 'Step 3: Settle Security Deposit Refund',
    forfeited: 'No Refund — Keep Deposit (Damaged / Missing Equipment)',
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-900">{titles[action] || 'Deposit Action'}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-0.5">
          <div className="font-bold text-slate-900 text-sm">
            {customer.name} ({customer.customer_code})
          </div>
          <div className="text-slate-500 font-mono-num">{customer.phone}</div>
          <div className="text-slate-600">
            Security Deposit: <strong>{currency}{heldDeposit.toLocaleString()}</strong> (
            {String(customer.deposit_status || 'not_collected').replace('_', ' ')})
          </div>
          {customer.refund_upi_or_bank && (
            <div className="text-indigo-700 font-mono-num">
              Customer Refund A/C / UPI: <strong>{customer.refund_upi_or_bank}</strong>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (action === 'notice') {
              onSubmit({
                notice_date: noticeDate,
                effective_date: effectiveDate,
                notice_ref_no: noticeRefNo,
                notice_received_by: noticeReceivedBy,
                notice_mode: noticeMode,
                refund_upi_or_bank: refundUpiOrBank,
                reason: notes,
              });
            } else if (action === 'cancel') {
              const decisionsPayload = equipmentWaived
                ? []
                : issuedEquip.map((eq) => ({ id: eq.id, status: equipDecisions[eq.id] || 'returned_good' }));
              onSubmit({
                cancelled_date: cancelledDate,
                reason: notes,
                equipment_decisions: decisionsPayload,
                equipment_waived: equipmentWaived,
                waiver_reason: waiverReason,
              });
            } else if (action === 'refunded') {
              onSubmit({
                amount: netRefund,
                deduction_amount: Number(deductionAmount || 0),
                deduction_reason: deductionReason,
                equipment_waived: equipmentWaived,
                waiver_reason: waiverReason,
                method,
                reference,
                notes,
              });
            } else if (action === 'forfeited') {
              onSubmit({
                amount: 0,
                deduction_amount: heldDeposit,
                deduction_reason: notes || 'Damaged or unreturned equipment',
                method: 'N/A',
                reference,
                notes,
              });
            } else {
              onSubmit({ amount: Number(amount), method, reference, notes });
            }
          }}
          className="mt-4 space-y-3.5 text-sm"
        >
          {action === 'notice' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Notice / Letter Ref No. *
                  </label>
                  <input
                    required
                    value={noticeRefNo}
                    onChange={(e) => setNoticeRefNo(e.target.value)}
                    placeholder="LTR-2026-001"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Received By (Staff) *
                  </label>
                  <input
                    required
                    value={noticeReceivedBy}
                    onChange={(e) => setNoticeReceivedBy(e.target.value)}
                    placeholder="Staff name"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Notice Mode</label>
                  <select
                    value={noticeMode}
                    onChange={(e) => setNoticeMode(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 bg-white text-xs"
                  >
                    <option value="Written Letter">Written Letter</option>
                    <option value="Email">Email</option>
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Phone Confirmed">Phone Confirmed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Notice Date *</label>
                  <input
                    type="date"
                    required
                    value={noticeDate}
                    onChange={(e) => {
                      setNoticeDate(e.target.value);
                      setEffectiveDate(addOneMonthStr(e.target.value));
                    }}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Cancel Date (+1m) *</label>
                  <input
                    type="date"
                    required
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 font-mono-num text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Customer Refund UPI ID / Bank Account (for deposit refund)
                </label>
                <input
                  value={refundUpiOrBank}
                  onChange={(e) => setRefundUpiOrBank(e.target.value)}
                  placeholder="e.g. customer@okicici or A/C + IFSC"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num text-xs"
                />
              </div>
            </>
          )}

          {action === 'cancel' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Cancellation Date *</label>
                <input
                  type="date"
                  required
                  value={cancelledDate}
                  onChange={(e) => setCancelledDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                />
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="text-xs font-bold text-slate-900">
                  Mandatory Equipment Return Check ({issuedEquip.length} issued)
                </div>
                {issuedEquip.length === 0 ? (
                  <div className="text-xs text-emerald-700 font-medium">
                    All issued equipment has already been accounted for.
                  </div>
                ) : (
                  <>
                    <div className="space-y-2">
                      {issuedEquip.map((eq) => (
                        <div
                          key={eq.id}
                          className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-lg border border-slate-200 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {eq.item_name} (x{eq.quantity})
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono-num truncate">
                              {eq.serial_number || eq.brand_model || 'No serial'}
                            </div>
                          </div>
                          <select
                            disabled={equipmentWaived}
                            value={equipDecisions[eq.id] || 'returned_good'}
                            onChange={(e) =>
                              setEquipDecisions((prev) => ({ ...prev, [eq.id]: e.target.value }))
                            }
                            className="rounded-lg border border-slate-300 px-2 py-1.5 bg-white font-semibold shrink-0 disabled:opacity-50"
                          >
                            <option value="returned_good">Returned OK (Restock)</option>
                            <option value="returned_damaged">Returned Damaged</option>
                            <option value="missing">Not Returned / Missing</option>
                          </select>
                        </div>
                      ))}
                    </div>

                    <label className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 p-2.5 rounded-lg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={equipmentWaived}
                        onChange={(e) => setEquipmentWaived(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        <strong>Rare Exception:</strong> Equipment not taken back yet, proceed with cancellation anyway
                      </span>
                    </label>
                    {equipmentWaived && (
                      <input
                        required
                        value={waiverReason}
                        onChange={(e) => setWaiverReason(e.target.value)}
                        placeholder="Mandatory written reason for not taking equipment back *"
                        className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs"
                      />
                    )}
                  </>
                )}
              </div>
            </>
          )}

          {action === 'refunded' && (
            <>
              {issuedEquip.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2 text-xs text-rose-900">
                  <div className="font-bold">
                    Warning: {issuedEquip.length} equipment item(s) still marked as Issued!
                  </div>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={equipmentWaived}
                      onChange={(e) => setEquipmentWaived(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong>Rare Exception:</strong> Issue refund without taking equipment back
                    </span>
                  </label>
                  {equipmentWaived && (
                    <input
                      required
                      value={waiverReason}
                      onChange={(e) => setWaiverReason(e.target.value)}
                      placeholder="Mandatory written reason for exception *"
                      className="w-full rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  )}
                </div>
              )}

              {damagedEquip.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <strong>{damagedEquip.length} damaged/missing item(s)</strong> logged. Enter any authorized deduction below.
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Damage / Missing Deduction ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={heldDeposit}
                    value={deductionAmount}
                    onChange={(e) => setDeductionAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-800 mb-1">
                    Net Refund Payable ({currency})
                  </label>
                  <div className="w-full rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 font-mono-num font-extrabold text-emerald-800">
                    {currency}{netRefund.toLocaleString()}
                  </div>
                </div>
              </div>

              {Number(deductionAmount || 0) > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Deduction Reason *
                  </label>
                  <input
                    required
                    value={deductionReason}
                    onChange={(e) => setDeductionReason(e.target.value)}
                    placeholder="e.g. Broken ONT casing / Missing power adapter"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Refund Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Reference / UTR</label>
                  <input
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="UTR / Cash Voucher"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
              </div>

              {method === 'UPI' && (
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5 text-xs">
                  <div>
                    <label className="block font-semibold text-emerald-950 mb-1">
                      Customer Refund UPI ID (scan to pay customer)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        value={refundUpiOrBank}
                        onChange={(e) => setRefundUpiOrBank(e.target.value)}
                        placeholder="e.g. customer@okicici"
                        className="flex-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 font-mono-num text-xs"
                      />
                      {cleanRefundUpi && (
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(cleanRefundUpi)}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-semibold cursor-pointer shrink-0"
                        >
                          Copy
                        </button>
                      )}
                    </div>
                  </div>

                  {refundQrUrl ? (
                    <div className="text-center space-y-1.5 pt-1">
                      <div className="font-bold text-emerald-900">
                        Scan with GPay / PhonePe / Paytm to Pay{' '}
                        <span className="font-mono-num text-sm">{currency}{netRefund.toLocaleString()}</span>
                      </div>
                      <div className="inline-block p-2 bg-white rounded-xl border border-emerald-200 shadow-xs">
                        <img src={refundQrUrl} alt="Customer Refund UPI QR" className="w-36 h-36 mx-auto" />
                      </div>
                      <div>
                        <a
                          href={refundUpiUri}
                          className="inline-block text-[11px] font-semibold text-indigo-700 underline"
                        >
                          Tap here if paying from phone UPI app →
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-emerald-800">
                      Enter the customer&apos;s UPI ID above (e.g. <span className="font-mono-num">name@okaxis</span>) to generate a pre-filled QR code for{' '}
                      <strong className="font-mono-num">{currency}{netRefund.toLocaleString()}</strong>.
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {action === 'forfeited' && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5 text-xs text-rose-900">
              <div className="flex items-center justify-between">
                <span>Security Deposit Kept / Forfeited:</span>
                <strong className="font-mono-num text-sm">{currency}{heldDeposit.toLocaleString()}</strong>
              </div>
              <div className="flex items-center justify-between border-t border-rose-200 pt-1.5">
                <span>Refund Paid to Customer:</span>
                <strong className="font-mono-num text-base text-rose-700">{currency}0</strong>
              </div>
              <p className="text-[11px] text-rose-800 pt-1">
                Per Terms &amp; Conditions, physically damaged, tampered, or unreturned equipment forfeits the deposit (₹0 refund).
              </p>
            </div>
          )}

          {action === 'collected' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Amount ({currency})
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Reference / UTR</label>
                <input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Optional transaction ID"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {action === 'notice' ? 'Cancellation Reason / Remarks *' : 'Reason / Remarks'}
            </label>
            <input
              required={action === 'notice' || action === 'forfeited'}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                action === 'forfeited'
                  ? 'e.g. Router physically damaged / missing'
                  : action === 'notice'
                    ? 'e.g. Relocating to another city'
                    : 'Optional remarks'
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
            >
              Confirm
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ReactivateCustomerModal({ customer, plans = [], settings, currency, onClose, onConfirm }) {
  const today = new Date().toISOString().slice(0, 10);
  const hadSettledDeposit = ['refunded', 'forfeited', 'not_collected', ''].includes(customer.deposit_status || '');
  const [planId, setPlanId] = useState(
    customer.plan_id ? String(customer.plan_id) : plans[0]?.id ? String(plans[0].id) : ''
  );
  const [months, setMonths] = useState(1);
  const [startDate, setStartDate] = useState(today);
  const [collectPayment, setCollectPayment] = useState(true);
  const [method, setMethod] = useState('UPI');
  const [reference, setReference] = useState('');
  const [securityDeposit, setSecurityDeposit] = useState(
    hadSettledDeposit ? '1500' : String(Number(customer.security_deposit || 0))
  );
  const [notes, setNotes] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedPlan = plans.find((p) => String(p.id) === String(planId));
  const tiers = selectedPlan?.pricing_tiers || {};
  const monthlyBase = Number(tiers[String(months)] ?? selectedPlan?.price ?? 0);
  const planBase = monthlyBase * months;
  const gstOn = isGstEnabled(settings);
  const gstRate = getGstRate(settings);
  const planTotal = gstOn ? Math.round(planBase * (1 + gstRate / 100)) : Math.round(planBase);
  const depositAmt = hadSettledDeposit ? Math.max(0, Number(securityDeposit || 0)) : 0;
  const grandTotal = collectPayment ? planTotal + depositAmt : 0;

  const previewNextDue = (() => {
    const d = new Date(`${startDate || today}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return today;
    d.setUTCMonth(d.getUTCMonth() + Number(months || 1));
    return d.toISOString().slice(0, 10);
  })();

  const upiId = String(settings?.upi_id || '').trim();
  const upiName = String(settings?.upi_name || settings?.brand_name || 'CityFiber').trim();

  useEffect(() => {
    if (!collectPayment || method !== 'UPI' || !upiId || grandTotal <= 0) {
      setQrDataUrl('');
      return;
    }
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}&am=${Number(
      grandTotal
    ).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Reactivate ${customer.customer_code || ''}`)}`;
    QRCode.toDataURL(upiUri, { width: 200, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [collectPayment, method, upiId, upiName, grandTotal, customer.customer_code]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirm({
        plan_id: Number(planId),
        months: Number(months),
        start_date: startDate,
        collect_payment: collectPayment,
        method,
        reference,
        security_deposit: hadSettledDeposit ? Number(securityDeposit || 0) : Number(customer.security_deposit || 0),
        notes,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
          <div>
            <h3 className="font-bold text-slate-900">Reactivate Connection</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {customer.name} ({customer.customer_code}) · Starts a fresh billing cycle &amp; clears old cancellation/notice
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-lg font-bold cursor-pointer">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
          <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 space-y-1">
            <div className="font-semibold">Fresh Cycle Reset</div>
            <div>
              Old cancellation dates, 1-month notice, and stale due dates will be cleared. Past invoices and refund receipts remain safely in history. Remember to issue a new router/ONT under <strong>Customer Details → + Issue Equipment</strong> if needed.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Broadband Plan *</label>
              <select
                required
                value={planId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setPlanId(nextId);
                  const nextPlan = plans.find((p) => String(p.id) === String(nextId));
                  const avail = getAvailableTenures(nextPlan);
                  if (!avail.includes(Number(months))) setMonths(avail[0]);
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.speed_mbps} Mbps — {currency}{p.price}/mo)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Plan Tenure *</label>
              {(() => {
                const avail = getAvailableTenures(selectedPlan);
                const curMonths = avail.includes(Number(months)) ? Number(months) : avail[0];
                return (
                  <select
                    value={curMonths}
                    onChange={(e) => setMonths(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    {avail.map((m) => (
                      <option key={m} value={m}>
                        {m === 1 ? '1 Month' : `${m} Months`}
                      </option>
                    ))}
                  </select>
                );
              })()}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Reactivation Start Date *</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">New Next Due Date</label>
              <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num font-semibold text-slate-800">
                {previewNextDue}
              </div>
            </div>
          </div>

          {hadSettledDeposit ? (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                New Security Deposit ({currency}) — Previous deposit was {String(customer.deposit_status || 'not collected').replace('_', ' ')}
              </label>
              <input
                type="number"
                min="0"
                value={securityDeposit}
                onChange={(e) => setSecurityDeposit(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
              />
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              Existing Security Deposit of <strong>{currency}{Number(customer.security_deposit || 0).toLocaleString()}</strong> was not refunded yet and will be retained as <strong>Held</strong>.
            </div>
          )}

          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
            <input
              type="checkbox"
              checked={collectPayment}
              onChange={(e) => setCollectPayment(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span className="text-xs font-semibold text-slate-800">
              Collect payment now (uncheck to mark as Pending Due)
            </span>
          </label>

          {collectPayment && (
            <div className="space-y-3 p-3.5 rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Plan ({months}m{gstOn ? ` + ${gstRate}% GST` : ''})</span>
                <span className="font-mono-num font-semibold text-slate-900">{currency}{planTotal.toLocaleString()}</span>
              </div>
              {depositAmt > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>New Security Deposit (Refundable)</span>
                  <span className="font-mono-num font-semibold text-slate-900">{currency}{depositAmt.toLocaleString()}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-100">
                <span>Total to Collect</span>
                <span className="font-mono-num text-indigo-700">{currency}{grandTotal.toLocaleString()}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Payment Mode</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">UTR / Reference</label>
                  <input
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="UTR or Cash receipt no."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              {method === 'UPI' && qrDataUrl && (
                <div className="flex flex-col items-center p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <img src={qrDataUrl} alt="UPI QR" className="w-40 h-40 rounded-lg bg-white p-1 border border-slate-200" />
                  <div className="text-[11px] text-slate-500 mt-1.5 font-mono-num">
                    Scan to pay {currency}{grandTotal.toLocaleString()} to {upiId}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Remarks (optional)</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Customer reconnected with new router"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Reactivating...' : 'Confirm & Reactivate'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DeleteCustomerModal({ customer, onClose, onConfirm }) {
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const isConfirmed = confirmText.trim().toUpperCase() === 'DELETE';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isConfirmed) return;
    setDeleting(true);
    try {
      await onConfirm();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-rose-100 bg-rose-50/70 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-rose-900">Permanently Delete Customer?</h3>
            <p className="text-xs text-rose-700 mt-0.5">
              {customer.name} ({customer.customer_code}) · {customer.phone}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-lg font-bold cursor-pointer">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1.5 leading-relaxed">
            <div className="font-bold">Warning: This cannot be undone!</div>
            <div>
              Deleting this customer will permanently erase all of their <strong>invoices, payment history, revenue &amp; profit records, issued equipment, and deposit ledger</strong>.
            </div>
            <div className="text-rose-800">
              If this customer simply disconnected, use <strong>Deposits &amp; Refunds → Cancel Line</strong> instead so your financial records stay intact.
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Type <span className="font-mono-num font-bold text-rose-700">DELETE</span> to confirm permanent removal
            </label>
            <input
              autoFocus
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono-num text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
            />
          </div>

          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              Keep Customer
            </button>
            <button
              type="submit"
              disabled={!isConfirmed || deleting}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {deleting ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
