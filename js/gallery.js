(function () {
  const grid = document.getElementById('galleryGrid');
  const emptyState = document.getElementById('galleryEmpty');
  const filtersContainer = document.querySelector('.gallery-filters');
  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lbImg');
  const lbCaption = document.getElementById('lbCaption');
  const lbCounter = document.getElementById('lbCounter');
  const lbOriginal = document.getElementById('lbOriginal');
  const lbClose = document.getElementById('lbClose');
  let images = [];
  let filtered = [];
  let currentIdx = 0;
  let returnFocus = null;

  // Image URLs: grid picks a 480/960px-wide thumb via srcset; the lightbox a 1600/3000px size
  const thumbUrl = (img) => 'gallery/thumbs/' + img.file;
  const thumbSrcset = (img) =>
    `gallery/thumbs/${img.file} 480w, gallery/thumbs/960/${img.file} 960w`;
  // Column width: two columns on phones, three (inside the 1100px page) from desktop up
  const THUMB_SIZES = '(min-width: 900px) 350px, 50vw';
  const originalUrl = (img) => 'gallery/' + img.file;
  const largeSrcset = (img) =>
    `gallery/large/1600/${img.file} 1600w, gallery/large/3000/${img.file} 3000w`;

  // Render in batches so the grid scales to any manifest size
  const BATCH_SIZE = 24;
  let renderedCount = 0;
  const sentinel = document.createElement('div');
  grid.after(sentinel);
  new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && renderedCount < filtered.length) appendBatch();
  }, { rootMargin: '600px' }).observe(sentinel);

  fetch('gallery/images.json')
    .then((r) => r.json())
    .then((data) => {
      images = data;
      if (!images.length) { emptyState.hidden = false; return; }
      buildFilters();
      renderGallery(images);
    })
    .catch(() => { emptyState.hidden = false; });

  function buildFilters() {
    const cats = [...new Set(images.map((i) => i.category).filter(Boolean))];
    cats.forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = cat;
      btn.dataset.filter = cat;
      btn.setAttribute('aria-pressed', 'false');
      filtersContainer.appendChild(btn);
    });
  }

  filtersContainer.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-filter]');
    if (!btn) return;
    filtersContainer.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-pressed', String(b === btn));
    });
    const cat = btn.dataset.filter;
    renderGallery(cat === 'all' ? images : images.filter((i) => i.category === cat));
  });

  function renderGallery(items) {
    filtered = items;
    grid.replaceChildren();
    renderedCount = 0;
    appendBatch();
  }

  // Real caption, or null when it's just a file name: a camera name like
  // "IMG 1026", a bare number, or the gallery's own "<Category> NN"
  const CAMERA_NAME = /^((IMG|DSC|DSCF|PXL)[\s_-]?)?\d+$/i;
  const isFileName = (img, c) =>
    CAMERA_NAME.test(c) || (img.category && new RegExp('^' + img.category + '\\s+\\d+$', 'i').test(c));
  const realCaption = (img) => {
    const c = (img.caption || '').trim();
    return c && !isFileName(img, c) ? c : null;
  };
  const describe = (img) => realCaption(img) || (img.category ? img.category + ' photo' : 'Photo');

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function appendBatch() {
    const batch = filtered.slice(renderedCount, renderedCount + BATCH_SIZE);
    batch.forEach((img, i) => {
      const idx = renderedCount + i;
      const item = el('button', 'gallery-item');
      item.type = 'button';
      item.setAttribute('aria-label', 'Open ' + describe(img));

      const thumb = el('img');
      thumb.loading = 'lazy';
      thumb.decoding = 'async';
      thumb.sizes = THUMB_SIZES;
      thumb.srcset = thumbSrcset(img);
      thumb.src = thumbUrl(img);
      thumb.alt = describe(img);
      // reserve the right box before the thumb loads (no layout shift)
      if (img.w && img.h) { thumb.width = img.w; thumb.height = img.h; }

      item.append(thumb);
      item.addEventListener('click', () => openLightbox(idx));
      grid.appendChild(item);
    });
    renderedCount += batch.length;
  }

  // Lightbox
  function openLightbox(idx) {
    returnFocus = document.activeElement;
    currentIdx = idx;
    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    updateLightbox();
    lbClose.focus();
    // Give the phone Back button/gesture something to close instead of leaving the site
    try { history.pushState({ lightbox: true }, ''); } catch (e) {}
  }

  function hideLightbox() {
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (returnFocus) returnFocus.focus();
  }

  // Close from the UI: unwind the history entry we pushed; popstate does the hiding
  function closeLightbox() {
    if (history.state && history.state.lightbox) history.back();
    else hideLightbox();
  }

  window.addEventListener('popstate', () => {
    if (lightbox.classList.contains('open')) hideLightbox();
  });

  function step(delta) {
    currentIdx = (currentIdx + delta + filtered.length) % filtered.length;
    updateLightbox();
  }

  // Display box for the image: fit 90vw × 85vh while keeping its aspect ratio
  function fitBox(img) {
    if (!img.w || !img.h) return null;
    const scale = Math.min((window.innerWidth * 0.9) / img.w, (window.innerHeight * 0.85) / img.h);
    return { w: Math.round(img.w * scale), h: Math.round(img.h * scale) };
  }

  function sizesFor(img) {
    const box = fitBox(img);
    return box ? box.w + 'px' : '90vw';
  }

  function preload(img) {
    const p = new Image();
    p.sizes = sizesFor(img);
    p.srcset = largeSrcset(img);
  }

  function updateLightbox() {
    const img = filtered[currentIdx];
    const box = fitBox(img);
    lbImg.style.width = box ? box.w + 'px' : '';
    lbImg.style.height = box ? box.h + 'px' : '';

    // Show the (already cached) thumb instantly, then swap in the sharp size once it's loaded
    lbImg.removeAttribute('srcset');
    const gridThumb = grid.children[currentIdx] && grid.children[currentIdx].querySelector('img');
    lbImg.src = (gridThumb && gridThumb.currentSrc) || thumbUrl(img);
    lbImg.alt = describe(img);
    const sharp = new Image();
    sharp.sizes = sizesFor(img);
    sharp.srcset = largeSrcset(img);
    sharp.onload = () => {
      if (filtered[currentIdx] !== img) return; // user moved on
      lbImg.sizes = sharp.sizes;
      lbImg.srcset = sharp.srcset;
      lbImg.src = sharp.currentSrc;
    };

    lbCaption.textContent = realCaption(img) || '';
    lbCounter.textContent = (currentIdx + 1) + ' / ' + filtered.length;
    lbOriginal.href = originalUrl(img);

    if (filtered.length > 1) {
      preload(filtered[(currentIdx + 1) % filtered.length]);
      preload(filtered[(currentIdx - 1 + filtered.length) % filtered.length]);
    }
  }

  window.addEventListener('resize', () => {
    if (!lightbox.classList.contains('open')) return;
    const box = fitBox(filtered[currentIdx]);
    if (!box) return;
    lbImg.style.width = box.w + 'px';
    lbImg.style.height = box.h + 'px';
  });

  lbClose.addEventListener('click', closeLightbox);
  document.getElementById('lbPrev').addEventListener('click', () => step(-1));
  document.getElementById('lbNext').addEventListener('click', () => step(1));
  lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });

  // Swipe navigation on touch screens
  let touchStartX = null;
  lightbox.addEventListener('touchstart', (e) => {
    // a second finger means pinch-zoom, not a swipe
    touchStartX = e.touches.length > 1 ? null : e.changedTouches[0].clientX;
  }, { passive: true });
  lightbox.addEventListener('touchend', (e) => {
    if (touchStartX === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    // while zoomed in, a drag pans the photo — don't change it
    if (window.visualViewport && window.visualViewport.scale > 1.01) return;
    if (Math.abs(dx) < 40) return;
    step(dx < 0 ? 1 : -1);
  }, { passive: true });

  document.addEventListener('keydown', (e) => {
    if (!lightbox.classList.contains('open')) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'Tab') trapFocus(e);
  });

  // Keep Tab cycling inside the open dialog
  function trapFocus(e) {
    const focusables = [...lightbox.querySelectorAll('button, a[href]')]
      .filter((n) => n.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
})();
