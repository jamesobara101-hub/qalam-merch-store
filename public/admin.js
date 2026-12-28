// Admin Backend Portal: Auth, Orders & Proof Verification, Product CRUD, Brand/Payment/AI Settings

const AdminState = {
  token: sessionStorage.getItem('merch_admin_token') || '',
  tab: 'orders',
  orders: [],
  settings: null,
  statusFilter: 'all',
  editingProductId: null,
};

function adminHeaders(extra = {}) {
  return {
    'x-admin-token': AdminState.token,
    ...extra,
  };
}

async function openAdminPortal() {
  window.StoreApp.openOverlay('admin-modal');
  if (!AdminState.token) {
    renderAdminLogin();
    return;
  }
  await loadAdminWorkspace();
}

function renderAdminLogin(errMsg = '') {
  document.getElementById('admin-tabs-bar').style.display = 'none';
  document.getElementById('admin-logout-btn').style.display = 'none';
  const body = document.getElementById('admin-modal-body');

  body.innerHTML = `
    <div style="max-width:400px;margin:48px auto;text-align:center;">
      <h3 style="font-family:var(--font-display);font-size:26px;font-weight:500;margin:0 0 8px;">Owner Backend Sign In</h3>
      <p style="font-size:14px;color:var(--ink-secondary);margin:0 0 22px;">
        Verify payment screenshots, manage orders, add/remove products, and edit your WhatsApp & payment details.
      </p>
      ${errMsg ? `<div class="error-banner">${window.StoreApp.esc(errMsg)}</div>` : ''}
      <form id="admin-login-form">
        <div class="form-group">
          <input type="password" id="admin-passcode-input" class="form-control" placeholder="Enter admin passcode" required autofocus style="text-align:center;font-size:16px;" />
        </div>
        <button type="submit" class="btn btn-primary btn-block">Unlock Admin Panel</button>
      </form>
      <p style="font-size:12px;color:var(--ink-muted);margin-top:16px;">
        Default demo passcode: <code>admin123</code> (change it anytime inside Settings).
      </p>
    </div>
  `;

  body.querySelector('#admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const passcode = body.querySelector('#admin-passcode-input').value;
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const rawText = await res.text();
      let data = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { error: res.status === 403 ? 'Request blocked by browser preview proxy.' : rawText || 'Login failed' };
      }
      if (!res.ok) throw new Error(data.error || 'Login failed');
      AdminState.token = data.token;
      sessionStorage.setItem('merch_admin_token', data.token);
      await loadAdminWorkspace();
    } catch (err) {
      renderAdminLogin(err.message);
    }
  });
}

async function loadAdminWorkspace() {
  try {
    const [ordersRes, settingsRes] = await Promise.all([
      fetch('/api/admin/orders', { headers: adminHeaders() }),
      fetch('/api/admin/settings', { headers: adminHeaders() }),
      window.StoreApp.refreshProducts(),
    ]);
    if (ordersRes.status === 401 || settingsRes.status === 401) {
      AdminState.token = '';
      sessionStorage.removeItem('merch_admin_token');
      renderAdminLogin('Session expired. Please sign in again.');
      return;
    }
    AdminState.orders = await ordersRes.json();
    AdminState.settings = await settingsRes.json();

    document.getElementById('admin-tabs-bar').style.display = 'flex';
    document.getElementById('admin-logout-btn').style.display = 'inline-flex';
    renderAdminTab();
  } catch (err) {
    window.StoreApp.showToast('Could not load admin data.');
  }
}

function renderAdminTab() {
  document.querySelectorAll('.admin-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.tab === AdminState.tab);
  });
  if (AdminState.tab === 'orders') renderAdminOrders();
  else if (AdminState.tab === 'products') renderAdminProducts();
  else if (AdminState.tab === 'settings') renderAdminSettings();
}

// ============================================================
// TAB 1: ORDERS & PROOF VERIFICATION
// ============================================================

function renderAdminOrders() {
  const esc = window.StoreApp.esc;
  const body = document.getElementById('admin-modal-body');

  const pendingCount = AdminState.orders.filter((o) => o.status === 'pending').length;
  const confirmedRev = AdminState.orders
    .filter((o) => ['confirmed', 'dispatched', 'delivered'].includes(o.status))
    .reduce((sum, o) => sum + Number(o.totalQar || 0), 0);

  const visibleOrders = AdminState.orders.filter((o) =>
    AdminState.statusFilter === 'all' ? true : o.status === AdminState.statusFilter
  );

  body.innerHTML = `
    <div class="stats-strip">
      <div class="stat-card">
        <div class="stat-label">Total Orders</div>
        <div class="stat-value">${AdminState.orders.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Pending Proof Review</div>
        <div class="stat-value" style="color:var(--terracotta);">${pendingCount}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Confirmed Revenue</div>
        <div class="stat-value">${confirmedRev.toLocaleString()} QAR</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Active Products</div>
        <div class="stat-value">${StoreState.products.length}</div>
      </div>
    </div>

    <div class="admin-toolbar">
      <div class="filter-pills">
        ${['all', 'pending', 'confirmed', 'dispatched', 'delivered', 'rejected']
          .map(
            (st) =>
              `<button type="button" class="pill-btn ${AdminState.statusFilter === st ? 'active' : ''}" data-ost="${st}">${st === 'all' ? 'All Orders' : st[0].toUpperCase() + st.slice(1)}</button>`
          )
          .join('')}
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn btn-secondary btn-sm" id="admin-refresh-orders">Refresh</button>
        <button type="button" class="btn btn-primary btn-sm" id="admin-export-csv">Export CSV</button>
      </div>
    </div>

    <div class="data-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Order</th>
            <th>Client</th>
            <th>Items</th>
            <th>Method / Ref</th>
            <th>Total</th>
            <th>Proof</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${
            visibleOrders.length === 0
              ? `<tr><td colspan="8" style="text-align:center;color:var(--ink-muted);padding:32px;">No orders in this status yet.</td></tr>`
              : visibleOrders
                  .map(
                    (o) => `
                  <tr>
                    <td>
                      <strong style="font-family:var(--font-mono);">${esc(o.id)}</strong>
                      <div style="font-size:11.5px;color:var(--ink-muted);">${new Date(o.createdAt).toLocaleDateString()}</div>
                    </td>
                    <td>
                      <strong>${esc(o.customerName)}</strong>
                      <div style="font-size:12px;color:var(--ink-muted);">${esc(o.phone)}</div>
                    </td>
                    <td style="font-size:12.5px;">${o.items.map((i) => `${i.qty}× ${esc(i.name)}`).join('<br>')}</td>
                    <td>
                      <strong style="text-transform:uppercase;font-size:12px;">${esc(o.paymentMethod)}</strong>
                      <div style="font-size:11.5px;font-family:var(--font-mono);color:var(--ink-muted);">${esc(o.paymentRef || '—')}</div>
                    </td>
                    <td><strong>${o.totalQar} QAR</strong><div style="font-size:11.5px;color:var(--ink-muted);">${o.displayAmount.toLocaleString()} ${esc(o.displayCurrency)}</div></td>
                    <td>${o.proofFilename ? '<span style="color:var(--pine);font-weight:600;font-size:12px;">Attached</span>' : o.isDemoOrder ? '<span style="color:var(--ink-muted);font-size:12px;">Demo</span>' : '<span style="color:var(--terracotta);font-size:12px;">Ref only</span>'}</td>
                    <td><span class="status-pill status-${esc(o.status)}">${esc(o.status)}</span></td>
                    <td><button type="button" class="btn btn-secondary btn-sm" data-inspect="${esc(o.id)}">Review</button></td>
                  </tr>
                `
                  )
                  .join('')
          }
        </tbody>
      </table>
    </div>
  `;

  body.querySelectorAll('[data-ost]').forEach((b) =>
    b.addEventListener('click', () => {
      AdminState.statusFilter = b.dataset.ost;
      renderAdminOrders();
    })
  );
  body.querySelector('#admin-refresh-orders').addEventListener('click', loadAdminWorkspace);
  body.querySelector('#admin-export-csv').addEventListener('click', async () => {
    const res = await fetch('/api/admin/orders/export', { headers: adminHeaders() });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'merch-orders.csv';
    a.click();
    URL.revokeObjectURL(url);
  });
  body.querySelectorAll('[data-inspect]').forEach((b) =>
    b.addEventListener('click', () => openOrderInspect(b.dataset.inspect))
  );
}

function openOrderInspect(orderId) {
  const esc = window.StoreApp.esc;
  const order = AdminState.orders.find((o) => o.id === orderId);
  if (!order) return;

  document.getElementById('inspect-modal-title').textContent = `Order ${order.id}`;
  const body = document.getElementById('order-inspect-body');

  const cleanPhone = String(order.phone || '').replace(/[^0-9]/g, '');
  const waCustomerHref = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
    `Hi ${order.customerName}, regarding your ${StoreState.config?.brandName || ''} order ${order.id} (status: ${order.status.toUpperCase()}): `
  )}`;

  const proofUrl = order.proofFilename
    ? `/api/admin/proofs/${encodeURIComponent(order.proofFilename)}?token=${encodeURIComponent(AdminState.token)}`
    : null;

  body.innerHTML = `
    <div class="order-inspect-grid">
      <div>
        <div style="margin-bottom:14px;">
          <span class="status-pill status-${esc(order.status)}">${esc(order.status)}</span>
          <span style="font-size:12.5px;color:var(--ink-muted);margin-left:8px;">Placed ${new Date(order.createdAt).toLocaleString()}</span>
        </div>
        <div class="pay-info-card" style="margin-bottom:14px;">
          <div style="font-weight:700;margin-bottom:6px;">Client Details</div>
          <div style="font-size:13.5px;line-height:1.65;">
            <strong>${esc(order.customerName)}</strong><br>
            Phone: ${esc(order.phone)}<br>
            ${order.email ? `Email: ${esc(order.email)}<br>` : ''}
            Location: ${esc(order.city)} ${order.address ? `— ${esc(order.address)}` : ''}<br>
            ${order.notes ? `Note: <em>${esc(order.notes)}</em>` : ''}
          </div>
          <a href="${waCustomerHref}" target="_blank" rel="noopener" class="btn btn-whatsapp btn-sm" style="margin-top:12px;">Message Client on WhatsApp</a>
        </div>

        <div class="pay-info-card" style="margin-bottom:14px;">
          <div style="font-weight:700;margin-bottom:6px;">Items Ordered</div>
          ${order.items
            .map(
              (i) => `<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px;"><span>${i.qty}× ${esc(i.name)} (${esc(i.variant)})</span><strong>${i.priceQar * i.qty} QAR</strong></div>`
            )
            .join('')}
          <div style="border-top:1px solid var(--border);margin-top:8px;padding-top:8px;display:flex;justify-content:space-between;font-weight:700;">
            <span>Total</span><span>${order.totalQar} QAR (${order.displayAmount.toLocaleString()} ${esc(order.displayCurrency)})</span>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="inspect-note">Public Status / Verification Note</label>
          <textarea id="inspect-note" class="form-control" placeholder="Visible to customer in Track Order (e.g. Payment verified, shipping Monday)">${esc(order.adminNote || '')}</textarea>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <button type="button" class="btn btn-primary btn-sm" data-set-status="confirmed">Confirm Payment</button>
          <button type="button" class="btn btn-secondary btn-sm" data-set-status="dispatched">Mark Dispatched</button>
          <button type="button" class="btn btn-secondary btn-sm" data-set-status="delivered">Mark Delivered</button>
          <button type="button" class="btn btn-danger btn-sm" data-set-status="rejected">Reject (Restock)</button>
        </div>
        <button type="button" class="remove-link" id="delete-order-btn">Delete order permanently</button>
      </div>

      <div>
        <div class="form-label">Proof of Payment Screenshot (${esc(order.paymentMethod.toUpperCase())})</div>
        <div class="proof-frame">
          ${
            proofUrl
              ? `<a href="${proofUrl}" target="_blank" rel="noopener"><img src="${proofUrl}" alt="Proof of payment for ${esc(order.id)}" /></a>`
              : `<div><strong style="display:block;margin-bottom:4px;">${order.isDemoOrder ? 'Sample Demo Order' : 'No screenshot uploaded'}</strong><span style="font-size:13px;color:var(--ink-muted);">Transaction ref: <code>${esc(order.paymentRef || 'None')}</code></span></div>`
          }
        </div>
        <p style="font-size:12px;color:var(--ink-muted);margin-top:8px;">
          Ref code submitted: <code>${esc(order.paymentRef || '—')}</code>
          ${order.proofOriginalName ? `<br>File: ${esc(order.proofOriginalName)}` : ''}
        </p>
      </div>
    </div>
  `;

  body.querySelectorAll('[data-set-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const status = btn.dataset.setStatus;
      const adminNote = body.querySelector('#inspect-note').value.trim();
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        headers: adminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status, adminNote }),
      });
      if (res.ok) {
        window.StoreApp.showToast(`Order ${order.id} marked ${status}`);
        window.StoreApp.closeOverlay('order-inspect-modal');
        await loadAdminWorkspace();
      }
    });
  });

  body.querySelector('#delete-order-btn').addEventListener('click', async () => {
    if (!confirm(`Delete order ${order.id} permanently?`)) return;
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(order.id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    if (res.ok) {
      window.StoreApp.showToast(`Deleted order ${order.id}`);
      window.StoreApp.closeOverlay('order-inspect-modal');
      await loadAdminWorkspace();
    }
  });

  window.StoreApp.openOverlay('order-inspect-modal');
}

// ============================================================
// TAB 2: PRODUCTS (ADD, EDIT, REMOVE)
// ============================================================

function renderAdminProducts() {
  const esc = window.StoreApp.esc;
  const body = document.getElementById('admin-modal-body');

  const editing = AdminState.editingProductId
    ? StoreState.products.find((p) => p.id === AdminState.editingProductId)
    : null;

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1.2fr;gap:24px;align-items:start;">
      <div class="pay-info-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="font-family:var(--font-display);font-size:19px;font-weight:500;margin:0;">
            ${editing ? 'Edit Product' : 'Add New Product'}
          </h3>
          ${editing ? `<button type="button" class="btn btn-secondary btn-sm" id="cancel-edit-prod">Cancel</button>` : ''}
        </div>
        <form id="admin-product-form">
          <div class="form-group">
            <label class="form-label" for="ap-name">Product Name *</label>
            <input class="form-control" id="ap-name" required value="${esc(editing?.name || '')}" placeholder="e.g. Branded Ceramic Mug" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="ap-cat">Category</label>
              <input class="form-control" id="ap-cat" value="${esc(editing?.category || 'Apparel')}" placeholder="Apparel, Calendars, Accessories..." />
            </div>
            <div class="form-group">
              <label class="form-label" for="ap-price">Price (QAR) *</label>
              <input class="form-control" id="ap-price" type="number" min="1" required value="${esc(editing?.priceQar || '')}" placeholder="95" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="ap-compare">Compare-At Price (optional)</label>
              <input class="form-control" id="ap-compare" type="number" min="0" value="${esc(editing?.compareAtQar || '')}" placeholder="120" />
            </div>
            <div class="form-group">
              <label class="form-label" for="ap-stock">Stock / Preorder Slots *</label>
              <input class="form-control" id="ap-stock" type="number" min="0" required value="${esc(editing ? editing.stock : 25)}" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="ap-avail">Status</label>
              <select class="form-control" id="ap-avail">
                <option value="preorder" ${editing?.availability === 'preorder' || !editing ? 'selected' : ''}>Preorder</option>
                <option value="in_stock" ${editing?.availability === 'in_stock' ? 'selected' : ''}>In Stock</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="ap-ship">Ship Estimate</label>
              <input class="form-control" id="ap-ship" value="${esc(editing?.shipEstimate || 'Preorder · Ships in 10–14 days')}" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="ap-variants">Sizes / Variants (comma separated)</label>
            <input class="form-control" id="ap-variants" value="${esc((editing?.variants || ['S', 'M', 'L', 'XL']).join(', '))}" placeholder="S, M, L, XL" />
          </div>
          <div class="form-group">
            <label class="form-label" for="ap-desc">Description</label>
            <textarea class="form-control" id="ap-desc" placeholder="Describe fabric, print quality, sizing...">${esc(editing?.description || '')}</textarea>
          </div>
          <div class="form-group">
            <label class="form-label" for="ap-img-file">Upload Product Photo (optional)</label>
            <input type="file" id="ap-img-file" class="form-control" accept="image/*" />
          </div>
          <div class="form-group">
            <label class="form-label" for="ap-img-url">Or Image URL / Preset Path</label>
            <input class="form-control" id="ap-img-url" value="${esc(editing?.image || '/images/tshirt-olive.jpg')}" placeholder="/images/tshirt-olive.jpg or https://..." />
          </div>
          <button type="submit" class="btn btn-primary btn-block">${editing ? 'Save Product Changes' : 'Add Product to Store'}</button>
        </form>
      </div>

      <div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Type</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${StoreState.products
                .map(
                  (p) => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <img src="${esc(p.image)}" alt="${esc(p.name)}" class="admin-product-thumb" />
                      <div>
                        <strong style="font-size:13px;">${esc(p.name)}</strong>
                        <div style="font-size:11.5px;color:var(--ink-muted);">${esc(p.category)}</div>
                      </div>
                    </div>
                  </td>
                  <td><strong>${p.priceQar} QAR</strong></td>
                  <td><strong>${p.stock}</strong></td>
                  <td><span class="status-pill ${p.availability === 'preorder' ? 'status-pending' : 'status-confirmed'}">${p.availability === 'preorder' ? 'Preorder' : 'In Stock'}</span></td>
                  <td style="white-space:nowrap;">
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-prod="${esc(p.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-prod="${esc(p.id)}">Remove</button>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  body.querySelector('#cancel-edit-prod')?.addEventListener('click', () => {
    AdminState.editingProductId = null;
    renderAdminProducts();
  });

  body.querySelectorAll('[data-edit-prod]').forEach((b) =>
    b.addEventListener('click', () => {
      AdminState.editingProductId = b.dataset.editProd;
      renderAdminProducts();
    })
  );

  body.querySelectorAll('[data-del-prod]').forEach((b) =>
    b.addEventListener('click', async () => {
      const p = StoreState.products.find((x) => x.id === b.dataset.delProd);
      if (!confirm(`Remove "${p?.name}" from your storefront?`)) return;
      const res = await fetch(`/api/admin/products/${encodeURIComponent(b.dataset.delProd)}`, {
        method: 'DELETE',
        headers: adminHeaders(),
      });
      if (res.ok) {
        if (AdminState.editingProductId === b.dataset.delProd) AdminState.editingProductId = null;
        await window.StoreApp.refreshProducts();
        window.StoreApp.showToast('Product removed');
        renderAdminProducts();
      }
    })
  );

  body.querySelector('#admin-product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('name', body.querySelector('#ap-name').value.trim());
    fd.append('category', body.querySelector('#ap-cat').value.trim());
    fd.append('priceQar', body.querySelector('#ap-price').value);
    fd.append('compareAtQar', body.querySelector('#ap-compare').value);
    fd.append('stock', body.querySelector('#ap-stock').value);
    fd.append('availability', body.querySelector('#ap-avail').value);
    fd.append('shipEstimate', body.querySelector('#ap-ship').value.trim());
    fd.append('variants', body.querySelector('#ap-variants').value.trim());
    fd.append('description', body.querySelector('#ap-desc').value.trim());
    fd.append('imageUrl', body.querySelector('#ap-img-url').value.trim());
    const file = body.querySelector('#ap-img-file').files?.[0];
    if (file) fd.append('imageFile', file);

    const url = editing ? `/api/admin/products/${encodeURIComponent(editing.id)}` : '/api/admin/products';
    const method = editing ? 'PUT' : 'POST';
    const res = await fetch(url, { method, headers: adminHeaders(), body: fd });
    const data = await res.json();
    if (!res.ok) {
      window.StoreApp.showToast(data.error || 'Could not save product.');
      return;
    }
    AdminState.editingProductId = null;
    await window.StoreApp.refreshProducts();
    window.StoreApp.showToast(editing ? 'Product updated!' : 'New product added to store!');
    renderAdminProducts();
  });
}

// ============================================================
// TAB 3: BRAND, PAYMENT, WHATSAPP & FREE AI SETTINGS
// ============================================================

function renderAdminSettings() {
  const esc = window.StoreApp.esc;
  const s = AdminState.settings || {};
  const p = s.payments || {};
  const body = document.getElementById('admin-modal-body');

  body.innerHTML = `
    <form id="admin-settings-form" style="max-width:860px;">
      <div class="pay-info-card" style="margin-bottom:18px;">
        <h3 style="font-family:var(--font-display);font-size:19px;font-weight:500;margin:0 0 12px;">Brand & WhatsApp Connection</h3>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="st-brand">Brand Name</label>
            <input class="form-control" id="st-brand" value="${esc(s.brandName || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="st-location">City / Country</label>
            <input class="form-control" id="st-location" value="${esc(s.location || '')}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="st-tagline">Tagline</label>
          <input class="form-control" id="st-tagline" value="${esc(s.brandTagline || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="st-announcement">Top Announcement Banner</label>
          <input class="form-control" id="st-announcement" value="${esc(s.announcement || '')}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="st-wa-num">WhatsApp Number (digits only w/ country code)</label>
            <input class="form-control" id="st-wa-num" value="${esc(s.whatsappNumber || '')}" placeholder="97433879935" />
          </div>
          <div class="form-group">
            <label class="form-label" for="st-wa-disp">WhatsApp Display Format</label>
            <input class="form-control" id="st-wa-disp" value="${esc(s.whatsappDisplay || '')}" placeholder="+974 3387 9935" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="st-fee">Delivery Fee (QAR — leave 0 while TBD)</label>
            <input class="form-control" id="st-fee" type="number" min="0" value="${esc(s.deliveryFeeQar ?? 0)}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="st-free">Free Delivery Threshold (QAR — optional)</label>
            <input class="form-control" id="st-free" type="number" min="0" value="${esc(s.freeDeliveryThresholdQar ?? 0)}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="st-ig">Instagram URL</label>
            <input class="form-control" id="st-ig" type="url" value="${esc(s.socials?.instagram || '')}" placeholder="https://instagram.com/ahadicollections" />
          </div>
          <div class="form-group">
            <label class="form-label" for="st-tt">TikTok URL</label>
            <input class="form-control" id="st-tt" type="url" value="${esc(s.socials?.tiktok || '')}" placeholder="https://tiktok.com/@ahadicollections" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="st-fb">Facebook URL</label>
          <input class="form-control" id="st-fb" type="url" value="${esc(s.socials?.facebook || '')}" placeholder="https://facebook.com/ahadicollections" />
        </div>
      </div>

      <div class="pay-info-card" style="margin-bottom:18px;">
        <h3 style="font-family:var(--font-display);font-size:19px;font-weight:500;margin:0 0 12px;">Manual Payment Details (No Integration Needed)</h3>

        <div style="padding-bottom:14px;margin-bottom:14px;border-bottom:1px solid var(--border);">
          <label style="display:flex;align-items:center;gap:8px;font-weight:700;margin-bottom:8px;">
            <input type="checkbox" id="st-oor-en" ${p.ooredoo?.enabled ? 'checked' : ''} /> Ooredoo Money
          </label>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Wallet Number</label><input class="form-control" id="st-oor-num" value="${esc(p.ooredoo?.walletNumber || '')}" /></div>
            <div class="form-group"><label class="form-label">Account Name</label><input class="form-control" id="st-oor-name" value="${esc(p.ooredoo?.accountName || '')}" /></div>
          </div>
        </div>

        <div style="padding-bottom:14px;margin-bottom:14px;border-bottom:1px solid var(--border);">
          <label style="display:flex;align-items:center;gap:8px;font-weight:700;margin-bottom:8px;">
            <input type="checkbox" id="st-faw-en" ${p.fawran?.enabled ? 'checked' : ''} /> Fawran (Qatar Instant Transfer)
          </label>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Alias</label><input class="form-control" id="st-faw-alias" value="${esc(p.fawran?.alias || '')}" /></div>
            <div class="form-group"><label class="form-label">Mobile Number</label><input class="form-control" id="st-faw-num" value="${esc(p.fawran?.mobileNumber || '')}" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Beneficiary Name</label><input class="form-control" id="st-faw-name" value="${esc(p.fawran?.beneficiaryName || '')}" /></div>
            <div class="form-group"><label class="form-label">Bank Name</label><input class="form-control" id="st-faw-bank" value="${esc(p.fawran?.bankName || '')}" /></div>
          </div>
        </div>

        <div>
          <label style="display:flex;align-items:center;gap:8px;font-weight:700;margin-bottom:8px;">
            <input type="checkbox" id="st-mp-en" ${p.mpesa?.enabled ? 'checked' : ''} /> M-Pesa
          </label>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Mode</label>
              <select class="form-control" id="st-mp-mode">
                <option value="Paybill" ${p.mpesa?.mode === 'Paybill' ? 'selected' : ''}>Paybill</option>
                <option value="Send Money" ${p.mpesa?.mode !== 'Paybill' ? 'selected' : ''}>Send Money / Phone</option>
              </select>
            </div>
            <div class="form-group"><label class="form-label">Paybill / Till Number</label><input class="form-control" id="st-mp-paybill" value="${esc(p.mpesa?.paybillNumber || '')}" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Send Money Phone</label><input class="form-control" id="st-mp-phone" value="${esc(p.mpesa?.sendPhone || '')}" /></div>
            <div class="form-group"><label class="form-label">Recipient Account Name</label><input class="form-control" id="st-mp-name" value="${esc(p.mpesa?.accountName || '')}" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Exchange Rate (1 QAR → KES)</label><input class="form-control" type="number" step="0.1" id="st-rate-kes" value="${esc(s.rates?.KES ?? 35.4)}" /></div>
            <div class="form-group"><label class="form-label">Exchange Rate (1 QAR → USD)</label><input class="form-control" type="number" step="0.001" id="st-rate-usd" value="${esc(s.rates?.USD ?? 0.274)}" /></div>
          </div>
        </div>
      </div>

      <div class="pay-info-card" style="margin-bottom:18px;">
        <h3 style="font-family:var(--font-display);font-size:19px;font-weight:500;margin:0 0 8px;">Free AI Customer Service & Security</h3>
        <p style="font-size:13px;color:var(--ink-secondary);margin:0 0 12px;">
          The built-in store AI assistant runs <strong>100% free with zero API keys</strong> (answers stock, prices, payment steps & tracks orders). Optionally paste a free-tier <strong>Google Gemini API key</strong> to upgrade responses to full LLM chat.
        </p>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="st-gemini">Optional Gemini API Key (${s.hasGeminiKey ? 'Active' : 'Not set — using free built-in AI'})</label>
            <input class="form-control" id="st-gemini" type="password" placeholder="${s.hasGeminiKey ? 'Leave blank to keep current key' : 'Optional free Google AI Studio key'}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="st-pass">Change Admin Passcode</label>
            <input class="form-control" id="st-pass" type="password" placeholder="Leave blank to keep current passcode" />
          </div>
        </div>
      </div>

      <button type="submit" class="btn btn-primary">Save All Settings</button>
    </form>
  `;

  body.querySelector('#admin-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      brandName: body.querySelector('#st-brand').value,
      location: body.querySelector('#st-location').value,
      brandTagline: body.querySelector('#st-tagline').value,
      announcement: body.querySelector('#st-announcement').value,
      whatsappNumber: body.querySelector('#st-wa-num').value.replace(/[^0-9]/g, ''),
      whatsappDisplay: body.querySelector('#st-wa-disp').value,
      deliveryFeeQar: Number(body.querySelector('#st-fee').value),
      freeDeliveryThresholdQar: Number(body.querySelector('#st-free').value),
      socials: {
        instagram: body.querySelector('#st-ig').value.trim(),
        tiktok: body.querySelector('#st-tt').value.trim(),
        facebook: body.querySelector('#st-fb').value.trim(),
      },
      rates: {
        QAR: 1,
        KES: Number(body.querySelector('#st-rate-kes').value),
        USD: Number(body.querySelector('#st-rate-usd').value),
      },
      payments: {
        ooredoo: {
          enabled: body.querySelector('#st-oor-en').checked,
          walletNumber: body.querySelector('#st-oor-num').value,
          accountName: body.querySelector('#st-oor-name').value,
        },
        fawran: {
          enabled: body.querySelector('#st-faw-en').checked,
          alias: body.querySelector('#st-faw-alias').value,
          mobileNumber: body.querySelector('#st-faw-num').value,
          beneficiaryName: body.querySelector('#st-faw-name').value,
          bankName: body.querySelector('#st-faw-bank').value,
        },
        mpesa: {
          enabled: body.querySelector('#st-mp-en').checked,
          mode: body.querySelector('#st-mp-mode').value,
          paybillNumber: body.querySelector('#st-mp-paybill').value,
          sendPhone: body.querySelector('#st-mp-phone').value,
          accountName: body.querySelector('#st-mp-name').value,
        },
      },
    };
    const newPass = body.querySelector('#st-pass').value.trim();
    if (newPass) payload.newAdminPasscode = newPass;
    const gemKey = body.querySelector('#st-gemini').value.trim();
    if (gemKey) payload.geminiApiKey = gemKey;

    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await window.StoreApp.refreshConfig();
      const stRes = await fetch('/api/admin/settings', { headers: adminHeaders() });
      AdminState.settings = await stRes.json();
      window.StoreApp.showToast('Store & payment settings saved!');
      renderAdminSettings();
    } else {
      window.StoreApp.showToast('Could not save settings.');
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('open-admin-nav')?.addEventListener('click', openAdminPortal);
  document.getElementById('footer-admin-btn')?.addEventListener('click', openAdminPortal);

  document.querySelectorAll('.admin-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      AdminState.tab = tab.dataset.tab;
      renderAdminTab();
    });
  });

  document.getElementById('admin-logout-btn')?.addEventListener('click', async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST', headers: adminHeaders() });
    } catch {}
    AdminState.token = '';
    sessionStorage.removeItem('merch_admin_token');
    renderAdminLogin();
  });
});
