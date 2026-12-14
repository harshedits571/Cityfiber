const TOKEN_KEY = 'isp_admin_token';
const CUSTOMER_TOKEN_KEY = 'isp_customer_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getCustomerToken() {
  return localStorage.getItem(CUSTOMER_TOKEN_KEY);
}

export function setCustomerToken(token) {
  if (token) {
    localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(CUSTOMER_TOKEN_KEY);
  }
}

async function request(path, options = {}, authType = false) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (authType === true || authType === 'admin') {
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } else if (authType === 'customer') {
    const token = getCustomerToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // Public
  getPublicConfig: () => request('/api/public/config'),
  submitLead: (payload) =>
    request('/api/public/leads', { method: 'POST', body: JSON.stringify(payload) }),
  lookupCustomer: (customerCode, phone) =>
    request(
      `/api/public/customer-lookup?customer_code=${encodeURIComponent(customerCode)}&phone=${encodeURIComponent(phone)}`
    ),
  createPublicTicket: (payload) =>
    request('/api/public/tickets', { method: 'POST', body: JSON.stringify(payload) }),
  trackPublicTicket: (ticketNo, phone) =>
    request(
      `/api/public/tickets/track?ticket_no=${encodeURIComponent(ticketNo)}&phone=${encodeURIComponent(phone)}`
    ),

  // Admin Auth
  login: (username, password) =>
    request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  me: () => request('/api/admin/me', {}, true),

  // Admin Dashboard
  getDashboard: () => request('/api/admin/dashboard', {}, true),

  // Admin Plans
  getPlans: () => request('/api/admin/plans', {}, true),
  createPlan: (payload) =>
    request('/api/admin/plans', { method: 'POST', body: JSON.stringify(payload) }, true),
  updatePlan: (id, payload) =>
    request(`/api/admin/plans/${id}`, { method: 'PUT', body: JSON.stringify(payload) }, true),
  deletePlan: (id) => request(`/api/admin/plans/${id}`, { method: 'DELETE' }, true),

  // Admin Leads
  getLeads: (status = 'all') =>
    request(`/api/admin/leads?status=${encodeURIComponent(status)}`, {}, true),
  updateLead: (id, payload) =>
    request(`/api/admin/leads/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true),
  convertLead: (id, payload = {}) =>
    request(`/api/admin/leads/${id}/convert`, { method: 'POST', body: JSON.stringify(payload) }, true),
  deleteLead: (id) => request(`/api/admin/leads/${id}`, { method: 'DELETE' }, true),

  // Admin Customers
  getCustomers: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.payment_status && params.payment_status !== 'all')
      qs.set('payment_status', params.payment_status);
    if (params.search) qs.set('search', params.search);
    const query = qs.toString();
    return request(`/api/admin/customers${query ? `?${query}` : ''}`, {}, true);
  },
  getCustomerDetails: (id) => request(`/api/admin/customers/${id}/details`, {}, true),
  createCustomer: (payload) =>
    request('/api/admin/customers', { method: 'POST', body: JSON.stringify(payload) }, true),
  updateCustomer: (id, payload) =>
    request(`/api/admin/customers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }, true),
  markCustomerDue: (id, payload = {}) =>
    request(`/api/admin/customers/${id}/mark-due`, { method: 'POST', body: JSON.stringify(payload) }, true),
  setCustomerConnection: (id, status) =>
    request(`/api/admin/customers/${id}/connection`, { method: 'PATCH', body: JSON.stringify({ status }) }, true),
  scheduleCustomerUpgrade: (id, payload) =>
    request(`/api/admin/customers/${id}/schedule-upgrade`, { method: 'POST', body: JSON.stringify(payload) }, true),
  cancelCustomerUpgrade: (id) =>
    request(`/api/admin/customers/${id}/schedule-upgrade`, { method: 'DELETE' }, true),
  deleteCustomer: (id) => request(`/api/admin/customers/${id}`, { method: 'DELETE' }, true),

  // Admin Payments
  getPayments: () => request('/api/admin/payments', {}, true),
  recordPayment: (payload) =>
    request('/api/admin/payments', { method: 'POST', body: JSON.stringify(payload) }, true),

  // Admin Settings
  getSettings: () => request('/api/admin/settings', {}, true),
  updateSettings: (payload) =>
    request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) }, true),

  // Admin Banners
  getBanners: () => request('/api/admin/banners', {}, true),
  createBanner: (payload) =>
    request('/api/admin/banners', { method: 'POST', body: JSON.stringify(payload) }, true),
  updateBanner: (id, payload) =>
    request(`/api/admin/banners/${id}`, { method: 'PUT', body: JSON.stringify(payload) }, true),
  reorderBanners: (ids) =>
    request('/api/admin/banners/reorder', { method: 'POST', body: JSON.stringify({ ids }) }, true),
  deleteBanner: (id) => request(`/api/admin/banners/${id}`, { method: 'DELETE' }, true),

  // Admin Finance & Expenses CRM
  getFinance: (params = {}) => {
    const qs = new URLSearchParams();
    if (typeof params === 'string') {
      qs.set('month', params);
    } else {
      if (params.month) qs.set('month', params.month);
      if (params.date) qs.set('date', params.date);
      if (params.category && params.category !== 'all') qs.set('category', params.category);
      if (params.search) qs.set('search', params.search);
    }
    return request(`/api/admin/finance?${qs.toString()}`, {}, true);
  },
  createExpense: (payload) =>
    request('/api/admin/expenses', { method: 'POST', body: JSON.stringify(payload) }, true),
  updateExpense: (id, payload) =>
    request(`/api/admin/expenses/${id}`, { method: 'PUT', body: JSON.stringify(payload) }, true),
  deleteExpense: (id) => request(`/api/admin/expenses/${id}`, { method: 'DELETE' }, true),

  // Admin KYC & Equipment Registry
  getKycEquipment: (search = '') =>
    request(`/api/admin/kyc-equipment?search=${encodeURIComponent(search)}`, {}, true),
  updateCustomerKyc: (id, payload) =>
    request(`/api/admin/customers/${id}/kyc`, { method: 'PATCH', body: JSON.stringify(payload) }, true),
  issueCustomerEquipment: (customerId, payload) =>
    request(`/api/admin/customers/${customerId}/equipment`, { method: 'POST', body: JSON.stringify(payload) }, true),
  updateEquipmentStatus: (id, payload) =>
    request(`/api/admin/equipment/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true),
  deleteEquipment: (id) => request(`/api/admin/equipment/${id}`, { method: 'DELETE' }, true),

  // Admin Support Tickets
  getTickets: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.search) qs.set('search', params.search);
    const query = qs.toString();
    return request(`/api/admin/tickets${query ? `?${query}` : ''}`, {}, true);
  },
  createTicket: (payload) =>
    request('/api/admin/tickets', { method: 'POST', body: JSON.stringify(payload) }, true),
  updateTicket: (id, payload) =>
    request(`/api/admin/tickets/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, true),
  deleteTicket: (id) => request(`/api/admin/tickets/${id}`, { method: 'DELETE' }, true),

  // Admin Inventory & Stock
  getInventory: () => request('/api/admin/inventory', {}, true),
  createInventoryItem: (payload) =>
    request('/api/admin/inventory', { method: 'POST', body: JSON.stringify(payload) }, true),
  updateInventoryItem: (id, payload) =>
    request(`/api/admin/inventory/${id}`, { method: 'PUT', body: JSON.stringify(payload) }, true),
  deleteInventoryItem: (id) => request(`/api/admin/inventory/${id}`, { method: 'DELETE' }, true),

  // Admin Security Deposits, Cancellations & Refunds
  getDeposits: () => request('/api/admin/deposits', {}, true),
  recordDepositAction: (customerId, payload) =>
    request(`/api/admin/customers/${customerId}/deposit`, { method: 'POST', body: JSON.stringify(payload) }, true),
  logCancellationNotice: (customerId, payload) =>
    request(`/api/admin/customers/${customerId}/cancellation-notice`, { method: 'POST', body: JSON.stringify(payload) }, true),
  cancelCustomerConnection: (customerId, payload) =>
    request(`/api/admin/customers/${customerId}/cancel`, { method: 'POST', body: JSON.stringify(payload) }, true),
  reactivateCustomer: (customerId, payload) =>
    request(`/api/admin/customers/${customerId}/reactivate`, { method: 'POST', body: JSON.stringify(payload) }, true),

  // Firebase Cloud Sync
  getFirebaseStatus: () => request('/api/admin/firebase/status', {}, true),
  syncFirebaseNow: () => request('/api/admin/firebase/sync', { method: 'POST' }, true),

  // Customer Quick Pay & Self-Service Auth
  sendCustomerOtp: (email, purpose = 'signup') =>
    request('/api/customer/send-otp', {
      method: 'POST',
      body: JSON.stringify({ email, purpose }),
    }),
  registerCustomer: (payload) =>
    request('/api/customer/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  loginCustomer: (email, password) =>
    request('/api/customer/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  resetCustomerPassword: (payload) =>
    request('/api/customer/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCustomerPortal: () => request('/api/customer/portal', {}, 'customer'),
  payCustomerBill: (payload) =>
    request('/api/customer/pay', { method: 'POST', body: JSON.stringify(payload) }, 'customer'),
  createRazorpayOrder: (amount) =>
    request('/api/customer/razorpay/create-order', { method: 'POST', body: JSON.stringify({ amount }) }, 'customer'),
  verifyRazorpayPayment: (payload) =>
    request('/api/customer/razorpay/verify', { method: 'POST', body: JSON.stringify(payload) }, 'customer'),
  updateCustomerProfile: (payload) =>
    request('/api/customer/profile', { method: 'PUT', body: JSON.stringify(payload) }, 'customer'),
  requestCustomerPlan: (payload) =>
    request('/api/customer/request-plan', { method: 'POST', body: JSON.stringify(payload) }, 'customer'),
  createCustomerTicket: (payload) =>
    request('/api/customer/tickets', { method: 'POST', body: JSON.stringify(payload) }, 'customer'),
};
