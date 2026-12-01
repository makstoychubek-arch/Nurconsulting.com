/* Снег и шапка Санты на логотипе (по просьбе владельца, 1 декабря 2026).
   Лёгкий холст поверх страницы, клики не перехватывает; при обновлении страницы снежинки продолжают с тех же мест;
   не идёт в фоновой вкладке и при «уменьшить анимацию»; выключается кнопкой (nr_snow_off). */
(function (root) {
    'use strict';
    var doc = root.document;
    if (!doc || !doc.body) return;

    function ls(get, k, v) { try { return get ? root.localStorage.getItem(k) : root.localStorage.setItem(k, v); } catch (e) { return null; } }
    var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var off0 = ls(true, 'nr_snow_off') === '1';
    if (off0) doc.documentElement.classList.add('nr-snow-off');

    // ---------- шапка Санты на логотипах NR ----------
    var st = doc.createElement('style');
    st.textContent = '.nr-hat-wrap{position:relative;display:inline-block;line-height:0;flex-shrink:0;overflow:visible}'
        + '.nr-hat{position:absolute;left:-10%;top:-34%;width:76%;height:auto;transform:rotate(-14deg);pointer-events:none;z-index:2}'
        + 'html.nr-snow-off .nr-hat{display:none}'
        + '#nr-snow{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50}'
        + '#nr-snow-btn{position:fixed;right:14px;bottom:14px;width:30px;height:30px;border-radius:50%;border:1px solid var(--text-primary,#000);background:var(--bg,#fff);color:var(--text-primary,#000);font-size:15px;line-height:1;opacity:.45;cursor:pointer;z-index:60;padding:0}'
        + '#nr-snow-btn:hover{opacity:1}#nr-snow-btn[aria-pressed=false]{text-decoration:line-through}'
        + '@media(max-width:700px){#nr-snow-btn{display:none}}';
    doc.head.appendChild(st);
    var HAT = '<svg class="nr-hat" viewBox="0 0 52 38" aria-hidden="true"><path d="M4 32Q8 8 30 4Q40 2 44 12Q46 22 48 32Z" fill="#d62b2b"/><path d="M44 12Q50 8 48 3" stroke="#d62b2b" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="48" cy="4" r="5" fill="#fff" stroke="#d9d9d9"/><rect x="1" y="29" width="48" height="9" rx="4.5" fill="#fff" stroke="#d9d9d9"/></svg>';
    function hatAll() {
        var imgs = doc.querySelectorAll('img.logo-nr:not([data-hat])');
        for (var i = 0; i < imgs.length; i++) {
            var img = imgs[i], p = img.parentNode;
            img.setAttribute('data-hat', '1');
            if (!p || (p.classList && p.classList.contains('nr-hat-wrap'))) continue;
            var w = doc.createElement('span'); w.className = 'nr-hat-wrap';
            p.insertBefore(w, img); w.appendChild(img); w.insertAdjacentHTML('beforeend', HAT);
        }
    }
    hatAll();
    var ht = 0;
    if (root.MutationObserver) new root.MutationObserver(function () { if (!ht) ht = setTimeout(function () { ht = 0; hatAll(); }, 300); }).observe(doc.body, { childList: true, subtree: true });

    // ---------- снег ----------
    if (reduce) { root.NrSnow = { setOn: function (v) { ls(false, 'nr_snow_off', v ? '0' : '1'); doc.documentElement.classList.toggle('nr-snow-off', !v); }, isOn: function () { return ls(true, 'nr_snow_off') !== '1'; }, reduced: true }; return; }
    var cv = doc.createElement('canvas'); cv.id = 'nr-snow'; cv.className = 'nra'; cv.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(cv);
    var cx = cv.getContext('2d'), W = 0, H = 0, flakes = [], on = ls(true, 'nr_snow_off') !== '1', raf = 0, last = 0, lastSave = 0;
    var N = (root.innerWidth || 1000) < 700 ? 35 : 90;

    function fresh() { return { x: Math.random(), y: Math.random(), r: Math.random() * 2.2 + 0.6, v: Math.random() * 0.7 + 0.3, p: Math.random() * 6 }; }
    function restore() {
        try {
            var s = JSON.parse(ls(true, 'nr_snow_state') || 'null');
            if (s && Date.now() - s.t < 30000 && s.f && s.f.length === N) return s.f.map(function (a) { return { x: a[0], y: a[1], r: a[2], v: a[3], p: a[4] }; });
        } catch (e) { /* заново */ }
        return null;
    }
    function save() {
        ls(false, 'nr_snow_state', JSON.stringify({ t: Date.now(), f: flakes.map(function (a) { return [+a.x.toFixed(4), +a.y.toFixed(4), +a.r.toFixed(2), +a.v.toFixed(2), +a.p.toFixed(2)]; }) }));
    }
    flakes = restore() || Array.apply(null, Array(N)).map(fresh);

    function size() { var d = Math.min(root.devicePixelRatio || 1, 2); W = root.innerWidth; H = root.innerHeight; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); }
    size(); root.addEventListener('resize', size);
    function color() { var c = root.getComputedStyle(doc.documentElement).getPropertyValue('--snow').trim(); if (c) return c; var dark = doc.documentElement.getAttribute('data-theme') === 'neon' || (doc.documentElement.classList.contains('dark')); return dark ? '#ffffff' : '#9aa3ad'; }

    var col = color(), colAt = 0;
    function frame(t) {
        raf = root.requestAnimationFrame(frame);
        if (t - last < 30) return; // не чаще ~33 кадров в секунду
        var dt = Math.min((t - last) / 16.7, 3); last = t;
        if (t - colAt > 3000) { col = color(); colAt = t; }
        cx.clearRect(0, 0, W, H); cx.fillStyle = col; cx.globalAlpha = 0.75;
        for (var i = 0; i < flakes.length; i++) {
            var f = flakes[i];
            f.y += f.v * dt / H; f.x += Math.sin(t / 1500 + f.p) * 0.0003 * dt;
            if (f.y > 1.01) { f.y = -0.01; f.x = Math.random(); }
            cx.beginPath(); cx.arc(f.x * W, f.y * H, f.r, 0, 6.2832); cx.fill();
        }
        if (t - lastSave > 2000) { lastSave = t; save(); }
    }
    function start() { if (!raf && on && !doc.hidden) { last = performance.now(); raf = root.requestAnimationFrame(frame); } }
    function stop() { if (raf) { root.cancelAnimationFrame(raf); raf = 0; } }
    doc.addEventListener('visibilitychange', function () { if (doc.hidden) { save(); stop(); } else start(); });
    root.addEventListener('pagehide', save);
    root.addEventListener('beforeunload', save);

    var btn = doc.createElement('button'); btn.id = 'nr-snow-btn'; btn.type = 'button'; btn.textContent = '❄'; btn.title = 'Снег'; btn.setAttribute('aria-label', 'Снег'); btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    function setOn(v) {
        on = !!v; ls(false, 'nr_snow_off', on ? '0' : '1'); btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        doc.documentElement.classList.toggle('nr-snow-off', !on);
        if (on) start(); else { stop(); cx.clearRect(0, 0, W, H); }
        try { root.dispatchEvent(new CustomEvent('nr-snow-change', { detail: on })); } catch (e) { /* без сигнала */ }
    }
    btn.addEventListener('click', function () { setOn(!on); });
    doc.body.appendChild(btn);
    if (on) start();
    root.NrSnow = { setOn: setOn, _flakes: function () { return flakes; }, _save: save, isOn: function () { return on; } };
})(typeof window !== 'undefined' ? window : this);
