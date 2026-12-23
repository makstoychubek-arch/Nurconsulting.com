/* «Быстрые разделы» справа от графика заказов (ПК). Кнопки ведут в разделы сайта, красные значки берёт из nr-phone-pages.js. */
(function (root) {
  'use strict';
  var doc = root.document;
  var NAV = { rnp: ['rnp', 'rnp'], ads: ['advertising', 'ads'], give: ['advertising', 'give'], ship: ['goods-groups', 'ship'], unit: ['rnp', 'unit'], planning: ['rnp', 'planning'] };
  var TAB = { 'phone-fines': 'phone-fines', 'ab-testing': 'ab-testing', 'phone-reviews': 'phone-reviews', analytics: 'analytics', prices: 'rnp', rnp: 'rnp', ads: 'advertising', give: 'advertising', now: 'dashboard', ship: 'goods-groups', unit: 'rnp', planning: 'rnp' };
  function viewer() { return root.NrViewer && root.NrViewer.on ? root.NrViewer : null; }
  // «Аналитика» и «Раздачи» только для команды: у клиента кнопка вела бы в никуда
  var STAFF = { analytics: 1, give: 1 };
  function staff() { try { return typeof isStaff !== 'undefined' && !!isStaff; } catch (e) { return false; } } // eslint-disable-line no-undef
  function allowed(k) { var v = viewer(), t = TAB[k] || k; return (!STAFF[k] || staff()) && (!v || (v.tabs && v.tabs.has(t))); }
  function go(k) {
    if (k === 'prices' && root.nrOpenRnp) { root.nrOpenRnp('prices'); return; }
    if (k === 'planning' && root.nrOpenRnp) { root.nrOpenRnp('planning'); return; }
    // Остатки живут на дашборде, блоком ниже (в «Логистике» остались только «Задачи»)
    var st = k === 'now' && doc.getElementById('dash-stock-tabs');
    if (st) { (st.closest('.chart-box') || st).scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (typeof root.showTab !== 'function') return;
    root.showTab(TAB[k] || k);
    var n = NAV[k];
    if (n && root.NrNav) { var f = function () { try { if (typeof root.getCurrentActiveTab === 'function' && root.getCurrentActiveTab() !== TAB[k]) return; root.NrNav.go(n[0], n[1]); } catch (e) { /* раздел открыт, подраздел остался прежним */ } }; f(); setTimeout(f, 600); }
  }
  function sync() {
    var h = doc.getElementById('nr-qb'); if (!h) return;
    h.querySelectorAll('[data-go]').forEach(function (a) { a.hidden = !allowed(a.getAttribute('data-go')); });
  }
  function init() {
    var h = doc.getElementById('nr-qb'); if (!h) return;
    h.addEventListener('click', function (e) { var a = e.target.closest('[data-go]'); if (a) go(a.getAttribute('data-go')); });
    h.addEventListener('keydown', function (e) { if (e.key !== 'Enter' && e.key !== ' ') return; var a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); go(a.getAttribute('data-go')); } });
    sync(); setTimeout(sync, 1500); setTimeout(sync, 4000);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
  root.NrQb = { go: go, sync: sync };
})(window);
