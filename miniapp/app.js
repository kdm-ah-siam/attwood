/* ── Telegram WebApp init ── */
const tg = window.Telegram.WebApp;
tg.ready();
tg.expand();

/* ── State ── */
let menu = [];
let filteredMenu = [];
let cart = {};
let categories = [];
let activeCategory = 'all';
let searchQuery = '';
let userData = null;
let paymentInfo = null;
let discountPct = 0;
let discountLabel = '';
let promoApplied = null;
let selectedPayment = 'cash';
let detailItem = null;

/* ── Localisation ── */
const TRANSLATIONS = {
  en: {
    shopSub: 'Premium Spirits',
    searchPlaceholder: 'Search spirits…',
    allCategory: 'All',
    loadingMenu: 'Loading catalogue…',
    noResults: 'No products found 🔍',
    viewCart: '🛒 View Cart',
    yourOrder: 'Your Order',
    labelOriginal: 'Original',
    labelTotal: 'Total',
    continueCheckout: 'Continue to Checkout →',
    backToMenu: '← Back to catalogue',
    backToCart: '← Back to cart',
    checkoutTitle: 'Checkout',
    labelName: 'Your Name',
    namePlaceholder: 'Enter your name',
    labelPhone: 'Phone Number',
    phonePlaceholder: 'e.g. 012 345 678',
    labelAddress: 'Delivery Address (optional)',
    addressPlaceholder: 'Street, area…',
    labelNotes: 'Order Notes (optional)',
    notesPlaceholder: 'Any special requests?',
    labelSchedule: 'Schedule for later',
    labelPromo: 'Promo Code (optional)',
    promoPlaceholder: 'Enter code…',
    applyPromo: 'Apply',
    paymentMethod: 'Payment Method',
    cash: 'Cash on Delivery',
    qrPayment: 'ABA Pay (QR)',
    scanQrLabel: 'Scan QR to pay, then place your order:',
    verifyPayment: "✅ I've Paid — Verify Payment",
    totalToPay: 'Total to pay',
    placeOrder: 'Place Order',
    orderPlaced: 'Order Placed!',
    thankYou: "Thank you! We'll be in touch shortly.",
    orderAgain: 'Order Again',
    waitingApproval: 'Waiting for Payment Approval',
    paymentNotVerified: 'Payment Not Verified',
    paymentNotVerifiedMsg: 'Your payment could not be verified.\nPlease contact us for assistance.',
    verifyAgain: 'Try Again',
    myOrders: 'My Orders',
    labelItemNote: 'Note for this item (optional)',
    notePlaceholder: 'e.g. gift wrap, specific edition…',
    addToCart: 'Add to Cart',
  },
  km: {
    shopSub: 'ភេសជ្ជៈ​ ប្រណីត',
    searchPlaceholder: 'ស្វែងរក…',
    allCategory: 'ទាំងអស់',
    loadingMenu: 'កំពុងផ្ទុក…',
    noResults: 'រកមិនឃើញ 🔍',
    viewCart: '🛒 មើលកន្ត្រក',
    yourOrder: 'ការបញ្ជាទិញ',
    labelOriginal: 'តម្លៃដើម',
    labelTotal: 'សរុប',
    continueCheckout: 'បន្តការទូទាត់ →',
    backToMenu: '← ត្រឡប់',
    backToCart: '← ត្រឡប់កន្ត្រក',
    checkoutTitle: 'ទូទាត់',
    labelName: 'ឈ្មោះ',
    namePlaceholder: 'បញ្ចូលឈ្មោះ',
    labelPhone: 'លេខទូរស័ព្ទ',
    phonePlaceholder: 'ឧ. 012 345 678',
    labelAddress: 'អាសយដ្ឋាន (ជាជម្រើស)',
    addressPlaceholder: 'ផ្លូវ, តំបន់…',
    labelNotes: 'កំណត់ចំណាំ (ជាជម្រើស)',
    notesPlaceholder: 'សំណើពិសេស?',
    labelSchedule: 'កំណត់ម៉ោងបញ្ជាទិញ',
    labelPromo: 'លេខកូដប្រូម៉ូ (ជាជម្រើស)',
    promoPlaceholder: 'បញ្ចូលលេខកូដ…',
    applyPromo: 'អនុវត្ត',
    paymentMethod: 'វិធីទូទាត់',
    cash: 'សាច់ប្រាក់',
    qrPayment: 'ABA Pay (QR)',
    scanQrLabel: 'ស្កែន QR ដើម្បីបង់:',
    verifyPayment: '✅ បានបង់ — ផ្ទៀងផ្ទាត់',
    totalToPay: 'ជំនួញសរុប',
    placeOrder: 'ដាក់ការបញ្ជាទិញ',
    orderPlaced: 'បញ្ជាទិញបានជោគជ័យ!',
    thankYou: 'អរគុណ! យើងនឹងទំនាក់ទំនងអ្នកឆាប់ៗ។',
    orderAgain: 'បញ្ជាទិញម្ដងទៀត',
    waitingApproval: 'កំពុងរង់ចាំអនុម័ត',
    paymentNotVerified: 'ការទូទាត់មិនត្រូវបានផ្ទៀងផ្ទាត់',
    paymentNotVerifiedMsg: 'ការទូទាត់មិនអាចផ្ទៀងផ្ទាត់បានទេ។\nសូមទំនាក់ទំនងយើង។',
    verifyAgain: 'ព្យាយាមម្ដងទៀត',
    myOrders: 'ការបញ្ជាទិញរបស់ខ្ញុំ',
    labelItemNote: 'កំណត់ចំណាំ (ជាជម្រើស)',
    notePlaceholder: 'ឧ. ព័ត៌មានបន្ថែម…',
    addToCart: 'បន្ថែមទៅកន្ត្រក',
  },
};

let currentLang = localStorage.getItem('miniapp_lang') || 'en';

function t(key) {
  return (TRANSLATIONS[currentLang] || TRANSLATIONS.en)[key] || TRANSLATIONS.en[key] || key;
}

function applyTranslations() {
  const set = (id, key) => { const el = document.getElementById(id); if (el) el.textContent = t(key); };
  const setP = (id, key) => { const el = document.getElementById(id); if (el) el.placeholder = t(key); };

  document.querySelector('.shop-sub').textContent = t('shopSub');
  setP('search-input', 'searchPlaceholder');
  set('loading-text', 'loadingMenu');
  set('no-results', 'noResults');
  set('fab-label', 'viewCart');

  set('back-to-menu', 'backToMenu');
  set('cart-view-title', 'yourOrder');
  set('label-original', 'labelOriginal');
  set('label-cart-total', 'labelTotal');
  set('checkout-btn', 'continueCheckout');

  set('back-to-cart', 'backToCart');
  set('checkout-view-title', 'checkoutTitle');
  set('label-name', 'labelName');
  setP('checkout-name', 'namePlaceholder');
  set('label-phone', 'labelPhone');
  setP('checkout-phone', 'phonePlaceholder');
  set('label-address', 'labelAddress');
  setP('checkout-address', 'addressPlaceholder');
  set('label-notes', 'labelNotes');
  setP('checkout-notes', 'notesPlaceholder');
  set('label-schedule', 'labelSchedule');
  set('label-promo', 'labelPromo');
  setP('checkout-promo', 'promoPlaceholder');
  set('apply-promo-btn', 'applyPromo');
  set('label-payment-method', 'paymentMethod');
  set('payment-name-cash', 'cash');
  set('payment-name-qr', 'qrPayment');
  set('qr-label-text', 'scanQrLabel');
  set('verify-payment-btn', 'verifyPayment');
  set('label-total-to-pay', 'totalToPay');

  set('success-title', 'orderPlaced');
  const sd = document.getElementById('success-detail');
  if (sd && !sd.textContent.trim()) sd.textContent = t('thankYou');
  set('order-again-btn', 'orderAgain');

  set('approval-waiting-title', 'waitingApproval');
  set('approval-placed-title', 'orderPlaced');
  set('approval-rejected-title', 'paymentNotVerified');
  const rejMsg = document.getElementById('approval-rejected-msg');
  if (rejMsg) rejMsg.textContent = t('paymentNotVerifiedMsg');
  set('approval-order-again-btn', 'orderAgain');
  set('approval-retry-btn', 'verifyAgain');

  set('back-to-menu-from-orders', 'backToMenu');
  set('orders-view-title', 'myOrders');

  set('label-item-note', 'labelItemNote');
  setP('detail-note', 'notePlaceholder');
  set('detail-add-btn', 'addToCart');

  if (tg.MainButton.isVisible) tg.MainButton.setText(t('placeOrder'));

  const langLabels = { en: 'EN', km: 'ខ្មែរ' };
  const langBtn = document.getElementById('lang-btn');
  if (langBtn) langBtn.textContent = langLabels[currentLang] || 'EN';

  ['en', 'km'].forEach((lang) => {
    const chk = document.getElementById(`lang-check-${lang}`);
    if (chk) chk.textContent = lang === currentLang ? '✓' : '';
    const opt = document.querySelector(`.lang-option[data-lang="${lang}"]`);
    if (opt) opt.classList.toggle('active', lang === currentLang);
  });
}

const API_BASE = '';

function fetchWithTimeout(url, options = {}, ms = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

/* ── Views ── */
const views = {
  loading:  document.getElementById('view-loading'),
  menu:     document.getElementById('view-menu'),
  cart:     document.getElementById('view-cart'),
  checkout: document.getElementById('view-checkout'),
  success:  document.getElementById('view-success'),
  approval: document.getElementById('view-approval'),
  orders:   document.getElementById('view-orders'),
};

function showView(name) {
  Object.entries(views).forEach(([k, el]) => {
    el.classList.toggle('hidden', k !== name);
    el.classList.toggle('active', k === name);
  });

  const fab = document.getElementById('cart-fab');
  const searchBar = document.getElementById('search-bar');
  const catTabs = document.getElementById('category-tabs');

  fab.classList.toggle('hidden', name !== 'menu');
  if (searchBar && !searchBar.classList.contains('hidden')) {
    searchBar.classList.toggle('hidden', name !== 'menu');
  }
  catTabs.classList.toggle('hidden', name !== 'menu' || categories.length === 0);

  tg.MainButton.hide();
  if (name === 'checkout' && selectedPayment !== 'qr') {
    tg.MainButton.setText(t('placeOrder')).show();
  }
}

/* ── Init ── */
async function init() {
  showView('loading');

  const tgUser = tg.initDataUnsafe?.user;
  const telegramId = tgUser?.id;

  const [menuRes, userRes, paymentRes] = await Promise.allSettled([
    fetchWithTimeout(`${API_BASE}/api/products`).then((r) => r.json()),
    telegramId
      ? fetchWithTimeout(`${API_BASE}/api/user?telegramId=${telegramId}`).then((r) => r.json())
      : Promise.resolve({ success: false }),
    fetchWithTimeout(`${API_BASE}/api/payment`).then((r) => r.json()),
  ]);

  if (menuRes.status === 'fulfilled' && menuRes.value.success) {
    menu = menuRes.value.menu;
    buildCategories();
  }

  if (userRes.status === 'fulfilled' && userRes.value.success && userRes.value.user) {
    userData = userRes.value.user;
    if (userData.is_member) {
      document.getElementById('member-badge').classList.remove('hidden');
    }
  }

  if (paymentRes.status === 'fulfilled' && paymentRes.value.success) {
    paymentInfo = paymentRes.value.payment;
    if (!paymentInfo?.qrUrl) {
      document.getElementById('qr-payment-card').classList.add('hidden');
    }
  }

  applyTranslations();
  applyFilters();
  renderMenu();
  showView('menu');
}

/* ── Categories ── */
const CATEGORY_ORDER = ['Cognac', 'Whisky', 'Tequila', 'Rum', 'Vodka', 'Champagne', 'Wine', 'Beer', 'Water'];

function buildCategories() {
  const catSet = new Set();
  menu.forEach((item) => { if (item.category) catSet.add(item.category); });
  const known = CATEGORY_ORDER.filter((c) => catSet.has(c));
  const unknown = [...catSet].filter((c) => !CATEGORY_ORDER.includes(c));
  categories = [...known, ...unknown];
  renderCategories();
}

function renderCategories() {
  const scroll = document.getElementById('category-scroll');
  const tabs = document.getElementById('category-tabs');
  if (categories.length === 0) { tabs.classList.add('hidden'); return; }
  tabs.classList.remove('hidden');
  scroll.innerHTML = '';
  ['all', ...categories].forEach((cat) => {
    const btn = document.createElement('button');
    btn.className = 'cat-tab' + (cat === activeCategory ? ' active' : '');
    btn.textContent = cat === 'all' ? t('allCategory') : cat;
    btn.addEventListener('click', () => setCategory(cat));
    scroll.appendChild(btn);
  });
}

function setCategory(cat) {
  activeCategory = cat;
  document.querySelectorAll('.cat-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.textContent === (cat === 'all' ? t('allCategory') : cat));
  });
  applyFilters();
  renderMenu();
}

/* ── Search ── */
function applyFilters() {
  filteredMenu = menu.filter((item) => {
    const matchCat = activeCategory === 'all' || item.category === activeCategory;
    const matchSearch = !searchQuery || item.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });
}

/* ── Image URL helper ── */
function imgUrl(item) {
  if (item.photoUrl) return item.photoUrl;
  return null;
}

/* ── Placeholder SVG ── */
const PLACEHOLDER_SVG = `<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="40" cy="40" r="36" fill="#e8f5ec"/><path d="M40 16 L58 60 H22 Z" fill="#1B8A3E" opacity="0.7"/><path d="M40 16 L48 42 H32 Z" fill="white" opacity="0.8"/></svg>`;

/* ── Menu rendering ── */
function renderMenu() {
  const grid = document.getElementById('menu-grid');
  const noResults = document.getElementById('no-results');
  grid.innerHTML = '';

  if (filteredMenu.length === 0) {
    noResults.classList.remove('hidden');
    return;
  }
  noResults.classList.add('hidden');

  filteredMenu.forEach((item) => {
    const entry = cart[item.number] || { qty: 0, note: '' };
    const qty = entry.qty;
    const src = imgUrl(item);
    const unavailable = item.available === false;

    const card = document.createElement('div');
    card.className = 'menu-card' + (unavailable ? ' out-of-stock' : '');
    card.dataset.num = item.number;

    card.innerHTML = `
      ${src
        ? `<img class="menu-card-img" src="${escHtml(src)}" alt="${escHtml(item.name)}" loading="lazy" onerror="this.style.display='none'">`
        : `<div class="menu-card-img-placeholder">${PLACEHOLDER_SVG}</div>`}
      ${unavailable ? `<div class="out-of-stock-badge">Unavailable</div>` : ''}
      <div class="menu-card-body">
        <div class="menu-card-name">${escHtml(item.name)}</div>
        <div class="menu-card-price">$${item.price.toFixed(2)}</div>
        ${!unavailable ? `
        <div class="qty-controls">
          <button class="qty-btn minus-btn" data-num="${item.number}" ${qty === 0 ? 'disabled' : ''}>−</button>
          <span class="qty-num" id="qty-${item.number}">${qty}</span>
          <button class="qty-btn plus-btn" data-num="${item.number}">+</button>
        </div>` : `<div class="qty-controls"><span class="out-of-stock-text">Out of stock</span></div>`}
      </div>
    `;

    card.addEventListener('click', () => { if (!unavailable) openDetail(item); });
    grid.appendChild(card);
  });

  grid.querySelectorAll('.plus-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); quickChangeQty(btn.dataset.num, 1); });
  });
  grid.querySelectorAll('.minus-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); quickChangeQty(btn.dataset.num, -1); });
  });
}

function quickChangeQty(num, delta) {
  const item = menu.find((i) => i.number === num);
  if (!item) return;
  const entry = cart[num] || { qty: 0, note: '' };
  const next = Math.max(0, entry.qty + delta);
  if (next === 0) { delete cart[num]; } else { cart[num] = { ...entry, qty: next }; }
  const qtyEl = document.getElementById(`qty-${num}`);
  if (qtyEl) qtyEl.textContent = next;
  const card = document.querySelector(`.menu-card[data-num="${num}"]`);
  if (card) { const m = card.querySelector('.minus-btn'); if (m) m.disabled = next === 0; }
  tg.HapticFeedback.impactOccurred('light');
  updateFab();
}

/* ── Item detail bottom sheet ── */
function openDetail(item) {
  detailItem = item;
  const entry = cart[item.number] || { qty: 0, note: '' };
  const initialQty = entry.qty > 0 ? entry.qty : 1;

  document.getElementById('detail-name').textContent = item.name;
  document.getElementById('detail-price').textContent = `$${item.price.toFixed(2)}`;

  const descEl = document.getElementById('detail-description');
  if (descEl) descEl.textContent = item.description || '';

  document.getElementById('detail-qty').value = initialQty;
  document.getElementById('detail-minus').disabled = initialQty <= 1;
  document.getElementById('detail-note').value = entry.note || '';

  const unavailEl = document.getElementById('detail-unavailable');
  const addBtn = document.getElementById('detail-add-btn');
  if (item.available === false) {
    unavailEl.classList.remove('hidden');
    addBtn.disabled = true;
  } else {
    unavailEl.classList.add('hidden');
    addBtn.disabled = false;
  }

  const wrap = document.getElementById('detail-image-wrap');
  const src = imgUrl(item);
  wrap.innerHTML = src
    ? `<img src="${escHtml(src)}" alt="${escHtml(item.name)}" style="width:100%;max-height:260px;object-fit:cover;display:block;" onerror="this.style.display='none'">`
    : `<div class="detail-img-placeholder">${PLACEHOLDER_SVG}</div>`;

  document.getElementById('item-detail-overlay').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeDetail() {
  document.getElementById('item-detail-overlay').classList.add('hidden');
  document.body.style.overflow = '';
  detailItem = null;
}

document.getElementById('close-detail-btn').addEventListener('click', closeDetail);
document.getElementById('item-detail-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('item-detail-overlay')) closeDetail();
});

document.getElementById('detail-minus').addEventListener('click', () => {
  const c = parseInt(document.getElementById('detail-qty').value, 10) || 0;
  const n = Math.max(0, c - 1);
  document.getElementById('detail-qty').value = n;
  document.getElementById('detail-minus').disabled = n === 0;
  tg.HapticFeedback.impactOccurred('light');
});

document.getElementById('detail-plus').addEventListener('click', () => {
  const c = parseInt(document.getElementById('detail-qty').value, 10) || 0;
  document.getElementById('detail-qty').value = c + 1;
  document.getElementById('detail-minus').disabled = false;
  tg.HapticFeedback.impactOccurred('light');
});

document.getElementById('detail-qty').addEventListener('input', () => {
  const val = Math.max(0, parseInt(document.getElementById('detail-qty').value, 10) || 0);
  document.getElementById('detail-qty').value = val;
  document.getElementById('detail-minus').disabled = val === 0;
});

document.getElementById('detail-add-btn').addEventListener('click', () => {
  if (!detailItem) return;
  const qty = parseInt(document.getElementById('detail-qty').value, 10) || 0;
  const note = document.getElementById('detail-note').value.trim();
  if (qty === 0) {
    delete cart[detailItem.number];
  } else {
    cart[detailItem.number] = { qty, note };
  }
  renderMenu();
  updateFab();
  tg.HapticFeedback.notificationOccurred('success');
  closeDetail();
});

/* ── FAB ── */
function updateFab() {
  const totalItems = Object.values(cart).reduce((s, e) => s + e.qty, 0);
  const totalPrice = cartTotal();
  const fab = document.getElementById('cart-fab');
  document.getElementById('fab-count').textContent = totalItems;
  document.getElementById('fab-total').textContent = `$${totalPrice.toFixed(2)}`;
  fab.classList.toggle('hidden', totalItems === 0);
}

function cartTotal() {
  return Object.entries(cart).reduce((sum, [num, entry]) => {
    const item = menu.find((i) => i.number === num);
    if (!item) return sum;
    return sum + item.price * entry.qty;
  }, 0);
}

function cartFinalTotal() {
  const orig = cartTotal();
  let final = discountPct > 0 ? orig * (1 - discountPct / 100) : orig;
  if (promoApplied) final = Math.max(0, final - promoApplied.discount_amount);
  return final;
}

/* ── Cart view ── */
function renderCart() {
  const list = document.getElementById('cart-items');
  list.innerHTML = '';

  Object.entries(cart).filter(([, e]) => e.qty > 0).forEach(([num, entry]) => {
    const item = menu.find((i) => i.number === num);
    if (!item) return;
    const row = document.createElement('div');
    row.className = 'cart-item';
    row.innerHTML = `
      <div class="cart-item-info">
        <div class="cart-item-name">${escHtml(item.name)}</div>
        <div class="cart-item-price">$${item.price.toFixed(2)} × ${entry.qty}</div>
        ${entry.note ? `<div class="cart-item-note">${escHtml(entry.note)}</div>` : ''}
      </div>
      <div class="cart-item-controls">
        <button class="qty-btn" data-num="${num}" data-delta="-1">−</button>
        <span class="qty-num">${entry.qty}</span>
        <button class="qty-btn" data-num="${num}" data-delta="1">+</button>
      </div>
    `;
    list.appendChild(row);
  });

  list.querySelectorAll('.qty-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      quickChangeQty(btn.dataset.num, parseInt(btn.dataset.delta));
      if (Object.values(cart).every((e) => e.qty === 0)) { showView('menu'); }
      else { renderCart(); }
    });
  });

  const orig = cartTotal();
  let afterFinal = discountPct > 0 ? orig * (1 - discountPct / 100) : orig;

  const originalRow = document.getElementById('cart-original-row');
  const promoRow = document.getElementById('cart-promo-row');

  if (discountPct > 0) {
    document.getElementById('cart-original').textContent = `$${orig.toFixed(2)}`;
    originalRow.classList.remove('hidden');
  } else {
    originalRow.classList.add('hidden');
  }

  if (promoApplied) {
    document.getElementById('cart-promo-label').textContent = `🏷 ${promoApplied.code} -$${promoApplied.discount_amount.toFixed(2)}`;
    afterFinal -= promoApplied.discount_amount;
    promoRow.classList.remove('hidden');
  } else {
    promoRow.classList.add('hidden');
  }

  document.getElementById('cart-total').textContent = `$${Math.max(0, afterFinal).toFixed(2)}`;
}

/* ── Checkout view ── */
function renderCheckout() {
  const tgUser = tg.initDataUnsafe?.user;
  const nameInput = document.getElementById('checkout-name');
  const phoneInput = document.getElementById('checkout-phone');

  if (!nameInput.value) {
    const fullName = [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ');
    nameInput.value = fullName || '';
  }
  if (!phoneInput.value && userData?.phone_number) {
    phoneInput.value = userData.phone_number;
  }

  updateCheckoutTotal();
}

function updateCheckoutTotal() {
  const orig = cartTotal();
  let afterFinal = discountPct > 0 ? orig * (1 - discountPct / 100) : orig;

  const promoRow = document.getElementById('checkout-summary-promo');
  if (promoApplied) {
    afterFinal = Math.max(0, afterFinal - promoApplied.discount_amount);
    document.getElementById('checkout-summary-promo-label').textContent = `🏷 ${promoApplied.code}: -$${promoApplied.discount_amount.toFixed(2)}`;
    promoRow.classList.remove('hidden');
  } else {
    promoRow.classList.add('hidden');
  }

  document.getElementById('checkout-final-total').textContent = `$${afterFinal.toFixed(2)}`;
}

/* ── Promo code ── */
document.getElementById('apply-promo-btn').addEventListener('click', async () => {
  const code = document.getElementById('checkout-promo').value.trim().toUpperCase();
  const feedback = document.getElementById('promo-feedback');
  if (!code) {
    feedback.textContent = 'Please enter a code.';
    feedback.className = 'promo-feedback error';
    feedback.classList.remove('hidden');
    return;
  }
  const orderAmount = cartFinalTotal();
  try {
    const res = await fetch(`${API_BASE}/api/promo/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, orderAmount }),
    });
    const data = await res.json();
    if (!data.success) {
      promoApplied = null;
      feedback.textContent = '❌ ' + data.error;
      feedback.className = 'promo-feedback error';
    } else {
      promoApplied = data.promo;
      feedback.textContent = `✅ Code applied! -$${data.promo.discount_amount.toFixed(2)} off`;
      feedback.className = 'promo-feedback success';
    }
    feedback.classList.remove('hidden');
    updateCheckoutTotal();
  } catch {
    feedback.textContent = 'Could not validate code.';
    feedback.className = 'promo-feedback error';
    feedback.classList.remove('hidden');
  }
});

/* ── Schedule toggle ── */
document.getElementById('schedule-toggle').addEventListener('change', (e) => {
  const fields = document.getElementById('schedule-fields');
  fields.classList.toggle('hidden', !e.target.checked);
  if (e.target.checked) {
    const soon = new Date(Date.now() + 3600000);
    const pad = (n) => String(n).padStart(2, '0');
    document.getElementById('checkout-scheduled').value =
      `${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}T${pad(soon.getHours())}:${pad(soon.getMinutes())}`;
  }
});

/* ── Payment method ── */
document.getElementById('payment-methods').addEventListener('click', (e) => {
  const card = e.target.closest('.payment-card');
  if (!card) return;
  selectedPayment = card.dataset.method;
  document.querySelectorAll('.payment-card').forEach((c) => c.classList.remove('selected'));
  card.classList.add('selected');

  const qrSection = document.getElementById('qr-section');
  if (selectedPayment === 'qr' && paymentInfo?.qrUrl) {
    document.getElementById('qr-image').src = paymentInfo.qrUrl;
    const details = [
      paymentInfo.bank && `🏦 ${paymentInfo.bank}`,
      paymentInfo.accountName && `👤 ${paymentInfo.accountName}`,
    ].filter(Boolean).join('<br>');
    document.getElementById('qr-details').innerHTML = details;
    qrSection.classList.remove('hidden');
    tg.MainButton.hide();
  } else {
    qrSection.classList.add('hidden');
    tg.MainButton.setText(t('placeOrder')).show();
  }
});

/* ── Build checkout payload ── */
function buildCheckoutPayload(tgUser) {
  const cartItems = Object.entries(cart)
    .filter(([, e]) => e.qty > 0)
    .map(([num, entry]) => {
      const item = menu.find((i) => i.number === num);
      if (!item) return null;
      return { name: item.name, price: item.price, quantity: entry.qty, note: entry.note || '' };
    })
    .filter(Boolean);

  const scheduledToggle = document.getElementById('schedule-toggle').checked;
  const scheduledAt = scheduledToggle ? document.getElementById('checkout-scheduled').value : null;

  return {
    telegramId: tgUser?.id,
    username: tgUser?.username || tgUser?.first_name || 'unknown',
    items: cartItems,
    phone: document.getElementById('checkout-phone').value.trim() || null,
    deliveryAddress: document.getElementById('checkout-address').value.trim(),
    orderNotes: document.getElementById('checkout-notes').value.trim(),
    paymentMethod: selectedPayment,
    promoCode: promoApplied?.code || null,
    scheduledAt: scheduledAt || null,
  };
}

function showOrderSuccess(data, pendingVerification = false) {
  tg.HapticFeedback.notificationOccurred('success');
  let detail = `Order #${data.orderId} — Total: $${parseFloat(data.total).toFixed(2)}`;
  if (data.promoCode) detail += ` (promo: ${data.promoCode})`;
  if (pendingVerification) detail += '\n\n📩 Verification sent. You\'ll be notified on Telegram once approved.';
  document.getElementById('success-detail').textContent = detail;
  cart = {};
  promoApplied = null;
  showView('success');
}

/* ── Place order (Cash) ── */
async function placeOrder() {
  const name = document.getElementById('checkout-name').value.trim();
  const phone = document.getElementById('checkout-phone').value.trim();
  if (!name) { tg.showAlert('Please enter your name.'); return; }
  if (!phone) { tg.showAlert('Please enter your phone number.'); return; }

  tg.MainButton.showProgress();
  const tgUser = tg.initDataUnsafe?.user;
  try {
    const res = await fetch(`${API_BASE}/api/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildCheckoutPayload(tgUser)),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Order failed');
    tg.MainButton.hideProgress();
    showOrderSuccess(data);
  } catch (err) {
    tg.MainButton.hideProgress();
    tg.showAlert('Failed to place order: ' + err.message);
  }
}

/* ── QR payment verification ── */
async function requestPaymentVerification() {
  const name = document.getElementById('checkout-name').value.trim();
  const phone = document.getElementById('checkout-phone').value.trim();
  if (!name) { tg.showAlert('Please enter your name.'); return; }
  if (!phone) { tg.showAlert('Please enter your phone number.'); return; }

  const verifyBtn = document.getElementById('verify-payment-btn');
  verifyBtn.disabled = true;
  verifyBtn.textContent = 'Sending…';

  const tgUser = tg.initDataUnsafe?.user;
  try {
    const res = await fetch(`${API_BASE}/api/request-payment-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildCheckoutPayload(tgUser)),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Request failed');
    startApprovalPolling(data);
  } catch (err) {
    verifyBtn.disabled = false;
    verifyBtn.textContent = t('verifyPayment');
    tg.showAlert('Failed to send verification: ' + err.message);
  }
}

/* ── Approval polling ── */
let _approvalPollTimer = null;
let _approvalPollCount = 0;
const MAX_POLL_ATTEMPTS = 200;

function startApprovalPolling(orderData) {
  tg.HapticFeedback.notificationOccurred('success');
  tg.enableClosingConfirmation();

  document.getElementById('approval-waiting-card').classList.remove('hidden');
  document.getElementById('approval-approved-card').classList.add('hidden');
  document.getElementById('approval-rejected-card').classList.add('hidden');
  document.getElementById('approval-order-info').textContent =
    `$${parseFloat(orderData.total).toFixed(2)}\nAwaiting approval…`;
  showView('approval');

  if (_approvalPollTimer) clearInterval(_approvalPollTimer);
  _approvalPollCount = 0;
  _approvalPollTimer = setInterval(async () => {
    _approvalPollCount++;
    if (_approvalPollCount >= MAX_POLL_ATTEMPTS) {
      clearInterval(_approvalPollTimer);
      _approvalPollTimer = null;
      tg.disableClosingConfirmation();
      const waitCard = document.getElementById('approval-waiting-card');
      waitCard.querySelector('.spinner')?.remove();
      waitCard.querySelector('h2').textContent = 'Still Being Reviewed…';
      document.getElementById('approval-order-info').innerHTML =
        "Your payment is being reviewed — it's taking a bit longer.<br><br>We'll message you on <b>Telegram</b> once confirmed. You can safely close this now.";
      const closeBtn = document.createElement('button');
      closeBtn.className = 'primary-btn';
      closeBtn.style.marginTop = '16px';
      closeBtn.textContent = 'Close';
      closeBtn.onclick = () => tg.close();
      waitCard.appendChild(closeBtn);
      return;
    }
    try {
      const pollUrl = new URL(`${API_BASE}/api/order-status`, window.location.origin);
      pollUrl.searchParams.set('orderId', orderData.orderId);
      pollUrl.searchParams.set('_ts', Date.now());
      const res = await fetch(pollUrl.toString(), { cache: 'no-store' });
      const json = await res.json();
      if (!json.success) return;
      if (json.status === 'not_found' || json.status === 'cancelled') {
        clearInterval(_approvalPollTimer);
        _approvalPollTimer = null;
        document.getElementById('approval-waiting-card').classList.add('hidden');
        document.getElementById('approval-rejected-card').classList.remove('hidden');
        try { tg.disableClosingConfirmation?.(); } catch (_) {}
        try { tg.HapticFeedback.notificationOccurred('error'); } catch (_) {}
      } else if (json.status !== 'awaiting_payment') {
        clearInterval(_approvalPollTimer);
        _approvalPollTimer = null;
        const detail = document.getElementById('approval-success-detail');
        detail.textContent = `Order #${orderData.orderId} — Total: $${parseFloat(orderData.total).toFixed(2)}`;
        document.getElementById('approval-waiting-card').classList.add('hidden');
        document.getElementById('approval-approved-card').classList.remove('hidden');
        showView('approval');
        try { tg.disableClosingConfirmation?.(); } catch (_) {}
        try { cart = {}; promoApplied = null; updateFab(); } catch (_) {}
        try { tg.HapticFeedback.notificationOccurred('success'); } catch (_) {}
      }
    } catch (_) {}
  }, 3000);
}

/* ── Order history view ── */
async function loadOrderHistory() {
  const tgUser = tg.initDataUnsafe?.user;
  if (!tgUser?.id) {
    document.getElementById('orders-list').innerHTML = '<p class="no-orders-text">Sign in via Telegram to view orders.</p>';
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/api/orders?telegramId=${tgUser.id}`).then((r) => r.json());
    const list = document.getElementById('orders-list');
    if (!res.success || !res.orders.length) {
      list.innerHTML = '<p class="no-orders-text">No orders yet. 🥃</p>';
      return;
    }
    const STATUS_EMOJI = { pending: '⏳', ready: '✅', out_for_delivery: '🚚', done: '🏁', awaiting_payment: '💳', cancelled: '❌' };
    list.innerHTML = res.orders.map((o) => {
      const emoji = STATUS_EMOJI[o.status] || '📦';
      const price = o.total_price ? `$${parseFloat(o.total_price).toFixed(2)}` : '';
      const date = new Date(o.created_at).toLocaleDateString();
      return `
        <div class="order-history-card">
          <div class="order-history-header">
            <span class="order-history-id">#${o.id}</span>
            <span class="order-history-status">${emoji} ${o.status}</span>
            <span class="order-history-price">${price}</span>
          </div>
          <div class="order-history-items">${escHtml(o.items)}</div>
          <div class="order-history-date">📅 ${date}</div>
        </div>
      `;
    }).join('');
  } catch {
    document.getElementById('orders-list').innerHTML = '<p class="no-orders-text">Could not load orders.</p>';
  }
}

/* ── Event listeners ── */
document.getElementById('cart-fab-btn').addEventListener('click', () => {
  renderCart();
  showView('cart');
});

document.getElementById('back-to-menu').addEventListener('click', () => {
  showView('menu');
  renderMenu();
  updateFab();
});

document.getElementById('checkout-btn').addEventListener('click', () => {
  renderCheckout();
  showView('checkout');
});

document.getElementById('back-to-cart').addEventListener('click', () => {
  renderCart();
  showView('cart');
});

document.getElementById('order-again-btn').addEventListener('click', () => {
  cart = {};
  showView('menu');
  renderMenu();
  updateFab();
});

document.getElementById('orders-tab-btn').addEventListener('click', () => {
  showView('orders');
  loadOrderHistory();
});

document.getElementById('back-to-menu-from-orders').addEventListener('click', () => {
  showView('menu');
  renderMenu();
  updateFab();
});

document.getElementById('search-toggle-btn').addEventListener('click', () => {
  const bar = document.getElementById('search-bar');
  const isHidden = bar.classList.toggle('hidden');
  if (!isHidden) {
    document.getElementById('search-input').focus();
  } else {
    searchQuery = '';
    document.getElementById('search-input').value = '';
    applyFilters();
    renderMenu();
  }
});

document.getElementById('search-input').addEventListener('input', (e) => {
  searchQuery = e.target.value.trim();
  applyFilters();
  renderMenu();
});

tg.MainButton.onClick(placeOrder);

document.getElementById('verify-payment-btn').addEventListener('click', requestPaymentVerification);

document.getElementById('approval-order-again-btn').addEventListener('click', () => {
  showView('menu');
  renderMenu();
  updateFab();
});

document.getElementById('approval-retry-btn').addEventListener('click', () => {
  const verifyBtn = document.getElementById('verify-payment-btn');
  verifyBtn.disabled = false;
  verifyBtn.textContent = t('verifyPayment');
  showView('checkout');
});

/* ── Helpers ── */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ── Language picker ── */
function openLangPicker() {
  document.getElementById('lang-overlay').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeLangPicker() {
  document.getElementById('lang-overlay').classList.add('hidden');
  document.body.style.overflow = '';
}

document.getElementById('lang-btn').addEventListener('click', openLangPicker);

document.getElementById('lang-overlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('lang-overlay')) closeLangPicker();
});

document.querySelectorAll('.lang-option').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentLang = btn.dataset.lang;
    localStorage.setItem('miniapp_lang', currentLang);
    applyTranslations();
    renderCategories();
    tg.HapticFeedback.impactOccurred('light');
    closeLangPicker();
  });
});

/* ── Start ── */
init();
