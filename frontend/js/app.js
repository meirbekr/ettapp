// ettapp — страницы сайта. Один файл index.html, адреса вида #/lot/1.
// Данные берутся из API бэкенда (js/api.js), без сервера — из демо (js/mock.js).
(function () {
  const { t } = I18N;
  const $ = s => document.querySelector(s);
  const view = $('#view');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('ru-RU').replace(/[\s,]/g, ' ');
  const kg1 = n => (Math.round(n * 10) / 10).toLocaleString('ru-RU');
  const kg2 = n => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  let CAT = null;

  // ---------- общие кусочки ----------
  function ageText(y) {
    if (I18N.lang === 'kz') return `${kg1(y)} ${t('years')}`;
    const n = Math.floor(y);
    const w = y !== n ? t('years2') : (n % 10 === 1 && n % 100 !== 11) ? t('year1') : ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) ? t('years2') : t('years');
    return `${kg1(y)} ${w}`;
  }
  function sexText(species, key) {
    const sp = CAT && CAT.species.find(s => s.key === species);
    const o = sp && sp.sex.find(x => x.key === key);
    if (!o) return key;
    const m = o.name.match(/^(.*) \((.*)\)$/);
    return m ? (I18N.lang === 'kz' ? m[1] : m[2]) : o.name;
  }

  const lotTitle = l => t('lot_title', { sp: I18N.species(l.species), kg: kg1(l.carcass_kg) });
  const statusName = s => t('st_' + s);
  function track(status) {
    const all = ['open', 'full', 'packed', 'shipping', 'delivered'];
    const i = all.indexOf(status);
    return `<div class="track">${all.map((s, j) => `<span class="${j < i ? 'done' : j === i ? 'now' : ''}">${statusName(s)}</span>`).join('')}</div>`;
  }
  function errText(e) { return e && e.status === 0 ? t('err_net') : I18N.err(e && e.message) || t('err_net'); }
  function toast(msg) {
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; d.setAttribute('role', 'status');
    document.body.append(d); setTimeout(() => d.remove(), 3500);
  }
  function loading() { view.innerHTML = `<p class="mute">${t('loading')}</p>`; }
  function fail(e, again) {
    view.innerHTML = `<div class="box narrow"><p>${esc(errText(e))}</p><button class="btn" id="again">${t('retry')}</button></div>`;
    $('#again').onclick = again;
  }
  function needLogin() {
    if (API.user) return false;
    location.hash = '#/login?next=' + encodeURIComponent(location.hash);
    return true;
  }
  function lotCard(l) {
    const pct = Math.round(l.slots_taken / l.slots_total * 100);
    const pic = l.photo_url ? `<img src="${esc(API.photo(l.photo_url))}" alt="" loading="lazy">` : Carcass.mini(pct);
    return `<a class="card" href="#/lot/${l.id}">
      <div class="pic">${pic}<span class="tag ${l.status}">${statusName(l.status)}</span>${l.whole_only ? `<span class="tag" style="left:auto;right:10px">${t('sogym')}</span>` : ''}</div>
      <div class="body">
        <h3>${esc(I18N.speciesName(l.species))} · ${kg1(l.carcass_kg)} ${t('kg')}</h3>
        <div class="mute small">${esc(l.farmer_name)} · ${esc(l.place)}</div>
        <div class="mute small">${sexText(l.species, l.sex)}, ${ageText(l.age_years)}</div>
        <div class="price">${fmt(l.price_per_kg)} ${t('per_kg')}</div>
        <div class="prog"><i style="width:${pct}%"></i></div>
        <div class="small mute">${l.status === 'open' ? t('eq_taken', { a: l.slots_taken, n: l.slots_total }) : l.butcher_date ? `${t('butcher')}: ${I18N.date(l.butcher_date)}` : ''}</div>
      </div></a>`;
  }

  // ---------- шапка ----------
  function renderChrome(route) {
    const u = API.user;
    const links = [['#/catalog', 'nav_catalog'], ['#/farmers', 'nav_farmers']];
    if (u && u.role !== 'farmer') links.push(['#/orders', 'nav_orders']);
    if (u && u.role !== 'buyer') links.push(['#/cabinet', 'nav_cabinet']);
    if (u && u.is_admin) links.push(['#/admin', 'nav_admin']);
    links.push(u ? ['#/me', null] : ['#/login', 'nav_login']);
    $('#menu').innerHTML = links.map(([h, k]) => `<a href="${h}" class="${route === h.slice(2) ? 'on' : ''}">${k ? t(k) : esc(u.name || u.phone)}</a>`).join('');
    $('#menu').classList.remove('open');
    $('#burger').setAttribute('aria-expanded', 'false');
    $('#burger').setAttribute('aria-label', t('menu'));
    document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === I18N.lang));
    const dark = document.documentElement.dataset.theme === 'dark';
    $('#theme').textContent = dark ? '☀' : '☾';
    $('#theme').title = t(dark ? 'theme_light' : 'theme_dark');
    $('#theme').setAttribute('aria-label', $('#theme').title);
    const demo = $('#demo');
    demo.hidden = !API.demo;
    if (API.demo) { demo.innerHTML = `${t('demo_bar')}<button id="reset">${t('demo_reset')}</button>`; $('#reset').onclick = () => { Mock.reset(); API.logout(); go(); }; }
    $('#foot').innerHTML = `<div>${t('footer')}</div><nav class="flinks"><a href="#/catalog?sp=sogym">${t('nav_whole')}</a><a href="#/investors">${t('nav_investors')}</a></nav>`;
  }

  // ---------- страницы ----------
  const pages = {};

  pages[''] = async function home() {
    const lots = await API.lots('open');
    view.innerHTML = `
      <section class="hero">
        <div>
          <h1>${t('hero_t')}</h1>
          <p class="lead">${t('hero_p')}</p>
          <div class="btns"><a class="btn red" href="#/catalog">${t('hero_buy')}</a><a class="btn" href="#/farmers">${t('hero_farmer')}</a></div>
        </div>
        <div class="fig ro" id="heroFig"></div>
      </section>
      <h2>${t('how_t')}</h2>
      <div class="steps">${[1, 2, 3].map(i => `<div><h3>${t(`how${i}_t`)}</h3><p class="mute">${t(`how${i}_p`)}</p></div>`).join('')}</div>
      <h2>${t('near_t')}</h2>
      <div class="cards">${lots.slice(0, 3).map(lotCard).join('') || `<p class="mute">${t('no_lots')}</p>`}</div>
      <p><a class="btn" href="#/catalog">${t('all_lots')} →</a></p>`;
    // картинка-пример: подсвечена одна доля, в ней кусок от каждой части туши
    const horse = CAT.species.find(s => s.key === 'horse');
    const demo = piece => Array.from({ length: /_[LR]$/.test(piece) ? horse.shares / 2 : horse.shares }, (_, i) => ({ id: 's' + (i + 1), state: i === 2 ? 'sel' : i < 2 ? 'took' : 'free' }));
    $('#heroFig').innerHTML = Carcass.svg({ parts: horse.parts, side: 'L', slices: demo });
  };

  pages.catalog = async function catalog(q) {
    const sp = q.get('sp') || '';
    const lots = (await API.lots('open')).filter(l => !sp || (sp === 'sogym' ? l.whole_only : l.species === sp));
    const chip = (k, v, label, cur) => `<button class="chip" data-k="${k}" data-v="${v}" aria-pressed="${cur === v}">${label}</button>`;
    view.innerHTML = `<h1>${t('cat_t')}</h1><p class="lead">${t('cat_p')}</p>
      <div class="chips">${chip('sp', '', t('f_all'), sp)}${CAT.species.map(s => chip('sp', s.key, esc(I18N.speciesName(s.key)), sp)).join('')}${chip('sp', 'sogym', t('sogym'), sp)}</div>
      <div class="cards">${lots.map(lotCard).join('') || `<p class="mute">${t('no_lots')}</p>`}</div>`;
    view.querySelectorAll('.chip').forEach(b => b.onclick = () => {
      location.hash = b.dataset.v ? '#/catalog?sp=' + b.dataset.v : '#/catalog';
    });
  };

  // ----- страница туши: равные доли -----
  // Туша поделена на равные доли (s1, s2, ...). Схема показывает, из каких частей
  // собраны куски выбранной доли. Состав доли (ShareMix) приходит из /api/catalog.
  const lotState = { id: 0, sel: new Set(), side: 'L', hover: null };
  const partsOfSpecies = sp => (CAT.species.find(s => s.key === sp) || { parts: [] }).parts;
  function pieceName(species, id) {
    const m = id.match(/^(.*)_([LR])$/), key = m ? m[1] : id;
    const p = partsOfSpecies(species).find(x => x.key === key);
    return (p ? p.name : key) + (m ? ` (${t(m[2] === 'L' ? 'side_l' : 'side_r')})` : '');
  }
  function mixName(key) {
    const g = (CAT.share_mix || []).find(x => x.key === key);
    if (!g) return key;
    return I18N.lang === 'kz' ? g.name : g.name_ru[0].toUpperCase() + g.name_ru.slice(1);
  }
  const shareName = s => I18N.lang === 'kz' ? s.name : s.name_ru;
  // полоса и подписи состава: mix = [{key, kg}]
  function mixView(mix) {
    const total = mix.reduce((a, m) => a + m.kg, 0) || 1;
    return `<div class="mixbar">${mix.map(m => `<i class="${m.key}" style="flex:${m.kg}"></i>`).join('')}</div>
      <div class="mixlg">${mix.map(m => `<span><i class="${m.key}" style="background:${m.key === 'meat' ? 'var(--mine)' : m.key === 'rib' ? '#d9822b' : '#c9b79c'}"></i>${esc(mixName(m.key))} ${kg1(m.kg)} ${t('kg')} · ${Math.round(m.kg / total * 100)}%</span>`).join('')}</div>`;
  }
  function sumMix(shares) {
    const m = {};
    shares.forEach(s => s.mix.forEach(x => m[x.key] = (m[x.key] || 0) + x.kg));
    return (CAT.share_mix || []).map(g => ({ key: g.key, kg: Math.round((m[g.key] || 0) * 10) / 10 }));
  }

  // сколько каждой части в туше и в одной доле (когда части режутся поровну)
  function cutsTable(l) {
    const cuts = {};
    l.slots[0].cuts.forEach(c => cuts[c.key.replace(/_[LR]$/, '')] = c.kg);
    const whole = p => l.carcass_kg * p.share_pct * (p.paired ? 2 : 1) / 100;
    const rows = [...partsOfSpecies(l.species)].sort((a, b) => whole(b) - whole(a));
    return `<thead><tr><th>${t('c_part')}</th><th class="n">${t('c_whole')}</th><th class="n">${t('c_one')}</th></tr></thead><tbody>` +
      rows.map(p => `<tr><td><b>${esc(p.name)}</b>${I18N.lang === 'kz' ? '' : ` <span class="mute small">${esc(p.name_ru)}</span>`}</td><td class="n">${kg1(whole(p))} ${t('kg')}</td><td class="n"><b>${kg2(cuts[p.key])} ${t('kg')}</b></td></tr>`).join('') +
      `<tr><td><b>${t('or_total')}</b></td><td class="n">${kg1(l.carcass_kg)} ${t('kg')}</td><td class="n"><b>${kg1(l.slots[0].kg)} ${t('kg')}</b></td></tr></tbody>`;
  }

  pages.lot = async function lotPage(q, id) {
    if (lotState.id !== +id) { lotState.id = +id; lotState.sel = new Set(); lotState.side = 'L'; }
    lotState.hover = null;
    try { const saved = JSON.parse(sessionStorage.getItem('ett-sel') || 'null'); if (saved && saved.id === +id) lotState.sel = new Set(saved.sel); sessionStorage.removeItem('ett-sel'); } catch (e) {}
    const l = await API.lot(id);
    if ((q.get('all') === '1' || l.whole_only) && l.status === 'open') l.slots.filter(s => !s.taken).forEach(s => lotState.sel.add(s.id));
    const open = l.status === 'open';
    const one = l.slots[0];
    const even = !!(one && one.cuts);
    view.innerHTML = `
      <h1>${esc(lotTitle(l))}</h1>
      <div class="meta">
        <span><a href="#/farmer/${l.farmer_id}">${esc(l.farmer_name)}</a> · ${esc(l.place)} · ${sexText(l.species, l.sex)}, ${ageText(l.age_years)}</span>
        <span><b>${fmt(l.price_per_kg)} ${t('per_kg')}</b></span>
        ${l.butcher_date ? `<span>${t('butcher')}: <b>${I18N.date(l.butcher_date)}</b></span>` : ''}
      </div>
      ${open ? (l.whole_only ? `<div class="hint"><b>${t('sogym')}.</b> ${t('sogym_note')}</div>` : '') : `<div class="hint">${t('lot_closed')}</div>${track(l.status)}`}
      <div class="lot">
        <div>
          <div class="hint" style="margin-top:0">${t('eq_note', { n: l.slots.length, kg: kg1(one ? one.kg : 0), sum: fmt(one ? one.price : 0) })}${even ? ' ' + t('even_note', { n: l.slots.length }) : ''}</div>
          <div class="sides" id="sides"></div>
          <div class="fig ${open ? '' : 'ro'}" id="fig"></div>
          <div class="legend">
            <span><i style="background:var(--free)"></i>${t('lg_free')}</span>${open ? `<span><i style="background:var(--mine)"></i>${t('lg_sel')}</span>` : ''}
            <span><i style="background:var(--own)"></i>${t('lg_own')}</span><span><i style="background:var(--took)"></i>${t('lg_took')}</span>
          </div>
          <h3 style="margin-top:20px">${t('eq_mix_t')}</h3>
          ${one ? mixView(one.mix) : ''}
          <div class="shares" id="shares"></div>
          ${l.photo_url ? `<p><img src="${esc(API.photo(l.photo_url))}" alt="" style="max-width:100%;border-radius:14px"></p>` : ''}
        </div>
        <aside class="panel" id="panel"></aside>
      </div>
      <details class="more" ${even ? 'open' : ''}>
        <summary>${t(even ? 'even_t' : 'list_t')}</summary>
        <div class="scroll"><table id="tbl"></table></div>
        <p class="small mute">${t('head_note')} ${t('lot_note')}</p>
      </details>`;
    drawLot(l);
  };

  function drawLot(l) {
    const S = lotState, open = l.status === 'open';
    const state = s => s.mine ? 'own' : s.taken ? 'took' : S.sel.has(s.id) ? 'sel' : 'free';
    const sharesWith = piece => l.slots.filter(s => s.pieces.includes(piece));
    const pieceState = piece => {
      const st = sharesWith(piece).map(state);
      if (!st.length) return 'none';
      return ['sel', 'own', 'free', 'took'].find(x => st.includes(x));
    };
    const showSideOf = s => { // показать сторону, где лежит жілік доли
      const p = s.pieces.find(x => /_[LR]$/.test(x));
      if (p && !p.endsWith('_' + S.side)) S.side = p.slice(-1);
    };
    const toggle = id => {
      const s = l.slots.find(x => x.id === id);
      if (!open || !s || s.taken || l.whole_only) return;
      if (S.sel.has(id)) S.sel.delete(id); else { S.sel.add(id); showSideOf(s); }
      drawLot(l);
    };
    const clickPiece = piece => {
      if (!open || l.whole_only) return;
      const list = sharesWith(piece);
      const chosen = list.filter(s => S.sel.has(s.id));
      if (chosen.length) chosen.forEach(s => S.sel.delete(s.id));
      else { const f = list.find(s => !s.taken); if (f) S.sel.add(f.id); }
      drawLot(l);
    };
    const count = side => new Set(l.slots.filter(s => S.sel.has(s.id) && s.pieces.some(p => p.endsWith('_' + side))).map(s => s.id)).size;
    $('#sides').innerHTML = ['L', 'R'].map(sd => `<button data-s="${sd}" aria-pressed="${S.side === sd}">${t('side_' + sd)}${count(sd) ? `<em>${count(sd)}</em>` : ''}</button>`).join('');
    $('#sides').querySelectorAll('button').forEach(b => b.onclick = () => { S.side = b.dataset.s; drawLot(l); });

    const even = !!l.slots[0].cuts;
    const slices = piece => sharesWith(piece).map(s => ({ id: s.id, state: state(s), hl: s.id === S.hover }));
    const drawFig = () => {
      const hs = S.hover && l.slots.find(s => s.id === S.hover);
      const fig = $('#fig');
      fig.innerHTML = Carcass.svg({ parts: partsOfSpecies(l.species), side: S.side, state: pieceState, slices: even ? slices : null, hl: hs ? new Set(hs.pieces) : null, interactive: open && !l.whole_only });
      fig.querySelectorAll('[data-piece]').forEach(el => {
        el.onclick = () => clickPiece(el.dataset.piece);
        el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clickPiece(el.dataset.piece); } };
      });
    };
    drawFig();
    $('#fig').querySelectorAll('[data-share]').forEach(el => { el.onclick = () => toggle(el.dataset.share); });

    // сетка долей: наведение подсвечивает куски доли на схеме
    $('#shares').innerHTML = l.slots.map(s => {
      const c = state(s);
      return `<button class="share ${c}" data-id="${s.id}" ${c === 'took' || c === 'own' || !open || l.whole_only ? 'aria-disabled="true"' : ''}><b>№${s.id.slice(1)}</b>${kg1(s.kg)} ${t('kg')}${c === 'own' ? ` · ${t('yours')}` : c === 'took' ? ` · ${t('took')}` : ''}</button>`;
    }).join('');
    $('#shares').querySelectorAll('.share').forEach(b => {
      b.onclick = () => toggle(b.dataset.id);
      b.onmouseenter = b.onfocus = () => { S.hover = b.dataset.id; drawFig(); };
      b.onmouseleave = b.onblur = () => { S.hover = null; drawFig(); };
    });

    // панель доли
    const sel = l.slots.filter(s => S.sel.has(s.id));
    const own = l.slots.filter(s => s.mine);
    const total = l.slots.reduce((a, s) => a + s.kg, 0);
    const kg = sel.reduce((a, s) => a + s.kg, 0), sum = sel.reduce((a, s) => a + s.price, 0);
    const took = l.slots.filter(s => s.taken).length;
    const pctTaken = Math.round((took + sel.length) / l.slots.length * 100);
    $('#panel').innerHTML = `
      <h3>${t('share_t')}</h3>
      <div class="bar">${l.slots.map(s => `<div class="${state(s)}" style="flex:1" title="${esc(shareName(s))}, ${s.kg} ${t('kg')}"></div>`).join('')}</div>
      <div class="barcap"><span>${pctTaken}% ${t('of_carcass')}</span><span>${t('eq_free', { n: l.slots.length - took - sel.length })}</span></div>
      ${open ? `
        <ul class="sel-list">${sel.map(s => `<li>${esc(shareName(s))}<span class="num">${kg1(s.kg)} ${t('kg')}</span>${l.whole_only ? '' : `<button class="x" data-id="${s.id}" aria-label="${t('rm')}">×</button>`}</li>`).join('')}</ul>
        ${sel.length ? `<div class="empty">${mixView(sumMix(sel))}</div>` : `<p class="empty mute small">${t('eq_none')}</p>`}
        <div class="tot"><div>${t('weight')}<b>${kg1(kg)} ${t('kg')}</b>${sel.length} × ${kg1(one(l).kg)} ${t('kg')}</div><div>${t('sum')}<b>${fmt(sum)} ₸</b>${fmt(l.price_per_kg)} ${t('per_kg')}</div></div>
        <div class="err"></div>
        <button class="btn go" id="book" ${sel.length ? '' : 'disabled'}>${l.whole_only ? t('buy_whole') : API.user ? t('book') : t('login_book')}</button>`
      : own.length ? `<p>${t('yours')}: ${own.map(s => esc(shareName(s))).join(', ')}</p><a class="btn" href="#/orders">${t('to_orders')}</a>` : ''}`;
    $('#panel').querySelectorAll('.x').forEach(b => b.onclick = () => toggle(b.dataset.id));
    const book = $('#book');
    if (book) book.onclick = () => {
      if (!API.user) { sessionStorage.setItem('ett-sel', JSON.stringify({ id: l.id, sel: [...S.sel] })); needLogin(); return; }
      checkout(l, sel, kg, sum);
    };

    // таблица долей; при равной нарезке доли одинаковы, поэтому таблица по частям
    if (even) { $('#tbl').innerHTML = cutsTable(l); return; }
    $('#tbl').innerHTML = `<thead><tr><th>${t('c_share')}</th><th>${t('c_from')}</th><th class="n">${t('c_kg')}</th><th class="n">${t('c_price')}</th><th>${t('c_state')}</th></tr></thead><tbody>` +
      l.slots.map(s => {
        const c = state(s);
        return `<tr class="${c === 'sel' ? 'rowsel' : ''}"><td><b>${esc(shareName(s))}</b></td>
          <td>${s.pieces.map(p => esc(pieceName(l.species, p))).join(', ')}<div class="desc">${s.mix.map(m => `${esc(mixName(m.key))} ${kg1(m.kg)}`).join(' · ')} ${t('kg')}</div></td>
          <td class="n">${kg1(s.kg)} ${t('kg')}</td><td class="n">${fmt(s.price)} ₸</td>
          <td>${c === 'took' ? t('took') : c === 'own' ? `<b>${t('yours')}</b>` : open && !l.whole_only ? `<button class="tb ${c === 'sel' ? 'on' : ''}" data-id="${s.id}">${c === 'sel' ? t('rm') : t('add')}</button>` : ''}</td></tr>`;
      }).join('') + '</tbody>';
    $('#tbl').querySelectorAll('.tb').forEach(b => b.onclick = () => toggle(b.dataset.id));
  }
  const one = l => l.slots[0] || { kg: 0, price: 0 };

  // одна доля в заказе: вес, состав и из каких частей туши
  function itemView(species, i) {
    const from = i.cuts ? i.cuts.map(c => `${esc(pieceName(species, c.key))} ${kg2(c.kg)}`).join(', ') + ' ' + t('kg') : (i.pieces || []).map(p => esc(pieceName(species, p))).join(', ');
    return `<div class="pills"><span class="pill j"><b>${esc(I18N.lang === 'kz' ? i.name : i.name_ru)}</b> · ${kg1(i.kg)} ${t('kg')}</span>${(i.mix || []).map(m => `<span class="pill">${esc(mixName(m.key))} ${kg1(m.kg)}</span>`).join('')}</div>
      <div class="small mute">${from}</div>`;
  }

  function checkout(l, sel, kg, sum) {
    const u = API.user, d = $('#dlg');
    d.innerHTML = `<form method="dialog" id="ck"><h3>${t('ck_t')}</h3>
      <p class="mute small">${esc(lotTitle(l))} · ${sel.map(s => esc(shareName(s))).join(', ')}</p>
      <div class="tot"><div>${t('weight')}<b>${kg1(kg)} ${t('kg')}</b></div><div>${t('sum')}<b>${fmt(sum)} ₸</b></div></div>
      <label class="f">${t('ck_name')}<input name="name" required maxlength="60" value="${esc(u.name)}" autocomplete="name"></label>
      <label class="f">${t('ck_addr')}<input name="address" required maxlength="200" value="${esc(u.address)}" autocomplete="street-address"></label>
      <label class="f">${t('ck_phone')}<input value="${esc(u.phone)}" disabled></label>
      <div class="err" id="ckerr"></div>
      <div class="btns"><button class="btn go" type="submit">${t('ck_go')}</button><button class="btn" type="button" id="ckx">${t('cancel')}</button></div></form>`;
    d.showModal();
    $('#ckx').onclick = () => d.close();
    $('#ck').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target), btn = e.target.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        await API.claim(l.id, sel.map(s => s.id), f.get('name'), f.get('address'));
        API.st.user = { ...API.st.user, name: f.get('name'), address: f.get('address') };
        d.innerHTML = `<h3>${t('ck_t')}</h3><div class="ok">${t('ck_ok', { kg: kg1(kg), sum: fmt(sum) })}</div><div class="btns"><a class="btn go" href="#/orders" id="ckd">${t('to_orders')}</a><button class="btn" id="ckc">OK</button></div>`;
        $('#ckd').onclick = () => d.close(); $('#ckc').onclick = () => d.close();
        lotState.sel = new Set();
        if (location.hash.startsWith('#/lot/' + l.id)) pages.lot(new URLSearchParams(), l.id).catch(() => {});
      } catch (err) {
        $('#ckerr').textContent = errText(err); btn.disabled = false;
        if (err.status === 409) { pages.lot(new URLSearchParams(), l.id).catch(() => {}); }
      }
    };
  }

  pages.whole = async function whole() {
    const lots = await API.lots('open');
    const sogym = lots.filter(l => l.whole_only), free = lots.filter(l => !l.whole_only && l.slots_taken === 0);
    view.innerHTML = `<h1>${t('wh_t')}</h1><p class="lead">${t('wh_p')}</p>
      <h2>${t('wh_sogym')}</h2>
      <div class="cards">${sogym.map(lotCard).join('') || `<p class="mute">${t('wh_sogym_none')}</p>`}</div>
      <h2>${t('wh_free')}</h2><p class="mute">${t('wh_free_p')}</p>
      <div class="cards">${free.map(l => lotCard(l).replace('href="#/lot/' + l.id + '"', 'href="#/lot/' + l.id + '?all=1"')).join('') || `<p class="mute">${t('wh_none')}</p>`}</div>
      <div class="box" style="margin-top:32px"><h3>${t('wh_farmer')}</h3><a class="btn red" href="#/cabinet?add=1&whole=1">${t('wh_farmer_go')}</a></div>`;
  };

  pages.farmer = async function farmerProfile(q, id) {
    const lots = (await API.lots('')).filter(l => l.farmer_id === +id);
    const name = lots[0] ? lots[0].farmer_name : '';
    const places = [...new Set(lots.map(l => l.place))];
    view.innerHTML = `<p class="mute">${t('fp_t')}</p><h1>${esc(name || '—')}</h1>
      <div class="meta"><span>${t('fp_places')}: <b>${esc(places.join(', ') || '—')}</b></span><span>${t('fp_count')}: <b>${lots.length}</b></span></div>
      <div class="hint">${t('fp_note')}</div>
      <h2>${t('fp_lots')}</h2><div class="cards">${lots.map(lotCard).join('') || `<p class="mute">${t('no_lots')}</p>`}</div>`;
  };

  pages.farmers = async function forFarmers() {
    view.innerHTML = `<h1>${t('ff_t')}</h1><p class="lead">${t('ff_p')}</p>
      <div class="btns"><a class="btn red" href="#/cabinet?add=1">${t('ff_go')}</a></div>
      <div class="cols3" style="margin-top:28px">${[1, 2, 3].map(i => `<div class="box"><h3>${t(`ff_b${i}_t`)}</h3><p class="mute">${t(`ff_b${i}_p`)}</p></div>`).join('')}</div>
      <h2>${t('ff_steps_t')}</h2><div class="steps" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${[1, 2, 3, 4].map(i => `<div><p>${t('ff_s' + i)}</p></div>`).join('')}</div>
      <h2>${t('ff_calc_t')}</h2><p class="mute">${t('ff_calc_p')}</p>
      <div class="calc"><div class="box"><div class="grid2">
        <label class="f">${t('add_kg')}<input id="fc_kg" type="number" value="200" min="5" inputmode="numeric"></label>
        <label class="f">${t('add_ppk')}<input id="fc_p" type="number" value="4200" min="100" inputmode="numeric"></label></div></div>
        <div class="kpi"><div>${t('sum')}<b id="fc_out"></b></div></div></div>`;
    const calc = () => { $('#fc_out').textContent = fmt((+$('#fc_kg').value || 0) * (+$('#fc_p').value || 0)) + ' ₸'; };
    $('#fc_kg').oninput = $('#fc_p').oninput = calc; calc();
  };

  pages.cabinet = async function cabinet(q) {
    if (needLogin()) return;
    const lots = await API.farmerLots();
    view.innerHTML = `<h1>${t('cb_t')}</h1>
      <div class="btns"><button class="btn red" id="addBtn">${t('cb_add')}</button></div>
      <div id="addForm"></div>
      <h2>${t('cb_mine')}</h2>
      <div class="list">${lots.map(l => {
        const pct = Math.round(l.slots_taken / l.slots_total * 100);
        return `<div class="item" data-id="${l.id}">
          <div class="hd"><h3><a href="#/lot/${l.id}">${esc(lotTitle(l))}</a></h3><span class="price num">${fmt(l.total_price)} ₸</span></div>
          <div class="mute small">${esc(l.place)} · ${fmt(l.price_per_kg)} ${t('per_kg')}${l.butcher_date ? ` · ${t('butcher')}: ${I18N.date(l.butcher_date)}` : ''}</div>
          <div class="prog" style="margin-top:10px"><i style="width:${pct}%"></i></div>
          <div class="small mute">${t('eq_taken', { a: l.slots_taken, n: l.slots_total })} · ${pct}%</div>
          ${track(l.status)}
          <div class="btns"><button class="btn sm" data-a="pk">${t('cb_buyers')}</button>
            ${l.status === 'full' ? `<button class="btn sm go" data-a="packed">${t('cb_packed')}</button>` : ''}
            ${l.slots_taken === 0 ? `<button class="btn sm" data-a="del">${t('cb_remove')}</button>` : ''}</div>
          <div class="pk"></div></div>`;
      }).join('') || `<p class="mute">${t('cb_none')}</p>`}</div>`;
    $('#addBtn').onclick = () => addForm(false);
    if (q.get('add') === '1' || !lots.length) addForm(q.get('whole') === '1');
    view.querySelectorAll('.item [data-a]').forEach(b => b.onclick = async () => {
      const box = b.closest('.item'), id = box.dataset.id;
      try {
        if (b.dataset.a === 'pk') {
          const pk = await API.packages(id);
          box.querySelector('.pk').innerHTML = pk.length ? pk.map(o => `<div class="box" style="margin-top:10px"><b>${t('cb_pkg')}: ${esc(o.buyer_name)}</b> · <span class="num">${kg1(o.total_kg)} ${t('kg')}</span>${o.items.map(i => itemView(o.species, i)).join('')}</div>`).join('') : `<p class="mute">${t('cb_nobuyers')}</p>`;
        } else if (b.dataset.a === 'packed') { await API.setStatus(id, 'packed'); go(); }
        else if (b.dataset.a === 'del') { if (confirm(t('cb_remove_q'))) { await API.deleteLot(id); go(); } }
      } catch (e) { toast(errText(e)); }
    });
  };

  function addForm(whole) {
    const box = $('#addForm');
    if (box.innerHTML) { box.scrollIntoView({ behavior: 'smooth' }); return; }
    const u = API.user;
    box.innerHTML = `<form id="lotf" class="box" style="margin-top:16px;max-width:720px"><h3>${t('add_t')}</h3>
      <div class="grid2">
        <label class="f">${t('add_species')}<select name="species">${CAT.species.map(s => `<option value="${s.key}">${esc(I18N.speciesName(s.key))}</option>`).join('')}</select></label>
        <label class="f">${t('add_sex')}<select name="sex"></select></label>
        <label class="f">${t('add_age')}<input name="age_years" type="number" step="0.5" min="0.5" max="30" value="3" required inputmode="decimal"></label>
        <label class="f">${t('add_kg')}<input name="carcass_kg" type="number" min="5" max="800" value="200" required inputmode="decimal"></label>
        <label class="f">${t('add_ppk')}<input name="price_per_kg" type="number" min="100" max="100000" value="4200" required inputmode="numeric"></label>
        <label class="f">${t('add_name')}<input name="farmer_name" maxlength="60" value="${esc(u.name)}" required></label>
      </div>
      <label class="f">${t('add_place')}<input name="place" maxlength="80" required placeholder="Аршалы ауданы (50 км)"></label>
      <label class="f">${t('add_photo')}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <label class="chk"><input type="checkbox" name="whole_only" value="true" ${whole ? 'checked' : ''}> ${t('add_whole')}</label>
      <p class="mute small" id="lotprev"></p><div class="err" id="loterr"></div>
      <button class="btn red" type="submit">${t('add_go')}</button></form>`;
    const f = $('#lotf');
    const sexes = () => { const sp = CAT.species.find(s => s.key === f.species.value); f.sex.innerHTML = sp.sex.map(o => `<option value="${o.key}">${esc(sexText(sp.key, o.key))}</option>`).join(''); };
    const prev = () => {
      const sp = CAT.species.find(s => s.key === f.species.value), kg = +f.carcass_kg.value || 0, p = +f.price_per_kg.value || 0;
      let n = 0, sum = 0;
      n = sp.shares; sum = n * Math.round(Math.round(kg / n * 10) / 10 * p);
      $('#lotprev').textContent = t('add_preview', { n, sum: fmt(sum) });
    };
    f.species.onchange = () => { sexes(); prev(); };
    f.carcass_kg.oninput = f.price_per_kg.oninput = prev;
    sexes(); prev();
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try { const l = await API.createLot(new FormData(f)); toast(t('add_ok')); location.hash = '#/lot/' + l.id; }
      catch (err) { $('#loterr').textContent = errText(err); btn.disabled = false; }
    };
    box.scrollIntoView({ behavior: 'smooth' });
  }

  pages.orders = async function orders() {
    if (needLogin()) return;
    const list = await API.myOrders();
    view.innerHTML = `<h1>${t('or_t')}</h1><div class="list">${list.map(o => `
      <div class="item"><div class="hd"><h3><a href="#/lot/${o.lot_id}">${t('or_lot')}: ${esc(I18N.speciesName(o.species))}</a> · ${esc(o.farmer_name)}</h3><span class="price num">${fmt(o.total_price)} ₸</span></div>
        <div class="mute small">${esc(o.place)}${o.butcher_date ? ` · ${t('butcher')}: ${I18N.date(o.butcher_date)}` : ''} · ${t('or_delivery')}: ${t('ds_' + o.delivery_status)}</div>
        ${o.items.map(i => itemView(o.species, i)).join('')}
        <div><b>${t('or_total')}: ${kg1(o.total_kg)} ${t('kg')}</b></div>
        ${track(o.lot_status)}
        ${o.lot_status === 'open' ? `<button class="btn sm" data-id="${o.id}">${t('or_cancel')}</button>` : ''}
      </div>`).join('') || `<p class="mute">${t('or_none')}</p><a class="btn red" href="#/catalog">${t('hero_buy')}</a>`}</div>`;
    view.querySelectorAll('[data-id]').forEach(b => b.onclick = async () => {
      if (!confirm(t('or_cancel_q'))) return;
      try { await API.cancelOrder(b.dataset.id); go(); } catch (e) { toast(errText(e)); }
    });
  };

  pages.login = async function login(q) {
    const next = q.get('next') || '#/';
    if (API.user) { location.hash = next; return; }
    view.innerHTML = `<div class="narrow"><h1>${t('li_t')}</h1><p class="lead">${t('li_p')}</p>
      <form id="lf" class="box">
        <label class="f">${t('li_phone')}<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="+7 7__ ___ __ __"></label>
        <div id="codeBox" hidden><label class="f">${t('li_code')}<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="4"></label><div class="hint" id="dev" hidden></div></div>
        <div class="err" id="lerr"></div>
        <div class="btns"><button class="btn red" type="submit" id="lbtn">${t('li_send')}</button><button class="btn" type="button" id="lback" hidden>${t('li_again')}</button></div>
      </form>${API.demo ? `<div class="hint">${t('li_demo')}</div>` : ''}</div>`;
    const f = $('#lf');
    let step = 1;
    $('#lback').onclick = () => { step = 1; $('#codeBox').hidden = true; $('#lback').hidden = true; f.phone.disabled = false; $('#lbtn').textContent = t('li_send'); };
    f.onsubmit = async e => {
      e.preventDefault(); $('#lerr').textContent = '';
      const btn = $('#lbtn'); btn.disabled = true;
      try {
        if (step === 1) {
          const r = await API.sendCode(f.phone.value);
          step = 2; f.phone.disabled = true; $('#codeBox').hidden = false; $('#lback').hidden = false; btn.textContent = t('li_go');
          if (r.dev_code) { $('#dev').hidden = false; $('#dev').textContent = t('li_dev') + r.dev_code; f.code.value = r.dev_code; }
          f.code.focus();
        } else {
          const u = await API.verify(f.phone.value, f.code.value);
          if (u.role) location.hash = next; else chooseRole(next);
        }
      } catch (err) { $('#lerr').textContent = errText(err); }
      btn.disabled = false;
    };
  };

  // первый вход: один вопрос, покупатель или фермер
  const roleBtns = cur => ['buyer', 'farmer'].map(r => `<button type="button" class="box role ${cur === r ? 'on' : ''}" data-r="${r}" aria-pressed="${cur === r}"><b>${t('role_' + r)}</b><span class="mute small">${t('role_' + r + '_p')}</span></button>`).join('');
  function chooseRole(next) {
    renderChrome('login');
    view.innerHTML = `<div class="narrow"><h1>${t('role_t')}</h1><p class="lead">${t('role_p')}</p><div class="roles">${roleBtns('')}</div><div class="err" id="rerr"></div></div>`;
    view.querySelectorAll('.role').forEach(b => b.onclick = async () => {
      try {
        const u = await API.updateMe({ role: b.dataset.r });
        location.hash = next === '#/' && u.role === 'farmer' ? '#/cabinet' : next;
        renderChrome(location.hash.slice(2).split('?')[0]);
      } catch (err) { $('#rerr').textContent = errText(err); }
    });
  }

  pages.me = async function me() {
    if (needLogin()) return;
    const u = await API.me();
    view.innerHTML = `<div class="narrow"><h1>${t('me_t')}</h1><p class="mute">${esc(u.phone)}</p>
      <form id="mf" class="box">
        <label class="f">${t('me_name')}<input name="name" maxlength="60" value="${esc(u.name)}"></label>
        <label class="f">${t('me_addr')}<input name="address" maxlength="200" value="${esc(u.address)}"></label>
        <div class="f">${t('me_role')}<div class="roles">${roleBtns(u.role)}</div></div>
        <div class="btns"><button class="btn red" type="submit">${t('save')}</button><button class="btn" type="button" id="out">${t('nav_logout')}</button></div>
      </form></div>`;
    $('#out').onclick = () => { API.logout(); location.hash = '#/'; };
    view.querySelectorAll('.role').forEach(b => b.onclick = async () => {
      try { await API.updateMe({ role: b.dataset.r }); toast(t('saved')); pages.me(); renderChrome('me'); } catch (err) { toast(errText(err)); }
    });
    $('#mf').onsubmit = async e => {
      e.preventDefault();
      try { await API.updateMe(Object.fromEntries(new FormData(e.target))); toast(t('saved')); renderChrome('me'); } catch (err) { toast(errText(err)); }
    };
  };

  pages.admin = async function admin() {
    if (needLogin()) return;
    const list = await API.deliveries();
    const byLot = {};
    list.forEach(o => (byLot[o.lot_id] = byLot[o.lot_id] || []).push(o));
    view.innerHTML = `<h1>${t('ad_t')}</h1><p class="lead">${t('ad_p')}</p><div class="list">${Object.entries(byLot).map(([id, os]) => `
      <div class="item"><div class="hd"><h3><a href="#/lot/${id}">${t('or_lot')} #${id}: ${esc(I18N.speciesName(os[0].species))}</a> · ${esc(os[0].farmer_name)}, ${esc(os[0].place)}</h3>
        ${os[0].lot_status === 'packed' ? `<button class="btn sm go" data-lot="${id}">${t('ad_ship')}</button>` : ''}</div>
        ${track(os[0].lot_status)}
        <div class="scroll"><table><tbody>${os.map(o => `<tr><td><b>${esc(o.buyer_name)}</b><div class="desc" style="display:block">${esc(o.phone)} · ${esc(o.address)}</div></td>
          <td class="n">${kg1(o.total_kg)} ${t('kg')}</td><td>${t('ds_' + o.delivery_status)}</td>
          <td>${o.lot_status === 'shipping' && o.delivery_status !== 'delivered' ? `<button class="tb" data-order="${o.id}">${t('ad_done')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      </div>`).join('') || `<p class="mute">${t('ad_none')}</p>`}</div>`;
    view.querySelectorAll('[data-lot]').forEach(b => b.onclick = async () => { try { await API.setStatus(b.dataset.lot, 'shipping'); go(); } catch (e) { toast(errText(e)); } });
    view.querySelectorAll('[data-order]').forEach(b => b.onclick = async () => { try { await API.setDelivery(b.dataset.order, 'delivered'); go(); } catch (e) { toast(errText(e)); } });
  };

  pages.investors = async function investors() {
    const chain = (items, cut) => `<div class="chain">${items.map((k, i) => `${i ? '<i>→</i>' : ''}<span class="${cut.includes(k) ? 'x' : ''}">${t('ch_' + k)}</span>`).join('')}</div>`;
    view.innerHTML = `<h1>${t('iv_t')}</h1><p class="lead">${t('iv_p')}</p>
      <div class="cols2">
        <div class="box"><h3>${t('iv_prob_t')}</h3><p class="mute">${t('iv_prob_p')}</p><p class="small"><b>${t('iv_chain_old')}</b></p>${chain(['farmer', 'reseller', 'bazaar', 'shop', 'buyer'], [])}</div>
        <div class="box"><h3>${t('iv_sol_t')}</h3><p class="mute">${t('iv_sol_p')}</p><p class="small"><b>${t('iv_chain_new')}</b></p>${chain(['farmer', 'reseller', 'bazaar', 'buyer'], ['reseller', 'bazaar'])}</div>
      </div>
      <h2>${t('iv_calc_t')}</h2><p class="mute">${t('iv_calc_p')}</p>
      <div class="calc"><form class="box" id="ic"><div class="grid2">
        ${[['kg', 'iv_kg', 200], ['farm', 'iv_farm', 4200], ['resell', 'iv_resell', 3500], ['retail', 'iv_retail', 4800], ['fee', 'iv_fee', 7], ['deliv', 'iv_deliv', 1500], ['orders', 'iv_orders', 5]]
          .map(([n, k, v]) => `<label class="f">${t(k)}<input name="${n}" type="number" value="${v}" min="0" inputmode="decimal"></label>`).join('')}
      </div></form>
      <div class="kpi"><div>${t('iv_r_farmer')}<b id="r1"></b></div><div>${t('iv_r_buyer')}<b id="r2"></b></div><div>${t('iv_r_us')}<b id="r3"></b></div></div></div>
      <div class="cols2" style="margin-top:32px">
        <div><h2 style="margin-top:0">${t('iv_ready_t')}</h2><ul class="tick">${t('iv_ready').map(x => `<li>${x}</li>`).join('')}</ul></div>
        <div><h2 style="margin-top:0">${t('iv_next_t')}</h2><ul class="tick">${t('iv_next').map(x => `<li>${x}</li>`).join('')}</ul></div>
      </div>`;
    const f = $('#ic');
    const calc = () => {
      const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, +x || 0]));
      const buyerPrice = v.farm * (1 + v.fee / 100);
      $('#r1').textContent = fmt(v.kg * (v.farm - v.resell)) + ' ₸';
      $('#r2').textContent = fmt(v.kg * (v.retail - buyerPrice) - v.deliv * v.orders) + ' ₸';
      $('#r3').textContent = fmt(v.kg * v.farm * v.fee / 100 + v.deliv * v.orders) + ' ₸';
    };
    f.oninput = calc; calc();
  };

  // ---------- роутер ----------
  async function go() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    const [name, arg] = path.split('/');
    renderChrome(name);
    const dlg = $('#dlg'); if (dlg.open) dlg.close();
    const page = pages[name] || pages[''];
    loading();
    window.scrollTo(0, 0);
    try { await page(new URLSearchParams(qs || ''), arg); }
    catch (e) { fail(e, go); }
  }
  document.querySelectorAll('.lang button').forEach(b => b.onclick = () => { I18N.set(b.dataset.l); go(); });
  $('#theme').onclick = () => {
    const dark = document.documentElement.dataset.theme !== 'dark';
    if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('ett-theme', dark ? 'dark' : 'light'); } catch (e) {}
    renderChrome(location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]);
  };
  $('#burger').onclick = () => { const m = $('#menu'); m.classList.toggle('open'); $('#burger').setAttribute('aria-expanded', m.classList.contains('open')); };
  window.addEventListener('hashchange', go);

  (async function start() {
    I18N.set(I18N.lang);
    loading();
    await API.init();
    try { CAT = await API.catalog(); } catch (e) { CAT = window.ETT_DEMO_CATALOG; }
    if (API.user) API.me().catch(() => {});
    go();
  })();
})();
