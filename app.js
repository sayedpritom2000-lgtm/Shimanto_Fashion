/**
 * Simanto Fashion V3 — Storefront, Auth (Google + Email), Strict Admin CMS & Auto-Email Orders
 * STRICT ADMIN POLICY: Only sayedjasimuddin.gmc@gmail.com has Admin customization privileges.
 */

(function () {
  const ADMIN_EMAIL = (window.SIMANTO_ADMIN_EMAIL || 'sayedjasimuddin.gmc@gmail.com').toLowerCase();
  const STORAGE_STORE_KEY = 'sf_v3_store_config';
  const STORAGE_TOKEN_KEY = 'sf_v3_auth_token';
  const STORAGE_USER_KEY = 'sf_v3_auth_user';
  const STORAGE_USERS_KEY = 'sf_v3_local_users';
  const STORAGE_ORDERS_KEY = 'sf_v3_local_orders';
  const STORAGE_BAG_KEY = 'sf_v3_cart_bag';

  const DEFAULT_DATA = JSON.parse(JSON.stringify(window.SIMANTO_DATA));
  let DATA = JSON.parse(JSON.stringify(window.SIMANTO_DATA));

  let activeCategory = 'all';
  let searchQuery = '';
  let heroIndex = 0;
  let relatedPage = 0;
  let bag = JSON.parse(localStorage.getItem(STORAGE_BAG_KEY) || '[]');
  let modalDress = null;
  let modalSize = 'Unstitched';

  let currentUser = null;
  let authToken = localStorage.getItem(STORAGE_TOKEN_KEY) || '';
  let editingDressId = null;
  let uploadedImageData = '';

  function isAdmin() {
    return Boolean(currentUser && String(currentUser.email || '').toLowerCase() === ADMIN_EMAIL);
  }

  function formatBDT(amount) {
    const n = Number(amount || 0);
    return '৳ ' + n.toLocaleString('en-IN');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('is-visible'), 4000);
  }

  function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }

  /* ========================================================================
     1. LOAD LIVE STORE CONFIG (Node Server -> LocalStorage -> Default)
     ======================================================================== */
  async function loadStoreConfig() {
    // Try backend /api/store first
    try {
      const res = await fetch('/api/store');
      if (res.ok) {
        const json = await res.json();
        if (json.hasCustomConfig && json.config && json.config.store && Array.isArray(json.config.dresses)) {
          DATA = json.config;
          if (!DATA.store.googleClientId && DEFAULT_DATA.store.googleClientId) {
            DATA.store.googleClientId = DEFAULT_DATA.store.googleClientId;
          }
          localStorage.setItem(STORAGE_STORE_KEY, JSON.stringify(DATA));
          return;
        }
        // Server has no custom config yet — use fresh defaults from data.js instead of stale cache
        localStorage.removeItem(STORAGE_STORE_KEY);
        return;
      }
    } catch {
      // Running on static host (e.g., Netlify) — fall back to localStorage
    }

    const cached = localStorage.getItem(STORAGE_STORE_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed.store && Array.isArray(parsed.dresses)) {
          DATA = parsed;
          if (!DATA.store.googleClientId && DEFAULT_DATA.store.googleClientId) {
            DATA.store.googleClientId = DEFAULT_DATA.store.googleClientId;
          }
        }
      } catch {}
    }
  }

  async function persistStoreConfig() {
    if (!isAdmin()) {
      showToast('Only Admin (sayedjasimuddin.gmc@gmail.com) can save changes.');
      return false;
    }
    localStorage.setItem(STORAGE_STORE_KEY, JSON.stringify(DATA));
    try {
      const res = await fetch('/api/admin/store', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(DATA)
      });
      if (res.ok) return true;
    } catch {
      // Static mode saved in localStorage
    }
    return true;
  }

  /* ========================================================================
     2. APPLY STORE TEXT & SETTINGS TO DOM
     ======================================================================== */
  function applyStoreBranding() {
    const s = DATA.store;
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined) el.textContent = val;
    };

    setText('announcementText', s.announcement);
    setText('brandNameNav', s.name);
    setText('brandSubNav', s.subtitle);
    setText('brandNameShowroom', s.name);
    setText('brandNameFooter', s.name);
    setText('heroBanglaQuote', s.banglaTagline);
    setText('heroShowroomAddr', s.address);
    setText('showroomAddrText', s.address);
    setText('footerAddrText', s.address);
    setText('navCallText', `Call: ${s.phoneDisplay}`);
    setText('showroomPhoneLink', `+88 ${s.phoneDisplay}`);
    setText('footerPhoneLink', s.phoneDisplay);
    setText('showroomEmailLink', s.orderEmail);
    setText('footerEmailText', s.orderEmail);
    setText('orderAdminEmailLabel', s.orderEmail);

    const phoneLinks = ['navCallLink', 'showroomPhoneLink', 'footerPhoneLink'];
    phoneLinks.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.href = `tel:${s.phoneHref}`;
    });

    const emailEl = document.getElementById('showroomEmailLink');
    if (emailEl) emailEl.href = `mailto:${s.orderEmail}`;

    // Keep all WhatsApp links & tooltips synced with Admin Hotline / WhatsApp number
    const waDigits = String(s.whatsapp || s.phoneHref || s.phoneDisplay || '').replace(/\D/g, '');
    const waNumber = waDigits.startsWith('88') ? waDigits : (waDigits.length === 10 && waDigits.startsWith('1') ? '880' + waDigits : '88' + waDigits);
    const showroomWaBtn = document.getElementById('showroomWaBtn');
    if (showroomWaBtn && waNumber) {
      showroomWaBtn.href = `https://wa.me/${waNumber}?text=${encodeURIComponent(`Hello ${s.name || 'Simanto Fashion'}, I would like to place an order.`)}`;
    }
    const floatingWaBtn = document.getElementById('floatingWaBtn');
    if (floatingWaBtn && waNumber) {
      floatingWaBtn.href = `https://wa.me/${waNumber}?text=${encodeURIComponent(`Hello ${s.name || 'Simanto Fashion'}, I would like to order a dress.`)}`;
      floatingWaBtn.title = `WhatsApp: ${s.phoneDisplay || waNumber}`;
      floatingWaBtn.setAttribute('aria-label', `WhatsApp ${s.name || 'Simanto Fashion'}`);
    }
    const heroWaBtn = document.getElementById('heroWaBtn');
    if (heroWaBtn && waNumber) {
      const currentDress = DATA.dresses[heroIndex];
      heroWaBtn.href = currentDress
        ? `https://wa.me/${waNumber}?text=${encodeURIComponent(`Hello ${s.name}! I want to order ${currentDress.code} (${currentDress.name}) — ${formatBDT(currentDress.price)}.`)}`
        : `https://wa.me/${waNumber}`;
    }
    const showroomFbBtn = document.getElementById('showroomFbBtn');
    if (showroomFbBtn && s.facebook) showroomFbBtn.href = s.facebook;
    const floatingFbBtn = document.getElementById('floatingFbBtn');
    if (floatingFbBtn && s.facebook) {
      floatingFbBtn.href = s.facebook;
      floatingFbBtn.setAttribute('aria-label', `${s.name || 'Simanto Fashion'} Facebook Page`);
    }

    const mobCallLink = document.getElementById('mobCallLink');
    if (mobCallLink && s.phoneHref) mobCallLink.href = `tel:${s.phoneHref}`;
    const mobWaLink = document.getElementById('mobWaLink');
    if (mobWaLink && waNumber) {
      mobWaLink.href = `https://wa.me/${waNumber}?text=${encodeURIComponent(`Hello ${s.name || 'Simanto Fashion'}, I would like to place an order.`)}`;
    }

    // Update Delivery Zone dropdown fees dynamically (Inside Dhaka 80, Outside Dhaka 150)
    const inDhakaFee = Number(s.deliveryInsideDhaka ?? 80);
    const outDhakaFee = Number(s.deliveryOutsideDhaka ?? 150);
    const zoneSel = document.getElementById('orderZone');
    if (zoneSel) {
      const prevZone = zoneSel.value;
      zoneSel.innerHTML = `
        <option value="Inside Dhaka Home Delivery" data-fee="${inDhakaFee}">Inside Dhaka (ঢাকার ভেতরে) — ${formatBDT(inDhakaFee)}</option>
        <option value="Outside Dhaka Courier Delivery" data-fee="${outDhakaFee}">Outside Dhaka (ঢাকার বাইরে) — ${formatBDT(outDhakaFee)}</option>
        <option value="Showroom Pickup — Uttara (Free)" data-fee="0">Showroom Pickup — Uttara Showroom (Free)</option>
      `;
      if (prevZone && Array.from(zoneSel.options).some(o => o.value === prevZone)) {
        zoneSel.value = prevZone;
      }
    }
    const bagDelivNote = document.getElementById('bagDeliveryNote');
    if (bagDelivNote) {
      bagDelivNote.textContent = `Delivery Charge: Inside Dhaka (ঢাকার ভেতরে) ${formatBDT(inDhakaFee)} • Outside Dhaka (ঢাকার বাইরে) ${formatBDT(outDhakaFee)}`;
    }

    // Update Order Form Dress Select
    const dressSel = document.getElementById('orderDress');
    if (dressSel) {
      const prev = dressSel.value;
      dressSel.innerHTML = '';
      DATA.dresses.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = `${d.code} — ${d.name} (${formatBDT(d.price)})`;
        dressSel.appendChild(opt);
      });
      if (prev && DATA.dresses.some(d => d.id === prev)) dressSel.value = prev;
    }

    // Update "All Designs (N)" count
    const allTab = document.querySelector('.filter-tab[data-cat="all"]');
    if (allTab) allTab.textContent = `All Dresses (${DATA.dresses.length})`;
  }

  /* ========================================================================
     3. HERO SPOTLIGHT & RELATED SWITCHER
     ======================================================================== */
  function renderHeroSpotlight(idx) {
    if (!DATA.dresses.length) return;
    heroIndex = ((idx % DATA.dresses.length) + DATA.dresses.length) % DATA.dresses.length;
    const d = DATA.dresses[heroIndex];

    const titleEl = document.getElementById('heroTitle');
    const metaEl = document.getElementById('heroMeta');
    const descEl = document.getElementById('heroDesc');
    const chipsEl = document.getElementById('heroChips');
    const priceRow = document.getElementById('heroPriceRow');
    const imgEl = document.getElementById('heroRightImg');
    const capEl = document.getElementById('heroPhotoCaption');
    const waBtn = document.getElementById('heroWaBtn');

    if (titleEl) titleEl.innerHTML = `${d.heroEyebrow || 'The Signature Edit'}<br>${d.name}`;
    if (metaEl) metaEl.textContent = `Design: ${d.code} • ${d.fabric}`;
    if (descEl) descEl.textContent = d.description;
    if (chipsEl) {
      const hi = Array.isArray(d.highlights) && d.highlights.length ? d.highlights : ['Pure Premium Fabric', '3-Piece Complete Set', 'Unstitched & Tailored Sizes'];
      chipsEl.innerHTML = hi.map(h => `<span class="hero-chip">✓ ${h}</span>`).join('');
    }
    if (priceRow) {
      const oldHtml = d.oldPrice && Number(d.oldPrice) > Number(d.price) ? `<span class="hero-price-old">${formatBDT(d.oldPrice)}</span>` : '';
      priceRow.innerHTML = `
        <span class="hero-price-now">${formatBDT(d.price)}</span>
        ${oldHtml}
        <span class="hero-stock-chip">${d.status || 'In Stock'}</span>
      `;
    }
    if (imgEl) {
      imgEl.style.opacity = '0.35';
      setTimeout(() => {
        imgEl.src = d.image;
        imgEl.alt = d.name;
        imgEl.style.opacity = '1';
      }, 130);
    }
    if (capEl) capEl.textContent = d.caption || `${d.code} • ${d.shortColor || d.color}`;
    if (waBtn) {
      waBtn.href = `https://wa.me/${DATA.store.whatsapp}?text=${encodeURIComponent(
        `Hello ${DATA.store.name}! I want to order ${d.code} (${d.name}) — ${formatBDT(d.price)}.`
      )}`;
    }
    renderRelatedStrip();
  }

  function renderRelatedStrip() {
    const cardsWrap = document.getElementById('relatedCards');
    const dotsWrap = document.getElementById('relatedDots');
    if (!cardsWrap) return;

    const others = DATA.dresses.filter((_, i) => i !== heroIndex);
    if (!others.length) {
      cardsWrap.innerHTML = '';
      return;
    }
    const perPage = Math.min(3, others.length);
    const totalPages = Math.ceil(others.length / perPage);
    relatedPage = relatedPage % totalPages;
    const slice = [];
    for (let k = 0; k < perPage; k++) {
      slice.push(others[(relatedPage * perPage + k) % others.length]);
    }

    cardsWrap.innerHTML = slice
      .map(d => {
        const realIdx = DATA.dresses.findIndex(x => x.id === d.id);
        return `
          <button type="button" class="related-card" data-hero-pick="${realIdx}">
            <img src="${d.image}" alt="${d.name}">
            <div>
              <strong>${d.code} • ${formatBDT(d.price)}</strong>
              <span>${d.shortColor || d.color}</span>
            </div>
          </button>
        `;
      })
      .join('');

    if (dotsWrap) {
      dotsWrap.innerHTML = Array.from({ length: totalPages })
        .map((_, p) => `<button type="button" class="related-dot ${p === relatedPage ? 'is-active' : ''}" data-rel-page="${p}" aria-label="Page ${p + 1}"></button>`)
        .join('');
    }
  }

  /* ========================================================================
     4. DRESS COLLECTION GRID (NO COMING SOON BADGES — BRIGHT & ORDER READY)
     ======================================================================== */
  function statusBadgeClass(status) {
    const s = String(status || 'In Stock').toLowerCase();
    if (s.includes('sold')) return 'status-tag--soldout';
    if (s.includes('limit')) return 'status-tag--limited';
    return 'status-tag--instock';
  }

  function renderDresses() {
    const grid = document.getElementById('dressGrid');
    if (!grid) return;

    const q = searchQuery.trim().toLowerCase();
    const list = DATA.dresses.filter(d => {
      const matchCat = activeCategory === 'all' || d.category === activeCategory;
      const matchQ =
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        String(d.color || '').toLowerCase().includes(q) ||
        String(d.fabric || '').toLowerCase().includes(q);
      return matchCat && matchQ;
    });

    if (list.length === 0) {
      grid.innerHTML = `<p style="grid-column:1/-1; text-align:center; padding:44px; color:var(--ink-600);">No dresses matched "${searchQuery}".</p>`;
      return;
    }

    const adminEditAllowed = isAdmin();

    grid.innerHTML = list
      .map(d => {
        const oldHtml = d.oldPrice && Number(d.oldPrice) > Number(d.price) ? `<span class="price-old">${formatBDT(d.oldPrice)}</span>` : '';
        const editBtn = adminEditAllowed
          ? `<button type="button" class="admin-card-edit-btn" data-admin-edit="${d.id}">✎ Edit</button>`
          : '';
        return `
          <article class="dress-card">
            <div class="dress-card__media" data-quickview="${d.id}">
              <img src="${d.image}" alt="${d.name}" loading="lazy">
              ${editBtn}
              <span class="dress-card__code">${d.code}</span>
              <span class="dress-card__quickview">View Details &amp; Size</span>
            </div>
            <div class="dress-card__body">
              <span class="dress-card__cat">${d.categoryLabel || 'Boutique Collection'}</span>
              <h3 class="dress-card__name">${d.name}</h3>
              <p class="dress-card__fabric">${d.fabric}</p>
              <div class="dress-card__status-row">
                <span class="status-tag ${statusBadgeClass(d.status)}">${d.status || 'In Stock'}</span>
                <div class="price-block">
                  ${oldHtml}
                  <span class="price-current">${formatBDT(d.price)}</span>
                </div>
              </div>
              <div class="dress-card__actions">
                <button type="button" class="card-btn card-btn--bag" data-add-bag="${d.id}">+ Add to Cart</button>
                <button type="button" class="card-btn card-btn--order" data-order-now="${d.id}">Order Now</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  /* ========================================================================
     5. SHOPPING CART / BAG MANAGEMENT (WITH LIVE BDT SUBTOTAL)
     ======================================================================== */
  function saveBag() {
    localStorage.setItem(STORAGE_BAG_KEY, JSON.stringify(bag));
    updateBagUI();
  }

  function addToBag(dressId, size = 'Unstitched', qty = 1, openDrawer = false) {
    const d = DATA.dresses.find(x => x.id === dressId);
    if (!d) return;
    const existing = bag.find(item => item.id === d.id && item.size === size);
    if (existing) existing.qty += qty;
    else bag.push({ id: d.id, code: d.code, name: d.name, price: Number(d.price || 0), image: d.image, size, qty });
    saveBag();
    showToast(`${d.code} (${size}) added to Cart`);
    if (openDrawer) openBagDrawer();
  }

  function removeFromBag(idx) {
    bag.splice(idx, 1);
    saveBag();
  }

  function changeBagQty(idx, delta) {
    if (!bag[idx]) return;
    bag[idx].qty += delta;
    if (bag[idx].qty <= 0) bag.splice(idx, 1);
    saveBag();
  }

  function getBagSubtotal() {
    return bag.reduce((sum, item) => {
      const liveDress = DATA.dresses.find(d => d.id === item.id);
      const unitPrice = liveDress ? Number(liveDress.price || 0) : Number(item.price || 0);
      return sum + unitPrice * item.qty;
    }, 0);
  }

  function updateBagUI() {
    const totalCount = bag.reduce((sum, item) => sum + item.qty, 0);
    const subtotal = getBagSubtotal();
    const countEl = document.getElementById('bagCount');
    if (countEl) countEl.textContent = totalCount;

    const bagSubEl = document.getElementById('bagSubtotalText');
    if (bagSubEl) bagSubEl.textContent = formatBDT(subtotal);

    const itemsWrap = document.getElementById('bagItems');
    if (itemsWrap) {
      if (bag.length === 0) {
        itemsWrap.innerHTML = `
          <div style="text-align:center; padding:48px 16px; color:var(--ink-400);">
            <p style="font-family:var(--font-serif); font-size:1.55rem; color:var(--ink-950); margin-bottom:6px;">Your Cart is Empty</p>
            <p style="font-size:0.88rem;">Browse our Signature Collection and add your favorite dresses.</p>
          </div>
        `;
      } else {
        itemsWrap.innerHTML = bag
          .map((item, idx) => {
            const liveDress = DATA.dresses.find(d => d.id === item.id);
            const price = liveDress ? Number(liveDress.price || 0) : Number(item.price || 0);
            const name = liveDress ? liveDress.name : item.name;
            const img = liveDress ? liveDress.image : item.image;
            return `
              <div class="bag-item">
                <img src="${img}" alt="${name}">
                <div style="flex:1;">
                  <small style="font-size:0.68rem; font-weight:600; color:var(--gold-700); letter-spacing:0.08em;">${item.code} • ${formatBDT(price)}</small>
                  <div style="font-weight:500; font-size:0.9rem; color:var(--ink-950); line-height:1.25;">${name}</div>
                  <div style="font-size:0.78rem; color:var(--ink-600); margin:4px 0 8px;">Size: <strong>${item.size}</strong></div>
                  <div style="display:flex; align-items:center; justify-content:space-between;">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <button type="button" data-qty-minus="${idx}" style="width:24px;height:24px;border-radius:50%;border:1px solid var(--border);font-weight:600;">−</button>
                      <span style="font-size:0.86rem;font-weight:600;">${item.qty}</span>
                      <button type="button" data-qty-plus="${idx}" style="width:24px;height:24px;border-radius:50%;border:1px solid var(--border);font-weight:600;">+</button>
                    </div>
                    <button type="button" data-remove-bag="${idx}" style="font-size:0.74rem; color:#b91c1c; font-weight:500;">Remove</button>
                  </div>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    updateOrderPriceSummary();
  }

  function updateOrderPriceSummary() {
    const summaryEl = document.getElementById('selectedSummary');
    if (!summaryEl) return;

    const inDhakaFee = Number(DATA.store.deliveryInsideDhaka ?? 80);
    const outDhakaFee = Number(DATA.store.deliveryOutsideDhaka ?? 150);
    const zoneSel = document.getElementById('orderZone');
    const selectedOpt = zoneSel ? zoneSel.options[zoneSel.selectedIndex] : null;
    const deliveryFee = selectedOpt ? Number(selectedOpt.dataset.fee ?? inDhakaFee) : inDhakaFee;
    const deliveryLabel = selectedOpt ? selectedOpt.textContent : `Inside Dhaka — ${formatBDT(inDhakaFee)}`;
    const deliveryFeeText = deliveryFee > 0 ? formatBDT(deliveryFee) : 'Free';
    const rateNote = `Delivery Charge: Inside Dhaka (ঢাকার ভেতরে) <strong>${formatBDT(inDhakaFee)}</strong> &bull; Outside Dhaka (ঢাকার বাইরে) <strong>${formatBDT(outDhakaFee)}</strong>`;

    if (bag.length > 0) {
      const subtotal = getBagSubtotal();
      const lines = bag
        .map(i => {
          const live = DATA.dresses.find(d => d.id === i.id);
          const p = live ? Number(live.price || 0) : Number(i.price || 0);
          const nm = live ? live.name : i.name;
          return `• <strong>${i.code}</strong> — ${nm} (${i.size} × ${i.qty}) = <strong>${formatBDT(p * i.qty)}</strong>`;
        })
        .join('<br>');
      summaryEl.innerHTML = `
        <div style="font-size:0.7rem; letter-spacing:0.14em; text-transform:uppercase; color:var(--gold-700); font-weight:600; margin-bottom:6px;">Order Summary (From Cart)</div>
        ${lines}
        <div style="margin-top:8px; display:flex; justify-content:space-between; font-size:0.84rem; color:var(--ink-800);">
          <span>Subtotal:</span>
          <span>${formatBDT(subtotal)}</span>
        </div>
        <div style="margin-top:4px; display:flex; justify-content:space-between; font-size:0.84rem; color:var(--ink-800);">
          <span>Delivery Charge (${deliveryLabel}):</span>
          <span>${deliveryFeeText}</span>
        </div>
        <div style="margin-top:6px; font-size:0.76rem; color:var(--ink-600);">${rateNote}</div>
        <div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--border-gold); display:flex; justify-content:space-between; font-weight:600;">
          <span>Grand Total:</span>
          <span style="color:var(--plum-900); font-size:1.08rem;">${formatBDT(subtotal + deliveryFee)}</span>
        </div>
      `;
    } else {
      const selId = document.getElementById('orderDress')?.value;
      const qty = Math.max(1, parseInt(document.getElementById('orderQty')?.value || '1', 10));
      const d = DATA.dresses.find(x => x.id === selId) || DATA.dresses[0];
      if (!d) return;
      const sub = Number(d.price || 0) * qty;
      summaryEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <span>Selected: <strong>${d.code}</strong> (${formatBDT(d.price)} × ${qty}) = <strong>${formatBDT(sub)}</strong></span>
        </div>
        <div style="margin-top:4px; display:flex; justify-content:space-between; font-size:0.84rem; color:var(--ink-800);">
          <span>Delivery Charge (${deliveryLabel}):</span>
          <span>${deliveryFeeText}</span>
        </div>
        <div style="margin-top:6px; font-size:0.76rem; color:var(--ink-600);">${rateNote}</div>
        <div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--border-gold); display:flex; justify-content:space-between; font-weight:600;">
          <span>Grand Total:</span>
          <strong style="color:var(--plum-900); font-size:1.08rem;">${formatBDT(sub + deliveryFee)}</strong>
        </div>
      `;
    }
  }

  function openBagDrawer() {
    document.getElementById('bagBackdrop').classList.add('is-open');
    document.getElementById('bagDrawer').classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }
  function closeBagDrawer() {
    document.getElementById('bagBackdrop').classList.remove('is-open');
    document.getElementById('bagDrawer').classList.remove('is-open');
    document.body.style.overflow = '';
  }

  /* ========================================================================
     6. QUICK-VIEW MODAL
     ======================================================================== */
  function openQuickView(dressId) {
    const d = DATA.dresses.find(x => x.id === dressId);
    if (!d) return;
    modalDress = d;
    modalSize = (d.sizes && d.sizes[0]) || 'Unstitched';

    const altToggle = d.altImage
      ? `
      <div class="view-toggle-bar">
        <button type="button" class="view-toggle-btn is-active" data-qv-img="${d.image}">Mannequin View</button>
        <button type="button" class="view-toggle-btn" data-qv-img="${d.altImage}">Full Layout</button>
      </div>`
      : '';

    const oldHtml = d.oldPrice && Number(d.oldPrice) > Number(d.price) ? `<span class="price-old" style="font-size:0.95rem;">${formatBDT(d.oldPrice)}</span>` : '';

    const content = document.getElementById('quickViewContent');
    content.innerHTML = `
      <div class="quickview-grid">
        <div class="quickview-img">
          <img id="qvMainImg" src="${d.image}" alt="${d.name}">
          ${altToggle}
        </div>
        <div class="quickview-body">
          <div>
            <span class="eyebrow" style="margin-bottom:8px;">${d.code} • ${d.categoryLabel || 'Boutique'}</span>
            <h2 style="font-family:var(--font-serif); font-size:2.05rem; font-weight:600; color:var(--ink-950); line-height:1.12;">${d.name}</h2>
            <div style="display:flex; align-items:baseline; gap:10px; margin-top:10px;">
              <strong style="font-size:1.55rem; color:var(--plum-900);">${formatBDT(d.price)}</strong>
              ${oldHtml}
              <span class="status-tag ${statusBadgeClass(d.status)}">${d.status || 'In Stock'}</span>
            </div>
            <p style="margin-top:12px; font-size:0.94rem; color:var(--ink-600);">${d.description}</p>

            <div style="margin:18px 0; padding:14px 16px; border-radius:10px; background:var(--bg-champagne); font-size:0.86rem;">
              <div><strong>Fabric:</strong> ${d.fabric}</div>
              <div style="margin-top:4px;"><strong>Includes:</strong> ${d.includes}</div>
              <div style="margin-top:4px;"><strong>Color:</strong> ${d.color}</div>
            </div>

            <div>
              <small style="font-size:0.72rem; font-weight:600; letter-spacing:0.14em; text-transform:uppercase; color:var(--ink-950);">Select Size / Fit</small>
              <div class="size-pills" id="modalSizePills">
                ${(d.sizes || ['Unstitched', 'S', 'M', 'L', 'XL', 'XXL'])
                  .map((s, idx) => `<button type="button" class="size-pill ${idx === 0 ? 'is-active' : ''}" data-pick-size="${s}">${s}</button>`)
                  .join('')}
              </div>
            </div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:24px;">
            <button type="button" class="btn btn-outline" id="modalAddBagBtn" style="flex:1;">+ Add to Cart</button>
            <button type="button" class="btn btn-plum" id="modalOrderNowBtn" style="flex:1;">Order Now</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('quickViewModal').classList.add('is-open');
    document.body.style.overflow = 'hidden';

    content.querySelectorAll('[data-qv-img]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.getElementById('qvMainImg').src = btn.dataset.qvImg;
        content.querySelectorAll('[data-qv-img]').forEach(b => b.classList.toggle('is-active', b === btn));
      });
    });

    document.getElementById('modalSizePills').addEventListener('click', e => {
      const btn = e.target.closest('[data-pick-size]');
      if (!btn) return;
      modalSize = btn.dataset.pickSize;
      document.querySelectorAll('#modalSizePills .size-pill').forEach(b => b.classList.toggle('is-active', b === btn));
    });

    document.getElementById('modalAddBagBtn').addEventListener('click', () => {
      addToBag(modalDress.id, modalSize, 1, false);
      closeQuickView();
    });

    document.getElementById('modalOrderNowBtn').addEventListener('click', () => {
      selectDressInOrderForm(modalDress.id, modalSize);
      closeQuickView();
    });
  }

  function closeQuickView() {
    document.getElementById('quickViewModal').classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function selectDressInOrderForm(dressId, size = 'Unstitched') {
    const sel = document.getElementById('orderDress');
    const sizeSel = document.getElementById('orderSize');
    if (sel) sel.value = dressId;
    if (sizeSel) sizeSel.value = size;
    updateOrderPriceSummary();
    document.getElementById('order').scrollIntoView({ behavior: 'smooth' });
  }

  /* ========================================================================
     7. AUTHENTICATION SYSTEM (GOOGLE LOGIN + EMAIL LOGIN + STRICT ADMIN)
     ======================================================================== */
  async function restoreSession() {
    if (authToken) {
      try {
        const res = await fetch('/api/auth/me', { headers: authHeaders() });
        if (res.ok) {
          const json = await res.json();
          if (json.authenticated && json.user) {
            setLoggedInUser(json.user, authToken);
            return;
          }
        }
      } catch {
        // Fallback to localStorage user when running statically without Node server
      }
    }
    const savedUser = localStorage.getItem(STORAGE_USER_KEY);
    if (savedUser) {
      try {
        const u = JSON.parse(savedUser);
        if (u && u.email) setLoggedInUser(u, authToken || 'local-session');
      } catch {}
    }
    renderAuthUI();
  }

  function setLoggedInUser(user, token) {
    // Enforce strict single-admin rule on frontend as well
    const normalizedEmail = String(user.email || '').trim().toLowerCase();
    currentUser = {
      name: user.name || normalizedEmail.split('@')[0],
      email: normalizedEmail,
      role: normalizedEmail === ADMIN_EMAIL ? 'admin' : 'customer',
      provider: user.provider || 'email'
    };
    authToken = token || 'local-session';
    localStorage.setItem(STORAGE_TOKEN_KEY, authToken);
    localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(currentUser));

    // Pre-fill customer name & email in order form
    const nameIn = document.getElementById('orderName');
    const emailIn = document.getElementById('orderEmail');
    if (nameIn && !nameIn.value) nameIn.value = currentUser.name;
    if (emailIn && !emailIn.value) emailIn.value = currentUser.email;

    renderAuthUI();
    renderDresses(); // Shows/hides Edit button on dress cards for Admin
  }

  async function logoutUser() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
    } catch {}
    currentUser = null;
    authToken = '';
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    localStorage.removeItem(STORAGE_USER_KEY);
    document.getElementById('userDropdown')?.classList.remove('is-open');
    renderAuthUI();
    renderDresses();
    showToast('Logged out successfully.');
  }

  function renderAuthUI() {
    const loginBtn = document.getElementById('openAuthBtn');
    const userWrap = document.getElementById('userMenuWrap');
    const adminNavBtn = document.getElementById('openAdminBtn');
    const mobAdminBtn = document.getElementById('mobAdminBtn');
    const mobOrdersBtn = document.getElementById('mobOrdersBtn');
    const userLabel = document.getElementById('navUserName');
    const ddName = document.getElementById('ddUserName');
    const ddEmail = document.getElementById('ddUserEmail');
    const ddRole = document.getElementById('ddUserRole');
    const ddAdminItem = document.getElementById('ddAdminBtn');

    if (currentUser) {
      if (loginBtn) loginBtn.style.display = 'none';
      if (userWrap) userWrap.style.display = 'inline-block';
      if (userLabel) userLabel.textContent = currentUser.name.split(' ')[0];
      if (ddName) ddName.textContent = currentUser.name;
      if (ddEmail) ddEmail.textContent = currentUser.email;
      if (ddRole) ddRole.textContent = isAdmin() ? '★ Store Admin' : 'Customer';
      if (adminNavBtn) adminNavBtn.style.display = isAdmin() ? 'inline-flex' : 'none';
      if (mobAdminBtn) mobAdminBtn.style.display = isAdmin() ? 'inline-flex' : 'none';
      if (mobOrdersBtn) mobOrdersBtn.style.display = 'inline-flex';
      if (ddAdminItem) ddAdminItem.style.display = isAdmin() ? 'flex' : 'none';
    } else {
      if (loginBtn) loginBtn.style.display = 'inline-flex';
      if (userWrap) userWrap.style.display = 'none';
      if (adminNavBtn) adminNavBtn.style.display = 'none';
      if (mobAdminBtn) mobAdminBtn.style.display = 'none';
      if (mobOrdersBtn) mobOrdersBtn.style.display = 'none';
    }
  }

  function showAuthError(msg) {
    const el = document.getElementById('authErrorBox');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('is-visible', Boolean(msg));
  }

  function openAuthModal() {
    showAuthError('');
    document.getElementById('authModal').classList.add('is-open');
    document.body.style.overflow = 'hidden';
    ensureGoogleGsiLoaded().catch(() => {});
  }

  function closeAuthModal() {
    document.getElementById('authModal').classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function ensureGoogleGsiLoaded(timeoutMs = 7000) {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      return Promise.resolve(true);
    }
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
      if (!existing) {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.defer = true;
        document.head.appendChild(s);
      }

      const start = Date.now();
      const timer = setInterval(() => {
        if (window.google && window.google.accounts && window.google.accounts.oauth2) {
          clearInterval(timer);
          resolve(true);
        } else if (Date.now() - start >= timeoutMs) {
          clearInterval(timer);
          reject(new Error('Google Sign-In script failed to load.'));
        }
      }, 100);
    });
  }

  async function handleGoogleAccessToken(accessToken) {
    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setLoggedInUser(json.user, json.token);
        closeAuthModal();
        showToast(isAdmin() ? 'Welcome Admin! Full customization enabled.' : `Welcome, ${json.user.name}!`);
        return;
      }
      if (res.status === 400 && json.message === 'Please enter a valid Google email address.') {
        return showAuthError('Server is still running the old code. In your terminal, press Ctrl+C and re-run: node server.js');
      }
      showAuthError(json.message || 'Google sign-in failed.');
    } catch {
      // Static hosting fallback: fetch verified profile directly from Google UserInfo API
      try {
        const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (!infoRes.ok) throw new Error('UserInfo error');
        const profile = await infoRes.json();
        if (!profile.email) throw new Error('No email returned');
        setLoggedInUser({ name: profile.name, email: profile.email, provider: 'google' }, 'google-static');
        closeAuthModal();
        showToast(isAdmin() ? 'Welcome Admin! Full customization enabled.' : `Welcome, ${profile.name || profile.email}!`);
      } catch {
        showAuthError('Could not complete Google Sign-In.');
      }
    }
  }

  function startGoogleTokenFlow(clientId, btn) {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      callback: async tokenResponse => {
        if (btn) btn.disabled = false;
        if (tokenResponse && tokenResponse.access_token) {
          await handleGoogleAccessToken(tokenResponse.access_token);
        } else {
          showAuthError('Google Sign-In did not complete. Please try again.');
        }
      },
      error_callback: err => {
        if (btn) btn.disabled = false;
        if (err && err.type === 'popup_closed') {
          showAuthError('Google sign-in window was closed before signing in.');
        } else if (err && err.type === 'popup_failed_to_open') {
          showAuthError('Browser blocked the Google sign-in popup. Please allow popups for this site.');
        } else {
          showAuthError('Google Sign-In could not start. Check Authorized JavaScript origins in Google Cloud Console.');
        }
      }
    });
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  }

  async function handleGoogleSignInClick() {
    showAuthError('');
    const btn = document.getElementById('googleSignInBtn');
    const clientId = (DATA.store.googleClientId || DEFAULT_DATA.store.googleClientId || '').trim();
    if (!clientId) {
      return showAuthError('Google OAuth Client ID is not configured in assets/js/data.js.');
    }

    if (btn) btn.disabled = true;
    // Call synchronously when GIS is already loaded so mobile browsers do not block the popup
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      startGoogleTokenFlow(clientId, btn);
      return;
    }

    try {
      await ensureGoogleGsiLoaded();
      startGoogleTokenFlow(clientId, btn);
    } catch {
      if (btn) btn.disabled = false;
      showAuthError('Could not load Google Sign-In (accounts.google.com). Check your internet connection or ad-blocker.');
    }
  }

  function getStaticAdminPass() {
    return localStorage.getItem('sf_v3_static_admin_pass') || 'Admin@2026';
  }

  async function handleEmailAuth(mode) {
    showAuthError('');
    const email = document.getElementById('authEmail').value.trim().toLowerCase();
    const password = document.getElementById('authPassword').value;
    const name = document.getElementById('authName').value.trim();

    if (!email || !email.includes('@')) return showAuthError('Please enter a valid email address.');
    if (password.length < 6) return showAuthError('Password must be at least 6 characters.');

    // Try Node backend first
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password })
      });
      const json = await res.json();
      if (!res.ok) return showAuthError(json.message || 'Authentication failed.');
      setLoggedInUser(json.user, json.token);
      closeAuthModal();
      showToast(isAdmin() ? 'Admin Mode Active — Welcome!' : `Welcome, ${json.user.name}!`);
      return;
    } catch {
      // Static Hosting (Netlify) fallback
      const localUsers = JSON.parse(localStorage.getItem(STORAGE_USERS_KEY) || '[]');
      if (mode === 'register') {
        if (email === ADMIN_EMAIL) return showAuthError('Admin email is reserved. Please Sign In.');
        if (localUsers.find(u => u.email === email)) return showAuthError('Account already exists. Please Sign In.');
        const newU = { name: name || email.split('@')[0], email, password, role: 'customer', provider: 'email' };
        localUsers.push(newU);
        localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(localUsers));
        setLoggedInUser(newU, 'static-token');
        closeAuthModal();
        showToast(`Account created! Welcome, ${newU.name}`);
      } else {
        if (email === ADMIN_EMAIL) {
          if (password !== getStaticAdminPass()) return showAuthError('Incorrect Admin password.');
          setLoggedInUser({ name: 'Sayed Jasim Uddin (Admin)', email: ADMIN_EMAIL, role: 'admin', provider: 'email' }, 'static-admin');
          closeAuthModal();
          showToast('Admin Mode Active — Full Store Customization Unlocked!');
          return;
        }
        const found = localUsers.find(u => u.email === email && u.password === password);
        if (!found) return showAuthError('Invalid email or password. Create an account if you are new.');
        setLoggedInUser(found, 'static-token');
        closeAuthModal();
        showToast(`Welcome back, ${found.name}!`);
      }
    }
  }

  /* ========================================================================
     8. ADMIN CMS DASHBOARD (STRICTLY ONLY FOR sayedjasimuddin.gmc@gmail.com)
     ======================================================================== */
  function openAdminModal(initialTab = 'dresses', dressIdToEdit = null) {
    if (!isAdmin()) {
      showToast('Access Denied: Admin privileges are restricted to sayedjasimuddin.gmc@gmail.com.');
      return;
    }
    document.getElementById('adminModal').classList.add('is-open');
    document.body.style.overflow = 'hidden';
    switchAdminTab(initialTab);
    renderAdminDressesList();
    populateAdminStoreForm();
    loadAdminOrders();
    if (dressIdToEdit) loadDressIntoAdminEditor(dressIdToEdit);
    else resetAdminDressEditor();
  }

  function closeAdminModal() {
    document.getElementById('adminModal').classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function switchAdminTab(tabName) {
    document.querySelectorAll('.admin-tab').forEach(b => b.classList.toggle('is-active', b.dataset.adminTab === tabName));
    document.querySelectorAll('.admin-pane').forEach(p => p.classList.toggle('is-active', p.id === `adminPane-${tabName}`));
    if (tabName === 'orders') loadAdminOrders();
  }

  function renderAdminDressesList() {
    const wrap = document.getElementById('adminDressList');
    if (!wrap) return;
    wrap.innerHTML = DATA.dresses
      .map(
        d => `
        <div class="admin-dress-row">
          <img src="${d.image}" alt="${d.name}">
          <div style="flex:1; min-width:0;">
            <small style="font-size:0.68rem; font-weight:600; color:var(--gold-700);">${d.code} • ${d.status || 'In Stock'}</small>
            <div style="font-weight:600; font-size:0.9rem; color:var(--ink-950); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${d.name}</div>
            <div style="font-size:0.84rem; color:var(--plum-900); font-weight:600; margin-top:2px;">${formatBDT(d.price)}</div>
            <div style="display:flex; gap:8px; margin-top:8px;">
              <button type="button" class="card-btn card-btn--bag" style="padding:6px 12px;" data-adm-edit="${d.id}">Edit</button>
              <button type="button" class="card-btn" style="padding:6px 12px; background:#fdecec; color:#b42318;" data-adm-del="${d.id}">Delete</button>
            </div>
          </div>
        </div>
      `
      )
      .join('');
  }

  function resetAdminDressEditor() {
    editingDressId = null;
    uploadedImageData = '';
    document.getElementById('adminEditorHeading').textContent = 'Add New Dress';
    document.getElementById('admDressCode').value = `SF-${101 + DATA.dresses.length}`;
    document.getElementById('admDressName').value = '';
    document.getElementById('admDressPrice').value = '3250';
    document.getElementById('admDressOldPrice').value = '3750';
    document.getElementById('admDressCategory').value = 'white-pastel';
    document.getElementById('admDressStatus').value = 'In Stock';
    document.getElementById('admDressColor').value = '';
    document.getElementById('admDressFabric').value = 'Premium Handcrafted Cotton Lawn';
    document.getElementById('admDressIncludes').value = 'Embroidered Kameez + Matching Dupatta + Salwar';
    document.getElementById('admDressSizes').value = 'Unstitched, S, M, L, XL, XXL';
    document.getElementById('admDressDesc').value = '';
    document.getElementById('admDressImgUrl').value = '';
    document.getElementById('admDressImgFile').value = '';
    document.getElementById('admDressPreview').style.display = 'none';
  }

  function loadDressIntoAdminEditor(id) {
    const d = DATA.dresses.find(x => x.id === id);
    if (!d) return;
    editingDressId = d.id;
    uploadedImageData = '';
    document.getElementById('adminEditorHeading').textContent = `Editing: ${d.code} — ${d.name}`;
    document.getElementById('admDressCode').value = d.code || '';
    document.getElementById('admDressName').value = d.name || '';
    document.getElementById('admDressPrice').value = d.price || 0;
    document.getElementById('admDressOldPrice').value = d.oldPrice || '';
    document.getElementById('admDressCategory').value = d.category || 'white-pastel';
    document.getElementById('admDressStatus').value = d.status || 'In Stock';
    document.getElementById('admDressColor').value = d.color || '';
    document.getElementById('admDressFabric').value = d.fabric || '';
    document.getElementById('admDressIncludes').value = d.includes || '';
    document.getElementById('admDressSizes').value = (d.sizes || ['Unstitched', 'S', 'M', 'L', 'XL', 'XXL']).join(', ');
    document.getElementById('admDressDesc').value = d.description || '';
    document.getElementById('admDressImgUrl').value = d.image || '';
    document.getElementById('admDressImgFile').value = '';
    const prev = document.getElementById('admDressPreview');
    prev.src = d.image;
    prev.style.display = 'block';
    document.getElementById('adminPane-dresses').scrollTop = 0;
  }

  async function saveAdminDressForm(e) {
    e.preventDefault();
    if (!isAdmin()) return;

    const catMap = {
      'white-pastel': 'White & Pastel',
      'festive-brights': 'Festive Brights',
      'earth-royal': 'Earth & Royal'
    };

    let imageUrl = document.getElementById('admDressImgUrl').value.trim();

    // If Admin uploaded a new photo file, upload to Node server (or use compressed base64 statically)
    if (uploadedImageData) {
      try {
        const upRes = await fetch('/api/admin/upload-image', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ dataUrl: uploadedImageData })
        });
        if (upRes.ok) {
          const upJson = await upRes.json();
          imageUrl = upJson.url;
        } else {
          imageUrl = uploadedImageData;
        }
      } catch {
        imageUrl = uploadedImageData;
      }
    }
    if (!imageUrl) imageUrl = 'assets/images/mannequin-sf-101.jpg';

    const cat = document.getElementById('admDressCategory').value;
    const code = document.getElementById('admDressCode').value.trim() || `SF-${101 + DATA.dresses.length}`;
    const color = document.getElementById('admDressColor').value.trim() || 'Signature Shade';
    const sizes = document
      .getElementById('admDressSizes')
      .value.split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const updatedObj = {
      id: editingDressId || 'sf-' + Date.now().toString(36),
      code,
      shortColor: color.split('&')[0].trim(),
      heroEyebrow: 'The Signature Edit',
      name: document.getElementById('admDressName').value.trim(),
      category: cat,
      categoryLabel: catMap[cat] || 'Signature',
      status: document.getElementById('admDressStatus').value,
      price: Number(document.getElementById('admDressPrice').value || 0),
      oldPrice: Number(document.getElementById('admDressOldPrice').value || 0),
      fabric: document.getElementById('admDressFabric').value.trim(),
      includes: document.getElementById('admDressIncludes').value.trim(),
      color,
      highlights: ['Pure Premium Fabric', '3-Piece Complete Set', 'Unstitched & Tailored Sizes'],
      sizes: sizes.length ? sizes : ['Unstitched', 'S', 'M', 'L', 'XL', 'XXL'],
      image: imageUrl,
      caption: `${code} • ${color}`,
      description: document.getElementById('admDressDesc').value.trim()
    };

    if (editingDressId) {
      const idx = DATA.dresses.findIndex(d => d.id === editingDressId);
      if (idx !== -1) {
        DATA.dresses[idx] = { ...DATA.dresses[idx], ...updatedObj };
      }
    } else {
      DATA.dresses.push(updatedObj);
    }

    await persistStoreConfig();
    applyStoreBranding();
    renderHeroSpotlight(heroIndex);
    renderDresses();
    updateBagUI();
    renderAdminDressesList();
    resetAdminDressEditor();
    showToast(`Saved ${updatedObj.code} (${formatBDT(updatedObj.price)})!`);
  }

  async function deleteAdminDress(id) {
    if (!isAdmin()) return;
    if (DATA.dresses.length <= 1) return showToast('At least 1 dress must remain in the catalog.');
    DATA.dresses = DATA.dresses.filter(d => d.id !== id);
    await persistStoreConfig();
    applyStoreBranding();
    renderHeroSpotlight(0);
    renderDresses();
    renderAdminDressesList();
    showToast('Dress deleted from catalog.');
  }

  function populateAdminStoreForm() {
    const s = DATA.store;
    document.getElementById('admStoreName').value = s.name || '';
    document.getElementById('admStoreSubtitle').value = s.subtitle || '';
    document.getElementById('admStoreAnnouncement').value = s.announcement || '';
    document.getElementById('admStoreBangla').value = s.banglaTagline || '';
    document.getElementById('admStorePhone').value = s.phoneDisplay || '';
    document.getElementById('admStoreEmail').value = s.orderEmail || ADMIN_EMAIL;
    document.getElementById('admStoreAddress').value = s.address || '';
    document.getElementById('admDeliveryIn').value = s.deliveryInsideDhaka ?? 80;
    document.getElementById('admDeliveryOut').value = s.deliveryOutsideDhaka ?? 150;
    document.getElementById('admGoogleClientId').value = s.googleClientId || '';
  }

  async function saveAdminStoreSettings(e) {
    e.preventDefault();
    if (!isAdmin()) return;
    const rawPhone = document.getElementById('admStorePhone').value.trim();
    const digits = rawPhone.replace(/\D/g, '');
    const waNum = digits.startsWith('88')
      ? digits
      : digits.length === 10 && digits.startsWith('1')
        ? '880' + digits
        : '88' + digits;

    DATA.store = {
      ...DATA.store,
      name: document.getElementById('admStoreName').value.trim(),
      subtitle: document.getElementById('admStoreSubtitle').value.trim(),
      announcement: document.getElementById('admStoreAnnouncement').value.trim(),
      banglaTagline: document.getElementById('admStoreBangla').value.trim(),
      phoneDisplay: rawPhone,
      phoneHref: '+' + waNum,
      whatsapp: waNum,
      orderEmail: document.getElementById('admStoreEmail').value.trim() || ADMIN_EMAIL,
      address: document.getElementById('admStoreAddress').value.trim(),
      deliveryInsideDhaka: Number(document.getElementById('admDeliveryIn').value || 0),
      deliveryOutsideDhaka: Number(document.getElementById('admDeliveryOut').value || 0),
      googleClientId: document.getElementById('admGoogleClientId').value.trim()
    };

    await persistStoreConfig();
    applyStoreBranding();
    updateOrderPriceSummary();
    showToast('Store settings & text updated live!');
  }

  async function loadAdminOrders() {
    const wrap = document.getElementById('adminOrdersList');
    if (!wrap || !isAdmin()) return;

    let orders = [];
    try {
      const res = await fetch('/api/admin/orders', { headers: authHeaders() });
      if (res.ok) {
        const json = await res.json();
        orders = json.orders || [];
      }
    } catch {
      orders = JSON.parse(localStorage.getItem(STORAGE_ORDERS_KEY) || '[]');
    }

    if (!orders.length) {
      wrap.innerHTML = `<p style="padding:32px; text-align:center; color:var(--ink-600);">No orders received yet.</p>`;
      return;
    }

    wrap.innerHTML = orders
      .map(o => {
        const itemsHtml = (o.items || [])
          .map(i => `<li><strong>${i.code}</strong> — ${i.name} (Size: ${i.size}, Qty: ${i.qty}, ${formatBDT(i.price || 0)})</li>`)
          .join('');
        return `
          <div class="admin-order-card">
            <div class="admin-order-head">
              <div>
                <strong style="color:var(--plum-950);">${o.id}</strong>
                <span style="font-size:0.8rem; color:var(--ink-400); margin-left:8px;">${new Date(o.createdAt).toLocaleString()}</span>
              </div>
              <div style="display:flex; align-items:center; gap:10px;">
                <strong style="color:var(--plum-900);">${formatBDT(o.total || 0)}</strong>
                <select data-order-status="${o.id}" style="padding:5px 10px; border-radius:6px; border:1px solid var(--border); font-size:0.78rem;">
                  ${['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled']
                    .map(st => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`)
                    .join('')}
                </select>
              </div>
            </div>
            <div style="font-size:0.86rem; color:var(--ink-800);">
              <div><strong>Customer:</strong> ${o.name} | <strong>Phone:</strong> ${o.phone} ${o.email ? `| <strong>Email:</strong> ${o.email}` : ''}</div>
              <div style="margin-top:4px;"><strong>Delivery:</strong> ${o.deliveryZone} — ${o.address}</div>
              ${o.note ? `<div style="margin-top:4px;"><strong>Note:</strong> ${o.note}</div>` : ''}
              <ul style="margin:8px 0 0 18px; color:var(--ink-600);">${itemsHtml}</ul>
            </div>
          </div>
        `;
      })
      .join('');
  }

  async function openMyOrdersModal() {
    if (!currentUser) return openAuthModal();
    const wrap = document.getElementById('myOrdersList');
    document.getElementById('myOrdersModal').classList.add('is-open');
    document.body.style.overflow = 'hidden';

    let orders = [];
    try {
      const res = await fetch('/api/orders/my', { headers: authHeaders() });
      if (res.ok) {
        const json = await res.json();
        orders = json.orders || [];
      }
    } catch {
      orders = JSON.parse(localStorage.getItem(STORAGE_ORDERS_KEY) || '[]').filter(
        o => String(o.email || '').toLowerCase() === currentUser.email
      );
    }

    if (!orders.length) {
      wrap.innerHTML = `<p style="text-align:center; padding:32px; color:var(--ink-600);">You haven't placed any orders yet with ${currentUser.email}.</p>`;
      return;
    }

    wrap.innerHTML = orders
      .map(
        o => `
        <div class="admin-order-card">
          <div class="admin-order-head">
            <strong>${o.id}</strong>
            <span class="status-tag status-tag--instock">${o.status || 'Pending'}</span>
          </div>
          <div style="font-size:0.86rem; color:var(--ink-600);">
            <div><strong>Total:</strong> ${formatBDT(o.total || 0)} (${o.deliveryZone})</div>
            <div><strong>Items:</strong> ${(o.items || []).map(i => `${i.code} (${i.size} × ${i.qty})`).join(', ')}</div>
            <div><strong>Date:</strong> ${new Date(o.createdAt).toLocaleString()}</div>
          </div>
        </div>
      `
      )
      .join('');
  }

  function downloadUpdatedDataJs() {
    const content = `window.SIMANTO_ADMIN_EMAIL = '${ADMIN_EMAIL}';\n\nwindow.SIMANTO_DATA = ${JSON.stringify(DATA, null, 2)};\n`;
    const blob = new Blob([content], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data.js';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded updated data.js! Replace assets/js/data.js for static hosting.');
  }

  /* ========================================================================
     9. CUSTOMER ORDER FORM -> AUTO EMAIL TO ADMIN (sayedjasimuddin.gmc@gmail.com)
     ======================================================================== */
  function initOrderForm() {
    const form = document.getElementById('orderForm');
    if (!form) return;

    document.getElementById('orderZone')?.addEventListener('change', updateOrderPriceSummary);
    document.getElementById('orderDress')?.addEventListener('change', updateOrderPriceSummary);
    document.getElementById('orderQty')?.addEventListener('input', updateOrderPriceSummary);

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const submitBtn = form.querySelector('button[type="submit"]');
      const origText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Placing Your Order...';

      const name = document.getElementById('orderName').value.trim();
      const phone = document.getElementById('orderPhone').value.trim();
      const email = document.getElementById('orderEmail').value.trim() || (currentUser ? currentUser.email : '');
      const zoneSel = document.getElementById('orderZone');
      const selectedOpt = zoneSel.options[zoneSel.selectedIndex];
      const deliveryZone = zoneSel.value;
      const deliveryFee = Number(selectedOpt?.dataset.fee || 0);
      const address = document.getElementById('orderAddress').value.trim();
      const note = document.getElementById('orderNote').value.trim();

      let items = [];
      if (bag.length > 0) {
        items = bag.map(i => {
          const live = DATA.dresses.find(d => d.id === i.id);
          return {
            code: i.code,
            name: live ? live.name : i.name,
            size: i.size,
            qty: i.qty,
            price: live ? Number(live.price || 0) : Number(i.price || 0)
          };
        });
      } else {
        const pickedId = document.getElementById('orderDress').value;
        const pickedSize = document.getElementById('orderSize').value;
        const pickedQty = Math.max(1, parseInt(document.getElementById('orderQty').value, 10) || 1);
        const d = DATA.dresses.find(x => x.id === pickedId) || DATA.dresses[0];
        items.push({ code: d.code, name: d.name, size: pickedSize, qty: pickedQty, price: Number(d.price || 0) });
      }

      const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
      const total = subtotal + deliveryFee;
      const itemsText = items.map(i => `${i.code} - ${i.name} (Size: ${i.size}, Qty: ${i.qty}, Price: BDT ${i.price})`).join(' | ');

      const payload = { name, phone, email, deliveryZone, deliveryFee, subtotal, total, address, items, note };

      // 1) Save to Node.js backend (/api/orders)
      const localSave = fetch('/api/orders', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload)
      })
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null);

      // 2) Automatically email ALL order details straight to Admin Email (sayedjasimuddin.gmc@gmail.com)
      const targetAdminEmail = DATA.store.orderEmail || ADMIN_EMAIL;
      const emailSend = fetch(`https://formsubmit.co/ajax/${targetAdminEmail}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          _subject: `New Order — ${DATA.store.name} (${name} • BDT ${total})`,
          _replyto: email || targetAdminEmail,
          _template: 'table',
          _captcha: 'false',
          'Customer Name': name,
          'Phone / WhatsApp': phone,
          'Customer Email': email || 'Not provided',
          'Ordered Dress(es)': itemsText,
          'Subtotal': `BDT ${subtotal}`,
          'Delivery Option': `${deliveryZone} (BDT ${deliveryFee})`,
          'Grand Total': `BDT ${total}`,
          'Delivery Address': address,
          'Additional Note': note || 'None'
        })
      })
        .then(r => r.json())
        .catch(() => ({ success: false }));

      try {
        const [localRes] = await Promise.all([localSave, emailSend]);
        const orderObj =
          localRes && localRes.order
            ? localRes.order
            : { ...payload, id: 'SF-' + Date.now().toString(36).toUpperCase(), status: 'Pending', createdAt: new Date().toISOString() };

        // Mirror in localStorage for static view
        const localOrders = JSON.parse(localStorage.getItem(STORAGE_ORDERS_KEY) || '[]');
        localOrders.unshift(orderObj);
        localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(localOrders));

        const waMsg = [
          `Hello ${DATA.store.name}!`,
          `New Order Placed:`,
          `Order ID: ${orderObj.id}`,
          `Name: ${name}`,
          `Phone: ${phone}`,
          `Items: ${itemsText}`,
          `Total: BDT ${total} (${deliveryZone})`,
          `Address: ${address}`,
          note ? `Note: ${note}` : ''
        ]
          .filter(Boolean)
          .join('\n');

        const waLink = `https://wa.me/${DATA.store.whatsapp}?text=${encodeURIComponent(waMsg)}`;
        const successBox = document.getElementById('orderSuccessBox');
        successBox.innerHTML = `
          <div style="font-weight:600; font-size:1rem; margin-bottom:6px;">✓ Order Confirmed! (Order ID: ${orderObj.id})</div>
          <p style="font-size:0.88rem; margin-bottom:14px;">
            Thank you, <strong>${name}</strong>. Your order total is <strong>${formatBDT(total)}</strong> and has been emailed automatically to our Admin desk (<strong>${targetAdminEmail}</strong>).
          </p>
          <a href="${waLink}" target="_blank" rel="noopener" class="btn btn-plum" style="padding:10px 20px;">
            Confirm on WhatsApp (${DATA.store.phoneDisplay})
          </a>
        `;
        successBox.classList.add('is-visible');

        bag = [];
        saveBag();
        form.reset();
        updateOrderPriceSummary();
        showToast(`Order ${orderObj.id} sent to ${targetAdminEmail}!`);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = origText;
      }
    });
  }

  /* ========================================================================
     10. BOOTSTRAP & WIRE ALL EVENTS
     ======================================================================== */
  document.addEventListener('DOMContentLoaded', async () => {
    await loadStoreConfig();
    await restoreSession();
    applyStoreBranding();
    renderHeroSpotlight(0);
    renderDresses();
    updateBagUI();
    initOrderForm();

    const nav = document.getElementById('navbar');
    window.addEventListener('scroll', () => {
      if (nav) nav.classList.toggle('is-scrolled', window.scrollY > 20);
    }, { passive: true });

    // Hero controls
    document.getElementById('heroOrderBtn').addEventListener('click', () => {
      if (DATA.dresses[heroIndex]) selectDressInOrderForm(DATA.dresses[heroIndex].id, 'Unstitched');
    });
    document.getElementById('heroViewDetailsBtn').addEventListener('click', () => {
      if (DATA.dresses[heroIndex]) openQuickView(DATA.dresses[heroIndex].id);
    });

    document.getElementById('relatedCards').addEventListener('click', e => {
      const btn = e.target.closest('[data-hero-pick]');
      if (btn) renderHeroSpotlight(Number(btn.dataset.heroPick));
    });
    document.getElementById('relatedNextBtn').addEventListener('click', () => {
      relatedPage += 1;
      renderRelatedStrip();
    });
    document.getElementById('relatedDots').addEventListener('click', e => {
      const dot = e.target.closest('[data-rel-page]');
      if (dot) {
        relatedPage = Number(dot.dataset.relPage);
        renderRelatedStrip();
      }
    });

    // Search
    const searchToggle = document.getElementById('searchToggleBtn');
    const searchDrawer = document.getElementById('searchDrawer');
    const searchInput = document.getElementById('dressSearchInput');
    searchToggle?.addEventListener('click', () => {
      searchDrawer.classList.toggle('is-open');
      if (searchDrawer.classList.contains('is-open')) searchInput.focus();
    });
    searchInput?.addEventListener('input', e => {
      searchQuery = e.target.value;
      renderDresses();
      if (searchQuery.trim()) document.getElementById('collection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // Filter tabs
    document.querySelectorAll('.filter-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCategory = btn.dataset.cat;
        document.querySelectorAll('.filter-tab').forEach(b => b.classList.toggle('is-active', b === btn));
        renderDresses();
      });
    });

    // Dress Grid delegation
    document.getElementById('dressGrid').addEventListener('click', e => {
      const editBtn = e.target.closest('[data-admin-edit]');
      if (editBtn) {
        e.stopPropagation();
        return openAdminModal('dresses', editBtn.dataset.adminEdit);
      }
      const qv = e.target.closest('[data-quickview]');
      if (qv) return openQuickView(qv.dataset.quickview);
      const addBtn = e.target.closest('[data-add-bag]');
      if (addBtn) return addToBag(addBtn.dataset.addBag, 'Unstitched', 1, true);
      const orderBtn = e.target.closest('[data-order-now]');
      if (orderBtn) return selectDressInOrderForm(orderBtn.dataset.orderNow, 'Unstitched');
    });

    // Bag Drawer
    document.getElementById('openBagBtn').addEventListener('click', openBagDrawer);
    document.getElementById('closeBagBtn').addEventListener('click', closeBagDrawer);
    document.getElementById('bagBackdrop').addEventListener('click', closeBagDrawer);
    document.getElementById('bagCheckoutBtn').addEventListener('click', () => {
      closeBagDrawer();
      document.getElementById('order').scrollIntoView({ behavior: 'smooth' });
    });
    document.getElementById('bagItems').addEventListener('click', e => {
      const minus = e.target.closest('[data-qty-minus]');
      if (minus) return changeBagQty(Number(minus.dataset.qtyMinus), -1);
      const plus = e.target.closest('[data-qty-plus]');
      if (plus) return changeBagQty(Number(plus.dataset.qtyPlus), 1);
      const rem = e.target.closest('[data-remove-bag]');
      if (rem) return removeFromBag(Number(rem.dataset.removeBag));
    });

    // Auth Modal & User Dropdown
    document.getElementById('openAuthBtn').addEventListener('click', openAuthModal);
    document.getElementById('closeAuthModal').addEventListener('click', closeAuthModal);
    document.getElementById('authModal').addEventListener('click', e => {
      if (e.target.id === 'authModal') closeAuthModal();
    });

    let authMode = 'login';
    document.querySelectorAll('.auth-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        authMode = tab.dataset.authMode;
        document.querySelectorAll('.auth-tab').forEach(t => t.classList.toggle('is-active', t === tab));
        document.getElementById('authNameGroup').style.display = authMode === 'register' ? 'flex' : 'none';
        document.getElementById('authSubmitBtn').textContent = authMode === 'register' ? 'Create Customer Account' : 'Sign In';
        showAuthError('');
      });
    });

    document.getElementById('authForm').addEventListener('submit', e => {
      e.preventDefault();
      handleEmailAuth(authMode);
    });

    document.getElementById('googleSignInBtn').addEventListener('click', handleGoogleSignInClick);

    // User Menu Dropdown
    const userBtn = document.getElementById('userMenuBtn');
    const userDd = document.getElementById('userDropdown');
    userBtn?.addEventListener('click', e => {
      e.stopPropagation();
      userDd.classList.toggle('is-open');
    });
    document.addEventListener('click', () => userDd?.classList.remove('is-open'));

    document.getElementById('openAdminBtn').addEventListener('click', () => openAdminModal('dresses'));
    document.getElementById('ddAdminBtn').addEventListener('click', () => openAdminModal('dresses'));
    document.getElementById('ddOrdersBtn').addEventListener('click', openMyOrdersModal);
    document.getElementById('ddLogoutBtn').addEventListener('click', logoutUser);

    // My Orders Modal close
    document.getElementById('closeMyOrders').addEventListener('click', () => {
      document.getElementById('myOrdersModal').classList.remove('is-open');
      document.body.style.overflow = '';
    });

    // Admin Modal Controls
    document.getElementById('closeAdminModal').addEventListener('click', closeAdminModal);
    document.querySelectorAll('.admin-tab').forEach(tab => {
      tab.addEventListener('click', () => switchAdminTab(tab.dataset.adminTab));
    });
    document.getElementById('admDressForm').addEventListener('submit', saveAdminDressForm);
    document.getElementById('admDressCancelBtn').addEventListener('click', resetAdminDressEditor);
    document.getElementById('admDressImgFile').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        uploadedImageData = ev.target.result;
        const prev = document.getElementById('admDressPreview');
        prev.src = uploadedImageData;
        prev.style.display = 'block';
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('adminDressList').addEventListener('click', e => {
      const ed = e.target.closest('[data-adm-edit]');
      if (ed) return loadDressIntoAdminEditor(ed.dataset.admEdit);
      const del = e.target.closest('[data-adm-del]');
      if (del) return deleteAdminDress(del.dataset.admDel);
    });

    document.getElementById('admStoreForm').addEventListener('submit', saveAdminStoreSettings);

    document.getElementById('adminOrdersList').addEventListener('change', async e => {
      const sel = e.target.closest('[data-order-status]');
      if (!sel || !isAdmin()) return;
      const orderId = sel.dataset.orderStatus;
      const status = sel.value;
      try {
        await fetch(`/api/admin/orders/${orderId}`, {
          method: 'PATCH',
          headers: authHeaders(),
          body: JSON.stringify({ status })
        });
      } catch {
        const localOrders = JSON.parse(localStorage.getItem(STORAGE_ORDERS_KEY) || '[]');
        const t = localOrders.find(o => o.id === orderId);
        if (t) t.status = status;
        localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(localOrders));
      }
      showToast(`Order ${orderId} updated to ${status}`);
    });

    // Admin Security: Change Password + Export + Reset
    document.getElementById('admPasswordForm').addEventListener('submit', async e => {
      e.preventDefault();
      if (!isAdmin()) return;
      const currentPassword = document.getElementById('admCurrPass').value;
      const newPassword = document.getElementById('admNewPass').value;
      try {
        const res = await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ currentPassword, newPassword })
        });
        const json = await res.json();
        if (!res.ok) return showToast(json.message || 'Password update failed.');
        showToast('Admin password updated successfully!');
        e.target.reset();
      } catch {
        if (currentPassword !== getStaticAdminPass()) return showToast('Current password is incorrect.');
        localStorage.setItem('sf_v3_static_admin_pass', newPassword);
        showToast('Admin password updated!');
        e.target.reset();
      }
    });

    document.getElementById('admExportDataBtn').addEventListener('click', downloadUpdatedDataJs);
    document.getElementById('admResetDefaultsBtn').addEventListener('click', async () => {
      if (!isAdmin()) return;
      DATA = JSON.parse(JSON.stringify(DEFAULT_DATA));
      await persistStoreConfig();
      applyStoreBranding();
      renderHeroSpotlight(0);
      renderDresses();
      renderAdminDressesList();
      populateAdminStoreForm();
      showToast('Store reset to default catalog.');
    });

    // Mobile drawer
    const navToggle = document.getElementById('navToggle');
    const mobDrawer = document.getElementById('mobileDrawer');
    const mobClose = document.getElementById('mobClose');
    navToggle?.addEventListener('click', () => mobDrawer.classList.add('is-open'));
    mobClose?.addEventListener('click', () => mobDrawer.classList.remove('is-open'));
    mobDrawer?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => mobDrawer.classList.remove('is-open')));
    document.getElementById('mobAdminBtn')?.addEventListener('click', () => {
      mobDrawer?.classList.remove('is-open');
      openAdminModal('dresses');
    });
    document.getElementById('mobOrdersBtn')?.addEventListener('click', () => {
      mobDrawer?.classList.remove('is-open');
      openMyOrdersModal();
    });

    // Quick-View modal & Escape
    document.getElementById('closeQuickView').addEventListener('click', closeQuickView);
    document.getElementById('quickViewModal').addEventListener('click', e => {
      if (e.target.id === 'quickViewModal') closeQuickView();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeQuickView();
        closeBagDrawer();
        closeAuthModal();
        closeAdminModal();
        document.getElementById('myOrdersModal').classList.remove('is-open');
      }
    });
  });
})();
