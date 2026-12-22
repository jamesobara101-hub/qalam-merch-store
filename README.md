# Branded Merch & Preorder Store

Full-stack Node.js + Express storefront for selling branded merch (t-shirts, 2027 desk calendars, woven bracelets, totes, and collector sets) with:

- **In Stock & Preorder** badges, variant/size selection, and multi-currency display (`QAR` / `KES` / `USD`).
- **Manual mobile money checkout** (**Ooredoo Money**, **Fawran**, and **M-Pesa**) with **payment screenshot proof upload** stored privately outside `public/`.
- **WhatsApp connection** across product inquiries, order confirmation, floating chat, and admin-to-customer messages.
- **Free built-in AI customer support assistant** grounded in live catalog stock, prices, payment instructions, and Order ID tracking (with optional free-tier Gemini API key upgrade inside Admin Settings).
- **Protected Admin Backend** (`admin123` default demo passcode — change inside **Admin → Settings** before sharing publicly):
  - Orders & screenshot proof verification (Confirm / Dispatch / Deliver / Reject with automatic restock / CSV export)
  - Product management (Add / Edit / Remove items with photo upload)
  - Brand, WhatsApp, Payment details, exchange rates, passcode, and AI settings

## Deploy to get a shareable HTTPS link

### Option A: Render (Free)
1. Push this folder to a GitHub repository.
2. Go to [render.com](https://render.com) → **New** → **Web Service** (or **Blueprint** to auto-read `render.yaml`).
3. Connect the repo → Build Command: `npm install` → Start Command: `npm start`.
4. Copy the live `https://...onrender.com` URL and share it.

### Option B: Railway
1. Push this folder to a GitHub repository.
2. Go to [railway.com](https://railway.com) → **New Project** → **Deploy from GitHub repo**.
3. Generate a public domain under **Settings → Networking**.

> **Note:** Runtime data (`data/store.json`) and uploaded proof screenshots (`uploads/proofs/`) are stored on local disk. Before taking real customer orders, attach a persistent disk/volume on your host (or connect a database/cloud storage bucket) so orders aren't reset on redeploys.

## Run locally
```bash
npm install
npm start
```
