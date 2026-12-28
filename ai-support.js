// Built-in zero-cost AI customer service assistant with optional free-tier Gemini API upgrade

function formatMoney(amountQar, currency, rates) {
  const rate = (rates && rates[currency]) || 1;
  const converted = Math.round(amountQar * rate);
  return `${converted.toLocaleString()} ${currency}`;
}

function findProductMatches(query, products) {
  const q = query.toLowerCase();
  const stopWords = new Set(['the', 'and', 'for', 'you', 'how', 'much', 'what', 'can', 'are', 'have', 'buy', 'get', 'with', 'this', 'that', 'does', 'any', 'do', 'is', 'in', 'of', 'to', 'a', 'an', 'me', 'my', 'your']);
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !stopWords.has(t));

  return products
    .map((p) => {
      const hay = `${p.name} ${p.category} ${p.description} ${(p.variants || []).join(' ')}`.toLowerCase();
      let score = 0;
      if (hay.includes('tee') && (q.includes('shirt') || q.includes('tshirt') || q.includes('t-shirt'))) score += 3;
      if (p.category.toLowerCase().includes('calendar') && (q.includes('calendar') || q.includes('calender') || q.includes('2027'))) score += 4;
      if (p.name.toLowerCase().includes('bracelet') && (q.includes('bracelet') || q.includes('wrist') || q.includes('band'))) score += 4;
      if (p.name.toLowerCase().includes('tote') && (q.includes('tote') || q.includes('bag'))) score += 4;
      if (p.category.toLowerCase().includes('set') && (q.includes('bundle') || q.includes('set') || q.includes('box') || q.includes('pack'))) score += 3;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 2;
      }
      return { product: p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.product);
}

function buildLocalReply({ message, currency, db }) {
  const q = String(message || '').trim().toLowerCase();
  const { settings, products, orders } = db;
  const activeCurrency = ['QAR', 'KES', 'USD'].includes(currency) ? currency : settings.defaultCurrency;
  const rates = settings.rates || { QAR: 1, KES: 35.4, USD: 0.274 };

  const whatsappUrl = `https://wa.me/${String(settings.whatsappNumber || '').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
    `Hi ${settings.brandName}, I have a question from your merch store: "${message}"`
  )}`;

  // 1. Check for Order Tracking ID (e.g. AHC-1041 or QLM-1041)
  const idMatch = q.match(/(ahc|qlm)[- ]?(\d{3,6})/i);
  if (idMatch) {
    const targetId = `${idMatch[1].toUpperCase()}-${idMatch[2]}`;
    const found = orders.find((o) => o.id.toUpperCase() === targetId);
    if (found) {
      const statusLabels = {
        pending: 'Pending Payment Verification — our team is checking your screenshot now.',
        confirmed: 'Payment Confirmed — your merch is queued for packing!',
        dispatched: 'Dispatched — your package is on the way!',
        delivered: 'Delivered — thank you for supporting our brand!',
        rejected: `Payment Not Verified — ${found.adminNote || 'please re-check your screenshot and message us on WhatsApp.'}`,
      };
      return {
        reply: `Order **${found.id}** (${found.paymentMethod.toUpperCase()} · ${formatMoney(found.totalQar, activeCurrency, rates)})\n\nStatus: **${statusLabels[found.status] || found.status}**\nItems: ${found.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}${found.adminNote ? `\nNote: ${found.adminNote}` : ''}`,
        suggestedActions: ['How do I pay?', 'WhatsApp support'],
        whatsappUrl,
        source: 'smart_local',
      };
    }
    return {
      reply: `I couldn't find an order matching **${targetId}**. Double-check the Order ID from your confirmation screen, or tap below to ask our team on WhatsApp so we can look it up manually.`,
      suggestedActions: ['Track my order', 'Talk on WhatsApp'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 2. Greetings
  if (/^(hi|hello|hey|salam|salaam|asante|habari|jambo|good morning|good afternoon|good evening)\b/.test(q) && q.length < 30) {
    return {
      reply: `Hey there! Welcome to **${settings.brandName}**. I'm your free instant merch assistant — I can help with product prices & stock, preorder dates, **Ooredoo Money / Fawran / M-Pesa** payment steps, or tracking an order. What are you looking for today?`,
      suggestedActions: ['How do I pay?', 'Check T-shirt stock', 'Preorder timeline', 'Track my order'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 3. Payment questions (Ooredoo Money, Fawran, M-Pesa, screenshot, proof)
  if (/(pay|payment|ooredoo|fawran|mpesa|m-pesa|paybill|till|screenshot|proof|transfer|money|send)/.test(q)) {
    const p = settings.payments || {};
    const parts = [`No card or gateway needed — checkout is 100% manual & verified from your screenshot:`];
    if (q.includes('ooredoo') || (!q.includes('fawran') && !q.includes('mpesa') && !q.includes('m-pesa'))) {
      if (p.ooredoo?.enabled) {
        parts.push(`• **Ooredoo Money:** Send to \`${p.ooredoo.walletNumber}\` (${p.ooredoo.accountName})`);
      }
    }
    if (q.includes('fawran') || (!q.includes('ooredoo') && !q.includes('mpesa') && !q.includes('m-pesa'))) {
      if (p.fawran?.enabled) {
        parts.push(`• **Fawran:** Alias \`${p.fawran.alias}\` or \`${p.fawran.mobileNumber}\` (${p.fawran.beneficiaryName}, ${p.fawran.bankName})`);
      }
    }
    if (q.includes('mpesa') || q.includes('m-pesa') || (!q.includes('ooredoo') && !q.includes('fawran'))) {
      if (p.mpesa?.enabled) {
        parts.push(`• **M-Pesa:** ${p.mpesa.mode === 'Paybill' ? `Paybill \`${p.mpesa.paybillNumber}\` (Account: Order ID)` : `Send Money \`${p.mpesa.sendPhone}\``} — ${p.mpesa.accountName}`);
      }
    }
    parts.push(`\nAfter sending, upload your **payment screenshot** right in checkout to submit your order. You'll also get a 1-tap button to notify us on WhatsApp.`);
    return {
      reply: parts.join('\n'),
      suggestedActions: ['Preorder timeline', 'Track my order', 'Talk on WhatsApp'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 4. Track order general query
  if (/(track|status|where is my order|my order|confirm|verified)/.test(q)) {
    return {
      reply: `You can check your order status right here! Just reply with your **Order ID** (for example: \`QLM-1041\` or \`QLM-1040\`), or click **Track Order** in the top navigation bar.`,
      suggestedActions: ['Try QLM-1041', 'Try QLM-1040', 'Talk on WhatsApp'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 5. Bulk / corporate / custom branding
  if (/(bulk|custom|wholesale|company|corporate|logo|brand|discount|event)/.test(q)) {
    return {
      reply: `Yes — we do **custom-branded bulk runs** for teams, events, and communities (t-shirts, calendars, bracelets, totes, and gift boxes). Tell us your approximate quantity and target date on WhatsApp and we'll reply with custom pricing & mockup options.`,
      suggestedActions: ['Talk on WhatsApp', 'Preorder timeline', 'Show all products'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 6. Delivery / shipping / preorder timeline
  if (/(ship|deliver|shipping|delivery|preorder|pre-order|when|long|days|fee|free|pickup)/.test(q)) {
    const feeLine = settings.deliveryFeeQar > 0
      ? `${formatMoney(settings.deliveryFeeQar, activeCurrency, rates)}${settings.freeDeliveryThresholdQar > 0 ? ` (free over ${formatMoney(settings.freeDeliveryThresholdQar, activeCurrency, rates)})` : ''}`
      : 'To be confirmed & coordinated directly after your order is placed.';
    return {
      reply: `${settings.preorderNote}\n\n• **Delivery:** ${feeLine}\n• **Verification time:** Screenshots are typically confirmed within 1–3 hours during business hours.\n• Need pickup in ${settings.location}? Message us on WhatsApp after ordering!`,
      suggestedActions: ['How do I pay?', 'Check T-shirt stock', 'Talk on WhatsApp'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 7. Sizing / quality
  if (/(size|sizing|fit|xs|xl|2xl|cotton|fabric|wash|material|wrist)/.test(q)) {
    return {
      reply: `Our apparel sizes run true-to-size with a **relaxed heavyweight fit (240gsm cotton)** — sizes XS to 2XL. If you prefer an oversized look, size up by one. Our woven bracelets use adjustable brass slider clasps fitting wrists from **15cm to 22cm**.`,
      suggestedActions: ['Check T-shirt stock', 'Show bracelets', 'Talk on WhatsApp'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 8. Returns / refunds / exchanges
  if (/(return|refund|exchange|wrong size|cancel)/.test(q)) {
    return {
      reply: `Because preorder drops are made in curated batches, **unworn items** can be exchanged for another size within **7 days of delivery** (subject to stock). If you need to edit or cancel a pending order before we dispatch, ping us on WhatsApp with your Order ID right away.`,
      suggestedActions: ['Track my order', 'Talk on WhatsApp'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 9. Catalog / product list / specific product matches
  const matches = findProductMatches(q, products);
  if (matches.length > 0 && !/(all|list|catalog|what do you sell|menu|everything)/.test(q)) {
    const lines = matches.slice(0, 3).map((p) => {
      const stockLabel = p.stock <= 0 ? 'Sold Out' : p.availability === 'preorder' ? `Preorder (${p.stock} slots · ${p.shipEstimate})` : `In Stock (${p.stock} left)`;
      return `• **${p.name}** — ${formatMoney(p.priceQar, activeCurrency, rates)}\n  ${stockLabel} · Options: ${(p.variants || []).slice(0, 4).join(', ')}`;
    });
    return {
      reply: `Here's what I found in our current drop:\n\n${lines.join('\n\n')}\n\nClick any item in the shop to pick your variant and pay via Ooredoo Money, Fawran, or M-Pesa!`,
      suggestedActions: ['How do I pay?', 'Preorder timeline', 'Talk on WhatsApp'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  if (/(all|list|catalog|what do you sell|products|merch|stock|price|cost|menu|shop|everything)/.test(q)) {
    const lines = products.map((p) => {
      const badge = p.stock <= 0 ? 'Sold Out' : p.availability === 'preorder' ? 'Preorder' : 'In Stock';
      return `• **${p.name}** — ${formatMoney(p.priceQar, activeCurrency, rates)} (${badge}, ${p.stock} left)`;
    });
    return {
      reply: `Here's our live **${settings.brandName}** catalog (${products.length} items):\n\n${lines.join('\n')}\n\nAsk about any specific item or tap **How do I pay?** for mobile money steps.`,
      suggestedActions: ['How do I pay?', 'Preorder timeline', 'Bulk custom orders'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // 10. WhatsApp / human agent
  if (/(whatsapp|human|agent|person|call|contact|number|support)/.test(q)) {
    return {
      reply: `You can reach our team directly on WhatsApp at **${settings.whatsappDisplay || settings.whatsappNumber}** or email **${settings.supportEmail}**. Tap the button below to jump straight into chat!`,
      suggestedActions: ['How do I pay?', 'Track my order'],
      whatsappUrl,
      source: 'smart_local',
    };
  }

  // Fallback
  return {
    reply: `I can help with:\n• **Pieces & pricing** (tees, 2027 calendar, bracelets, totes, sets)\n• **Preorder timelines & sizing**\n• **Checkout & payment instructions**\n• **Order tracking** (paste an ID like \`QLM-1041\`)\n\nOr tap below to speak directly with us on WhatsApp.`,
    suggestedActions: ['Show all products', 'How do I pay?', 'Track my order', 'Talk on WhatsApp'],
    whatsappUrl,
    source: 'smart_local',
  };
}

async function generateSupportReply({ message, history, currency, db }) {
  const apiKey = (db.settings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  const whatsappUrl = `https://wa.me/${String(db.settings.whatsappNumber || '').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
    `Hi ${db.settings.brandName}, I'd like help with: ${message}`
  )}`;

  if (!apiKey) {
    return buildLocalReply({ message, currency, db });
  }

  try {
    const activeCurrency = ['QAR', 'KES', 'USD'].includes(currency) ? currency : db.settings.defaultCurrency;
    const catalogSummary = db.products
      .map((p) => `- ${p.name} (${p.category}): ${formatMoney(p.priceQar, activeCurrency, db.settings.rates)}, stock: ${p.stock}, status: ${p.availability}, ship: ${p.shipEstimate}, variants: ${(p.variants || []).join('/')}`)
      .join('\n');

    const p = db.settings.payments;
    const systemPrompt = [
      `You are the concise, warm AI customer support assistant for "${db.settings.brandName}" (${db.settings.location}).`,
      db.settings.aiSystemNote || '',
      `Currency shown to customer: ${activeCurrency}.`,
      `Catalog:\n${catalogSummary}`,
      `Delivery: ${db.settings.deliveryFeeQar > 0 ? `${db.settings.deliveryFeeQar} QAR` : 'Delivery details and fee coordinated directly after order confirmation.'} ${db.settings.preorderNote}`,
      `Manual Payment Methods (no gateway integration, customer uploads payment screenshot at checkout):`,
      p.ooredoo?.enabled ? `- Ooredoo Money: ${p.ooredoo.walletNumber} (${p.ooredoo.accountName})` : '',
      p.fawran?.enabled ? `- Fawran: Alias ${p.fawran.alias} / ${p.fawran.mobileNumber} (${p.fawran.beneficiaryName}, ${p.fawran.bankName})` : '',
      p.mpesa?.enabled ? `- M-Pesa: ${p.mpesa.mode} ${p.mpesa.mode === 'Paybill' ? p.mpesa.paybillNumber : p.mpesa.sendPhone} (${p.mpesa.accountName})` : '',
      `WhatsApp support: ${db.settings.whatsappDisplay}. Keep replies under 4 short paragraphs/bullets. If user asks to track an Order ID, tell them to use the Track Order tab or note you'll check it.`,
    ].filter(Boolean).join('\n\n');

    // Check if the message directly asks for an order ID first so live order status is always exact!
    if (/(ahc|qlm)[- ]?\d{3,6}/i.test(message)) {
      return buildLocalReply({ message, currency, db });
    }

    const contents = [
      ...(Array.isArray(history) ? history.slice(-6) : []).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.text || '').slice(0, 600) }],
      })),
      { role: 'user', parts: [{ text: String(message).slice(0, 800) }] },
    ];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.4, maxOutputTokens: 320 },
        }),
      }
    );

    if (!res.ok) {
      return buildLocalReply({ message, currency, db });
    }
    const json = await res.json();
    const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!reply) {
      return buildLocalReply({ message, currency, db });
    }
    return {
      reply: reply.trim(),
      suggestedActions: ['How do I pay?', 'Track my order', 'Talk on WhatsApp'],
      whatsappUrl,
      source: 'gemini_live',
    };
  } catch (err) {
    return buildLocalReply({ message, currency, db });
  }
}

module.exports = { generateSupportReply };
