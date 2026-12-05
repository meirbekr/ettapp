// Обёртка над API бэкенда. Если сервер недоступен, работает демо-сервер из mock.js.
window.API = (function () {
  const cfg = window.ETT_CONFIG || {};
  const st = { mode: 'live', base: (cfg.api || '').replace(/\/$/, ''), token: '', user: null };
  try { st.token = localStorage.getItem('ett-token') || ''; st.user = JSON.parse(localStorage.getItem('ett-user') || 'null'); } catch (e) {}

  async function init() {
    if (cfg.api === 'demo' || location.protocol === 'file:' || /[?&]demo\b/.test(location.search)) { st.mode = 'demo'; return; }
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(st.base + '/api/catalog', { signal: ctl.signal });
      clearTimeout(t);
      // Хостинг без бэкенда (например, обычный cPanel) может ответить 404 или своей
      // HTML-страницей с кодом 200. Живой режим только если пришёл настоящий каталог.
      if (!r.ok) throw new Error(r.status);
      const data = await r.json();
      if (!data || !Array.isArray(data.species)) throw new Error('not an API');
    } catch (e) { st.mode = 'demo'; }
  }

  async function req(method, path, body) {
    if (st.mode === 'demo') {
      try { return await Mock.handle(method, path, body, st.token); }
      catch (e) { if (e.status === 401) setSession('', null); throw e; }
    }
    const h = {};
    if (st.token) h.Authorization = 'Bearer ' + st.token;
    let b;
    if (body instanceof FormData) b = body;
    else if (body !== undefined) { b = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
    let r;
    try { r = await fetch(st.base + path, { method, headers: h, body: b }); }
    catch (e) { const x = new Error('net'); x.status = 0; throw x; }
    if (r.status === 204) return null;
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      if (r.status === 401) setSession('', null);
      const x = new Error((data && data.error) || ('HTTP ' + r.status));
      x.status = r.status; throw x;
    }
    return data;
  }

  function setSession(token, user) {
    st.token = token || ''; st.user = user || null;
    try {
      if (token) { localStorage.setItem('ett-token', token); localStorage.setItem('ett-user', JSON.stringify(user)); }
      else { localStorage.removeItem('ett-token'); localStorage.removeItem('ett-user'); }
    } catch (e) {}
  }

  return {
    init, st,
    get demo() { return st.mode === 'demo'; },
    get user() { return st.token ? st.user : null; },
    photo: url => !url ? '' : /^(blob:|data:|https?:)/.test(url) ? url : st.base + url,
    catalog: () => req('GET', '/api/catalog'),
    sendCode: phone => req('POST', '/api/auth/code', { phone }),
    async verify(phone, code) { const r = await req('POST', '/api/auth/verify', { phone, code }); setSession(r.token, r.user); return r.user; },
    async me() { const u = await req('GET', '/api/me'); setSession(st.token, u); return u; },
    async updateMe(body) { const u = await req('PATCH', '/api/me', body); setSession(st.token, u); return u; },
    logout() { setSession('', null); },
    lots: status => req('GET', '/api/lots' + (status ? '?status=' + status : '')),
    lot: id => req('GET', '/api/lots/' + id),
    createLot: form => req('POST', '/api/lots', form),
    deleteLot: id => req('DELETE', '/api/lots/' + id),
    farmerLots: () => req('GET', '/api/farmer/lots'),
    packages: id => req('GET', '/api/lots/' + id + '/packages'),
    setStatus: (id, status) => req('POST', '/api/lots/' + id + '/status', { status }),
    claim: (id, slots, name, address) => req('POST', '/api/lots/' + id + '/claims', { slots, name, address }),
    myOrders: () => req('GET', '/api/my/orders'),
    cancelOrder: id => req('DELETE', '/api/orders/' + id),
    deliveries: () => req('GET', '/api/admin/deliveries'),
    setDelivery: (id, s) => req('PATCH', '/api/admin/orders/' + id, { delivery_status: s }),
  };
})();
