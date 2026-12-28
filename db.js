const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

const DEFAULT_DATA = {
  settings: {
    brandName: 'Ahadi Collections',
    brandTagline: 'Considered garments, stationery, and everyday pieces — crafted in limited runs.',
    announcement: 'Drop 01 · Preorders Now Open',
    whatsappNumber: '97433879935',
    whatsappDisplay: '+974 3387 9935',
    supportEmail: 'hello@ahadicollections.example',
    location: 'Doha, Qatar',
    socials: {
      instagram: 'https://instagram.com/ahadicollections',
      tiktok: 'https://tiktok.com/@ahadicollections',
      facebook: 'https://facebook.com/ahadicollections',
    },
    defaultCurrency: 'QAR',
    rates: {
      QAR: 1,
      KES: 35.4,
      USD: 0.274,
    },
    deliveryFeeQar: 0,
    freeDeliveryThresholdQar: 0,
    preorderNote: 'Preorder batches ship within 10–14 business days after confirmation. In-stock items ship within 48 hours. Delivery arrangements are coordinated directly after your order is confirmed.',
    payments: {
      ooredoo: {
        enabled: true,
        label: 'Ooredoo Money',
        walletNumber: '+974 3387 9935',
        accountName: 'Ahadi Collections',
        instructions: 'Open the Ooredoo Money app → Send Money → Local Transfer → enter the wallet number above. Include your name in the note, complete the transfer, and upload the confirmation screenshot below.',
      },
      fawran: {
        enabled: true,
        label: 'Fawran',
        alias: 'AHADICOLLECTIONS',
        aliasType: 'Mobile / Alias',
        mobileNumber: '+974 3387 9935',
        bankName: 'QNB (Qatar National Bank)',
        beneficiaryName: 'Ahadi Collections',
        instructions: 'Open your Qatar bank app → Fawran Instant Transfer → choose Alias or Mobile Number → verify the beneficiary name matches before confirming. Save the receipt screenshot and attach it below.',
      },
      mpesa: {
        enabled: true,
        label: 'M-Pesa',
        mode: 'Paybill',
        paybillNumber: '400200',
        accountReference: 'Your Name / Order ID',
        sendPhone: '+254 700 123 456',
        accountName: 'Ahadi Collections',
        instructions: 'Go to M-Pesa → Lipa na M-Pesa → Paybill → enter the Paybill number and your name/Order ID as the Account Number (or Send Money to the phone number listed). Paste the M-Pesa code or upload a screenshot of the confirmation SMS below.',
      },
    },
    adminPasscode: 'admin123',
    geminiApiKey: '',
    aiSystemNote: 'Refined, warm, concise brand concierge for Ahadi Collections. Do not mention delivery fees as fixed — delivery is coordinated after order confirmation.',
  },
  products: [
    {
      id: 'prod-tee-forest',
      name: 'Signature Heavyweight Tee — Forest',
      category: 'Apparel',
      priceQar: 115,
      compareAtQar: 135,
      stock: 42,
      availability: 'in_stock',
      shipEstimate: 'Ships in 48 hours',
      variants: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      description: '240gsm combed organic cotton crewneck in deep botanical forest green. Finished with a subtle tonal woven chest patch, reinforced collar rib, and a relaxed boxy silhouette built to hold its shape wash after wash.',
      image: '/images/tshirt-olive.jpg',
      featured: true,
      createdAt: '2026-12-10T09:00:00.000Z',
    },
    {
      id: 'prod-tee-cream',
      name: 'Botanical Embroidered Tee — Cream',
      category: 'Apparel',
      priceQar: 120,
      compareAtQar: null,
      stock: 60,
      availability: 'preorder',
      shipEstimate: 'Preorder · Ships Jan 10, 2027',
      variants: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      description: 'Warm alabaster ivory heavyweight cotton tee featuring delicate tonal sage leaf embroidery at the left chest. Pre-shrunk, breathable, and styled effortlessly for everyday wear or gifting.',
      image: '/images/tshirt-cream.jpg',
      featured: true,
      createdAt: '2026-12-11T09:00:00.000Z',
    },
    {
      id: 'prod-calendar-2027',
      name: '2027 Oak-Base Desk Calendar',
      category: 'Calendars',
      priceQar: 75,
      compareAtQar: 90,
      stock: 35,
      availability: 'preorder',
      shipEstimate: 'Preorder · Ships Jan 4, 2027',
      variants: ['Desk A5 (Oak Stand)'],
      description: 'Twelve illustrated monthly cards printed on thick 350gsm matte cotton paper, paired with a handcrafted solid oak block stand. Clean Sunday-start layout with generous margin room for daily planning.',
      image: '/images/calendar-2027.jpg',
      featured: true,
      createdAt: '2026-12-12T09:00:00.000Z',
    },
    {
      id: 'prod-bracelets-trio',
      name: 'Woven Cord Bracelet Trio',
      category: 'Accessories',
      priceQar: 65,
      compareAtQar: null,
      stock: 80,
      availability: 'in_stock',
      shipEstimate: 'Ships in 48 hours',
      variants: ['Trio Set (3 pcs)', 'Forest Only', 'Terracotta Only', 'Sand Only'],
      description: 'Hand-braided durable cotton cord bracelets in deep forest, terracotta ochre, and warm sand. Equipped with brushed matte brass adjustable slider clasps that fit wrists from 15cm to 22cm.',
      image: '/images/bracelets.jpg',
      featured: true,
      createdAt: '2026-12-13T09:00:00.000Z',
    },
    {
      id: 'prod-tote-canvas',
      name: 'Emblem Heavy Canvas Tote',
      category: 'Accessories',
      priceQar: 55,
      compareAtQar: null,
      stock: 50,
      availability: 'in_stock',
      shipEstimate: 'Ships in 48 hours',
      variants: ['Natural Ecru (16L)'],
      description: 'Structured 14oz unbleached cotton canvas tote stamped with our geometric pine-green emblem. Long reinforced handles for shoulder carry, spacious interior fits a 16" laptop, books, and daily essentials.',
      image: '/images/tote-canvas.jpg',
      featured: false,
      createdAt: '2026-12-14T09:00:00.000Z',
    },
    {
      id: 'prod-bundle-drop01',
      name: 'Drop 01 Complete Collector Set',
      category: 'Sets',
      priceQar: 310,
      compareAtQar: 365,
      stock: 20,
      availability: 'preorder',
      shipEstimate: 'Preorder · Ships Jan 10, 2027',
      variants: ['Tee Size S', 'Tee Size M', 'Tee Size L', 'Tee Size XL'],
      description: 'The full branded experience in one gift-ready box: Forest Heavyweight Tee, 2027 Oak-Base Desk Calendar, Woven Cord Bracelet Trio, and Emblem Canvas Tote — save 55 QAR compared to buying individually.',
      image: '/images/hero-merch.jpg',
      featured: true,
      createdAt: '2026-12-15T09:00:00.000Z',
    },
  ],
  orders: [
    {
      id: 'QLM-1041',
      customerName: 'Amina Hassan',
      phone: '+974 5512 8834',
      email: 'amina.h@example.com',
      city: 'Doha — West Bay',
      address: 'Al Funduq St, Tower 4, Apt 12B',
      notes: 'Please wrap the calendar as a gift if possible.',
      items: [
        {
          productId: 'prod-tee-forest',
          name: 'Signature Heavyweight Tee — Forest',
          variant: 'M',
          qty: 1,
          priceQar: 115,
          availability: 'in_stock',
          image: '/images/tshirt-olive.jpg',
        },
        {
          productId: 'prod-calendar-2027',
          name: '2027 Oak-Base Desk Calendar',
          variant: 'Desk A5 (Oak Stand)',
          qty: 2,
          priceQar: 75,
          availability: 'preorder',
          image: '/images/calendar-2027.jpg',
        },
      ],
      subtotalQar: 265,
      deliveryFeeQar: 0,
      totalQar: 265,
      displayCurrency: 'QAR',
      displayAmount: 265,
      paymentMethod: 'fawran',
      paymentRef: 'FWR-8849201',
      proofFilename: null,
      proofOriginalName: 'sample-fawran-receipt.png',
      isDemoOrder: true,
      status: 'pending',
      adminNote: '',
      createdAt: '2026-12-21T16:40:00.000Z',
      updatedAt: '2026-12-21T16:40:00.000Z',
    },
    {
      id: 'QLM-1040',
      customerName: 'David Mwangi',
      phone: '+254 712 440 918',
      email: 'david.m@example.com',
      city: 'Nairobi — Kilimani',
      address: 'Argwings Kodhek Rd, Court 7',
      notes: 'Confirming M-Pesa message attached.',
      items: [
        {
          productId: 'prod-bracelets-trio',
          name: 'Woven Cord Bracelet Trio',
          variant: 'Trio Set (3 pcs)',
          qty: 2,
          priceQar: 65,
          availability: 'in_stock',
          image: '/images/bracelets.jpg',
        },
      ],
      subtotalQar: 130,
      deliveryFeeQar: 20,
      totalQar: 150,
      displayCurrency: 'KES',
      displayAmount: 5310,
      paymentMethod: 'mpesa',
      paymentRef: 'ULK94MP72Q',
      proofFilename: null,
      proofOriginalName: 'mpesa-confirmation.jpg',
      isDemoOrder: true,
      status: 'confirmed',
      adminNote: 'M-Pesa receipt verified. Packing for dispatch.',
      createdAt: '2026-12-20T11:15:00.000Z',
      updatedAt: '2026-12-20T13:02:00.000Z',
    },
  ],
};

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    writeDb(DEFAULT_DATA);
  }
}

function readDb() {
  ensureDb();
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  return JSON.parse(raw);
}

function writeDb(data) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = DB_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function generateOrderId(existingOrders) {
  const existingIds = new Set(existingOrders.map((o) => o.id));
  for (let i = 0; i < 20; i++) {
    const num = 1042 + Math.floor(Math.random() * 8900);
    const id = `AHC-${num}`;
    if (!existingIds.has(id)) return id;
  }
  return `AHC-${Date.now().toString().slice(-5)}`;
}

function generateProductId() {
  return `prod-${crypto.randomBytes(4).toString('hex')}`;
}

function safeComparePasscode(input, actual) {
  const a = Buffer.from(String(input || ''), 'utf8');
  const b = Buffer.from(String(actual || ''), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getPublicSettings(settings) {
  const { adminPasscode, geminiApiKey, ...safe } = settings;
  return {
    ...safe,
    aiMode: geminiApiKey && geminiApiKey.trim() ? 'gemini_live' : 'smart_local',
  };
}

module.exports = {
  readDb,
  writeDb,
  generateOrderId,
  generateProductId,
  safeComparePasscode,
  getPublicSettings,
};
