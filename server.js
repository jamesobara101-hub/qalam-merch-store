const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const {
  readDb,
  writeDb,
  generateOrderId,
  generateProductId,
  safeComparePasscode,
  getPublicSettings,
} = require('./db');
const { generateSupportReply } = require('./ai-support');

const app = express();
const PORT = process.env.PORT || 3456;

const UPLOADS_ROOT = path.join(__dirname, 'uploads');
const PROOFS_DIR = path.join(UPLOADS_ROOT, 'proofs');
const PRODUCT_IMG_DIR = path.join(UPLOADS_ROOT, 'products');

fs.mkdirSync(PROOFS_DIR, { recursive: true });
fs.mkdirSync(PRODUCT_IMG_DIR, { recursive: true });

app.use(express.json({ limit: '2mb' }));
app.use('/images', express.static(path.join(__dirname, 'public', 'images'), { maxAge: '7d', immutable: false }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads/products', express.static(PRODUCT_IMG_DIR, { maxAge: '1d' }));

// Admin sessions (in-memory secure tokens)
const adminSessions = new Set();

function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.token;
  if (!token || !adminSessions.has(token)) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  next();
}

// Multer storage for proof-of-payment screenshots
const allowedImageTypes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);
const proofStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, PROOFS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.png';
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '.png';
    cb(null, `proof-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const uploadProof = multer({
  storage: proofStorage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!allowedImageTypes.has(file.mimetype)) {
      return cb(new Error('Only image screenshots (PNG, JPG, WEBP) are allowed.'));
    }
    cb(null, true);
  },
});

const productImgStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, PRODUCT_IMG_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.jpg';
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    cb(null, `product-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const uploadProductImg = multer({
  storage: productImgStorage,
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!allowedImageTypes.has(file.mimetype)) {
      return cb(new Error('Only image files (PNG, JPG, WEBP) are allowed.'));
    }
    cb(null, true);
  },
});

function csvCell(val) {
  const str = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

// ============================================================
// PUBLIC STOREFRONT API
// ============================================================

app.get('/api/config', (req, res) => {
  const db = readDb();
  res.json(getPublicSettings(db.settings));
});

app.get('/api/products', (req, res) => {
  const db = readDb();
  res.json(db.products);
});

app.post('/api/orders', uploadProof.single('proof'), (req, res) => {
  try {
    const db = readDb();
    const {
      customerName,
      phone,
      email,
      city,
      address,
      notes,
      paymentMethod,
      paymentRef,
      displayCurrency,
      items: itemsRaw,
    } = req.body;

    if (!customerName || !String(customerName).trim()) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!phone || !String(phone).trim()) {
      return res.status(400).json({ error: 'Please enter your phone / WhatsApp number.' });
    }
    if (!city || !String(city).trim()) {
      return res.status(400).json({ error: 'Please enter your city or area for delivery.' });
    }
    if (!['ooredoo', 'fawran', 'mpesa'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Please choose Ooredoo Money, Fawran, or M-Pesa.' });
    }
    if (!req.file && !String(paymentRef || '').trim()) {
      return res.status(400).json({ error: 'Please upload your proof of payment screenshot to confirm your order.' });
    }

    let parsedItems;
    try {
      parsedItems = typeof itemsRaw === 'string' ? JSON.parse(itemsRaw) : itemsRaw;
    } catch {
      return res.status(400).json({ error: 'Invalid cart items format.' });
    }
    if (!Array.isArray(parsedItems) || parsedItems.length === 0) {
      return res.status(400).json({ error: 'Your bag is empty.' });
    }

    // Validate items against real catalog & compute server-side total
    const orderItems = [];
    let subtotalQar = 0;

    for (const item of parsedItems) {
      const product = db.products.find((p) => p.id === item.productId);
      const qty = Math.max(1, Math.min(99, parseInt(item.qty, 10) || 1));
      if (!product) {
        return res.status(400).json({ error: `A product in your bag is no longer available.` });
      }
      if (product.stock < qty) {
        return res.status(400).json({ error: `Only ${product.stock} left for "${product.name}".` });
      }
      orderItems.push({
        productId: product.id,
        name: product.name,
        variant: String(item.variant || product.variants?.[0] || 'Standard').slice(0, 60),
        qty,
        priceQar: product.priceQar,
        availability: product.availability,
        image: product.image,
      });
      subtotalQar += product.priceQar * qty;
    }

    const freeThreshold = Number(db.settings.freeDeliveryThresholdQar) || 0;
    const baseFee = Number(db.settings.deliveryFeeQar) || 0;
    const deliveryFeeQar = baseFee > 0 && freeThreshold > 0 && subtotalQar >= freeThreshold ? 0 : baseFee;
    const totalQar = subtotalQar + deliveryFeeQar;

    const currency = ['QAR', 'KES', 'USD'].includes(displayCurrency)
      ? displayCurrency
      : db.settings.defaultCurrency;
    const rate = (db.settings.rates && db.settings.rates[currency]) || 1;
    const displayAmount = Math.round(totalQar * rate);

    const orderId = generateOrderId(db.orders);
    const now = new Date().toISOString();

    const newOrder = {
      id: orderId,
      customerName: String(customerName).trim().slice(0, 120),
      phone: String(phone).trim().slice(0, 40),
      email: String(email || '').trim().slice(0, 120),
      city: String(city).trim().slice(0, 120),
      address: String(address || '').trim().slice(0, 260),
      notes: String(notes || '').trim().slice(0, 500),
      items: orderItems,
      subtotalQar,
      deliveryFeeQar,
      totalQar,
      displayCurrency: currency,
      displayAmount,
      paymentMethod,
      paymentRef: String(paymentRef || '').trim().slice(0, 100),
      proofFilename: req.file ? req.file.filename : null,
      proofOriginalName: req.file ? req.file.originalname : null,
      status: 'pending',
      adminNote: '',
      createdAt: now,
      updatedAt: now,
    };

    // Reserve stock
    for (const item of orderItems) {
      const product = db.products.find((p) => p.id === item.productId);
      if (product) {
        product.stock = Math.max(0, product.stock - item.qty);
      }
    }

    db.orders.unshift(newOrder);
    writeDb(db);

    const methodLabels = {
      ooredoo: 'Ooredoo Money',
      fawran: 'Fawran',
      mpesa: 'M-Pesa',
    };
    const waText = [
      `Hi ${db.settings.brandName}! I just submitted a merch order.`,
      `Order ID: ${newOrder.id}`,
      `Name: ${newOrder.customerName}`,
      `Method: ${methodLabels[paymentMethod]}`,
      `Total: ${displayAmount.toLocaleString()} ${currency} (${totalQar} QAR)`,
      paymentRef ? `Ref: ${paymentRef}` : '',
      `Items: ${orderItems.map((i) => `${i.qty}x ${i.name} (${i.variant})`).join(', ')}`,
      req.file ? `Screenshot proof uploaded on site.` : '',
    ].filter(Boolean).join('\n');

    res.status(201).json({
      order: {
        id: newOrder.id,
        status: newOrder.status,
        totalQar: newOrder.totalQar,
        displayCurrency: newOrder.displayCurrency,
        displayAmount: newOrder.displayAmount,
        paymentMethod: newOrder.paymentMethod,
        paymentRef: newOrder.paymentRef,
        hasProof: Boolean(newOrder.proofFilename),
        items: newOrder.items,
        createdAt: newOrder.createdAt,
      },
      whatsappUrl: `https://wa.me/${String(db.settings.whatsappNumber || '').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(waText)}`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not submit order.' });
  }
});

app.get('/api/orders/track', (req, res) => {
  const ref = String(req.query.ref || '').trim().toUpperCase();
  if (!ref) {
    return res.status(400).json({ error: 'Enter your Order ID (e.g. QLM-1041) or phone number.' });
  }
  const db = readDb();
  const normalizedPhone = ref.replace(/[^0-9]/g, '');
  const match = db.orders.find(
    (o) =>
      o.id.toUpperCase() === ref ||
      (normalizedPhone.length >= 6 && o.phone.replace(/[^0-9]/g, '').endsWith(normalizedPhone.slice(-8)))
  );
  if (!match) {
    return res.status(404).json({ error: `No order found for "${ref}". Double-check your Order ID or contact us on WhatsApp.` });
  }
  res.json({
    id: match.id,
    customerFirstName: match.customerName.split(' ')[0],
    status: match.status,
    paymentMethod: match.paymentMethod,
    paymentRef: match.paymentRef,
    hasProof: Boolean(match.proofFilename || match.proofOriginalName),
    items: match.items,
    subtotalQar: match.subtotalQar,
    deliveryFeeQar: match.deliveryFeeQar,
    totalQar: match.totalQar,
    displayCurrency: match.displayCurrency,
    displayAmount: match.displayAmount,
    adminNote: match.adminNote,
    createdAt: match.createdAt,
    updatedAt: match.updatedAt,
  });
});

app.post('/api/chat', async (req, res) => {
  const { message, history, currency } = req.body || {};
  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: 'Message is required.' });
  }
  const db = readDb();
  const response = await generateSupportReply({
    message: String(message).trim().slice(0, 600),
    history,
    currency,
    db,
  });
  res.json(response);
});

// ============================================================
// ADMIN AUTH & MANAGEMENT API
// ============================================================

app.post('/api/admin/login', (req, res) => {
  const { passcode } = req.body || {};
  const db = readDb();
  if (!safeComparePasscode(passcode, db.settings.adminPasscode)) {
    return res.status(401).json({ error: 'Incorrect passcode. Try again.' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  adminSessions.add(token);
  res.json({ token });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = req.headers['x-admin-token'];
  adminSessions.delete(token);
  res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const db = readDb();
  res.json(db.orders);
});

app.get('/api/admin/proofs/:filename', requireAdmin, (req, res) => {
  const safeName = path.basename(req.params.filename);
  const fullPath = path.join(PROOFS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'Screenshot file not found.' });
  }
  res.sendFile(fullPath);
});

app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  const allowedStatuses = ['pending', 'confirmed', 'dispatched', 'delivered', 'rejected'];
  const prevStatus = order.status;

  if (req.body.status && allowedStatuses.includes(req.body.status)) {
    order.status = req.body.status;
    // Restore stock once when moving into rejected; subtract again if moved back out of rejected
    if (prevStatus !== 'rejected' && order.status === 'rejected') {
      for (const item of order.items) {
        const p = db.products.find((prod) => prod.id === item.productId);
        if (p) p.stock += item.qty;
      }
    } else if (prevStatus === 'rejected' && order.status !== 'rejected') {
      for (const item of order.items) {
        const p = db.products.find((prod) => prod.id === item.productId);
        if (p) p.stock = Math.max(0, p.stock - item.qty);
      }
    }
  }
  if (typeof req.body.adminNote === 'string') {
    order.adminNote = req.body.adminNote.slice(0, 500);
  }
  order.updatedAt = new Date().toISOString();
  writeDb(db);
  res.json(order);
});

app.delete('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const idx = db.orders.findIndex((o) => o.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Order not found.' });
  const [removed] = db.orders.splice(idx, 1);
  if (removed.proofFilename) {
    const proofPath = path.join(PROOFS_DIR, path.basename(removed.proofFilename));
    if (fs.existsSync(proofPath)) fs.unlinkSync(proofPath);
  }
  writeDb(db);
  res.json({ ok: true });
});

app.get('/api/admin/orders/export', requireAdmin, (req, res) => {
  const db = readDb();
  const header = [
    'Order ID',
    'Date',
    'Status',
    'Customer',
    'Phone',
    'Email',
    'City',
    'Address',
    'Payment Method',
    'Payment Ref',
    'Items',
    'Total QAR',
    'Display Amount',
    'Admin Note',
  ];
  const rows = db.orders.map((o) => [
    o.id,
    o.createdAt,
    o.status,
    o.customerName,
    o.phone,
    o.email,
    o.city,
    o.address,
    o.paymentMethod,
    o.paymentRef,
    o.items.map((i) => `${i.qty}x ${i.name} (${i.variant})`).join('; '),
    o.totalQar,
    `${o.displayAmount} ${o.displayCurrency}`,
    o.adminNote,
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="merch-orders.csv"');
  res.send(csv);
});

// Product Management (Add, Edit, Delete, Upload Image)
app.post('/api/admin/products', requireAdmin, uploadProductImg.single('imageFile'), (req, res) => {
  const db = readDb();
  const { name, category, priceQar, compareAtQar, stock, availability, shipEstimate, variants, description, imageUrl, featured } = req.body;

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Product name is required.' });
  }
  const price = Number(priceQar);
  if (!Number.isFinite(price) || price <= 0) {
    return res.status(400).json({ error: 'Enter a valid price greater than 0.' });
  }

  let finalImage = '/images/tshirt-olive.jpg';
  if (req.file) {
    finalImage = `/uploads/products/${req.file.filename}`;
  } else if (imageUrl && /^(\/|https?:\/\/)/.test(String(imageUrl).trim())) {
    finalImage = String(imageUrl).trim();
  }

  const parsedVariants = typeof variants === 'string'
    ? variants.split(',').map((v) => v.trim()).filter(Boolean)
    : Array.isArray(variants) ? variants : ['Standard'];

  const product = {
    id: generateProductId(),
    name: String(name).trim().slice(0, 120),
    category: String(category || 'Apparel').trim().slice(0, 40),
    priceQar: Math.round(price),
    compareAtQar: compareAtQar && Number(compareAtQar) > price ? Math.round(Number(compareAtQar)) : null,
    stock: Math.max(0, parseInt(stock, 10) || 0),
    availability: availability === 'in_stock' ? 'in_stock' : 'preorder',
    shipEstimate: String(shipEstimate || (availability === 'in_stock' ? 'Ships in 48 hours' : 'Preorder · Ships in 10–14 days')).trim().slice(0, 80),
    variants: parsedVariants.length ? parsedVariants : ['Standard'],
    description: String(description || '').trim().slice(0, 800),
    image: finalImage,
    featured: featured === 'true' || featured === true,
    createdAt: new Date().toISOString(),
  };

  db.products.unshift(product);
  writeDb(db);
  res.status(201).json(product);
});

app.put('/api/admin/products/:id', requireAdmin, uploadProductImg.single('imageFile'), (req, res) => {
  const db = readDb();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found.' });

  const { name, category, priceQar, compareAtQar, stock, availability, shipEstimate, variants, description, imageUrl, featured } = req.body;

  if (name !== undefined && String(name).trim()) product.name = String(name).trim().slice(0, 120);
  if (category !== undefined) product.category = String(category).trim().slice(0, 40);
  if (priceQar !== undefined) {
    const price = Number(priceQar);
    if (Number.isFinite(price) && price > 0) product.priceQar = Math.round(price);
  }
  if (compareAtQar !== undefined) {
    const cmp = Number(compareAtQar);
    product.compareAtQar = cmp && cmp > product.priceQar ? Math.round(cmp) : null;
  }
  if (stock !== undefined) product.stock = Math.max(0, parseInt(stock, 10) || 0);
  if (availability !== undefined) product.availability = availability === 'in_stock' ? 'in_stock' : 'preorder';
  if (shipEstimate !== undefined) product.shipEstimate = String(shipEstimate).trim().slice(0, 80);
  if (description !== undefined) product.description = String(description).trim().slice(0, 800);
  if (featured !== undefined) product.featured = featured === 'true' || featured === true;
  if (variants !== undefined) {
    const list = typeof variants === 'string'
      ? variants.split(',').map((v) => v.trim()).filter(Boolean)
      : Array.isArray(variants) ? variants : [];
    product.variants = list.length ? list : ['Standard'];
  }
  if (req.file) {
    product.image = `/uploads/products/${req.file.filename}`;
  } else if (imageUrl && /^(\/|https?:\/\/)/.test(String(imageUrl).trim())) {
    product.image = String(imageUrl).trim();
  }

  writeDb(db);
  res.json(product);
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  const db = readDb();
  const idx = db.products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Product not found.' });
  db.products.splice(idx, 1);
  writeDb(db);
  res.json({ ok: true });
});

// Store & Payment Settings
app.get('/api/admin/settings', requireAdmin, (req, res) => {
  const db = readDb();
  const { adminPasscode, geminiApiKey, ...rest } = db.settings;
  res.json({
    ...rest,
    hasGeminiKey: Boolean(geminiApiKey && geminiApiKey.trim()),
  });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const db = readDb();
  const body = req.body || {};
  const s = db.settings;

  const textFields = [
    'brandName',
    'brandTagline',
    'announcement',
    'whatsappNumber',
    'whatsappDisplay',
    'supportEmail',
    'location',
    'preorderNote',
    'aiSystemNote',
  ];
  for (const field of textFields) {
    if (typeof body[field] === 'string') {
      s[field] = body[field].trim().slice(0, 400);
    }
  }
  if (['QAR', 'KES', 'USD'].includes(body.defaultCurrency)) {
    s.defaultCurrency = body.defaultCurrency;
  }
  if (body.deliveryFeeQar !== undefined) s.deliveryFeeQar = Math.max(0, Number(body.deliveryFeeQar) || 0);
  if (body.freeDeliveryThresholdQar !== undefined) s.freeDeliveryThresholdQar = Math.max(0, Number(body.freeDeliveryThresholdQar) || 0);

  if (body.rates) {
    s.rates = {
      QAR: 1,
      KES: Math.max(0.1, Number(body.rates.KES) || s.rates.KES),
      USD: Math.max(0.01, Number(body.rates.USD) || s.rates.USD),
    };
  }
  if (body.socials && typeof body.socials === 'object') {
    s.socials = s.socials || {};
    for (const key of ['instagram', 'tiktok', 'facebook']) {
      if (typeof body.socials[key] === 'string') {
        const val = body.socials[key].trim();
        if (!val || /^https?:\/\//i.test(val)) {
          s.socials[key] = val.slice(0, 300);
        }
      }
    }
  }
  if (body.payments) {
    if (body.payments.ooredoo) {
      s.payments.ooredoo = { ...s.payments.ooredoo, ...body.payments.ooredoo, enabled: Boolean(body.payments.ooredoo.enabled) };
    }
    if (body.payments.fawran) {
      s.payments.fawran = { ...s.payments.fawran, ...body.payments.fawran, enabled: Boolean(body.payments.fawran.enabled) };
    }
    if (body.payments.mpesa) {
      s.payments.mpesa = { ...s.payments.mpesa, ...body.payments.mpesa, enabled: Boolean(body.payments.mpesa.enabled) };
    }
  }
  if (typeof body.newAdminPasscode === 'string' && body.newAdminPasscode.trim().length >= 4) {
    s.adminPasscode = body.newAdminPasscode.trim();
  }
  if (typeof body.geminiApiKey === 'string') {
    if (body.geminiApiKey === '__CLEAR__') {
      s.geminiApiKey = '';
    } else if (body.geminiApiKey.trim().length > 5) {
      s.geminiApiKey = body.geminiApiKey.trim();
    }
  }

  writeDb(db);
  res.json(getPublicSettings(s));
});

// Error handler for Multer & API
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Image is too large (max 8MB).' : err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message || 'Upload failed.' });
  }
  next();
});

app.get('/{*splat}', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Endpoint not found.' });
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Merch store running at http://localhost:${PORT}`);
});
