// Global storefront state & helpers (shared with admin.js)
const StoreState = {
  config: null,
  products: [],
  cart: [],
  currency: 'QAR',
  activeCategory: 'All',
  availabilityFilter: 'all',
  searchQuery: '',
  selectedPayment: 'fawran',
  proofFile: null,
  proofPreviewUrl: null,
  chatHistory: [],
  chatInitialized: false,
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 2800);
}

function openOverlay(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}

function closeOverlay(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove('open');
    if (!document.querySelector('.overlay.open')) {
      document.body.style.overflow = '';
    }
  }
}

function formatPrice(qarAmount, forceCurrency) {
  const cur = forceCurrency || StoreState.currency || 'QAR';
  const rate = (StoreState.config?.rates && StoreState.config.rates[cur]) || 1;
  const val = Math.round(Number(qarAmount || 0) * rate);
  return `${val.toLocaleString()} ${cur}`;
}

function getWhatsAppHref(message) {
  const num = String(StoreState.config?.whatsappNumber || '').replace(/[^0-9]/g, '');
  return `https://wa.me/${num}?text=${encodeURIComponent(message || `Hi ${StoreState.config?.brandName || ''}, I have a question about your merch.`)}`;
}

function saveCart() {
  try {
    localStorage.setItem('merch_cart_v1', JSON.stringify(StoreState.cart));
  } catch {}
}

function loadCart() {
  try {
    const raw = localStorage.getItem('merch_cart_v1');
    if (raw) StoreState.cart = JSON.parse(raw) || [];
  } catch {
    StoreState.cart = [];
  }
}

function getCartSubtotalQar() {
  return StoreState.cart.reduce((sum, item) => sum + Number(item.priceQar) * item.qty, 0);
}

function getDeliveryFeeQar(subtotalQar) {
  if (!subtotalQar) return 0;
  const freeThreshold = Number(StoreState.config?.freeDeliveryThresholdQar) || 0;
  const baseFee = Number(StoreState.config?.deliveryFeeQar) || 0;
  return freeThreshold > 0 && subtotalQar >= freeThreshold ? 0 : baseFee;
}

function updateCartBadge() {
  const count = StoreState.cart.reduce((sum, i) => sum + i.qty, 0);
  const el = document.getElementById('cart-count');
  if (el) el.textContent = count;
}

function addToCart(product, variant, qty = 1) {
  if (!product || product.stock <= 0) {
    showToast('This item is currently sold out.');
    return;
  }
  const chosenVariant = variant || product.variants?.[0] || 'Standard';
  const existing = StoreState.cart.find((c) => c.productId === product.id && c.variant === chosenVariant);
  if (existing) {
    if (existing.qty + qty > product.stock) {
      showToast(`Only ${product.stock} available right now.`);
      return;
    }
    existing.qty += qty;
  } else {
    StoreState.cart.push({
      productId: product.id,
      name: product.name,
      variant: chosenVariant,
      priceQar: product.priceQar,
      image: product.image,
      availability: product.availability,
      qty: Math.min(qty, product.stock),
    });
  }
  saveCart();
  updateCartBadge();
  showToast(`Added ${product.name} to bag`);
}

function applyConfigToDOM() {
  const c = StoreState.config;
  if (!c) return;

  document.title = `${c.brandName} — Branded Merch & Preorder Store`;
  document.getElementById('announcement-bar').textContent = c.announcement || '';
  document.getElementById('brand-name-header').textContent = c.brandName;
  document.getElementById('brand-emblem').textContent = (c.brandName || 'M').trim().charAt(0).toUpperCase();
  document.getElementById('hero-tagline').textContent = `${c.brandTagline} Order in-stock items or reserve preorders and confirm via Ooredoo Money, Fawran, or M-Pesa screenshot.`;
  document.getElementById('footer-brand-name').textContent = c.brandName;
  document.getElementById('footer-tagline').textContent = c.brandTagline;
  document.getElementById('footer-location').textContent = c.location || '';
  document.getElementById('footer-email').textContent = c.supportEmail || '';
  document.getElementById('footer-wa-display').textContent = c.whatsappDisplay || c.whatsappNumber;
  document.getElementById('footer-copyright').textContent = `© 2026 ${c.brandName}. All rights reserved.`;

  const waHref = getWhatsAppHref(`Hi ${c.brandName}! I'd like to ask about your branded merch.`);
  document.getElementById('floating-wa-btn').href = waHref;
  document.getElementById('footer-wa-link').href = waHref;

  const aiLabel = document.getElementById('ai-mode-label');
  if (aiLabel) {
    aiLabel.textContent = c.aiMode === 'gemini_live' ? '· Live Gemini AI' : '· Free Built-In AI';
  }

  renderPaymentInfoCards();
}

function renderPaymentInfoCards() {
  const container = document.getElementById('payment-info-cards');
  const p = StoreState.config?.payments;
  if (!container || !p) return;

  const cards = [];
  if (p.ooredoo?.enabled) {
    cards.push(`
      <div class="pay-info-card">
        <div class="pay-info-label"><span>${esc(p.ooredoo.label || 'Ooredoo Money')}</span><span class="pay-tag">Qatar</span></div>
        <div class="pay-info-detail">${esc(p.ooredoo.walletNumber)}</div>
        <div class="pay-info-meta">${esc(p.ooredoo.accountName)} · Mobile wallet transfer</div>
      </div>
    `);
  }
  if (p.fawran?.enabled) {
    cards.push(`
      <div class="pay-info-card">
        <div class="pay-info-label"><span>${esc(p.fawran.label || 'Fawran')}</span><span class="pay-tag">Qatar Instant</span></div>
        <div class="pay-info-detail">${esc(p.fawran.alias)} · ${esc(p.fawran.mobileNumber)}</div>
        <div class="pay-info-meta">${esc(p.fawran.beneficiaryName)} · ${esc(p.fawran.bankName)}</div>
      </div>
    `);
  }
  if (p.mpesa?.enabled) {
    const primaryNum = p.mpesa.mode === 'Paybill' ? `Paybill ${p.mpesa.paybillNumber}` : p.mpesa.sendPhone;
    cards.push(`
      <div class="pay-info-card">
        <div class="pay-info-label"><span>${esc(p.mpesa.label || 'M-Pesa')}</span><span class="pay-tag">Kenya / KE</span></div>
        <div class="pay-info-detail">${esc(primaryNum)}</div>
        <div class="pay-info-meta">${esc(p.mpesa.accountName)} · ${esc(p.mpesa.accountReference)}</div>
      </div>
    `);
  }
  container.innerHTML = cards.join('');
}

function renderCategoryFilters() {
  const wrap = document.getElementById('category-filters');
  if (!wrap) return;
  const categories = ['All', ...new Set(StoreState.products.map((p) => p.category).filter(Boolean))];
  if (!categories.includes(StoreState.activeCategory)) StoreState.activeCategory = 'All';

  wrap.innerHTML = categories
    .map(
      (cat) =>
        `<button type="button" class="pill-btn ${cat === StoreState.activeCategory ? 'active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`
    )
    .join('');

  wrap.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      StoreState.activeCategory = btn.dataset.cat;
      renderCategoryFilters();
      renderProductGrid();
    });
  });
}

function renderProductGrid() {
  const grid = document.getElementById('product-grid');
  if (!grid) return;

  const q = StoreState.searchQuery.trim().toLowerCase();
  const filtered = StoreState.products.filter((p) => {
    if (StoreState.activeCategory !== 'All' && p.category !== StoreState.activeCategory) return false;
    if (StoreState.availabilityFilter !== 'all' && p.availability !== StoreState.availabilityFilter) return false;
    if (q) {
      const hay = `${p.name} ${p.category} ${p.description} ${(p.variants || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-state"><strong>No matching merch found.</strong><p style="margin:6px 0 0;">Try clearing your filters or search query.</p></div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((p) => {
      const soldOut = p.stock <= 0;
      const badgeClass = soldOut ? 'badge-soldout' : p.availability === 'preorder' ? 'badge-preorder' : 'badge-in-stock';
      const badgeText = soldOut ? 'Sold Out' : p.availability === 'preorder' ? 'Preorder' : 'In Stock';
      return `
        <article class="product-card">
          <div class="product-media" data-open-product="${esc(p.id)}">
            <img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" />
            <span class="status-badge ${badgeClass}">${badgeText}</span>
          </div>
          <div class="product-body">
            <div class="product-category">${esc(p.category)}</div>
            <h3 class="product-title" data-open-product="${esc(p.id)}">${esc(p.name)}</h3>
            <div class="product-ship">${esc(soldOut ? 'Restocking soon' : `${p.shipEstimate} · ${p.stock} left`)}</div>
            <div class="product-footer">
              <div class="price-block">
                <span class="price-current">${formatPrice(p.priceQar)}</span>
                ${p.compareAtQar ? `<span class="price-compare">${formatPrice(p.compareAtQar)}</span>` : ''}
              </div>
              <button type="button" class="btn btn-primary btn-sm" ${soldOut ? 'disabled' : ''} data-quick-add="${esc(p.id)}">
                ${soldOut ? 'Sold Out' : p.availability === 'preorder' ? 'Preorder' : 'Add to Bag'}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-open-product]').forEach((el) => {
    el.addEventListener('click', () => openProductDetail(el.dataset.openProduct));
  });
  grid.querySelectorAll('[data-quick-add]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const prod = StoreState.products.find((p) => p.id === btn.dataset.quickAdd);
      if (prod && prod.variants && prod.variants.length > 1) {
        openProductDetail(prod.id);
      } else {
        addToCart(prod);
      }
    });
  });
}

function openProductDetail(productId) {
  const product = StoreState.products.find((p) => p.id === productId);
  if (!product) return;

  let chosenVariant = product.variants?.[0] || 'Standard';
  let chosenQty = 1;
  const soldOut = product.stock <= 0;
  const badgeClass = soldOut ? 'badge-soldout' : product.availability === 'preorder' ? 'badge-preorder' : 'badge-in-stock';
  const badgeText = soldOut ? 'Sold Out' : product.availability === 'preorder' ? 'Preorder Open' : 'In Stock';

  document.getElementById('pm-title').textContent = product.category;
  const body = document.getElementById('product-modal-body');
  const waAskUrl = getWhatsAppHref(`Hi ${StoreState.config?.brandName}, I'd like to ask about "${product.name}" (${formatPrice(product.priceQar)}).`);

  body.innerHTML = `
    <div class="detail-grid">
      <div class="detail-image">
        <img src="${esc(product.image)}" alt="${esc(product.name)}" />
      </div>
      <div>
        <span class="status-badge ${badgeClass}" style="margin-bottom:10px;">${badgeText}</span>
        <h3 style="font-family:var(--font-display);font-size:26px;font-weight:500;line-height:1.18;margin:0 0 10px;">${esc(product.name)}</h3>
        <div class="price-block" style="margin-bottom:12px;">
          <span class="price-current" style="font-size:22px;">${formatPrice(product.priceQar)}</span>
          ${product.compareAtQar ? `<span class="price-compare" style="font-size:15px;">${formatPrice(product.compareAtQar)}</span>` : ''}
        </div>
        <p style="font-size:13.5px;color:var(--pine);font-weight:600;margin:0 0 14px;">${esc(soldOut ? 'Currently out of stock' : `${product.shipEstimate} · ${product.stock} available`)}</p>
        <p style="font-size:14.5px;color:var(--ink-secondary);line-height:1.65;margin:0 0 18px;">${esc(product.description)}</p>

        <div class="form-group">
          <div class="form-label">Select Option / Size</div>
          <div class="variant-group" id="pm-variants">
            ${(product.variants || ['Standard'])
              .map((v, idx) => `<button type="button" class="variant-pill ${idx === 0 ? 'active' : ''}" data-variant="${esc(v)}">${esc(v)}</button>`)
              .join('')}
          </div>
        </div>

        <div class="form-group" style="display:flex;align-items:center;gap:14px;margin:18px 0 20px;">
          <div class="qty-control">
            <button type="button" id="pm-qty-minus" aria-label="Decrease quantity">−</button>
            <span id="pm-qty-val">1</span>
            <button type="button" id="pm-qty-plus" aria-label="Increase quantity">+</button>
          </div>
          <button type="button" class="btn btn-primary" style="flex:1;" id="pm-add-btn" ${soldOut ? 'disabled' : ''}>
            ${soldOut ? 'Sold Out' : product.availability === 'preorder' ? 'Reserve Preorder' : 'Add to Bag'}
          </button>
        </div>

        <a href="${waAskUrl}" target="_blank" rel="noopener" class="btn btn-secondary btn-block btn-sm">
          Ask About This Item on WhatsApp
        </a>
      </div>
    </div>
  `;

  body.querySelectorAll('.variant-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      chosenVariant = btn.dataset.variant;
      body.querySelectorAll('.variant-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  body.querySelector('#pm-qty-minus').addEventListener('click', () => {
    chosenQty = Math.max(1, chosenQty - 1);
    body.querySelector('#pm-qty-val').textContent = chosenQty;
  });
  body.querySelector('#pm-qty-plus').addEventListener('click', () => {
    chosenQty = Math.min(Math.max(1, product.stock), chosenQty + 1);
    body.querySelector('#pm-qty-val').textContent = chosenQty;
  });
  body.querySelector('#pm-add-btn').addEventListener('click', () => {
    addToCart(product, chosenVariant, chosenQty);
    closeOverlay('product-modal');
    openCartDrawer();
  });

  openOverlay('product-modal');
}

function renderCartDrawer() {
  const container = document.getElementById('cart-items-container');
  const footer = document.getElementById('cart-footer');
  if (!container || !footer) return;

  if (StoreState.cart.length === 0) {
    container.innerHTML = `<div class="empty-state" style="border:none;background:transparent;"><p>Your bag is currently empty.</p><button type="button" class="btn btn-secondary btn-sm" id="cart-browse-btn">Browse Merch</button></div>`;
    footer.innerHTML = '';
    document.getElementById('cart-browse-btn')?.addEventListener('click', () => closeOverlay('cart-drawer'));
    return;
  }

  container.innerHTML = StoreState.cart
    .map(
      (item, idx) => `
        <div class="cart-item">
          <img src="${esc(item.image)}" alt="${esc(item.name)}" class="cart-item-img" />
          <div>
            <div class="cart-item-name">${esc(item.name)}</div>
            <div class="cart-item-meta">${esc(item.variant)} · ${item.availability === 'preorder' ? 'Preorder' : 'In Stock'}</div>
            <div class="qty-control" style="transform:scale(.9);transform-origin:left center;">
              <button type="button" data-cart-dec="${idx}" aria-label="Decrease">−</button>
              <span>${item.qty}</span>
              <button type="button" data-cart-inc="${idx}" aria-label="Increase">+</button>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:700;font-size:14px;">${formatPrice(item.priceQar * item.qty)}</div>
            <button type="button" class="remove-link" data-cart-rem="${idx}">Remove</button>
          </div>
        </div>
      `
    )
    .join('');

  container.querySelectorAll('[data-cart-dec]').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.cartDec);
      if (StoreState.cart[i].qty > 1) StoreState.cart[i].qty -= 1;
      else StoreState.cart.splice(i, 1);
      saveCart(); updateCartBadge(); renderCartDrawer();
    })
  );
  container.querySelectorAll('[data-cart-inc]').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.cartInc);
      const prod = StoreState.products.find((p) => p.id === StoreState.cart[i].productId);
      if (prod && StoreState.cart[i].qty >= prod.stock) {
        showToast(`Only ${prod.stock} left in stock.`);
        return;
      }
      StoreState.cart[i].qty += 1;
      saveCart(); updateCartBadge(); renderCartDrawer();
    })
  );
  container.querySelectorAll('[data-cart-rem]').forEach((b) =>
    b.addEventListener('click', () => {
      StoreState.cart.splice(Number(b.dataset.cartRem), 1);
      saveCart(); updateCartBadge(); renderCartDrawer();
    })
  );

  const subtotal = getCartSubtotalQar();
  const fee = getDeliveryFeeQar(subtotal);
  const total = subtotal + fee;
  const freeThreshold = Number(StoreState.config?.freeDeliveryThresholdQar) || 0;

  footer.innerHTML = `
    <div class="summary-row"><span>Subtotal</span><span>${formatPrice(subtotal)}</span></div>
    <div class="summary-row"><span>Delivery</span><span>${fee === 0 ? 'Free' : formatPrice(fee)}</span></div>
    ${fee > 0 && freeThreshold > 0 ? `<div style="font-size:12px;color:var(--pine);margin-bottom:8px;">Add ${formatPrice(freeThreshold - subtotal)} more for free delivery.</div>` : ''}
    <div class="summary-row total"><span>Total</span><span>${formatPrice(total)}</span></div>
    <button type="button" class="btn btn-primary btn-block" id="proceed-checkout-btn">Proceed to Manual Payment</button>
    <p style="font-size:11.5px;color:var(--ink-muted);text-align:center;margin:10px 0 0;">Pay via Ooredoo Money, Fawran, or M-Pesa & upload screenshot proof.</p>
  `;

  document.getElementById('proceed-checkout-btn').addEventListener('click', () => {
    closeOverlay('cart-drawer');
    openCheckoutModal();
  });
}

function openCartDrawer() {
  renderCartDrawer();
  openOverlay('cart-drawer');
}

function getPaymentInstructionHTML(method, totalQar) {
  const p = StoreState.config?.payments?.[method];
  if (!p) return '';
  const exactQar = `${totalQar.toLocaleString()} QAR`;
  const exactKes = formatPrice(totalQar, 'KES');
  const rows = [];

  if (method === 'ooredoo') {
    rows.push(copyRow('Ooredoo Money Number', p.walletNumber));
    rows.push(copyRow('Account Name', p.accountName));
    rows.push(copyRow('Amount to Send', exactQar));
  } else if (method === 'fawran') {
    rows.push(copyRow('Fawran Alias', p.alias));
    rows.push(copyRow('Mobile Number', p.mobileNumber));
    rows.push(copyRow('Beneficiary / Bank', `${p.beneficiaryName} · ${p.bankName}`));
    rows.push(copyRow('Amount to Send', exactQar));
  } else if (method === 'mpesa') {
    if (p.mode === 'Paybill') {
      rows.push(copyRow('M-Pesa Paybill Number', p.paybillNumber));
      rows.push(copyRow('Account Number', 'Your Name / Phone'));
    } else {
      rows.push(copyRow('Send Money Phone', p.sendPhone));
    }
    rows.push(copyRow('Recipient Name', p.accountName));
    rows.push(copyRow('Exact Amount (KES)', exactKes));
  }

  return `
    ${rows.join('')}
    <p style="font-size:12.5px;line-height:1.55;color:var(--ink-secondary);margin:10px 0 0;">${esc(p.instructions || '')}</p>
  `;
}

function copyRow(label, value) {
  return `
    <div class="detail-copy-row">
      <div>
        <span class="label">${esc(label)}</span>
        <span class="val">${esc(value)}</span>
      </div>
      <button type="button" class="copy-btn" data-copy="${esc(value)}">Copy</button>
    </div>
  `;
}

function openCheckoutModal() {
  if (StoreState.cart.length === 0) {
    showToast('Add an item to your bag first.');
    return;
  }
  StoreState.proofFile = null;
  StoreState.proofPreviewUrl = null;

  const subtotal = getCartSubtotalQar();
  const fee = getDeliveryFeeQar(subtotal);
  const total = subtotal + fee;

  const enabledMethods = ['ooredoo', 'fawran', 'mpesa'].filter((m) => StoreState.config?.payments?.[m]?.enabled !== false);
  if (!enabledMethods.includes(StoreState.selectedPayment)) {
    StoreState.selectedPayment = enabledMethods[0] || 'fawran';
  }

  const body = document.getElementById('checkout-modal-body');
  body.innerHTML = `
    <form id="checkout-form">
      <div id="checkout-error" class="error-banner" style="display:none;"></div>
      <div class="checkout-grid">
        <div>
          <h3 class="checkout-step-heading">1. Client & Delivery Details</h3>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="co-name">Full Name *</label>
              <input class="form-control" id="co-name" name="customerName" required placeholder="e.g. Amina Hassan" />
            </div>
            <div class="form-group">
              <label class="form-label" for="co-phone">WhatsApp / Phone *</label>
              <input class="form-control" id="co-phone" name="phone" required placeholder="+974 5000 0000" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="co-email">Email (optional)</label>
              <input class="form-control" id="co-email" name="email" type="email" placeholder="you@example.com" />
            </div>
            <div class="form-group">
              <label class="form-label" for="co-city">City / Area *</label>
              <input class="form-control" id="co-city" name="city" required placeholder="Doha, Nairobi, etc." />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="co-address">Street / Building / Delivery Note</label>
            <input class="form-control" id="co-address" name="address" placeholder="Street, apartment, or pickup preference" />
          </div>

          <h3 class="checkout-step-heading">2. Choose Payment Method & Send Total</h3>
          <div class="payment-choice-grid" id="payment-method-tabs">
            ${enabledMethods
              .map((m) => {
                const sub = m === 'mpesa' ? 'KES Mobile Money' : m === 'fawran' ? 'Qatar Instant' : 'Qatar Wallet';
                const label = StoreState.config?.payments?.[m]?.label || m;
                return `<button type="button" class="payment-choice ${m === StoreState.selectedPayment ? 'active' : ''}" data-pay="${m}"><strong>${esc(label)}</strong><span>${sub}</span></button>`;
              })
              .join('')}
          </div>

          <div class="payment-instructions-box" id="payment-instructions-box">
            ${getPaymentInstructionHTML(StoreState.selectedPayment, total)}
          </div>

          <h3 class="checkout-step-heading">3. Upload Proof of Payment Screenshot</h3>
          <div class="form-group">
            <label class="form-label" for="co-ref">Transaction Reference / Sender Name (optional)</label>
            <input class="form-control" id="co-ref" name="paymentRef" placeholder="e.g. M-Pesa code or Fawran ref" />
          </div>
          <div class="upload-dropzone" id="proof-dropzone">
            <input type="file" id="proof-file-input" accept="image/*" hidden />
            <div id="proof-drop-text">
              <strong style="display:block;margin-bottom:4px;">Click or drag payment screenshot here</strong>
              <span style="font-size:12.5px;color:var(--ink-muted);">PNG, JPG, or WEBP (max 8MB)</span>
            </div>
            <img id="proof-preview-img" class="upload-preview" style="display:none;" alt="Uploaded proof preview" />
          </div>
        </div>

        <div>
          <div class="checkout-summary-box">
            <h3 style="font-family:var(--font-display);font-size:18px;font-weight:500;margin:0 0 12px;">Order Summary</h3>
            <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px;">
              ${StoreState.cart
                .map(
                  (i) => `
                <div style="display:flex;justify-content:space-between;gap:10px;font-size:13px;">
                  <span><strong>${i.qty}×</strong> ${esc(i.name)} <span style="color:var(--ink-muted);">(${esc(i.variant)})</span></span>
                  <span style="white-space:nowrap;font-weight:600;">${formatPrice(i.priceQar * i.qty)}</span>
                </div>`
                )
                .join('')}
            </div>
            <div class="summary-row"><span>Subtotal</span><span>${formatPrice(subtotal)}</span></div>
            <div class="summary-row"><span>Delivery</span><span>${fee === 0 ? 'Free' : formatPrice(fee)}</span></div>
            <div class="summary-row total"><span>Amount Due</span><span>${formatPrice(total)}</span></div>
            ${StoreState.currency !== 'QAR' ? `<div style="font-size:12px;color:var(--ink-muted);margin-bottom:12px;">Approx. ${total} QAR · ${formatPrice(total, 'KES')}</div>` : ''}
            <div class="form-group">
              <label class="form-label" for="co-notes">Gift / Sizing Notes</label>
              <textarea class="form-control" id="co-notes" name="notes" placeholder="Optional notes for our team..."></textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-block" id="submit-order-btn">Submit Order & Proof</button>
          </div>
        </div>
      </div>
    </form>
  `;

  bindCopyButtons(body);

  body.querySelectorAll('.payment-choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      StoreState.selectedPayment = btn.dataset.pay;
      body.querySelectorAll('.payment-choice').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const box = body.querySelector('#payment-instructions-box');
      box.innerHTML = getPaymentInstructionHTML(StoreState.selectedPayment, total);
      bindCopyButtons(box);
    });
  });

  // Dropzone upload
  const dropzone = body.querySelector('#proof-dropzone');
  const fileInput = body.querySelector('#proof-file-input');
  const previewImg = body.querySelector('#proof-preview-img');
  const dropText = body.querySelector('#proof-drop-text');

  function handleProofFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image screenshot (PNG, JPG, or WEBP).');
      return;
    }
    StoreState.proofFile = file;
    const reader = new FileReader();
    reader.onload = (ev) => {
      previewImg.src = ev.target.result;
      previewImg.style.display = 'block';
      dropText.innerHTML = `<strong style="color:var(--pine);">Screenshot attached: ${esc(file.name)}</strong><br><span style="font-size:12px;color:var(--ink-muted);">Click to replace</span>`;
    };
    reader.readAsDataURL(file);
  }

  dropzone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => handleProofFile(e.target.files?.[0]));
  dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    handleProofFile(e.dataTransfer.files?.[0]);
  });

  body.querySelector('#checkout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = body.querySelector('#checkout-error');
    const submitBtn = body.querySelector('#submit-order-btn');
    errBox.style.display = 'none';

    const refVal = body.querySelector('#co-ref').value.trim();
    if (!StoreState.proofFile && !refVal) {
      errBox.textContent = 'Please upload your payment screenshot (or enter your transaction reference code) to confirm payment.';
      errBox.style.display = 'block';
      return;
    }

    const fd = new FormData();
    fd.append('customerName', body.querySelector('#co-name').value.trim());
    fd.append('phone', body.querySelector('#co-phone').value.trim());
    fd.append('email', body.querySelector('#co-email').value.trim());
    fd.append('city', body.querySelector('#co-city').value.trim());
    fd.append('address', body.querySelector('#co-address').value.trim());
    fd.append('notes', body.querySelector('#co-notes').value.trim());
    fd.append('paymentMethod', StoreState.selectedPayment);
    fd.append('paymentRef', refVal);
    fd.append('displayCurrency', StoreState.currency);
    fd.append('items', JSON.stringify(StoreState.cart));
    if (StoreState.proofFile) {
      fd.append('proof', StoreState.proofFile);
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting order...';

    try {
      const res = await fetch('/api/orders', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Order failed.');

      StoreState.cart = [];
      saveCart();
      updateCartBadge();
      await loadProducts();

      body.innerHTML = `
        <div class="success-card">
          <div class="success-icon">✓</div>
          <h3 style="font-family:var(--font-display);font-size:26px;font-weight:500;margin:0 0 8px;">Order Received!</h3>
          <p style="color:var(--ink-secondary);max-width:460px;margin:0 auto;">
            Your payment proof has been sent to our verification queue. Save your Order ID below to track status anytime.
          </p>
          <div class="order-ref-pill">${esc(data.order.id)}</div>
          <p style="font-size:13.5px;color:var(--ink-secondary);margin:0 0 22px;">
            Method: <strong>${esc(data.order.paymentMethod.toUpperCase())}</strong> ·
            Total: <strong>${data.order.displayAmount.toLocaleString()} ${esc(data.order.displayCurrency)}</strong> ·
            Status: <span class="status-pill status-pending">Pending Verification</span>
          </p>
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;">
            <a href="${data.whatsappUrl}" target="_blank" rel="noopener" class="btn btn-whatsapp">
              Send Confirmation on WhatsApp
            </a>
            <button type="button" class="btn btn-secondary" id="done-track-btn">Track This Order</button>
            <button type="button" class="btn btn-secondary" data-close="checkout-modal">Back to Shop</button>
          </div>
        </div>
      `;
      body.querySelector('#done-track-btn')?.addEventListener('click', () => {
        closeOverlay('checkout-modal');
        document.getElementById('track-input').value = data.order.id;
        openOverlay('track-modal');
        document.getElementById('track-form').dispatchEvent(new Event('submit', { cancelable: true }));
      });
    } catch (err) {
      errBox.textContent = err.message;
      errBox.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Order & Proof';
    }
  });

  openOverlay('checkout-modal');
}

function bindCopyButtons(root) {
  root.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        const orig = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => (btn.textContent = orig), 1400);
      } catch {
        showToast(`Copy: ${btn.dataset.copy}`);
      }
    });
  });
}

async function handleTrackSubmit(e) {
  e.preventDefault();
  const ref = document.getElementById('track-input').value.trim();
  const resBox = document.getElementById('track-result');
  resBox.innerHTML = `<p style="color:var(--ink-muted);font-size:13.5px;">Checking order status...</p>`;

  try {
    const res = await fetch(`/api/orders/track?ref=${encodeURIComponent(ref)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Order not found.');

    const stages = ['pending', 'confirmed', 'dispatched', 'delivered'];
    const stageIdx = stages.indexOf(data.status);
    const stageLabels = ['Pending Proof', 'Confirmed', 'Dispatched', 'Delivered'];

    resBox.innerHTML = `
      <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:18px;background:var(--bg);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-family:var(--font-mono);font-size:16px;font-weight:700;">${esc(data.id)}</div>
            <div style="font-size:12.5px;color:var(--ink-muted);">Hi ${esc(data.customerFirstName)} · Placed ${new Date(data.createdAt).toLocaleDateString()}</div>
          </div>
          <span class="status-pill status-${esc(data.status)}">${esc(data.status)}</span>
        </div>

        ${data.status === 'rejected'
          ? `<div class="error-banner" style="margin-top:14px;">Payment could not be verified. ${esc(data.adminNote || 'Please reach out on WhatsApp with your receipt screenshot.')}</div>`
          : `<div class="track-progress">
              ${stages.map((s, i) => `<div class="track-node ${i <= stageIdx ? 'done' : ''}">${stageLabels[i]}</div>`).join('')}
            </div>`
        }

        <div style="font-size:13.5px;margin-top:10px;">
          <strong>Items:</strong> ${data.items.map((i) => `${i.qty}× ${esc(i.name)} (${esc(i.variant)})`).join(', ')}
        </div>
        <div style="font-size:13.5px;margin-top:4px;">
          <strong>Payment:</strong> ${esc(data.paymentMethod.toUpperCase())} · ${data.displayAmount.toLocaleString()} ${esc(data.displayCurrency)}
          ${data.paymentRef ? ` · Ref: <code>${esc(data.paymentRef)}</code>` : ''}
        </div>
        ${data.adminNote ? `<div style="margin-top:10px;padding:10px 12px;background:var(--surface);border-radius:var(--radius-sm);font-size:13px;border:1px solid var(--border);"><strong>Store Note:</strong> ${esc(data.adminNote)}</div>` : ''}
        <a href="${getWhatsAppHref(`Hi ${StoreState.config?.brandName}, checking on my order ${data.id}.`)}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-sm" style="margin-top:14px;">Ask About ${esc(data.id)} on WhatsApp</a>
      </div>
    `;
  } catch (err) {
    resBox.innerHTML = `<div class="error-banner">${esc(err.message)}</div>`;
  }
}

// ============================================================
// FREE AI CUSTOMER SERVICE CHAT WIDGET
// ============================================================

function formatChatText(raw) {
  return esc(raw)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function appendChatMessage(role, text, whatsappUrl) {
  const box = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = `chat-msg ${role}`;
  div.innerHTML = formatChatText(text);
  if (role === 'bot' && whatsappUrl && /whatsapp/i.test(text)) {
    const link = document.createElement('a');
    link.href = whatsappUrl;
    link.target = '_blank';
    link.rel = 'noopener';
    link.className = 'btn btn-whatsapp btn-sm';
    link.style.marginTop = '8px';
    link.style.display = 'inline-flex';
    link.textContent = 'Open WhatsApp Chat';
    div.appendChild(document.createElement('br'));
    div.appendChild(link);
  }
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function toggleChat(forceOpen) {
  const w = document.getElementById('ai-chat-widget');
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !w.classList.contains('open');
  w.classList.toggle('open', shouldOpen);
  if (shouldOpen && !StoreState.chatInitialized) {
    StoreState.chatInitialized = true;
    appendChatMessage(
      'bot',
      `Hi! I'm **${StoreState.config?.brandName || 'Qalam Studio'}**'s free AI assistant. Ask me about t-shirts, 2027 calendars, bracelets, preorder dates, **Ooredoo Money / Fawran / M-Pesa** payment steps — or paste an Order ID like \`QLM-1041\` to track it!`
    );
  }
  if (shouldOpen) {
    setTimeout(() => document.getElementById('chat-input')?.focus(), 120);
  }
}

async function sendChatQuestion(question) {
  const q = String(question || '').trim();
  if (!q) return;
  appendChatMessage('user', q);
  StoreState.chatHistory.push({ role: 'user', text: q });

  const input = document.getElementById('chat-input');
  if (input) input.value = '';

  const thinking = document.createElement('div');
  thinking.className = 'chat-msg bot';
  thinking.textContent = 'Typing...';
  const box = document.getElementById('chat-messages');
  box.appendChild(thinking);
  box.scrollTop = box.scrollHeight;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: q,
        history: StoreState.chatHistory,
        currency: StoreState.currency,
      }),
    });
    const data = await res.json();
    thinking.remove();
    appendChatMessage('bot', data.reply || 'Sorry, I missed that. Try messaging us on WhatsApp!', data.whatsappUrl);
    StoreState.chatHistory.push({ role: 'assistant', text: data.reply || '' });
  } catch {
    thinking.remove();
    appendChatMessage('bot', 'Connection issue — please tap the WhatsApp button to reach us directly!', getWhatsAppHref());
  }
}

// ============================================================
// DATA LOADERS & INIT
// ============================================================

async function loadConfig() {
  const res = await fetch('/api/config');
  StoreState.config = await res.json();
  applyConfigToDOM();
}

function updateHeroBundleCaption() {
  const el = document.getElementById('hero-bundle-sub');
  if (!el) return;
  const bundle = StoreState.products.find((p) => p.category === 'Sets');
  const savingsQar = bundle && bundle.compareAtQar ? Math.max(0, bundle.compareAtQar - bundle.priceQar) : 55;
  el.textContent = savingsQar > 0
    ? `Save ${formatPrice(savingsQar)} · Open for preorder`
    : 'Open for preorder';
}

async function loadProducts() {
  const res = await fetch('/api/products');
  StoreState.products = await res.json();
  renderCategoryFilters();
  renderProductGrid();
  updateHeroBundleCaption();
}

window.StoreApp = {
  refreshConfig: loadConfig,
  refreshProducts: loadProducts,
  openOverlay,
  closeOverlay,
  showToast,
  esc,
  formatPrice,
};

document.addEventListener('DOMContentLoaded', async () => {
  loadCart();
  updateCartBadge();

  try {
    await Promise.all([loadConfig(), loadProducts()]);
  } catch (err) {
    showToast('Could not load store data.');
  }

  // Currency switcher
  document.getElementById('currency-select').addEventListener('change', (e) => {
    StoreState.currency = e.target.value;
    renderProductGrid();
    renderPaymentInfoCards();
    updateHeroBundleCaption();
    if (document.getElementById('cart-drawer').classList.contains('open')) renderCartDrawer();
  });

  // Filters & search
  document.getElementById('availability-filter').addEventListener('change', (e) => {
    StoreState.availabilityFilter = e.target.value;
    renderProductGrid();
  });
  document.getElementById('catalog-search').addEventListener('input', (e) => {
    StoreState.searchQuery = e.target.value;
    renderProductGrid();
  });

  // Navigation & CTA buttons
  document.getElementById('open-cart-btn').addEventListener('click', openCartDrawer);
  document.getElementById('open-track-nav').addEventListener('click', () => openOverlay('track-modal'));
  document.getElementById('footer-track-btn').addEventListener('click', () => openOverlay('track-modal'));
  document.getElementById('how-wa-btn').addEventListener('click', () => window.open(getWhatsAppHref(`Hi ${StoreState.config?.brandName}, I have a question about paying for my order.`), '_blank'));
  document.getElementById('footer-ai-btn').addEventListener('click', () => toggleChat(true));
  document.getElementById('hero-quick-bundle').addEventListener('click', () => {
    const bundle = StoreState.products.find((p) => p.category === 'Sets') || StoreState.products[0];
    if (bundle) openProductDetail(bundle.id);
  });

  document.getElementById('track-form').addEventListener('submit', handleTrackSubmit);

  // AI chat widget events
  document.getElementById('toggle-chat-btn').addEventListener('click', () => toggleChat());
  document.getElementById('close-chat-btn').addEventListener('click', () => toggleChat(false));
  document.getElementById('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    sendChatQuestion(document.getElementById('chat-input').value);
  });
  document.querySelectorAll('.chat-chip').forEach((chip) => {
    chip.addEventListener('click', () => sendChatQuestion(chip.dataset.q));
  });

  // Global modal close handlers
  document.addEventListener('click', (e) => {
    const closeTarget = e.target.closest('[data-close]')?.dataset?.close;
    if (closeTarget) closeOverlay(closeTarget);
    if (e.target.classList?.contains('overlay')) {
      closeOverlay(e.target.id);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.overlay.open').forEach((el) => closeOverlay(el.id));
      toggleChat(false);
    }
  });
});
