(function () {
  if (!window.CEBApi) return;

  function safeToast(msg, type) {
    var text = msg;
    if (Array.isArray(text)) {
      text = text.join('; ');
    } else if (text && typeof text === 'object') {
      text = text.message || text.detail || JSON.stringify(text);
    }
    text = String(text || 'Operacion realizada');

    if (typeof window.showToast === 'function') {
      window.showToast(text, type || 'info');
    } else {
      alert(text);
    }
  }

  function pageName() {
    return (location.pathname.split('/').pop() || '').toLowerCase();
  }

  function formValue(selector) {
    var el = document.querySelector(selector);
    return el ? el.value : '';
  }

  function storeRef() {
    try {
      return typeof Store !== 'undefined' ? Store : null;
    } catch (e) {
      return null;
    }
  }

  function fmtDate(raw) {
    if (!raw) return '-';
    var d = new Date(raw);
    if (Number.isNaN(d.getTime())) {
      if (typeof raw === 'string' && raw.indexOf('T') > -1) return raw.split('T')[0];
      return String(raw);
    }
    if (window.CEBFormat && typeof window.CEBFormat.date === 'function') return window.CEBFormat.date(d);
    return d.toLocaleDateString('es-419');
  }

  function fmtDateTime(raw) {
    if (!raw) return '-';
    var d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    if (window.CEBFormat && typeof window.CEBFormat.datetime === 'function') return window.CEBFormat.datetime(d);
    return d.toLocaleString('es-419');
  }

  function planLabelFromStatus(status) {
    var st = String(status || '').toLowerCase();
    if (st === 'trial') return 'Prueba';
    if (st === 'pending') return 'Pendiente';
    if (st === 'active') return 'Activo';
    if (st === 'expired') return 'Vencido';
    if (st === 'cancelled') return 'Cancelado';
    return 'Sin plan';
  }

  function statusText(status) {
    var st = String(status || '').toLowerCase();
    if (st === 'active') return 'Activo';
    if (st === 'pending') return 'Pendiente';
    if (st === 'expired') return 'Vencido';
    if (st === 'trial') return 'Prueba';
    if (st === 'cancelled') return 'Cancelado';
    return 'Sin plan';
  }

  function statusClass(status) {
    var st = String(status || '').toLowerCase();
    if (st === 'active') return 's-act';
    if (st === 'pending') return 's-pen';
    if (st === 'expired' || st === 'cancelled') return 's-exp';
    if (st === 'trial') return 's-fre';
    return 'badge-muted';
  }


  function backendOrigin() {
    var base = (window.CEBApi && window.CEBApi.baseUrl) || localStorage.getItem('ceb_api_base') || 'http://127.0.0.1:8000/api/v1';
    return String(base).replace(/\/?api\/v1\/?$/i, '');
  }

  function resolveMediaUrl(path) {
    var raw = String(path || '').trim();
    if (!raw) return '';

    if (/^https?:\/\//i.test(raw)) {
      try {
        var url = new URL(raw);
        var host = String(url.hostname || '').toLowerCase();
        var port = String(url.port || '');
        if ((host === '127.0.0.1' || host === 'localhost') && port === '5500' && String(url.pathname || '').toLowerCase().indexOf('/uploads/') === 0) {
          return backendOrigin() + url.pathname;
        }
      } catch (e) {
        // ignore parse errors
      }
      return raw;
    }

    if (/^(data:|blob:)/i.test(raw)) return raw;

    var normalized = raw.charAt(0) === '/' ? raw : '/' + raw;
    if (normalized.toLowerCase().indexOf('/uploads/') === 0) {
      return backendOrigin() + normalized;
    }
    return normalized;
  }

  async function setupRegistro() {
    var form = document.getElementById('mainForm');
    if (!form) return;

    form.addEventListener(
      'submit',
      async function (e) {
        e.preventDefault();
        e.stopImmediatePropagation();

        if (typeof window.validateForm === 'function' && !window.validateForm(form)) {
          safeToast('Revisa los campos requeridos.', 'error');
          var firstError = form.querySelector('.has-error');
          if (firstError && typeof firstError.scrollIntoView === 'function') {
            firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          return;
        }

        var terms = document.getElementById('termsCheck');
        if (terms && !terms.checked) {
          safeToast('Debes aceptar los terminos y condiciones.', 'error');
          return;
        }

        var body = {
          full_name: formValue('[name="nombre"]').trim() || formValue('[name="negocio"]').trim() || 'Usuario',
          email: formValue('[name="email"]').trim(),
          password: formValue('[name="password"]'),
          business_name: formValue('[name="negocio"]').trim(),
          phone: formValue('[name="telefono"]').trim(),
          address: formValue('[name="direccion"]').trim(),
          locality: formValue('[name="localidad"]').trim(),
          category: formValue('[name="categoria"]').trim(),
          description: formValue('[name="descripcion"]').trim(),
        };

        if (!body.email || !body.password || !body.business_name) {
          safeToast('Completa los datos obligatorios del registro.', 'error');
          var firstError2 = form.querySelector('.has-error');
          if (firstError2 && typeof firstError2.scrollIntoView === 'function') {
            firstError2.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          return;
        }

        try {
          await window.CEBApi.register(body);
          var store = storeRef();
          if (store) {
            store.set('user', {
              email: body.email,
              nombre: body.business_name || body.full_name,
              plan: 'GRATIS',
              loggedIn: false,
            });
          }

          var successEmail = document.getElementById('successEmail');
          if (successEmail) successEmail.textContent = body.email;

          var registroForm = document.getElementById('registroForm');
          var regSuccess = document.getElementById('regSuccess');
          if (registroForm) registroForm.style.display = 'none';
          if (regSuccess) regSuccess.style.display = 'block';
          safeToast('Registro exitoso. Cuenta creada en backend.', 'success');
        } catch (err) {
          var msg = String((err && err.message) || 'No fue posible registrar.');
          if (/failed to fetch|networkerror|no hay conexion|load failed/i.test(msg)) {
            msg = 'Backend sin respuesta en 127.0.0.1:8000. Ejecuta START_CEB.bat y reintenta.';
          }
          safeToast(msg, 'error');
        }
      },
      true,
    );
  }

  async function syncBusinessFromApi() {
    var biz = await window.CEBApi.getBusiness();
    if (!biz) return;

    var store = storeRef();
    if (store) {
      var negocioCache = {
        nombre: biz.name,
        email: store.get('user', {}).email || '',
        dir: biz.address,
        localidad: biz.locality,
        categoria: biz.category,
        descripcion: biz.description,
        wp: biz.whatsapp,
        instagram: biz.instagram,
        facebook: biz.facebook,
        youtube: biz.youtube,
        logo: resolveMediaUrl(biz.logo_path),
        domicilios: biz.has_delivery,
        horario: {},
        plan: store.get('user', {}).plan || 'ACTIVO',
      };
      store.set('negocio', negocioCache);

      var rawSlug = String(biz.slug || biz.name || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
      if (rawSlug) {
        var all = store.get('negocios', {}) || {};
        all[rawSlug] = Object.assign({}, negocioCache, { slug: rawSlug, logo: negocioCache.logo });
        store.set('negocios', all);
      }
    }

    if (document.getElementById('negNombre')) document.getElementById('negNombre').value = biz.name || '';
    if (document.getElementById('negEmail')) {
      var store2 = storeRef();
      document.getElementById('negEmail').value = (store2 && store2.get('user', {}).email) || '';
    }
    if (document.getElementById('negDir')) document.getElementById('negDir').value = biz.address || '';
    if (document.getElementById('negLocalidad')) document.getElementById('negLocalidad').value = biz.locality || '';
    if (document.getElementById('negCategoria')) document.getElementById('negCategoria').value = biz.category || '';
    if (document.getElementById('negDesc')) document.getElementById('negDesc').value = biz.description || '';
    if (document.getElementById('negWp')) document.getElementById('negWp').value = biz.whatsapp || '';
    if (document.getElementById('negIg')) document.getElementById('negIg').value = biz.instagram || '';
    if (document.getElementById('negFb')) document.getElementById('negFb').value = biz.facebook || '';
    if (document.getElementById('negYt')) document.getElementById('negYt').value = biz.youtube || '';
    if (document.getElementById('domicilios')) document.getElementById('domicilios').checked = !!biz.has_delivery;
  }

  async function syncPromosFromApi() {
    var promos = await window.CEBApi.listPromotions();
    var store = storeRef();
    if (store) {
      store.set(
        'promos',
        promos.map(function (p) {
          return {
            id: p.id,
            titulo: p.title,
            contenido: p.content_html,
            img: resolveMediaUrl(p.image_path || ''),
            fecha: p.published_at || p.starts_at || '',
            estado: (p.status || '').toUpperCase(),
            publicado: p.published_at || '',
          };
        }),
      );
    }

    var list = document.getElementById('promoList');
    if (!list || typeof window.renderPromoItem !== 'function') return;
    list.innerHTML = '';

    var store2 = storeRef();
    var localPromos = (store2 && store2.get('promos', [])) || [];
    localPromos.forEach(function (p) {
      window.renderPromoItem(p);
    });
  }

  async function setupPanel() {
    if (!document.getElementById('loginForm')) return;

    var originalLoadPanel = typeof window.loadPanel === 'function' ? window.loadPanel : null;

    function forcePanelLogin(reason) {
      var store = storeRef();
      if (store) {
        var current = store.get('user');
        if (current) {
          current.loggedIn = false;
          store.set('user', current);
        }
      }

      window.CEBApi.setToken('');
      if (document.getElementById('panelScreen')) document.getElementById('panelScreen').style.display = 'none';
      if (document.getElementById('loginScreen')) document.getElementById('loginScreen').style.display = 'flex';
      if (document.getElementById('navUserItem')) document.getElementById('navUserItem').style.display = 'none';
      if (reason) safeToast(reason, 'info');
    }

    function isAuthError(err) {
      var msg = String((err && err.message) || '').toLowerCase();
      return msg.indexOf('not authenticated') >= 0 || msg.indexOf('token invalido') >= 0 || msg.indexOf('usuario no activo') >= 0;
    }

    function ensurePanelHasApiToken(showMessage) {
      if (window.CEBApi.getToken()) return true;
      forcePanelLogin(showMessage ? 'Tu sesion no estaba conectada al backend. Inicia sesion nuevamente.' : '');
      return false;
    }

    if (originalLoadPanel) {
      window.loadPanel = function (user) {
        if (!ensurePanelHasApiToken(false)) return;
        originalLoadPanel(user);
      };
    }

    window.doLogin = async function () {
      var email = formValue('#loginEmail').trim();
      var password = formValue('#loginPw');
      if (!email || !password) {
        safeToast('Ingresa usuario y contrasena.', 'error');
        return;
      }

      try {
        var res = await window.CEBApi.login({ email: email, password: password });
        window.CEBApi.setToken(res.access_token);

        var store = storeRef();
        if (store) {
          store.set('user', {
            email: res.user.email,
            nombre: res.user.full_name,
            plan: 'ACTIVO',
            loggedIn: true,
          });
        }

        if (typeof window.loadPanel === 'function') {
          var store2 = storeRef();
          window.loadPanel(store2 ? store2.get('user') : res.user);
        }
        await syncBusinessFromApi();
        await syncPromosFromApi();
        safeToast('Sesion iniciada con backend.', 'success');
      } catch (err) {
        var errEl = document.getElementById('loginError');
        if (errEl) errEl.style.display = 'flex';
        safeToast(err.message || 'No fue posible iniciar sesion.', 'error');
      }
    };

    window.doRecover = async function () {
      var tab = window.currentRecTab || 'contrasena';
      var identifier = tab === 'usuario' ? formValue('#recNegocio') : tab === 'contrasena' ? formValue('#recEmail') : formValue('#recCuenta');
      try {
        await window.CEBApi.recover({ recovery_type: tab, identifier: identifier || 'n/a' });
        if (document.getElementById('recSuccess')) document.getElementById('recSuccess').style.display = 'flex';
        safeToast('Solicitud de recuperacion enviada.', 'success');
      } catch (err) {
        safeToast(err.message || 'No fue posible recuperar.', 'error');
      }
    };

    window.guardarNegocio = async function () {
      var store = storeRef();
      var payload = {
        name: formValue('#negNombre').trim(),
        address: formValue('#negDir'),
        locality: formValue('#negLocalidad'),
        category: formValue('#negCategoria'),
        description: formValue('#negDesc'),
        whatsapp: formValue('#negWp'),
        instagram: formValue('#negIg'),
        facebook: formValue('#negFb'),
        youtube: formValue('#negYt'),
        has_delivery: !!(document.getElementById('domicilios') && document.getElementById('domicilios').checked),
        logo_path: (store && store.get('negLogoTemp', '')) || '',
        published: false,
        hours: [
          { day_of_week: 0, is_open: true, open_time: '08:00:00', close_time: '18:00:00' },
          { day_of_week: 1, is_open: true, open_time: '08:00:00', close_time: '18:00:00' },
        ],
      };
      if (!payload.name) {
        safeToast('El nombre del negocio es obligatorio.', 'error');
        return;
      }
      try {
        await window.CEBApi.upsertBusiness(payload);
        await syncBusinessFromApi();
        safeToast('Negocio guardado en backend.', 'success');
      } catch (err) {
        if (isAuthError(err)) {
          forcePanelLogin('Tu sesion vencio. Inicia sesion nuevamente para guardar tu negocio.');
          return;
        }
        safeToast(err.message || 'No fue posible guardar negocio.', 'error');
      }
    };

    var promoImgInput = document.getElementById('promoImgInput');
    if (promoImgInput) {
      promoImgInput.addEventListener('change', async function () {
        var file = promoImgInput.files && promoImgInput.files[0];
        var store = storeRef();
        var prev = document.getElementById('promoImgPreview');
        var nameEl = document.getElementById('promoImgName');

        if (!file) {
          if (store) store.set('promoImagePathTemp', '');
          return;
        }

        try {
          var fd = new FormData();
          fd.append('file', file);
          var uploaded = await window.CEBApi.uploadPromotionImage(fd);
          var uploadedPath = uploaded && uploaded.file_path ? String(uploaded.file_path) : '';
          if (!uploadedPath) throw new Error('No se recibio ruta de imagen');

          if (store) store.set('promoImagePathTemp', uploadedPath);
          if (prev) {
            prev.src = resolveMediaUrl(uploadedPath);
            prev.style.display = 'block';
          }
          if (nameEl) {
            nameEl.textContent = file.name + ' (subida)';
            nameEl.style.display = 'block';
          }
          safeToast('Imagen de promocion cargada.', 'success');
        } catch (err) {
          if (store) store.set('promoImagePathTemp', '');
          if (isAuthError(err)) {
            forcePanelLogin('Tu sesion vencio. Inicia sesion nuevamente para subir imagenes.');
            return;
          }
          safeToast(err.message || 'No fue posible cargar la imagen de la promocion.', 'error');
        }
      });
    }

    window.crearPromocion = async function () {
      var title = formValue('#promoTitulo').trim();
      var content = (document.getElementById('promoEditor') || {}).innerHTML || '';
      var imgEl = document.getElementById('promoImgPreview');
      var store = storeRef();
      var uploadedPath = (store && store.get('promoImagePathTemp', '')) || '';
      var imagePath = uploadedPath;
      if (!imagePath && imgEl && imgEl.src && imgEl.style.display !== 'none' && !/^data:/i.test(imgEl.src)) {
        imagePath = imgEl.src;
      }

      if (!title || !content || content === '<br>') {
        safeToast('Completa titulo y contenido.', 'error');
        return;
      }

      try {
        await window.CEBApi.createPromotion({ title: title, content_html: content, image_path: imagePath });
        await syncPromosFromApi();
        if (store) store.set('promoImagePathTemp', '');
        if (imgEl) {
          imgEl.removeAttribute('src');
          imgEl.style.display = 'none';
        }
        if (document.getElementById('promoImgName')) {
          document.getElementById('promoImgName').textContent = '';
          document.getElementById('promoImgName').style.display = 'none';
        }
        if (promoImgInput) promoImgInput.value = '';
        safeToast('Promocion creada en backend.', 'success');
      } catch (err) {
        if (isAuthError(err)) {
          forcePanelLogin('Tu sesion vencio. Inicia sesion nuevamente para crear promociones.');
          return;
        }
        safeToast(err.message || 'No fue posible crear promocion.', 'error');
      }
    };

    window.publicarPromo = async function (id) {
      try {
        await window.CEBApi.publishPromotion(id);
        await syncPromosFromApi();
        safeToast('Promocion publicada.', 'success');
      } catch (err) {
        if (isAuthError(err)) {
          forcePanelLogin('Tu sesion vencio. Inicia sesion nuevamente para publicar promociones.');
          return;
        }
        safeToast(err.message || 'No fue posible publicar.', 'error');
      }
    };

    window.relanzarPromo = async function (id) {
      try {
        await window.CEBApi.relaunchPromotion(id);
        await syncPromosFromApi();
        safeToast('Promocion relanzada.', 'success');
      } catch (err) {
        if (isAuthError(err)) {
          forcePanelLogin('Tu sesion vencio. Inicia sesion nuevamente para relanzar promociones.');
          return;
        }
        safeToast(err.message || 'No fue posible relanzar.', 'error');
      }
    };

    window.activarCodigo = async function () {
      var rawCode = formValue('#promoCodeInput').trim();
      var code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!code) {
        safeToast('Ingresa un codigo.', 'error');
        return;
      }
      if (code.length < 4) {
        safeToast('El codigo no es valido.', 'error');
        return;
      }
      try {
        await window.CEBApi.activateCode({ code: code });

        var today = new Date();
        var expires = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
        var trialLabel = 'TRIAL 30 DIAS';

        var store = storeRef();
        if (store) {
          var u = store.get('user', {}) || {};
          u.plan = trialLabel;
          store.set('user', u);
        }

        if (document.getElementById('promoCodeInput')) document.getElementById('promoCodeInput').value = '';
        if (document.getElementById('planNombre')) document.getElementById('planNombre').textContent = trialLabel;
        if (document.getElementById('sbPlan')) document.getElementById('sbPlan').textContent = trialLabel;
        if (document.getElementById('planBadge')) document.getElementById('planBadge').textContent = trialLabel;
        if (document.getElementById('planImagenes')) document.getElementById('planImagenes').textContent = '10';
        if (document.getElementById('planPromos')) document.getElementById('planPromos').textContent = '4';
        if (document.getElementById('planValor')) document.getElementById('planValor').textContent = '$0';
        if (document.getElementById('planActivacion')) document.getElementById('planActivacion').textContent = fmtDate(today);
        if (document.getElementById('planVencimiento')) document.getElementById('planVencimiento').textContent = fmtDate(expires);

        safeToast('Codigo promocional activado correctamente.', 'success');
      } catch (err) {
        if (isAuthError(err)) {
          forcePanelLogin('Tu sesion vencio. Inicia sesion nuevamente para activar codigos.');
          return;
        }
        safeToast(err.message || 'No fue posible activar codigo.', 'error');
      }
    };

    window.actualizarSuscripcion = async function () {
      try {
        var selected = document.querySelector('input[name=planSel]:checked');
        var months = selected ? selected.value : '1';
        var plans = await window.CEBApi.listPlans();
        var plan =
          plans.find(function (p) {
            return String(p.months) === String(months);
          }) || plans[0];
        if (!plan) {
          safeToast('No hay planes disponibles.', 'error');
          return;
        }

        await window.CEBApi.upgradeSubscription({ plan_id: plan.id, payment_method: 'manual', notes: 'Desde panel cliente' });
        safeToast('Solicitud enviada para aprobacion.', 'success');
      } catch (err) {
        if (isAuthError(err)) {
          forcePanelLogin('Tu sesion vencio. Inicia sesion nuevamente para actualizar la suscripcion.');
          return;
        }
        safeToast(err.message || 'No fue posible actualizar suscripcion.', 'error');
      }
    };

    window.doLogout = function () {
      var store = storeRef();
      if (store) {
        var current = store.get('user');
        if (current) {
          current.loggedIn = false;
          store.set('user', current);
        }
      }
      window.CEBApi.setToken('');
      if (document.getElementById('panelScreen')) document.getElementById('panelScreen').style.display = 'none';
      if (document.getElementById('loginScreen')) document.getElementById('loginScreen').style.display = 'flex';
      if (document.getElementById('navUserItem')) document.getElementById('navUserItem').style.display = 'none';
      safeToast('Sesion cerrada.', 'info');
    };

    if (document.getElementById('panelScreen') && document.getElementById('panelScreen').style.display !== 'none') {
      if (!ensurePanelHasApiToken(true)) return;
      try {
        await syncBusinessFromApi();
        await syncPromosFromApi();
      } catch (err) {
        if (isAuthError(err)) {
          forcePanelLogin('Tu sesion local no estaba autenticada contra el backend. Inicia sesion otra vez.');
          return;
        }
      }
    }
  }

  async function setupAdmin() {
    if (!document.getElementById('adminLogin')) return;

    var adminState = {
      currentAdmin: null,
      filter: 'todos',
      businesses: [],
      clients: [],
      promotions: [],
      pendingReceipts: [],
      admins: [],
    };

    function businessById(id) {
      var bid = String(id || '');
      for (var i = 0; i < adminState.businesses.length; i += 1) {
        if (String(adminState.businesses[i].id) === bid) return adminState.businesses[i];
      }
      return null;
    }

    function renderPending(rows) {
      var body = document.getElementById('bPendientes');
      var empty = document.getElementById('emPend');
      var count = document.getElementById('penCount');
      if (!body) return;

      var list = rows || [];
      if (count) count.textContent = String(list.length);
      if (!list.length) {
        body.innerHTML = '';
        if (empty) empty.style.display = 'block';
        return;
      }

      if (empty) empty.style.display = 'none';
      body.innerHTML = list
        .map(function (r) {
          var biz = businessById(r.business_id);
          var bizLabel = biz ? biz.name : String(r.business_id || '').slice(0, 8);
          return (
            '<tr>' +
            '<td><div class="tn">' + bizLabel + '</div><div class="tm">' + (biz ? biz.owner_email : '') + '</div></td>' +
            '<td class="tmo">' + String(r.plan_id || '').slice(0, 8) + '</td>' +
            '<td style="font-weight:600;color:var(--gold-light)">' +
            ((window.CEBFormat && typeof window.CEBFormat.currency === 'function')
              ? window.CEBFormat.currency(Number(r.amount_cop || 0))
              : '$' + Number(r.amount_cop || 0).toLocaleString('es-419')) +
            '</td>' +
            '<td class="tm">' + (r.payment_method || '') + '</td>' +
            '<td class="tm">' + fmtDateTime(r.submitted_at) + '</td>' +
            '<td><div class="tact">' +
            '<button class="ab suc" onclick="window.__adminApprove(\'' + r.id + '\')">Aprobar</button>' +
            '<button class="ab dan" onclick="window.__adminReject(\'' + r.id + '\')">Rechazar</button>' +
            '</div></td>' +
            '</tr>'
          );
        })
        .join('');
    }

    function renderBusinesses() {
      var body = document.getElementById('bNegocios');
      var empty = document.getElementById('emNegocios');
      var input = document.getElementById('qNegocios');
      var q = input ? String(input.value || '').toLowerCase().trim() : '';
      if (!body) return;

      var rows = adminState.businesses.slice();
      if (adminState.filter !== 'todos') {
        rows = rows.filter(function (r) {
          var st = String(r.subscription_status || '').toLowerCase();
          if (adminState.filter === 'gratis') return st === 'trial';
          if (adminState.filter === 'vencido') return st === 'expired' || st === 'cancelled';
          return st === adminState.filter;
        });
      }

      if (q) {
        rows = rows.filter(function (r) {
          return (
            String(r.name || '').toLowerCase().indexOf(q) >= 0 ||
            String(r.owner_email || '').toLowerCase().indexOf(q) >= 0 ||
            String(r.locality || '').toLowerCase().indexOf(q) >= 0 ||
            String(r.category || '').toLowerCase().indexOf(q) >= 0
          );
        });
      }

      if (!rows.length) {
        body.innerHTML = '';
        if (empty) empty.style.display = 'block';
        return;
      }

      if (empty) empty.style.display = 'none';
      body.innerHTML = rows
        .map(function (r) {
          return (
            '<tr>' +
            '<td><div class="tn">' + (r.name || '') + '</div><div class="tm">' + (r.owner_email || '') + '</div></td>' +
            '<td class="tm">' + (r.category || '-') + '</td>' +
            '<td class="tm">' + (r.locality || '-') + '</td>' +
            '<td class="tmo">' + (r.subscription_plan || planLabelFromStatus(r.subscription_status)) + '</td>' +
            '<td><span class="badge ' + statusClass(r.subscription_status) + '" style="font-size:.63rem">' + statusText(r.subscription_status) + '</span></td>' +
            '<td class="tm">' + fmtDate(r.subscription_expires_at) + '</td>' +
            '<td><div class="tact">' +
            '<button class="ab" onclick="window.__openBusiness(\'' + (r.slug || '') + '\')">Ver</button>' +
            '</div></td>' +
            '</tr>'
          );
        })
        .join('');
    }

    function renderClients() {
      var body = document.getElementById('bUsuarios');
      var input = document.getElementById('qUsuarios');
      var q = input ? String(input.value || '').toLowerCase().trim() : '';
      if (!body) return;

      var rows = adminState.clients.slice();
      if (q) {
        rows = rows.filter(function (r) {
          return (
            String(r.email || '').toLowerCase().indexOf(q) >= 0 ||
            String(r.full_name || '').toLowerCase().indexOf(q) >= 0 ||
            String(r.business_name || '').toLowerCase().indexOf(q) >= 0
          );
        });
      }

      body.innerHTML = rows
        .map(function (r) {
          var status = r.is_active ? (r.subscription_status || 'active') : 'cancelled';
          return (
            '<tr>' +
            '<td><div class="tn">' + (r.email || '') + '</div></td>' +
            '<td>' + (r.business_name || '-') + '</td>' +
            '<td class="tm">' + fmtDate(r.created_at) + '</td>' +
            '<td><span class="badge ' + statusClass(status) + '" style="font-size:.63rem">' + statusText(status) + '</span></td>' +
            '<td><div class="tact">' +
            (r.business_id ? '<button class="ab" onclick="window.__openBusinessByClient(\'' + r.id + '\')">Ver negocio</button>' : '<span class="tm">Sin negocio</span>') +
            '</div></td>' +
            '</tr>'
          );
        })
        .join('');
    }

    function renderPromotions() {
      var body = document.getElementById('bPromos');
      var empty = document.getElementById('emPromos');
      if (!body) return;

      var rows = adminState.promotions || [];
      if (!rows.length) {
        body.innerHTML = '';
        if (empty) empty.style.display = 'block';
        return;
      }

      if (empty) empty.style.display = 'none';
      body.innerHTML = rows
        .map(function (r) {
          return (
            '<tr>' +
            '<td class="tn">' + (r.business_name || '-') + '</td>' +
            '<td>' + (r.title || '') + '</td>' +
            '<td class="tm">' + fmtDate(r.published_at || r.created_at) + '</td>' +
            '<td><span class="badge ' + statusClass(r.status) + '" style="font-size:.63rem">' + statusText(r.status) + '</span></td>' +
            '<td><div class="tact"><button class="ab" onclick="window.__openBusiness(\'' + (r.business_slug || '') + '\')">Ver negocio</button></div></td>' +
            '</tr>'
          );
        })
        .join('');
    }

    function renderAdminUsers(rows) {
      var body = document.getElementById('bAdminUsers');
      if (!body) return;

      var list = rows || [];
      if (!list.length) {
        body.innerHTML = '<tr><td colspan="5" class="tm">Sin administradores registrados.</td></tr>';
        return;
      }

      body.innerHTML = list
        .map(function (u) {
          var isCurrent = adminState.currentAdmin && String(adminState.currentAdmin.id) === String(u.id);
          return (
            '<tr>' +
            '<td>' + (u.full_name || '') + '</td>' +
            '<td class="tm">' + (u.email || '') + '</td>' +
            '<td>' + (u.is_email_verified ? '<span class="badge badge-green">Verificado</span>' : '<span class="badge badge-red">Pendiente</span>') + '</td>' +
            '<td class="tm">' + (u.role || '') + '</td>' +
            '<td>' +
            (isCurrent
              ? '<span class="tm">Sesion actual</span>'
              : '<button class="ab dan" onclick="window.__deleteAdmin(\'' + u.id + '\',\'' + String((u.full_name || '').replace(/'/g, '')) + '\')">Eliminar</button>') +
            '</td>' +
            '</tr>'
          );
        })
        .join('');
    }

    async function loadAdminData() {
      try {
        var responses = await Promise.all([
          window.CEBApi.adminDashboard(),
          window.CEBApi.adminReceipts('pending'),
          window.CEBApi.adminListBusinesses(),
          window.CEBApi.adminListClients(),
          window.CEBApi.adminListPromotions(),
          window.CEBApi.adminListUsers(),
        ]);

        var dashboard = responses[0] || {};
        adminState.pendingReceipts = responses[1] || [];
        adminState.businesses = responses[2] || [];
        adminState.clients = responses[3] || [];
        adminState.promotions = responses[4] || [];
        adminState.admins = responses[5] || [];

        if (document.getElementById('k-total')) document.getElementById('k-total').textContent = dashboard.total_businesses || 0;
        if (document.getElementById('k-act')) document.getElementById('k-act').textContent = dashboard.active_subscriptions || 0;
        if (document.getElementById('k-pen')) document.getElementById('k-pen').textContent = dashboard.pending_receipts || 0;
        if (document.getElementById('k-ing')) document.getElementById('k-ing').textContent = '-';
        if (document.getElementById('sbNegocios')) document.getElementById('sbNegocios').textContent = dashboard.total_businesses || 0;
        if (document.getElementById('sbPendientes')) document.getElementById('sbPendientes').textContent = dashboard.pending_receipts || 0;

        renderPending(adminState.pendingReceipts);
        renderBusinesses();
        renderClients();
        renderPromotions();
        renderAdminUsers(adminState.admins);
      } catch (err) {
        safeToast(err.message || 'No fue posible cargar datos admin.', 'error');
      }
    }

    window.renderNegocios = renderBusinesses;
    window.renderUsuarios = renderClients;
    window.renderPromos = renderPromotions;
    window.setFilter = function (f, el) {
      adminState.filter = f || 'todos';
      var tabs = document.querySelectorAll('.ftab');
      tabs.forEach(function (tab) {
        tab.classList.remove('active');
      });
      if (el) el.classList.add('active');
      renderBusinesses();
    };

    function bindGlobalName(name) {
      try {
        window.eval(name + ' = window.' + name);
      } catch (e) {
        // no-op
      }
    }
    bindGlobalName('renderNegocios');
    bindGlobalName('renderUsuarios');
    bindGlobalName('renderPromos');
    bindGlobalName('setFilter');

    window.__openBusiness = function (slug) {
      var clean = String(slug || '').trim();
      if (!clean) {
        safeToast('Este negocio aun no tiene URL publica.', 'info');
        return;
      }
      window.open('negocio.html?empresa=' + encodeURIComponent(clean), '_blank');
    };

    window.__openBusinessByClient = function (clientId) {
      var cid = String(clientId || '');
      var row = null;
      for (var i = 0; i < adminState.clients.length; i += 1) {
        if (String(adminState.clients[i].id) === cid) {
          row = adminState.clients[i];
          break;
        }
      }
      if (!row || !row.business_id) {
        safeToast('El cliente no tiene negocio asociado.', 'info');
        return;
      }
      var biz = null;
      for (var j = 0; j < adminState.businesses.length; j += 1) {
        if (String(adminState.businesses[j].id) === String(row.business_id)) {
          biz = adminState.businesses[j];
          break;
        }
      }
      if (!biz || !biz.slug) {
        safeToast('Negocio sin slug publico.', 'info');
        return;
      }
      window.__openBusiness(biz.slug);
    };

    window.__adminApprove = async function (id) {
      try {
        await window.CEBApi.adminApproveReceipt(id);
        safeToast('Recaudo aprobado.', 'success');
        await loadAdminData();
      } catch (err) {
        safeToast(err.message || 'No fue posible aprobar.', 'error');
      }
    };

    window.__adminReject = async function (id) {
      try {
        await window.CEBApi.adminRejectReceipt(id, 'Rechazado desde panel admin');
        safeToast('Recaudo rechazado.', 'info');
        await loadAdminData();
      } catch (err) {
        safeToast(err.message || 'No fue posible rechazar.', 'error');
      }
    };

    window.__deleteAdmin = async function (id, name) {
      var who = name || 'este administrador';
      if (!confirm('¿Eliminar ' + who + '?')) return;

      try {
        await window.CEBApi.adminDeleteUser(id);
        safeToast('Administrador eliminado correctamente.', 'success');
        await loadAdminData();
      } catch (err) {
        safeToast(err.message || 'No fue posible eliminar administrador.', 'error');
      }
    };

    window.crearAdminUsuario = async function () {
      var fullName = formValue('#newAdminName').trim();
      var email = formValue('#newAdminEmail').trim().toLowerCase();
      var password = formValue('#newAdminPassword');

      if (!fullName || !email || !password) {
        safeToast('Completa nombre, correo y contrasena para crear el administrador.', 'error');
        return;
      }

      try {
        await window.CEBApi.adminCreateUser({ full_name: fullName, email: email, password: password });
        if (document.getElementById('newAdminName')) document.getElementById('newAdminName').value = '';
        if (document.getElementById('newAdminEmail')) document.getElementById('newAdminEmail').value = '';
        if (document.getElementById('newAdminPassword')) document.getElementById('newAdminPassword').value = '';
        safeToast('Administrador creado correctamente.', 'success');
        await loadAdminData();
      } catch (err) {
        safeToast(err.message || 'No fue posible crear administrador.', 'error');
      }
    };

    window.doLogin = async function () {
      var identifier = formValue('#adminUser').trim();
      var password = formValue('#adminPw');

      if (!identifier || !password) {
        safeToast('Ingresa usuario/correo y contrasena.', 'error');
        return;
      }

      try {
        var res = await window.CEBApi.adminLogin({ identifier: identifier, password: password });
        window.CEBApi.setAdminToken(res.access_token);
        adminState.currentAdmin = res.user;

        if (document.getElementById('adminErr')) document.getElementById('adminErr').style.display = 'none';
        if (document.getElementById('adminLogin')) document.getElementById('adminLogin').style.display = 'none';
        if (document.getElementById('adminPanel')) document.getElementById('adminPanel').style.display = 'block';
        if (document.getElementById('tbUser')) document.getElementById('tbUser').textContent = res.user.email;

        await loadAdminData();
        safeToast('Sesion admin iniciada.', 'success');
      } catch (err) {
        if (document.getElementById('adminErr')) document.getElementById('adminErr').style.display = 'flex';
        safeToast(err.message || 'No fue posible iniciar sesion admin.', 'error');
      }
    };

    window.doLogout = function () {
      window.CEBApi.setAdminToken('');
      adminState.currentAdmin = null;
      adminState.businesses = [];
      adminState.clients = [];
      adminState.promotions = [];
      adminState.pendingReceipts = [];
      adminState.admins = [];
      if (document.getElementById('adminPanel')) document.getElementById('adminPanel').style.display = 'none';
      if (document.getElementById('adminLogin')) document.getElementById('adminLogin').style.display = 'flex';
      safeToast('Sesion cerrada.', 'info');
    };

    bindGlobalName('doLogin');
    bindGlobalName('doLogout');
    bindGlobalName('crearAdminUsuario');
  }

  async function bootstrap() {
    var page = pageName();
    if (page === 'registro.html') await setupRegistro();
    if (page === 'panel.html') await setupPanel();
    if (page === 'admin.html') await setupAdmin();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();





