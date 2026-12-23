// Демо-сервер в браузере: повторяет API бэкенда (backend/README.md) на данных
// в localStorage. Включается сам, если бэкенд недоступен или сайт открыт как файл.
// Правила те же: минимум один жілік, одну часть нельзя продать дважды,
// когда занята последняя часть, туша становится "full".
window.Mock = (function () {
  const KEY = 'ett-demo-v3';
  const CAT = window.ETT_DEMO_CATALOG;
  const ADMIN = '+77000000001';

  function partsOf(species) {
    const sp = CAT.species.find(s => s.key === species);
    return sp ? sp.parts : [];
  }
  // Равные доли, как Slots() в backend/internal/app/catalog.go
  const r1 = x => Math.round(x * 10) / 10;
  function groupPieces(species, g) {
    const by = {}; partsOf(species).forEach(p => by[p.key] = p);
    const out = [];
    g.parts.forEach(k => { const p = by[k]; if (!p) return; if (p.paired) out.push(k + '_L', k + '_R'); else out.push(k); });
    return out;
  }
  // Каждая часть режется поровну на все доли, как evenCuts() в catalog.go
  const r3 = x => Math.round(x * 1000) / 1000;
  function evenCuts(species, i, n, kg) {
    const side = i < n / 2 ? '_L' : '_R';
    return partsOf(species).map(p => ({ key: p.paired ? p.key + side : p.key, kg: r3(kg * (p.paired ? 2 : 1) * p.share_pct / 100) }));
  }
  const cutsMix = cuts => CAT.share_mix.map(g => ({ key: g.key, kg: r1(cuts.filter(c => g.parts.includes(c.key.replace(/_[LR]$/, ''))).reduce((a, c) => a + c.kg, 0)) }));
  function slots(species, carcass, ppk) {
    const sp = CAT.species.find(s => s.key === species);
    const n = sp ? sp.shares : 0;
    if (!n) return [];
    const kg = r1(carcass / n), price = Math.round(kg * ppk);
    const groups = CAT.share_mix.map(g => groupPieces(species, g));
    const out = [];
    for (let i = 0; i < n; i++) {
      const base = { id: 's' + (i + 1), part: 'share', name: 'Үлес №' + (i + 1), name_ru: 'Доля №' + (i + 1), is_jilik: true, kg, price };
      if (sp.even_cut) {
        const cuts = evenCuts(species, i, n, kg);
        out.push({ ...base, pieces: cuts.map(c => c.key), mix: cutsMix(cuts), cuts });
        continue;
      }
      const pieces = [];
      groups.forEach(gr => {
        let got = false;
        for (let j = i; j < gr.length; j += n) { pieces.push(gr[j]); got = true; }
        if (!got && gr.length) pieces.push(gr[i % gr.length]);
      });
      out.push({ ...base, pieces,
        mix: CAT.share_mix.map(g => ({ key: g.key, kg: r1(kg * g.pct / 100) })) });
    }
    return out;
  }
  function index(l) { const m = {}; slots(l.species, l.carcass_kg, l.price_per_kg).forEach(s => m[s.id] = s); return m; }

  // ---- seed: те же фермы и заказы, что и backend/internal/app/seed.go ----
  function seed() {
    const now = Date.now();
    const users = [
      { id: 1, phone: '+77000000011', name: 'Ерлан Сапаров', address: '' },
      { id: 2, phone: '+77000000012', name: 'Нұрлан Әбенов', address: '' },
      { id: 3, phone: '+77000000013', name: 'Айгүл Жүсіпова', address: '' },
      { id: 4, phone: '+77000000014', name: 'Бауыржан Оспанов', address: '' },
      { id: 5, phone: '+77000000101', name: 'Алма', address: 'Астана, Кенесары 40, кв. 12' },
      { id: 6, phone: '+77000000102', name: 'Дәурен', address: 'Астана, Тұран 55, кв. 7' },
      { id: 7, phone: '+77000000103', name: 'Сәуле', address: 'Астана, Сығанақ 18, кв. 90' },
      { id: 8, phone: '+77000000104', name: 'Тимур', address: 'Астана, Мәңгілік Ел 30, кв. 41' },
      { id: 9, phone: '+77000000105', name: 'Айжан', address: 'Астана, Сарайшық 5, кв. 3' },
    ];
    const lots = [
      [1, 'horse', 'c', 3, 210, 4200, 'Аршалы ауданы (50 км)', { 5: ['s1', 's2'], 6: ['s3'], 7: ['s4', 's5'] }],
      [2, 'horse', 'f', 4, 180, 4300, 'Шортанды ауданы (70 км)', { 8: ['s1'] }],
      [3, 'cow', 'm', 2, 240, 3400, 'Қосшы (20 км)', { 9: ['s1', 's2', 's3'] }],
      [2, 'sheep', 'm', 1.5, 22, 3600, 'Шортанды ауданы (70 км)', {}],
      [1, 'horse', 'f', 6, 250, 3900, 'Аршалы ауданы (50 км)', {}, false, true],
      [4, 'horse', 'c', 5, 230, 4100, 'Целиноград ауданы (35 км)', {
        5: ['s1', 's2', 's3'], 6: ['s4', 's5'], 7: ['s6', 's7', 's8'], 8: ['s9', 's10'], 9: ['s11', 's12'] }, true],
    ];
    const db = { users, sessions: {}, codes: {}, lots: [], orders: [], claims: [], seq: { user: 9, lot: 0, order: 0 } };
    lots.forEach(([farmer, species, sex, age, kg, ppk, place, claims, full, whole], i) => {
      const l = { id: ++db.seq.lot, farmer_id: farmer, species, sex, age_years: age, carcass_kg: kg, price_per_kg: ppk, place, photo_url: '', status: 'open', whole_only: !!whole, created_at: new Date(now - i * 3600e3).toISOString() };
      db.lots.push(l);
      const idx = index(l);
      for (const [b, sl] of Object.entries(claims)) {
        const u = users.find(x => x.id === +b);
        const o = { id: ++db.seq.order, lot_id: l.id, buyer_id: u.id, name: u.name, phone: u.phone, address: u.address, delivery_status: 'waiting' };
        db.orders.push(o);
        sl.forEach(s => db.claims.push({ lot_id: l.id, slot: s, order_id: o.id, kg: idx[s].kg, price: idx[s].price }));
      }
      if (full) { l.status = 'full'; l.full_at = new Date(now).toISOString(); }
    });
    return db;
  }

  let db;
  function load() {
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db || !db.lots) { db = seed(); save(); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }
  function reset() { localStorage.removeItem(KEY); load(); }

  class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
  const err = (s, m) => { throw new HttpError(s, m); };

  function normPhone(s) {
    let d = String(s || '').replace(/\D/g, '');
    if (d.length === 10) d = '7' + d;
    if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
    return d.length === 11 && d[0] === '7' ? '+' + d : null;
  }
  function userBy(token) { const id = db.sessions[token]; return id ? db.users.find(u => u.id === id) : null; }
  function withAdmin(u) { return { role: '', ...u, is_admin: u.phone === ADMIN }; }
  function butcherDate(fullAt) {
    if (!fullAt) return undefined;
    const d = new Date(new Date(fullAt).getTime() + 5 * 3600e3 + 86400e3);
    return d.toISOString().slice(0, 10);
  }
  function lotOut(l, me) {
    const sl = slots(l.species, l.carcass_kg, l.price_per_kg);
    const cl = db.claims.filter(c => c.lot_id === l.id);
    const f = db.users.find(u => u.id === l.farmer_id);
    const out = { ...l, farmer_name: f ? f.name : '', butcher_date: butcherDate(l.full_at), slots_total: sl.length, slots_taken: cl.length, total_price: sl.reduce((a, s) => a + s.price, 0) };
    if (me !== undefined) {
      out.slots = sl.map(s => {
        const c = cl.find(x => x.slot === s.id);
        const o = c && db.orders.find(x => x.id === c.order_id);
        return { ...s, taken: !!c, mine: !!(c && me && o.buyer_id === me) };
      });
    }
    return out;
  }
  const ORDER = ['open', 'full', 'packed', 'shipping', 'delivered'];
  function sortLots(a) { return a.sort((x, y) => ORDER.indexOf(x.status) - ORDER.indexOf(y.status) || y.created_at.localeCompare(x.created_at)); }
  function orderOut(o) {
    const l = db.lots.find(x => x.id === o.lot_id);
    const f = db.users.find(u => u.id === l.farmer_id);
    const idx = index(l);
    const items = db.claims.filter(c => c.order_id === o.id).sort((a, b) => a.slot.length - b.slot.length || a.slot.localeCompare(b.slot)).map(c => ({ slot: c.slot, name: idx[c.slot].name, name_ru: idx[c.slot].name_ru, kg: c.kg, price: c.price, pieces: idx[c.slot].pieces, mix: idx[c.slot].mix, cuts: idx[c.slot].cuts }));
    return { id: o.id, lot_id: l.id, lot_status: l.status, species: l.species, farmer_name: f.name, place: l.place, butcher_date: butcherDate(l.full_at), buyer_name: o.name, phone: o.phone, address: o.address, delivery_status: o.delivery_status, items, total_kg: Math.round(items.reduce((a, i) => a + i.kg, 0) * 10) / 10, total_price: items.reduce((a, i) => a + i.price, 0) };
  }
  function orders(filter) { return db.orders.filter(filter).sort((a, b) => b.lot_id - a.lot_id || a.id - b.id).map(orderOut); }

  // handle(method, path, body, token) -> data, как ответ настоящего API
  async function handle(method, path, body, token) {
    load();
    const [p, q] = path.split('?');
    const qs = new URLSearchParams(q || '');
    const seg = p.replace(/^\/api\//, '').split('/');
    const me = userBy(token);
    const need = () => me || err(401, 'Нужно войти по номеру телефона');
    const lotBy = id => db.lots.find(l => l.id === +id) || err(404, 'Не найдено');
    const r = route();
    save();
    return r;

    function route() {
      const k = method + ' ' + seg.map((s, i) => (/^\d+$/.test(s) ? ':id' : s)).join('/');
      const id = seg.find(s => /^\d+$/.test(s));
      switch (k) {
        case 'GET catalog': return CAT;
        case 'POST auth/code': {
          const ph = normPhone(body.phone) || err(400, 'Неверный номер телефона');
          const code = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
          db.codes[ph] = code;
          return { sent: true, phone: ph, dev_code: code };
        }
        case 'POST auth/verify': {
          const ph = normPhone(body.phone) || err(400, 'Неверный номер телефона');
          if (!db.codes[ph]) err(400, 'Сначала запросите код');
          if (String(body.code).trim() !== db.codes[ph]) err(400, 'Неверный код');
          delete db.codes[ph];
          let u = db.users.find(x => x.phone === ph);
          if (!u) { u = { id: ++db.seq.user, phone: ph, name: '', address: '', role: '' }; db.users.push(u); }
          const tok = 'demo-' + Math.random().toString(36).slice(2);
          db.sessions[tok] = u.id;
          return { token: tok, user: withAdmin(u) };
        }
        case 'GET me': return withAdmin(need());
        case 'PATCH me': { const u = need(); if (body.name != null) u.name = String(body.name).trim().slice(0, 60); if (body.address != null) u.address = String(body.address).trim().slice(0, 200); if (body.role != null) { if (!['buyer', 'farmer'].includes(body.role)) err(400, 'Роль должна быть buyer или farmer'); u.role = body.role; } return withAdmin(u); }
        case 'GET lots': {
          const st = qs.get('status');
          return sortLots(db.lots.filter(l => st ? l.status === st : l.status !== 'delivered')).map(l => lotOut(l));
        }
        case 'GET lots/:id': return lotOut(lotBy(id), me ? me.id : 0);
        case 'GET farmer/lots': { const u = need(); return sortLots(db.lots.filter(l => l.farmer_id === u.id)).map(l => lotOut(l)); }
        case 'POST lots': {
          const u = need();
          const f = k => body.get(k);
          const sp = CAT.species.find(s => s.key === f('species')) || err(400, 'Вид: horse, cow или sheep');
          if (!sp.sex.some(x => x.key === f('sex'))) err(400, 'Неверный пол животного');
          const age = +f('age_years'), kg = +f('carcass_kg'), ppk = parseInt(f('price_per_kg'), 10);
          if (!(age > 0 && age <= 30)) err(400, 'Возраст: от 0.5 до 30 лет');
          if (!(kg >= 5 && kg <= 800)) err(400, 'Вес туши: от 5 до 800 кг');
          if (!(ppk >= 100 && ppk <= 100000)) err(400, 'Цена за кг: от 100 до 100 000 ₸');
          const place = String(f('place') || '').trim().slice(0, 80) || err(400, 'Укажите село или район');
          const nm = String(f('farmer_name') || '').trim().slice(0, 60);
          if (nm) u.name = nm;
          if (!u.name) err(400, 'Укажите ваше имя (farmer_name)');
          const ph = f('photo');
          const l = { id: ++db.seq.lot, farmer_id: u.id, species: sp.key, sex: f('sex'), age_years: age, carcass_kg: kg, price_per_kg: ppk, place, photo_url: ph && ph.size ? URL.createObjectURL(ph) : '', status: 'open', whole_only: f('whole_only') === 'true', created_at: new Date().toISOString() };
          db.lots.push(l);
          return lotOut(l);
        }
        case 'DELETE lots/:id': {
          const u = need(); const l = lotBy(id);
          if ((l.farmer_id !== u.id && u.phone !== ADMIN) || db.claims.some(c => c.lot_id === l.id)) err(409, 'Нельзя снять: объявление не ваше или уже есть покупатели');
          db.lots = db.lots.filter(x => x !== l);
          return null;
        }
        case 'POST lots/:id/status': {
          const u = need(); const l = lotBy(id);
          const from = { packed: 'full', shipping: 'packed', delivered: 'shipping' }[body.status] || err(400, 'Статус: packed, shipping или delivered');
          if (!(u.phone === ADMIN || (body.status === 'packed' && l.farmer_id === u.id))) err(403, 'Нет прав менять этот статус');
          if (l.status !== from) err(409, 'Сейчас этот статус поставить нельзя (нужен статус ' + from + ')');
          l.status = body.status;
          if (body.status !== 'packed') db.orders.filter(o => o.lot_id === l.id && o.delivery_status !== 'delivered').forEach(o => o.delivery_status = body.status);
          return { status: l.status };
        }
        case 'GET lots/:id/packages': {
          const u = need(); const l = lotBy(id);
          if (l.farmer_id !== u.id && u.phone !== ADMIN) err(403, 'Только для фермера этой туши');
          return orders(o => o.lot_id === l.id).map(o => ({ ...o, phone: undefined, address: undefined }));
        }
        case 'POST lots/:id/claims': {
          const u = need(); const l = lotBy(id);
          const name = String(body.name || '').trim().slice(0, 60) || u.name;
          const addr = String(body.address || '').trim().slice(0, 200) || u.address;
          if (!name || !addr) err(400, 'Укажите имя и адрес доставки');
          if (!body.slots || !body.slots.length) err(400, 'Выберите хотя бы одну долю');
          if (l.status !== 'open') err(409, 'Эта туша уже разобрана');
          const idx = index(l);
          const taken = {};
          db.claims.filter(c => c.lot_id === l.id).forEach(c => taken[c.slot] = db.orders.find(o => o.id === c.order_id).buyer_id);
          const seen = {}, busy = [];
          for (const s of body.slots) {
            if (!idx[s] || seen[s]) err(400, 'Неизвестная часть: ' + s);
            seen[s] = 1;
            if (taken[s]) busy.push(idx[s].name_ru);
          }
          if (busy.length) err(409, 'Уже заняли: ' + busy.join(', ') + '. Выберите другие доли');
          if (l.whole_only && body.slots.length !== Object.keys(idx).length) err(400, 'Это соғым: животное продаётся только целиком');
          let o = db.orders.find(x => x.lot_id === l.id && x.buyer_id === u.id);
          if (!o) { o = { id: ++db.seq.order, lot_id: l.id, buyer_id: u.id, phone: u.phone, delivery_status: 'waiting' }; db.orders.push(o); }
          o.name = name; o.address = addr;
          body.slots.forEach(s => db.claims.push({ lot_id: l.id, slot: s, order_id: o.id, kg: idx[s].kg, price: idx[s].price }));
          if (Object.keys(taken).length + body.slots.length === Object.keys(idx).length) { l.status = 'full'; l.full_at = new Date().toISOString(); }
          u.name = name; u.address = addr;
          return orderOut(o);
        }
        case 'GET my/orders': { const u = need(); return orders(o => o.buyer_id === u.id); }
        case 'DELETE orders/:id': {
          const u = need();
          const o = db.orders.find(x => x.id === +id && x.buyer_id === u.id);
          const l = o && db.lots.find(x => x.id === o.lot_id);
          if (!o || l.status !== 'open') err(409, 'Отменить нельзя: туша уже собрана или заказ не найден');
          db.orders = db.orders.filter(x => x !== o);
          db.claims = db.claims.filter(c => c.order_id !== o.id);
          return null;
        }
        case 'GET admin/deliveries': {
          const u = need(); if (u.phone !== ADMIN) err(403, 'Только для администратора');
          const st = qs.get('status');
          return orders(o => { const l = db.lots.find(x => x.id === o.lot_id); return st ? l.status === st : ['full', 'packed', 'shipping'].includes(l.status); });
        }
        case 'PATCH admin/orders/:id': {
          const u = need(); if (u.phone !== ADMIN) err(403, 'Только для администратора');
          if (!['waiting', 'shipping', 'delivered'].includes(body.delivery_status)) err(400, 'delivery_status: waiting, shipping или delivered');
          const o = db.orders.find(x => x.id === +id) || err(404, 'Заказ не найден');
          o.delivery_status = body.delivery_status;
          const l = db.lots.find(x => x.id === o.lot_id);
          if (l.status === 'shipping' && db.orders.filter(x => x.lot_id === l.id).every(x => x.delivery_status === 'delivered')) l.status = 'delivered';
          return orderOut(o);
        }
      }
      err(404, 'Не найдено');
    }
  }

  load();
  return { handle, reset, HttpError };
})();
