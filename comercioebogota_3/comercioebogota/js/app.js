// Regional baseline (UTC-5): Bogota / Lima / Quito.
window.CEB_REGION = Object.freeze({
  locale: 'es-419',
  timeZone: 'America/Bogota',
  currency: 'COP'
});

window.CEBFormat = {
  date(value) {
    if (!value) return '-';
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return new Intl.DateTimeFormat(window.CEB_REGION.locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: window.CEB_REGION.timeZone
    }).format(d);
  },
  datetime(value) {
    if (!value) return '-';
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return new Intl.DateTimeFormat(window.CEB_REGION.locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: window.CEB_REGION.timeZone
    }).format(d);
  },
  number(value) {
    const n = Number(value || 0);
    if (!Number.isFinite(n)) return '0';
    return new Intl.NumberFormat(window.CEB_REGION.locale).format(n);
  },
  currency(value) {
    return '$' + this.number(value);
  }
};
/* ============================================================
   COMERCIO E-BOGOTÁ — Shared JS Utilities
   ============================================================ */

// â”€â”€ Toast Notifications â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function showToast(msg, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success: '✓', error: '✕', info: 'â—†' };
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span>${icons[type] || 'â—†'}</span> ${msg}`;
  container.appendChild(t);
  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transform = 'translateY(8px)';
    t.style.transition = 'all .3s';
    setTimeout(() => t.remove(), 300);
  }, duration);
}

// â”€â”€ Reveal on Scroll â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function initReveal() {
  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target); }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -30px 0px' });
  document.querySelectorAll('.reveal').forEach(el => obs.observe(el));
}

// â”€â”€ Active Nav â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function initActiveNav() {
  const current = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-menu a').forEach(a => {
    const href = a.getAttribute('href');
    if (href && (href === current || href.includes(current.replace('.html', '')))) {
      a.classList.add('active');
    }
  });
}

// â”€â”€ Form Validation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function validateField(input) {
  const group = input.closest('.form-group');
  if (!group) return true;
  const errEl = group.querySelector('.form-error');
  let valid = true;
  let msg = '';

  if (input.required && !input.value.trim()) {
    valid = false; msg = 'Este campo es obligatorio.';
  } else if (input.type === 'email' && input.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value)) {
    valid = false; msg = 'Ingresa un correo válido.';
  } else if (input.type === 'tel' && input.value && !/^[\d\s\+\-\(\)]{7,15}$/.test(input.value)) {
    valid = false; msg = 'Ingresa un teléfono válido.';
  } else if (input.dataset.minlen && input.value.length < +input.dataset.minlen) {
    valid = false; msg = `Mínimo ${input.dataset.minlen} caracteres.`;
  }

  if (errEl) { errEl.textContent = msg; errEl.classList.toggle('show', !valid); }
  group.classList.toggle('has-error', !valid);
  return valid;
}

function validateForm(form) {
  let valid = true;
  form.querySelectorAll('[required]').forEach(el => {
    if (!validateField(el)) valid = false;
  });
  // Check password match
  const pw = form.querySelector('[name="password"]');
  const pw2 = form.querySelector('[name="confirm_password"]');
  if (pw && pw2 && pw.value !== pw2.value) {
    const g = pw2.closest('.form-group');
    const e = g?.querySelector('.form-error');
    if (e) { e.textContent = 'Las contraseñas no coinciden.'; e.classList.add('show'); }
    if (g) g.classList.add('has-error');
    valid = false;
  }
  return valid;
}

// â”€â”€ Image Preview Helper â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function previewImage(file, imgEl, callback) {
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = e => {
    if (imgEl) imgEl.src = e.target.result;
    if (callback) callback(e.target.result, file);
  };
  reader.readAsDataURL(file);
}

// â”€â”€ LocalStorage helpers (simulate session) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const Store = {
  set(key, val) { try { localStorage.setItem('ceb_' + key, JSON.stringify(val)); } catch(e){} },
  get(key, def = null) {
    try { const v = localStorage.getItem('ceb_' + key); return v ? JSON.parse(v) : def; } catch(e){ return def; }
  },
  remove(key) { try { localStorage.removeItem('ceb_' + key); } catch(e){} }
};

// â”€â”€ Slug generator â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function slugify(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

// â”€â”€ Build direct negocio URL â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function buildNegocioURL(nombre) {
  const slug = slugify(nombre);
  const base = window.location.href.replace(/panel\.html.*$/, '');
  return `${base}negocio.html?empresa=${slug}`;
}

// â”€â”€ Save negocio to multi-business store â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function saveNegocioToStore(data) {
  const slug = slugify(data.nombre || '');
  if (!slug) return;
  const all = Store.get('negocios', {});
  all[slug] = { ...data, slug };
  Store.set('negocios', all);
}

// â”€â”€ Init on DOMContentLoaded â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
document.addEventListener('DOMContentLoaded', () => {
  initReveal();
  initActiveNav();
});

