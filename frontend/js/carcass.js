// Схема туши (вид сбоку) по дизайну прототипа zhylky-carcass.html.
// Каждая область — часть из catalog.go. Покупатель берёт равную долю, а схема
// показывает, из каких частей собраны куски его доли. Парные части есть на левой
// и правой стороне: схема показывает одну сторону, правая нарисована зеркально.
window.Carcass = (function () {
  // key: часть в catalog.go; lx, ly: где подпись
  const REGIONS = [
    { key: 'jal', lx: 258, ly: 116, small: 1, d: 'M190 130 Q240 80 312 98 L312 124 Q246 110 190 152Z' },
    { key: 'neck', lx: 258, ly: 210, d: 'M190 152 Q246 110 312 124 L312 300 Q250 292 192 242Z' },
    { key: 'jaur', lx: 377, ly: 172, d: 'M312 98 Q372 88 442 100 L442 250 L312 250Z' },
    { key: 'tokp', lx: 384, ly: 284, d: 'M312 250 L442 250 L462 330 Q382 346 322 322 Q302 292 312 250Z' },
    { key: 'kari', lx: 400, ly: 374, d: 'M348 334 L446 338 L432 422 L368 422Z' },
    { key: 'spine', lx: 542, ly: 146, d: 'M442 100 Q542 110 642 106 L642 176 L442 176Z' },
    { key: 'rib', lx: 545, ly: 238, d: 'M442 176 L642 176 L642 296 L452 296 L442 250Z' },
    { key: 'brisket', lx: 548, ly: 324, small: 1, d: 'M452 296 L642 296 L642 336 Q542 352 462 330Z' },
    { key: 'jaya', lx: 708, ly: 172, d: 'M642 106 Q702 98 762 112 L776 240 L642 240Z' },
    { key: 'jamb', lx: 820, ly: 192, d: 'M762 112 Q832 118 866 165 Q880 225 852 270 L776 270 L776 240Z' },
    { key: 'ortan', lx: 742, ly: 298, d: 'M642 240 L776 240 L776 270 L852 270 Q842 330 802 360 L702 360 Q652 346 642 336Z' },
    { key: 'asyq', lx: 756, ly: 396, d: 'M706 360 L802 360 L786 442 L726 442Z' },
  ];
  const HEAD = 'M60 140 Q85 100 150 105 L190 130 L190 150 Q196 200 190 240 Q140 252 95 226 Q50 195 60 140Z';
  const GHOST = 'M372 422 L428 422 L420 500 L380 500Z M730 442 L782 442 L776 500 L738 500Z M866 165 Q930 190 940 300';
  // У коровы и барана нет жал и жая: там шея и құйымшақ/құйрық.
  const ALIAS = { jal: ['jal', 'neck'], jaya: ['jaya', 'tail'] };

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // parts: части туши из каталога (catalog.species[].parts). side: 'L' | 'R'.
  // state(pieceId) -> free | sel | own | took | none, где pieceId = 'ortan_L', 'neck', ...
  // hl: множество pieceId, которые подсвечиваются обводкой (доля под курсором).
  function pieceOf(parts, key, side) {
    for (const k of ALIAS[key] || [key]) {
      const p = parts.find(x => x.key === k);
      if (p) return { part: p, id: p.paired ? k + '_' + side : k };
    }
    return null;
  }
  // slices(pieceId) -> [{id, state, hl}]: часть разрезана поровну, каждый кусок
  // красится по своей доле. Без slices часть закрашивается целиком по state().
  function xRange(d) {
    const xs = d.match(/-?\d+(\.\d+)?/g).map(Number).filter((_, i) => i % 2 === 0);
    return [Math.min(...xs), Math.max(...xs)];
  }
  function sliced(r, title, list) {
    const [x0, x1] = xRange(r.d), w = (x1 - x0) / list.length;
    return `<clipPath id="cut-${r.key}"><path d="${r.d}"/></clipPath><g clip-path="url(#cut-${r.key})"><title>${esc(title)}</title>` +
      list.map((s, i) => `<rect class="part cut ${s.state}${s.hl ? ' hl' : ''}" data-share="${s.id}" x="${(x0 + i * w).toFixed(1)}" y="80" width="${w.toFixed(1)}" height="430"/>`).join('') +
      `</g><path class="edge" d="${r.d}"/>`;
  }
  function svg({ parts, side, state, hl, interactive, slices }) {
    const mirror = side === 'R';
    const X = x => (mirror ? 1000 - x : x);
    let shapes = '', labels = '';
    for (const r of REGIONS) {
      const pc = pieceOf(parts, r.key, side);
      if (!pc) { shapes += `<path class="part none" d="${r.d}"/>`; continue; }
      const st = slices ? 'free' : state(pc.id);
      const title = `${pc.part.name}${pc.part.paired ? ' (' + (side === 'L' ? 'сол' : 'оң') + ')' : ''}`;
      const on = hl && hl.has(pc.id) ? ' hl' : '';
      if (slices) shapes += sliced(r, title, slices(pc.id));
      else shapes += `<path class="part ${st}${on}" data-piece="${pc.id}" d="${r.d}" ${interactive && st !== 'none' ? 'tabindex="0" role="button"' : ''} aria-label="${esc(title)}"><title>${esc(title)}</title></path>`;
      const lines = r.small ? [pc.part.name] : pc.part.name.split(' ');
      const y0 = r.ly - (lines.length - 1) * (r.small ? 16 : 19) * 0.55;
      labels += `<text class="lbl ${r.small ? 'sm ' : ''}${slices ? 'oncut' : st}" x="${X(r.lx)}" y="${y0}">` +
        lines.map((w, i) => `<tspan x="${X(r.lx)}" dy="${i ? '1.1em' : 0}">${esc(w)}</tspan>`).join('') + '</text>';
    }
    // подсвеченные куски рисуем поверх, чтобы обводка была видна целиком
    return `<svg viewBox="40 78 920 432" role="group" class="carcass">
      <defs><pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="var(--took)"/><line y2="10" stroke="var(--bg)" stroke-width="3"/></pattern>
      <pattern id="ownp" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="var(--own)"/><line y2="12" stroke="var(--mine)" stroke-width="5"/></pattern></defs>
      <g ${mirror ? 'transform="translate(1000 0) scale(-1 1)"' : ''}>
        <path class="ghost" d="${GHOST}"/>
        <path class="head" d="${HEAD}"/>
        ${shapes}
        ${REGIONS.map(r => { const pc = pieceOf(parts, r.key, side); return !slices && pc && hl && hl.has(pc.id) ? `<path class="hlo" d="${r.d}"/>` : ''; }).join('')}
      </g>
      <text class="lbl head-l" x="${X(128)}" y="182">Бас</text>
      ${labels}
    </svg>`;
  }

  // Мини-схема для карточек каталога: без подписей, только заполнение.
  function mini(pct) {
    return `<svg viewBox="40 80 920 440" class="mini" aria-hidden="true"><defs><clipPath id="mc${pct}"><rect x="40" y="80" width="${9.2 * pct}" height="440"/></clipPath></defs>
      <g class="m-free">${REGIONS.map(r => `<path d="${r.d}"/>`).join('')}<path d="${HEAD}"/></g>
      <g class="m-took" clip-path="url(#mc${pct})">${REGIONS.map(r => `<path d="${r.d}"/>`).join('')}</g></svg>`;
  }

  return { svg, mini, REGIONS, pieceOf };
})();
