// ettapp — страницы сайта. Один файл index.html, адреса вида #/lot/1.
// Данные берутся из API бэкенда (js/api.js), без сервера — из демо (js/mock.js).
(function () {
  const { t } = I18N;
  const $ = s => document.querySelector(s);
  const view = $('#view');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('ru-RU').replace(/[\s,]/g, ' ');
  const kg1 = n => (Math.round(n * 10) / 10).toLocaleString('ru-RU');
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
  function partName(s, withSide) {
    const ru = s.name_ru ? s.name_ru[0].toUpperCase() + s.name_ru.slice(1) : '';
    let n = I18N.lang === 'kz' || !ru ? s.name : `${s.name} · ${ru.toLowerCase()}`;
    if (withSide && s.side) n += ` (${t(s.side === 'L' ? 'side_l' : 'side_r')})`;
    return n;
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
      <div class="pic">${pic}<span class="tag ${l.status}">${statusName(l.status)}</span></div>
      <div class="body">
        <h3>${esc(I18N.speciesName(l.species))} · ${kg1(l.carcass_kg)} ${t('kg')}</h3>
        <div class="mute small">${esc(l.farmer_name)} · ${esc(l.place)}</div>
        <div class="mute small">${sexText(l.species, l.sex)}, ${ageText(l.age_years)}</div>
        <div class="price">${fmt(l.price_per_kg)} ${t('per_kg')}</div>
        <div class="prog"><i style="width:${pct}%"></i></div>
        <div class="small mute">${l.status === 'open' ? `${t('taken')} ${l.slots_taken} ${t('parts_of')} ${l.slots_total}` : l.butcher_date ? `${t('butcher')}: ${I18N.date(l.butcher_date)}` : ''}</div>
      </div></a>`;
  }

  // ---------- шапка ----------
  function renderChrome(route) {
    const u = API.user;
    const links = [['#/catalog', 'nav_catalog'], ['#/whole', 'nav_whole'], ['#/farmers', 'nav_farmers'], ['#/investors', 'nav_investors']];
    if (u) links.push(['#/orders', 'nav_orders'], ['#/cabinet', 'nav_cabinet']);
    if (u && u.is_admin) links.push(['#/admin', 'nav_admin']);
    links.push(u ? ['#/me', null] : ['#/login', 'nav_login']);
    $('#menu').innerHTML = links.map(([h, k]) => `<a href="${h}" class="${route === h.slice(2) ? 'on' : ''}">${k ? t(k) : esc(u.name || u.phone)}</a>`).join('');
    $('#menu').classList.remove('open');
    $('#burger').setAttribute('aria-expanded', 'false');
    $('#burger').setAttribute('aria-label', t('menu'));
    document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === I18N.lang));
    const demo = $('#demo');
    demo.hidden = !API.demo;
    if (API.demo) { demo.innerHTML = `${t('demo_bar')}<button id="reset">${t('demo_reset')}</button>`; $('#reset').onclick = () => { Mock.reset(); API.logout(); go(); }; }
    $('#foot').innerHTML = `<div>${t('footer')}</div>`;
  }

  // ---------- страницы ----------
  const pages = {};

  pages[''] = async function home() {
    const lots = await API.lots('open');
    const demoLot = { species: 'horse', side: 'L' };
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
      <p><a class="btn" href="#/catalog">${t('all_lots')} →</a></p>
      <h2>${t('who_t')}</h2>
      <div class="cols3">
        ${[['who_buyer', '#/catalog'], ['who_farmer', '#/farmers'], ['who_inv', '#/investors']].map(([k, h]) => `<div class="box"><h3>${t(k)}</h3><p class="mute">${t(k + '_p')}</p><a href="${h}">${t('more')} →</a></div>`).join('')}
      </div>`;
    // картинка-пример: схема с частью «чужих» и «ваших» частей
    const parts = CAT.species.find(s => s.key === demoLot.species).parts;
    const slots = []; parts.forEach(p => (p.paired ? ['L', 'R'] : ['']).forEach(sd => slots.push({ id: p.key + sd, part: p.key, side: sd, name: p.name, kg: Math.round(p.share_pct * 2.1 * 10) / 10 })));
    const st = s => ['rib', 'jal', 'jamb'].includes(s.part) ? 'sel' : ['neck', 'ortan', 'jaur'].includes(s.part) ? 'took' : 'free';
    $('#heroFig').innerHTML = Carcass.svg({ slots, side: 'L', state: st, showKg: false });
  };

  pages.catalog = async function catalog(q) {
    const sp = q.get('sp') || '', st = q.get('st') || 'open';
    const lots = (await API.lots(st === 'open' ? 'open' : '')).filter(l => (!sp || l.species === sp) && (st !== 'done' || l.status !== 'open'));
    const chip = (k, v, label, cur) => `<button class="chip" data-k="${k}" data-v="${v}" aria-pressed="${cur === v}">${label}</button>`;
    view.innerHTML = `<h1>${t('cat_t')}</h1><p class="lead">${t('cat_p')}</p>
      <div class="chips">${chip('sp', '', t('f_all'), sp)}${CAT.species.map(s => chip('sp', s.key, esc(I18N.speciesName(s.key)), sp)).join('')}</div>
      <div class="chips">${chip('st', 'open', t('f_open'), st)}${chip('st', 'done', t('f_done'), st)}${chip('st', 'all', t('f_all'), st)}</div>
      <div class="cards">${lots.map(lotCard).join('') || `<p class="mute">${t('no_lots')}</p>`}</div>`;
    view.querySelectorAll('.chip').forEach(b => b.onclick = () => {
      const p = new URLSearchParams({ sp, st }); p.set(b.dataset.k, b.dataset.v);
      location.hash = '#/catalog?' + p;
    });
  };

  // ----- страница туши со схемой -----
  const lotState = { id: 0, sel: new Set(), side: 'L' };
  pages.lot = async function lotPage(q, id) {
    if (lotState.id !== +id) { lotState.id = +id; lotState.sel = new Set(); lotState.side = 'L'; }
    try { const saved = JSON.parse(sessionStorage.getItem('ett-sel') || 'null'); if (saved && saved.id === +id) lotState.sel = new Set(saved.sel); sessionStorage.removeItem('ett-sel'); } catch (e) {}
    const l = await API.lot(id);
    if (q.get('all') === '1' && l.status === 'open') l.slots.filter(s => !s.taken).forEach(s => lotState.sel.add(s.id));
    const open = l.status === 'open';
    view.innerHTML = `
      <h1>${esc(lotTitle(l))}</h1>
      <div class="meta">
        <span>${t('farm')}: <b><a href="#/farmer/${l.farmer_id}">${esc(l.farmer_name)}</a></b></span>
        <span>${t('place')}: <b>${esc(l.place)}</b></span>
        <span>${t('age')}: <b>${ageText(l.age_years)}</b></span>
        <span>${t('sex')}: <b>${sexText(l.species, l.sex)}</b></span>
        <span>${t('price')}: <b>${fmt(l.price_per_kg)} ${t('per_kg')}</b></span>
        ${l.butcher_date ? `<span>${t('butcher')}: <b>${I18N.date(l.butcher_date)}</b></span>` : ''}
      </div>
      ${open ? '' : `<div class="hint">${t('lot_closed')}</div>${track(l.status)}`}
      <div class="lot">
        <div>
          <div class="sides" id="sides"></div>
          <div class="fig ${open ? '' : 'ro'}" id="fig"></div>
          <div class="legend">
            <span><i style="background:var(--free)"></i>${t('lg_free')}</span>${open ? `<span><i style="background:var(--mine)"></i>${t('lg_sel')}</span>` : ''}
            <span><i style="background:var(--own)"></i>${t('lg_own')}</span><span><i style="background:var(--took)"></i>${t('lg_took')}</span>
          </div>
          <p class="small mute">${t('head_note')}</p>
          ${open ? '<div class="presets" id="presets"></div>' : ''}
          ${l.photo_url ? `<p><img src="${esc(API.photo(l.photo_url))}" alt="" style="max-width:100%;border-radius:14px"></p>` : ''}
        </div>
        <aside class="panel" id="panel"></aside>
      </div>
      <h2>${t('list_t')}</h2>
      <div class="scroll"><table id="tbl"></table></div>
      <p class="small mute">${t('lot_note')}</p>`;
    drawLot(l);
  };

  function drawLot(l) {
    const S = lotState, open = l.status === 'open';
    const state = s => s.mine ? 'own' : s.taken ? 'took' : S.sel.has(s.id) ? 'sel' : 'free';
    const toggle = id => {
      const s = l.slots.find(x => x.id === id);
      if (!open || !s || s.taken) return;
      S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id);
      drawLot(l);
    };
    const count = side => l.slots.filter(s => s.side === side && S.sel.has(s.id)).length;
    $('#sides').innerHTML = ['L', 'R'].map(sd => `<button data-s="${sd}" aria-pressed="${S.side === sd}">${t('side_' + sd)}${count(sd) ? `<em>${count(sd)}</em>` : ''}</button>`).join('');
    $('#sides').querySelectorAll('button').forEach(b => b.onclick = () => { S.side = b.dataset.s; drawLot(l); });
    const fig = $('#fig');
    fig.innerHTML = Carcass.svg({ slots: l.slots, side: S.side, state, interactive: open, showKg: true });
    fig.querySelectorAll('[data-slot]').forEach(el => {
      el.onclick = () => toggle(el.dataset.slot);
      el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(el.dataset.slot); } };
    });

    // готовые наборы: берём свободную сторону, предпочитая ту, что на экране
    if (open) {
      const pick = keys => {
        const out = [];
        for (const k of keys) {
          const c = l.slots.filter(s => s.part === k && !s.taken).sort((a, b) => (a.side === S.side ? -1 : 0) - (b.side === S.side ? -1 : 0));
          if (c[0]) out.push(c[0].id);
        }
        return out;
      };
      const free = l.slots.filter(s => !s.taken);
      const sideFree = sd => free.filter(s => s.side === sd).map(s => s.id);
      const presets = [
        ['pr_qazy', pick(['rib', 'jal', 'jamb'])], ['pr_tabaq', pick(['jamb', 'ortan', 'asyq', 'jaya', 'tail'])], ['pr_small', pick(['asyq']).length ? pick(['asyq']) : pick(['kari'])],
        ['pr_side', sideFree(S.side).length >= sideFree(S.side === 'L' ? 'R' : 'L').length ? sideFree(S.side) : sideFree(S.side === 'L' ? 'R' : 'L')], ['pr_all', free.map(s => s.id)],
      ].filter(([, ids]) => ids.length && ids.some(id => l.slots.find(s => s.id === id).is_jilik));
      const kgOf = ids => ids.reduce((a, id) => a + l.slots.find(s => s.id === id).kg, 0);
      $('#presets').innerHTML = presets.map(([k, ids], i) => `<button class="chip" data-i="${i}">${t(k)} · ${kg1(kgOf(ids))} ${t('kg')}</button>`).join('');
      $('#presets').querySelectorAll('.chip').forEach(b => b.onclick = () => { S.sel = new Set(presets[b.dataset.i][1]); drawLot(l); });
    }

    // панель доли
    const sel = l.slots.filter(s => S.sel.has(s.id));
    const own = l.slots.filter(s => s.mine);
    const total = l.slots.reduce((a, s) => a + s.kg, 0);
    const kg = sel.reduce((a, s) => a + s.kg, 0), sum = sel.reduce((a, s) => a + s.price, 0);
    const took = l.slots.filter(s => s.taken).reduce((a, s) => a + s.kg, 0);
    const hasJilik = sel.some(s => s.is_jilik) || own.some(s => s.is_jilik);
    const pctTaken = Math.round((took + kg) / total * 100);
    $('#panel').innerHTML = `
      <h3>${t('share_t')}</h3>
      <div class="bar">${l.slots.map(s => `<div class="${state(s)}" style="flex:${s.kg}" title="${esc(partName(s, true))}, ${s.kg} ${t('kg')}"></div>`).join('')}</div>
      <div class="barcap"><span>${pctTaken}% ${t('of_carcass')}</span><span>${t('free')}: ${kg1(total - took - kg)} ${t('kg')}</span></div>
      ${open ? `
        <ul class="sel-list">${sel.map(s => `<li>${esc(partName(s, true))}<span class="num">${kg1(s.kg)} ${t('kg')}</span><button class="x" data-id="${s.id}" aria-label="${t('rm')}">×</button></li>`).join('')}</ul>
        ${sel.length ? '' : `<p class="empty mute small">${t('none_sel')}</p>`}
        <div class="tot"><div>${t('weight')}<b>${kg1(kg)} ${t('kg')}</b>${Math.round(kg / total * 100)}% ${t('of_carcass')}</div><div>${t('sum')}<b>${fmt(sum)} ₸</b>${fmt(l.price_per_kg)} ${t('per_kg')}</div></div>
        <div class="err">${sel.length && !hasJilik ? t('need_jilik') : ''}</div>
        <button class="btn go" id="book" ${sel.length && hasJilik ? '' : 'disabled'}>${API.user ? t('book') : t('login_book')}</button>`
      : own.length ? `<p>${t('yours')}: ${own.map(s => esc(partName(s, true))).join(', ')}</p><a class="btn" href="#/orders">${t('to_orders')}</a>` : ''}`;
    $('#panel').querySelectorAll('.x').forEach(b => b.onclick = () => toggle(b.dataset.id));
    const book = $('#book');
    if (book) book.onclick = () => {
      if (!API.user) { sessionStorage.setItem('ett-sel', JSON.stringify({ id: l.id, sel: [...S.sel] })); needLogin(); return; }
      checkout(l, sel, kg, sum);
    };

    // таблица частей
    $('#tbl').innerHTML = `<thead><tr><th>${t('c_part')}</th><th>${t('c_side')}</th><th class="n">${t('c_kg')}</th><th class="n">${t('c_price')}</th><th>${t('c_state')}</th></tr></thead><tbody>` +
      l.slots.map(s => {
        const c = state(s);
        return `<tr class="${c === 'sel' ? 'rowsel' : ''}"><td><b>${esc(s.name)}</b>${I18N.lang === 'ru' ? ` · ${esc(s.name_ru)}` : ''}${s.is_jilik ? ` <span class="pill j">${t('jilik')}</span>` : ''}<div class="desc">${t('d_' + s.part)}</div></td>
          <td>${s.side ? t(s.side === 'L' ? 'side_l' : 'side_r') : '—'}</td><td class="n">${kg1(s.kg)} ${t('kg')}</td><td class="n">${fmt(s.price)} ₸</td>
          <td>${c === 'took' ? t('took') : c === 'own' ? `<b>${t('yours')}</b>` : open ? `<button class="tb ${c === 'sel' ? 'on' : ''}" data-id="${s.id}">${c === 'sel' ? t('rm') : t('add')}</button>` : ''}</td></tr>`;
      }).join('') + '</tbody>';
    $('#tbl').querySelectorAll('.tb').forEach(b => b.onclick = () => toggle(b.dataset.id));
  }

  function checkout(l, sel, kg, sum) {
    const u = API.user, d = $('#dlg');
    d.innerHTML = `<form method="dialog" id="ck"><h3>${t('ck_t')}</h3>
      <p class="mute small">${esc(lotTitle(l))} · ${sel.map(s => esc(partName(s, true))).join(', ')}</p>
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
    const lots = (await API.lots('open')).filter(l => l.slots_taken === 0);
    view.innerHTML = `<h1>${t('wh_t')}</h1><p class="lead">${t('wh_p')}</p>
      <h2>${t('wh_free')}</h2>
      <div class="cards">${lots.map(l => lotCard(l).replace('href="#/lot/' + l.id + '"', 'href="#/lot/' + l.id + '?all=1"')).join('') || `<p class="mute">${t('wh_none')}</p>`}</div>
      <h2>${t('wh_form_t')}</h2><p class="mute">${t('wh_form_p')}</p>
      <form id="sogym" class="box narrow">
        <label class="f">${t('wh_species')}<select name="species">${CAT.species.map(s => `<option value="${s.key}">${esc(I18N.speciesName(s.key))}</option>`).join('')}</select></label>
        <div class="grid2"><label class="f">${t('wh_weight')}<input name="kg" type="number" min="10" max="800" inputmode="numeric" placeholder="200"></label>
        <label class="f">${t('wh_when')}<input name="when" type="month"></label></div>
        <label class="chk"><input type="checkbox" name="cut" checked> ${t('wh_cut')}</label>
        <div class="grid2"><label class="f">${t('wh_name')}<input name="name" required value="${esc(API.user ? API.user.name : '')}"></label>
        <label class="f">${t('wh_phone')}<input name="phone" required type="tel" inputmode="tel" value="${esc(API.user ? API.user.phone : '')}" placeholder="+7 7__ ___ __ __"></label></div>
        <label class="f">${t('wh_comment')}<textarea name="comment" rows="2"></textarea></label>
        <button class="btn red" type="submit">${t('wh_send')}</button><div id="whok"></div>
      </form>`;
    $('#sogym').onsubmit = e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const text = `ettapp: заявка на соғым\n${I18N.speciesName(f.species)}, ~${f.kg || '?'} кг, ${f.when || ''}\n${f.cut ? 'Разделать по жіліктерам' : 'Без разделки'}\n${f.name}, ${f.phone}\n${f.comment || ''}`;
      const wa = (window.ETT_CONFIG || {}).whatsapp;
      if (wa) window.open('https://wa.me/' + wa.replace(/\D/g, '') + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
      else { try { const a = JSON.parse(localStorage.getItem('ett-sogym') || '[]'); a.push({ ...f, at: new Date().toISOString() }); localStorage.setItem('ett-sogym', JSON.stringify(a)); } catch (x) {} }
      $('#whok').innerHTML = `<div class="ok">${t(wa ? 'wh_ok_wa' : 'wh_ok_local')}</div>`;
    };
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
          <div class="small mute">${t('taken')} ${l.slots_taken} ${t('parts_of')} ${l.slots_total} · ${pct}%</div>
          ${track(l.status)}
          <div class="btns"><button class="btn sm" data-a="pk">${t('cb_buyers')}</button>
            ${l.status === 'full' ? `<button class="btn sm go" data-a="packed">${t('cb_packed')}</button>` : ''}
            ${l.slots_taken === 0 ? `<button class="btn sm" data-a="del">${t('cb_remove')}</button>` : ''}</div>
          <div class="pk"></div></div>`;
      }).join('') || `<p class="mute">${t('cb_none')}</p>`}</div>`;
    $('#addBtn').onclick = () => addForm();
    if (q.get('add') === '1' || !lots.length) addForm();
    view.querySelectorAll('.item [data-a]').forEach(b => b.onclick = async () => {
      const box = b.closest('.item'), id = box.dataset.id;
      try {
        if (b.dataset.a === 'pk') {
          const pk = await API.packages(id);
          box.querySelector('.pk').innerHTML = pk.length ? pk.map(o => `<div class="box" style="margin-top:10px"><b>${t('cb_pkg')}: ${esc(o.buyer_name)}</b> · <span class="num">${kg1(o.total_kg)} ${t('kg')}</span><div class="pills">${o.items.map(i => `<span class="pill ${i.is_jilik ? 'j' : ''}">${esc(i.name)}${i.side ? ' (' + t(i.side === 'L' ? 'side_l' : 'side_r') + ')' : ''} · ${kg1(i.kg)}</span>`).join('')}</div></div>`).join('') : `<p class="mute">${t('cb_nobuyers')}</p>`;
        } else if (b.dataset.a === 'packed') { await API.setStatus(id, 'packed'); go(); }
        else if (b.dataset.a === 'del') { if (confirm(t('cb_remove_q'))) { await API.deleteLot(id); go(); } }
      } catch (e) { toast(errText(e)); }
    });
  };

  function addForm() {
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
      <p class="mute small" id="lotprev"></p><div class="err" id="loterr"></div>
      <button class="btn red" type="submit">${t('add_go')}</button></form>`;
    const f = $('#lotf');
    const sexes = () => { const sp = CAT.species.find(s => s.key === f.species.value); f.sex.innerHTML = sp.sex.map(o => `<option value="${o.key}">${esc(sexText(sp.key, o.key))}</option>`).join(''); };
    const prev = () => {
      const sp = CAT.species.find(s => s.key === f.species.value), kg = +f.carcass_kg.value || 0, p = +f.price_per_kg.value || 0;
      let n = 0, sum = 0;
      sp.parts.forEach(x => { const k = Math.round(x.share_pct / 100 * kg * 10) / 10; const c = x.paired ? 2 : 1; n += c; sum += c * Math.round(k * p); });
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
        <div class="pills">${o.items.map(i => `<span class="pill ${i.is_jilik ? 'j' : ''}">${esc(i.name)}${i.side ? ' (' + t(i.side === 'L' ? 'side_l' : 'side_r') + ')' : ''} · ${kg1(i.kg)} ${t('kg')}</span>`).join('')}</div>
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
          await API.verify(f.phone.value, f.code.value);
          location.hash = next;
        }
      } catch (err) { $('#lerr').textContent = errText(err); }
      btn.disabled = false;
    };
  };

  pages.me = async function me() {
    if (needLogin()) return;
    const u = await API.me();
    view.innerHTML = `<div class="narrow"><h1>${t('me_t')}</h1><p class="mute">${esc(u.phone)}</p>
      <form id="mf" class="box">
        <label class="f">${t('me_name')}<input name="name" maxlength="60" value="${esc(u.name)}"></label>
        <label class="f">${t('me_addr')}<input name="address" maxlength="200" value="${esc(u.address)}"></label>
        <div class="btns"><button class="btn red" type="submit">${t('save')}</button><button class="btn" type="button" id="out">${t('nav_logout')}</button></div>
      </form></div>`;
    $('#out').onclick = () => { API.logout(); location.hash = '#/'; };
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
